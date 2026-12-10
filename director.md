# Timely (pivoted from Ledge on 2026-12-10): director.md

> **STATUS (2026-12-10): BUILDING Timely. Deadline 15 Dec 23:59 UTC; aim to submit by 15 Dec 18:00 UTC.**
> - The spike (lock card, foreground watcher, wake check, fail-open) is merged to main and proven on the owner's phone (Galaxy S10+, Android 12, Battery saver on): lock in 71–399 ms, screen-off retest passed.
> - Ledge (receipt → xStock basket) is parked at tag `ledge-parked`. Its kill test A1 passed. Its design, proxy endpoints and history are kept below for reference.
> - Repo Techkeyy/ledge (private until the freeze checks). Proxy https://ledge-proxy.vercel.app. CI builds the APKs.
> - **CoinGecko Analyst key: in Vercel env (owner-added), Pro path live and verified 2026-12-10 (`[cg] key mode: pro`; /api/bag onchain + /api/price market both 200).**

Any director taking over: read this file top to bottom. Then read
`Desktop/skill/master director skill.txt` (the standard) and
`Desktop/skill/idea-research/coingecko-seeker-run2-idea-research.md` (why Timely, rivals, the spike).

## 1. Hackathon facts (gates)

- **Track:** Superteam Earn, "Long Tail: Seeker Mobile Apps with Coingecko Data". Prizes: $3k/$2k/$1.25k USDC plus Seekers for 1st–3rd; a Seeker plus an API plan for 4th–5th.
- **Deadline: 15 Dec 2026, 23:59 UTC.** Winners on 22 Dec. Analyst access form by 12 Dec 23:59 UTC.
- **Must:**
  - Scaffolded with `npx solana-mobile@latest create` ✅ (expo-kit-wallet).
  - Native Android, not a PWA or webview.
  - MWA connect **and sign** works when a judge installs the APK.
  - Coingecko data is core and attributed wherever it is shown.
  - **No API key in the APK or repo** (keys live in the proxy).
  - Works on devnet or mainnet.
- **Submit:**
  - Public GitHub repo, with the APK on a GitHub release linked from the README.
  - Video of 3 minutes or less (YouTube/Loom/X, public link) showing the wallet flow.
  - README with setup steps, `.env.example`, "How Coingecko API is used", "How Solana Mobile is used", and 2–4 screenshots or GIFs.
  - Post on X tagging @solanamobile @coingecko_api @superteam.
- **Not considered:** wrapped web apps; a wallet flow that fails from the APK; claimed integrations not in the code; a template reskin; a leaked key; one project in two tracks (Seeker only, NOT Consumer).
- **Judging** (unweighted): usefulness ("would someone use it next week?"), Coingecko data at work, execution (judges install the APK and run connect and sign), Solana integration, design and a 3-minute demo. Track lens: only makes sense on a phone. Bonus: SKR, Seeker Genesis Token, dApp Store-ready.

## 2. Product promise (Timely)

- **PRODUCT:** Timely.
- **ONE-LINER:** *Timely keeps your trading apps closed while your bag is quiet. It watches your Solana holdings with CoinGecko prices, and Phantom, Jupiter and DEX Screener open straight away only when the market actually moves, so opening them is a deliberate choice.*
- **INTENDED USER:** a Solana holder on an Android phone (Seeker first) who opens wallet and chart apps dozens of times a day out of habit. Each open is a chance to overtrade, panic-sell or ape.
- **CORE PROBLEM:** price-checking is compulsive. Generic app blockers (Digital Wellbeing, one sec, Opal) lock by time and know nothing about the market. Nothing locks by "has anything happened?".
- **REAL USER JOURNEY (primary acceptance test):**
  1. Open Timely and read one screen on what it does, with a picture of the Pause card.
  2. Connect wallet (MWA, sign-in). Timely reads the wallet's holdings and values them with CoinGecko.
  3. Pick the apps to lock. Installed trading apps are detected and pre-ticked.
  4. Pick a rule: unlock when the bag moves ±X% since lock (presets Calm 10% / Normal 5% / Twitchy 3%), plus an optional daily open window (e.g. 20:00 for 15 min).
  5. Turn on the lock through a guided permission step. Or "Try it first": a demo card with no permissions.
  6. Later, open Phantom out of habit → Timely's Pause card within 1 s: bag value, move since lock, CoinGecko 24h movers, and "Nothing to do." Then **Close** (primary), or **Hold to open anyway** (deliberate, 10 min).
  7. When the bag moves past the rule → a notification ("Your bag moved −6.2%, apps unlocked"). Opening the apps is free for 10 minutes. The card can also offer **Move to USDC**.
  8. **Move to USDC:** Timely builds Jupiter swaps from the chosen holdings into USDC. The user signs in Phantom through MWA. Confirmed on chain.
