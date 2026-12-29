/** @jest-environment node */
/* Ported from the web app's `tests/import-parsers.test.mjs`: keep in sync. */
import { strToU8, zipSync } from "fflate";

import { parseTimestamp } from "@/lib/import/common";
import { parseInstapaperCsv } from "@/lib/import/instapaper";
import { parseLetterboxd, parseLetterboxdFile } from "@/lib/import/letterboxd";
import { parseMatter } from "@/lib/import/matter";
import { parseOmnivoreJson } from "@/lib/import/omnivore";
import { parsePocketCsv, parsePocketHtml } from "@/lib/import/pocket";
import { detectCsvSource, parseReadLaterFile } from "@/lib/import/read-later";
import { chunkLinks } from "@/lib/import/run";
import { unzipText } from "@/lib/import/zip";

const bytes = (text: string) => strToU8(text);
const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

const POCKET_CSV = [
  "title,url,time_added,tags,status",
  "Hello World,https://example.com/a,1700000000,rust|web dev,unread",
  '"Comma, ""quoted"" title",https://example.com/b,1600000000,,archive',
  "Repeat,https://example.com/a#frag,1700000001,extra,unread",
  "No address,,1700000002,,unread",
  "Mailto,mailto:me@example.com,1700000003,,unread",
].join("\n");

describe("Pocket", () => {
  const parsed = parsePocketCsv(POCKET_CSV);

  it("maps url, title, time_added, pipe tags and status=archive", () => {
    expect(parsed.source).toBe("pocket");
    expect(parsed.links[0]).toEqual({
      url: "https://example.com/a",
      title: "Hello World",
      savedAt: 1700000000_000,
      tags: ["rust", "web dev"],
    });
    expect(parsed.links[1]).toEqual({
      url: "https://example.com/b",
      title: 'Comma, "quoted" title',
      savedAt: 1600000000_000,
      archived: true,
    });
  });

  it("counts invalid rows and merges repeats of one URL", () => {
    expect(parsed.links.length).toBe(2);
    expect(parsed.invalid).toBe(2);
    expect(parsed.duplicates).toBe(1);
    // The richer (tagged) first row wins over the repeat.
    expect(parsed.links[0].tags).toEqual(["rust", "web dev"]);
  });

  it("rejects a CSV without Pocket columns", () => {
    expect(() => parsePocketCsv("a,b\n1,2")).toThrow(/Pocket/);
  });

  it("reads the legacy ril_export.html with unread and archive sections", () => {
    const html = `<!DOCTYPE html><html><body><h1>Unread</h1><ul>
      <li><a href="https://example.com/x?a=1&amp;b=2" time_added="1700000000" tags="one,two">Fish &amp; Chips</a></li>
      </ul><h1>Read Archive</h1><ul>
      <li><a href="https://example.com/y" time_added="1500000000" tags="">Old</a></li></ul></body></html>`;
    const out = parsePocketHtml(html);
    expect(out.links).toEqual([
      {
        url: "https://example.com/x?a=1&b=2",
        title: "Fish & Chips",
        savedAt: 1700000000_000,
        tags: ["one", "two"],
      },
      { url: "https://example.com/y", title: "Old", savedAt: 1500000000_000, archived: true },
    ]);
  });
});

const INSTAPAPER = [
  "URL,Title,Selection,Folder,Timestamp",
  "https://example.com/1,One,,Unread,1700000000",
  "https://example.com/2,Two,a clip,Archive,1700000001",
  "https://example.com/3,Three,,Starred,1700000002",
  "https://example.com/4,Four,,Recipes,1700000003",
  "instapaper-private://abc,Secret,,Unread,1700000004",
].join("\n");

describe("Instapaper", () => {
  const parsed = parseInstapaperCsv(INSTAPAPER);
  it("maps folders to archived / favorited / a named folder", () => {
    expect(parsed.source).toBe("instapaper");
    const [one, two, three, four] = parsed.links;
    expect(one.archived).toBe(undefined);
    expect(one.folderName).toBe(undefined);
    expect(two.archived).toBe(true);
    expect(three.favorited).toBe(true);
    expect(four.folderName).toBe("Recipes");
    expect(four.savedAt).toBe(1700000003_000);
  });
  it("ignores Selection and skips private saves", () => {
    expect(parsed.links.length).toBe(4);
    expect(parsed.invalid).toBe(1);
    expect(JSON.stringify(parsed.links).includes("a clip")).toBe(false);
  });
});

