import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { type ReactNode, useEffect, useState } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import { Hodl, type HodlState } from '../../../modules/hodl-lock'
import { HoldingRows, otherLine } from '@/features/timely/bag-view'
import { labelFor } from '@/features/timely/config'
import { ago, clock, signedPct, statusOf, timeOf, usd } from '@/features/timely/format'
import { MiniWeek } from '@/features/timely/insights-charts'
import { useInsights } from '@/features/timely/insights-data'
import { RuleLines } from '@/features/timely/rule-view'
import { SeekerWalletTag } from '@/features/timely/seeker/seeker-wallet-tag'
import { leftText, whenText } from '@/features/timely/strict'
import { turnTimelyOn } from '@/features/timely/timely-feature-turn-on'
import {
  Action,
  CardHeader,
  Chip,
  CoinGeckoAttribution,
  Dot,
  Eyebrow,
  Loading,
  NavRow,
  Notice,
  Num,
  Page,
  Panel,
  RowGroup,
  Txt,
} from '@/features/timely/ui'
import { useTimelyState } from '@/features/timely/use-timely-state'

export function TimelyFeatureHome() {
  const router = useRouter()
  const { bag, refresh, state } = useTimelyState()
  const [refreshing, setRefreshing] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const pull = async () => {
    if (!Hodl) return
    setRefreshing(true)
    setError(null)
    try {
      await Hodl.refreshNow()
    } catch (e) {
      setError(String(e))
    } finally {
      setRefreshing(false)
      refresh()
    }
  }

  // First visit or a long-sleeping phone: fetch a fresh bag right away.
  const needsFirstCheck = !!state && (state.lastCheckAt === 0 || state.now - state.lastCheckAt > 5 * 60_000)
  useEffect(() => {
    if (!needsFirstCheck) return
    const t = setTimeout(() => void pull(), 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsFirstCheck])

  // The watcher shows the Pause card, so bring it back if Android stopped it.
  const watcherDown = !!state && state.lockEnabled && !state.watcherRunning
  useEffect(() => {
    if (watcherDown) void Hodl?.start().catch((e: unknown) => setError(`Timely couldn't start watching: ${String(e)}`))
  }, [watcherDown])

  const act = (key: string, fn: () => Promise<unknown> | unknown) => async () => {
    setBusy(key)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(null)
      refresh()
    }
  }

  if (!Hodl || !state) {
    return (
      <Page topInset>
        <TopBar />
        <Notice tone="error">
          This build doesn’t include Timely’s lock. Install the Android APK from the project’s release page.
        </Notice>
      </Page>
    )
  }

  const status = statusOf(state)
  const solOnly = bag ? bag.solOnly : state.owner == null
  const stale = state.lastCheckAt > 0 && state.now - state.lastCheckAt > 5 * 60_000
  const strict = state.strictActive

  return (
    <Page onRefresh={() => void pull()} refreshing={refreshing} topInset>
      <TopBar />

      <Hero
        action={
          status.kind === 'off' ? (
            <Action
              busy={busy === 'on'}
              label="Turn on"
              onPress={state.canPause ? act('on', turnTimelyOn) : () => router.push('/settings/permission')}
            />
          ) : status.kind === 'needs-permission' ? (
            <Action label="Turn on the Pause card" onPress={() => router.push('/settings/permission')} />
          ) : null
        }
        state={state}
      />

      {error ? <Notice tone="error">{error}</Notice> : null}

      {/* The bag */}
      <Panel>
        <CardHeader eyebrow={solOnly ? 'SOL price' : 'Your bag'} />
        {!bag ? (
          state.lastError && !refreshing ? (
            <Notice action={{ label: 'Try again', onPress: () => void pull() }} tone="error">
              Timely couldn’t check prices just now. Check your connection and try again.
            </Notice>
          ) : (
            <Loading label="Checking your bag…" />
          )
        ) : (
          <>
            <View className="gap-1">
              <Text
                accessibilityLabel={`${solOnly ? 'SOL' : 'Bag'} ${usd(bag.totalUsd)}`}
                className="font-mono-medium text-[40px] leading-[48px] text-foreground"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {usd(bag.totalUsd)}
              </Text>
              {state.movePct != null ? (
                <Text className="font-body text-[15px] leading-[22px] text-muted">
                  <Text className="font-mono-medium text-foreground">{signedPct(state.movePct)}</Text> since you locked
                  {state.lockedAt > 0 ? ` at ${timeOf(state.lockedAt)}` : ''}
                </Text>
              ) : (
                <Txt role="caption">The move since lock is measured from the next check.</Txt>
              )}
            </View>
            {!solOnly && bag.holdings.length === 0 ? (
              <Txt role="muted">No tokens worth $0.50 or more in this wallet.</Txt>
            ) : null}
            {!solOnly && bag.holdings.length > 0 ? <HoldingRows limit={4} rows={bag.holdings} /> : null}
            {otherLine(bag.other) ? <Txt role="caption">{otherLine(bag.other)}</Txt> : null}
            {stale && state.lastError ? (
              <Notice action={{ label: 'Try again', onPress: () => void pull() }} tone="error">
                The last check failed, so these numbers are from {ago(state.now, state.lastCheckAt)}.
              </Notice>
            ) : null}
            <CoinGeckoAttribution asOf={bag.asOf || state.lastCheckAt} />
          </>
        )}
      </Panel>

      {/* Rule and apps */}
      <Panel>
        <CardHeader
          action={strict ? undefined : { label: 'Change', onPress: () => router.push('/settings/rule') }}
          eyebrow="Your rule"
        />
        <RuleLines solOnly={solOnly} state={state} />
        <View className="gap-2 border-t border-border pt-4">
          <View className="flex-row items-center justify-between">
            <Txt role="caption">Paused apps</Txt>
            {strict ? null : (
              <Pressable
                accessibilityLabel="Change paused apps"
                accessibilityRole="button"
                className="-my-3 min-h-12 justify-center active:opacity-60"
                onPress={() => router.push('/settings/apps')}
              >
                <Text className="font-body-medium text-[15px] text-foreground underline">Edit</Text>
              </Pressable>
            )}
          </View>
          {state.lockedPackages.length === 0 ? (
            <Txt role="muted">No apps picked yet.</Txt>
          ) : (
            <View className="flex-row flex-wrap gap-2">
              {state.lockedPackages.map((p) => (
                <Chip key={p} label={labelFor(p)} />
              ))}
            </View>
          )}
        </View>
        {strict ? (
          <Txt role="caption">
            Strict mode is on until {whenText(state.strictUntil, state.now)}. You can change your rule and apps after it
            ends.
          </Txt>
        ) : null}
      </Panel>

      <ThisWeekCard onPress={() => router.push('/insights')} />

      {/* Actions */}
      <RowGroup>
        <NavRow
          detail={
            strict
              ? `${leftText(state.strictUntil, state.now)} left${state.strictSignature ? ' · you signed it' : ''}`
              : 'Sign a pledge: no “Open anyway” until a time you pick'
          }
          first
          icon={strict ? 'lock-closed' : 'lock-closed-outline'}
          label={strict ? 'Strict mode is on' : 'Strict mode'}
          onPress={() => router.push('/strict')}
        />
        {state.owner ? (
          <NavRow
            detail="Swap coins you pick into USDC. You sign in your wallet."
            icon="swap-horizontal-outline"
            label="Move to USDC"
            onPress={() => router.push('/exit')}
          />
        ) : null}
        <NavRow
          detail="See exactly what a paused app shows"
          icon="eye-outline"
          label="Show me the card"
          onPress={act('demo', () => Hodl?.launchDemo())}
        />
        {status.kind !== 'off' ? (
          <NavRow
            detail="Start measuring the move from today’s prices"
            icon="refresh-outline"
            label={busy === 'lock' ? 'Locking…' : 'Lock again from now'}
            onPress={act('lock', () => Hodl?.lockNow())}
          />
        ) : null}
      </RowGroup>

      {status.kind !== 'off' && !strict ? (
        <Action
          busy={busy === 'pause'}
          label="Turn Timely off"
          onPress={() =>
            Alert.alert('Turn Timely off?', 'Your trading apps will open with no Pause card until you turn Timely on again.', [
              { style: 'cancel', text: 'Keep it on' },
              {
                onPress: () =>
                  void act('pause', async () => {
                    Hodl?.setEnabled(false)
                    await Hodl?.stop()
                  })(),
                text: 'Turn off',
              },
            ])
          }
          variant="quiet"
        />
      ) : null}

      <Text className="text-center font-mono text-xs text-faint">
        Last check {ago(state.now, state.lastCheckAt)} · pull down to check now
      </Text>
    </Page>
  )
}

