# KAMI Mobile

A calm read-later app built with Expo (SDK 57), Expo Router and TypeScript. See `docs/SPEC.md` and `docs/DESIGN.md`.

```bash
pnpm install
pnpm start        # then press i / a / w
pnpm lint && pnpm typecheck && pnpm test
```

## Status

- **Onboarding & sign-in:** first-run welcome pages, then Clerk hosted sign-in / sign-up (`src/app/onboarding.tsx`, `src/app/sign-in.tsx`, guards in `src/app/_layout.tsx`). Without `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` the app runs local-only and skips sign-in.
- **Library, Reader, Vault, Add** run on a local SQLite store (`src/lib/db/`) with an offline write queue (`src/lib/sync/`, exponential backoff, `retry-after`). Library has swipe archive / favourite, pull-to-refresh, a copied-link banner, offline banner, collections with an Up Next list, sorting and filters, and Folders & tags (Settings tab).
- **Reader:** the article is rendered in an Expo DOM component (`src/components/reader/reader-body.tsx`) so highlighting uses the platform's text selection — long-press a word, drag the handles, pick an ink. Highlights are quotes anchored like the web (`src/lib/reader-html.ts`).
- **Capture:** share sheet (expo-sharing share extension / Android intent → `src/app/share.tsx`), `kamimobile://save?url=…`, single or bulk paste (≤50 links). Saves confirm with a toast and Undo.
- **Offline:** each sync also downloads the text of every article in the background (`src/lib/sync/offline-text.ts`); article images are kept in an on-device store when an article is saved or opened (`src/lib/reader-images.ts`); link-only saves are fetched again when the connection returns.
- **Shelves** use the KAMI API with React Query. Rate limits and features without a server key get clear messages (`src/lib/api/errors.ts`).
- **Feeds, Extracts and Trips were removed** to match the web app (which dropped them in 2.0.0 / 2.2). Gist, Tidy and auto-tag are in the reader (the sparkles button, shown when the server has AI on for the account). **Compass** (Today check-ins, Goals with milestones, Habits with backfill) is a tab, using the web's calculation code copied into `src/lib/compass/`. **Narration** (server-made audio via `expo-audio`: create in a voice, follow progress, play with lock-screen controls and a place that syncs with the web) appears under the reader's headphones button when the server has it, next to the phone's own voice. The phone's voice is free and works offline: the local module `modules/phone-voice` saves its speech as a file, kept for the three newest articles. Both keep playing outside the reader, with a mini player.
- **Tests:** Jest with `jest-expo` (`src/lib/__tests__/`); CI runs typecheck, lint, tests and `expo-doctor`.

The share extension and Clerk need a development build (`eas build --profile development`). Set `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` and `EXPO_PUBLIC_API_URL` in `.env`; the web repo already accepts bearer tokens (`src/start.ts`).

`expo start --web` works for quick previews (single-page output); web is not a release target.

See `docs/PARITY.md` for the web-parity plan, what is on mobile now and what is not (section 7), and `docs/ROADMAP.md` for what is left.

To release to the App Store, follow `docs/APP_STORE.md`.
