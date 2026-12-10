import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { Hodl } from '../../../modules/hodl-lock'
import { HoldingRows, otherLine } from '@/features/timely/bag-view'
import { labelFor } from '@/features/timely/config'
import { ago, clock, signedPct, statusOf, timeOf, usd } from '@/features/timely/format'
import { RuleLines, StrictBanner } from '@/features/timely/rule-view'
import { SeekerWalletTag } from '@/features/timely/seeker/seeker-wallet-tag'
import { turnTimelyOn } from '@/features/timely/timely-feature-turn-on'
import { Action, Chip, CoinGeckoAttribution, Eyebrow, Loading, Notice, Page, Panel, Txt } from '@/features/timely/ui'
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
      <Page>
        <Notice tone="error">
          This build doesn’t include Timely’s lock. Install the Android APK from the project’s release page.
        </Notice>
      </Page>
    )
  }

  const status = statusOf(state)
  const solOnly = bag ? bag.solOnly : state.owner == null
  const stale = state.lastCheckAt > 0 && state.now - state.lastCheckAt > 5 * 60_000

  const hero = (() => {
    switch (status.kind) {
      case 'off':
        return { line: 'Timely is paused. Your apps open normally.', title: 'Off' }
      case 'needs-permission':
        return { line: 'Accessibility is off for Timely, so no Pause card will show.', title: 'Needs one setting' }
      case 'open': {
        const min = Math.max(1, Math.ceil((status.until - state.now) / 60_000))
        const why =
          state.lastUnlockText && state.now - state.lastUnlockAt < 11 * 60_000 ? `${state.lastUnlockText}. ` : ''
        return {
          line: `${why}Your trading apps open freely until ${timeOf(status.until)}.`,
          title: `Open for ${min} min`,
        }
      }
      case 'window':
        return {
          line: `Your daily open window. The Pause card is back at ${clock(status.untilMinute)}.`,
          title: `Open window until ${clock(status.untilMinute)}`,
        }
      case 'locked':
        return {
          line: 'Your apps show the Pause card until your rule comes true.',
          title: 'Locked',
        }
    }
  })()

  return (
    <Page onRefresh={() => void pull()} refreshing={refreshing}>
      {/* Status */}
      <View className="gap-2">
        <Eyebrow>Status</Eyebrow>
        <Txt accessibilityRole="header" role="display">
          {hero.title}
        </Txt>
        <Txt role="muted">{hero.line}</Txt>
        {state.owner ? <SeekerWalletTag address={state.owner} /> : null}
        {status.kind === 'off' ? (
          <View className="pt-2">
            <Action
              busy={busy === 'on'}
              label="Turn on"
              onPress={state.a11yEnabled ? act('on', turnTimelyOn) : () => router.push('/settings/permission')}
            />
          </View>
        ) : null}
        {status.kind === 'needs-permission' ? (
          <View className="pt-2">
            <Action label="Fix it" onPress={() => router.push('/settings/permission')} />
          </View>
        ) : null}
      </View>

      <StrictBanner state={state} />

      {error ? <Notice tone="error">{error}</Notice> : null}

      {/* The bag */}
      <Panel>
        <Eyebrow>{solOnly ? 'SOL price' : 'Your bag'}</Eyebrow>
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
            <Text
              accessibilityLabel={`${solOnly ? 'SOL' : 'Bag'} ${usd(bag.totalUsd)}`}
              className="font-mono-medium text-[44px] leading-[52px] text-foreground"
            >
              {usd(bag.totalUsd)}
            </Text>
            <Txt role="body">
              {state.movePct != null
                ? `${signedPct(state.movePct)} since you locked${state.lockedAt > 0 ? ` at ${timeOf(state.lockedAt)}` : ''}`
                : 'Move since lock: measured from the next check.'}
            </Txt>
            {!solOnly && bag.holdings.length === 0 ? (
              <Txt role="muted">No tokens worth $0.50 or more in this wallet.</Txt>
            ) : null}
            {!solOnly && bag.holdings.length > 0 ? <HoldingRows limit={8} rows={bag.holdings} /> : null}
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
      <View className="gap-3">
        <View className="flex-row items-center justify-between">
          <Txt role="title">Your rule</Txt>
          <EditLink onPress={() => router.push('/settings/rule')} />
        </View>
        <RuleLines solOnly={solOnly} state={state} />
      </View>

      <View className="gap-3">
        <View className="flex-row items-center justify-between">
          <Txt role="title">Paused apps</Txt>
          <EditLink onPress={() => router.push('/settings/apps')} />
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
        <Txt role="caption">Last check {ago(state.now, state.lastCheckAt)}. Pull down to check now.</Txt>
      </View>

      {/* Actions */}
      <View className="gap-3">
        {status.kind !== 'off' ? (
          <>
            <Action
              busy={busy === 'lock'}
              label="Lock again from now"
              onPress={act('lock', () => Hodl?.lockNow())}
              variant="secondary"
            />
            <Txt role="caption">Starts measuring the move from today’s prices.</Txt>
          </>
        ) : null}
        {state.owner ? <Action label="Move to USDC" onPress={() => router.push('/exit')} variant="secondary" /> : null}
        <Action label="Show me the card" onPress={act('demo', () => Hodl?.launchDemo())} variant="secondary" />
        {status.kind !== 'off' && !state.strictActive ? (
          <Action
            busy={busy === 'pause'}
            label="Pause Timely"
            onPress={act('pause', async () => {
              Hodl?.setEnabled(false)
              await Hodl?.stop()
            })}
            variant="quiet"
          />
        ) : null}
      </View>
    </Page>
  )
}

function EditLink({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" className="min-h-12 min-w-12 items-end justify-center" onPress={onPress}>
      <Text className="font-body-semibold text-base text-accent">Change</Text>
    </Pressable>
  )
}