function TopBar() {
  const router = useRouter()
  const [fg] = useCSSVariable(['--color-foreground'])
  return (
    <View className="-mx-2 min-h-14 flex-row items-center justify-between">
      <View accessibilityRole="header" className="flex-row items-baseline px-2">
        <Text className="font-display-regular text-[24px] text-foreground">Timely</Text>
        <Text className="font-display-regular text-[24px] text-accent">.</Text>
      </View>
      <Pressable
        accessibilityLabel="Settings"
        accessibilityRole="button"
        className="h-12 w-12 items-center justify-center rounded-full active:bg-surface-secondary"
        onPress={() => router.push('/settings')}
      >
        <Ionicons color={String(fg)} name="settings-outline" size={22} />
      </Pressable>
    </View>
  )
}

/** The status hero: one serif word, one plain line, the time that matters. */
function Hero({ action, state }: { action: ReactNode; state: HodlState }) {
  const status = statusOf(state)
  const now = state.now
  const strict = state.strictActive

  let eyebrow = ''
  let word = ''
  let line = ''
  let on = false
  switch (status.kind) {
    case 'off':
      eyebrow = 'Not watching'
      word = 'Off.'
      line = 'Timely is off, so your trading apps open with no Pause card. Turn it on to lock them again.'
      break
    case 'needs-permission':
      eyebrow = 'One step left'
      word = 'Almost.'
      line = `${state.usageAccess ? 'Display over other apps' : 'Usage access'} is off for Timely, so the Pause card can’t show yet.`
      break
    case 'open': {
      const min = Math.max(1, Math.ceil((status.until - now) / 60_000))
      const why = state.lastUnlockText && now - state.lastUnlockAt < 11 * 60_000 ? `${state.lastUnlockText}. ` : ''
      eyebrow = `Open for ${min} min`
      word = 'Open.'
      line = `${why}Your trading apps open freely until ${timeOf(status.until)}.`
      break
    }
    case 'window':
      eyebrow = `Open window until ${clock(status.untilMinute)}`
      word = 'Open.'
      line = `Your daily open window. The Pause card is back at ${clock(status.untilMinute)}.`
      break
    case 'locked':
      on = true
      if (strict) {
        eyebrow = `Strict until ${whenText(state.strictUntil, now)}`
        word = 'Strict.'
        line = `No “Open anyway” for ${leftText(state.strictUntil, now)}. Your rule can still open your apps, and emergency open waits 3 minutes.`
      } else {
        eyebrow = state.lockedAt > 0 ? `Locked since ${timeOf(state.lockedAt)}` : 'Locked'
        word = 'Locked.'
        line = 'Your paused apps show the Pause card first. They open by themselves when your rule comes true.'
      }
      break
  }

  return (
    <View className="gap-3 pb-1 pt-4">
      <View className="flex-row items-center gap-2">
        <Dot on={on} />
        <Eyebrow tone={on ? 'accent' : 'muted'}>{eyebrow}</Eyebrow>
      </View>
      <Txt accessibilityRole="header" role="hero">
        {word}
      </Txt>
      <Txt className="text-[17px] leading-[26px]" role="muted">
        {line}
      </Txt>
      {strict && status.kind === 'locked' ? (
        <Text className="font-mono text-[13px] text-muted">
          {state.strictSignature ? 'Pledge signed with your wallet' : 'Pledge not signed'}
        </Text>
      ) : null}
      {state.owner ? <SeekerWalletTag address={state.owner} /> : null}
      {action ? <View className="pt-2">{action}</View> : null}
    </View>
  )
}

