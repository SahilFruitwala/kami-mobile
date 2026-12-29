# KAMI Mobile — Parity audit & redesign

> Written 2026-12-08 against web `quarto` 2.1.0 + Unreleased (`../kami`, HEAD `e4e36c2`) and mobile `8ea498c`.
> This supersedes the scope in `SPEC.md` §1 and the page inventory in `ROADMAP.md` where they disagree.
> `SPEC.md`/`DESIGN.md` were written on 2026-10-08, before three web releases changed the product.

## 1. Verdict

The mobile app is **well built but aimed at an older product**. The engineering (SQLite store, outbox, DOM-component reader, share extension, offline images, tests) is solid and mostly stays. The *scope* is wrong:

| | Mobile today | Web today |
|---|---|---|
| Feeds | Tab + manage screen + OPML | **Removed in 2.0.0** (`/api/feeds/*` gone, tables dropped) |
| Extracts | More → Extracts | **Removed in 2.0.0** |
| Trips | More → Trips + streaming agent chat | **Removed (Unreleased)** — "already hidden from the app" |
| Compass (goals, habits, check-ins, quarter rhythm) | — | **Added in 2.1.0**; it is half of the web's home screen |
| Reading → Compass links (book progress ticks a habit) | — | 2.1.0 |
| Narration (server-made audio, Deepgram, per-user allowance) | on-device `expo-speech` | **Replaced** read-aloud; voice picked per article |
| Gist (AI TL;DR + key points + suggested folder) | — | yes, per-user feature flag |
| Tidy / Original copy (clutter removed, restorable) | — | runs automatically after a single save |
| AI auto-tag / auto-organise | — | yes, flagged |
| Shelves | status: abandoned labelled "Abandoned" | "Paused" for books; streaming-service/country filter; edit book, change cover, fill synopsis, duplicates, book import |

So **three of mobile's five areas call endpoints that no longer exist** (404 against a current server) and **the three biggest new web features are missing**. The README claims "Feeds, Shelves, Trips, Extracts use the KAMI API" — that is stale.

### Things the audit found that are fine

- The bearer-token CSRF change (SPEC §4.3, "M0") is **already in web** (`src/start.ts`). The README/ROADMAP P0 "needs owner sign-off" is out of date; remaining P0 is just `.env` + Clerk native-app registration.
- Library, Reader, Vault, Add, Capture, Settings, outbox, offline images: match the web's library API.

## 2. Principles for what carries over

SPEC's principle still holds: *mobile = best place to read, fastest place to save.* Add one for carrying features across:

> **A feature comes to mobile if it is (a) done in moments through the day (check in, listen, glance), or (b) part of reading itself. It stays web-only if it is a long planning session or an operator task.**

Applying that:

| Web feature | Mobile? | Why |
|---|---|---|
| Compass: today's habits + check-in | **Yes — primary** | The most "phone-shaped" feature in the product: tap once a day |
| Compass: goals/milestones, week/quarter view | Yes, read + light edit | Glanceable progress; milestone tick |
| Compass: quarter planning, retro, weekly review, year view | Phase 3, simplified forms | Long-form writing; fine on a phone but not first |
| Gist (summary) in the reader | **Yes** | Natural reader action; one GET/POST |
| Tidy + restore Original | **Yes** (status + restore + "Retry clean-up") | Needed or the local copy silently diverges from the server's |
| Narration (server audio) | **Yes** — replaces on-device TTS when enabled | Better voice, lock-screen, position syncs with web. The phone's own voice stays beside it, free and offline: `modules/phone-voice` saves its speech to a file and the same player plays it (`expo-speech` reads out loud where the module is missing) |
| Auto-tag, auto-organise | Yes, as menu actions | Small API calls; organise is a batch loop |
| Reading → Compass links | Yes, the "Yes/Undo" prompt after progress updates | Falls out of the book-progress response |
| Shelves parity (Paused, provider filter, book edit, duplicates) | Yes | Small deltas on existing screens |
| Feeds, Extracts, Trips, Research | **Remove** | Server side is gone |
| Allowance management, `ai:grant`, `narration:grant` | No — operator CLI | Show read-only balance in Settings |
| Landing page, bookmarklet, extension | No | Web-only |
| Character avatars | Optional | Cosmetic |

## 3. Target information architecture

Five tabs; reading-first still; the freed Feeds slot goes to Compass.

```
Library · Compass · Shelves · Vault · Settings
```