const MATTER_HISTORY = [
  "Title,Author,Publisher,URL,Tags,In Queue,Favorited,Last Interaction Date,File Id",
  'Deep Work,Cal Newport,Blog,https://example.com/deep,"focus;books",false,true,2024-03-05T10:00:00Z,abc123',
  "Queued,Someone,Site,https://example.com/queued,,true,false,2024-01-01T00:00:00Z,",
].join("\n");
const MATTER_HIGHLIGHTS = [
  "Title,Author,Highlight,Note,Date",
  "Deep Work,Cal Newport,Focus is a skill.,great,2024-03-06T09:00:00Z",
  "deep  work,Cal Newport,Second one,,",
  "Unknown article,X,Orphan,,",
].join("\n");

describe("Matter", () => {
  it("maps history rows and attaches highlights by title", () => {
    const parsed = parseMatter({ history: MATTER_HISTORY, highlights: MATTER_HIGHLIGHTS });
    const [deep, queued] = parsed.links;
    expect(parsed.source).toBe("matter");
    expect(deep.author).toBe("Cal Newport");
    expect(deep.tags).toEqual(["focus", "books"]);
    expect(deep.archived).toBe(true); // not in queue
    expect(deep.favorited).toBe(true);
    expect(deep.savedAt).toBe(Date.parse("2024-03-05T10:00:00Z"));
    expect(deep.highlights).toEqual([
      { text: "Focus is a skill.", note: "great", createdAt: Date.parse("2024-03-06T09:00:00Z") },
      { text: "Second one" },
    ]);
    expect(queued.archived).toBe(undefined);
    expect(queued.highlights).toBe(undefined);
  });

  it("reads a zip: offline content_<File Id>.html and the highlights csv", () => {
    const data = zip({
      "export/_matter_history.csv": MATTER_HISTORY,
      "export/_matter_highlights.csv": MATTER_HIGHLIGHTS,
      "export/content_abc123.html": "<p>Offline body</p>",
      "__MACOSX/export/content_abc123.html": "junk",
    });
    const parsed = parseReadLaterFile("matter.zip", data);
    expect(parsed.source).toBe("matter");
    expect(parsed.links[0].contentHtml).toBe("<p>Offline body</p>");
    expect(parsed.links[0].highlights?.length).toBe(2);
    expect(parsed.links[1].contentHtml).toBe(undefined);
  });

  it("accepts the history CSV on its own and detects it", () => {
    expect(detectCsvSource(MATTER_HISTORY)).toBe("matter");
    const parsed = parseReadLaterFile("_matter_history.csv", bytes(MATTER_HISTORY));
    expect(parsed.links.length).toBe(2);
  });
});

const OMNIVORE = JSON.stringify([
  {
    id: "1",
    title: "Saved page",
    url: "https://example.com/o1",
    author: "A",
    state: "ARCHIVED",
    savedAt: "2023-05-01T12:00:00.000Z",
    labels: [{ name: "reading" }, "plain"],
    highlights: [{ quote: "ignored in v1" }],
  },
  { id: "2", title: "No url" },
  { id: "3", title: "Other", canonicalUrl: "https://example.com/o3", createdAt: 1690000000000 },
]);

