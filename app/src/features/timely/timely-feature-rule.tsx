import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { Hodl, type Rules } from '../../../modules/hodl-lock'
import { RULE_PRESETS, WINDOW_HOURS } from '@/features/timely/config'
import { clock } from '@/features/timely/format'
import { RuleBuilder } from '@/features/timely/rule-builder'
import { DurationStepper, TimeStepper } from '@/features/timely/time-stepper'
import { isValidRule, presetOf, presetRules, readRules, ruleSummary, saveRules } from '@/features/timely/rules'
import { RuleLines } from '@/features/timely/rule-view'
import { whenText } from '@/features/timely/strict'
import {
  Action,
  ChoiceCard,
  Chip,
  CoinGeckoAttribution,
  Eyebrow,
  Notice,
  Panel,
  StepScreen,
  StepTitle,
  StrictLockNotice,
  ToggleRow,
  Txt,
} from '@/features/timely/ui'
import { useTimelyState } from '@/features/timely/use-timely-state'

export function TimelyFeatureRule({ mode }: { mode: 'onboarding' | 'settings' }) {
  const router = useRouter()
  const { bag, state } = useTimelyState()
  const [rules, setRules] = useState<Rules>(readRules)
  const [custom, setCustom] = useState(() => presetOf(rules) == null)
  const [pickTime, setPickTime] = useState(false)
  const customStart = pickTime || !(WINDOW_HOURS as readonly number[]).includes(rules.window.startMinute / 60)

  const solOnly = bag ? bag.solOnly : (state?.owner ?? null) == null
  const valid = isValidRule(rules)

  /** Every valid edit is saved at once, so leaving the screen never loses it. */
  const update = (next: Rules) => {
    setRules(next)
    if (isValidRule(next)) saveRules(next)
  }
  const setWindow = (patch: Partial<Rules['window']>) => update({ ...rules, window: { ...rules.window, ...patch } })

  const preset = custom ? null : presetOf(rules)

  // Strict mode: the rule is read-only until it ends (no loosening it mid-pledge).
  if (state?.strictActive) {
    return (
      <StepScreen
        footer={
          <Action label="Done" onPress={() => (mode === 'onboarding' ? router.push('/turn-on') : router.back())} />
        }
        step={mode === 'onboarding' ? 3 : null}
        topInset={mode === 'onboarding'}
      >
        <StepTitle title="Your rule" />
        <StrictLockNotice>
          Strict mode is on until {whenText(state.strictUntil, state.now)}. You can change your rule after it ends.
        </StrictLockNotice>
        <Panel>
          <RuleLines solOnly={solOnly} state={state} />
        </Panel>
        <CoinGeckoAttribution asOf={bag?.asOf || state.lastCheckAt} />
      </StepScreen>
    )
  }

  return (
    <StepScreen
      footer={
        <>
          {!valid ? (
            <Txt className="pb-2 text-center" role="caption">
              Add at least one condition, or turn on the daily open window.
            </Txt>
          ) : null}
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
      <StepTitle
        body="When your rule comes true, your apps open freely for 10 minutes. Timely checks about every 2 minutes while the phone is awake, and every time you open a paused app."
        title="When should they open by themselves?"
      />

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
        <Txt className="px-1" role="caption">
          {solOnly
            ? 'You are watching SOL only, so bag conditions use the SOL price.'
            : 'Only price moves count. Sending or receiving tokens doesn’t change the measure.'}
        </Txt>
      </View>

      {preset == null ? (
        <RuleBuilder ctx={{ bag, movePct: state?.movePct ?? null, solOnly }} onChange={update} rules={rules} />
      ) : null}

      <View className="rounded-[20px] border border-border bg-surface px-5 py-2">
        <ToggleRow
          hint="Your apps are open at the same time every day."
          label="Daily open window"
          onChange={(on) => setWindow({ enabled: on })}
          value={rules.window.enabled}
        />
        {rules.window.enabled ? (
          <View className="gap-3 border-t border-border pb-4 pt-4">
            <Eyebrow>Starts at</Eyebrow>
            <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
              {WINDOW_HOURS.map((h) => (
                <Chip
                  key={h}
                  label={clock(h * 60)}
                  onPress={() => {
                    setPickTime(false)
                    setWindow({ startMinute: h * 60 })
                  }}
                  selected={!customStart && rules.window.startMinute === h * 60}
                />
              ))}
              <Chip label="Pick a time" onPress={() => setPickTime(true)} selected={customStart} />
            </View>
            {customStart ? (
              <TimeStepper
                caption="every day"
                minuteOfDay={rules.window.startMinute}
                onChange={(m) => setWindow({ startMinute: m })}
              />
            ) : null}
            <View className="pt-1">
              <Eyebrow>For</Eyebrow>
            </View>
            <DurationStepper onChange={(d) => setWindow({ durationMin: d })} value={rules.window.durationMin} />
          </View>
        ) : null}
      </View>

      <View className="gap-3 rounded-[20px] bg-surface-secondary p-5">
        <Eyebrow>In plain words</Eyebrow>
        <Text
          accessibilityLiveRegion="polite"
          className="font-display-regular text-[22px] leading-[30px] text-foreground"
        >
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
