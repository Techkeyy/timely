import { useLedgeWallet } from '@/features/wallet/data-access/use-ledge-wallet'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Pressable, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { buildBasket, getVerdicts, type IdentifiedItem, type Verdict } from '@/features/ledge/api'
import { pickInputMint, pollSignatures, toBase58, type TxOutcome } from '@/features/ledge/buy'
import { AMOUNTS_USD, solscanTx } from '@/features/ledge/config'
import { decodeSwapTransaction } from '@/features/ledge/decode-swap-transaction'
import { $scanItems } from '@/features/ledge/scan-store'
import { addPurchases } from '@/features/ledge/storage'
import {
  Action,
  CoinGeckoAttribution,
  DetailRow,
  LinkText,
  Notice,
  Panel,
  Perforation,
  ReceiptPaper,
  ReceiptRow,
  Stamp,
  Tick,
  Txt,
  usd,
  type StampTone,
} from '@/features/ledge/ui'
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

export function LedgeFeatureBasket() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const items = useStore($scanItems)
  const { account, getTransactionSigner, signAndSendTransactions } = useLedgeWallet()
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
  const [stage, setStage] = useState<'building' | 'signing' | 'confirming'>('building')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [message, setMessage] = useState<string | null>(null)
  const [results, setResults] = useState<Result[]>([])
  const [refused, setRefused] = useState<{ mint: string; reason: string }[]>([])

  const isSelected = (l: Line) => verdictOf(l) != null && verdictOf(l)?.verdict !== 'refuse' && !unticked[l.mint]
  const chosen = lines.filter(isSelected).map((l) => ({ line: l, usd: amounts[l.mint] ?? 1 }))
  const total = chosen.reduce((s, c) => s + c.usd, 0)

  async function buy() {
    if (!account) return setMessage('Connect a wallet on Your ledge first.')
    setPhase('working')
    setStage('building')
    setMessage(null)
    setResults([])
    setRefused([])
    try {
      if (practice) {
        const text = `Ledge practice: ${chosen.map((c) => `${c.line.symbol} $${c.usd}`).join(', ')}`
        setStage('signing')
        const signature = await executeWalletSignAndSendTransaction({ account, client, getTransactionSigner, text })
        setStage('confirming')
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
      setStage('signing')
      const sigBytes = await signAndSendTransactions(
        basket.txs.map((t) => decodeSwapTransaction(t.swapTransaction)),
        slot,
      )

      setStage('confirming')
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

  const today = new Date().toLocaleDateString()
  const modeNote = practice ? 'Practice: no real purchase.' : null

  if (phase === 'done' || results.length > 0) {
    const confirmed = results.filter((r) => r.outcome.state === 'confirmed')
    const confirmedTotal = confirmed.reduce((s, r) => s + r.usd, 0)
    const title =
      results.length === 0
        ? 'Nothing bought'
        : confirmed.length === results.length
          ? practice
            ? 'Practice signed'
            : 'Basket bought'
          : confirmed.length === 0
            ? practice
              ? 'Practice not confirmed'
              : 'Nothing bought'
            : 'Partly bought'
    return (
      <ShellUiPage contentClassName="gap-6" contentContainerClassName="px-5 pb-12 pt-4">
        <View className="gap-2">
          <Txt accessibilityRole="header" role="display">
            {title}
          </Txt>
          <Txt role="muted">
            {results.length > 0
              ? `${confirmed.length} of ${results.length} confirmed on Solana${practice ? ' (devnet)' : ''}.`
              : 'No transactions were sent.'}
            {modeNote ? ` ${modeNote}` : ''}
          </Txt>
        </View>
        {message ? <Notice>{message}</Notice> : null}

        {results.length > 0 || refused.length > 0 ? (
          <ReceiptPaper>
            <ReceiptHeader date={today} subtitle={practice ? 'Practice' : 'Purchase'} />
            {results.map((r) => (
              <View className="gap-1 py-2" key={r.outcome.signature}>
                <ReceiptRow amount={usd(r.usd)} label={r.symbol} />
                <View className="flex-row items-center justify-between gap-3">
                  <Stamp
                    label={
                      r.outcome.state === 'confirmed' ? 'BOUGHT' : r.outcome.state === 'pending' ? 'PENDING' : 'FAILED'
                    }
                    tone={
                      r.outcome.state === 'confirmed' ? 'bought' : r.outcome.state === 'pending' ? 'wait' : 'failed'
                    }
                  />
                  <LinkText url={solscanTx(r.outcome.signature, practice)}>View on Solscan</LinkText>
                </View>
                {r.outcome.state === 'failed' ? (
                  <Text className="font-body text-[15px] leading-5 text-danger">Failed: {r.outcome.error}</Text>
                ) : null}
                {r.outcome.state === 'pending' ? (
                  <Text className="font-body text-[15px] leading-5 text-paper-muted">
                    Sent, not confirmed yet. It may still land: check Solscan.
                  </Text>
                ) : null}
              </View>
            ))}
            {refused.map((r) => (
              <View className="gap-1 py-2" key={r.mint}>
                <ReceiptRow amount="not sent" label={lines.find((l) => l.mint === r.mint)?.symbol ?? r.mint} />
                <Stamp label="REFUSED" tone="refuse" />
                <Text className="font-body text-[15px] leading-5 text-paper-muted">{r.reason}</Text>
              </View>
            ))}
            <Perforation />
            <Totals count={confirmed.length} label="Bought" total={confirmedTotal} />
          </ReceiptPaper>
        ) : null}

        <Action label="Back to Your ledge" onPress={() => router.dismissTo('/')} />
      </ShellUiPage>
    )
  }

  const working = phase === 'working'
  const stageText =
    stage === 'building'
      ? practice
        ? 'Preparing the practice message…'
        : 'Preparing your swaps…'
      : stage === 'signing'
        ? 'Waiting for your wallet. Review and approve there.'
        : 'Confirming on Solana…'
  const buttonLabel = working
    ? stage === 'building'
      ? 'Preparing…'
      : stage === 'signing'
        ? 'Waiting for wallet…'
        : 'Confirming…'
    : verdicts.isPending && lines.length > 0
      ? 'Checking liquidity…'
      : chosen.length === 0
        ? 'Choose at least one name'
        : practice
          ? `Practice sign · ${usd(total)}`
          : `Buy basket · ${usd(total)}`

  return (
    <View className="flex-1 bg-background">
      <ShellUiPage contentClassName="gap-6" contentContainerClassName="px-5 pb-6 pt-4">
        <View className="gap-2">
          <Txt accessibilityRole="header" role="display">
            Your basket
          </Txt>
          <Txt role="muted">
            {modeNote ? `${modeNote} ` : ''}Untick a name to leave it out. Tap a line for details and to change its
            amount.
          </Txt>
        </View>

        {items.length === 0 ? <Notice>Nothing was identified in that photo. Go back and try again.</Notice> : null}
        {verdicts.isError ? (
          <View className="gap-3">
            <Notice tone="error">Could not check liquidity: {formatError(verdicts.error)}</Notice>
            <Action label="Try again" onPress={() => void verdicts.refetch()} variant="secondary" />
          </View>
        ) : null}

        {lines.length > 0 ? (
          <ReceiptPaper>
            <ReceiptHeader
              date={today}
              subtitle={verdicts.isPending ? 'Checking liquidity…' : `${chosen.length} of ${lines.length} names`}
            />
            {lines.map((l, i) => {
              const v = verdictOf(l)
              return (
                <LineRow
                  amount={amounts[l.mint] ?? 1}
                  expanded={!!expanded[l.mint]}
                  isLast={i === lines.length - 1}
                  key={l.mint}
                  line={l}
                  onAmount={(a) => setAmounts({ ...amounts, [l.mint]: a })}
                  onExpand={() => setExpanded({ ...expanded, [l.mint]: !expanded[l.mint] })}
                  onTick={() => setUnticked({ ...unticked, [l.mint]: isSelected(l) })}
                  selected={isSelected(l)}
                  verdict={v}
                />
              )
            })}
            <Perforation />
            <Totals count={chosen.length} label="Total" total={total} />
            <View className="pb-2 pt-1">
              <CoinGeckoAttribution asOf={verdicts.data?.[0]?.asOf} onPaper />
            </View>
          </ReceiptPaper>
        ) : null}

        {skipped.length > 0 ? (
          <View className="gap-2">
            <Txt role="title">Not on Solana</Txt>
            <Txt role="caption">Found in your photo, but they cannot go in this basket.</Txt>
            <Panel className="gap-0 p-0">
              {skipped.map((i, n) => (
                <View
                  className={`gap-1 px-4 py-3 ${n < skipped.length - 1 ? 'border-b border-border' : ''}`}
                  key={`${i.label}-${n}`}
                >
                  <Txt role="strong">{i.label}</Txt>
                  <Txt className="text-[15px] leading-[22px]" role="muted">
                    {i.brand || 'Unknown brand'} · {i.parentCompany || 'No listed parent'}
                  </Txt>
                  <Txt className="text-[15px] leading-[22px]" role="caption">
                    {skipReason(i)}
                  </Txt>
                </View>
              ))}
            </Panel>
          </View>
        ) : null}
      </ShellUiPage>

      <View className="gap-3 border-t border-border bg-background px-5 pb-4 pt-3">
        {working ? <Notice>{stageText}</Notice> : null}
        {message ? <Notice tone="error">{message}</Notice> : null}
        {!account && !message && !working ? <Notice>Connect a wallet on Your ledge to buy.</Notice> : null}
        <Action
          busy={working || (verdicts.isPending && lines.length > 0)}
          disabled={chosen.length === 0}
          label={buttonLabel}
          onPress={() => void buy()}
        />
      </View>
    </View>
  )
}

function ReceiptHeader({ date, subtitle }: { date: string; subtitle: string }) {
  return (
    <View className="gap-1 pb-1 pt-2">
      <View className="flex-row items-baseline justify-between">
        <Text className="font-display text-2xl leading-8 text-paper-foreground">Ledge</Text>
        <Text className="font-mono text-sm text-paper-muted">{date}</Text>
      </View>
      <Text className="font-mono text-sm text-paper-muted">{subtitle}</Text>
      <Perforation />
    </View>
  )
}

function Totals({ count, label, total }: { count: number; label: string; total: number }) {
  return (
    <View className="gap-1 pb-1">
      <View className="h-px bg-paper-line" />
      <View className="h-px bg-paper-line" />
      <View className="pt-2">
        <ReceiptRow
          amount={usd(total)}
          amountClassName="font-mono-bold text-xl leading-7"
          label={label}
          labelClassName="font-mono-bold text-base"
        />
      </View>
      <Text className="font-mono text-sm text-paper-muted">
        {count} {count === 1 ? 'name' : 'names'}
      </Text>
    </View>
  )
}

const VERDICT_STAMP: Record<Verdict['verdict'], { label: string; tone: StampTone }> = {
  ok: { label: 'OK', tone: 'ok' },
  refuse: { label: 'REFUSED', tone: 'refuse' },
  thin: { label: 'THIN', tone: 'thin' },
}

function LineRow({
  amount,
  expanded,
  isLast,
  line,
  onAmount,
  onExpand,
  onTick,
  selected,
  verdict,
}: {
  amount: number
  expanded: boolean
  isLast: boolean
  line: Line
  onAmount: (a: number) => void
  onExpand: () => void
  onTick: () => void
  selected: boolean
  verdict: Verdict | undefined
}) {
  const [muted] = useCSSVariable(['--color-paper-muted'])
  const refuse = verdict?.verdict === 'refuse'
  const stamp = verdict ? VERDICT_STAMP[verdict.verdict] : null
  return (
    <View className={isLast ? '' : 'border-b border-paper-line/30'}>
      <View className="flex-row items-start">
        <Tick
          checked={selected}
          disabled={refuse || !verdict}
          label={`Include ${line.company}`}
          onPaper
          onPress={onTick}
        />
        <Pressable
          accessibilityHint="Shows liquidity, volume and issuer details"
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          className="min-h-12 flex-1 justify-center gap-1 py-2"
          onPress={onExpand}
        >
          <ReceiptRow
            amount={selected ? usd(amount) : '$0.00'}
            amountClassName={selected ? '' : 'text-paper-muted'}
            label={line.company}
          />
          <View className="flex-row items-center justify-between gap-2">
            <Text className="shrink font-mono text-sm leading-5 text-paper-muted" numberOfLines={2}>
              {line.symbol} · {line.labels.join(', ')}
            </Text>
            <View className="flex-row items-center gap-2">
              {stamp ? <Stamp label={stamp.label} tone={stamp.tone} /> : <Stamp label="CHECKING" tone="wait" />}
              <Ionicons color={String(muted)} name={expanded ? 'chevron-up' : 'chevron-down'} size={16} />
            </View>
          </View>
        </Pressable>
      </View>

      {expanded ? (
        <View className="gap-1 pb-3 pl-12">
          {verdict ? (
            <>
              <DetailRow label="Price" value={usd(verdict.priceUsd, 4)} />
              <DetailRow label="Solana pool liquidity" value={usd(verdict.solana.liquidityUsd, 0)} />
              <DetailRow label="24h volume" value={usd(verdict.solana.volume24hUsd, 0)} />
              <DetailRow label="Weekend move" value={pct(verdict.weekendMove.pctSinceLastUsClose)} />
              <DetailRow label="Premium vs real share" value={pct(verdict.premiumPct)} />
              {verdict.reference ? (
                <DetailRow
                  label={`Real share ${verdict.reference.ticker} (${verdict.reference.marketState})`}
                  value={usd(verdict.reference.priceUsd)}
                />
              ) : null}
              <DetailRow label="Issuer controls" value={issuerText(verdict.issuerControls).replace('Issuer ', '')} />
              {verdict.reasons.map((r) => (
                <Text className="font-body text-[15px] leading-5 text-paper-muted" key={r}>
                  {r}
                </Text>
              ))}
            </>
          ) : (
            <Text className="font-body text-[15px] leading-5 text-paper-muted">Checking liquidity…</Text>
          )}
          {selected ? (
            <View accessibilityLabel="Amount in dollars" className="flex-row gap-2 pt-2">
              {AMOUNTS_USD.map((a) => (
                <Pressable
                  accessibilityLabel={`$${a}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: amount === a }}
                  className={`h-12 min-w-16 items-center justify-center rounded-lg border ${amount === a ? 'border-accent bg-accent' : 'border-paper-line'}`}
                  key={a}
                  onPress={() => onAmount(a)}
                >
                  <Text
                    className={`font-mono-medium text-base ${amount === a ? 'text-accent-foreground' : 'text-paper-foreground'}`}
                  >
                    ${a}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}