- **FINAL OUTCOME:** a person's habitual opens of trading apps are interrupted unless the market moved, and when they do want out, one signed MWA transaction moves their bag to USDC.

**CORE OUTCOME:** *Timely is genuinely working only when, on a real Android phone, opening a locked trading app shows the Pause card within 1 s with the user's real bag valued by live CoinGecko data, the apps open freely once the bag really moves past the user's rule, and the exit swaps the user's real holdings to USDC through one MWA approval.*

**Demo mode (judges):** "Try it first" shows the real Pause card over a mock Phantom screen, with no accessibility permission and no wallet. It uses live CoinGecko SOL data and is labelled "Demo". It never claims to have locked anything.

## 3. Claim → mechanism → proof ledger (Timely)

| # | Claim | Mechanism | Boundary | Required proof | Status |
|---|---|---|---|---|---|
| T1 | Locked app → Pause card within 1 s | AccessibilityService TYPE_WINDOW_STATE_CHANGED → native HodlLockActivity | HARD (OS event) | 5/5 opens ≤1 s on device | **PASS (spike, 71–399 ms)**. Re-prove on the final build |
| T2 | The card's data is fresh even after the phone slept | Foreground watcher (120 s) + check on screen wake / unlock + in-card fresh check when stale; fail-open after 4 s | HARD fail-open (never traps) | 15 min screen off → unlock → card shows a fresh price; proxy log | **PASS ×1 (2026-12-10)**. Needs ×3 on the final build |
| T3 | The bag is the user's real holdings | Proxy `/api/bag?owner=` reads the wallet's token accounts (RPC) and prices each mint with CoinGecko | — | Matches Phantom's list ±2% | OPEN |
| T4 | The move ignores deposits and withdrawals | Snapshot of amounts at lock; move = Σ amount_lock × price_now / Σ amount_lock × price_lock − 1 | — | Unit test + one transfer on device doesn't unlock | OPEN |
| T5 | Unlock when the bag moves past the rule | Native checker compares the move to the threshold and unlocks for 10 min + notification | — | Threshold 0% → unlock within one poll (spike PASS); real move logged | PARTIAL |
| T6 | Never traps the user | Fail-open on stale data or a failed check; "Hold to open anyway" always present | HARD | Spike check 5 PASS | **PASS (spike)** |
| T7 | Move to USDC through MWA | Proxy `/api/exit` builds unsigned Jupiter v0 swaps (holding → USDC) for the owner; the app signs via `signAndSendTransactions` | Wallet (user signs; user is the only signer) | Mainnet signature, USDC balance rises | **PASS (2026-12-10 09:07:36 UTC, build 89eef9f).** Tx `45k6fZf9mmBnBDhRkUDGR2axBVjZmrgy95DggVUzip1eezcaEVUcdDhHmUdkBFNQVHreU9eZ9UikGph75qt1JiWp`, err null, only signer the owner. SOL 0.0798 → 0.0200 (reserve kept), USDC 0.5227 → 4.0833 (+3.56, matches the quote), fee 5548 lamports. Owner signed in Phantom |
| T8 | CoinGecko is core and attributed | Every price on the card, home and exit comes from CoinGecko (proxy) with "Data by CoinGecko" and an as-of time | — | Visible on every screen; proxy logs | OPEN |
| T9 | Works without permissions for judges | Demo card launched in-app | — | Spike check 4 PASS | **PASS (spike)** |
| T10 | No keys in the APK | Keys only in Vercel env | HARD | grep APK + repo = 0 | OPEN (re-check at freeze) |

