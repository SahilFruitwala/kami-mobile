# KAMI Mobile — Design Document

> Audience: Claude Code (and humans) building the KAMI mobile app.
> Companion: [`SPEC.md`](./SPEC.md) defines *what* to build (requirements, screens, API contract, acceptance criteria). This document defines *how it should look, feel and be structured*.
> Read both before writing code. Where they conflict, SPEC.md wins on behaviour and this file wins on visuals.

---

## 1. Product summary

KAMI is a calm, personal **read-later library**: save articles and X posts, read them distraction-free, highlight, and organise. It also follows RSS/newsletters, tracks movies/TV/books on shelves, and plans trips. The web app exists (`/home/user/kami`, TanStack Start + Clerk + Postgres). The mobile app is a **native companion** that uses the **same backend and the same account**.

**Mobile's job is to be the best place to *read* and the fastest place to *save*.** Everything else is secondary.

### Principles

1. **Reading first.** The reader is the hero screen; every other screen exists to get you into it.
2. **Capture in two taps.** Share sheet → saved. No forms, no confirmation dialogs.
3. **Calm.** No badges screaming, no streaks, no gamification. Warm paper tones, generous whitespace, restrained motion.
4. **Offline by default for reading.** Anything saved is readable on a plane. Writes made offline sync later without the user caring.
5. **Server is the source of truth.** The app never invents data the server owns (article extraction, feed polling, lookups). It caches and queues, it does not fork logic.
6. **One account, one backend.** No mobile-only data model.

### Non-goals (v1)

- No separate backend, no on-device article extraction.
- No social/sharing features, no shared shelves editing UI beyond read/write of own lists.
- No journal (paused on web: local-only, no server sync — see §10 of SPEC).
- No tablet-optimised layouts beyond not-breaking; no widgets/watch (v2 ideas listed in SPEC §14).

---

## 2. Technology decisions

| Concern | Decision | Why |
|---|---|---|
| Framework | **React Native + Expo (SDK current stable), TypeScript strict** | Team already writes React/TS; shares types/Zod with web; Expo gives share extensions, OTA, EAS builds |
| Navigation | **Expo Router** (file-based) | Mirrors web's file routing; deep links for free |
| Server state | **TanStack Query v5** + persisted cache (MMKV or SQLite persister) | Same library as web; offline cache + mutation queue |
| Local DB | **expo-sqlite** (+ Drizzle ORM sqlite driver, optional) for article bodies & highlights | Large HTML bodies don't belong in AsyncStorage |
| Small state | **Zustand** for UI prefs (reader font, paper tone, theme) persisted in MMKV | Same as web |
| Auth | **Clerk Expo SDK (`@clerk/clerk-expo`)** with `expo-secure-store` token cache | Same identity provider as web; see SPEC §4 for the required backend change |
| Validation | **Zod** schemas copied/shared from `src/lib/api/types.ts` & services | Single contract |

---

## 3. Information architecture

Five tabs, reading-first:

| Tab | Contents | Primary action |
|---|---|---|
| Library | Inbox / Archive / Favorites, folders, tags, search | Save a link (paste, share sheet) |
| Feeds | Subscriptions, entries (unread / all / saved) | Pull to refresh; swipe to save |
| Shelves | Movies, Series, Books, Wishlist | Add via lookup |
| Vault | All highlights across articles | Edit note / export |
| More | Trips, Extracts, Settings, Sync issues | — |

Pushed screens (no tab bar): Reader, Shelf item detail, Trip board (+ agent chat), Extract source. Modals: Add / paste link, tag & folder pickers, reader preferences sheet, colour popover.

## 4. Visual language

