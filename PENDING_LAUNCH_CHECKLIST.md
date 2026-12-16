# MindBid — Pending Launch & App Store Submission Checklist

This document tracks the remaining **pre-submission polish items (Section B)** and **external portal/account setup items (Section C)** required before submitting **MindBid** (`com.mindbid.app`) to TestFlight and the Apple App Store.

> All core gameplay, live Supabase multiplayer, security hardening (`001`–`005`), responsive all-iPhone layouts, race-condition guards, Game-Studio UI, Mystery Square, Match-Point alerts, Win Streaks, and 100% unit test coverage are **complete**.

---

## Section B — In-App & Build Prep (Coding / Assets Pending)

### B1. Add In-App Privacy Policy & Terms of Service Links — ✅ DONE
- Wired clickable **Privacy Policy**, **Terms of Use**, and **Support** links (`https://senthilmkm.github.io/MindBid/...`) via centralized `LEGAL_URLS` in `src/engine/constants.ts` into both `app/paywall.tsx` and `app/(tabs)/profile.tsx`.
- Enable GitHub Pages (`Settings → Pages → Branch: main → Folder: /docs`) on `https://github.com/senthilmkm/MindBid` so those URLs serve live over HTTPS.

### B2. Custom 1024×1024 App Icon (`assets/icon.png`) — ✅ DONE
- Generated and installed full-bleed `1024 × 1024 px` opaque 24-bit RGB PNG (`assets/icon.png`, zero alpha channel, no rounded corners) plus matching `assets/splash-icon.png`, `assets/favicon.png`, `assets/android-icon-foreground.png`, and `docs/icon.png`.
- Marketing & Support website files are ready in `docs/` (`docs/index.html`, `docs/support.html`, `docs/privacy.html`, `docs/terms.html`) with `senthil930@gmail.com` as support contact.

### B3. Create `eas.json` for Cloud iOS Builds from Windows — ✅ DONE
- Created `eas.json` with `development`, `preview` (TestFlight `distribution: "store"`, `autoIncrement: true`), and `production` (App Store release) profiles plus OTA update channels.
- Remaining 1-time CLI link from Windows PowerShell: `npx eas-cli login` → `npx eas-cli init` → `npx eas-cli update:configure` → set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_REVENUECAT_IOS_KEY` in Expo Environment Variables → `npx eas-cli build --platform ios --profile preview`.

---

## Section C — External Portal & Account Setup (Phase 5 Launch)

### C1. App Store Connect — Create App & `$9.99` Lifetime Pass IAP — ✅ DONE
- Registered explicit Bundle ID `com.mindbid.app` with **In-App Purchase**, **Push Notifications**, and **Sign In with Apple** capabilities.
- Created **MindBid** in App Store Connect with GitHub Pages Marketing, Support, and Privacy Policy URLs.
- Created Non-Consumable IAP `mindbid_lifetime_pass` (`$9.99`) and reusing team-wide App Store Connect In-App Purchase `.p8` Key.

### C2. RevenueCat Setup & Live API Key — ✅ DONE
- Created **MindBid** project on RevenueCat connected to `com.mindbid.app` with App Store Connect In-App Purchase `.p8` key.
- Configured Product `mindbid_lifetime_pass` → Entitlement `lifetime` → Default Offering `$rc_lifetime`.
- Configured Supabase Webhook pointing to `revenuecat-webhook` Edge Function.
- Saved `EXPO_PUBLIC_REVENUECAT_IOS_KEY` in local gitignored `.env` (also add to Expo EAS Environment Variables before cloud build).

### C3. Host Privacy Policy & Terms of Service (`https://`) — ✅ DONE
- Published `docs/` via GitHub Pages on `https://github.com/senthilmkm/MindBid`:
  - Marketing: `https://senthilmkm.github.io/MindBid/`
  - Support: `https://senthilmkm.github.io/MindBid/support.html`
  - Privacy Policy: `https://senthilmkm.github.io/MindBid/privacy.html`
  - Terms of Use: `https://senthilmkm.github.io/MindBid/terms.html`

### C4. Supabase Production Configuration & Edge Functions — ✅ DONE
1. **Sign in with Apple:** Enabled in Supabase Auth Providers with Authorized Client ID `com.mindbid.app`.
2. **Edge Functions Deployed & Verified Live (6/6 checks passed):**
   - `revenuecat-webhook` (JWT verify OFF; protected by fail-closed `Authorization: Bearer <REVENUECAT_WEBHOOK_SECRET>`)
   - `send-turn-push` (JWT verify ON + `SUPABASE_SERVICE_ROLE_KEY` check; supports Supabase DB Webhooks for 24h Take-Turns push alerts)
3. **Secrets Configured:** `REVENUECAT_WEBHOOK_SECRET` set in Supabase Edge Function Secrets (`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` auto-injected).

### C5. Build, TestFlight & App Store Submission (From Windows)
1. Install EAS CLI & log in:
   ```powershell
   npm install -g eas-cli
   eas login
   ```
2. Set EAS environment secrets (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_REVENUECAT_IOS_KEY`).
3. Build for TestFlight:
   ```powershell
   eas build --platform ios --profile preview
   eas submit --platform ios --latest
   ```
4. Test on a real iPhone via **TestFlight**:
   - Sandbox purchase & restore of `mindbid_lifetime_pass` (`$9.99`).
   - Sign in with Apple backup & account restore.
   - Delete Account Permanently end-to-end flow.
   - Live 2-player online match + Private Friend Room (`Live` & `Take Turns`).
5. Prepare App Store Listing:
   - 6.9" (Pro Max) & 6.5" iPhone screenshots (Play Lobby, Live Match Arena with Mystery Square, Dramatic Reveal, View Board & Bids, Daily Duel Leaderboard).
   - Age Rating: **4+** (no violence, no real-money gambling, no user-generated free text chat).
   - App Privacy Nutrition Label: User ID & Purchase History (not linked to tracking; zero third-party ads).
6. Submit for **App Store Review**!
