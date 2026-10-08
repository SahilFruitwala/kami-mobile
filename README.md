# KAMI Mobile

A calm read-later app built with Expo (SDK 57), Expo Router and TypeScript. See `docs/SPEC.md` and `docs/DESIGN.md`.

```bash
pnpm install
pnpm start        # then press i / a / w
pnpm lint && npx tsc --noEmit
```

## Status

Library, Reader, Vault and Add now run on a **local SQLite store** (`src/lib/db/`) with an offline write queue and sync engine (`src/lib/sync/`) written against the real KAMI API (`src/lib/api/`, mirrored from the web app). Until sign-in and the backend auth change land, nothing is sent: writes stay queued and a few sample articles are seeded in dev (`src/lib/dev-seed.ts`).

Reader: article HTML is converted to native blocks (`src/lib/html-blocks.ts`); highlights are stored as quotes (same model as the web, inks vermilion / bamboo / sumi) and anchored at render time.

Still on the old local mock store (`src/lib/store.ts`): Feeds, Shelves and reader preferences.

Auth: Clerk hosted sign-in via `@clerk/expo` (`src/lib/auth/`). Set `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` and `EXPO_PUBLIC_API_URL` in `.env` to enable it; without them the app runs local-only. Signed-in sessions pull the library and replay queued writes (`src/lib/sync/`). It needs the backend change in `docs/SPEC.md` §4 before the API accepts bearer tokens, and the app must be added on Clerk's Native applications page.

Not yet built: share-sheet capture, Trips, Extracts, TMDB/Open Library lookups, inline formatting (bold/links) in the reader.

See `docs/SPEC.md` for the full plan.
