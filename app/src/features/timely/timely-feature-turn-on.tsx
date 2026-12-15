import Ionicons from '@expo/vector-icons/Ionicons'
import { cn } from 'heroui-native/utils'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { AppState, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import { Hodl } from '../../../modules/hodl-lock'
import {
  hasNotificationPermission,
  mayNeedRestrictedSettings,
  needsNotificationPermission,
  requestNotificationPermission,
} from '@/features/timely/permissions'
import { setOnboarded } from '@/features/timely/storage'
import { Action, Dot, Notice, Panel, Spinner, StepScreen, StepTitle, Txt } from '@/features/timely/ui'

/** The two Android switches the Pause card needs: see which app opens, and show the card over it. */
const readAccess = () => {
  try {
    return { overlay: Hodl?.hasOverlay() ?? false, usage: Hodl?.hasUsageAccess() ?? false }
  } catch {
    return { overlay: false, usage: false }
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
  const [access, setAccess] = useState(readAccess)
  const ready = access.usage && access.overlay
  const [notif, setNotif] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [demoError, setDemoError] = useState<string | null>(null)
  const startedRef = useRef(false)

  const poll = useCallback(() => {
    const next = readAccess()
    const on = next.usage && next.overlay
    setAccess((prev) => (prev.usage === next.usage && prev.overlay === next.overlay ? prev : next))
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
      setError("That settings page couldn't open. Open Settings yourself and search for Usage access, then Display over other apps.")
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

  const nextSwitch = open(() => (access.usage ? Hodl?.openOverlaySettings() : Hodl?.openUsageAccessSettings()))

  return (
    <StepScreen
      footer={
        ready ? (
          <Action label={mode === 'onboarding' ? 'Finish' : 'Done'} onPress={finish} />
        ) : (
          <>
            <Action
              disabled={!Hodl}
              label={access.usage ? 'Open Display over other apps' : 'Open Usage access'}
              onPress={nextSwitch}
            />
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
        body="Two Android switches: one lets Timely see which app is opening, the other lets it show the card on top. Timely sees only the app’s name, never your screen, keystrokes or messages."
        title="Turn on the Pause card"
      />

      {!Hodl ? (
        <Notice tone="error">This build doesn’t include Timely’s lock. Install the Android APK to turn it on.</Notice>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {demoError ? <Notice tone="error">{demoError}</Notice> : null}

      {ready ? (
        <DonePanel />
      ) : (
        <View className="gap-3">
          <View className="overflow-hidden rounded-[20px] border border-border bg-surface">
            <GuideStep
              done={access.usage}
              first
              n={1}
              text="So Timely can notice when you open an app you paused. It sees the app’s name, never what’s on the screen. Find Timely in the list, open it and switch it on, then come back here."
              title="Usage access"
            />
            <GuideStep
              done={access.overlay}
              n={2}
              text="So the Pause card can appear on top of that app. Android needs your OK for this, and Timely uses it for nothing else. Find Timely in the list, open it and switch it on."
              title="Display over other apps"
            />
            {mayNeedRestrictedSettings() ? (
              <View className="gap-3 border-t border-border p-5">
                <Txt role="caption">
                  Is a switch greyed out, or does Android say “Restricted setting”? Open App info, tap ⋮ in the top corner,
                  then Allow restricted settings, and try the switch again.
                </Txt>
                <Action label="Open App info" onPress={open(() => Hodl?.openAppInfo())} variant="secondary" />
              </View>
            ) : null}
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
  done,
  first = false,
  n,
  text,
  title,
}: {
  done: boolean
  first?: boolean
  n: number
  text: string
  title: string
}) {
  const [accent] = useCSSVariable(['--color-accent'])
  return (
    <View
      accessibilityLabel={`Step ${n}: ${title}. ${done ? 'On' : text}`}
      accessible
      className={cn('flex-row items-start gap-4 p-5', !first && 'border-t border-border')}
    >
      <View className="h-8 w-8 items-center justify-center rounded-full bg-surface-tertiary">
        {done ? (
          <Ionicons color={String(accent)} name="checkmark" size={18} />
        ) : (
          <Text className="font-mono-medium text-sm text-foreground">{n}</Text>
        )}
      </View>
      <View className="flex-1 gap-1">
        <Txt role="heading">{title}</Txt>
        <Txt role="caption">{done ? 'On.' : text}</Txt>
      </View>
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
