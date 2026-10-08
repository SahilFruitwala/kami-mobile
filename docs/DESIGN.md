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
