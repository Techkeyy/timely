import { View } from 'react-native'

import type { HodlState } from '../../../modules/hodl-lock'
import { ruleSentences, rulesOf, windowSentence } from '@/features/timely/rules'
import { whenText } from '@/features/timely/strict'
import { Txt } from '@/features/timely/ui'

/** The rule in plain words, one line per condition (Home "Your rule", read-only rule screen). */
export function RuleLines({ solOnly, state }: { solOnly: boolean; state: HodlState }) {
  const rules = rulesOf(state)
  const lines = ruleSentences(rules, solOnly)
  if (rules.window.enabled) lines.push(windowSentence(rules.window))
  if (lines.length === 0) return <Txt role="muted">No rule yet.</Txt>
  return (
    <View className="gap-3">
      <Txt role="caption">Your apps open by themselves when any of these happens:</Txt>
      <View className="gap-2.5">
        {lines.map((line, i) => (
          <View className="flex-row items-start gap-3" key={`${i}-${line}`}>
            <View className="mt-[10px] h-1 w-3 rounded-full bg-separator" />
            <Txt className="flex-1 text-[17px] leading-[26px]" role="body">
              {line}
            </Txt>
          </View>
        ))}
      </View>
      {state.lastUnlockText && state.lastUnlockAt > 0 ? (
        <Txt role="caption">
          Last opened by itself: {state.lastUnlockText} ({whenText(state.lastUnlockAt, state.now)}).
        </Txt>
      ) : null}
    </View>
  )
}
