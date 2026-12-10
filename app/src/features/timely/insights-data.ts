import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { AppState } from 'react-native'

import {
  type BagPoint,
  Hodl,
  parseBagHistory,
  parseStats,
  type Stats,
  type StatsReason,
} from '../../../modules/hodl-lock'
import { signedPct } from '@/features/timely/format'

/**
 * Insights come only from what this phone recorded (native getStats / getBagHistory). Nothing is
 * seeded or estimated: with no events the screen shows an empty state.
 */

export const DAYS = 7

export const REASON_LABELS: { key: StatsReason; label: string }[] = [
  { key: 'checking', label: 'Just checking' },
  { key: 'buy', label: 'Buy' },
  { key: 'sell', label: 'Sell' },
  { key: 'news', label: 'Something happened' },
  { key: 'bored', label: 'Bored' },
]

const pad = (n: number) => String(n).padStart(2, '0')

/** "yyyy-MM-dd" in local time, the same key the native side uses for perDay. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function startOfDay(ms: number) {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Local midnight `n` days before today's midnight (DST-safe: steps by calendar day). */
function daysAgo(now: number, n: number) {
  const d = new Date(startOfDay(now))
  d.setDate(d.getDate() - n)
  return d
}

export interface DayBar {
  key: string
  /** "Mon" */
  label: string
  isToday: boolean
  shown: number
  closed: number
  openedAnyway: number
  /** Before the first recorded event: no data, not zero. */
  beforeStart: boolean
}

export interface Insights {
  sinceMs: number
  now: number
  stats: Stats | null
  history: BagPoint[]
  days: DayBar[]
  /** Paused and didn't open anyway (closed, went back, or left the card). */
  kept: number
  keptPct: number | null
  /** Consecutive days up to today with no "open anyway"; null before any data. */
  streak: number | null
  bagChange: BagChange | null
  hasEvents: boolean
}

export interface BagChange {
  pct: number
  /** True when the move is price-only (from the lock measure); false when it is total value. */
  priceOnly: boolean
  firstUsd: number
  lastUsd: number
  firstAt: number
  lastAt: number
}

/**
 * Change across the window's bag history. When the lock point didn't reset inside the window, both
 * points carry the price-only move since lock, so the ratio of the two is a price-only change.
 * Otherwise it falls back to the total value change, which includes deposits and withdrawals.
 */
export function bagChangeOf(history: BagPoint[], lockedAt: number): BagChange | null {
  if (history.length < 2) return null
  const first = history[0]
  const last = history[history.length - 1]
  if (!(first.usd > 0) || !(last.usd > 0)) return null
  const base = { firstAt: first.t, firstUsd: first.usd, lastAt: last.t, lastUsd: last.usd }
  if (first.move != null && last.move != null && lockedAt > 0 && lockedAt <= first.t) {
    const pct = ((1 + last.move / 100) / (1 + first.move / 100) - 1) * 100
    if (Number.isFinite(pct)) return { ...base, pct, priceOnly: true }
  }
  const pct = (last.usd / first.usd - 1) * 100
  return Number.isFinite(pct) ? { ...base, pct, priceOnly: false } : null
}

export function buildInsights(
  stats: Stats | null,
  history: BagPoint[],
  lockedAt: number,
  now = Date.now(),
  sinceMs = daysAgo(now, DAYS - 1).getTime(),
): Insights {
  const perDay = new Map((stats?.perDay ?? []).map((d) => [d.day, d]))
  const firstDay = stats?.firstEventAt != null ? startOfDay(stats.firstEventAt) : null
  const days: DayBar[] = []
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = daysAgo(now, i)
    const key = dayKey(d)
    const rec = perDay.get(key)
    days.push({
      beforeStart: firstDay == null || d.getTime() < firstDay,
      closed: rec?.closed ?? 0,
      isToday: i === 0,
      key,
      label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
      openedAnyway: rec?.openedAnyway ?? 0,
      shown: rec?.shown ?? 0,
    })
  }

  const shown = stats?.shown ?? 0
  const openedAll = (stats?.openedAnyway ?? 0) + (stats?.emergency ?? 0)
  const kept = Math.max(0, shown - openedAll - (stats?.failOpens ?? 0))
  const keptPct = shown > 0 ? Math.round((kept / shown) * 100) : null

  // Streak: count back from today while the day had no open-anyway, stopping at the first recorded day.
  let streak: number | null = null
  if (firstDay != null) {
    streak = 0
    for (let i = days.length - 1; i >= 0; i--) {
      const day = days[i]
      if (day.beforeStart || day.openedAnyway > 0) break
      streak++
    }
  }

  return {
    bagChange: bagChangeOf(history, lockedAt),
    days,
    hasEvents: (stats?.firstEventAt ?? null) != null,
    history,
    kept,
    keptPct,
    now,
    sinceMs,
    stats,
    streak,
  }
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

/** The headline line, only from recorded numbers. */
export function insightLine(i: Insights, solOnly: boolean): string {
  const shown = i.stats?.shown ?? 0
  if (shown === 0) return 'No paused opens yet this week.'
  const reach = `You reached for your trading apps ${times(shown)}.`
  if (!i.bagChange) return reach
  const what = solOnly ? 'SOL' : 'Your bag'
  const verb = i.bagChange.priceOnly || solOnly ? 'moved' : 'changed in value by'
  return `${reach} ${what} ${verb} ${signedPct(i.bagChange.pct)} in that time.`
}

function read(sinceMs: number) {
  if (!Hodl) return { history: [] as BagPoint[], lockedAt: 0, stats: null as Stats | null }
  try {
    const stats = parseStats(Hodl.getStats(sinceMs))
    const history = parseBagHistory(Hodl.getBagHistory(sinceMs))
      .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.usd))
      .sort((a, b) => a.t - b.t)
    const lockedAt = Hodl.getState().lockedAt
    return { history, lockedAt, stats }
  } catch {
    return { history: [] as BagPoint[], lockedAt: 0, stats: null as Stats | null }
  }
}

/** Last 7 days of insights, re-read whenever the screen is focused. */
export function useInsights() {
  const compute = useCallback(() => {
    const now = Date.now()
    const since = daysAgo(now, DAYS - 1).getTime()
    const { history, lockedAt, stats } = read(since)
    return buildInsights(stats, history, lockedAt, now, since)
  }, [])
  const [data, setData] = useState<Insights>(compute)
  useFocusEffect(
    useCallback(() => {
      setData(compute())
    }, [compute]),
  )
  // Coming back from a paused app (the card, then Phantom) doesn't change screen focus: refresh on resume too.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setData(compute())
    })
    return () => sub.remove()
  }, [compute])
  return { available: !!Hodl, data, refresh: () => setData(compute()) }
}
