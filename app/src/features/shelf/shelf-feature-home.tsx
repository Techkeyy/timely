import { useFocusEffect, useRouter } from 'expo-router'
import { useMobileWallet, type SolanaClusterId } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { useCallback, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { solscanToken, solscanTx } from '@/features/shelf/config'
import { ShelfFeatureOnboarding } from '@/features/shelf/shelf-feature-onboarding'
import { getOnboarding, getPurchases, type Purchase } from '@/features/shelf/storage'
import { CoinGeckoAttribution, LinkText, openUrl, usd } from '@/features/shelf/ui'
import { useHoldings } from '@/features/shelf/use-holdings'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletFeatureAccount } from '@/features/wallet/wallet-feature-account'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

export function ShelfFeatureHome() {
  const [onboarding, setOnboardingState] = useState(getOnboarding)
  if (!onboarding) return <ShelfFeatureOnboarding onDone={() => setOnboardingState(getOnboarding())} />
  return <Home practiceOnly={onboarding === 'practice'} />
}

function Home({ practiceOnly }: { practiceOnly: boolean }) {
  const router = useRouter()
  const { account, connect, disconnect } = useMobileWallet()
  const { cluster, setCluster } = useAppCluster()
  const practice = cluster.id !== 'solana:mainnet'
  const holdings = useHoldings(account?.address)
  const [purchases, setPurchases] = useState<Purchase[]>([])

  useFocusEffect(
    useCallback(() => {
      setPurchases(getPurchases())
      if (account) void holdings.refetch()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [account?.address]),
  )

  const total = holdings.data?.reduce((sum, h) => sum + (h.valueUsd ?? 0), 0) ?? 0

  return (
    <ShellUiPage>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 text-base text-neutral-900 dark:text-white">
          Mode:{' '}
          <Text className="font-semibold">{practice ? 'Practice (devnet, no real purchase)' : 'Real (mainnet)'}</Text>
        </Text>
        <Button
          isDisabled={practiceOnly}
          onPress={() => setCluster((practice ? 'solana:mainnet' : 'solana:devnet') as SolanaClusterId)}
          size="sm"
          variant="outline"
        >
          <Button.Label>{practice ? 'Switch to Real' : 'Switch to Practice'}</Button.Label>
        </Button>
      </View>
      {practiceOnly ? (
        <Text className="text-sm text-neutral-500">Real purchases are off: region not confirmed.</Text>
      ) : null}

      {account ? (
        <WalletFeatureAccount account={account} disconnect={disconnect} />
      ) : (
        <WalletUiConnectButton connect={connect} size="lg">
          Connect Wallet
        </WalletUiConnectButton>
      )}

      <Button onPress={() => router.push({ params: { kind: 'receipt' }, pathname: '/scan' })} size="lg">
        <Button.Label>Scan a receipt</Button.Label>
      </Button>
      <Button onPress={() => router.push({ params: { kind: 'product' }, pathname: '/scan' })} variant="secondary">
        <Button.Label>Scan a product</Button.Label>
      </Button>

      <View className="gap-3">
        <Text className="text-2xl font-semibold text-neutral-900 dark:text-white">Your shelf</Text>
        {!account ? (
          <Text className="text-neutral-600 dark:text-neutral-400">Connect a wallet to see your xStocks.</Text>
        ) : holdings.isPending ? (
          <Text className="text-neutral-600 dark:text-neutral-400">Loading holdings…</Text>
        ) : holdings.isError ? (
          <Text className="text-red-600">Could not load holdings: {String(holdings.error)}</Text>
        ) : holdings.data.length === 0 ? (
          <Text className="text-neutral-600 dark:text-neutral-400">No xStocks in this wallet yet.</Text>
        ) : (
          <>
            <Text className="text-base font-semibold text-neutral-900 dark:text-white">Total value {usd(total)}</Text>
            {holdings.data.map((h) => (
              <View
                className="gap-1 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700"
                key={h.coin.mint}
              >
                <Text className="text-base font-semibold text-neutral-900 dark:text-white">
                  {h.coin.company} ({h.coin.symbol})
                </Text>
                <Text className="text-neutral-700 dark:text-neutral-300">
                  {h.uiAmount} × {usd(h.coin.priceUsd, 4)} = {usd(h.valueUsd)}
                </Text>
                <LinkText url={solscanToken(h.coin.mint)}>View on Solscan</LinkText>
              </View>
            ))}
          </>
        )}
        <CoinGeckoAttribution />
      </View>

      {purchases.length > 0 ? (
        <View className="gap-2">
          <Text className="text-xl font-semibold text-neutral-900 dark:text-white">Purchase history</Text>
          {purchases.map((p) => (
            <Pressable key={p.signature} onPress={() => openUrl(solscanTx(p.signature))}>
              <Text className="text-neutral-700 dark:text-neutral-300">
                {new Date(p.date).toLocaleDateString()} · {p.symbol} · {usd(p.usd)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </ShellUiPage>
  )
}
