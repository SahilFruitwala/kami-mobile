# Releasing to the App Store

What is already set up in the repo, and the steps only the account owner can do. Written 2026-12-29 against the App Review Guidelines of that date.

## Before the first build

1. **Deploy the server half** ([kami PR 150](https://github.com/SahilFruitwala/kami/pull/150)). The app calls `DELETE /api/account` and opens `/privacy` and `/support`; Apple checks all three. Read the privacy policy first and correct anything that isn't true of production. Set `VITE_SUPPORT_EMAIL` in Vercel to an address you are happy to publish.
2. **Apple Developer Program:** an active membership ($99 a year), with the latest agreements accepted in App Store Connect.
3. **Clerk, production instance** ([dashboard](https://dashboard.clerk.com)). Checked from its public settings on 2026-12-29: the domain in `eas.json`'s key is live and is the production instance, the Native API is on, and sign-in is email and password only.
   - **Sign-up is in waitlist mode**, so nobody new can make an account in the app. Open it before release (Restrictions), or people who download KAMI get no further than the waitlist.
   - [Native applications](https://dashboard.clerk.com/~/native-applications): add the iOS app, with your Team ID and the bundle ID `com.sahilfruitwala.kami`.
   - On the same page, under **Allowlist for mobile SSO redirect**, add `com.sahilfruitwala.kami://callback`. It is the only address the iOS app sends. Without it, sign-in fails with "The current redirect url … does not match an authorized redirect URI". Fixing it needs no new build.
   - If you ever turn on Google or another social sign-in, turn on **Sign in with Apple** too. Guideline 4.8 requires it.
4. **Expo:** `npx eas-cli@latest login`, then `npx eas-cli@latest init`. It adds the project ID to `app.json`; commit that.

## Build and submit

```bash
npx eas-cli@latest build --platform ios --profile production   # signs in to Apple and makes the certificates
npx eas-cli@latest submit --platform ios --latest              # to TestFlight; creates the app record the first time
npx eas-cli@latest metadata:push                               # listing text from store.config.json
```

- The build stops early if it would point at a local server or at Clerk's development instance (`scripts/check-release-env.mjs`).
- Build numbers go up by themselves. For a new release, raise `version` in `app.json`.
- "KAMI" alone is probably taken, so the listing is called **KAMI: Read Later**. If that is taken too, change `title` in `store.config.json`. The name under the icon stays KAMI.

## Test on a real iPhone (TestFlight)

- [ ] Sign up, sign in and sign out against production
- [ ] Share a page from Safari to KAMI
- [ ] Read a saved article in airplane mode
- [ ] Play narrated audio, lock the phone, and check it carries on with lock screen controls
- [ ] Say "Not now" to AI features, then allow them, then turn them off in Settings
- [ ] Delete a throwaway account; signing in with it again must fail or start empty

## In App Store Connect

**Screenshots:** 6.9-inch iPhone (1320 × 2868), one to ten. Good ones: Library, Reader, a highlight, Shelves, Compass. The app is iPhone only, so no iPad screenshots.

**App Privacy** (matches the privacy manifest in `app.json` and the policy). Tracking: no. Each is linked to the user and used for app functionality only:

| Data | Type in the form |
|---|---|
| Name, email address | Contact Info |
| User ID | Identifiers |
| Articles, highlights, notes, shelves, goals | User Content: Other User Content |

**Age rating:** answer the questionnaire yourself. The answers that aren't "none" are the ones about web content (people can save and open any page) and user-generated content (shared shelves, for people who were invited).

**Export compliance:** nothing to answer. The app declares that it uses only exempt encryption (HTTPS).

**EU:** choose your trader status, or the app can't be offered there.

**Review information:** make a demo account with an email and password and put it in the sign-in fields. Fill its library, then on the production server run `pnpm ai:grant <email> on` and `pnpm narration:grant <email> 50000`. Without narration the reviewer can't see why the app asks for background audio (guideline 2.5.4). Notes to paste:

> KAMI is a read-later app. An account is needed because the library syncs between the app and the web.
>
> Background audio: open any article, tap the headphones, choose Create audio, then Play. It continues when the phone is locked.
>
> AI features are optional. The app asks for permission, naming the services, before any article is sent to one: tap the sparkles in an article. Settings > AI features turns it off again.
>
> Account deletion: Settings > Delete account.
>
> Shared shelves are private to people invited with a code; there is no public feed or search. The owner can remove members and items, anyone can leave, and "Report a problem with this shelf" is on each shelf's page.