Language rules:
- Say "makes opening them a deliberate choice". **Never** "blocks", "prevents" or "stops you trading" (fail-open and "open anyway" exist).
- Never claim alerts are instant. Background checks can be delayed while the phone sleeps; the card always checks on open.
- No financial advice. Exit wording: "Move to USDC", never "sell before it dumps".

## 4. Architecture (Timely)

```
app/   Expo (expo-kit-wallet template), Android. App id fun.timely.app (renamed from fun.ledge.app).
       Screens: Welcome → Connect → Pick apps → Pick rule → Turn on (permission guide | Try it first)
       → Home (status, bag, rule, last check) → Settings. Exit sheet (Move to USDC).
       Native module app/modules/hodl-lock (Kotlin, ledgeapp.hodl.*): AccessibilityService, lock
       Activity (Pause card), foreground watcher, store, checker.
proxy/ Vercel serverless (Node/TS). The only place keys live.
       GET  /api/price             {solUsd} (demo + fallback)
       GET  /api/bag?owner=        {asOf, totalUsd, holdings[{mint,symbol,name,amount,decimals,priceUsd,usd,change24hPct,logo?}]}
                                   (CoinGecko prices; dust < $0.50 and unpriced tokens listed separately)
       POST /api/exit              {owner, mints[]} → unsigned Jupiter v0 txs (holding → USDC), refuses bad impact
       (Ledge endpoints identify/universe/verdict/basket stay deployed, unused by Timely)
```

## 5. Plan (Timely, 10–15 Dec)

| Day | Goal / gate |
|---|---|
| Thu 10 | B5 proxy `/api/bag` + `/api/exit` with tests, deployed. B6 app: rename, Ledge UI removed, onboarding, home, settings, the Pause card redesign, bag-based watcher. CI APK on the phone |
| Fri 11 | Exit sheet (MWA) on mainnet with ~$1. T2 ×3, T4, T5 on device. Fix findings |
| Sat 12 | **Analyst key claimed.** Polish, every state (no wallet, empty bag, offline, permission revoked). Release keystore + assetlinks for fun.timely.app. Cold review #1 |
| Sun 13 | Owner UAT + one other person. README, screenshots |
| Mon 14 | Demo video (≤3 min). Cold review #2. Freeze gate |
| Tue 15 | Submit by 18:00 UTC; X post |

## 2–5 (Ledge, parked at tag `ledge-parked`)

The Ledge product promise, claim ledger, architecture and plan are in git at tag `ledge-parked` (director.md). They are not repeated here.

## 6. Inputs the owner must supply

1. **Gemini API key** (free, aistudio.google.com) → Vercel env `GEMINI_API_KEY`.
2. **Coingecko Analyst key** (hackathon form, by 12 Dec) → Vercel env `COINGECKO_API_KEY`.
3. **Android phone** (owner confirmed 2026-12-07 that they have one), with Phantom or Solflare (or the Fake Wallet APK) plus ~$5–10 USDC and ~0.03 SOL on mainnet from a non-restricted region.
4. 15 real items or receipts for the vision test (pre-registered rule, §3 C1).

## 7. Decisions log

- 2026-12-07: idea locked as Shelf, **basket version**, after research plus the owner's outside judge test. The receipt is the habit; the single-product scan is the hook. Hodl Mode was dropped (more novel, riskier build).
- 2026-12-07: Expo `expo-kit-wallet` template (MWA actions already wired; Seeker Genesis Token and .skr libs included).
- 2026-12-07: Vision through Gemini in the proxy, with **no on-device ML Kit** (one path, fewer native modules).
- 2026-12-07: Reference price from Yahoo (keyless) instead of Finnhub (one fewer key).
- 2026-12-07: Practice mode on devnet (memo) so judges can sign without money. The real outcome is mainnet only.
- 2026-12-07: Global `npx skills add` was blocked by the permission classifier. The project already ships the Solana Mobile skills in `app/.claude/skills` (solana-mobile, solana-mobile-wallet, seeker-genesis-token, publishing…). Builders must read those.

