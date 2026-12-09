import { useLedgeWallet } from '@/features/wallet/data-access/use-ledge-wallet'
import { useFocusEffect, useRouter } from 'expo-router'
import { type SolanaClusterId } from '@wallet-ui/react-native-kit'
import { useCallback, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { solscanToken, solscanTx } from '@/features/ledge/config'
import { LedgeFeatureOnboarding } from '@/features/ledge/ledge-feature-onboarding'
import { getOnboarding, getPurchases, type Purchase } from '@/features/ledge/storage'
import {
  Action,
  CoinGeckoAttribution,
  LinkText,
  Notice,
  openUrl,
  Segmented,
  Spinner,
  Txt,
  usd,
} from '@/features/ledge/ui'
import { useHoldings } from '@/features/ledge/use-holdings'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletFeatureAccount } from '@/features/wallet/wallet-feature-account'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

export function LedgeFeatureHome() {
  const [onboarding, setOnboardingState] = useState(getOnboarding)
  if (!onboarding) return <LedgeFeatureOnboarding onDone={() => setOnboardingState(getOnboarding())} />
  return <Home practiceOnly={onboarding === 'practice'} />
}

function Home({ practiceOnly }: { practiceOnly: boolean }) {
  const router = useRouter()
  const { account, connect, disconnect } = useLedgeWallet()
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
  const hasHoldings = !!account && holdings.data != null && holdings.data.length > 0

  return (
    <ShellUiPage contentClassName="gap-8" contentContainerClassName="px-5 pb-12 pt-4">
      <View className="gap-2">
        <Segmented<'real' | 'practice'>
          disabled={practiceOnly}
          onChange={(v) => setCluster((v === 'real' ? 'solana:mainnet' : 'solana:devnet') as SolanaClusterId)}
          options={[
            { label: 'Real (mainnet)', value: 'real' },
            { label: 'Practice (devnet)', value: 'practice' },
          ]}
          value={practice ? 'practice' : 'real'}
        />
        <Txt role="caption">
          {practiceOnly
            ? 'Real purchases are off because your region was not confirmed.'
            : practice
              ? 'Practice: no real purchase. It signs a test message on devnet.'
              : 'Real: purchases use your wallet on Solana mainnet.'}
        </Txt>
      </View>

      <View className="gap-2">
        {hasHoldings ? (
          <>
            <Txt role="caption">Total value</Txt>
            <Text
              accessibilityLabel={`Total value ${usd(total)}`}
              className="font-display text-[52px] leading-[58px] text-foreground"
            >
              {usd(total)}
            </Text>
          </>
        ) : (
          <>
            <Txt accessibilityRole="header" role="display">
              {account && !holdings.data
                ? 'Your ledge'
                : account
                  ? 'Nothing on your ledge yet.'
                  : 'Your ledge is empty.'}
            </Txt>
            <Txt role="muted">
              {account && !holdings.data
                ? holdings.isError
                  ? 'Your wallet could not be read just now.'
                  : 'Reading your wallet…'
                : account
                  ? 'Photograph a receipt and Ledge will suggest a first basket from the companies behind it.'
                  : 'Connect a wallet to see your xStocks, or photograph a receipt to start a basket.'}
            </Txt>
          </>
        )}
      </View>

      <View className="gap-3">
        <Action
          label="Scan a receipt"
          onPress={() => router.push({ params: { kind: 'receipt' }, pathname: '/scan' })}
        />
        <Action
          label="Scan a product"
          onPress={() => router.push({ params: { kind: 'product' }, pathname: '/scan' })}
          variant="secondary"
        />
        <Action label="Hodl Mode spike" onPress={() => router.push('/hodl')} variant="quiet" />
      </View>

      {account ? (
        <WalletFeatureAccount account={account} disconnect={disconnect} />
      ) : (
        <WalletUiConnectButton connect={connect} size="lg" variant="outline">
          Connect wallet
        </WalletUiConnectButton>
      )}

      {account ? (
        <View className="gap-1">
          <Txt role="title">Holdings</Txt>
          {holdings.isPending ? (
            <View className="min-h-12 flex-row items-center gap-3">
              <Spinner />
              <Txt role="muted">Loading holdings…</Txt>
            </View>
          ) : holdings.isError ? (
            <Notice tone="error">Could not load holdings: {String(holdings.error)}</Notice>
          ) : holdings.data.length === 0 ? (
            <Txt role="muted">No xStocks in this wallet yet.</Txt>
          ) : (
            holdings.data.map((h) => (
              <View className="gap-1 border-b border-border py-3" key={h.coin.mint}>
                <View className="flex-row items-baseline justify-between gap-3">
                  <Txt className="shrink" role="strong">
                    {h.coin.company}
                  </Txt>
                  <Text className="font-mono-medium text-base text-foreground">{usd(h.valueUsd)}</Text>
                </View>
                <Text className="font-mono text-sm leading-5 text-muted">
                  {h.coin.symbol} · {h.uiAmount} × {usd(h.coin.priceUsd, 4)}
                </Text>
                <LinkText url={solscanToken(h.coin.mint)}>View on Solscan</LinkText>
              </View>
            ))
          )}
          {holdings.data && holdings.data.length > 0 ? <CoinGeckoAttribution /> : null}
        </View>
      ) : null}

      {purchases.length > 0 ? (
        <View className="gap-1">
          <Txt role="title">Purchase history</Txt>
          {purchases.map((p) => (
            <Pressable
              accessibilityHint="Opens the transaction on Solscan"
              accessibilityRole="link"
              className="min-h-12 flex-row items-center justify-between gap-3 border-b border-border"
              key={p.signature}
              onPress={() => openUrl(solscanTx(p.signature))}
            >
              <Text className="font-mono text-sm text-muted">{new Date(p.date).toLocaleDateString()}</Text>
              <Text className="flex-1 font-mono-medium text-sm text-foreground">{p.symbol}</Text>
              <Text className="font-mono-medium text-sm text-foreground">{usd(p.usd)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </ShellUiPage>
  )
}