- **Library** gains a slim "desk" header (continue reading, N waiting) — the useful part of web's `/app` home — instead of a separate Home tab.
- **Compass** tab opens on **Today** (habits due, one-tap check-in, passes), segmented with **Week · Quarter**. Goal detail is a pushed screen. Year view and review/retro are pushed screens from Quarter.
- **Settings** (a tab, mirroring the web's settings page): Account (display name) · Appearance · Saving · Reading · Organize (Folders & tags) · Auto-organize · Listening (voice + allowance) · Capture · Sync & storage · Data (export, import) · Help · About.

Pushed screens: Reader, Shelf detail, Goal detail, Habit sheet. Modals: Add, Shelf lookup, Gist/Tidy sheets, check-in backfill.

## 4. Architecture decisions

1. **Compass is online-first React Query** (like Shelves), not outbox. Check-ins are optimistic with rollback + a toast when offline. Rationale: the server owns timezone (`snapshot.timezone`/`today`) and edit-window rules; replaying stale check-ins from an outbox could cross the 7-day window. *Revisit* if users want offline check-ins — a tiny per-habit queue is the upgrade path.
2. **Share Compass's pure engine with the web, don't fork it.** `src/lib/compass/{engine,model,dates,rhythm,year}.ts` are isomorphic and pure ("the same snapshot always gives the same numbers"). Mobile copies them verbatim into `src/lib/compass/` with a header comment and a sync note (same approach already used for `api/types.ts`), plus the web's tests. Do **not** reimplement streak/pace maths.
3. **Types stay copied, not imported** (existing rule). Add `tidyState` / `hasOriginal` to `LibraryItem` and the SQLite `items` table via a DB migration; sync them from `/api/library`.
4. **Narration player**: `expo-audio` streaming the short-lived `GET /api/narrations/:id/audio` URL (re-fetch on expiry), `PUT …/position` throttled to ~every 10 s and on pause. Needs a dev build (already required). Feature-gated on `GET /api/ai/status` → `narration` and `GET /api/allowance`.
5. **AI features are gated, not hidden**: `GET /api/ai/status` → `{enabled, narration}`. When off, show the existing "not set up on this server" state (`api/errors.ts`) rather than removing menu items — consistent with SPEC §8.
6. **Delete, don't deprecate**, the dead features. Dead screens hit 404s and bloat the bundle; git history keeps them.

## 5. Phased plan

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 — Cut dead scope** *(done)* | Remove Feeds tab/manage, Extracts, Trips (+agent chat), OPML export/import, their API modules, hooks, tests; tabs → Library·Shelves·Vault·More; fix onboarding copy; README/ROADMAP/SPEC corrections | `tsc`, `expo lint`, `jest` green; no `/api/feeds|extracts|trips` references |
| **1 — Reader parity** *(done, untested on device)* | `tidyState`/`hasOriginal` in DB; Gist sheet; Tidy status + "Restore original" + "Retry clean-up"; auto-tag; AI status gating | Reader menu shows Gist/Tidy; works offline-degraded |
| **2 — Compass** *(Today, Goals, Habits, goal detail, add/edit done; review, retro, year and week-start setting moved to phase 4)* | Port engine + tests; Today list with check-in (check & count habits); Week/Quarter views; goal detail + milestone toggle; habit create/edit sheet | Today check-in round-trips with web; numbers match web for the same snapshot |
| **3 — Narration** *(done, untested on device; needs a new dev build for `expo-audio`)* | Allowance + status in Settings; player (play/pause/seek/rate/voice); position sync; fall back to `expo-speech` | Start on phone, resume position on web |
| **4 — Shelves parity & links** *(done: Paused label, book edit/synopsis, reading links, Compass review/retro/planning/year, week-start setting, where-to-watch filter, Goodreads/StoryGraph import, habit-side reading links; library list now Legend List)* | Paused label, provider/country filter, book edit/cover/synopsis, duplicates; reading-links "Yes/Undo" prompt; Compass review/retro/year | Matches web shelf features |
| **5 — Polish** *(done: Fraunces display font, Legend List instead of FlashList, MSW tests for the API client; SF Symbols dropped: Ionicons stays so iOS and Android match; cold-start measure needs a device)* | Fonts, SF Symbols, FlashList + cold-start measure (existing P2 items); MSW integration tests | Roadmap P2 closed |

## 6. Risks / open questions

- **Q1 (owner):** Is dropping Feeds on mobile intended to be permanent? Web removed them in 2.0.0 with a destructive migration, so I assume yes.
- **Q2:** Narration costs the operator real money (Deepgram). The web gates by per-user allowance; mobile just respects the server's refusal messages — confirm that is acceptable.
- **R1:** Compass timezone — engine takes `today` from the server snapshot; never use the device clock for day boundaries.
- **R2:** Copied engine drifts from web. Mitigation: a header with the web commit hash and a CI note; consider extracting a shared package if a third client appears.
- **R3:** Background audio needs `UIBackgroundModes: audio` (config plugin) → new dev build.

## 7. Status against web `ad6a2c8` (2026-12-29)

Everything below is on mobile now. None of it has been checked on a device yet.

| Area | On mobile |
|---|---|
| Reader | Contents, focus mode, column width, Image/Text switch and "Read text from images", hero image, highlights list with Markdown copy, share, next article, review of the clean-up, Send to Kindle, EPUB, PDF |
| Listening | Audio plays on outside the reader, mini player, Continue listening |
| Library | Collections and Up Next, This week, today's habits, sort, search in notes and highlights, Unfiled and Unsorted, bulk save with folder, tags and a result per link |
| Vault | Search, ink / tag / author / "With notes" filters, sort, edit in place, Markdown and CSV export |
| Shelves | Places, Restaurants, shared shelves, wishlist pages, sorting, book covers |
| Compass | Links from series and movies, review suggestions, milestone due dates, habit start dates |
| Settings | Character portraits, Kindle address, duplicates, OPML and CSV export, imports from KAMI JSON, OPML, Pocket, Instapaper, Matter, Omnivore, Letterboxd, Goodreads and StoryGraph |

**Left out on purpose:** Vault's River and Concept Web and the library's spine shelf (they need a large screen), and dragging to reorder a collection (up, down and to-top buttons instead).

**Not on mobile yet:** one search box across everything, the reading streak and desk stats, and adding a highlight by hand ("Ink New Slip").

**Rules for later changes**
- Library writes: use `transaction()` from `src/lib/db/index.ts`, never `withTransactionAsync`. A write being sent is never merged into.
- A queued `item.upsert` goes through `POST /api/library/save`, so saving a link offline can't overwrite an article the server already has.
- In Settings, `Section` must be a direct child of `GroupedList`; Android lays anything else out as a row.
- A new modal route goes in `HIDDEN` in `src/lib/narration/placement.ts`, or the mini player shows over it.
- `expo-print` is a native module: builds made before it need rebuilding.
