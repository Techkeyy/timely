# Timely

**Your trading apps wait while your Solana bag is quiet. When the market really moves, they open.**

**[Download the APK](https://github.com/Techkeyy/timely/releases/latest/download/timely.apk)** · **[Demo video](https://youtu.be/fkewktmTvdU)** · **[Website](https://gettimely.vercel.app)** · [Judge walkthrough](#judge-walkthrough-3-minutes) · [Screenshots](#what-it-looks-like) · [How I tried to break it](#how-i-tried-to-break-it) · [Mainnet proof](https://solscan.io/tx/45k6fZf9mmBnBDhRkUDGR2axBVjZmrgy95DggVUzip1eezcaEVUcdDhHmUdkBFNQVHreU9eZ9UikGph75qt1JiWp)

Timely is an Android app for Solana Seeker and other Android phones, built for people who check Phantom, Jupiter and DEX Screener fifty times a day and trade because the app is open, not because anything happened.

> *"I only opened it to check. Why did I just buy that?"*

Timely watches your real wallet with CoinGecko prices. While your bag is quiet, opening a trading app shows a Pause card first: your bag, how much it has moved since you locked, and the market. When the move crosses your rule, the apps open freely for ten minutes and a notification tells you why. You can always still get in, but it takes a reason and a few slow breaths, so opening the app is a choice instead of a reflex.

<sub>Built for the CoinGecko × Solana Mobile "Long Tail: Seeker Mobile Apps with CoinGecko Data" track on Superteam Earn. Built from scratch during the hackathon: first commit 7 Dec 2026, all code in this repo is new.</sub>

> **Solana dApp Store:** in review as of 15 Dec 2026, so it may be live by the time you read this. The review of 1.1.0 asked why Timely needs "Display over other apps". It is what puts the Pause card on top of Phantom: Android doesn't let an app open a screen over another one without it ([Android docs](https://developer.android.com/guide/components/activities/background-starts)). Version 1.1.1, submitted on 15 Dec, explains that during setup and drops permissions Timely doesn't use; the rest of the app is the same as 1.1.0. You don't need the store to try Timely: install the [APK above](https://github.com/Techkeyy/timely/releases/latest/download/timely.apk) from your phone's browser.

> **Judges: one APK, straight from your phone's browser.** Download [`timely.apk`](https://github.com/Techkeyy/timely/releases/latest/download/timely.apk), let Play Protect scan it, install, connect a wallet, then open Phantom: the Pause card comes up over the real app. The [3-minute walkthrough](#judge-walkthrough-3-minutes) covers every step. The demo video's phone footage was recorded on 1.0; the screens it shows work the same in 1.1.

---

## Why this exists

Screen-time tools treat every app the same: a timer, then a wall. That fails traders twice. A timer doesn't know the market is calm, and a wall makes you uninstall the app the first time something real happens.

Price alerts have the opposite problem. They tell you to open the app, and they say nothing when nothing happened, which is when most impulse trades happen.

The missing piece is a lock that knows your portfolio:

```
  you reach for Phantom
          |
          v
   bag moved past your rule? ---- yes ---> opens normally (10 min) + notification
          |
          no
          v
   Pause card: your bag, the move since you locked, BTC/ETH today   (CoinGecko)
          |
          +--> "Close Phantom"    -> back to your home screen
          +--> "Open anyway"      -> pick a reason -> breathe 10/30/60 s -> hold 2 s -> 10 min

   any time: Move to USDC (home or the notification) -> one wallet approval, Jupiter swap, you sign
```

## What it does

1. **Reads your real bag.** You connect a wallet once (Mobile Wallet Adapter, Sign in with Solana). The proxy reads the wallet's token accounts over Solana RPC and prices every mint with CoinGecko's onchain token prices.
2. **Locks at a snapshot.** When you turn Timely on, it saves how much of each coin you hold and its price. The move is `Σ amount × price now / Σ amount × price at lock − 1`, so deposits and withdrawals never count as market moves.
3. **Pauses the apps you pick, not just Phantom.** Choose any of the ten trading apps Timely knows: Phantom, Solflare, Backpack, Jupiter, DEX Screener, Binance, Coinbase, Bybit, OKX and Telegram. Wallets and DEX apps are ticked by default. Android's usage access tells Timely when a paused app comes to the front, and it shows the native Pause card on top. On my Galaxy S10+ that took under 0.4 seconds on 14 of 15 opens, and 1.0 second on the slowest.
4. **Opens them when your rule says so.** Rules are any-of conditions: bag up X%, bag down Y% (separate numbers), a coin moving X% in 24 hours, BTC/ETH/SOL crossing a price, and an optional daily window such as 20:00 for 15 minutes. Presets (Calm 10%, Normal 5%, Twitchy 3%) cover most people.
5. **Tells you why.** When a rule fires, a notification says what moved (on 10 Dec: "BTC fell 6.8% in 24h (CoinGecko) · trading apps open for 10 min"), with a **Move to USDC** button.
6. **Adds friction, never a trap.** "Open anyway" asks for a reason, then a breathing countdown that grows with each open that day (10, 30, 60 s), then a 2 s hold. If data is stale or a check fails, Timely fails open.
7. **Strict mode for the hard days.** You sign a pledge in your wallet ("I'm keeping Phantom paused until 22:00") and "Open anyway" disappears. Only a 3-minute emergency open remains. Strict can be extended, never shortened.
8. **Moves to USDC in one approval.** The proxy asks Jupiter for unsigned swaps from your holdings to USDC, refuses any route with more than 3% price impact, keeps 0.02 SOL for fees, and checks your wallet is the only signer. You approve in your own wallet.
9. **Shows you the pattern.** Insights counts pauses, opens anyway and opens by rule per day, with the reasons you gave.

Everything Timely shows about prices comes from CoinGecko and says so on screen ("Data by CoinGecko", with the time).

## What it looks like

| Pause card | Why are you opening it? | Take a breath |
|---|---|---|
| ![The Pause card over Phantom, with the bag, the move since lock and BTC/ETH](docs/screenshots/pause-card.png) | ![Picking a reason before opening anyway](docs/screenshots/reason.png) | ![Breathing countdown before the hold](docs/screenshots/open-anyway.png) |

| Home | Custom rule | Strict mode |
|---|---|---|
| ![Home: locked, with the bag priced by CoinGecko](docs/screenshots/home.png) | ![Custom rule: up 5%, down 3%, or a coin moves](docs/screenshots/rule.png) | ![Strict mode with a custom time and the pledge](docs/screenshots/strict.png) |

| Move to USDC | Insights |  |
|---|---|---|
| ![Move to USDC: pick coins, SOL keeps 0.02 for fees](docs/screenshots/exit.png) | ![Insights for the last 7 days](docs/screenshots/insights.png) |  |

## Try it

Download **[`timely.apk`](https://github.com/Techkeyy/timely/releases/latest/download/timely.apk)** from the [latest release](https://github.com/Techkeyy/timely/releases/latest) (Android, arm64, 51 MB, signed with the release key). It installs from the phone's browser: if Play Protect offers a scan, let it run, then tap **Install**.

### Judge walkthrough (3 minutes)

1. **Install** `timely.apk` from your phone's browser.
2. **Connect** Phantom, Solflare or Backpack and approve the sign-in message (Sign in with Solana over Mobile Wallet Adapter). It moves nothing.
3. **Pick** the apps to pause and a rule, for example Twitchy (±3%), or Custom with "BTC falls 5% in 24h".
4. **Turn on two Android switches.** The app opens each settings page for you:
   - **Usage access** lets Timely see which app comes to the front (its name only).
   - **Display over other apps** lets it show the Pause card on top.
   - On Android 15 and later these can be greyed out for an app that came from a browser: Settings → Apps → Timely → ⋮ → *Allow restricted settings*, then try again. The setup screen says this too.
5. **Open Phantom.** The Pause card comes up over it: your bag, the move since you locked, BTC and ETH today. Tap **Open anyway** for the reason step, the breathing countdown and the hold.
6. **Optional:** Strict mode signs a pledge message in your wallet (no funds move) and takes "Open anyway" away until the time you pick. Move to USDC builds a real Jupiter swap that you review and approve in your wallet, so only approve it with coins you mean to swap.

**Don't want to change any settings?** **Try the card first** on the welcome screen opens the same Pause card with no setup.

**Why not an Accessibility Service?** Version 1.0 used one to see Phantom open. Google Play Protect blocks browser installs of apps that ask for accessibility (*"App blocked to protect your device"*), and the Solana dApp Store declined 1.0.0 on 11 Dec because of that install warning. Version 1.1 does the same job with usage access, which is the permission meant for this question, so one APK now installs anywhere and pauses real apps. CI fails the build if an accessibility service ever comes back.

**Build it yourself**

```bash
# proxy (Vercel functions, Node 22)
cd proxy
npm ci
npm test            # 36 tests
npm run smoke       # live: real bag + a real exit quote, needs network

# app (Expo SDK 58, prebuild + Gradle)
cd ../app
npm ci
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
```

The app talks to `https://ledge-proxy.vercel.app` by default (the proxy's original project name). Point it at your own deploy with `EXPO_PUBLIC_PROXY_URL`. For the proxy, copy [`proxy/.env.example`](proxy/.env.example) to `.env.local`. The proxy needs no keys; with `COINGECKO_API_KEY` set it uses the paid CoinGecko API (Analyst/Pro, or a Demo key on the public host), detected automatically.

## Architecture

```
 Phone                                               Vercel
 ┌───────────────────────────────────────────┐       ┌──────────────────────────────┐
 │ Expo app (setup, home, rules, insights,   │ HTTPS │ /api/bag    RPC + CoinGecko  │
 │ strict, exit)                             │──────>│ /api/price  BTC/ETH/SOL      │
 │ native module hodl-lock (Kotlin):         │       │ /api/exit   Jupiter, unsigned│
 │   usage access -> Pause card on top       │       └──────────────────────────────┘
 │   watcher service, rules, events          │
 │ Mobile Wallet Adapter -> your wallet      │
 └───────────────────────────────────────────┘
```

| Part | Job |
|---|---|
| `app/modules/hodl-lock/.../HodlForeground.kt` | Sees a paused app come to the front through usage access, opens the card |
| `.../HodlBootReceiver.kt` | Starts Timely again after a reboot or an update |
| `.../HodlLockActivity.kt` | The native Pause card: bag, move, market, friction steps |
| `.../HodlWatcherService.kt` | Foreground service: runs the above, and checks prices every 2 min, on screen wake and on unlock |
| `.../HodlChecker.kt` | Fetches the bag, applies the rules, posts the notification |
| `.../HodlRules.kt` | Any-of rule evaluation, edge-triggered so a rule fires once per move |
| `.../HodlEvents.kt` | Local event log behind Insights (never leaves the phone) |
| `app/modules/wallet-keepalive` | Keeps the wallet session alive on Battery saver, and keeps the card out of the way while Timely itself is asking your wallet to sign |
| `app/src/features/timely` | Screens: setup, home, rule builder, strict, insights, exit |
| `proxy/lib/bag.ts` | Wallet balances, CoinGecko onchain prices and metadata, market coins |
| `proxy/lib/exit.ts` | Jupiter swaps to USDC with the impact cap, SOL reserve and signer check |
| `proxy/lib/cg.ts` | CoinGecko client: paid, Demo or keyless, picked automatically |
| `.github/workflows/ci.yml` | Proxy tests, type check, the signed APK, a check that it has no accessibility service |
| `site/` | gettimely.vercel.app, privacy and terms pages, the Digital Asset Links file |

## How CoinGecko API is used

CoinGecko is the core, not a widget. Timely's whole decision is a price question: did this person's bag really move? That needs prices for whatever the wallet holds, including long-tail SPL tokens that never reach the top 100. The bag uses CoinGecko's **onchain** endpoints (`/onchain/simple/networks/solana/token_price` and `/onchain/networks/solana/tokens/multi`) to price any Solana mint with a pool, and `/simple/price` for the BTC/ETH/SOL market line and the coin-move rules. Missing prices are left out of the move, never counted as zero.

All CoinGecko calls go through the proxy (`proxy/lib/cg.ts`), so no API key ships in the APK or sits in the repo ([`proxy/.env.example`](proxy/.env.example) shows the only, optional, variable). Every screen that shows a price says "Data by CoinGecko" with the time it was checked, and so does the notification text.

## How Solana Mobile is used

Scaffolded with `npx solana-mobile@latest create` (the `expo-kit-wallet` template), then built out from there.


- **Native, not a webview.** The Pause card is a native Android activity shown over the trading app, usually within 0.4 seconds of it opening. A browser tab can't do that.
- **Mobile Wallet Adapter end to end.** Sign in with Solana on connect, `signMessages` for the strict pledge, `signAndSendTransactions` for Move to USDC. Timely never holds a key.
- **Seeker aware.** If the connected wallet holds the Seeker Genesis Token, the app shows it.
- **Ready for the dApp Store.** Release-signed APK, Digital Asset Links for `fun.timely.app`, listing published. 1.0.0 was declined over the accessibility install warning; 1.1.0 fixed that, and its review on 15 Dec asked for a reason for "Display over other apps", which the Pause card needs. 1.1.1 explains it and has been in review since 15 Dec.

## How I tried to break it

| Attempt | Result | Evidence |
|---|---|---|
| A deposit lands while locked | Ignored: only coins in the lock snapshot count | `snapshotMovePct` tests |
| A coin has no price right now | Left out of both sides of the move, never 0 | `snapshotMovePct`, `CoinGecko parsers` tests |
| CoinGecko is down | The bag call fails with `coingecko_unavailable`, never zeros; the card fails open | `buildBag` tests |
| A judge installs from the release page in a browser | 1.0 was blocked (accessibility permission). 1.1 was scanned, "This app looks safe", installed, and paused the real Phantom | Chrome download on the Galaxy S10+, 12 Dec |
| The phone restarts | Timely starts by itself. Opening Phantom 15 s after unlocking, the card came 3.3 s later | Device log, 12 Dec |
| Android is slow to say which app opened | The card still comes, late: 1.0 s was the slowest of the last 15 opens, and one earlier 1.1 build took 3.2 s | Device log, 12 Dec |
| Signing the strict pledge while Timely is off | Strict mode turns Timely on, so the pledge is never empty | Found by using it on 12 Dec, fixed the same day |
| The CoinGecko key is wrong | Falls back to the Demo host, then keyless; prices keep working | Happened live on 10 Dec, fixed in `cg.ts` |
| The phone slept 15 minutes | On unlock the card fetched a fresh price before showing | Device test, proxy log 06:50 to 07:05 |
| Jupiter returns a swap with someone else as signer | Refused | `refuses a tx whose signer is not the owner` |
| A thin pool would move the price | Refused above 3% impact, other coins still move | `refuses impact > 3%` |
| Selling all SOL would strand the wallet | 0.02 SOL always kept, below that refused | `SOL at or below the reserve is refused` |
| The Pause card covers the wallet while Timely asks it to sign | No card during Timely's own wallet sessions | Device test, strict pledge signed in Phantom |
| Strict mode, trying to shorten it | Refused: a new time must be later | `customOk` in the strict screen |
| The Android switches are off | Home says which one, and the in-app demo card still works | Home → Show me the card |

**Timely never traps you.** Every path fails open: stale data, a failed check or no network shows the card with "Open anyway", and strict mode still has the emergency open.

Rules decide everything on the phone. No AI, no server-side decision about whether you can open your own app.

## Proof it works

- **Move to USDC on mainnet:** [`45k6fZf9…JiWp`](https://solscan.io/tx/45k6fZf9mmBnBDhRkUDGR2axBVjZmrgy95DggVUzip1eezcaEVUcdDhHmUdkBFNQVHreU9eZ9UikGph75qt1JiWp) (also on [Solana Explorer](https://explorer.solana.com/tx/45k6fZf9mmBnBDhRkUDGR2axBVjZmrgy95DggVUzip1eezcaEVUcdDhHmUdkBFNQVHreU9eZ9UikGph75qt1JiWp)). One approval in Phantom: SOL 0.0798 → 0.0200 (the reserve), USDC 0.5227 → 4.0833, exactly the quoted 3.56 USDC. The wallet was the only signer.
- **Pause card speed:** 15 opens of the real Phantom, 15 cards: 14 took 129 to 394 ms, one took 1.0 s. Galaxy S10+, Battery saver on, 12 Dec, read from the app's own log (Diagnostics).
- **Tests:** 36 proxy tests (`cd proxy && npm test`), TypeScript strict and ESLint clean on the app, CI builds the signed APK and fails if it contains an accessibility service.
- **Install test:** 1.1 installed from a Chrome download on 12 Dec (Play Protect scan: "This app looks safe").

## Limits

- **It's a speed bump, not a lock.** Turning off either of Timely's Android switches, or uninstalling it, ends the Pause card. Strict mode doesn't change that either; the app says so before you sign. Timely is for someone who already wants help with impulse trading.
- **Needs two Android switches and notifications.** Usage access (to see which app comes to the front), Display over other apps (to show the card), and notifications (to tell you when your rule comes true).
- **The card comes just after the app, not before it.** You may see Phantom for a moment first, and for a few seconds right after a reboot.
- **Ten known apps.** It pauses the trading apps in its list, not any app on the phone.
- **Android only.** iOS doesn't let one app see another come to the front.
- **Background checks can be late.** Android delays work while the phone sleeps. The card always checks when you open an app, so what it shows is fresh, but the notification can come a few minutes after the move.
- **Wallets may say "could not be verified".** The Digital Asset Links file at gettimely.vercel.app is correct (Google's checker confirms it for `fun.timely.app` and the release key), but Phantom still showed the warning in my tests. Connecting and signing work normally.
- **Usage access is personal.** Timely only uses it to see which app is in front. It reads no screen content and sends nothing about your apps anywhere.
- **Tested on one phone.** A Galaxy S10+ on Android 12. I haven't run it on a Seeker.
- **Not financial advice.** Timely doesn't tell you what to buy or sell. Move to USDC is there for when you have already decided.

## License

[Apache-2.0](LICENSE)
