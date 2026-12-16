# MindBid — Pending Launch & App Store Submission Checklist

This document tracks the remaining **pre-submission polish items (Section B)** and **external portal/account setup items (Section C)** required before submitting **MindBid** (`com.mindbid.app`) to TestFlight and the Apple App Store.

> All core gameplay, live Supabase multiplayer, security hardening (`001`–`005`), responsive all-iPhone layouts, race-condition guards, Game-Studio UI, Mystery Square, Match-Point alerts, Win Streaks, and 100% unit test coverage are **complete**.

---

## Section B — In-App & Build Prep (Coding / Assets Pending)

### B1. Add In-App Privacy Policy & Terms of Service Links
- **Why:** Apple App Store Review Guidelines **3.1.2** (In-App Purchases) and **5.1.1** (Privacy / Sign in with Apple) require tappable **Privacy Policy** and **Terms of Use** links inside the app (both on the Paywall and in Profile/Settings).
- **Files already written:**
  - `docs/privacy.html`
  - `docs/terms.html`
- **Pending code change:**
  - Once hosted at public `https://` URLs (see C3), add clickable **Privacy Policy** and **Terms of Use** `Linking.openURL(...)` links to:
    - `app/paywall.tsx` (in the footer below `Restore Purchases`)
    - `app/(tabs)/profile.tsx` (above `Delete Account Permanently`)

### B2. Custom 1024×1024 App Icon (`assets/icon.png`) — ✅ DONE
- Generated and installed full-bleed `1024 × 1024 px` opaque 24-bit RGB PNG (`assets/icon.png`, zero alpha channel, no rounded corners) plus matching `assets/splash-icon.png`, `assets/favicon.png`, `assets/android-icon-foreground.png`, and `docs/icon.png`.
- Marketing & Support website files are ready in `docs/` (`docs/index.html`, `docs/support.html`, `docs/privacy.html`, `docs/terms.html`) with `senthil930@gmail.com` as support contact.

### B3. Create `eas.json` for Cloud iOS Builds from Windows — ✅ DONE
- Created `eas.json` with `development`, `preview` (TestFlight `distribution: "store"`, `autoIncrement: true`), and `production` (App Store release) profiles plus OTA update channels.
- Remaining 1-time CLI link from Windows PowerShell: `npx eas-cli login` → `npx eas-cli init` → `npx eas-cli update:configure` → set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_REVENUECAT_IOS_KEY` in Expo Environment Variables → `npx eas-cli build --platform ios --profile preview`.

---

## Section C — External Portal & Account Setup (Phase 5 Launch)

### C1. App Store Connect — Create App & `$9.99` Lifetime Pass IAP
1. Sign in to [App Store Connect](https://appstoreconnect.apple.com) → **My Apps → New App**:
   - **Platform:** iOS
   - **Name:** `MindBid`
   - **Primary Language:** English (U.S.)
   - **Bundle ID:** `com.mindbid.app`
   - **SKU:** `mindbid-ios-001`
2. Go to **Monetization → In-App Purchases → + Create**:
   - **Type:** **Non-Consumable** (one-time purchase, never renews)
   - **Reference Name:** `MindBid Lifetime Pass`
   - **Product ID:** `mindbid_lifetime_pass` *(must match `src/services/purchases.ts`)*
   - **Price:** `$9.99` (USD Tier)
   - **Display Name:** `MindBid Lifetime Pass`
   - **Description:** `Unlock unlimited Ranked 1v1 online matches and all 6 custom board themes forever. One-time purchase, zero ads.`
   - Upload a screenshot of the Paywall screen for App Review.
3. In **Apple Developer Portal → Certificates, Identifiers & Profiles → Identifiers → `com.mindbid.app`**:
   - Enable **Sign in with Apple** capability.
   - Enable **Push Notifications** capability.
   - Enable **In-App Purchase** capability.

### C2. RevenueCat Setup & Live API Key
1. Sign in to [RevenueCat](https://app.revenuecat.com) → create project **MindBid**.
2. Add **iOS App Store** app (`com.mindbid.app`) and upload your App Store Connect **In-App Purchase Key (`.p8`)** + **App-Specific Shared Secret**.
3. Create:
   - **Product:** `mindbid_lifetime_pass`
   - **Entitlement:** `lifetime` *(must match `LIFETIME_ENTITLEMENT_ID` in `src/services/purchases.ts`)*
   - **Offering:** `default` containing package `$rc_lifetime` → `mindbid_lifetime_pass`.
4. Copy the **Apple Public API Key** (`appl_...`) into:
   - Local `.env`: `EXPO_PUBLIC_REVENUECAT_IOS_KEY=appl_...`
   - Expo EAS Secrets: `eas secret:create --name EXPO_PUBLIC_REVENUECAT_IOS_KEY --value appl_...`
5. Configure **RevenueCat Webhook** pointing to your deployed Supabase Edge Function:
   - URL: `https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/revenuecat-webhook`
   - Authorization Header: `Bearer <YOUR_REVENUECAT_WEBHOOK_SECRET>`

### C3. Host Privacy Policy & Terms of Service (`https://`)
- Host `docs/privacy.html` and `docs/terms.html` on a free static HTTPS host (GitHub Pages, Cloudflare Pages, or Vercel), e.g.:
  - `https://<your-domain>/privacy.html`
  - `https://<your-domain>/terms.html`
- Enter the Privacy Policy URL in **App Store Connect → App Privacy** and wire both URLs into the app (Section B1).

### C4. Supabase Production Configuration & Edge Functions
1. **Enable Sign in with Apple** in Supabase Dashboard → **Authentication → Providers**:
   - Turn ON **Apple** and add `com.mindbid.app` under Authorized Client IDs.
2. **Deploy Edge Functions** (via Supabase CLI or Dashboard):
   - `supabase/functions/revenuecat-webhook/index.ts`
   - `supabase/functions/send-turn-push/index.ts`
3. **Set Edge Function Secrets** in Supabase Dashboard → Edge Functions → Secrets:
   - `REVENUECAT_WEBHOOK_SECRET=<your-shared-secret>`
   - `SUPABASE_SERVICE_ROLE_KEY=<from Project Settings → API>`
4. *(Optional)* Add a Database Webhook on `public.matches` (`UPDATE` events for `friend_async` matches) pointing to `send-turn-push` so 24-hour Take-Turns players receive push notifications when their friend locks a bid.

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
