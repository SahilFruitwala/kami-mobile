# KAMI Mobile — Roadmap & gap analysis

> Snapshot of what stands between the current code and the v1 described in [`SPEC.md`](./SPEC.md) and [`DESIGN.md`](./DESIGN.md), plus the target page and Settings inventory. Written 2026-10-08. Tick items off as they land.

## Where it stands

- **On the real data layer:** SQLite store, outbox, bootstrap paging, API client, Clerk hosted sign-in, Library / Reader / Vault / Add on SQLite, Feeds, Shelves, Trips and Extracts on the API. The mock store is gone.
- **Onboarding + sign-in:** welcome pages → sign-in → app, routed with `Stack.Protected` guards.
- **Reader:** article rendered in an Expo DOM component (`src/components/reader/reader-body.tsx`) — native text selection for highlights.
- `tsc`, `expo lint` and `jest` (jest-expo) are clean; CI runs them plus `expo-doctor` (`.github/workflows/ci.yml`).

## Gaps

### P0 — blocks talking to the server

- [ ] **M0 backend change** (SPEC §4.3, web repo): CSRF skip for bearer-without-cookie. Needs owner sign-off (SPEC §15 Q1).
- [ ] **Environment:** `.env` with `EXPO_PUBLIC_API_URL` (LAN IP for devices) and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`; register `com.sahilfruitwala.kami` on Clerk's Native applications page.
- [x] Sign-out clears the React Query cache (no cross-account feed/shelf data).
- [x] 401 retry fetches a fresh Clerk token (`getToken({ skipCache: true })`) instead of resending the cached one.

### P1 — core v1

- [x] **Shelves on the API:** use `api/shelves.ts` + `api/lookup.ts`; map `planned/active` ↔ `to_try/in_progress` and `series` ↔ `tv` in the API layer; lookup-to-add flow; seasons and watch providers from the API.
- [x] **Reader prefs** moved to `src/lib/prefs.ts` ("Reset demo data" removed).
- [x] Delete `store.ts`, `seed.ts`, `types.ts` once Shelves is on the API.
- [x] **Gloss design** (web's theme): tokens, Newsreader + Inter bundled, pill controls, page headers; Library as a tag bookshelf with Tags and List views; Shelves as VHS / DVD / book / gift spines; paper tones now Pale / Aged / Sumi / White like the web reader.
- [ ] Reader fonts in the DOM component are still system stacks (Serif / Book / Sans / Mono); bundling Newsreader / Literata there needs `@font-face` with asset URIs.
- [x] **AI features** (web parity, shown only when the server's `/api/ai/status` says AI is on): reader Gist (summary, key points, suggested folder/tags), Auto-tag, Remove ads & clutter (saved with Undo), Ask this article (streaming; select a passage → Ask), draft a highlight note; Ask your library with numbered sources + Find by meaning; Your week in reading; vault Patterns (themes, flashcards, CSV/MD export); feed Digest and long-press entry summaries; shelf Suggest with one-tap add; background semantic indexing and Auto-organize (Settings toggle + "Organize existing articles"). Streaming shares `streamUiMessage` (`src/lib/trip-chat.ts`) with the trip agent.
- [ ] Auto-organize after a save from the phone: runs when the library opens, not straight after a share-sheet save (the article may still be in the outbox).
- [x] **Capture:** `expo-sharing` share extension (iOS) + `SEND text/plain` intent (Android), routed by `src/app/+native-intent.tsx` to `share.tsx`; `kamimobile://save?url=` deep link (`save.tsx`); clipboard banner on Library; bulk paste (≤50 URLs → `/api/library/bulk`). Needs a dev build; on iOS the App Group `group.com.sahilfruitwala.kami` is registered by EAS. Saves confirm with a toast + Undo ("Already in your library" for duplicates).
- [x] **Sync issues screen** (`src/app/sync-issues.tsx`): Retry / Discard per op and for all.
- [x] **Library:** pull-to-refresh, swipe archive/favourite, Folders & tags screen (folder CRUD, tag rename/delete everywhere), offline banner, skeleton rows while loading.
- [x] **Outbox:** exponential backoff and `retry-after`; link-only saves re-extracted after the outbox flushes on reconnect / foreground; article images prefetched to an on-device store on save (and kept when opened), so the reader shows them offline.
- [x] **Reader:** DOM component chosen (SPEC risk 4): native long-press + drag selection, widened to whole words, anchored like web `highlight-html.ts`; highlight undo; block-by-block TTS with the current block marked; TTS stops on background; proxy images loaded with the session token.

