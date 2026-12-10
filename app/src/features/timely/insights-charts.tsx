import { cn } from 'heroui-native/utils'
import { useState } from 'react'
import { type GestureResponderEvent, type LayoutChangeEvent, Pressable, Text, View } from 'react-native'
import Svg, { Circle, Line, Path } from 'react-native-svg'
import { useCSSVariable } from 'uniwind'

import type { BagPoint, StatsReason } from '../../../modules/hodl-lock'
import { usd } from '@/features/timely/format'
import { type DayBar, REASON_LABELS } from '@/features/timely/insights-data'
import { Num, Txt } from '@/features/timely/ui'

/**
 * Small, hand-built charts for Insights (no chart library). Two series colors (kept / opened
 * anyway) validated with the dataviz palette checker against the dark surface; identity is never
 * color alone (legend + the tap detail line + a text summary).
 */

function Swatch({ className }: { className: string }) {
  return <View className={cn('h-2.5 w-2.5 rounded-[3px]', className)} />
}

export function Legend() {
  return (
    <View className="flex-row flex-wrap gap-x-5 gap-y-1">
      <View className="flex-row items-center gap-2">
        <Swatch className="bg-kept" />
        <Txt role="caption">Kept the pause</Txt>
      </View>
      <View className="flex-row items-center gap-2">
        <Swatch className="bg-opened" />
        <Txt role="caption">Opened anyway</Txt>
      </View>
    </View>
  )
}

const BAR_AREA = 112