- 2026-12-08: Renamed to **Ledge** (owner). User-facing copy, the app id, the scheme, identifiers and folders under app/ are all renamed. The proxy URL is kept until the owner chooses whether to redeploy it under a new name.
- 2026-12-09: Plan after the kill test: (1) history page (invested, value, real 30-day CoinGecko price line labelled as market history; no seeded data); (2) receipt round-up as a **spare-change tally against the user's own wallet**, bought at about $2, with conversion via CoinGecko exchange rates; (3) share card (listed names only). Weekly notification skipped (it would need invented numbers). Deadline confirmed 15 Dec 23:59 UTC; the Analyst key form is due 12 Dec.
- 2026-12-09: **Hodl Mode spike: 4/5, no switch; finish Ledge.** Branch `spike/hodl` (a4abf2b) is parked, not merged. Passed: lock within 1 s (5/5, 71–399 ms), threshold unlock within one poll, permission-free demo card, fail-open on stale data. **Failed: screen-off polling.** With Battery saver on and the phone unplugged, polls stopped from 22:46 to 23:00, a 14-minute gap in the proxy log against a 3-minute limit. Full write-up in skill/idea-research/coingecko-seeker-run2-idea-research.md §6.
- 2026-12-10: **SWITCH to Timely (Hodl Mode, renamed), owner's decision.** The 12-09 screen-off failure came from our design, not a hard limit: the spike relied on a 120 s timer, and Doze froze it. Fix on `spike/hodl` (ae9bcb2): a fresh check the moment the screen wakes or the phone unlocks, plus a fresh check inside the lock card when data is stale, failing open if it can't finish in 4 s. **Retest PASS** (Galaxy S10+, Battery saver on, unplugged): proxy polls stopped at 06:50:38 with the screen off; on unlock, one fresh /api/price at 07:05:19, and the card showed the fresh price. Owner confirmed on the phone. **Caveat:** a single run. Repeat it while building. Background alerts can arrive late under Doze; the claim is about the lock, not alerts. Plan, Dec 10–15: (1) rename to Timely, build on the spike: holdings from the connected wallet, per-app lock, CoinGecko price rules; (2) one-tap exit to USDC through MWA (Jupiter); (3) permission guide plus demo mode for judges; (4) README, video, freeze by 15 Dec 23:59 UTC. Claim wording: "makes opening them a deliberate choice". Ledge stays as it is on main, parked.
- 2026-12-08: Wallet requests must work with Battery saver on (owner). Fix: a foreground-service keep-alive around every MWA call, not a request to exempt the app from battery optimisation.

## 8. Builder orders log

(Each entry: date, order summary, result, director verdict.)

- 2026-12-07 **B1 proxy**: build `proxy/` (universe, identify, verdict, basket) with vitest tests plus a live smoke script against public APIs. Hard refusal at `/api/basket`. **Result (director-verified): tsc clean, 23/23 tests, no keys.** Live smoke:
  - universe: 107 names with a Solana mint (24 wrapped names have none).
  - verdicts: AAPLx ok ($296k liquidity, premium 0.14%); KOx thin ($80k); UBERx refused ($0 volume).
  - basket: built 2 unsigned Jupiter txs and refused UBERx.

  **Not verified:**
  - Gemini identify (no key; model id `gemini-3.8-flash` unconfirmed).
  - The Coingecko pro path.
  - Vercel deploy: **blocked by the permission classifier, so the owner must deploy or allow it.**

  **Findings:**
  - Token-2022 `scaledUiAmountConfig`, so holdings must use UI amounts.
  - The public CG API hits 429 under the smoke run, so the Analyst key is needed.
  - Many names are refused for $0 volume.

  Committed b433b14.
- 2026-12-07 **B2 APK toolchain**: doctor, package `fun.shelf.app`, prebuild, `assembleRelease`, badging. **Result: FAIL, root cause proven.**
  - Bundled ninja 1.10 in SDK cmake 3.22 has no long-path support, and the native object paths exceed 260 characters (reanimated, then gesture-handler codegen, even from `C:\s`).
  - A full build takes over 75 minutes on 4 cores.
  - The VPS (1 core / 1 GB) is too small.
  - **Decision:** APKs are built by GitHub Actions on Linux (`.github/workflows/ci.yml`: proxy tests + arm64 release and dev-client APKs, named with the commit). Repo `Techkeyy/ledge` is private until the freeze checks.
  - Also bumped RN to 0.88.1 (`expo install --fix`) so prebuilt expo-modules libs are used.
