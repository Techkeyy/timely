import { useCallback, useEffect, useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { Hodl, type HodlState } from '../../../modules/hodl-lock'
import { CANDIDATE_APPS } from '@/features/timely/config'
import { setAppsPicked, setOnboarded } from '@/features/timely/storage'
import { Action, Notice, Page, Txt } from '@/features/timely/ui'

const ago = (now: number, at: number) => (at > 0 ? `${Math.round((now - at) / 1000)} s ago` : 'never')
const clock = (ms: number) => new Date(ms).toLocaleTimeString()

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-4">
      <Text className="shrink font-body text-[15px] leading-6 text-muted">{label}</Text>
      <Text className="shrink font-mono text-sm leading-6 text-foreground" selectable>
        {value}
      </Text>
    </View>
  )
}

/** Diagnostics (the Hodl Mode spike screen): native status, raw controls and the evidence log. */
export function TimelyFeatureDiagnostics() {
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
      for (const p of new Set([...CANDIDATE_APPS.map((a) => a.pkg), ...s.lockedPackages])) {
        next[p] = Hodl.isPackageInstalled(p)
      }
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
      <Page>
        <Notice tone="error">The Timely native module is not in this build.</Notice>
      </Page>
    )
  }
  const h = Hodl
  const strict = !!state?.strictActive
  const unlocked = state ? state.unlockedUntil > state.now : false

  return (
    <Page>
      <Txt accessibilityRole="header" role="title">
        Diagnostics
      </Txt>
      <Txt role="caption">For testing. Raw values from the native lock.</Txt>
      {error ? <Notice tone="error">{error}</Notice> : null}

      {state ? (
        <View>
          <Row label="Usage access" value={state.usageAccess ? 'yes' : 'no'} />
          <Row label="Display over other apps" value={state.overlay ? 'yes' : 'no'} />
          <Row label="Watcher running" value={state.watcherRunning ? 'yes' : 'no'} />
          <Row label="Lock" value={state.lockEnabled ? 'on' : 'off'} />
          <Row label="Owner" value={state.owner ?? 'none (SOL only)'} />
          <Row label="Last check" value={ago(state.now, state.lastCheckAt)} />
          <Row label="Last value" value={state.lastUsd > 0 ? `$${state.lastUsd.toFixed(4)}` : '—'} />
          <Row label="Snapshot value" value={state.baselineUsd > 0 ? `$${state.baselineUsd.toFixed(4)}` : '—'} />
          <Row label="Locked at" value={state.lockedAt > 0 ? clock(state.lockedAt) : '—'} />
          <Row label="Move" value={state.movePct != null ? `${state.movePct.toFixed(3)}%` : '—'} />
          <Row label="Threshold" value={`${state.thresholdPct}%`} />
          <Row
            label="Window"
            value={
              state.windowEnabled
                ? `${state.windowStartMinute}+${state.windowDurationMinutes} min${state.inWindow ? ' (now)' : ''}`
                : 'off'
            }
          />
          <Row
            label="Unlocked until"
            value={unlocked ? clock(state.unlockedUntil) : state.unlockedUntil > 0 ? 'expired' : 'never'}
          />
          <Row label="Last error" value={state.lastError ?? '—'} />
          <Row label="Last other app seen" value={state.lastSeenPackage ?? '—'} />
        </View>
      ) : null}

      <View className="gap-3">
        <Action
          label="Open app info (Allow restricted settings)"
          onPress={run(() => h.openAppInfo())}
          variant="secondary"
        />
        <Action
          label="Open usage access settings"
          onPress={run(() => h.openUsageAccessSettings())}
          variant="secondary"
        />
        <Action
          label="Open display over other apps"
          onPress={run(() => h.openOverlaySettings())}
          variant="secondary"
        />
        <Action label="Start watcher" onPress={run(() => h.start())} />
        {strict ? null : <Action label="Stop watcher" onPress={run(() => h.stop())} variant="secondary" />}
        <Action label="Check now" onPress={run(() => h.checkNow())} variant="secondary" />
        <Action label="Lock now (new snapshot)" onPress={run(() => h.lockNow())} variant="secondary" />
        {strict ? (
          <Txt role="caption">Strict mode is on: controls that loosen the lock are hidden until it ends.</Txt>
        ) : (
          <Action
            label={state?.lockEnabled ? 'Lock off' : 'Lock on'}
            onPress={run(() => h.setEnabled(!state?.lockEnabled))}
            variant="secondary"
          />
        )}
        <Action label="Demo card" onPress={run(() => h.launchDemo())} />
        <Action
          label="Show onboarding again on next launch"
          onPress={run(() => {
            setOnboarded(false)
            setAppsPicked(false)
          })}
          variant="quiet"
        />
      </View>

      {strict ? null : (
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
      )}

      <View className="gap-2">
        <Txt role="heading">Locked apps</Txt>
        {(state?.lockedPackages ?? []).map((p) => (
          <Text className="font-mono text-sm text-foreground" key={p}>
            {installed[p] === undefined ? '?' : installed[p] ? 'installed' : 'not installed'} · {p}
          </Text>
        ))}
        {!strict && state?.lastSeenPackage && !state.lockedPackages.includes(state.lastSeenPackage) ? (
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
    </Page>
  )
}