/** 7 days: one stacked bar per day (opened anyway at the base, kept above), tap a day for numbers. */
export function DayBars({ days }: { days: DayBar[] }) {
  const [picked, setPicked] = useState<string | null>(null)
  const max = Math.max(1, ...days.map((d) => d.shown))
  const sel = days.find((d) => d.key === picked) ?? null

  return (
    <View className="gap-4">
      <Legend />
      <View className="flex-row items-end gap-2" style={{ height: BAR_AREA + 52 }}>
        {days.map((d) => {
          const opened = Math.min(d.openedAnyway, d.shown)
          const kept = Math.max(0, d.shown - opened)
          const keptH = (kept / max) * BAR_AREA
          const openedH = (opened / max) * BAR_AREA
          const on = picked === d.key
          return (
            <Pressable
              accessibilityLabel={`${d.label}${d.isToday ? ', today' : ''}: ${d.beforeStart ? 'no data yet' : `${d.shown} pauses, ${opened} opened anyway`}`}
              accessibilityRole="button"
              className="flex-1 items-center justify-end"
              key={d.key}
              onPress={() => setPicked(on ? null : d.key)}
              style={{ height: BAR_AREA + 52 }}
            >
              <Text className="pb-1.5 font-mono text-[11px] text-faint" style={{ fontVariant: ['tabular-nums'] }}>
                {d.beforeStart ? '' : d.shown > 0 ? d.shown : '0'}
              </Text>
              <View className={cn('w-full max-w-7 items-stretch', on && 'opacity-100', picked && !on && 'opacity-40')}>
                {kept > 0 ? <View className="rounded-t-[4px] bg-kept" style={{ height: Math.max(3, keptH) }} /> : null}
                {kept > 0 && opened > 0 ? <View style={{ height: 2 }} /> : null}
                {opened > 0 ? (
                  <View
                    className={cn('bg-opened', kept === 0 && 'rounded-t-[4px]')}
                    style={{ height: Math.max(3, openedH) }}
                  />
                ) : null}
                {d.shown === 0 ? (
                  <View
                    className={cn('h-[2px] rounded-full', d.beforeStart ? 'bg-surface-tertiary' : 'bg-separator')}
                  />
                ) : null}
              </View>
              <Text
                className={cn('pt-2 font-mono text-[11px] uppercase', d.isToday ? 'text-foreground' : 'text-faint')}
              >
                {d.isToday ? 'Today' : d.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
      <Text accessibilityLiveRegion="polite" className="min-h-5 font-mono text-[13px] leading-5 text-muted">
        {sel
          ? sel.beforeStart
            ? `${sel.isToday ? 'Today' : sel.label}: before Timely started recording.`
            : `${sel.isToday ? 'Today' : sel.label}: ${sel.shown} pause${sel.shown === 1 ? '' : 's'} · ${Math.min(sel.openedAnyway, sel.shown)} opened anyway · ${sel.closed} closed`
          : 'Tap a day for its numbers.'}
      </Text>
    </View>
  )
}

/** Why people opened anyway, as a simple horizontal bar list (sorted by count). */
export function ReasonBars({ reasons }: { reasons: Record<StatsReason, number> }) {
  const rows = REASON_LABELS.map((r) => ({ ...r, n: reasons[r.key] ?? 0 })).sort((a, b) => b.n - a.n)
  const max = Math.max(1, ...rows.map((r) => r.n))
  return (
    <View className="gap-3">
      {rows.map((r) => (
        <View accessibilityLabel={`${r.label}: ${r.n}`} accessible className="gap-1.5" key={r.key}>
          <View className="flex-row items-baseline justify-between">
            <Txt role="body">{r.label}</Txt>
            <Num className="text-[15px] text-muted">{r.n}</Num>
          </View>
          <View className="h-2 overflow-hidden rounded-full bg-surface-tertiary">
            {r.n > 0 ? (
              <View className="h-2 rounded-full bg-opened" style={{ width: `${(r.n / max) * 100}%` }} />
            ) : null}
          </View>
        </View>
      ))}
    </View>
  )
}

const LINE_H = 128
const PAD_Y = 10

const stamp = (t: number) =>
  new Date(t).toLocaleString('en-GB', { hour: '2-digit', hour12: false, minute: '2-digit', weekday: 'short' })

/** Bag value over the window (one point per check, ≤1 per 10 min). Drag across it to read values. */
export function BagLine({ points }: { points: BagPoint[] }) {
  const [width, setWidth] = useState(0)
  const [idx, setIdx] = useState<number | null>(null)
  const [fg, faint, separator, bg] = useCSSVariable([
    '--color-foreground',
    '--color-faint',
    '--color-separator',
    '--color-surface',
  ])

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)
  const t0 = points[0]?.t ?? 0
  const t1 = points[points.length - 1]?.t ?? 1
  const vals = points.map((p) => p.usd)
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const span = hi - lo || Math.max(1, hi * 0.01)
  const x = (t: number) => (t1 === t0 ? width / 2 : ((t - t0) / (t1 - t0)) * width)
  const y = (v: number) => PAD_Y + (1 - (v - lo) / span) * (LINE_H - PAD_Y * 2)

  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.usd).toFixed(1)}`).join(' ')
  const last = points[points.length - 1]
  const cur = idx != null ? points[idx] : null

  const pick = (e: GestureResponderEvent) => {
    if (!width || points.length === 0) return
    const tx = Math.max(0, Math.min(width, e.nativeEvent.locationX))
    const t = t0 + (tx / width) * (t1 - t0)
    let best = 0
    for (let i = 1; i < points.length; i++) if (Math.abs(points[i].t - t) < Math.abs(points[best].t - t)) best = i
    setIdx(best)
  }

  return (
    <View className="gap-2">
      <View className="flex-row items-baseline justify-between">
        <Text className="font-mono text-[13px] text-muted" style={{ fontVariant: ['tabular-nums'] }}>
          {cur ? stamp(cur.t) : `High ${usd(hi)}`}
        </Text>
        <Text className="font-mono-medium text-[13px] text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
          {cur ? usd(cur.usd) : `Low ${usd(lo)}`}
        </Text>
      </View>
      <View
        accessibilityLabel={`Bag value from ${usd(points[0]?.usd)} to ${usd(last?.usd)}, high ${usd(hi)}, low ${usd(lo)}`}
        accessible
        onLayout={onLayout}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={() => setIdx(null)}
        onResponderTerminate={() => setIdx(null)}
        onResponderTerminationRequest={() => false}
        onStartShouldSetResponder={() => true}
        style={{ height: LINE_H }}
      >
        {width > 0 && points.length > 1 ? (
          <Svg height={LINE_H} width={width}>
            <Line
              stroke={String(separator)}
              strokeDasharray="2 4"
              strokeWidth={1}
              x1={0}
              x2={width}
              y1={y(hi)}
              y2={y(hi)}
            />
            <Line
              stroke={String(separator)}
              strokeDasharray="2 4"
              strokeWidth={1}
              x1={0}
              x2={width}
              y1={y(lo)}
              y2={y(lo)}
            />
            <Path d={d} fill="none" stroke={String(fg)} strokeLinejoin="round" strokeWidth={2} />
            {cur ? (
              <>
                <Line stroke={String(faint)} strokeWidth={1} x1={x(cur.t)} x2={x(cur.t)} y1={0} y2={LINE_H} />
                <Circle cx={x(cur.t)} cy={y(cur.usd)} fill={String(fg)} r={5} stroke={String(bg)} strokeWidth={2} />
              </>
            ) : last ? (
              <Circle cx={x(last.t)} cy={y(last.usd)} fill={String(fg)} r={4.5} stroke={String(bg)} strokeWidth={2} />
            ) : null}
          </Svg>
        ) : null}
      </View>
      <View className="flex-row justify-between">
        <Text className="font-mono text-[11px] text-faint">{points[0] ? stamp(points[0].t) : ''}</Text>
        <Text className="font-mono text-[11px] text-faint">{last ? stamp(last.t) : ''}</Text>
      </View>
    </View>
  )
}

/** A tiny 7-bar sparkline for the Home "This week" card (pauses per day, no labels). */
export function MiniWeek({ days }: { days: DayBar[] }) {
  const max = Math.max(1, ...days.map((d) => d.shown))
  return (
    <View
      accessibilityElementsHidden
      className="h-10 flex-row items-end gap-1.5"
      importantForAccessibility="no-hide-descendants"
    >
      {days.map((d) => {
        const opened = Math.min(d.openedAnyway, d.shown)
        const kept = d.shown - opened
        return (
          <View className="w-2.5 justify-end" key={d.key} style={{ height: 40 }}>
            {kept > 0 ? (
              <View className="rounded-t-[2px] bg-kept" style={{ height: Math.max(2, (kept / max) * 40) }} />
            ) : null}
            {opened > 0 ? (
              <View
                className={cn('bg-opened', kept === 0 && 'rounded-t-[2px]')}
                style={{ height: Math.max(2, (opened / max) * 40), marginTop: kept > 0 ? 1 : 0 }}
              />
            ) : null}
            {d.shown === 0 ? <View className="h-[2px] rounded-full bg-separator" /> : null}
          </View>
        )
      })}
    </View>
  )
}
