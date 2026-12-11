# Timely

**Your trading apps wait while your Solana bag is quiet. When the market really moves, they open.**

**[Download for judges](https://github.com/Techkeyy/timely/releases/latest/download/timely-judge.apk)** · **[Demo video](https://youtu.be/nVOBCzMnHMg)** · **[Website](https://gettimely.vercel.app)** · [Judge walkthrough](#judge-walkthrough-3-minutes) · [Screenshots](#what-it-looks-like) · [How I tried to break it](#how-i-tried-to-break-it) · [Mainnet proof](https://solscan.io/tx/45k6fZf9mmBnBDhRkUDGR2axBVjZmrgy95DggVUzip1eezcaEVUcdDhHmUdkBFNQVHreU9eZ9UikGph75qt1JiWp)

Timely is an Android app for Solana Seeker and other Android phones, built for people who check Phantom, Jupiter and DEX Screener fifty times a day and trade because the app is open, not because anything happened.

> *"I only opened it to check. Why did I just buy that?"*

Timely watches your real wallet with CoinGecko prices. While your bag is quiet, opening a trading app shows a Pause card first: your bag, how much it has moved since you locked, and the market. When the move crosses your rule, the apps open freely for ten minutes and a notification tells you why. You can always still get in, but it takes a reason and a few slow breaths, so opening the app is a choice instead of a reflex.

<sub>Built for the CoinGecko × Solana Mobile "Long Tail: Seeker Mobile Apps with CoinGecko Data" track on Superteam Earn. Built from scratch during the hackathon: first commit 7 Dec 2026, all code in this repo is new. Submitted to the Solana dApp Store on 11 Dec 2026 (in review).</sub>

> **Judges: there are two APKs, and you want `timely-judge.apk`.**
> The full app sees Phantom open through an Android Accessibility Service, and Google Play Protect blocks browser installs of any app that asks for accessibility. So the release has a **judge build** with that one service left out: it installs straight from your phone's browser, and wallet connect and sign, rules, notifications, Move to USDC and the real Pause card (via **Show me the card**) all work. The only thing it can't do is pause a real app, because that is exactly what the removed service does. The **full app** (`timely-release.apk`) is the same code with the service in; install it with `adb`. Details in [Try it](#try-it).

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
3. **Pauses the apps you pick, not just Phantom.** Choose any of the ten trading apps Timely knows: Phantom, Solflare, Backpack, Jupiter, DEX Screener, Binance, Coinbase, Bybit, OKX and Telegram. Wallets and DEX apps are ticked by default. An Android Accessibility Service sees when a paused app comes to the front and shows the native Pause card. On my Galaxy S10+ it appeared in 71 to 399 ms across five opens.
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

Both APKs are on the [latest release](https://github.com/Techkeyy/timely/releases/latest). They are built by CI from the same commit, signed with the same release key, and share the package name `fun.timely.app`.

| | `timely-judge.apk` (judge build) | `timely-release.apk` (full app) |
|---|---|---|
| **Install** | **From your phone's browser.** Tap the [download link](https://github.com/Techkeyy/timely/releases/latest/download/timely-judge.apk), open it, let Play Protect scan, tap Install | **From a computer:** `adb install timely-release.apk` (USB debugging on) |
| **Wallet connect + sign (MWA)** | Yes | Yes |
| **Bag priced by CoinGecko, rules, notifications** | Yes | Yes |
| **Pause card** | Yes, opened by **Show me the card** | Yes, appears by itself when a paused app opens |
| **Open anyway: reason + breathing** | Yes, on the card | Yes |
| **Strict mode, Move to USDC, Insights** | Yes | Yes |
| **Pauses real Phantom / Jupiter / DEX Screener** | No (that needs the Accessibility Service) | Yes |
| **Android Accessibility permission** | Not requested | Requested |

**Why two builds?** Google Play Protect's enhanced fraud protection, now in 185 markets, blocks apps that request accessibility when they are installed from a browser, chat app or file manager. With the full APK my phone showed *"App blocked to protect your device"*, with no button to continue. That is a check on the permission, not on the app. The judge build removes only that one service from the manifest (`app/scripts/ci-judge-manifest.py`, and CI fails the build if it is still there) and sets `EXPO_PUBLIC_TIMELY_JUDGE=1` so setup leads to the demo card instead of the accessibility screen. Tested on my Galaxy S10+ on 11 Dec: Chrome download, Play Protect scan, *"This app looks safe"*, installed, demo card opened with live prices.

> **Full app without a computer?** At your own choice: Play Store → Play Protect → settings → turn off *Scan apps with Play Protect*, install, then turn it back on. On Android 13 and later, Android also asks you to *Allow restricted settings* (Settings → Apps → Timely → ⋮) before accessibility can be turned on. An adb install needs neither.

### Judge walkthrough (3 minutes)

1. **Install** `timely-judge.apk` from your phone's browser (above).
2. **Connect** Phantom, Solflare or Backpack and approve the sign-in message (Sign in with Solana over Mobile Wallet Adapter). It moves nothing. Home then shows your real bag, every coin priced by CoinGecko with the time it was checked.
3. **Pick a rule**, for example Twitchy (±3%), or Custom with "BTC falls 5% in 24h". Allow notifications.
4. **Tap Show me the card.** This is the Pause card the full app puts in front of Phantom: your bag, the move since you locked, BTC and ETH today. Tap **Open anyway** to see the reason step and the breathing countdown.
5. **Optional:** Strict mode signs a pledge message in your wallet (no funds move). Move to USDC builds a real Jupiter swap that you review and approve in your wallet, so only approve it with coins you mean to swap.
6. **To see the card appear by itself over Phantom,** install the full app with adb, or look at the [Pause card screenshot](#what-it-looks-like), taken over a real Phantom launch.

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
 │   accessibility service -> Pause card     │       └──────────────────────────────┘
 │   watcher service, rules, events          │
 │ Mobile Wallet Adapter -> your wallet      │
 └───────────────────────────────────────────┘
```

| Part | Job |
|---|---|
| `app/modules/hodl-lock/.../HodlAccessibilityService.kt` | Sees a paused app come to the front, opens the card |
| `.../HodlLockActivity.kt` | The native Pause card: bag, move, market, friction steps |
| `.../HodlWatcherService.kt` | Foreground check every 2 min, plus on screen wake and unlock |
| `.../HodlChecker.kt` | Fetches the bag, applies the rules, posts the notification |
| `.../HodlRules.kt` | Any-of rule evaluation, edge-triggered so a rule fires once per move |
| `.../HodlEvents.kt` | Local event log behind Insights (never leaves the phone) |
| `app/modules/wallet-keepalive` | Keeps the wallet session alive on Battery saver, and keeps the card out of the way while Timely itself is asking your wallet to sign |
| `app/src/features/timely` | Screens: setup, home, rule builder, strict, insights, exit |
| `proxy/lib/bag.ts` | Wallet balances, CoinGecko onchain prices and metadata, market coins |
| `proxy/lib/exit.ts` | Jupiter swaps to USDC with the impact cap, SOL reserve and signer check |
| `proxy/lib/cg.ts` | CoinGecko client: paid, Demo or keyless, picked automatically |
| `app/scripts/ci-judge-manifest.py` | Judge build: removes the Accessibility Service from the manifest |
| `.github/workflows/ci.yml` | Proxy tests, type check, both signed APKs, a check that the judge APK has no service |
| `site/` | gettimely.vercel.app, privacy and terms pages, the Digital Asset Links file |

## How CoinGecko API is used

CoinGecko is the core, not a widget. Timely's whole decision is a price question: did this person's bag really move? That needs prices for whatever the wallet holds, including long-tail SPL tokens that never reach the top 100. The bag uses CoinGecko's **onchain** endpoints (`/onchain/simple/networks/solana/token_price` and `/onchain/networks/solana/tokens/multi`) to price any Solana mint with a pool, and `/simple/price` for the BTC/ETH/SOL market line and the coin-move rules. Missing prices are left out of the move, never counted as zero.

All CoinGecko calls go through the proxy (`proxy/lib/cg.ts`), so no API key ships in the APK or sits in the repo ([`proxy/.env.example`](proxy/.env.example) shows the only, optional, variable). Every screen that shows a price says "Data by CoinGecko" with the time it was checked, and so does the notification text.

## How Solana Mobile is used

Scaffolded with `npx solana-mobile@latest create` (the `expo-kit-wallet` template), then built out from there.


- **Native, not a webview.** The Pause card is a native Android activity started by an accessibility event, so it is there before the trading app draws.
- **Mobile Wallet Adapter end to end.** Sign in with Solana on connect, `signMessages` for the strict pledge, `signAndSendTransactions` for Move to USDC. Timely never holds a key.
- **Seeker aware.** If the connected wallet holds the Seeker Genesis Token, the app shows it.
- **Ready for the dApp Store.** Release-signed APK, Digital Asset Links for `fun.timely.app`, listing published and v1.0.0 in review since 11 Dec 2026.

## How I tried to break it

| Attempt | Result | Evidence |
|---|---|---|
| A deposit lands while locked | Ignored: only coins in the lock snapshot count | `snapshotMovePct` tests |
| A coin has no price right now | Left out of both sides of the move, never 0 | `snapshotMovePct`, `CoinGecko parsers` tests |
| CoinGecko is down | The bag call fails with `coingecko_unavailable`, never zeros; the card fails open | `buildBag` tests |
| A judge installs from the release page in a browser | Full APK: Play Protect blocks it (accessibility permission). Judge APK, without the service: scanned, "looks safe", installed; demo card and setup screens checked | Both tested on 11 Dec on the Galaxy S10+; see Try it |
| The CoinGecko key is wrong | Falls back to the Demo host, then keyless; prices keep working | Happened live on 10 Dec, fixed in `cg.ts` |
| The phone slept 15 minutes | On unlock the card fetched a fresh price before showing | Device test, proxy log 06:50 to 07:05 |
| Jupiter returns a swap with someone else as signer | Refused | `refuses a tx whose signer is not the owner` |
| A thin pool would move the price | Refused above 3% impact, other coins still move | `refuses impact > 3%` |
| Selling all SOL would strand the wallet | 0.02 SOL always kept, below that refused | `SOL at or below the reserve is refused` |
| The Pause card covers the wallet while Timely asks it to sign | No card during Timely's own wallet sessions | Device test, strict pledge signed in Phantom |
| Strict mode, trying to shorten it | Refused: a new time must be later | `customOk` in the strict screen |
| No accessibility permission | In-app demo card, same flow | Home → Show me the card |

**Timely never traps you.** Every path fails open: stale data, a failed check or no network shows the card with "Open anyway", and strict mode still has the emergency open.

Rules decide everything on the phone. No AI, no server-side decision about whether you can open your own app.

## Proof it works

- **Move to USDC on mainnet:** [`45k6fZf9…JiWp`](https://solscan.io/tx/45k6fZf9mmBnBDhRkUDGR2axBVjZmrgy95DggVUzip1eezcaEVUcdDhHmUdkBFNQVHreU9eZ9UikGph75qt1JiWp) (also on [Solana Explorer](https://explorer.solana.com/tx/45k6fZf9mmBnBDhRkUDGR2axBVjZmrgy95DggVUzip1eezcaEVUcdDhHmUdkBFNQVHreU9eZ9UikGph75qt1JiWp)). One approval in Phantom: SOL 0.0798 → 0.0200 (the reserve), USDC 0.5227 → 4.0833, exactly the quoted 3.56 USDC. The wallet was the only signer.
- **Pause card speed:** 71 to 399 ms from opening Phantom to the card, five tries, Galaxy S10+ with Battery saver on.
- **Tests:** 36 proxy tests (`cd proxy && npm test`), TypeScript strict and ESLint clean on the app, CI builds both signed APKs on every push and fails if the judge APK still contains the Accessibility Service.
- **Install test:** the judge APK installed from a Chrome download on 11 Dec (Play Protect scan: "looks safe"); the full APK was blocked the same way any accessibility app is.
- **Solana dApp Store:** v1.0.0 submitted 11 Dec 2026, listing published, release in review.

## Limits

- **It's a speed bump, not a lock.** Turning off Timely's accessibility service in Android Settings, or uninstalling it, ends the Pause card. Strict mode doesn't change that either; the app says so before you sign. Timely is for someone who already wants help with impulse trading.
- **Needs two permissions.** Accessibility (to see which app comes to the front) and notifications (to tell you when your rule comes true).
- **The judge build can't pause real apps.** It shows the same Pause card on demand. Live pausing needs the full app and its accessibility permission.
- **Ten known apps.** It pauses the trading apps in its list, not any app on the phone.
- **Android only.** iOS doesn't let one app see another come to the front.
- **Background checks can be late.** Android delays work while the phone sleeps. The card always checks when you open an app, so what it shows is fresh, but the notification can come a few minutes after the move.
- **Wallets may say "could not be verified".** The Digital Asset Links file at gettimely.vercel.app is correct (Google's checker confirms it for `fun.timely.app` and the release key), but Phantom still showed the warning in my tests. Connecting and signing work normally.
- **Accessibility permission is powerful.** Timely only reads which app is in front. It reads no screen content and sends nothing about your apps anywhere.
- **Not financial advice.** Timely doesn't tell you what to buy or sell. Move to USDC is there for when you have already decided.

## License

[Apache-2.0](LICENSE)
