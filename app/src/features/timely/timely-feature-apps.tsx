import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { Hodl, type InstalledApp } from '../../../modules/hodl-lock'
import { type AppKind, CANDIDATE_APPS, isDefaultLocked } from '@/features/timely/config'
import { getAppsPicked, setAppsPicked } from '@/features/timely/storage'
import { Action, Notice, StepScreen, ToggleRow, Txt } from '@/features/timely/ui'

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
    const next = on ? [...new Set([...selected, pkg])] : selected.filter((p) => p !== pkg)
    setSelected(next)
    Hodl?.setLocked(next)
  }

  const visibleOthers = showMore || noneInstalled || apps == null

  return (
    <StepScreen
      footer={
        <>
          <Action
            disabled={selected.length === 0}
            label={mode === 'onboarding' ? 'Continue' : 'Done'}
            onPress={() => (mode === 'onboarding' ? router.push('/rule') : router.back())}
          />
          {selected.length === 0 ? (
            <Txt className="text-center" role="caption">
              Pick at least one app.
            </Txt>
          ) : (
            <Txt className="text-center" role="caption">
              {selected.length} app{selected.length === 1 ? '' : 's'} will show the Pause card.
            </Txt>
          )}
        </>
      }
      step={mode === 'onboarding' ? 2 : null}
      topInset={mode === 'onboarding'}
    >
      <View className="gap-3">
        <Txt accessibilityRole="header" role="display">
          Which apps should pause?
        </Txt>
        <Txt role="muted">
          When you open one of these, Timely shows the Pause card first. Pick the ones you open out of habit.
        </Txt>
      </View>

      {!Hodl ? (
        <Notice tone="error">This build doesn’t include Timely’s lock, so these choices can’t be saved.</Notice>
      ) : null}
      {noneInstalled ? (
        <Notice>
          None of the trading apps Timely knows are on this phone yet. Pick from the list below; they will pause once
          installed.
        </Notice>
      ) : null}

      {installed.length > 0 ? (
        <View>
          <Txt className="pb-1" role="caption">
            On this phone
          </Txt>
          {installed.map((a) => (
            <ToggleRow
              hint={KIND_LABEL[a.kind]}
              key={a.pkg}
              label={a.label}
              onChange={(on) => toggle(a.pkg, on)}
              value={selected.includes(a.pkg)}
            />
          ))}
        </View>
      ) : null}

      {others.length > 0 && !visibleOthers ? (
        <Pressable
          accessibilityRole="button"
          className="min-h-12 justify-center self-start"
          onPress={() => setShowMore(true)}
        >
          <Text className="font-body-semibold text-base text-accent">Show more ({others.length} not installed)</Text>
        </Pressable>
      ) : null}

      {others.length > 0 && visibleOthers ? (
        <View>
          <Txt className="pb-1" role="caption">
            {apps == null ? 'Apps' : 'Not installed'}
          </Txt>
          {others.map((a) => (
            <ToggleRow
              hint={apps == null ? KIND_LABEL[a.kind] : `${KIND_LABEL[a.kind]} · not installed`}
              key={a.pkg}
              label={a.label}
              onChange={(on) => toggle(a.pkg, on)}
              value={selected.includes(a.pkg)}
            />
          ))}
        </View>
      ) : null}
    </StepScreen>
  )
}
