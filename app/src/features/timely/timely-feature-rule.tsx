import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { Hodl, type Rules } from '../../../modules/hodl-lock'
import { RULE_PRESETS, WINDOW_DURATIONS, WINDOW_HOURS } from '@/features/timely/config'
import { clock } from '@/features/timely/format'
import { RuleBuilder } from '@/features/timely/rule-builder'
import { isValidRule, presetOf, presetRules, readRules, ruleSummary, saveRules } from '@/features/timely/rules'
import {
  Action,
  ChoiceCard,
  Chip,
  CoinGeckoAttribution,
  Notice,
  Panel,
  StepScreen,
  ToggleRow,
  Txt,
} from '@/features/timely/ui'
import { useTimelyState } from '@/features/timely/use-timely-state'

export function TimelyFeatureRule({ mode }: { mode: 'onboarding' | 'settings' }) {
  const router = useRouter()
  const { bag, state } = useTimelyState()
  const [rules, setRules] = useState<Rules>(readRules)
  const [custom, setCustom] = useState(() => presetOf(rules) == null)

  const solOnly = bag ? bag.solOnly : (state?.owner ?? null) == null
  const valid = isValidRule(rules)

  /** Every valid edit is saved at once, so leaving the screen never loses it. */
  const update = (next: Rules) => {
    setRules(next)
    if (isValidRule(next)) saveRules(next)
  }
  const setWindow = (patch: Partial<Rules['window']>) => update({ ...rules, window: { ...rules.window, ...patch } })

  const preset = custom ? null : presetOf(rules)

  return (
    <StepScreen
      footer={
        <>
          {!valid ? <Txt role="caption">Add at least one condition, or turn on the daily open window.</Txt> : null}
          <Action
            disabled={!valid}
            label={mode === 'onboarding' ? 'Continue' : 'Done'}
            onPress={() => (mode === 'onboarding' ? router.push('/turn-on') : router.back())}
          />
        </>
      }
      step={mode === 'onboarding' ? 3 : null}
      topInset={mode === 'onboarding'}
    >
      <View className="gap-3">
        <Txt accessibilityRole="header" role="display">
          When should they open by themselves?
        </Txt>
        <Txt role="muted">
          Pick a ready-made rule or build your own. When it comes true, your apps open freely for 10 minutes. Timely
          checks about every 2 minutes while your phone is awake, and every time you open a paused app.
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
            onPress={() => {
              setCustom(false)
              update(presetRules(p, rules.window))
            }}
            selected={preset?.key === p.key}
            subtitle={`±${p.pct}%`}
            title={p.name}
          />
        ))}
        <ChoiceCard
          detail="Up and down separately, a coin’s 24h move, or a price you’re waiting for."
          onPress={() => setCustom(true)}
          selected={preset == null}
          subtitle="your mix"
          title="Custom"
        />
        <Txt role="caption">
          {solOnly
            ? 'You are watching SOL only, so bag conditions use the SOL price.'
            : 'Only price moves count. Sending or receiving tokens doesn’t change the measure.'}
        </Txt>
      </View>

      {preset == null ? (
        <RuleBuilder ctx={{ bag, movePct: state?.movePct ?? null, solOnly }} onChange={update} rules={rules} />
      ) : null}

      <Panel>
        <ToggleRow
          hint="Your apps are open at the same time every day."
          label="Daily open window"
          onChange={(on) => setWindow({ enabled: on })}
          value={rules.window.enabled}
        />
        {rules.window.enabled ? (
          <View className="gap-3">
            <Txt role="caption">Starts at</Txt>
            <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
              {WINDOW_HOURS.map((h) => (
                <Chip
                  key={h}
                  label={clock(h * 60)}
                  onPress={() => setWindow({ startMinute: h * 60 })}
                  selected={rules.window.startMinute === h * 60}
                />
              ))}
            </View>
            <Txt role="caption">For</Txt>
            <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
              {WINDOW_DURATIONS.map((d) => (
                <Chip
                  key={d}
                  label={`${d} min`}
                  onPress={() => setWindow({ durationMin: d })}
                  selected={rules.window.durationMin === d}
                />
              ))}
            </View>
          </View>
        ) : null}
      </Panel>

      <View className="gap-3 border-t border-border pt-5">
        <Text className="font-mono text-xs uppercase tracking-[2.5px] text-muted">Your rule</Text>
        <Text accessibilityLiveRegion="polite" className="font-display-regular text-2xl leading-8 text-foreground">
          {ruleSummary(rules, solOnly)}
        </Text>
        <Txt role="caption">
          Each condition opens your apps once when it comes true, then waits until it’s no longer true before it can
          open them again. Lock again from now resets them all.
        </Txt>
        <CoinGeckoAttribution asOf={bag?.asOf || state?.lastCheckAt} />
      </View>
    </StepScreen>
  )
}
