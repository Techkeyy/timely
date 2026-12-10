import {
  type CoinMoveRule,
  Hodl,
  type HodlState,
  type MoveDirection,
  parseRules,
  type PriceCrossRule,
  type Rules,
  type StoredBag,
} from '../../../modules/hodl-lock'
import { DEFAULT_THRESHOLD, RULE_PRESETS, type RulePreset } from '@/features/timely/config'
import { clock, pctText, signedPct } from '@/features/timely/format'

export const SOL_MINT = 'So11111111111111111111111111111111111111112'

/** Market conditions (bag up/down, coin moves, price crosses). The daily window is extra. */
export const MAX_CONDITIONS = 6

/** Steps for the % steppers. */
export const PCT_STEPS = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50] as const

export const DEFAULT_WINDOW = { durationMin: 15, enabled: false, startMinute: 20 * 60 }

export const DEFAULT_RULES: Rules = {
  bagDownPct: DEFAULT_THRESHOLD,
  bagUpPct: DEFAULT_THRESHOLD,
  coinMoves: [],
  priceCrosses: [],
  window: DEFAULT_WINDOW,
}

/** The stored rule, from native state (older builds: the single threshold). */
export function rulesOf(state: HodlState | null): Rules {
  if (!state) return DEFAULT_RULES
  const parsed = parseRules(state.rulesJson)
  if (parsed) return parsed
  return {
    bagDownPct: state.thresholdPct,
    bagUpPct: state.thresholdPct,
    coinMoves: [],
    priceCrosses: [],
    window: {
      durationMin: state.windowDurationMinutes,
      enabled: state.windowEnabled,
      startMinute: state.windowStartMinute,
    },
  }
}

export function readRules(): Rules {
  if (!Hodl) return DEFAULT_RULES
  try {
    return rulesOf(Hodl.getState())
  } catch {
    return DEFAULT_RULES
  }
}

export function saveRules(rules: Rules) {
  Hodl?.setRules(JSON.stringify(rules))
}

export const presetRules = (p: RulePreset, window: Rules['window']): Rules => ({
  bagDownPct: p.pct,
  bagUpPct: p.pct,
  coinMoves: [],
  priceCrosses: [],
  window,
})

/** The preset this rule is, or null when it's a custom mix. */
export function presetOf(r: Rules): RulePreset | null {
  if (r.coinMoves.length || r.priceCrosses.length) return null
  return RULE_PRESETS.find((p) => r.bagUpPct === p.pct && r.bagDownPct === p.pct) ?? null
}

export const conditionCount = (r: Rules) =>
  (r.bagUpPct != null ? 1 : 0) + (r.bagDownPct != null ? 1 : 0) + r.coinMoves.length + r.priceCrosses.length

/** At least one condition (the daily window counts). */
export const isValidRule = (r: Rules) => conditionCount(r) > 0 || r.window.enabled

// --- Coins and quotes ---

export interface CoinOption {
  key: string
  symbol: string
  name: string
}

export interface Quote {
  priceUsd: number
  change24hPct: number | null
}

const MARKET_NAMES: Record<string, string> = { bitcoin: 'Bitcoin', ethereum: 'Ethereum', solana: 'Solana' }

/** BTC/ETH/SOL market coins first, then held coins by value (held SOL folds into the market SOL). */
export function coinOptions(bag: StoredBag | null): CoinOption[] {
  const out: CoinOption[] = []
  const market = bag?.market ?? []
  for (const m of market) out.push({ key: m.id, name: MARKET_NAMES[m.id] ?? m.symbol, symbol: m.symbol })
  const hasMarketSol = market.some((m) => m.id === 'solana')
  const held = [...(bag?.holdings ?? [])].filter((h) => h.priceUsd > 0).sort((a, b) => b.usd - a.usd)
  for (const h of held) {
    if (h.mint === SOL_MINT && hasMarketSol) continue
    if (out.some((o) => o.key === h.mint)) continue
    out.push({ key: h.mint, name: h.name, symbol: h.symbol })
    if (out.length >= 9) break
  }
  return out
}

/** Same lookup as the native engine: market id, then held mint; SOL falls back both ways. */
export function quoteFor(key: string, bag: StoredBag | null): Quote | null {
  const market = bag?.market ?? []
  const holdings = bag?.holdings ?? []
  const m = market.find((c) => c.id === key)
  if (m) return { change24hPct: m.change24hPct, priceUsd: m.priceUsd }
  const h = holdings.find((x) => x.mint === key && x.priceUsd > 0)
  if (h) return { change24hPct: h.change24hPct, priceUsd: h.priceUsd }
  if (key === 'solana') {
    const s = holdings.find((x) => x.mint === SOL_MINT && x.priceUsd > 0)
    if (s) return { change24hPct: s.change24hPct, priceUsd: s.priceUsd }
  }
  if (key === SOL_MINT) {
    const s = market.find((c) => c.id === 'solana')
    if (s) return { change24hPct: s.change24hPct, priceUsd: s.priceUsd }
  }
  return null
}

/** "$95,120", "$60.91", "$0.002314". */
export function priceText(v: number) {
  if (!Number.isFinite(v)) return 'unavailable'
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
  if (v >= 1) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  return `$${v.toPrecision(4)}`
}

/** A tidy step for a price: 60.91 → 1, 95,000 → 1,000, 0.0023 → 0.0001. */
export function priceStep(price: number) {
  if (!(price > 0)) return 1
  return 10 ** (Math.floor(Math.log10(price)) - 1)
}