/** Compact "This week" summary; taps through to Insights. Real recorded numbers only. */
function ThisWeekCard({ onPress }: { onPress: () => void }) {
  const { data } = useInsights()
  const [faint] = useCSSVariable(['--color-faint'])
  const s = data.stats
  return (
    <Pressable
      accessibilityHint="Opens Insights"
      accessibilityRole="button"
      className="gap-4 rounded-[20px] border border-border bg-surface p-5 active:scale-[0.99] active:bg-surface-secondary"
      onPress={onPress}
    >
      <View className="flex-row items-center justify-between">
        <Eyebrow>This week</Eyebrow>
        <View className="flex-row items-center gap-1">
          <Text className="font-body-medium text-[15px] text-foreground">Insights</Text>
          <Ionicons color={String(faint)} name="chevron-forward" size={16} />
        </View>
      </View>
      {!data.hasEvents || !s ? (
        <View className="gap-1">
          <Txt role="title">Your first week starts now.</Txt>
          <Txt role="caption">Each time the Pause card comes up, Timely counts it here.</Txt>
        </View>
      ) : (
        <View className="flex-row items-end gap-4">
          <View className="flex-1 flex-row flex-wrap gap-x-6 gap-y-3">
            <MiniStat label="pauses" value={String(s.shown)} />
            <MiniStat label="kept" value={data.keptPct != null ? `${data.keptPct}%` : '—'} />
            <MiniStat label="opened anyway" value={String(s.openedAnyway)} />
          </View>
          <MiniWeek days={data.days} />
        </View>
      )}
    </Pressable>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Num className="text-[24px] leading-[30px]">{value}</Num>
      <Txt role="caption">{label}</Txt>
    </View>
  )
}
