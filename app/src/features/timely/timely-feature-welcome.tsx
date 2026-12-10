import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { Hodl } from '../../../modules/hodl-lock'
import { PauseCardPreview } from '@/features/timely/pause-card-preview'
import { Action, Notice, StepScreen, Txt } from '@/features/timely/ui'

const BEATS: { title: string; body: string }[] = [
  { body: 'Pick the wallet and chart apps you open out of habit.', title: 'Lock your trading apps' },
  { body: 'Your real holdings, valued with live CoinGecko prices.', title: 'Timely watches your bag' },
  { body: 'Past your rule, they open freely for 10 minutes.', title: 'Apps open when the market moves' },
]

export function TimelyFeatureWelcome() {
  const router = useRouter()
  const [demoError, setDemoError] = useState<string | null>(null)

  const tryIt = () => {
    setDemoError(null)
    if (!Hodl) {
      setDemoError("This build doesn't include Timely's Pause card. Install the Android APK to try it.")
      return
    }
    try {
      Hodl.launchDemo()
    } catch {
      setDemoError("The demo card couldn't open. Try again.")
    }
  }

  return (
    <StepScreen
      footer={
        <>
          <Action label="Get started" onPress={() => router.push('/connect')} />
          <Action label="Try the card first – no setup" onPress={tryIt} variant="quiet" />
        </>
      }
      step={null}
    >
      <View className="gap-4 pt-4">
        <View accessibilityRole="header" className="flex-row items-baseline">
          <Text className="font-display-regular text-[22px] text-foreground">Timely</Text>
          <Text className="font-display-regular text-[22px] text-accent">.</Text>
        </View>
        <Txt accessibilityRole="header" className="text-[38px] leading-[44px]" role="display">
          Your trading apps stay closed while your bag is quiet.
        </Txt>
        <Txt className="text-[17px] leading-[26px]" role="muted">
          When the market really moves, they open by themselves. Any other time, opening them is a deliberate choice.
        </Txt>
      </View>

      <PauseCardPreview />
      {demoError ? <Notice tone="error">{demoError}</Notice> : null}

      <View className="gap-5">
        <Text className="font-mono text-[11px] uppercase tracking-[2.4px] text-muted">How it works</Text>
        {BEATS.map((b, i) => (
          <View className="flex-row gap-4" key={b.title}>
            <Text className="w-7 pt-0.5 font-mono-medium text-[13px] text-faint">{`0${i + 1}`}</Text>
            <View className="flex-1 gap-0.5">
              <Txt role="heading">{b.title}</Txt>
              <Txt role="caption">{b.body}</Txt>
            </View>
          </View>
        ))}
        <Txt className="pt-1" role="caption">
          The demo shows the real card with live CoinGecko prices. No permissions, no wallet. Not financial advice.
        </Txt>
      </View>
    </StepScreen>
  )
}
