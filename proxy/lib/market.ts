// US market clock + weekend/after-hours move. Holidays are not modelled.
const NY = 'America/New_York'

function nyParts(ms: number) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: NY, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short' })
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]))
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, wd: p.weekday }
}

/** UTC ms for a wall-clock time in New York. */
function nyToUtc(y: number, m: number, d: number, h: number, min: number): number {
  const guess = Date.UTC(y, m - 1, d, h, min)
  const p = nyParts(guess)
  return guess - (Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - guess)
}

const isWeekday = (wd: string) => wd !== 'Sat' && wd !== 'Sun'

export function usMarketOpen(nowMs: number): boolean {
  const p = nyParts(nowMs)
  const mins = p.h * 60 + p.min
  return isWeekday(p.wd) && mins >= 9 * 60 + 30 && mins < 16 * 60
}

/** Most recent weekday 16:00 New York time at or before nowMs. */
export function lastUsClose(nowMs: number): number {
  const today = nyParts(nowMs)
  for (let back = 0; back < 8; back++) {
    const probe = Date.UTC(today.y, today.m - 1, today.d - back, 12) // noon UTC of that NY date is safely the same date
    const p = nyParts(probe)
    if (!isWeekday(p.wd)) continue
    const close = nyToUtc(p.y, p.m, p.d, 16, 0)
    if (close <= nowMs) return close
  }
  throw new Error('no close found')
}

/** prices: [ms, usd][] ascending. Returns % change from the point nearest the last US close to the latest point. */
export function weekendMove(prices: [number, number][], nowMs: number): { pctSinceLastUsClose: number | null; usMarketOpen: boolean } {
  const open = usMarketOpen(nowMs)
  if (!prices.length) return { pctSinceLastUsClose: null, usMarketOpen: open }
  const close = lastUsClose(nowMs)
  let nearest = prices[0]
  for (const p of prices) if (Math.abs(p[0] - close) < Math.abs(nearest[0] - close)) nearest = p
  if (Math.abs(nearest[0] - close) > 3 * 3600_000) return { pctSinceLastUsClose: null, usMarketOpen: open }
  const last = prices[prices.length - 1][1]
  return { pctSinceLastUsClose: ((last - nearest[1]) / nearest[1]) * 100, usMarketOpen: open }
}
