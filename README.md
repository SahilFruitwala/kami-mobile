# KAMI Mobile

A calm read-later app built with Expo (SDK 57), Expo Router and TypeScript. See `docs/SPEC.md` and `docs/DESIGN.md`.

```bash
pnpm install
pnpm start        # then press i / a / w
pnpm lint && npx tsc --noEmit
```

## Status

v1 shell running on a **local mock data layer** (`src/lib/store.ts`, persisted with `expo-sqlite/kv-store`). All data mutations go through that one store so it can be swapped for the KAMI API + an offline outbox.

Implemented: Library (search, inbox/archive/favorites, tags, bulk actions, paste-a-link capture), Reader (typography, paper tones, progress resume, paragraph highlights with colours + notes, text-to-speech, open original), Feeds (unread/all/saved, save to library, add feed), Shelves (movies/series/books/wishlist with progress), Vault (all highlights, edit, export), Settings (theme, reader defaults).

Not yet built (needs the full spec/backend): Clerk auth, real API + outbox sync, OS share-sheet capture, Trips, Extracts, sub-paragraph text-selection highlights, server-side article extraction.
