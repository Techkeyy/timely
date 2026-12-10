import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { Pressable, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import type { HodlState } from '../../../modules/hodl-lock'
import { ruleSentences, rulesOf, windowSentence } from '@/features/timely/rules'
import { leftText, whenText } from '@/features/timely/strict'
import { Txt } from '@/features/timely/ui'

/** The rule in plain words, one line per condition (Home "Your rule"). */
export function RuleLines({ solOnly, state }: { solOnly: boolean; state: HodlState }) {
  const rules = rulesOf(state)
  const lines = ruleSentences(rules, solOnly)
  if (rules.window.enabled) lines.push(windowSentence(rules.window))
  if (lines.length === 0) return <Txt role="muted">No rule yet. Tap Change to set one.</Txt>
  return (
    <View className="gap-2">
      <Txt role="caption">Your apps open by themselves when any of these happens:</Txt>
      {lines.map((line, i) => (
        <View className="flex-row items-start gap-3" key={`${i}-${line}`}>
          <View className="mt-[9px] h-1.5 w-1.5 rounded-full bg-accent" />
          <Txt className="flex-1" role="body">
            {line}
          </Txt>
        </View>
      ))}
      {state.lastUnlockText && state.lastUnlockAt > 0 ? (
        <Txt role="caption">
          Last opened by itself: {state.lastUnlockText} ({whenText(state.lastUnlockAt, state.now)}).
        </Txt>
      ) : null}
    </View>
  )
}

/** Home: strict banner with time left, or a quiet way into strict mode. */
export function StrictBanner({ state }: { state: HodlState }) {
  const router = useRouter()
  const [accent, muted] = useCSSVariable(['--color-accent', '--color-muted'])
  if (state.strictActive) {
    return (
      <Pressable
        accessibilityHint="Opens strict mode"
        accessibilityRole="button"
        className="gap-1 rounded-2xl border-2 border-accent bg-surface p-4 active:opacity-90"
        onPress={() => router.push('/strict')}
      >
        <View className="flex-row items-center gap-2">
          <Ionicons color={String(accent)} name="lock-closed" size={14} />
          <Text className="font-mono text-xs uppercase tracking-[2.5px] text-accent">Strict mode</Text>
        </View>
        <Txt role="title">Until {whenText(state.strictUntil, state.now)}</Txt>
        <Txt role="caption">
          {leftText(state.strictUntil, state.now)} left · {state.strictSignature ? 'you signed this' : 'not signed'}. No
          “Open anyway” on the card; emergency open waits 3 minutes.
        </Txt>
      </Pressable>
    )
  }
  if (!state.lockEnabled) return null
  return (
    <Pressable
      accessibilityRole="button"
      className="min-h-14 flex-row items-center gap-3 rounded-2xl border border-border px-4 active:opacity-80"
      onPress={() => router.push('/strict')}
    >
      <Ionicons color={String(muted)} name="lock-closed-outline" size={18} />
      <View className="flex-1">
        <Txt role="strong">Strict mode</Txt>
        <Txt role="caption">Sign a pledge: no “Open anyway” until a time you pick.</Txt>
      </View>
      <Ionicons color={String(muted)} name="chevron-forward" size={18} />
    </Pressable>
  )
}
