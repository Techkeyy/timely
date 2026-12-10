import { Pressable, Text, View } from 'react-native'

import { clock } from '@/features/timely/format'

const DAY = 24 * 60
const wrap = (m: number) => ((m % DAY) + DAY) % DAY

function StepButton({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityHint={hint}
      accessibilityLabel={label}
      accessibilityRole="button"
      className="h-12 min-w-12 items-center justify-center rounded-full border border-separator px-3 active:scale-95"
      hitSlop={4}
      onPress={onPress}
    >
      <Text className="font-mono-medium text-[15px] text-foreground">{label}</Text>
    </Pressable>
  )
}

/** A keyboard-free time picker: hour and minute steppers around one big clock. */
export function TimeStepper({
  caption,
  minuteOfDay,
  minuteStep = 5,
  onChange,
}: {
  caption?: string
  minuteOfDay: number
  minuteStep?: number
  onChange: (minuteOfDay: number) => void
}) {
  const h = Math.floor(minuteOfDay / 60)
  const m = minuteOfDay % 60
  const setMinute = (next: number) => onChange(h * 60 + (((next % 60) + 60) % 60))
  return (
    <View className="gap-3 rounded-[20px] border border-border bg-surface p-4">
      <View className="flex-row items-center justify-between">
        <View className="items-center gap-2">
          <StepButton hint="One hour later" label="+" onPress={() => onChange(wrap(minuteOfDay + 60))} />
          <StepButton hint="One hour earlier" label="−" onPress={() => onChange(wrap(minuteOfDay - 60))} />
        </View>
        <Text
          accessibilityLabel={`Time ${clock(minuteOfDay)}`}
          accessibilityLiveRegion="polite"
          className="font-mono-medium text-5xl text-foreground"
        >
          {clock(minuteOfDay)}
        </Text>
        <View className="items-center gap-2">
          <StepButton hint={`${minuteStep} minutes later`} label="+" onPress={() => setMinute(m + minuteStep)} />
          <StepButton hint={`${minuteStep} minutes earlier`} label="−" onPress={() => setMinute(m - minuteStep)} />
        </View>
      </View>
      <View className="flex-row justify-between px-1">
        <Text className="font-mono text-xs uppercase tracking-widest text-muted">Hour</Text>
        {caption ? <Text className="font-body text-sm text-muted">{caption}</Text> : null}
        <Text className="font-mono text-xs uppercase tracking-widest text-muted">Min</Text>
      </View>
    </View>
  )
}

/** A minutes stepper for durations (e.g. a daily open window of 5–120 min). */
export function DurationStepper({
  max = 120,
  min = 5,
  onChange,
  step = 5,
  value,
}: {
  max?: number
  min?: number
  onChange: (minutes: number) => void
  step?: number
  value: number
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  return (
    <View className="flex-row items-center gap-4">
      <StepButton hint={`${step} minutes shorter`} label="−" onPress={() => onChange(clamp(value - step))} />
      <Text accessibilityLiveRegion="polite" className="min-w-24 text-center font-mono-medium text-2xl text-foreground">
        {value} min
      </Text>
      <StepButton hint={`${step} minutes longer`} label="+" onPress={() => onChange(clamp(value + step))} />
    </View>
  )
}
