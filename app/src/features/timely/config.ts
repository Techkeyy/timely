export const PROXY_URL = (process.env.EXPO_PUBLIC_PROXY_URL ?? 'https://ledge-proxy.vercel.app').replace(/\/$/, '')

/** Review build for judges: no Accessibility Service, so Play Protect lets a browser install through. The demo card stands in for live pauses. */
export const JUDGE_BUILD = process.env.EXPO_PUBLIC_TIMELY_JUDGE === '1'

export type AppKind = 'wallet' | 'dex' | 'exchange' | 'chat'

export interface CandidateApp {
  pkg: string
  label: string
  kind: AppKind
}

/**
 * Trading apps Timely knows about. Ids checked against Google Play listings (Dec 2026). The same
 * list is in modules/hodl-lock AndroidManifest <queries> so Android lets Timely see them.
 */
export const CANDIDATE_APPS: CandidateApp[] = [
  { kind: 'wallet', label: 'Phantom', pkg: 'app.phantom' },
  { kind: 'wallet', label: 'Solflare', pkg: 'com.solflare.mobile' },
  { kind: 'wallet', label: 'Backpack', pkg: 'app.backpack.mobile' },
  { kind: 'dex', label: 'Jupiter', pkg: 'ag.jup.jupiter.android' },
  { kind: 'dex', label: 'DEX Screener', pkg: 'com.dexscreener' },
  { kind: 'exchange', label: 'Binance', pkg: 'com.binance.dev' },
  { kind: 'exchange', label: 'Coinbase', pkg: 'com.coinbase.android' },
  { kind: 'exchange', label: 'Bybit', pkg: 'com.bybit.app' },
  { kind: 'exchange', label: 'OKX', pkg: 'com.okinc.okex.gp' },
  { kind: 'chat', label: 'Telegram', pkg: 'org.telegram.messenger' },
]

/** Ticked by default when installed: wallets and DEX apps only. */
export const isDefaultLocked = (app: CandidateApp) => app.kind === 'wallet' || app.kind === 'dex'

export const labelFor = (pkg: string) => CANDIDATE_APPS.find((a) => a.pkg === pkg)?.label ?? pkg

export interface RulePreset {
  key: 'calm' | 'normal' | 'twitchy'
  name: string
  pct: number
  example: string
}

export const RULE_PRESETS: RulePreset[] = [
  { example: 'A $1,000 bag opens your apps at $900 or $1,100.', key: 'calm', name: 'Calm', pct: 10 },
  { example: 'A $1,000 bag opens your apps at $950 or $1,050.', key: 'normal', name: 'Normal', pct: 5 },
  { example: 'A $1,000 bag opens your apps at $970 or $1,030.', key: 'twitchy', name: 'Twitchy', pct: 3 },
]

export const DEFAULT_THRESHOLD = 5
export const WINDOW_HOURS = [7, 9, 12, 18, 20, 22] as const
export const WINDOW_DURATIONS = [15, 30] as const
