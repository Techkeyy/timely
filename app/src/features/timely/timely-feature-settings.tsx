import Constants from 'expo-constants'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { Hodl } from '../../../modules/hodl-lock'
import { labelFor } from '@/features/timely/config'
import { ruleShortLabel, rulesOf } from '@/features/timely/rules'
import { leftText } from '@/features/timely/strict'
import {
  hasNotificationPermission,
  needsNotificationPermission,
  requestNotificationPermission,
} from '@/features/timely/permissions'
import { Action, NavRow, Notice, Page, Panel, Txt } from '@/features/timely/ui'
import { isWalletCancel, useConnectAndSignIn } from '@/features/timely/use-connect'
import { useTimelyState } from '@/features/timely/use-timely-state'
import { SeekerWalletTag } from '@/features/timely/seeker/seeker-wallet-tag'
import { ShellUiThemeSwitcher } from '@/features/shell/ui/shell-ui-theme-switcher'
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

  return (
    <Page>
      <View>
        <Txt className="pb-1" role="caption">
          Your setup
        </Txt>
        <NavRow
          detail={apps.length ? apps.map(labelFor).join(', ') : 'No apps picked'}
          icon="apps-outline"
          label="Paused apps"
          onPress={() => router.push('/settings/apps')}
        />
        <NavRow
          detail={state ? ruleShortLabel(rulesOf(state)) : undefined}
          icon="pulse-outline"
          label="Rule"
          onPress={() => router.push('/settings/rule')}
        />
        <NavRow
          detail={
            state?.strictActive
              ? `On · ${leftText(state.strictUntil, state.now)} left${state.strictSignature ? ' · signed' : ''}`
              : 'No “Open anyway” until a time you pick'
          }
          icon="lock-closed-outline"
          label="Strict mode"
          onPress={() => router.push('/strict')}
        />
        <NavRow
          detail={state?.a11yEnabled ? 'Accessibility is on' : 'Accessibility is off: no Pause card'}
          icon="shield-checkmark-outline"
          label="Permission"
          onPress={() => router.push('/settings/permission')}
        />
      </View>

      <Panel>
        <Txt role="strong">Wallet</Txt>
        {owner ? (
          <>
            <SeekerWalletTag address={owner} />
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

      {needsNotificationPermission() ? (
        <Panel>
          <Txt role="strong">Notifications</Txt>
          <Txt role="caption">
            Tells you when your apps open because the market moved. Alerts can arrive late while the phone sleeps.
          </Txt>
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
      ) : null}

      <View>
        <NavRow icon="help-circle-outline" label="How Timely works" onPress={() => router.push('/settings/how')} />
        <NavRow icon="eye-outline" label="Show me the card" onPress={() => Hodl?.launchDemo()} />
      </View>

      <View className="gap-2">
        <Txt role="caption">Appearance</Txt>
        <ShellUiThemeSwitcher />
      </View>

      <View className="items-center gap-1">
        <Text className="font-body text-sm text-muted">
          {`${Constants.expoConfig?.name ?? 'Timely'} v${packageJson.version}`}
        </Text>
        <Pressable
          accessibilityLabel="Diagnostics"
          accessibilityRole="button"
          className="min-h-11 justify-center px-4"
          onPress={() => router.push('/settings/diagnostics')}
        >
          <Text className="font-mono text-xs text-muted">Diagnostics</Text>
        </Pressable>
      </View>
    </Page>
  )
}
