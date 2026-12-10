import { useRouter } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { Hodl } from '../../../modules/hodl-lock'
import { PauseCardPreview } from '@/features/timely/pause-card-preview'
import { Action, Eyebrow, Notice, StepScreen, Txt } from '@/features/timely/ui'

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
          <Action label="Try it first" onPress={tryIt} variant="secondary" />
          <Txt className="text-center" role="caption">
            Try it first shows the real card with live CoinGecko prices. No permissions, no wallet.
          </Txt>
        </>
      }
      step={null}
    >
      <View className="gap-3 pt-6">
        <Eyebrow>Timely</Eyebrow>
        <Txt accessibilityRole="header" role="display">
          Timely keeps your trading apps closed while your bag is quiet.
        </Txt>
        <Txt role="muted">
          Open Phantom or Jupiter out of habit and you get a calm pause instead. When the market really moves, they open
          by themselves. You can always hold a button to open anyway.
        </Txt>
      </View>
      <PauseCardPreview />
      {demoError ? <Notice tone="error">{demoError}</Notice> : null}
    </StepScreen>
  )
}
