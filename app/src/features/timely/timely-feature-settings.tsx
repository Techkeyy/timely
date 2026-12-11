import Constants from 'expo-constants'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { Hodl } from '../../../modules/hodl-lock'
import { JUDGE_BUILD, labelFor } from '@/features/timely/config'
import { ruleShortLabel, rulesOf } from '@/features/timely/rules'
import { leftText, whenText } from '@/features/timely/strict'
import {
  hasNotificationPermission,
  needsNotificationPermission,
  requestNotificationPermission,
} from '@/features/timely/permissions'
import { Action, Dot, Eyebrow, NavRow, Notice, Page, Panel, RowGroup, Txt } from '@/features/timely/ui'
import { isWalletCancel, useConnectAndSignIn } from '@/features/timely/use-connect'
import { useTimelyState } from '@/features/timely/use-timely-state'
import { SeekerWalletTag } from '@/features/timely/seeker/seeker-wallet-tag'
import { useTimelyWallet } from '@/features/wallet/data-access/use-timely-wallet'
import { formatError } from '@/features/wallet/util/format-error'
import packageJson from '../../../package.json'

export function TimelyFeatureSettings() {
  const router = useRouter()
  const { refresh, state } = useTimelyState()
  const { account, disconnect } = useTimelyWallet()
  const connectAndSignIn = useConnectAndSignIn()
  const [busy, setBusy] = useState(false)
  const [walletError, setWalletError] = useState<string | null>(null)
  const [notif, setNotif] = useState<boolean | null>(null)

  useFocusEffect(
    useCallback(() => {
      void hasNotificationPermission().then(setNotif)
    }, []),
  )

  const owner = state?.owner ?? null
  const apps = state?.lockedPackages ?? []

  const connect = async () => {
    setWalletError(null)
    setBusy(true)
    try {
      const addr = await connectAndSignIn()
      Hodl?.setOwner(addr)
      await Hodl?.lockNow()
    } catch (e) {
      setWalletError(
        isWalletCancel(e) ? 'The wallet closed before you approved.' : `Couldn't connect: ${formatError(e)}`,
      )
    } finally {
      setBusy(false)
      refresh()
    }
  }

  const disconnectWallet = async () => {
    setWalletError(null)
    setBusy(true)
    try {
      if (account) await disconnect()
    } catch (e) {
      setWalletError(`Couldn't disconnect the wallet app: ${formatError(e)}`)
    } finally {
      // Timely stops watching this wallet either way and switches to SOL only.
      Hodl?.setOwner(null)
      await Hodl?.refreshNow().catch(() => false)
      setBusy(false)
      refresh()
    }
  }

  const strict = state?.strictActive ? state : null
  const strictNote = strict ? `Locked by strict mode until ${whenText(strict.strictUntil, strict.now)}` : null

  return (
    <Page>
      <RowGroup title="Your setup">
        <NavRow
          detail={strictNote ?? (apps.length ? apps.map(labelFor).join(', ') : 'No apps picked')}
          first
          icon="apps-outline"
          label="Paused apps"
          onPress={() => router.push('/settings/apps')}
        />
        <NavRow
          detail={strictNote ?? (state ? ruleShortLabel(rulesOf(state)) : undefined)}
          icon="pulse-outline"
          label="Rule"
          onPress={() => router.push('/settings/rule')}
        />
        <NavRow
          detail={
            strict
              ? `On · ${leftText(strict.strictUntil, strict.now)} left${strict.strictSignature ? ' · signed' : ''}`
              : 'No “Open anyway” until a time you pick'
          }
          icon={strict ? 'lock-closed' : 'lock-closed-outline'}
          label="Strict mode"
          onPress={() => router.push('/strict')}
        />
        <NavRow
          detail={JUDGE_BUILD ? 'Review build: demo card only' : state?.a11yEnabled ? 'Accessibility is on' : 'Accessibility is off: no Pause card'}
          icon="shield-checkmark-outline"
          label="Permission"
          onPress={() => router.push('/settings/permission')}
          trailing={<Dot on={!!state?.a11yEnabled} />}
        />
      </RowGroup>

      <View className="gap-3">
        <View className="px-1">
          <Eyebrow>Wallet</Eyebrow>
        </View>
        <Panel>
          {owner ? (
            <>
              <SeekerWalletTag address={owner} />
              <Txt role="caption">Timely reads this wallet’s holdings and values them with CoinGecko.</Txt>
              <Action
                busy={busy}
                label="Disconnect and watch SOL only"
                onPress={() => void disconnectWallet()}
                variant="secondary"
              />
            </>
          ) : (
            <>
              <Txt role="muted">Not connected. Timely is watching the SOL price.</Txt>
              <Action busy={busy} label="Connect wallet" onPress={() => void connect()} variant="secondary" />
            </>
          )}
          {walletError ? <Notice tone="error">{walletError}</Notice> : null}
        </Panel>
      </View>

      {needsNotificationPermission() ? (
        <View className="gap-3">
          <View className="px-1">
            <Eyebrow>Notifications</Eyebrow>
          </View>
          <Panel>
            <View className="flex-row items-center justify-between gap-3">
              <Txt className="flex-1" role="caption">
                Tells you when your apps open because the market moved. Alerts can arrive late while the phone sleeps.
              </Txt>
              {notif ? <Dot /> : null}
            </View>
            {notif ? (
              <Txt role="body">Allowed.</Txt>
            ) : (
              <Action
                label="Allow notifications"
                onPress={() => void requestNotificationPermission().then(setNotif)}
                variant="secondary"
              />
            )}
          </Panel>
        </View>
      ) : null}

      <RowGroup title="More">
        <NavRow first icon="stats-chart-outline" label="Insights" onPress={() => router.push('/insights')} />
        <NavRow icon="help-circle-outline" label="How Timely works" onPress={() => router.push('/settings/how')} />
        <NavRow icon="eye-outline" label="Show me the card" onPress={() => Hodl?.launchDemo()} />
      </RowGroup>

      <View className="items-center gap-1 pt-2">
        <Text className="font-mono text-xs text-faint">
          {`${Constants.expoConfig?.name ?? 'Timely'} v${Constants.expoConfig?.version ?? packageJson.version} · not financial advice`}
        </Text>
        <Pressable
          accessibilityLabel="Diagnostics"
          accessibilityRole="button"
          className="min-h-12 justify-center px-4 active:opacity-60"
          onPress={() => router.push('/settings/diagnostics')}
        >
          <Text className="font-mono text-xs text-faint underline">Diagnostics</Text>
        </Pressable>
      </View>
    </Page>
  )
}
