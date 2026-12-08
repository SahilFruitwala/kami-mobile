# KAMI Mobile — Specification

> **Superseded in scope (2026-12-08):** Feeds, Extracts and Trips below no longer exist on the web and were removed from mobile. Compass, Gist, Tidy and narration are specified in [`PARITY.md`](./PARITY.md).

> Audience: Claude Code (and humans) implementing the KAMI mobile app.
> Companion: [`DESIGN.md`](./DESIGN.md) — visual language, IA, component inventory, reader architecture.
> Normative words: **MUST**, **SHOULD**, **MAY** are used in the RFC 2119 sense.
> Backend facts below were verified against the web repo (`../kami`, package name `quarto`) on 2026-10-08; file paths are relative to that repo unless prefixed `mobile:`. Anything marked **VERIFY** is an assumption to confirm by running code before relying on it.

---

## 0. How to use this document (instructions for Claude Code)

1. Read `DESIGN.md` and this file fully. Then read, in the web repo: `docs/ARCHITECTURE.md`, `docs/DATA-MODEL.md`, `src/lib/api/*.ts`, `src/server/http.ts`, `src/lib/auth/*.ts`, `src/lib/library-remote.ts`, `src/lib/item-ops.ts`, `src/lib/highlight-html.ts`.
2. Work **milestone by milestone** (§12). Each milestone ends with its acceptance criteria passing and `npx tsc --noEmit && npx expo lint` green in `mobile:` (and `pnpm typecheck && pnpm lint && pnpm test` green in the web repo when M0 touches it).
3. **Milestone 0 touches the web backend** and MUST be its own PR in `../kami`. Do not build screens that need the API until M0 works locally.
4. Commit in small, reviewable steps. Don't refactor unrelated web code. Never edit applied migrations.
5. When this spec is silent or wrong, prefer the behaviour of the web app, state the assumption in the PR description, and continue; ask the owner only for the items in §15.
6. Never commit secrets. The web `.env` holds Clerk/DB keys; the mobile app only ever uses `EXPO_PUBLIC_*` values (Clerk **publishable** key, API base URL).
7. Expo APIs change every SDK. This app is on **Expo SDK 57**; read `https://docs.expo.dev/versions/v57.0.0/` before touching any Expo/RN API (see `mobile:AGENTS.md`).

---

## 1. Goals and scope

### 1.1 Goal

Ship an iOS + Android app that lets a signed-in KAMI user **save, read, highlight and organise articles (online and offline)**, **triage feeds**, and **manage shelves**, backed by the existing KAMI API and the same Clerk account.

### 1.2 In scope (v1)

| Area | v1 scope | Backend (all exist today) |
|---|---|---|
| Auth | Sign in / up / out with the existing Clerk instance | Clerk |
| Capture | Paste URL; OS share sheet (iOS Share Extension / Android intent); link-only fallback offline | `/api/articles/{extract,link,import}`, `/api/library/bulk` |
| Library | List, search, filter (inbox/archive/favorites, folder, tag), archive, favourite, delete, tag, folder, note, bulk | `/api/library*` |
| Reader | Offline reading, typography prefs, paper tones, highlights with colours and notes, progress, TTS, open original | `contentHtml` from `/api/library/items/:id` |
| Feeds | Subscriptions, entries (unread/all/saved), mark read, save to library, refresh, add feed, newsletter address, OPML | `/api/feeds*` |
| Shelves | Movies, Series, Books, Wishlist: list, add via lookup, status, detail, episodes, book progress, watch providers | `/api/shelves*`, `/api/lookup*` |
| Vault | All highlights, edit note/colour, delete, export | derived from library items; CSV on web |
| Trips | List, board (details/hotels/itinerary), agent chat (streaming) | `/api/trips*` |
| Extracts | Sources, run, accept/discard | `/api/extracts*` |
| Settings | Theme, reader defaults, export, clear cache, sign out, sync issues, delete library | `/api/library/export`, `DELETE /api/library` |
| Offline | Offline reading + queued writes (outbox) for the library | local |

### 1.3 Out of scope (v1)

- Journal (paused on web: local-only store, no server sync — `src/lib/journal.ts`; `journal_entries` table unused). **Do not build.**
- Shared-list editing UI, reactions, activity feed, restaurants/places tabs (in schema, not primary web UI).
- Push notifications, widgets, watch apps, tablet-specific layouts.
- On-device article extraction, a separate backend, any mobile-only data model.

---

## 2. Current state of `mobile:` (what exists)

