import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { setOnboarding } from '@/features/shelf/storage'
import { Action, Panel, Tick, Txt } from '@/features/shelf/ui'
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
    <ShellUiPage contentClassName="gap-8" contentContainerClassName="px-5 pb-10 pt-12">
      <View className="gap-4">
        <Txt className="font-body-semibold text-[15px] text-accent" role="body">
          Shelf
        </Txt>
        <Txt accessibilityRole="header" role="display">
          Own what you already buy.
        </Txt>
        <Txt role="muted">
          Photograph a receipt or a product. Shelf finds the public companies behind it and builds a small basket of
          tokenized stocks (xStocks) on Solana.
        </Txt>
        <Txt role="muted">
          Every name is checked for liquidity before you sign, and the tokens stay in your own wallet.
        </Txt>
      </View>

      <Panel>
        <Txt role="strong">Before you start</Txt>
        <Txt className="text-[15px] leading-[22px]" role="muted">
          xStocks are tokenized tracker certificates, not shares. They carry no voting rights, and the issuer can pause
          or reclaim tokens. This is not investment advice.
        </Txt>
        <View className="flex-row items-center gap-1">
          <Tick checked={checked} label="Confirm region" onPress={() => setChecked(!checked)} />
          <Pressable
            accessibilityRole="button"
            className="min-h-12 flex-1 justify-center"
            onPress={() => setChecked(!checked)}
          >
            <Txt className="text-[15px] leading-[22px]">
              I am not a US person and not in Canada, the UK or Australia, where xStocks are not offered.
            </Txt>
          </Pressable>
        </View>
      </Panel>

      <View className="gap-3">
        <Action disabled={!checked} label="Continue" onPress={() => finish('yes')} />
        <Action label="Just practice (devnet)" onPress={() => finish('practice')} variant="quiet" />
        <Txt className="text-center" role="caption">
          If you cannot confirm your region, practice is the only option. It signs a test message on devnet and buys
          nothing.
        </Txt>
      </View>
    </ShellUiPage>
  )
}
