# Ledge (formerly Shelf): director.md

> **STATUS (2026-12-08, Phase 3): BUILDING. The app runs on the owner's phone (Galaxy S10+, Android 12, Phantom 26.44); the core buy is not yet proven.**
> - **Renamed Shelf → Ledge** (owner, 2026-12-08). App id `fun.ledge.app`, scheme `ledge`. Proxy now at **https://ledge-proxy.vercel.app** (new Vercel project; old shelf-proxy is still up for old APKs and can be deleted later). Repo **Techkeyy/ledge** (GitHub redirects the old name). Only the local folder is still Desktop/shelf.
> - CI is green on Linux. The designed APK (55b621a) was installed and renders correctly in dark mode.
> - **Battery saver: PROVEN on device 2026-12-09.** With low_power=1, Ledge 8629069 connected to Phantom (authorize ok, account eMMEh8…G54obK shown). The keep-alive foreground service works.
> - **Wallet identity:** Phantom showed 'app' plus a red 'could not be verified' banner with uri app://app. Fix: identity uri `https://getledge.vercel.app` plus icon, verified by `/.well-known/assetlinks.json` (package fun.ledge.app, cert FA:C6:…:3B:9C, the template debug key). Static site in `site/` (Vercel project ledge-app, domain getledge.vercel.app). **When the release keystore lands, update the fingerprint.** Banner gone? unproven until the next build.
> - The owner's Phantom holds ~$0.69. Kill test needs ~$3 plus ~0.02 SOL.
> - Blocked on the owner: Gemini key, Coingecko Analyst key (**12 Dec 23:59 UTC**), wallet funding.

Any director taking over: read this file top to bottom. Then read
`Desktop/skill/master director skill.txt` (the standard) and
`Desktop/skill/idea-research/coingecko-seeker-longtail-idea-research.md` (why this idea, rivals, odds).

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

## 2. Product promise

- **PRODUCT:** Shelf.
- **ONE-LINER:** *Own what you already buy. Snap your receipt (or any product), and Shelf turns your shopping into a basket of the companies behind it, as tokenized stocks on Solana, checked for liquidity by Coingecko.*
- **INTENDED USER:** a non-US crypto holder with USDC or SOL in a Solana wallet on Android. They want US-stock exposure but don't know where to start, and they already shop at brands owned by public companies.
- **CORE PROBLEM:**
  - "Which stock?" paralysis.
  - Tokenized stocks are hard to find (131 names, several issuers).
  - Many are too thin to buy safely, and the swap UI happily quotes a pool with $21/day of volume.
