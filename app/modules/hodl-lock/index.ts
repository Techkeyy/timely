import { requireOptionalNativeModule } from 'expo'

/** Raw state from the native side (getState). Times are epoch ms. */
export interface HodlState {
  lockEnabled: boolean
  watcherRunning: boolean
  usageAccess: boolean
  overlay: boolean
  /** Both permissions are on, so the Pause card can appear over a paused app. */
  canPause: boolean
  owner: string | null
  /** Normalized last bag as JSON; parse with parseBag. */
  bagJson: string | null
  /** Move since lock in percent; null when it can't be computed yet. */
  movePct: number | null
  /** Legacy: bag up % (or bag down %) of the rule. Prefer rulesJson. */
  thresholdPct: number
  /** The rule as JSON (same shape as getRules); parse with parseRules. */
  rulesJson: string
  /** The rule in one native sentence ("Opens by itself if …"). */
  ruleText: string
  /** Why the apps last opened by themselves, e.g. "SOL fell 6.1% in 24h (CoinGecko)". */
  lastUnlockText: string | null
  lastUnlockAt: number
  /** Strict mode end (epoch ms; 0 = never set). */
  strictUntil: number
  strictActive: boolean
  /** Base58 pledge signature, or null when strict was turned on without a wallet. */
  strictSignature: string | null
  /** Completed "open anyway" today (local day): 0 → 10 s wait, 1 → 30 s, 2+ → 60 s. */
  openAnywayToday: number
  windowEnabled: boolean
  windowStartMinute: number
  windowDurationMinutes: number
  inWindow: boolean
  lockedAt: number
  baselineUsd: number
  lastUsd: number
  lastCheckAt: number
  lastError: string | null
  unlockedUntil: number
  lockedPackages: string[]
  lastSeenPackage: string | null
  now: number
}

export interface BagHolding {
  mint: string
  symbol: string
  name: string
  amount: number
  priceUsd: number
  usd: number
  change24hPct: number | null
}

/** BTC/ETH/SOL from CoinGecko /simple/price, sent by the proxy with the bag. */
export interface MarketCoin {
  /** "bitcoin" | "ethereum" | "solana" */
  id: string
  symbol: string
  priceUsd: number
  change24hPct: number | null
}

export interface StoredBag {
  asOf: string
  totalUsd: number
  solOnly: boolean
  holdingCount: number
  holdings: BagHolding[]
  other?: { dustCount?: number; unpricedCount?: number }
  /** Missing on bags stored before B7, empty when the proxy didn't send it. */
  market?: MarketCoin[]
}

export type MoveDirection = 'up' | 'down' | 'either'

/** key = a held mint, or "bitcoin" | "ethereum" | "solana" for market coins. Uses CoinGecko 24h change. */
export interface CoinMoveRule {
  key: string
  symbol: string
  pct: number
  direction: MoveDirection
}

export interface PriceCrossRule {
  key: string
  symbol: string
  above: number | null
  below: number | null
}

export interface RuleWindow {
  enabled: boolean
  startMinute: number
  durationMin: number
}

/** The rule: Timely opens the apps when ANY condition becomes true (edge-triggered, see HodlRules.kt). */
export interface Rules {
  bagUpPct: number | null
  bagDownPct: number | null
  coinMoves: CoinMoveRule[]
  priceCrosses: PriceCrossRule[]
  window: RuleWindow
}

export type StatsReason = 'checking' | 'buy' | 'sell' | 'news' | 'bored'

export interface Stats {
  sinceMs: number
  shown: number
  closed: number
  openedAnyway: number
  emergency: number
  autoUnlocks: number
  windowOpens: number
  failOpens: number
  /** Sum of countdown seconds waited before completed open-anyway. */
  waitedSTotal: number
  reasons: Record<StatsReason, number>
  perDay: { day: string; shown: number; closed: number; openedAnyway: number }[]
  firstEventAt: number | null
  /** Total bag value change (%) from the first history point after firstEventAt to the latest; includes deposits. */
  bagMoveSinceFirstEvent: number | null
}

/** One bag-value point per check (at most one per 10 min, max 1000). move = % since lock at that time. */
export interface BagPoint {
  t: number
  usd: number
  move?: number
}

export interface InstalledApp {
  pkg: string
  label: string
  installed: boolean
}

interface HodlNative {
  start(): Promise<boolean>
  stop(): Promise<boolean>
  checkNow(): Promise<boolean>
  refreshNow(): Promise<boolean>
  lockNow(): Promise<boolean>
  setLocked(packages: string[]): void
  /** Old API (Diagnostics): bag up = bag down = pct, other conditions kept. */
  setThreshold(pct: number): void
  /** Saves the rule (JSON of Rules; window optional). Returns the stored rule as JSON. */
  setRules(json: string): string
  getRules(): string
  /** Strict mode until untilMs (0 = off). Can't shorten a running strict: returns false. */
  setStrict(untilMs: number, signatureBase58: string | null): boolean
  /** JSON of Stats for events at or after sinceMs. */
  getStats(sinceMs: number): string
  /** JSON array of BagPoint at or after sinceMs. */
  getBagHistory(sinceMs: number): string
  /** Skip the card until this time (ms) because Timely itself opened the wallet to sign. 0 clears. */
  setWalletPass(untilMs: number): void
  setEnabled(enabled: boolean): void
  setOwner(pubkey: string | null): void
  setWindow(enabled: boolean, startMinute: number, durationMin: number): void
  resetBaseline(): void
  getState(): HodlState
  getLog(): string[]
  hasUsageAccess(): boolean
  hasOverlay(): boolean
  isPackageInstalled(pkg: string): boolean
  getInstalledApps(candidates: string[]): InstalledApp[]
  openUsageAccessSettings(): void
  openOverlaySettings(): void
  openAppInfo(): void
  launchDemo(): void
}

/** Timely's native lock module, or null when the native side is missing (iOS, web, old build). */
export const Hodl = requireOptionalNativeModule<HodlNative>('LedgeHodl')

export function parseBag(json: string | null | undefined): StoredBag | null {
  if (!json) return null
  try {
    const bag = JSON.parse(json) as StoredBag
    return Array.isArray(bag.holdings) ? bag : null
  } catch {
    return null
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Parses rule JSON from getRules / getState().rulesJson; tolerant of missing fields. */
export function parseRules(json: string | null | undefined): Rules | null {
  if (!json) return null
  try {
    const r = JSON.parse(json) as Partial<Rules>
    const w = (r.window ?? {}) as Partial<RuleWindow>
    return {
      bagDownPct: num(r.bagDownPct),
      bagUpPct: num(r.bagUpPct),
      coinMoves: Array.isArray(r.coinMoves) ? r.coinMoves : [],
      priceCrosses: Array.isArray(r.priceCrosses) ? r.priceCrosses : [],
      window: {
        durationMin: num(w.durationMin) ?? 15,
        enabled: !!w.enabled,
        startMinute: num(w.startMinute) ?? 20 * 60,
      },
    }
  } catch {
    return null
  }
}

export function parseStats(json: string | null | undefined): Stats | null {
  if (!json) return null
  try {
    return JSON.parse(json) as Stats
  } catch {
    return null
  }
}

export function parseBagHistory(json: string | null | undefined): BagPoint[] {
  if (!json) return []
  try {
    const arr = JSON.parse(json) as BagPoint[]
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}
