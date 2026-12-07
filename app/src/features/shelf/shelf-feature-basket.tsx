import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { useMemo, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { buildBasket, getVerdicts, type IdentifiedItem, type Verdict } from '@/features/shelf/api'
import { pickInputMint, pollSignatures, toBase58, type TxOutcome } from '@/features/shelf/buy'
import { AMOUNTS_USD, solscanTx } from '@/features/shelf/config'
import { decodeSwapTransaction } from '@/features/shelf/decode-swap-transaction'
import { $scanItems } from '@/features/shelf/scan-store'
import { addPurchases } from '@/features/shelf/storage'
import { CoinGeckoAttribution, LinkText, usd } from '@/features/shelf/ui'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { executeWalletSignAndSendTransaction } from '@/features/wallet/util/execute-wallet-sign-and-send-transaction'
import { formatError } from '@/features/wallet/util/format-error'

interface Line {
  mint: string
  coingeckoId: string
  symbol: string
  company: string
  labels: string[]
}

interface Result {
  symbol: string
  usd: number
  outcome: TxOutcome
}

const pct = (n: number | null) => (n == null ? 'unavailable' : `${n.toFixed(2)}%`)

function skipReason(item: IdentifiedItem) {
  return item.status === 'not_tokenized' ? 'Not on Solana yet' : 'Private company or store brand'
}

function issuerText(c: Verdict['issuerControls']) {
  const parts = [
    c.pausable && 'can pause',
    c.permanentDelegate && 'can reclaim',
    c.transferHook && 'has transfer hook',
  ].filter(Boolean)
  return parts.length ? `Issuer ${parts.join(' · ')}` : 'No issuer controls found'
}

export function ShelfFeatureBasket() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const items = useStore($scanItems)
  const { account, getTransactionSigner, signAndSendTransactions } = useMobileWallet()
  const { client, cluster } = useAppCluster()
  const practice = cluster.id !== 'solana:mainnet'

  // One line per company (mint), in order of first appearance.
  const lines = useMemo(() => {
    const byMint = new Map<string, Line>()
    for (const item of items) {
      if (!item.match) continue
      const line = byMint.get(item.match.mint) ?? { ...item.match, company: item.parentCompany, labels: [] }
      line.labels.push(item.label)
      byMint.set(item.match.mint, line)
    }
    return [...byMint.values()]
  }, [items])
  const skipped = items.filter((i) => !i.match)

  const verdicts = useQuery({
    enabled: lines.length > 0,
    queryFn: () => getVerdicts(lines.map((l) => l.coingeckoId)),
    queryKey: ['verdicts', lines.map((l) => l.coingeckoId).join(',')],
    staleTime: 60_000,
  })
  const verdictOf = (l: Line) => verdicts.data?.find((v) => v.coingeckoId === l.coingeckoId)

  const [unticked, setUnticked] = useState<Record<string, boolean>>({})
  const [amounts, setAmounts] = useState<Record<string, number>>({})
  const [phase, setPhase] = useState<'idle' | 'working' | 'done'>('idle')
  const [message, setMessage] = useState<string | null>(null)
  const [results, setResults] = useState<Result[]>([])
  const [refused, setRefused] = useState<{ mint: string; reason: string }[]>([])

  const isSelected = (l: Line) => verdictOf(l) != null && verdictOf(l)?.verdict !== 'refuse' && !unticked[l.mint]
  const chosen = lines.filter(isSelected).map((l) => ({ line: l, usd: amounts[l.mint] ?? 1 }))
  const total = chosen.reduce((s, c) => s + c.usd, 0)

  async function buy() {
    if (!account) return setMessage('Connect a wallet on Your shelf first.')
    setPhase('working')
    setMessage(null)
    setResults([])
    setRefused([])
    try {
      if (practice) {
        const text = `Shelf practice: ${chosen.map((c) => `${c.line.symbol} $${c.usd}`).join(', ')}`
        const signature = await executeWalletSignAndSendTransaction({ account, client, getTransactionSigner, text })
        const [outcome] = await pollSignatures(client.rpc, [signature])
        setResults([{ outcome, symbol: 'Practice memo', usd: total }])
        return setPhase('done')
      }

      const input = await pickInputMint(client.rpc, account.address, total)
      if ('error' in input) {
        setMessage(input.error)
        return setPhase('idle')
      }
      const basket = await buildBasket(
        account.address,
        input.mint,
        chosen.map((c) => ({ mint: c.line.mint, usd: c.usd })),
      )
      setRefused(basket.refused)
      if (basket.txs.length === 0) {
        setMessage('Nothing to buy: every line was refused.')
        return setPhase('done')
      }
      const {
        context: { slot },
      } = await client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
      const sigBytes = await signAndSendTransactions(
        basket.txs.map((t) => decodeSwapTransaction(t.swapTransaction)),
        slot,
      )

      const outcomes = await pollSignatures(client.rpc, sigBytes.map(toBase58))
      const done = basket.txs.map((t, i): Result => ({ outcome: outcomes[i], symbol: t.symbol, usd: t.usd }))
      setResults(done)
      addPurchases(
        done.flatMap((r, i) =>
          r.outcome.state === 'confirmed'
            ? [
                {
                  date: new Date().toISOString(),
                  mint: basket.txs[i].mint,
                  signature: r.outcome.signature,
                  symbol: r.symbol,
                  usd: r.usd,
                },
              ]
            : [],
        ),
      )
      void queryClient.invalidateQueries({ queryKey: ['holdings'] })
      setPhase('done')
    } catch (e) {
      setMessage(`Purchase did not complete: ${formatError(e)}`)
      setPhase('idle')
    }
  }

  if (phase === 'done' || results.length > 0) {
    return (
      <ShellUiPage>
        <Text className="text-2xl font-semibold text-neutral-900 dark:text-white">
          {practice ? 'Practice result' : 'Result'}
        </Text>
        {practice ? <Text className="text-neutral-600 dark:text-neutral-400">Practice — no real purchase.</Text> : null}
        {message ? <Text className="text-neutral-900 dark:text-white">{message}</Text> : null}
        {results.map((r) => (
          <View
            className="gap-1 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700"
            key={r.outcome.signature}
          >
            <Text className="font-semibold text-neutral-900 dark:text-white">
              {r.symbol} {usd(r.usd)}: {r.outcome.state === 'confirmed' ? '✓ confirmed' : `failed: ${r.outcome.error}`}
            </Text>
            <LinkText url={solscanTx(r.outcome.signature, practice)}>View transaction on Solscan</LinkText>
          </View>
        ))}
        {refused.map((r) => (
          <Text className="text-neutral-700 dark:text-neutral-300" key={r.mint}>
            Refused {lines.find((l) => l.mint === r.mint)?.symbol ?? r.mint}: {r.reason}
          </Text>
        ))}
        <Button onPress={() => router.dismissTo('/')} size="lg">
          <Button.Label>Back to Your shelf</Button.Label>
        </Button>
      </ShellUiPage>
    )
  }

  return (
    <ShellUiPage>
      <Text className="text-2xl font-semibold text-neutral-900 dark:text-white">Your basket</Text>
      {practice ? <Text className="text-neutral-600 dark:text-neutral-400">Practice — no real purchase.</Text> : null}
      {items.length === 0 ? (
        <Text className="text-neutral-700 dark:text-neutral-300">Nothing was identified in that photo. Try again.</Text>
      ) : null}
      {verdicts.isError ? (
        <Text className="text-red-600">Could not check liquidity: {formatError(verdicts.error)}</Text>
      ) : null}
      {verdicts.isPending && lines.length > 0 ? (
        <Text className="text-neutral-600 dark:text-neutral-400">Checking liquidity…</Text>
      ) : null}

      {lines.map((l) => {
        const v = verdictOf(l)
        const refuse = v?.verdict === 'refuse'
        const selected = isSelected(l)
        return (
          <View
            className={`gap-2 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700 ${refuse ? 'opacity-60' : ''}`}
            key={l.mint}
          >
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected, disabled: refuse || !v }}
              className="flex-row gap-3"
              disabled={refuse || !v}
              onPress={() => setUnticked({ ...unticked, [l.mint]: selected })}
            >
              <Text className="text-2xl text-neutral-900 dark:text-white">{selected ? '☑' : '☐'}</Text>
              <View className="flex-1">
                <Text className="text-base font-semibold text-neutral-900 dark:text-white">
                  {l.company} ({l.symbol})
                </Text>
                <Text className="text-sm text-neutral-600 dark:text-neutral-400">{l.labels.join(', ')}</Text>
              </View>
              {v ? (
                <Text
                  className={`font-semibold ${v.verdict === 'ok' ? 'text-green-600' : v.verdict === 'thin' ? 'text-amber-600' : 'text-red-600'}`}
                >
                  {v.verdict.toUpperCase()}
                </Text>
              ) : null}
            </Pressable>
            {v ? (
              <View className="gap-0.5">
                <Text className="text-sm text-neutral-800 dark:text-neutral-200">Price {usd(v.priceUsd, 4)}</Text>
                <Text className="text-sm text-neutral-800 dark:text-neutral-200">
                  Solana pool liquidity {usd(v.solana.liquidityUsd, 0)} · 24h volume {usd(v.solana.volume24hUsd, 0)}
                </Text>
                <Text className="text-sm text-neutral-800 dark:text-neutral-200">
                  Weekend move {pct(v.weekendMove.pctSinceLastUsClose)} · Premium vs real share {pct(v.premiumPct)}
                </Text>
                <Text className="text-sm text-neutral-800 dark:text-neutral-200">{issuerText(v.issuerControls)}</Text>
                {v.reasons.map((r) => (
                  <Text className="text-sm text-neutral-600 dark:text-neutral-400" key={r}>
                    • {r}
                  </Text>
                ))}
              </View>
            ) : null}
            {selected ? (
              <View className="flex-row gap-2">
                {AMOUNTS_USD.map((a) => (
                  <Button
                    key={a}
                    onPress={() => setAmounts({ ...amounts, [l.mint]: a })}
                    size="sm"
                    variant={(amounts[l.mint] ?? 1) === a ? 'primary' : 'outline'}
                  >
                    <Button.Label>${a}</Button.Label>
                  </Button>
                ))}
              </View>
            ) : null}
          </View>
        )
      })}

      {skipped.map((i, n) => (
        <View
          className="rounded-xl border border-neutral-300 p-3 opacity-50 dark:border-neutral-700"
          key={`${i.label}-${n}`}
        >
          <Text className="text-neutral-900 dark:text-white">
            {i.label} → {i.brand || 'unknown brand'} → {i.parentCompany || 'no listed parent'}
          </Text>
          <Text className="text-sm text-neutral-700 dark:text-neutral-300">{skipReason(i)}</Text>
        </View>
      ))}

      <CoinGeckoAttribution />
      {message ? <Text className="text-red-600">{message}</Text> : null}
      <Text className="text-lg font-semibold text-neutral-900 dark:text-white">Total {usd(total)}</Text>
      <Button
        isDisabled={phase === 'working' || chosen.length === 0 || verdicts.isPending}
        onPress={() => void buy()}
        size="lg"
      >
        <Button.Label>
          {phase === 'working' ? 'Working…' : practice ? 'Sign practice basket' : 'Buy basket'}
        </Button.Label>
      </Button>
    </ShellUiPage>
  )
}
