import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { Hodl } from '../../../modules/hodl-lock'
import { fetchBag, explainError } from '@/features/timely/api'
import { HoldingRows, otherLine } from '@/features/timely/bag-view'
import { shortAddress, usd } from '@/features/timely/format'
import { CoinGeckoAttribution, Action, Loading, Notice, Panel, StepScreen, Txt } from '@/features/timely/ui'
import { isWalletCancel, useConnectAndSignIn } from '@/features/timely/use-connect'
import { useTimelyWallet } from '@/features/wallet/data-access/use-timely-wallet'
import { formatError } from '@/features/wallet/util/format-error'

export function TimelyFeatureConnect() {
  const router = useRouter()
  const { account, disconnect } = useTimelyWallet()
  const connectAndSignIn = useConnectAndSignIn()
  const [busy, setBusy] = useState(false)
  const [connectError, setConnectError] = useState<{ text: string; cancel: boolean } | null>(null)
  const address = account ? String(account.address) : null

  const bag = useQuery({
    enabled: !!address,
    queryFn: () => fetchBag(address as string),
    queryKey: ['bag', address],
    retry: 1,
    staleTime: 60_000,
  })

  const connect = async () => {
    setConnectError(null)
    setBusy(true)
    try {
      const addr = await connectAndSignIn()
      Hodl?.setOwner(addr)
    } catch (e) {
      const cancel = isWalletCancel(e)
      setConnectError({
        cancel,
        text: cancel
          ? 'The wallet closed before you approved. Try again when you are ready.'
          : `Couldn't connect: ${formatError(e)}`,
      })
    } finally {
      setBusy(false)
    }
  }

  const skip = async () => {
    if (address) {
      try {
        await disconnect()
      } catch {
        // Disconnect failures leave the cached account; Timely still stops watching it below.
      }
    }
    Hodl?.setOwner(null)
    router.push('/apps')
  }

  const next = () => {
    if (address) Hodl?.setOwner(address)
    router.push('/apps')
  }

  return (
    <StepScreen
      footer={
        address ? (
          <>
            <Action label="Continue" onPress={next} />
            <Action label="Skip – watch SOL only" onPress={() => void skip()} variant="quiet" />
          </>
        ) : (
          <>
            <Action
              busy={busy}
              label={busy ? 'Waiting for your wallet…' : 'Connect wallet'}
              onPress={() => void connect()}
            />
            <Action label="Skip – watch SOL only" onPress={() => void skip()} variant="quiet" />
          </>
        )
      }
      step={1}
    >
      <View className="gap-3">
        <Txt accessibilityRole="header" role="display">
          Connect your wallet
        </Txt>
        <Txt role="muted">
          Timely reads which tokens your wallet holds and values them with CoinGecko prices. Your wallet asks you to
          sign a short message to prove it is yours. Nothing is moved or approved.
        </Txt>
      </View>

      {connectError ? <Notice tone={connectError.cancel ? 'plain' : 'error'}>{connectError.text}</Notice> : null}

      {address ? (
        <Panel>
          <View className="flex-row items-center justify-between gap-3">
            <Txt role="caption">{account?.label ?? 'Wallet'}</Txt>
            <Text className="font-mono text-sm text-foreground">{shortAddress(address)}</Text>
          </View>
          {bag.isPending ? (
            <Loading label="Reading your wallet…" />
          ) : bag.isError ? (
            <Notice action={{ label: 'Try again', onPress: () => void bag.refetch() }} tone="error">
              {explainError(bag.error)}
            </Notice>
          ) : bag.data.holdings.length === 0 ? (
            <Txt role="muted">
              No tokens worth $0.50 or more in this wallet yet. You can still continue: Timely starts measuring once it
              holds something, or you can watch SOL only.
            </Txt>
          ) : (
            <>
              <View>
                <Txt role="caption">Your bag</Txt>
                <Text className="font-mono-medium text-[40px] leading-[48px] text-foreground">
                  {usd(bag.data.totalUsd)}
                </Text>
              </View>
              <HoldingRows limit={3} rows={bag.data.holdings} />
              {otherLine(bag.data.other) ? <Txt role="caption">{otherLine(bag.data.other)}</Txt> : null}
              <CoinGeckoAttribution asOf={bag.data.asOf} />
            </>
          )}
        </Panel>
      ) : (
        <Txt role="caption">
          No wallet? Skip this step and Timely watches the SOL price instead. You can connect later in Settings.
        </Txt>
      )}
    </StepScreen>
  )
}