The repo is an Expo SDK 57 / Expo Router shell running on a **local mock store** (`mobile:src/lib/store.ts` + `seed.ts`, persisted via `expo-sqlite/kv-store`). Screens: Library, Feeds, Shelves (+ detail pages), Vault, Settings, Reader, Add (modal). It has **no auth, no API, no outbox, no share extension, no Trips/Extracts**, and its data model diverges from the server's (see §6.2). Treat the existing screens as UI prototypes: keep their layout and components, replace the data layer underneath (§12, M2–M4).

Known issues to fix in M1: one `tsc` error (`mobile:src/app/(tabs)/shelves.tsx:98`, typed-route string), template metadata in `app.json` (name/slug/bundle ids/splash colour), no `eas.json`, no tests.

---

## 3. Architecture

```
Expo Router screens
   │ hooks (useLibrary, useFeeds, useShelf…)
   ▼
TanStack Query v5 (server state)  ◄── persisted cache (expo-sqlite / MMKV)
   │                    ▲
   │ mutations          │ invalidate
   ▼                    │
Outbox (library writes, SQLite-backed) ──► API client (src/lib/api)
                                              │ Authorization: Bearer <Clerk JWT>
                                              ▼
                                      KAMI web backend (/api/*)
Local SQLite: article bodies (contentHtml), highlights, outbox, read progress
Zustand + kv-store: UI prefs only (theme, reader font/size/tone, TTS)
```

Rules:

1. **Server is the source of truth.** Mobile never extracts articles, polls feeds or performs lookups itself.
2. **One API layer** (`mobile:src/lib/api/`) mirrors the web's `src/lib/api/*` module for module (`client`, `library`, `articles`, `feeds`, `shelves`, `lookup`, `extracts`, `trips`, `types`). Copy types verbatim, don't reinvent them (§6.1). Copy **types only**, never server code.
3. Only the **library** is offline-first with an outbox (same as web). Feeds, shelves, trips, extracts are online-first React Query with cached reads; their writes fail visibly when offline (toast "You're offline").
4. All data mutations go through hooks in `mobile:src/hooks/`, never directly from screens, so the mock store can be deleted cleanly.

### 3.1 Suggested folder additions

```
src/lib/api/        client.ts, library.ts, articles.ts, feeds.ts, shelves.ts, lookup.ts, extracts.ts, trips.ts, types.ts
src/lib/auth/       token-cache.ts, provider.tsx
src/lib/db/         schema + migrations for local SQLite (articles, highlights, outbox, progress)
src/lib/sync/       outbox.ts, bootstrap.ts, connectivity.ts
src/features/…      (optional) per-domain hooks + components
```

---

## 4. Backend contract & required backend change (Milestone 0)

### 4.1 How the web API authenticates today

Every JSON route is wrapped in `apiHandler` (`src/server/http.ts`): same-site check → JSON content-type on bodies → `requireUserId()` (Clerk `auth()`) → optional per-user rate limit → Zod parse → JSON/`{ error }`. Global middleware in `src/start.ts` is `[csrfMiddleware, clerkMiddleware()]`.

### 4.2 Verified blockers for a native client

1. **CSRF middleware rejects header-less requests.** `createCsrfMiddleware` (TanStack Start 1.170) allows a request only if `Sec-Fetch-Site`, `Origin` or `Referer` passes the same-origin check; if none is present it returns `undefined` and the request is rejected with **403** unless `allowRequestsWithoutOriginCheck: true`. A native `fetch` sends none of them. (`src/start.ts` sets no such option.)
2. **Auth is cookie-oriented.** Mobile has no browser cookie jar for the web origin; it must send the Clerk **session JWT** as `Authorization: Bearer <token>`. `clerkMiddleware()` → `auth()` is expected to accept this (Clerk backend `authenticateRequest` reads the header for non-browser clients) — **VERIFY** with a real token against `/api/library`.
3. `assertSameSiteRequest` (`src/lib/auth/isolation.server.ts`) already lets non-browser clients through (no `Sec-Fetch-Site`) — no change needed.
4. `/api/img` (image proxy) does its own `auth()` + same-site check; it must also work with a Bearer token (VERIFY), or mobile loads images directly (§7.2).
5. Clerk instance config: the Clerk dashboard must have the **Native applications** option enabled and, if `authorizedParties` is configured, the mobile identifier allowed.

### 4.3 M0 deliverable (web repo PR)

Smallest safe change, in order of preference:

- **A (recommended):** in `src/start.ts`, make the CSRF `filter` skip requests that carry `Authorization: Bearer …` and **no cookie** header (a bearer token cannot be attached by a cross-site form/script, so CSRF does not apply). Keep the filter strict for everything cookie-based. Add a unit/integration test for: bearer-no-cookie allowed; no-headers-no-bearer 403; cookie + cross-site 403.
- **B (fallback, no backend change):** mobile sends `Origin: <API origin>` on every request. Works only if RN/native `fetch` honours a custom `Origin` — **VERIFY** on iOS and Android. Don't ship B if A is possible; it defeats the intent of the check.

Also in M0:

- Confirm `requireUserId()` resolves a user from a Bearer session JWT, and `ensureLocalUser` upserts normally.
- Add CORS **only if** Expo web (`expo start --web`) is a supported target; otherwise skip (native doesn't need CORS). Default: web target unsupported in v1.
- Document the mobile auth path in the web `docs/ARCHITECTURE.md` "Auth & isolation" section.
- Create a **missing `docs/API.md`** in the web repo (ARCHITECTURE.md links to it but it doesn't exist) — or generate the endpoint table in §5 into it.

**M0 acceptance:** `curl -H "Authorization: Bearer $JWT" -H "content-type: application/json" $API/api/library?limit=1` returns 200 with `LibraryPage`; the same call without a token returns 401 `{ "error": "Unauthorized" }`; a cookie-bearing cross-site request still returns 403.

---

## 5. API reference (as consumed by mobile)

Base URL: `EXPO_PUBLIC_API_URL`. All bodies `application/json`. Errors: non-2xx `{ "error": string }`; 401 message is the stable string `"Unauthorized"`; 204 = no body; 429 carries `retry-after`. Source of truth for shapes: web `src/lib/api/*.ts` (copy them).

### 5.1 Library (offline-first)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/library?limit&cursorSavedAt&cursorId` | Keyset page, newest first (`saved_at DESC, id DESC`). First page also returns `folders` and `total`. Boot limit 100 (`LIBRARY_BOOT_LIMIT`). **Pages include `contentHtml`**; see §7.1. |
| GET | `/api/library/export` | Full snapshot with bodies |
| POST | `/api/library/import` | One-time import; **not used by mobile** |
| DELETE | `/api/library` | Wipe account library (Settings → danger zone, double-confirm) |
| POST | `/api/library/bulk` `{urls}` | ≤50 links → `{saved, skipped, errors}` |
| GET / POST / PATCH / DELETE | `/api/library/items[/:id]` | `upsert` (id may be rewritten server-side — reconcile), `patch` (`archived, favorited, note, folderId, tags, highlights, tagOps, highlightOps`), `remove` |
| POST / PATCH / DELETE | `/api/library/folders[/:id]` | add / rename / remove (items → `folderId: null`) |

### 5.2 Capture

| Method | Path | Notes |
|---|---|---|
| POST | `/api/articles/extract` `{url}` | → `ExtractResult` (`{ok:true,article}` / `{ok:false,error}`). Not saved. Rate bucket `extract` 120/10 min |
| POST | `/api/articles/link` `{url,title?}` | Link-only stub, no fetch (use offline / when extract fails) |
| POST | `/api/articles/import` | Pasted HTML/text; not needed in v1 |

Save flow: `extract` → `articleToItem()` → `POST /api/library/items`. Dedup is server-side by `(user_id, canonical_url)`; the returned `id` may differ from the client id.

### 5.3 Feeds (online-first)

`GET /api/feeds` (overview + newsletter inbox), `POST /api/feeds {url}`, `PATCH/DELETE /api/feeds/:id`, `POST /api/feeds/refresh {force?,feedId?}` (batches of 20; repeat while `remaining > 0`, max 8 batches; bucket `feeds` 60/10 min), `GET /api/feeds/entries?view=unread|all|saved&feedId&cursorAt&cursorId&limit`, `POST /api/feeds/entries/read {ids}`, `POST /api/feeds/entries/read-all {feedId?}`, `POST /api/feeds/entries/:id/article` (→ fresh article to upsert, or `existingId`), `POST /api/feeds/inbox {rotate?}`, `POST/GET /api/feeds/opml`. Opening Feeds never polls; refresh is user-initiated (pull-to-refresh).

### 5.4 Shelves (online-first)

Shelf types in the API: `movie | tv | book | wishlist` (+ `restaurant | place`, not surfaced). **Mobile's local naming (`series`, `movies`…) MUST map to API `tv`** — web URL segments are `movies/series/books/wishlist`, API type is `tv`.

`GET /api/shelves/counts`, `GET/POST /api/shelves/:type` (`status,q,limit,offset`), `GET/PATCH/DELETE /api/shelves/:type/:id`, `GET /api/shelves/:type/duplicates?title&tmdbId`, `PUT /api/shelves/book/:id/progress` (`{mode:'pages',currentPage,pageCount}` | `{mode:'percent',percent}`), `POST /api/shelves/book/:id/page-count`, `POST /api/shelves/book/import`, `GET /api/shelves/tv/:id/seasons`, `GET /api/shelves/tv/:id/seasons/:n`, `POST …/episodes/toggle`, `PUT …/seasons/:n`, `PUT …/watched`.

Status enum on the server is **`to_try | in_progress | done | abandoned`** (`ItemStatus`) while mobile's mock uses `planned | active | done | abandoned`. Map in the API layer; never leak the mock enum to the server.

Lookups: `GET /api/lookup/tmdb?q&kind=movie|tv`, `/lookup/books?q`, `/lookup/link?url`, `/lookup/watch-providers?tmdbId&kind` (bucket `lookup` 240/min; cached server-side). TMDB needs `TMDB_API_TOKEN` on the server; without it movie/TV search returns empty — surface "Lookup unavailable", don't crash.

### 5.5 Extracts

`GET /api/extracts` (`{enabled, sources}`; `enabled=false` when `FIRECRAWL_API_KEY` missing → show setup note, disable Run), `POST /api/extracts`, `PATCH/DELETE /api/extracts/:id`, `POST /api/extracts/:id/run {fresh?}` (bucket `firecrawl` 30/h), `GET /api/extracts/:id/results`, `POST /api/extracts/results/:id/accept`, `DELETE /api/extracts/results/:id`. Results carry `html` already sanitized server-side.

### 5.6 Trips

`GET/POST /api/trips`, `GET/PATCH/DELETE /api/trips/:id`, `POST /api/trips/:id/hotels`, `PATCH/DELETE …/hotels/:hotelId`, `POST …/items`, `PATCH/DELETE …/items/:itemId`, `GET/DELETE …/chat`, **`POST …/chat`** (streaming AI SDK UI-message stream; bucket `agent` 40/h). Every write returns the whole updated `Trip` — swap it into the query cache. Limits: 50 trips/user, 30 hotels and 300 items/trip, 1–30 days; a trip can't be shortened past a day that still has items.

### 5.7 Not available to mobile

No `/api/user`, no push, no sharing endpoints, no reading-progress endpoint (**progress is local-only on web too** — `progressById` in the Zustand store; mobile keeps it local and MUST NOT invent an endpoint in v1; see §15).

---

## 6. Data model

### 6.1 Adopt the server's shapes

Copy from web `src/lib/store.ts`, `src/lib/article-types.ts`, `src/lib/api/*.ts`:

```ts
type Highlight = { id; text; note; createdAt; color: 'vermilion' | 'bamboo' | 'sumi' };  // note ≤ 1000 chars
type Folder = { id; name };
type LibraryItem = { id; url; canonicalUrl; title; author; siteName; source: 'blog'|'x';
  wordCount; readingMinutes; excerpt; contentHtml; heroImage: string|null; published: string|null;
  savedAt: number; archived: boolean; tags: string[]; folderId: string|null;
  highlights: Highlight[]; favorited: boolean; note: string };
```

Limits to respect (see web `src/lib/item-ops.ts`): max tags per item and highlights per item are capped server-side (`MAX_TAGS`, `MAX_HIGHLIGHTS`); tags are normalised with `normalizeTag` (trim, collapse whitespace, ≤28 chars, case-insensitive uniqueness); highlights de-duplicated by `id` or identical `text`.

### 6.2 Divergences in the current prototype that MUST be reconciled

| Prototype (`mobile:src/lib/types.ts`) | Server | Resolution |
|---|---|---|
| `Article.blocks: string[]` paragraphs | `contentHtml` (sanitized HTML) | Reader renders HTML (§7.1). Delete `blocks`. |
| `Highlight {block,start,end,text,color:'yellow'…}` | `{id,text,note,createdAt,color}` quote-anchored | Adopt server shape; anchor by quote match at render time (as web `highlight-html.ts`: whitespace-tolerant first match). Colours: vermilion / bamboo / sumi (map the palette in `constants/theme.ts`). Sentence-tap selection can stay as a *selection UX* that produces a `text` quote. |
| `Article.status: 'inbox'\|'archive'`, `folder?: string` (name) | `archived: boolean`, `folderId` | Map. |
| `Article.progress` stored in item | local `progressById` | Keep local table `progress(itemId, value)`. |
| `Feed`/`FeedEntry` mock | `FeedSummary`/`FeedEntry` (`state: read\|saved\|null`, `excerpt`, `imageUrl`) | Replace with API types. |
| `ShelfItem` single flat type, `planned/active` | `ShelfCard`/`ShelfDetail` per type, `to_try/in_progress` | Replace; see §5.4. Seasons/episodes now come from TMDB via the API, not a local `seasons` array. |

### 6.3 Local SQLite (expo-sqlite)

Tables hold a single user's data; the owner's id is stored in `meta` and the whole db is wiped on sign-out or when a different account signs in (`src/lib/sync/bootstrap.ts`):

- `items(id PK, savedAt, archived, favorited, folderId, title, siteName, author, excerpt, heroImage, wordCount, readingMinutes, source, url, canonicalUrl, note, tagsJson, highlightsJson, contentHtml, pending INTEGER)` — `pending=1` for link-only saves awaiting extraction.
- `folders(id PK, name)`.
- `progress(itemId PK, value REAL, updatedAt)`.
- `outbox(seq INTEGER PK AUTOINCREMENT, kind, payloadJson, attempts, lastError, createdAt)`.
- `kv` via `expo-sqlite/kv-store` for prefs and sync cursor.

Migrations use `PRAGMA user_version` in numbered steps. Never store tokens here (SecureStore only).

---

## 7. Behaviour requirements

### 7.1 Library, bootstrap and offline

- On first sign-in: fetch page 1 (100 items) → render immediately → stream remaining pages in the background (same strategy and race guards as web `bootstrapLibraryFromServer`: guard per user, bump a sequence on sign-out so late pages never repopulate the store).
- Pages include full `contentHtml` (web does the same). With large libraries this is heavy: request pages sequentially on Wi-Fi/cellular alike, persist each page as it lands, and **MAY** skip bodies for archived items beyond the newest N if the payload proves too large (**VERIFY**: measure `total` and payload; the API has no body-less mode — if needed that is an M0 backend addition `?bodies=false` + `GET /items/:id`).
- Subsequent launches: render from SQLite instantly, then revalidate page 1 (and reconcile deletes by comparing id sets against a full id sweep — **VERIFY** whether the API exposes a lightweight id list; otherwise reconcile on full paging).
- **Outbox:** every library write (archive, favourite, note, folder, tags, highlights, delete, save) applies optimistically to SQLite, then enqueues an op. Replay in order when online (NetInfo + app foreground), exponential backoff, drop-to-"sync issues" after 5 failed attempts. Ops coalesce per item (last-write-wins for scalar fields; `tagOps` / `highlightOps` are *appended*, they are designed to merge). Note edits are debounced 700 ms like web (flush on background).
- `upsert` may return a different `id` (URL dedup): reconcile local rows and remap queued ops referencing the old id.
- 404 on PATCH means deleted elsewhere → remove locally. 401 → refresh token, retry once, then sign-out flow. 429 → honour `retry-after`.
- "Sync issues" screen lists failed ops with Retry / Discard.

### 7.2 Reader (hero screen)

- Renders `contentHtml` from SQLite with no network. Images: `heroImage` and inline `<img src>` may point at third-party hosts or the `/api/img` proxy; cache with `expo-image` (disk cache). Offline-first means article images the user has opened SHOULD be prefetched when the article is saved (best-effort).
- **Rendering approach (decision, M5):** use Expo DOM components (`"use dom"`) or `react-native-webview` hosting the sanitized HTML so web logic (`highlight-html.ts` quote wrapping, selection → quote) is reused and native text selection works. Pure-RN HTML renderers (`react-native-render-html`) are the fallback but cannot offer free word-level selection. Do not render untrusted HTML with JS enabled beyond the reader shell; block navigation away (open links in `expo-web-browser`).
- Preferences (persisted, local): font (Newsreader / Literata / Source Serif / Atkinson / Figtree — ship the font files), size (7 steps), line height, **paper tones pale / aged / sumi** (map to existing mobile `PaperTone`: mobile has `paper`; reconcile names), highlight default colour, TTS rate/voice, "resume where I left off".
- Highlights: select text → colour popover (vermilion, bamboo, sumi) → create `Highlight` with `text` quote; tap highlight → recolour / add note (≤1000 chars) / copy / remove with undo. Creation applies locally then outbox `highlightOps: [{op:'add',highlight}]`.
- Progress: scroll fraction saved locally every ~1 s debounce; resume on open if enabled. Mark "read" visually at ≥95 %.
- TTS: `expo-speech`, sentence-sequenced with highlight-the-current-sentence, rate control; stop on background/blur.
- Actions menu: archive/unarchive, favourite, tags, folder, note, copy link, share, open original (`expo-web-browser`), delete.
- `pending` (link-only) items: show title + "Fetching full text…", call `articlesApi.extract`, on success `upsert` and replace; if offline, keep pending and retry on reconnect; if `ok:false`, show the error and "Open original".

### 7.3 Capture

- In-app: paste URL (clipboard auto-detect banner on Library) → `extract` → save. Failure paths: `ok:false` or network error → save as link-only via `/api/articles/link` (online) or locally pending (offline). Never block with a dialog; show a toast with Undo.
- **Share sheet:** `expo-share-intent` (config-plugin, needs a dev build — not Expo Go) for iOS Share Extension and Android `SEND` intent. The extension MUST NOT call the API itself; it hands `{url,title}` to the app (App Group / intent extra), and the app saves on next foreground (or immediately if running). v1 saves **URLs and text containing a URL**; ignore images/files. Also register the `kamimobile://` scheme and handle `kamimobile://save?url=` deep links.
- Dedup: if `canonicalUrl`/`url` already in `items`, open the existing item and toast "Already saved".
- Bulk: multi-line paste of ≤50 URLs → `/api/library/bulk`.

### 7.4 Library list

Search (title, site, author, tags, excerpt — local, instant), filters: Inbox / Archive / Favorites, folder, tag; sort newest-first (server order); swipe actions (archive, favourite), multi-select bulk (archive/unarchive/favourite/delete — implement as per-item ops since only `/library/bulk` for *saving* exists); folders CRUD; tag rename/delete everywhere = `tagOps rename/remove` applied per affected item; empty/loading/error states; pull-to-refresh revalidates page 1.

### 7.5 Feeds

Subscriptions list with unread counts, per-feed error badge (`lastError`), entries with view tabs unread/all/saved (cursor-paginated), swipe: mark read / save; "Save" calls `entries/:id/article` then upserts into the library (or navigates to `existingId`), then marks saved. Pull-to-refresh runs the batched refresh loop (cap 8 batches, show progress, respect 429). Add feed by URL (feed or any page that advertises one). Newsletter address: show/copy/rotate (only if `inbox.enabled`). OPML import via document picker, export via share sheet.

### 7.6 Shelves

Four tabs with counts; list with status filter + search; add flow = type a query → `lookup` (TMDB/Open Library) → pick → duplicates check → `POST` with `metadata`. Manual add when lookup unavailable. Detail: poster/cover, status actions, notes, link, (tv) seasons → episodes toggling with optimistic update and "mark season / all", (book) pages-or-percent progress, fill missing page count, (movie/tv) "where to watch" via `watch-providers` (country picker, default from device region). Remove with confirm. Book CSV import (Goodreads/StoryGraph) is out of scope for v1 (parser lives in web `src/lib/goodreads.ts`).

### 7.7 Vault

Aggregated highlights across the library (from local `items`), grouped by article, filter by colour/tag/search, edit note/colour, delete, export (Markdown or CSV via share sheet; mirror web vault CSV columns — read `src/routes/vault.tsx`).

### 7.8 Trips

List (summary cards) with create (destination required, title/start date/days optional). Board with three sections: **Details** (title, destination, start date, day count 1–30, travellers, budget, preferences), **Hotels** (shortlist / chosen, one chosen max, free-text price/rating notes — never present as live data), **Itinerary** (days × slots morning/afternoon/evening/night; add/edit/move/remove items; derived dates from `startDate + dayIndex`, UTC `YYYY-MM-DD` math, port `src/lib/trip-days.ts`). **Agent chat:** `GET /chat` for history + `models` + `defaultModel` + `research`; send via `POST /chat` and consume the AI SDK UI-message stream. React Native `fetch` does not stream by default → use `expo/fetch` (WinterCG streaming) with `@ai-sdk/react` `useChat` + a custom transport, **VERIFY** on device; after each write tool (`TRIP_WRITE_TOOLS`) refetch the trip. Handle 429 (40 msgs/h) and `defaultModel === null` (no provider key) with a clear empty state. Render assistant text as plain/limited markdown; only http(s) links tappable.

### 7.9 Extracts

Sources list (name, url, question, last run, `lastError`), create/edit/delete (≤50), Run / Run live (disabled with explanation when `enabled=false`), pending result card rendered from `html` (already sanitized — still render in an isolated web view or sanitized-HTML component; do not enable JS) with Accept / Discard, history of accepted results, "Copy Markdown".

### 7.10 Settings

Theme (system/light/dark), reader defaults (same controls as the reader panel), account (name/email from Clerk, sign out), data (export library JSON via `/api/library/export` → share sheet; clear local cache; "Delete all library data" → `DELETE /api/library` with typed confirmation), sync issues, about/version, link to web app.

### 7.11 Auth

`@clerk/expo` (`@clerk/clerk-expo` is deprecated) with `expo-secure-store` token cache and Clerk's experimental resource cache so a signed-in user can open the app offline. Sign-in uses **hosted authentication** (`useHostedAuth`, in-app browser, works in Expo Go), which offers whatever methods the Clerk instance enables — no per-method UI to build. Prerequisite: enable the Native API and register the bundle id / package on Clerk's Native applications page. Route groups: `(auth)` for sign-in/up, `(app)` for the tabs; redirect based on `isSignedIn`. API client gets a fresh token per request via `getToken()` (cached by Clerk; do not store JWTs yourself). Sign-out wipes the SQLite user data, outbox (after warning if non-empty), query cache and SecureStore entries.

### 7.12 Non-functional

- Cold start to interactive Library from cache ≤ 1.5 s on a mid-range phone with 1,000 items; list is virtualised (`FlashList`/`FlatList`); no body HTML in list rows.
- All network calls: 15 s timeout (60 s for chat stream), single retry with jitter on network errors for idempotent GETs only; mutations rely on the outbox or explicit retry.
- Accessibility: dynamic type respected outside the reader, reader font size in-app; VoiceOver/TalkBack labels on all icon buttons; 44 pt targets; contrast AA in all paper tones; `prefers-reduced-motion` honoured.
- Privacy: no analytics SDK in v1; don't log article content or tokens; redact URLs with query strings in error reports.
- Security: tokens only in SecureStore; reader HTML sandboxed (no JS beyond the shell, navigation intercepted); only open `http(s)` URLs externally; use HTTPS API URL (ATS/cleartext off in release).

---

## 8. Navigation (Expo Router)

```
src/app/
  _layout.tsx                 providers: Clerk, QueryClient, gesture/safe-area, DB init
  (auth)/sign-in.tsx, sign-up.tsx
  (app)/_layout.tsx           auth guard + bootstrap gate
  (app)/(tabs)/_layout.tsx    Library · Feeds · Shelves · Vault · More
  (app)/(tabs)/index.tsx      Library
  (app)/(tabs)/feeds.tsx
  (app)/(tabs)/shelves.tsx
  (app)/(tabs)/vault.tsx
  (app)/(tabs)/more.tsx       Trips, Extracts, Settings, Sync issues
  (app)/article/[id].tsx      Reader (fullscreen stack)
  (app)/shelves/[kind]/[id].tsx
  (app)/trips/index.tsx, trips/[id].tsx (board + chat)
  (app)/extracts.tsx
  (app)/settings.tsx, sync-issues.tsx
  (app)/add.tsx               modal
```

Deep links: `kamimobile://article/<id>`, `kamimobile://save?url=…`, `kamimobile://shelves/<movies|series|books>/<id>`, `kamimobile://trips/<id>`. Keep shelf URL segments identical to web (`movies/series/books/wishlist`).

---

## 9. Configuration & environments

| Var (`EXPO_PUBLIC_*`) | Purpose |
|---|---|
| `EXPO_PUBLIC_API_URL` | Web backend origin (dev: LAN IP of `pnpm dev` on :8080 — also required for device builds; prod: deployed URL) |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | Same Clerk instance as web (`pk_…`) |

`app.json`: set real `name`, `slug`, `ios.bundleIdentifier`, `android.package`, scheme `kamimobile`, splash colour from the paper palette (not Expo blue), plugins for secure-store, share intent, fonts. `eas.json` profiles: `development` (dev client, internal), `preview` (internal), `production`. Local dev needs a **development build** (native modules) — Expo Go is insufficient once the share extension and Clerk native modules land.

---

## 10. Testing & quality

- Unit (Jest via `jest-expo`): API client (error mapping, token injection, 401 retry), outbox (ordering, coalescing, id remap, backoff), highlight quote-anchoring, trip date math, status enum mapping, URL normalisation.
- Integration: mock-server tests (MSW) for bootstrap paging and offline → online replay.
- Manual device matrix per milestone: iPhone (current iOS), mid-range Android; light/dark/paper tones; airplane-mode script (save → archive → highlight → reconnect).
- CI: `npx tsc --noEmit`, `npx expo lint`, `jest`, `npx expo-doctor`. Add a `typecheck` and `test` script to `package.json`.

---

## 11. Risks & open verifications

1. Bearer-token acceptance by `clerkMiddleware`/`auth()` and CSRF behaviour (M0) — blocks everything.
2. Payload size of `/api/library` pages with full HTML for big libraries — may need a backend `bodies=false` mode.
3. RN streaming for the trip agent (`expo/fetch` + AI SDK v7 `useChat` transport) — prototype early in M7; fallback is non-streaming polling of `GET /chat`.
4. Reader technology (DOM component vs WebView vs RN renderer) — spike in M5 before building highlights.
5. Share Extension requires a native dev build and App Group entitlements — needs an Apple Developer account (§15).
6. Clerk Expo SDK compatibility with Expo SDK 57 / RN 0.86 / React 19.2 — check before M2.
7. TMDB / Firecrawl / LLM keys are optional on the server; every dependent screen needs a graceful "not configured" state.

---

## 12. Milestones & acceptance criteria

**M0 — Backend readiness (web repo, own PR).** §4.3. *Accept:* the three `curl` checks; tests added; docs updated.

**M1 — Foundations (mobile).** Fix the `tsc` error; real app identity in `app.json`; `eas.json`; env handling; ESLint/tsc/jest scripts; add deps via `npx expo install` (`@clerk/clerk-expo`, `expo-secure-store`, `@tanstack/react-query`, `@react-native-community/netinfo`, `expo/fetch` usage, `zod`); font files; theme tokens reconciled with paper tones (§7.2). *Accept:* clean `tsc`/lint/test; dev build runs on iOS + Android.

**M2 — Auth + API client.** Sign-in/up/out, guarded routes, `api/` modules copied from web, `/api/library?limit=1` called with a real token, 401 handling. *Accept:* sign in on device with the web account; library count from server shown in Settings; sign-out clears everything.

**M3 — Library online + SQLite cache.** Bootstrap paging, local `items`/`folders`, list/filters/search, item actions via outbox (online path), folders/tags CRUD. *Accept:* library matches web for the same account; all item mutations show up on web after refresh; killing the app mid-bootstrap resumes cleanly.

**M4 — Offline + capture.** Outbox with replay and sync-issues screen; in-app paste save with extraction + link-only fallback; share sheet capture; image prefetch. *Accept:* airplane-mode script passes (save link, archive, favourite, edit note, highlight → reconnect → all appear on web exactly once); share from Safari/Chrome saves within 2 taps.

**M5 — Reader.** Per §7.2 including spike decision, preferences, highlights (server shape, ops), progress/resume, TTS, pending-extraction items. *Accept:* highlights created on mobile render identically on web and vice-versa; reader works fully offline with images previously opened; no crash on a 20k-word article.

**M6 — Feeds + Vault.** *Accept:* feed refresh loop with 429 handling; save-from-feed lands in the library; vault edits sync.

**M7 — Shelves.** Lookups, add, status, detail, episodes, book progress, watch providers. *Accept:* parity with web for the same account (counts equal, episode ticks reflect on web).

**M8 — Trips + Extracts.** *Accept:* create trip, edit board, chat streams tokens and the board refreshes after tool writes; extract run → accept/discard; both degrade gracefully when keys are missing.

**M9 — Polish & release.** Accessibility pass, empty/error states, performance budget (§7.12), App Store / Play metadata, EAS production build, crash-free smoke run. *Accept:* §7.12 numbers met; store-ready builds.

---

## 13. Done definition (every milestone)

Typecheck, lint, tests green; no `console.error` noise in the happy path; works signed-out → signed-in → signed-out; works offline where specified; README "Status" section updated; no secrets committed; PR description lists assumptions and any **VERIFY** outcomes.

---

## 14. Post-v1 ideas (not scheduled)

Home-screen widgets (recent/unread), iOS share extension with in-extension tag/folder picker, Kindle/EPUB export, push for feed digests (needs backend), journal when the web syncs it, tablet two-pane layouts, Apple Watch TTS controls, server-synced reading progress (needs an endpoint).

---

## 15. Questions for the owner

1. OK to ship backend change **A** in §4.3 (CSRF skip for bearer-without-cookie)? Otherwise we're limited to the `Origin`-header workaround.
2. Which Clerk sign-in methods are enabled (email code, password, Google/Apple)? Apple requires "Sign in with Apple" if any social login is offered on iOS.
3. Apple Developer / Google Play accounts and desired bundle id / package name (suggest `com.sahilfruitwala.kami`).
4. Production API URL and whether the web deployment can serve mobile (rate limits are per user, shared with web).
5. Should reading progress sync across devices? (Needs a new backend endpoint; v1 keeps it local like web.)
6. Is Expo-web a target (needs CORS), or native only?
7. Are TMDB, Firecrawl and an LLM provider key configured on the production server (affects Shelves search, Extracts, Trips agent)?