describe("Omnivore", () => {
  it("maps metadata and ignores highlights", () => {
    const parsed = parseOmnivoreJson([OMNIVORE]);
    expect(parsed.source).toBe("omnivore");
    expect(parsed.links[0]).toEqual({
      url: "https://example.com/o1",
      title: "Saved page",
      author: "A",
      savedAt: Date.parse("2023-05-01T12:00:00.000Z"),
      tags: ["reading", "plain"],
      archived: true,
    });
    expect(parsed.links[1].url).toBe("https://example.com/o3");
    expect(parsed.links[1].savedAt).toBe(1690000000000);
    expect(parsed.invalid).toBe(1);
  });

  it("reads standalone JSON and metadata_*.json files in a zip", () => {
    expect(parseReadLaterFile("metadata_0_to_1.json", bytes(OMNIVORE)).links.length).toBe(2);
    const data = zip({
      "metadata_0_to_1.json": OMNIVORE,
      "metadata_2_to_3.json": JSON.stringify([{ title: "Z", url: "https://example.com/z" }]),
      "content/1.html": "<p>ignored</p>",
    });
    const parsed = parseReadLaterFile("omnivore.zip", data);
    expect(parsed.source).toBe("omnivore");
    expect(parsed.links.length).toBe(3);
    expect(parsed.links.some((l) => l.contentHtml)).toBe(false);
  });

  it("rejects JSON that isn't an Omnivore export", () => {
    expect(() => parseReadLaterFile("x.json", bytes('{"a":1}'))).toThrow(/Omnivore/);
  });
});

describe("parseReadLaterFile", () => {
  it("detects Pocket and Instapaper CSVs by header, and Pocket HTML", () => {
    expect(detectCsvSource(POCKET_CSV)).toBe("pocket");
    expect(detectCsvSource(INSTAPAPER)).toBe("instapaper");
    expect(detectCsvSource("a,b\n1,2")).toBe(null);
    expect(parseReadLaterFile("export.csv", bytes(INSTAPAPER)).source).toBe("instapaper");
    expect(parseReadLaterFile("ril_export.html", bytes('<h1>Unread</h1><a href="https://e.com/1">x</a>'))
        .source).toBe("pocket");
  });

  it("finds the first Pocket CSV or HTML inside a zip", () => {
    expect(parseReadLaterFile("pocket.zip", zip({ "part_000000.csv": POCKET_CSV })).source).toBe("pocket");
    expect(parseReadLaterFile("p.zip", zip({ "ril_export.html": '<a href="https://e.com/1">x</a>' }))
        .source).toBe("pocket");
  });

  it("points a Letterboxd zip at the right button and rejects unknown files", () => {
    expect(() =>
        parseReadLaterFile("l.zip", zip({ "ratings.csv": "Date,Name,Year,Letterboxd URI,Rating" }))).toThrow(/Letterboxd/);
    expect(() => parseReadLaterFile("x.csv", bytes("a,b\n1,2"))).toThrow(/Couldn't tell/);
    expect(() => parseReadLaterFile("x.zip", bytes("not a zip"))).toThrow(/zip/);
  });
});

describe("chunkLinks", () => {
  it("splits by row count and by article-body size", () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ url: `https://e.com/${i}` }));
    expect(chunkLinks(rows, 2).map((c) => c.length)).toEqual([2, 2, 1]);
    const heavy = Array.from({ length: 3 }, (_, i) => ({
      url: `https://e.com/${i}`,
      contentHtml: "x".repeat(1_800_000),
    }));
    expect(chunkLinks(heavy, 500).map((c) => c.length)).toEqual([1, 1, 1]);
  });
});

const RATINGS = [
  "Date,Name,Year,Letterboxd URI,Rating",
  "2024-01-02,Heat,1995,https://boxd.it/aaa,4.5",
  "2024-02-03,Alien,1979,https://boxd.it/bbb,3",
].join("\n");
const WATCHED = [
  "Date,Name,Year,Letterboxd URI",
  "2024-01-02,Heat,1995,https://boxd.it/aaa",
  "2023-05-05,Parasite,2019,https://boxd.it/ccc",
  "2023-06-06,Amélie!,2001,https://boxd.it/ddd",
].join("\n");
const WATCHLIST = [
  "Date,Name,Year,Letterboxd URI",
  "2024-03-03,Parasite,2019,https://boxd.it/ccc",
  "2024-03-04,Stalker,1979,https://boxd.it/eee",
  "2024-03-05,amelie,2001,https://boxd.it/ddd2",
].join("\n");

