# MindBid ⚡ — Bluff · Bid · Connect 4

Minimalist 2-minute 5×5 blind-bidding strategy duel game for iOS (built with React Native, Expo Router, TypeScript, and Supabase).

- **iOS Bundle ID:** `com.mindbid.app`
- **Design & Architecture Spec:** [DESIGN_AND_IMPLEMENTATION_PLAN.md](./DESIGN_AND_IMPLEMENTATION_PLAN.md)
- **Launch Checklist:** [PENDING_LAUNCH_CHECKLIST.md](./PENDING_LAUNCH_CHECKLIST.md)
- **Website & Support Docs (GitHub Pages ready):** [`docs/`](./docs/index.html)

---

## Core Features
- **5×5 Blind-Bid 4-in-a-Row:** Both players start with `100⚡` Energy and secretly bid for the active square—both spend what they bid, exact ties lock permanently (`✕`), and `0⚡` baits trap rivals into burning Energy.
- **Mystery Square (`?`):** One hidden surprise square per match (`+25⚡` Jackpot, Full Bid Refund, or Adjacent Double Claim).
- **Game Modes:** Online Ranked 1v1, Private Friend Rooms (`No Timer` default & `Blitz 10s`, Classic or **Shadow Mode** hidden-stack) with **1-Tap Rematch**, Daily Mind Duel global leaderboard, and Offline Practice vs. AI (Steady, Bluffer, Shark — Classic & **Shadow Mode**).
- **Zero Ads · One-Time Lifetime Pass:** 3 free Online Ranked matches/day + unlimited Practice, Daily Duel, and Private Friend Rooms; optional `$9.99` one-time Lifetime Pass (no recurring subscription).

---

## 1. Local Environment Setup

Copy `.env.example` to `.env` and fill in your own Supabase & RevenueCat keys (never commit `.env` to Git):

```powershell
Copy-Item .env.example .env
```

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
EXPO_PUBLIC_REVENUECAT_IOS_KEY=
```

---

## 2. Supabase Database Setup

1. Open your Supabase Dashboard → **SQL Editor → New Query**.
2. Run the SQL migrations in [`supabase/migrations/`](./supabase/migrations/) in numerical order (`001` through `006`).
3. Under **Authentication → Providers**, enable **Anonymous Sign-Ins** (and **Apple** for Sign in with Apple).

---

## 3. Run Locally (iPhone via Expo Go or Browser)

```powershell
npm install --legacy-peer-deps
npx expo start
```

---

## 4. Test Suite & Typecheck (100% Coverage)

```powershell
# TypeScript strict static check
npm run typecheck

# Full Jest regression suite with 100% coverage enforcement
npm run test:coverage
```