export function roundTo(v: number, step: number) {
  const r = Math.round(v / step) * step
  // Trim float noise (0.30000000000000004).
  return Number(r.toPrecision(10))
}

/** A starting target ±10% from the current price, on a tidy step. */
export function defaultCross(price: number, side: 'above' | 'below') {
  return roundTo(price * (side === 'above' ? 1.1 : 0.9), priceStep(price))
}

export function stepPct(v: number, dir: 1 | -1) {
  const steps = PCT_STEPS as readonly number[]
  const exact = steps.indexOf(v)
  if (exact >= 0) return steps[Math.min(steps.length - 1, Math.max(0, exact + dir))]
  if (dir === 1) return steps.find((s) => s > v) ?? steps[steps.length - 1]
  return [...steps].reverse().find((s) => s < v) ?? steps[0]
}

// --- Plain words ---

const how = (d: MoveDirection) => (d === 'up' ? 'rises' : d === 'down' ? 'falls' : 'moves')

export const bagUpSentence = (pct: number, solOnly: boolean) =>
  `${solOnly ? 'SOL' : 'Your bag'} rises ${pctText(pct)}% since you locked`
export const bagDownSentence = (pct: number, solOnly: boolean) =>
  `${solOnly ? 'SOL' : 'Your bag'} falls ${pctText(pct)}% since you locked`
export const coinMoveSentence = (m: CoinMoveRule) =>
  `${m.symbol} ${how(m.direction)} ${pctText(m.pct)}%${m.direction === 'either' ? ' either way' : ''} in 24 hours`
export const crossSentence = (p: PriceCrossRule) =>
  p.above != null ? `${p.symbol} goes above ${priceText(p.above)}` : `${p.symbol} goes below ${priceText(p.below ?? 0)}`

/** "SOL is $60.91 now, −1.6% today." */
export function quoteLine(symbol: string, q: Quote | null) {
  if (!q) return `${symbol}: no CoinGecko price yet.`
  const today = q.change24hPct != null ? `, ${signedPct(q.change24hPct)} today` : ''
  return `${symbol} is ${priceText(q.priceUsd)} now${today}.`
}

/** "SOL is $60.91 now, 9.1% below that." */
export function crossLine(p: PriceCrossRule, q: Quote | null) {
  const target = p.above ?? p.below
  if (!q || target == null) return quoteLine(p.symbol, q)
  const gap = ((target - q.priceUsd) / q.priceUsd) * 100
  const where =
    Math.abs(gap) < 0.05 ? 'right at that' : `${Math.abs(gap).toFixed(1)}% ${gap > 0 ? 'below' : 'above'} that`
  return `${p.symbol} is ${priceText(q.priceUsd)} now, ${where}.`
}

/** Each condition as a plain sentence, in rule order. */
export function ruleSentences(r: Rules, solOnly: boolean): string[] {
  const out: string[] = []
  if (r.bagUpPct != null && r.bagDownPct != null && r.bagUpPct === r.bagDownPct) {
    out.push(`${solOnly ? 'SOL' : 'Your bag'} moves ${pctText(r.bagUpPct)}% either way since you locked`)
  } else {
    if (r.bagUpPct != null) out.push(bagUpSentence(r.bagUpPct, solOnly))
    if (r.bagDownPct != null) out.push(bagDownSentence(r.bagDownPct, solOnly))
  }
  for (const m of r.coinMoves) out.push(coinMoveSentence(m))
  for (const p of r.priceCrosses) {
    if (p.above != null) out.push(crossSentence({ ...p, below: null }))
    if (p.below != null) out.push(crossSentence({ ...p, above: null }))
  }
  return out
}

export const windowSentence = (w: Rules['window']) => `Every day at ${clock(w.startMinute)} for ${w.durationMin} min`

const lower = (s: string) => (s.startsWith('Your ') ? `your ${s.slice(5)}` : s)

function joinOr(parts: string[]) {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}`
}

/** One summary sentence for the whole rule. */
export function ruleSummary(r: Rules, solOnly: boolean) {
  const parts = ruleSentences(r, solOnly).map(lower)
  let text = parts.length ? `Your apps open by themselves when ${joinOr(parts)}.` : ''
  if (r.window.enabled) {
    const w = `every day at ${clock(r.window.startMinute)} for ${r.window.durationMin} min`
    text += parts.length ? ` They're also open ${w}.` : `Your apps are open ${w}.`
  }
  return text || 'No rule yet. Add at least one condition.'
}

/** Short label for Settings: "±5%", "+5% / −3% · 2 more", "Custom: 3 conditions". */
export function ruleShortLabel(r: Rules) {
  const preset = presetOf(r)
  const extra = r.coinMoves.length + r.priceCrosses.length
  let base = ''
  if (preset) base = `${preset.name} ±${pctText(preset.pct)}%`
  else if (r.bagUpPct != null && r.bagUpPct === r.bagDownPct) base = `±${pctText(r.bagUpPct)}%`
  else {
    const bits: string[] = []
    if (r.bagUpPct != null) bits.push(`+${pctText(r.bagUpPct)}%`)
    if (r.bagDownPct != null) bits.push(`−${pctText(r.bagDownPct)}%`)
    base = bits.join(' / ')
  }
  const more = extra ? `${extra} coin condition${extra === 1 ? '' : 's'}` : ''
  const parts = [base, more].filter(Boolean)
  if (r.window.enabled) parts.push(`open daily at ${clock(r.window.startMinute)}`)
  return parts.join(' · ') || 'No rule yet'
}