describe("Letterboxd", () => {
  const parsed = parseLetterboxd({ ratings: RATINGS, watched: WATCHED, watchlist: WATCHLIST });
  const byTitle = Object.fromEntries(parsed.movies.map((m) => [m.title, m]));

  it("prefers rating over watched over watchlist for the same title and year", () => {
    expect(byTitle.Heat).toEqual({
      title: "Heat",
      year: 1995,
      rating: 4.5,
      status: "done",
      letterboxdUri: "https://boxd.it/aaa",
      date: "2024-01-02",
    });
    expect(byTitle.Parasite.status).toBe("done");
    expect(byTitle.Parasite.rating).toBe(undefined);
    expect(byTitle.Stalker.status).toBe("to_try");
    expect(byTitle.Alien.rating).toBe(3);
  });

  it("dedupes by normalized title + year and counts the merges", () => {
    // Heat (ratings+watched), Parasite (watched+watchlist), Amélie!/amelie differ by accent only.
    expect(parsed.movies.length).toBe(6);
    expect(parsed.duplicates).toBe(2);
  });

  it("reads the export zip and loose CSVs", () => {
    const data = zip({
      "letterboxd-me/ratings.csv": RATINGS,
      "letterboxd-me/watched.csv": WATCHED,
      "letterboxd-me/watchlist.csv": WATCHLIST,
      "letterboxd-me/diary.csv": "Date,Name,Year\n2024-01-01,Ignored,2000",
    });
    const fromZip = parseLetterboxdFile("letterboxd.zip", data);
    expect(fromZip.movies.length).toBe(6);
    expect(fromZip.movies.some((m) => m.title === "Ignored")).toBe(false);

    const loose = parseLetterboxdFile("watchlist.csv", bytes(WATCHLIST));
    expect([...new Set(loose.movies.map((m) => m.status))]).toEqual(["to_try"]);
    expect(parseLetterboxdFile("export.csv", bytes(RATINGS)).movies[0].rating).toBe(4.5);
  });

  it("rejects files that aren't Letterboxd exports", () => {
    expect(() => parseLetterboxdFile("x.csv", bytes("a,b\n1,2"))).toThrow(/Letterboxd/);
    expect(() => parseLetterboxdFile("x.zip", zip({ "a.txt": "hi" }))).toThrow(/ratings\.csv/);
  });
});

/* ---------- mobile only ---------- */

describe("unzipText", () => {
  it("works without the browser's decompression and leaves oversized entries packed", () => {
    const scope = globalThis as { DecompressionStream?: unknown };
    const kept = scope.DecompressionStream;
    delete scope.DecompressionStream;
    try {
      const data = zipSync({
        "dir/a.csv": strToU8("naïve 日本 😀".repeat(500)),
        "b.csv": [strToU8("stored"), { level: 0 }],
        "big.csv": new Uint8Array(8_000_001),
        "skip.txt": strToU8("x"),
      });
      const files = unzipText(data, (path) => path.endsWith(".csv"));
      expect([...files.keys()]).toEqual(["dir/a.csv", "b.csv"]);
      expect(files.get("dir/a.csv")).toBe("naïve 日本 😀".repeat(500));
      expect(files.get("b.csv")).toBe("stored");
    } finally {
      scope.DecompressionStream = kept;
    }
  });

  it("refuses a cut-off zip", () => {
    const data = zip({ "a.csv": POCKET_CSV });
    expect(() => unzipText(data.subarray(0, data.length - 30), () => true)).toThrow("couldn't be opened");
  });
});

describe("parseTimestamp", () => {
  it("reads spaced dates on an engine that only parses ISO", () => {
    const real = Date.parse;
    const spy = jest.spyOn(Date, "parse").mockImplementation((v) => (/^\S+$/.test(v) ? real(v) : NaN));
    try {
      expect(parseTimestamp("2024-03-05 10:00:00 UTC")).toBe(Date.UTC(2024, 2, 5, 10));
      expect(parseTimestamp("2024-03-05 10:00:00.123456 +0200")).toBe(Date.UTC(2024, 2, 5, 8, 0, 0, 123));
      expect(parseTimestamp("2024-03-05 10:00")).toBe(new Date(2024, 2, 5, 10).getTime());
      expect(parseTimestamp("not a date")).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });
});