- 2026-12-07 **Director**:
  - Proxy ESM fix (`type: module`, `.js` imports). Root cause: FUNCTION_INVOCATION_FAILED on Vercel.
  - Deployed **https://ledge-proxy.vercel.app** with owner approval.
  - Live verify: universe 107; AAPLx ok, premium 0.10%; KOx thin; identify returns 503 until the Gemini key is set.
- 2026-12-07 **B3 app vertical slice**: onboarding/region, Your shelf (chain holdings, scaled UI amounts), camera → identify → basket verdict → one-session MWA `signAndSendTransactions` → confirmations, and devnet practice memo. **Result (director-verified at component level):**
  - tsc and lint clean; `expo export` OK.
  - `check-basket`: the user is fee payer and the only signer on the live Jupiter tx.
  - `signAndSendTransactions` = one `transact()` session (read from the source).

  **Unverified (all need the phone):** camera, identify, the wallet batch prompt, confirmations, holdings parsing on live Token-2022, and practice memo.

  **Follow-up:** the app calls the CG public `simple/price` for SOL directly. Move this to the proxy.

  Committed; CI run 47929657811 building the APK.
- 2026-12-08 **Director**:
  - CI Android job failed after 53 minutes; the annotation shows **ENOSPC (runner disk full)**, not code. Fix: free ~30 GB of preinstalled toolchains first, plus concurrency cancel. Rerun 47939998177.
  - Added proxy `/api/price` so the app never calls Coingecko directly (deployed, live `{"solUsd":59.29}`).
