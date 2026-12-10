import { useRouter } from 'expo-router'
import { type ReactNode, useMemo, useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { Hodl, type InstalledApp } from '../../../modules/hodl-lock'
import { type AppKind, CANDIDATE_APPS, isDefaultLocked } from '@/features/timely/config'
import { getAppsPicked, setAppsPicked } from '@/features/timely/storage'
import { whenText } from '@/features/timely/strict'
import { Action, Eyebrow, Notice, StepScreen, StepTitle, StrictLockNotice, ToggleRow, Txt } from '@/features/timely/ui'

const KIND_LABEL: Record<AppKind, string> = { chat: 'Chat', dex: 'Trading', exchange: 'Exchange', wallet: 'Wallet' }

function detect(): InstalledApp[] | null {
  if (!Hodl) return null
  try {
    const found = Hodl.getInstalledApps(CANDIDATE_APPS.map((a) => a.pkg))
    // Prefer our short names (the phone's label can be long, e.g. "Phantom - Crypto Wallet").
    return found.map((f) => ({ ...f, label: CANDIDATE_APPS.find((a) => a.pkg === f.pkg)?.label ?? f.label }))
  } catch {
    return null
  }
}

function initialSelection(apps: InstalledApp[] | null, mode: 'onboarding' | 'settings'): string[] {
  if (!Hodl) return []
  if (mode === 'onboarding' && !getAppsPicked()) {
    const defaults = CANDIDATE_APPS.filter(
      (a) => isDefaultLocked(a) && (apps?.find((x) => x.pkg === a.pkg)?.installed ?? false),
    ).map((a) => a.pkg)
    Hodl.setLocked(defaults)
    setAppsPicked(true)
    return defaults
  }
  try {
    return Hodl.getState().lockedPackages
  } catch {
    return []
  }
}

export function TimelyFeatureApps({ mode }: { mode: 'onboarding' | 'settings' }) {
  const router = useRouter()
  const [apps] = useState(detect)
  const [selected, setSelected] = useState<string[]>(() => initialSelection(apps, mode))
  const [showMore, setShowMore] = useState(false)

  const installed = useMemo(() => CANDIDATE_APPS.filter((a) => apps?.find((x) => x.pkg === a.pkg)?.installed), [apps])
  const others = useMemo(() => CANDIDATE_APPS.filter((a) => !installed.includes(a)), [installed])
  const noneInstalled = apps != null && installed.length === 0

  const toggle = (pkg: string, on: boolean) => {
    if (strictState() != null) return
    const next = on ? [...new Set([...selected, pkg])] : selected.filter((p) => p !== pkg)
    setSelected(next)
    Hodl?.setLocked(next)
  }

  const visibleOthers = showMore || noneInstalled || apps == null
  const strict = strictState()
  const locked = strict != null

  return (
    <StepScreen
      footer={
        locked ? (
          <Action label="Done" onPress={() => router.back()} />
        ) : (
          <>
            <Action
              disabled={selected.length === 0}
              label={mode === 'onboarding' ? 'Continue' : 'Done'}
              onPress={() => (mode === 'onboarding' ? router.push('/rule') : router.back())}
            />
            <Txt className="py-1 text-center" role="caption">
              {selected.length === 0
                ? 'Pick at least one app.'
                : `${selected.length} app${selected.length === 1 ? '' : 's'} will show the Pause card.`}
            </Txt>
          </>
        )
      }
      step={mode === 'onboarding' ? 2 : null}
      topInset={mode === 'onboarding'}
    >
      <StepTitle
        body="When you open one of these, Timely shows the Pause card first. Pick the ones you open out of habit."
        title="Which apps should pause?"
      />

      {locked ? (
        <StrictLockNotice>
          Strict mode is on until {whenText(strict.until, strict.now)}. You can change your paused apps after it ends.
        </StrictLockNotice>
      ) : null}
      {!Hodl ? (
        <Notice tone="error">This build doesn’t include Timely’s lock, so these choices can’t be saved.</Notice>
      ) : null}
      {noneInstalled ? (
        <Notice>
          None of the trading apps Timely knows are on this phone yet. Pick from the list below; they pause once
          installed.
        </Notice>
      ) : null}

      {installed.length > 0 ? (
        <AppGroup title="On this phone">
          {installed.map((a, i) => (
            <AppRow first={i === 0} key={a.pkg}>
              <ToggleRow
                disabled={locked}
                hint={KIND_LABEL[a.kind]}
                label={a.label}
                onChange={(on) => toggle(a.pkg, on)}
                value={selected.includes(a.pkg)}
              />
            </AppRow>
          ))}
        </AppGroup>
      ) : null}

      {others.length > 0 && !visibleOthers ? (
        <Pressable
          accessibilityRole="button"
          className="-mt-2 min-h-12 justify-center self-start active:opacity-60"
          onPress={() => setShowMore(true)}
        >
          <Text className="font-body-medium text-[15px] text-foreground underline">
            Show {others.length} more not installed
          </Text>
        </Pressable>
      ) : null}

      {others.length > 0 && visibleOthers ? (
        <AppGroup title={apps == null ? 'Apps' : 'Not installed'}>
          {others.map((a, i) => (
            <AppRow first={i === 0} key={a.pkg}>
              <ToggleRow
                disabled={locked}
                hint={apps == null ? KIND_LABEL[a.kind] : `${KIND_LABEL[a.kind]} · not installed`}
                label={a.label}
                onChange={(on) => toggle(a.pkg, on)}
                value={selected.includes(a.pkg)}
              />
            </AppRow>
          ))}
        </AppGroup>
      ) : null}
    </StepScreen>
  )
}

/** Strict end time (and the native clock) while strict mode runs, else null. */
function strictState(): { until: number; now: number } | null {
  if (!Hodl) return null
  try {
    const s = Hodl.getState()
    return s.strictActive ? { now: s.now, until: s.strictUntil } : null
  } catch {
    return null
  }
}

function AppGroup({ children, title }: { children: ReactNode; title: string }) {
  return (
    <View className="gap-3">
      <Eyebrow>{title}</Eyebrow>
      <View className="rounded-[20px] border border-border bg-surface px-5">{children}</View>
    </View>
  )
}

function AppRow({ children, first }: { children: ReactNode; first: boolean }) {
  return <View className={first ? '' : 'border-t border-border'}>{children}</View>
}
