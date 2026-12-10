import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { type ReactNode, useCallback, useRef, useState } from 'react'
import { AppState, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import { Hodl } from '../../../modules/hodl-lock'
import {
  hasNotificationPermission,
  needsNotificationPermission,
  needsRestrictedSettingsStep,
  requestNotificationPermission,
} from '@/features/timely/permissions'
import { setOnboarded } from '@/features/timely/storage'
import { Action, Notice, Panel, StepScreen, Txt } from '@/features/timely/ui'

const readA11y = () => {
  try {
    return Hodl?.isAccessibilityEnabled() ?? false
  } catch {
    return false
  }
}

/** Switch the lock on: enabled flag, watcher, and a fresh snapshot ("locked from now"). */
export async function turnTimelyOn() {
  if (!Hodl) return
  Hodl.setEnabled(true)
  await Hodl.start()
  await Hodl.lockNow()
}

export function TimelyFeatureTurnOn({ mode }: { mode: 'onboarding' | 'settings' }) {
  const router = useRouter()
  const [a11y, setA11y] = useState(readA11y)
  const [notif, setNotif] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [demoError, setDemoError] = useState<string | null>(null)
  const startedRef = useRef(false)

  const poll = useCallback(() => {
    const on = readA11y()
    setA11y(on)
    void hasNotificationPermission().then(setNotif)
    if (on && !startedRef.current && Hodl) {
      startedRef.current = true
      let state = null
      try {
        state = Hodl.getState()
      } catch {
        // fall through to a full turn-on
      }
      // Already on (e.g. visiting from Settings): keep the current lock, just make sure the watcher runs.
      const run = state?.lockEnabled
        ? state.watcherRunning
          ? Promise.resolve()
          : Hodl.start().then(() => undefined)
        : turnTimelyOn()
      run.catch((e: unknown) => {
        startedRef.current = false
        setError(`Timely couldn't start watching: ${String(e)}`)
      })
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      poll()
      const id = setInterval(poll, 1500)
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') poll()
      })
      return () => {
        clearInterval(id)
        sub.remove()
      }
    }, [poll]),
  )

  const open = (fn: () => void) => () => {
    setError(null)
    try {
      fn()
    } catch {
      setError("That settings page couldn't open. Open Settings yourself and search for Accessibility.")
    }
  }

  const finish = () => {
    if (mode === 'settings') {
      router.back()
      return
    }
    setOnboarded(true)
    // Clear the onboarding steps so Back on Home leaves the app instead of returning to step 4.
    if (router.canDismiss()) router.dismissAll()
    router.replace('/home')
  }

  const demo = () => {
    setDemoError(null)
    try {
      Hodl?.launchDemo()
    } catch {
      setDemoError("The demo card couldn't open. Try again.")
    }
  }

  const restricted = needsRestrictedSettingsStep()

  return (
    <StepScreen
      footer={
        a11y ? (
          <Action label={mode === 'onboarding' ? 'Finish' : 'Done'} onPress={finish} />
        ) : (
          <>
            <Action label="Try the demo card" onPress={demo} variant="secondary" />
            <Action label={mode === 'onboarding' ? 'Skip for now' : 'Back'} onPress={finish} variant="quiet" />
          </>
        )
      }
      step={mode === 'onboarding' ? 4 : null}
      topInset={mode === 'onboarding'}
    >
      <View className="gap-3">
        <Txt accessibilityRole="header" role="display">
          Turn on the Pause card
        </Txt>
        <Txt role="muted">
          Android asks you to switch Timely on under Accessibility so it can see which app is opening. Timely sees only
          the app’s name. It does not read your screen, keystrokes or messages.
        </Txt>
      </View>

      {!Hodl ? (
        <Notice tone="error">This build doesn’t include Timely’s lock. Install the Android APK to turn it on.</Notice>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {demoError ? <Notice tone="error">{demoError}</Notice> : null}

      {a11y ? (
        <DonePanel />
      ) : (
        <View className="gap-4">
          {restricted ? (
            <GuideStep
              action={<Action label="Open App info" onPress={open(() => Hodl?.openAppInfo())} variant="secondary" />}
              n={1}
              text="Tap ⋮ in the top corner, then Allow restricted settings. If you don't see it yet, do step 2 once (Android will say the setting is restricted), then come back."
              title="App info → ⋮ → Allow restricted settings"
            />
          ) : null}
          <GuideStep
            action={
              <Action
                label="Open Accessibility"
                onPress={open(() => Hodl?.openAccessibilitySettings())}
                variant={restricted ? 'secondary' : 'primary'}
              />
            }
            n={restricted ? 2 : 1}
            text="Find Timely under Installed apps (on some phones: Downloaded apps), open it and switch it on."
            title="Accessibility → Installed apps → Timely → On"
          />
          <Txt className="text-center" role="caption">
            This screen turns green by itself once Timely is on.
          </Txt>
        </View>
      )}

      {needsNotificationPermission() ? (
        <Panel>
          <Txt role="strong">Notifications</Txt>
          <Txt role="caption">So Timely can tell you when your apps open because the market moved.</Txt>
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
    </StepScreen>
  )
}

function GuideStep({ action, n, text, title }: { action: ReactNode; n: number; text: string; title: string }) {
  return (
    <Panel>
      <View className="flex-row items-start gap-3">
        <View className="h-8 w-8 items-center justify-center rounded-full border border-accent">
          <Text className="font-mono-medium text-sm text-accent">{n}</Text>
        </View>
        <View className="flex-1 gap-1">
          <Txt role="strong">{title}</Txt>
          <Txt role="caption">{text}</Txt>
        </View>
      </View>
      {action}
    </Panel>
  )
}

function DonePanel() {
  const [accent] = useCSSVariable(['--color-accent'])
  return (
    <View accessibilityLiveRegion="polite" className="gap-2 rounded-2xl border-2 border-accent bg-surface p-5">
      <View className="flex-row items-center gap-3">
        <Ionicons color={String(accent)} name="checkmark-circle" size={28} />
        <Txt role="title">Timely is on.</Txt>
      </View>
      <Txt role="muted">Your bag is locked from now. Open one of your apps to see the Pause card, or tap Finish.</Txt>
    </View>
  )
}
