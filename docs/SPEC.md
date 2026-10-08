# KAMI Mobile — Specification

> Audience: Claude Code (and humans) implementing the KAMI mobile app.
> Companion: [`DESIGN.md`](./DESIGN.md) — visual language, IA, wireframes, component inventory, reader architecture.
> Normative words: **MUST**, **SHOULD**, **MAY** are used in the RFC 2119 sense.
> Facts about the existing backend were verified against the repo at the time of writing (file paths given). Anything marked **VERIFY** is an assumption you must confirm by reading code or testing before relying on it.

---

## 0. How to use this document (instructions for Claude Code)

1. Read `DESIGN.md` and this file fully. Then read `docs/ARCHITECTURE.md`, `docs/DATA-MODEL.md`, `src/lib/api/*.ts`, `src/server/http.ts`, `src/lib/auth/*.ts`.
2. Work **milestone by milestone** (§12). Each milestone ends with its acceptance criteria passing and `pnpm typecheck && pnpm lint && pnpm test` green in both the web package and `mobile/`.
3. **Milestone 0 touches the web backend** and must be its own PR. Do not start mobile screens that need the API until M0 is merged or at least working locally.
4. Commit in small, reviewable steps. Don't refactor unrelated web code. Don't edit applied migrations.
5. When this spec is silent or wrong, prefer the behaviour of the web app, state the assumption in the PR description, and continue; ask the owner only for the items in §15.
6. Never commit secrets. The web `.env` holds Clerk/DB keys; the mobile app only ever uses `EXPO_PUBLIC_*` values.

---

## 1. Goals and scope

### 1.1 Goal

Ship an iOS + Android app that lets a signed-in KAMI user **save, read, highlight and organise articles (online and offline)**, **triage feeds**, and **manage shelves**, backed by the existing KAMI API and account.

### 1.2 In scope (v1)

| Area | v1 scope |
|---|---|
| Auth | Sign in/up/out with the existing Clerk instance |
| Capture | Paste URL; OS share sheet (iOS Share Extension / Android intent); link-only fallback offline |
| Library | List, search, filter (inbox/archive/favorites, folder, tag), archive, favourite, delete, tag, move to folder, note, bulk actions |
| Reader | Offline reading, typography prefs, paper tones, highlights with colours and notes, progress, TTS, open original |
| Feeds | Subscriptions, entries (unread/all/saved), mark read, save to library, refresh, add feed, newsletter address |
| Shelves | Movies, Series, Books, Wishlist: list, add via lookup, status, detail, episode tracking, book progress |
| Vault | All highlights, edit note/delete, export |
| Trips | List, board (details/hotels/itinerary), agent chat |
| Extracts | Sources, run, accept/discard |
| Settings | Theme, reader defaults, export, clear cache, sign out, sync issues |
| Offline | Offline reading + queued writes (outbox) |

### 1.3 Out of scope (v1)

- Journal (paused on web: local-only store, no server sync — `src/lib/journal.ts`; `journal_entries` table is unused). **Do not build.**
- Push notifications, widgets, watch apps, tablet-specific layouts.
