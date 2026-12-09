import { requireOptionalNativeModule } from 'expo'

export interface HodlState {
  lockedPackages: string[]
  thresholdPct: number
  baselineUsd: number
  lastUsd: number
  lastCheckAt: number
  lastError: string | null
  unlockedUntil: number
  lockEnabled: boolean
  lastSeenPackage: string | null
  isAccessibilityEnabled: boolean
  watcherRunning: boolean
  now: number
}

interface HodlNative {
  start(): Promise<boolean>
  stop(): Promise<boolean>
  checkNow(): Promise<boolean>
  setLocked(packages: string[]): void
  setThreshold(pct: number): void
  setEnabled(enabled: boolean): void
  resetBaseline(): void
  getState(): HodlState
  getLog(): string[]
  isPackageInstalled(pkg: string): boolean
  openAccessibilitySettings(): void
  openAppInfo(): void
  launchDemo(): void
}

/** Hodl Mode spike native module, or null when the native side is missing (iOS, web, old build). */
export const Hodl = requireOptionalNativeModule<HodlNative>('LedgeHodl')

export const DEFAULT_LOCKED_PACKAGES = [
  'app.phantom',
  'com.solflare.mobile',
  'ag.jup.mobile',
  'ag.jup.jupiter.android',
  'com.dexscreener',
  'com.dexscreener.android',
  'org.telegram.messenger',
]
