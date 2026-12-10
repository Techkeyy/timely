import { requireOptionalNativeModule } from 'expo'

/** Raw state from the native side (getState). Times are epoch ms. */
export interface HodlState {
  lockEnabled: boolean
  watcherRunning: boolean
  a11yEnabled: boolean
  isAccessibilityEnabled: boolean
  owner: string | null
  /** Normalized last bag as JSON; parse with parseBag. */
  bagJson: string | null
  /** Move since lock in percent; null when it can't be computed yet. */
  movePct: number | null
  thresholdPct: number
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

export interface StoredBag {
  asOf: string
  totalUsd: number
  solOnly: boolean
  holdingCount: number
  holdings: BagHolding[]
  other?: { dustCount?: number; unpricedCount?: number }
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
  setThreshold(pct: number): void
  setEnabled(enabled: boolean): void
  setOwner(pubkey: string | null): void
  setWindow(enabled: boolean, startMinute: number, durationMin: number): void
  resetBaseline(): void
  getState(): HodlState
  getLog(): string[]
  isAccessibilityEnabled(): boolean
  isPackageInstalled(pkg: string): boolean
  getInstalledApps(candidates: string[]): InstalledApp[]
  openAccessibilitySettings(): void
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
