import Ionicons from '@expo/vector-icons/Ionicons'
import { cn } from 'heroui-native/utils'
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
import { JUDGE_BUILD } from '@/features/timely/config'
import { setOnboarded } from '@/features/timely/storage'
import { Action, Dot, Notice, Panel, Spinner, StepScreen, StepTitle, Txt } from '@/features/timely/ui'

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

  if (JUDGE_BUILD) {
    const finishJudge = () => {
      void turnTimelyOn().catch((e: unknown) => setError(`Timely couldn't start watching: ${String(e)}`))
      finish()
    }
    return (
      <StepScreen
        footer={
          <>
            <Action label="Show me the card" onPress={demo} />
            <Action label={mode === 'onboarding' ? 'Finish' : 'Done'} onPress={finishJudge} variant="quiet" />
          </>
        }
        step={mode === 'onboarding' ? 4 : null}
        topInset={mode === 'onboarding'}
      >
        <StepTitle
          body="This is the review build. It leaves out Android's Accessibility Service so it installs straight from a browser, which means it can't pause real apps. Show me the card opens the same Pause card the full app shows over Phantom. Your rule, notifications and Move to USDC work as normal."
          title="See the Pause card"
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {demoError ? <Notice tone="error">{demoError}</Notice> : null}
        {needsNotificationPermission() ? (
          <Panel>
            <Txt role="heading">Notifications</Txt>
            <Txt role="caption">So Timely can tell you when your rule comes true.</Txt>
            {notif ? null : (
              <Action label="Allow notifications" onPress={() => void requestNotificationPermission().then(setNotif)} variant="secondary" />
            )}
          </Panel>
        ) : null}
      </StepScreen>
    )
  }
  const openA11y = open(() => Hodl?.openAccessibilitySettings())

  return (
    <StepScreen
      footer={
        a11y ? (
          <Action label={mode === 'onboarding' ? 'Finish' : 'Done'} onPress={finish} />
        ) : (
          <>
            <Action disabled={!Hodl} label="Open Accessibility settings" onPress={openA11y} />
            <View className="flex-row">
              <View className="flex-1">
                <Action label="Try the demo card" onPress={demo} variant="quiet" />
              </View>
              <View className="flex-1">
                <Action label={mode === 'onboarding' ? 'Skip for now' : 'Back'} onPress={finish} variant="quiet" />
              </View>
            </View>
          </>
        )
      }
      step={mode === 'onboarding' ? 4 : null}
      topInset={mode === 'onboarding'}
    >
      <StepTitle
        body="Android asks you to switch Timely on under Accessibility so it can see which app is opening. Timely sees only the app’s name. It doesn’t read your screen, keystrokes or messages."
        title="Turn on the Pause card"
      />

      {!Hodl ? (
        <Notice tone="error">This build doesn’t include Timely’s lock. Install the Android APK to turn it on.</Notice>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {demoError ? <Notice tone="error">{demoError}</Notice> : null}

      {a11y ? (
        <DonePanel />
      ) : (
        <View className="gap-3">
          <View className="overflow-hidden rounded-[20px] border border-border bg-surface">
            {restricted ? (
              <GuideStep
                action={<Action label="Open App info" onPress={open(() => Hodl?.openAppInfo())} variant="secondary" />}
                n={1}
                text="Tap ⋮ in the top corner, then Allow restricted settings. Don’t see it? Do step 2 once (Android says it’s restricted), then come back."
                title="Allow restricted settings"
              />
            ) : null}
            <GuideStep
              first={!restricted}
              n={restricted ? 2 : 1}
              text="Find Timely under Installed apps (on some phones: Downloaded apps), open it and switch it on."
              title="Switch Timely on in Accessibility"
            />
          </View>
          <View className="flex-row items-center justify-center gap-2 pt-1">
            <Spinner />
            <Txt role="caption">This screen updates by itself once Timely is on.</Txt>
          </View>
        </View>
      )}

      {needsNotificationPermission() ? (
        <Panel>
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1 gap-0.5">
              <Txt role="heading">Notifications</Txt>
              <Txt role="caption">So Timely can tell you when your apps open because the market moved.</Txt>
            </View>
            {notif ? (
              <View className="flex-row items-center gap-2">
                <Dot />
                <Text className="font-mono text-xs uppercase tracking-[1.5px] text-accent">Allowed</Text>
              </View>
            ) : null}
          </View>
          {notif ? null : (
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

function GuideStep({
  action,
  first = !!action,
  n,
  text,
  title,
}: {
  action?: ReactNode
  first?: boolean
  n: number
  text: string
  title: string
}) {
  return (
    <View className={cn('gap-4 p-5', !first && 'border-t border-border')}>
      <View className="flex-row items-start gap-4">
        <View className="h-8 w-8 items-center justify-center rounded-full bg-surface-tertiary">
          <Text className="font-mono-medium text-sm text-foreground">{n}</Text>
        </View>
        <View className="flex-1 gap-1">
          <Txt role="heading">{title}</Txt>
          <Txt role="caption">{text}</Txt>
        </View>
      </View>
      {action}
    </View>
  )
}

function DonePanel() {
  const [accent] = useCSSVariable(['--color-accent'])
  return (
    <View
      accessibilityLiveRegion="polite"
      className="gap-2 rounded-[20px] border border-accent-line bg-accent-soft p-5"
    >
      <View className="flex-row items-center gap-3">
        <Ionicons color={String(accent)} name="checkmark-circle" size={26} />
        <Txt role="title">Timely is on.</Txt>
      </View>
      <Txt role="muted">
        Your bag is locked from now. Open one of your paused apps to see the Pause card, or tap Finish.
      </Txt>
    </View>
  )
}