- **REAL USER JOURNEY (primary acceptance test):**
  1. Open Shelf, then see the region and disclosure screen once.
  2. Connect wallet (MWA).
  3. Photograph a receipt (or a product).
  4. Shelf lists the items → brand → parent company → xStock, or "not tokenized", or "too thin". The user can untick any line.
  5. Choose an amount (default $1 per company), then see the basket verdict (each name's Solana liquidity, weekend move, premium vs the real share, issuer controls).
  6. Tap Buy basket → **one wallet session signs every swap** (MWA `signAndSendTransactions`).
  7. See confirmations with Solscan links → "Your shelf" shows holdings read from the chain, valued by Coingecko.
  8. Return later → Your shelf shows value and change, and the next receipt adds to it.
- **FINAL OUTCOME:** the user's own wallet holds mainnet xStock tokens of the companies behind what they bought.

**CORE OUTCOME:** *Shelf is only genuinely working when a person photographs a real receipt or product on an Android phone and ends up holding, in their own wallet, mainnet xStock tokens of the correct parent companies, with every name that is unavailable or too thin refused before they sign.*

**Practice mode (devnet):** the same flow, but the final step signs a devnet memo transaction recording the basket. It does not buy anything, and it is labelled "Practice: no real purchase". It exists so judges can complete connect and sign without spending money. It is never presented as the product outcome.

## 3. Claim → mechanism → proof ledger

| # | Claim | Mechanism | Boundary / enforcement | Required proof | Current | Status |
|---|---|---|---|---|---|---|
| C1 | Photo → correct parent company | Gemini vision (proxy) returns brand + parent + ticker → **ticker validated against the live Coingecko xStocks list**; the user confirms each line | SOFT (model) + HARD (allow-list: a ticker not in the list is never offered) | Pre-registered test: ≥12/15 real items map correctly or say "not tokenized", with 0 wrong tickers offered | none | OPEN |
| C2 | Thin names refused before signing | Proxy verdict: Coingecko Solana pool liquidity + 24h volume against a floor; the app cannot add a refused name to the basket, and the proxy refuses to build its swap | HARD at the proxy tx-builder (UI can't bypass) | UBERx-class name refused in the UI, and a direct proxy call also refuses | none | OPEN |
| C3 | One wallet session buys the basket | Proxy builds one Jupiter v0 tx per name for the user's pubkey; the app sends all through MWA `signAndSendTransactions` | Wallet (user signs) | Mainnet signatures for ≥3 names from one session on a real phone; tokens visible on Solscan | none | OPEN |
| C4 | Self-custody, Shelf never holds funds | The user is the fee payer and only signer; no program; the proxy only returns unsigned txs | HARD (no server keys can move funds) | Tx inspection: one signer = user | by design | OPEN |
| C5 | Verdict data is real Coingecko data | Proxy calls CG `/coins/markets?category=xstocks-ecosystem`, `/onchain/networks/solana/tokens/{mint}/pools`, `/coins/{id}/market_chart`; shown with "Data by CoinGecko" and an as-of time | — | Live calls in the logs; the card shows the timestamp | none | OPEN |
| C6 | Premium vs the real share | Yahoo chart API quote (market-hours aware) vs the CG token price | OBSERVATIONAL | Card shows both prices plus market state; "unavailable" when Yahoo fails, never 0% | none | OPEN |
| C7 | Issuer controls disclosed | Read the xStock mint's Token-2022 extensions (permanentDelegate, pausable, transferHook) from RPC | — | Card line "Issuer can pause / reclaim" from live mint data | verified on AAPLx by hand | PARTIAL |
| C8 | Keys never ship in the APK | All keys only in Vercel env; the app knows only the proxy URL | HARD | `grep` of the APK and repo for key patterns = 0; `.env.example` only | none | OPEN |
| C9 | "Your shelf" is chain truth | Holdings read from RPC token accounts (Token-2022) filtered to xStock mints; cost basis kept locally per purchase | — | Matches Solscan after purchase | none | OPEN |

Language rules:
- Say "tokenized exposure (xStocks)", **never** "own shares".
- Never write "fair price" without the reference price shown.
- Never write "first ever". Prior art (SnapTicker, Shotcall, Stock FindAR) does camera → ticker. The new part is the Coingecko verdict plus a self-custodial basket.

## 3b. PRE-REGISTERED KILL TEST (written 2026-12-09, before any run)

Run on mainnet, on the owner's phone (Galaxy S10+, Phantom), through the app and MWA, with Battery saver ON.
- **Test A:** one USDC → xStock swap (a product scan, one line, about $1). PASS = the swap is confirmed AND the xStock token balance in the wallet rises within 60 s of the approval. It must PASS **twice in a row** (A1, A2).
- **Test B:** a basket of 2–3 companies (about $1 each) in **one** Phantom approval. PASS = every line confirmed AND every token balance rises within 60 s.
- **Fail rule:** two failures in a row = FAIL, recorded as FAIL.
  - **Structural cause → the idea changes:** Jupiter cannot route; the tokens cannot land in a user wallet; Phantom will not sign a batch.
  - **Bug in our code:** fix it, then re-run A and B from zero. Earlier passes do not carry over.
- **Evidence to record:** signatures, a Solscan link for each, the balance before and after, and the time from approval to confirmed.
- **Results:**
  - **A1: PASS (2026-12-09 07:44 UTC).** Sprite scan → KOx (THIN, $76k), $1. Tx `3kP5KD87hb7TjaxnLTivmbUTKeBDkNe7mmqw89pbDh9PLZV2R2bFMVHHR6R6cgyLKHR3FK4sEBt8Fq9Cyv7e1jfs`, err null.
    - Only signer: `eMMEh84r6rodPg3QNKfUX8dhi34Swd1kChsrDG54obK`.
    - KOx 0 → 0.01004856.
    - Approve 07:44:32 → block 07:44:38 (~6 s).
    - **Deviation:** the input was SOL, not USDC. The wallet held 0.52 USDC, below $1, so the app fell back to SOL by design.
    - Noted: a first sign session (07:44:15) ended with no tx (cause: ask owner).
    - Phantom declines `reauthorize` for an unverified identity, so every buy needs a fresh Connect.
  - A2: pending. B: pending.

**Eligibility note:** the owner states Nigeria is not restricted for xStocks (2026-12-09). Owner's call; the director could not verify it (Kraken pages unreachable). Even so, the demo does not lead with naira receipts.

## 4. Architecture (keep it this small)

```
app/   Expo (expo-kit-wallet template), Android.
       Screens: Onboard (region + disclosure) → Home (Your shelf) → Scan (camera)
       → Basket (verdict + amounts) → Done.
       Libraries: expo-camera, @wallet-ui/react-native-kit (MWA), @solana/kit.
proxy/ Vercel serverless (Node/TS). The only place keys live.
       POST /api/identify   {imageBase64, kind: receipt|product} → items[]
       GET  /api/universe    xStocks list (CG), cached 10 min
       POST /api/verdict     {coingeckoIds[]} → per-name liquidity/volume/weekend move/premium/issuer controls
       POST /api/basket      {owner, inputMint, lines[{mint, usd}]} → unsigned Jupiter v0 txs (refuses thin names)
       POST /api/practice    (none: practice memo tx built in the app on devnet)
```

- **Data sources:** Coingecko (Analyst key when we have it; until then the public API and GeckoTerminal public), Yahoo chart (keyless), Solana mainnet RPC (Helius free if needed), Jupiter `lite-api.jup.ag/swap/v1` (keyless).
- **No database.** Purchases are stored on the device (MMKV).

## 5. Plan (8 days; build vertically)

| Day | Phase | Goal / gate |
|---|---|---|
| D1 Mon 7 | 0–2 | Director setup. Proxy skeleton + universe + verdict + basket endpoints with unit tests. Template builds an APK locally |
| D2 Tue 8 | 2 | **KILL TEST on a real phone:** the template connects through MWA; a proxy-built basket of 2–3 Jupiter txs is signed in one session on mainnet with ~$3 total. Vision test 15/15 items, pass rule ≥12 with 0 wrong tickers |
| D3 Wed 9 | 3 | Vertical slice: camera → identify → basket → sign → Your shelf (ugly is fine) |
| D4 Thu 10 | 4 | Product shell with the design skill (editorial, calm). Onboarding/region, practice mode, verdict cards, attribution |
| D5 Fri 11 | 5 | Failure states: stale data, vision miss, Yahoo down, RPC down, wallet reject, partial basket fill. Adversarial: direct proxy call for a thin name |
| D6 Sat 12 | 6 | Signed release APK + GitHub release (with commit hash). Repo public; CI badge; README (perfect-readme). Cold reviewer pass #1. **Analyst key claimed by today** |
| D7 Sun 13 | 7 | Owner UAT on a fresh phone/wallet plus a second person. Representative input: the owner's real weekly receipt. Fix findings |
| D8 Mon 14 | 7 | Demo video (demo-video skill) with a real mainnet basket. Cold reviewer pass #2. Freeze gate |
| D9 Tue 15 | — | Submit early (by 18:00 UTC), X post. Buffer |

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

## 9. Risks / watch list

- Vision mis-ID in the live demo → confirm step + allow-list + pre-registered test.
- Receipts abbreviate names and store brands have no parent stock → "not tokenized" lines (honest).
- Batch signing UX differs per wallet (one prompt vs several) → test Phantom, Solflare and Fake Wallet. Record which.
- xStocks restricted (US/CA/UK/AU) → region screen + README. Judges can use practice mode.
- 4-core laptop: Gradle builds are slow → build early, reuse.
- The Coingecko public API rate limit before the Analyst key → cache in the proxy.
