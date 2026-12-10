import type { HodlState } from '../../../modules/hodl-lock'

export const usd = (n: number | null | undefined, digits = 2) =>
  n == null || !Number.isFinite(n)
    ? 'unavailable'
    : `$${n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`

/** "−6.2%" with a real minus sign, or "+6.2%". */
export const signedPct = (v: number, digits = 1) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(digits)}%`

export const pctText = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

export const clock = (minuteOfDay: number) => {
  const m = ((minuteOfDay % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export const timeOf = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', hour12: false, minute: '2-digit' })

export function ago(now: number, at: number) {
  if (at <= 0) return 'never'
  const min = Math.floor((now - at) / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`
}

export const shortAddress = (a: string) => (a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a)

/** The rule in one plain sentence. */
export function describeRule(
  s: Pick<HodlState, 'thresholdPct' | 'windowEnabled' | 'windowStartMinute' | 'windowDurationMinutes'>,
  solOnly: boolean,
) {
  const subject = solOnly ? 'SOL moves' : 'your bag moves'
  let text = `Your apps open by themselves if ${subject} ${pctText(s.thresholdPct)}% either way since you locked.`
  if (s.windowEnabled) {
    text += ` They're also open every day at ${clock(s.windowStartMinute)} for ${s.windowDurationMinutes} min.`
  }
  return text
}

export type Status =
  | { kind: 'off' }
  | { kind: 'needs-permission' }
  | { kind: 'open'; until: number }
  | { kind: 'window'; untilMinute: number }
  | { kind: 'locked' }

export function statusOf(s: HodlState): Status {
  if (!s.lockEnabled) return { kind: 'off' }
  if (!s.a11yEnabled) return { kind: 'needs-permission' }
  if (s.unlockedUntil > s.now) return { kind: 'open', until: s.unlockedUntil }
  if (s.inWindow) return { kind: 'window', untilMinute: s.windowStartMinute + s.windowDurationMinutes }
  return { kind: 'locked' }
}