- 2026-12-08 **B4 design pass**: receipt → portfolio metaphor. The basket is a printed receipt (mono numbers, stamped OK/THIN/REFUSED chips); serif display, grotesk body, mono numbers; paper neutrals with a green ink accent; dark mode; icon and splash; every state. Logic is untouched. **Result (director-verified):** tsc and lint clean; Android export OK; text audit 0; icon viewed and looks right.

  **Director fix:** a timeout after send is now a truthful PENDING state (was shown as FAILED).

  **Not rendered on a device yet.**

  **Open items:**
  - Practice mode still reads holdings from mainnet.
  - The "unknown" skip label.
  - Template off-flow screens (tools/*) are off-palette.

  Committed cd4fe04 locally; held from push until CI run 47939998177 proves the Linux build.

- 2026-12-10 **Director**: spike merged to main (29f79af); Ledge tagged `ledge-parked`. §2–5 rewritten for Timely.
- 2026-12-10 **B5 proxy (Timely)**: `/api/bag` (wallet holdings via RPC + CoinGecko prices, 24h change, metadata; cached 60 s per owner) and `/api/exit` (unsigned Jupiter swaps holding → USDC for the owner's full balance, SOL keeps 0.02 for fees, impact refusals). vitest + tsc + live smoke against the owner's public address. No deploy (director deploys). **Result (director-verified):** tsc clean, 57/57 tests. Live smoke on the owner's wallet: $5.38 (SOL $4.86, USDC $0.52, USDG dust via Token-2022). Exit built SOL→USDC (reserve kept; owner is the only signer). Prices come from CoinGecko onchain token_price + tokens/multi (GeckoTerminal keyless; Pro path unverified). Committed f450114; deployed with owner approval; live /api/bag verified.
- 2026-12-10 **B6 app (Timely)**: rename to Timely (fun.timely.app, scheme timely), remove the Ledge UI from navigation, onboarding (welcome → connect → apps → rule → turn on / try it first), home, settings, the Pause card redesign (bag, move, CoinGecko movers, Close / Hold to open anyway, attribution), a bag-based watcher (snapshot move, owner, daily window), plain-language copy. tsc + lint + expo export; Kotlin compiled by CI. **Result:** tsc/lint/export clean; camera dependency removed; Jupiter id corrected to ag.jup.jupiter.android. Committed aa3ceb3; **CI 48488752567 green (Kotlin compiles)**. Not yet on a device. Move to USDC UI not built (B7).

- 2026-12-10 **Owner UAT #1 (first Timely build aa3ceb3)**: onboarding completed by the owner; card works. Feedback: "Open anyway is too easy"; presets too rigid (wants asymmetric up/down and combined conditions); the UI must impress. **Director decision (owner: "do it all"):**
  - A friction ladder (reason → countdown 10/30/60 s by opens today → 2 s hold), never a hard lock.
  - Strict mode, opt-in, pledge signed with MWA signMessage; emergency open with a 3-min wait.
  - Rule builder: ANY-of conditions (bag up X / down Y; a coin's 24h move incl. BTC/ETH/SOL market signals; price cross; daily window), edge-triggered with re-arm.
  - "Why it opened" on the card and in notifications.
  - Insights screen.
  - Move to USDC (from the notification and the card).
  - Seeker Genesis Token badge.
  - A full design pass by screenshot.
- 2026-12-10 **B7 native + rules (app/modules/hodl-lock + rule/strict screens)**, **B8 proxy market coins in /api/bag**, **B9 Move to USDC + SGT badge (new files + one home entry)**: run in parallel with file boundaries. **B10 Insights + design pass**: after B7 and B9. **Results:** B8 done by the director (6608b82, 59 tests, deployed with owner approval, live market verified). B7+B9 committed bd245a2. B10 committed 89eef9f (Insights, strict UI locks incl. Diagnostics loophole, dark-only design pass, pause icon). **CI 48503039122 green.** Nothing rendered on a device yet. Unverified: countdown under Battery saver, the signMessages signature format from Phantom, a one-session authorize+batch exit, notification deep links.

- 2026-12-10 **Director device review (build 89eef9f)**: Home, Pause card, friction ladder (reason → 10 s breathing countdown → hold → Phantom opened), Insights counting, the rule screen, and the exit quote all render and work on the S10+. Four layout bugs fixed (d45d6ee): home scroll under the status bar, This week not refreshing on resume, the card market line wrapping mid-item and repeating SOL, exit impact overflow. **T7 PASS** (see §3).

- 2026-12-10 **Owner device test (build f947c98)**: custom strict time works; the strict pledge was signed in Phantom (MWA signMessages); **no Pause card over Phantom during a Timely-initiated signature** (wallet pass, 5d4cc41); after signing, the card shows strict ("Emergency open" only). Owner: "works".

- 2026-12-10 **Analyst key**: the first paste was rejected (401 "API Key Missing" on both hosts) and took prices down briefly. Fix bca4e91: cg.ts auto-detects pro → demo → keyless and remembers. The owner re-added the key; the redeploy logs show `key mode: pro` with no auth failures. The Pro onchain path (token_price + tokens/multi) is now verified live.

- 2026-12-10 **Release signing**: CI signs the release APK with the owner's key (GitHub secrets ANDROID_KEYSTORE_B64/_PASSWORD, alias `timely`; keystore kept by the owner, never in the repo). Cert SHA-256 `CA:87:B7:68:…:8B:DF`. The identity site moved to **https://gettimely.vercel.app** (new Vercel project `gettimely`, deployed with the owner's approval); its assetlinks list fun.timely.app plus that cert. The app identity uri and SIWS domain are now gettimely (2a61caf). Pending: install the signed build (uninstall first, since the key changed) and confirm Phantom no longer says "could not be verified".

## 9. Risks / watch list

**Timely:**
- Android 13+ "restricted settings" for sideloaded accessibility apps: the permission guide must show the "Allow restricted settings" step (App info → ⋮). The Seeker runs Android 14 or later.
- Changing the app id breaks the wallet-identity verification (assetlinks lists fun.ledge.app) until the site is updated for fun.timely.app.
- CoinGecko public rate limits on `/api/bag` until the Analyst key arrives → 60 s cache.
- Judges may refuse the accessibility permission → demo mode is first-class.
- dApp Store policy on accessibility use → a clear in-app disclosure of what is read (only the foreground app's package name).

**Ledge (parked):**

- Vision mis-ID in the live demo → confirm step + allow-list + pre-registered test.
- Receipts abbreviate names and store brands have no parent stock → "not tokenized" lines (honest).
- Batch signing UX differs per wallet (one prompt vs several) → test Phantom, Solflare and Fake Wallet. Record which.
- xStocks restricted (US/CA/UK/AU) → region screen + README. Judges can use practice mode.
- 4-core laptop: Gradle builds are slow → build early, reuse.
- The Coingecko public API rate limit before the Analyst key → cache in the proxy.