### P2 — scope & polish

- [x] Trips (board + streaming agent chat) and Extracts screens.
- [x] Tab bar per SPEC §8: More tab replaces Settings.
- [x] Jest (`jest-expo`) and the SPEC §10 unit tests (API client, outbox merge/backoff, tag/highlight ops, trip date math, shelf mapping, URL parsing); `test` script; `expo-doctor` in CI. Still open: MSW integration tests for bootstrap paging / offline replay, and DOM tests for highlight anchoring (`reader-html.ts`).
- [x] Hard-coded `#C0392B` replaced by the `danger` theme token.
- [ ] SF Symbols via `expo-symbols` on iOS (Ionicons/Material on Android); FlashList + the §7.12 cold-start budget (needs measuring on a device). ~~Reduced motion~~ (done: sheets cross-fade, skeleton pulse stops, Reanimated animations follow the system setting).
- [x] 429 "try again in N minutes" and "not configured on the server" states (`src/lib/api/errors.ts`, used by every screen and mutation hook).

## Pages

Tabs: **Library · Feeds · Shelves · Vault · More**

| Route | Page | Contents |
|---|---|---|
| `(tabs)/index` | Library | Search, chips (Inbox/Archive/Favorites/folders/tags), clipboard banner, sync dot, swipe actions, bulk select, + → Add |
| `(tabs)/feeds` | Feeds | Unread/All/Saved, feed picker, entry cards, swipe read/save, pull-to-refresh; menu: Add feed, Manage feeds |
| `(tabs)/shelves` | Shelves | Movies/Series/Books/Wishlist with counts, status filter, poster grid, + → Lookup |
| `(tabs)/vault` | Vault | Highlights by article, ink filter, search, swipe delete + undo, export |
| `(tabs)/more` | More | Trips, Extracts, Sync issues (count), Settings |
| `article/[id]` | Reader | Hiding chrome, actions menu, `Aa` sheet, TTS, highlights list, end-of-article card |
| `add` (modal) | Save link | Single URL or multi-line bulk |
| `library/organize` | Folders & tags | Folder CRUD, tag rename/delete |
| `feeds/manage` | Manage feeds | Subscriptions + error badges, rename/delete, newsletter address (copy/rotate), OPML import/export |
| ~~`feeds/[id]`~~ | Feed entries | Not needed: the Feeds tab's feed picker + "Mark all read" cover it |
| `shelves/add` (modal) | Lookup | TMDB / Open Library search, duplicates check, manual entry fallback |
| `shelves/[kind]/[id]` | Shelf detail | Status, notes, episodes, page/percent progress, where to watch |
| `trips/index`, `trips/[id]`, `trips/[id]/chat` | Trips / board | Itinerary · Hotels · Details; agent chat as a pushed screen |
| `extracts/index`, `extracts/[id]` | Extracts | Sources, run, pending result Accept/Discard |
| `sync-issues` | Sync issues | Failed ops, Retry / Discard / Retry all |
| `settings`, `settings/reader`, `settings/licenses` | Settings | See below |
| `onboarding` | Welcome | Four pages, skip / replay from Settings |
| `sign-in` | Sign in | Hosted Clerk sign-in / sign-up; name prompt after sign-up |
| `save`, `share` | Capture | Deep link and share-sheet landing: save, then open the article |

## Settings

> Built (`src/app/settings/`), including avatar, voice picker, share-sheet behaviour (open / save quietly), "Save images for offline" (+ size and clear) and open-source licenses.

Native grouped list (`@expo/ui` `List` / `Switch` / `Picker` / `Slider`). Keep the paper palette tokens; system colours only for native controls.

1. **Account** — avatar, name, email (Clerk), server library count, Sign out (warns on unsynced writes).
2. **Appearance** — Theme: System / Light / Dark.
3. **Reader** → `settings/reader` — font, size (7 steps), line height, paper tone, default ink, resume where I left off.
4. **Listening** — TTS rate, voice.
5. **Saving** — auto-detect copied links; share-sheet behaviour (open vs save silently).
6. **Sync & storage** — last synced + Sync now, pending writes → Sync issues, offline storage size, Clear local cache, download images for offline.
7. **Data** — Export library (JSON), Export highlights (Markdown / CSV).
8. **Danger zone** — Delete all library data (typed confirmation → `DELETE /api/library`).
9. **About** — version/build, open KAMI on the web, server URL, licenses.

## Suggested order

P0 fixes → Settings + More + Sync issues restructure → Shelves on the API → Capture → Reader → Trips/Extracts → polish.
