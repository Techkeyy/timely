import { useCallback, useEffect, useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { DEFAULT_LOCKED_PACKAGES, Hodl, type HodlState } from '../../../modules/hodl-lock'
import { Action, DetailRow, Notice, Txt } from '@/features/ledge/ui'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'

const ago = (now: number, at: number) => (at > 0 ? `${Math.round((now - at) / 1000)} s ago` : 'never')
const clock = (ms: number) => new Date(ms).toLocaleTimeString()

/** Hodl Mode feasibility spike: native status, controls, and the evidence log. */
export function HodlFeatureSpike() {
  const [state, setState] = useState<HodlState | null>(null)
  const [log, setLog] = useState<string[]>([])
  const [installed, setInstalled] = useState<Record<string, boolean>>({})
  const [threshold, setThreshold] = useState('5')
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => {
    if (!Hodl) return
    try {
      const s = Hodl.getState()
      setState(s)
      setLog([...Hodl.getLog()].reverse())
      const next: Record<string, boolean> = {}
      for (const p of new Set([...DEFAULT_LOCKED_PACKAGES, ...s.lockedPackages])) next[p] = Hodl.isPackageInstalled(p)
      setInstalled(next)
    } catch (e) {
      setError(String(e))
    }
  }, [])

  useEffect(() => {
    const first = setTimeout(refresh, 0)
    const id = setInterval(refresh, 5000)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [refresh])

  const run = (fn: () => unknown) => async () => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(String(e))
    }
    refresh()
  }

  if (!Hodl) {
    return (
      <ShellUiPage contentContainerClassName="px-5 pb-12 pt-4">
        <Notice tone="error">The Hodl native module is not in this build.</Notice>
      </ShellUiPage>
    )
  }
  const h = Hodl

  const move = state && state.baselineUsd > 0 ? ((state.lastUsd - state.baselineUsd) / state.baselineUsd) * 100 : null
  const unlocked = state ? state.unlockedUntil > state.now : false

  return (
    <ShellUiPage contentClassName="gap-6" contentContainerClassName="px-5 pb-12 pt-4">
      <Txt accessibilityRole="header" role="title">
        Hodl Mode spike
      </Txt>
      {error ? <Notice tone="error">{error}</Notice> : null}

      {state ? (
        <View>
          <DetailRow label="Accessibility enabled" value={state.isAccessibilityEnabled ? 'yes' : 'no'} />
          <DetailRow label="Watcher running" value={state.watcherRunning ? 'yes' : 'no'} />
          <DetailRow label="Lock" value={state.lockEnabled ? 'on' : 'off'} />
          <DetailRow label="Last check" value={ago(state.now, state.lastCheckAt)} />
          <DetailRow label="SOL last" value={state.lastUsd > 0 ? `$${state.lastUsd.toFixed(4)}` : '—'} />
          <DetailRow label="Baseline" value={state.baselineUsd > 0 ? `$${state.baselineUsd.toFixed(4)}` : '—'} />
          <DetailRow label="Move" value={move != null ? `${move.toFixed(3)}%` : '—'} />
          <DetailRow label="Threshold" value={`${state.thresholdPct}%`} />
          <DetailRow
            label="Unlocked until"
            value={unlocked ? clock(state.unlockedUntil) : state.unlockedUntil > 0 ? 'expired' : 'never'}
          />
          <DetailRow label="Last error" value={state.lastError ?? '—'} />
          <DetailRow label="Last other app seen" value={state.lastSeenPackage ?? '—'} />
        </View>
      ) : null}

      <View className="gap-3">
        <Action
          label="1. Open app info (Allow restricted settings)"
          onPress={run(() => h.openAppInfo())}
          variant="secondary"
        />
        <Action
          label="2. Open accessibility settings"
          onPress={run(() => h.openAccessibilitySettings())}
          variant="secondary"
        />
        <Action label="Start watcher" onPress={run(() => h.start())} />
        <Action label="Stop watcher" onPress={run(() => h.stop())} variant="secondary" />
        <Action label="Check now" onPress={run(() => h.checkNow())} variant="secondary" />
        <Action label="Reset baseline" onPress={run(() => h.resetBaseline())} variant="secondary" />
        <Action
          label={state?.lockEnabled ? 'Lock off' : 'Lock on'}
          onPress={run(() => h.setEnabled(!state?.lockEnabled))}
          variant="secondary"
        />
        <Action label="Demo: open mock Phantom" onPress={run(() => h.launchDemo())} />
      </View>

      <View className="gap-3">
        <Txt role="heading">Threshold (%)</Txt>
        <TextInput
          className="min-h-12 rounded-xl border border-border px-4 font-mono text-base text-foreground"
          keyboardType="decimal-pad"
          onChangeText={setThreshold}
          value={threshold}
        />
        <Action
          label="Set threshold"
          onPress={run(() => {
            const n = Number(threshold)
            if (!Number.isFinite(n) || n < 0) throw new Error('Threshold must be a number ≥ 0')
            h.setThreshold(n)
          })}
          variant="secondary"
        />
        <Action label="Threshold 0% (force unlock)" onPress={run(() => h.setThreshold(0))} variant="secondary" />
        <Action label="Threshold 50%" onPress={run(() => h.setThreshold(50))} variant="secondary" />
      </View>

      <View className="gap-2">
        <Txt role="heading">Locked apps</Txt>
        {(state?.lockedPackages ?? DEFAULT_LOCKED_PACKAGES).map((p) => (
          <Text className="font-mono text-sm text-foreground" key={p}>
            {installed[p] === undefined ? '?' : installed[p] ? 'installed' : 'not installed'} · {p}
          </Text>
        ))}
        <Action
          label="Reset locked list to defaults"
          onPress={run(() => h.setLocked(DEFAULT_LOCKED_PACKAGES))}
          variant="quiet"
        />
        {state?.lastSeenPackage && !state.lockedPackages.includes(state.lastSeenPackage) ? (
          <Action
            label={`Also lock ${state.lastSeenPackage}`}
            onPress={run(() => h.setLocked([...state.lockedPackages, state.lastSeenPackage as string]))}
            variant="quiet"
          />
        ) : null}
      </View>

      <View className="gap-1">
        <Txt role="heading">Event log (latest first)</Txt>
        {log.length === 0 ? <Txt role="muted">No events yet.</Txt> : null}
        {log.map((line, i) => {
          const [ts, event, detail] = line.split('|')
          return (
            <Text className="font-mono text-xs leading-5 text-foreground" key={`${i}-${line}`} selectable>
              {clock(Number(ts))} {event} {detail}
            </Text>
          )
        })}
      </View>
    </ShellUiPage>
  )
}
