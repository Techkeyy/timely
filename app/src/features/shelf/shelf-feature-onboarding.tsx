import { Button } from 'heroui-native/button'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { setOnboarding } from '@/features/shelf/storage'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import type { SolanaClusterId } from '@wallet-ui/react-native-kit'

export function ShelfFeatureOnboarding({ onDone }: { onDone: () => void }) {
  const [checked, setChecked] = useState(false)
  const { setCluster } = useAppCluster()

  function finish(choice: 'yes' | 'practice') {
    setOnboarding(choice)
    setCluster((choice === 'yes' ? 'solana:mainnet' : 'solana:devnet') as SolanaClusterId)
    onDone()
  }

  return (
    <ShellUiPage>
      <Text className="text-3xl font-semibold text-neutral-900 dark:text-white">Welcome to Shelf</Text>
      <Text className="text-base leading-6 text-neutral-700 dark:text-neutral-300">
        Photograph a receipt or a product. Shelf finds the public companies behind what you buy and builds a small
        basket of tokenized stocks (xStocks) on Solana.{'\n'}Every name is checked for liquidity before you sign, and
        you keep custody in your own wallet.
      </Text>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        className="flex-row gap-3"
        onPress={() => setChecked(!checked)}
      >
        <Text className="text-2xl text-neutral-900 dark:text-white">{checked ? '☑' : '☐'}</Text>
        <Text className="flex-1 text-base text-neutral-900 dark:text-white">
          I am not a US person and not in Canada, the UK or Australia (xStocks are not offered there).
        </Text>
      </Pressable>
      <View className="gap-2 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700">
        <Text className="text-sm font-semibold text-neutral-900 dark:text-white">Disclosures</Text>
        <Text className="text-sm leading-5 text-neutral-700 dark:text-neutral-300">
          xStocks are tokenized tracker certificates (backed 1:1 by Backed/Kraken), not shares; no voting rights; the
          issuer can pause or reclaim tokens. Not investment advice.
        </Text>
      </View>
      <Button isDisabled={!checked} onPress={() => finish('yes')} size="lg">
        <Button.Label>Continue</Button.Label>
      </Button>
      <Button onPress={() => finish('practice')} variant="outline">
        <Button.Label>I cannot confirm: Practice mode only (devnet)</Button.Label>
      </Button>
    </ShellUiPage>
  )
}