- Warm paper neutrals; the reader follows its **paper tone** (pale / aged / sumi) independently of the app theme (see `ThemeOverride` in `src/hooks/use-theme.ts`). Tokens live in `src/constants/theme.ts`; no hard-coded colours, spacing or font sizes in screens.
- Highlight inks match the web: **vermilion, bamboo, sumi**.
- Typography: serif for reading (Newsreader / Literata / Source Serif), a quiet sans (Atkinson / Figtree) for UI and as a reader option. Ship the font files; don't rely on system fallbacks.
- Motion: short fades and sheet transitions only (Reanimated); no bouncing, confetti or streak UI. Respect reduced-motion. The one exception is the **shelf** (below): "the object moves, the world fades" — the thing taken off the shelf gets real 3D motion, everything around it only changes opacity.
- **Shelves as objects.** Library articles and Shelves books are book spines; movies are VHS clamshells; series are slim DVD cases. Tapping one lifts it, turns it to its cover while it flies to the centre, and swings the case open onto a details page (bookplate / cassette / spinning disc); "Put it back" reverses it and drops it into the gap it left. Colour lives in the spines (per-tag families in `src/constants/shelf.ts`); chrome stays neutral. Components: `src/components/shelf/`. With reduce motion on, all of it becomes a 150 ms cross-fade.
- Iconography: SF Symbols on iOS, Ionicons fallback elsewhere; 44 pt touch targets.

## 5. Key screens

1. **Library** — large title, Shelf / List switch (remembered), stats line, search field, filter chips (Inbox · Archive · Favorites · folders · tags), one run of shelves that fills each row and wraps to the next by screen width (spines coloured by first tag; tag chips filter) or, in List, rows with title, site, reading minutes, tag chips, progress hairline; swipe left = archive, swipe right = favourite; select mode for bulk actions; clipboard banner "Save copied link?"; sync-pending dot when the outbox is non-empty.
2. **Reader** — chrome hides on scroll; top bar (back, progress, actions menu); bottom bar (preferences `Aa`, TTS, highlights list). Text selection shows a three-ink popover. Tapping a highlight opens a note sheet. End-of-article card: Archive · Favourite · Tag · Open original.
3. **Feeds** — feed filter header, entry cards with excerpt and image, unread dot, per-feed error badge, "Add feed" and newsletter address in the header menu.
4. **Shelves** — chips for the four kinds, Shelf / List switch, status filter; on Shelf, everything together on wrapping shelves (VHS tapes, DVDs, books; wishlist stays a list), opening onto the poster sleeve beside the cassette / disc; detail page with hero image, status actions, notes, episode tracker or page progress, "Where to watch".
5. **Vault** — highlights grouped by article, ink filter, search, swipe to delete (with undo).
6. **Trips** — card list; board with Details / Hotels / Itinerary segments and a floating Agent button opening the chat as a sheet that streams replies and shows tool-status chips.
7. **Extracts** — source cards with question, last-run status; pending result card with Accept / Discard.
8. **Settings / Sync issues** — grouped native list; failed ops with Retry / Discard.

## 6. Reader architecture

```
LibraryItem.contentHtml (SQLite) ─► sanitized shell (HTML + CSS vars for tone/font/size)
                                      ├─ highlight pass: wrap first whitespace-tolerant match of each Highlight.text in <mark data-id data-color>
                                      ├─ selection → postMessage {text, rect} → native popover
                                      └─ scroll → postMessage {progress} → local progress table
```

- Technology (spike in M5): Expo DOM component or `react-native-webview` so the web's `highlight-html.ts` logic is reused. JS is limited to the shell's own script; link taps are intercepted and opened with `expo-web-browser`.
- Everything the reader needs is local: HTML, images (disk cache), fonts, highlights.
- Highlight writes are optimistic and go through the outbox as `highlightOps` (`add` / `update` / `remove`).
- TTS walks sentence ranges and highlights the current one; the existing `sentenceRanges` helper in `src/lib/highlights.ts` can be kept for this.

## 7. Component inventory

Existing (keep, restyle via tokens): `ArticleRow`, `Cover`, `ThemedText`, `ThemedView`, and the primitives in `ui.tsx`.
New: `ScreenHeader`, `FilterChips`, `SwipeRow`, `Sheet` (via `@expo/ui` BottomSheet), `InkPopover`, `OfflineBanner`, `SyncDot`, `EmptyState`, `ErrorState`, `Skeleton`, `TagInput`, `FolderPicker`, `ShelfCard`, `EpisodeGrid`, `ProviderList`, `TripDayCard`, `ChatBubble`, `ToolStatusChip`.

## 8. States every screen must handle

Loading (skeleton, never a spinner-only screen), empty (with the one action that fixes it), offline (banner + cached content), error (message from the API's `{ error }`, Retry), rate-limited (429 → "Try again in N minutes"), feature not configured on the server (Extracts / Trips agent / TMDB lookups → explanatory empty state, controls disabled).
