import { useRouter } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { Hodl } from '../../../modules/hodl-lock'
import { DEFAULT_THRESHOLD, RULE_PRESETS, WINDOW_DURATIONS, WINDOW_HOURS } from '@/features/timely/config'
import { clock, pctText } from '@/features/timely/format'
import { Action, ChoiceCard, Chip, Notice, Panel, StepScreen, ToggleRow, Txt } from '@/features/timely/ui'

interface RuleState {
  threshold: number
  windowEnabled: boolean
  windowStart: number
  windowDuration: number
  solOnly: boolean
}

function readRule(): RuleState {
  const fallback = {
    solOnly: true,
    threshold: DEFAULT_THRESHOLD,
    windowDuration: 15,
    windowEnabled: false,
    windowStart: 20 * 60,
  }
  if (!Hodl) return fallback
  try {
    const s = Hodl.getState()
    return {
      solOnly: s.owner == null,
      threshold: s.thresholdPct,
      windowDuration: s.windowDurationMinutes,
      windowEnabled: s.windowEnabled,
      windowStart: s.windowStartMinute,
    }
  } catch {
    return fallback
  }
}

export function TimelyFeatureRule({ mode }: { mode: 'onboarding' | 'settings' }) {
  const router = useRouter()
  const [rule, setRule] = useState(readRule)

  const setThreshold = (pct: number) => {
    setRule((r) => ({ ...r, threshold: pct }))
    Hodl?.setThreshold(pct)
  }
  const setWindow = (patch: Partial<Pick<RuleState, 'windowEnabled' | 'windowStart' | 'windowDuration'>>) => {
    const next = { ...rule, ...patch }
    setRule(next)
    Hodl?.setWindow(next.windowEnabled, next.windowStart, next.windowDuration)
  }

  const isPreset = RULE_PRESETS.some((p) => p.pct === rule.threshold)

  return (
    <StepScreen
      footer={
        <Action
          label={mode === 'onboarding' ? 'Continue' : 'Done'}
          onPress={() => (mode === 'onboarding' ? router.push('/turn-on') : router.back())}
        />
      }
      step={mode === 'onboarding' ? 3 : null}
      topInset={mode === 'onboarding'}
    >
      <View className="gap-3">
        <Txt accessibilityRole="header" role="display">
          When should they open by themselves?
        </Txt>
        <Txt role="muted">
          Timely remembers what your {rule.solOnly ? 'SOL' : 'bag'} is worth when you lock. If it moves this much either
          way, your apps open freely for 10 minutes.
        </Txt>
      </View>

      {!Hodl ? (
        <Notice tone="error">This build doesn’t include Timely’s lock, so the rule can’t be saved.</Notice>
      ) : null}

      <View accessibilityRole="radiogroup" className="gap-3">
        {RULE_PRESETS.map((p) => (
          <ChoiceCard
            detail={p.example}
            key={p.key}
            onPress={() => setThreshold(p.pct)}
            selected={rule.threshold === p.pct}
            subtitle={`±${p.pct}%`}
            title={p.name}
          />
        ))}
        {!isPreset ? (
          <Txt role="caption">
            Current rule: ±{pctText(rule.threshold)}% (set in Diagnostics). Pick a card to change it.
          </Txt>
        ) : null}
        {rule.solOnly ? (
          <Txt role="caption">You are watching SOL only, so the rule uses the SOL price.</Txt>
        ) : (
          <Txt role="caption">Only price moves count. Sending or receiving tokens doesn’t change the measure.</Txt>
        )}
      </View>

      <Panel>
        <ToggleRow
          hint="Your apps are open at the same time every day."
          label="Daily open window"
          onChange={(on) => setWindow({ windowEnabled: on })}
          value={rule.windowEnabled}
        />
        {rule.windowEnabled ? (
          <View className="gap-3">
            <Txt role="caption">Starts at</Txt>
            <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
              {WINDOW_HOURS.map((h) => (
                <Chip
                  key={h}
                  label={clock(h * 60)}
                  onPress={() => setWindow({ windowStart: h * 60 })}
                  selected={rule.windowStart === h * 60}
                />
              ))}
            </View>
            <Txt role="caption">For</Txt>
            <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
              {WINDOW_DURATIONS.map((d) => (
                <Chip
                  key={d}
                  label={`${d} min`}
                  onPress={() => setWindow({ windowDuration: d })}
                  selected={rule.windowDuration === d}
                />
              ))}
            </View>
            <Txt role="body">
              Every day at {clock(rule.windowStart)} for {rule.windowDuration} min, no Pause card.
            </Txt>
          </View>
        ) : null}
      </Panel>
    </StepScreen>
  )
}
