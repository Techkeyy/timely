import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { cn } from 'heroui-native/utils'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import { Hodl } from '../../../../modules/hodl-lock'
import { explainError, type Holding } from '@/features/timely/api'
import { EXIT_MAX_MINTS, explainRefusal, SOL_MINT, USDC_MINT } from '@/features/timely/exit/exit-api'
import { type ExitResultLine, useExitFlow } from '@/features/timely/exit/use-exit-flow'
import { shortAddress, signedPct, usd } from '@/features/timely/format'
import { SeekerWalletTag } from '@/features/timely/seeker/seeker-wallet-tag'
import {
  Action,
  CoinGeckoAttribution,
  Eyebrow,
  Loading,
  Notice,
  openUrl,
  Panel,
  StepScreen,
  Txt,
} from '@/features/timely/ui'
import { isWalletCancel, useConnectAndSignIn } from '@/features/timely/use-connect'
import { useTimelyState } from '@/features/timely/use-timely-state'
import { useTimelyWallet } from '@/features/wallet/data-access/use-timely-wallet'
import { formatError } from '@/features/wallet/util/format-error'

const INTRO = 'Swap the coins you pick into USDC, a dollar stablecoin, in your own wallet.'

/** Token amounts: fewer decimals as the number grows; never scientific notation. */
export function amountText(n: number) {
  if (!Number.isFinite(n)) return '—'
  const digits = n >= 1000 ? 2 : n >= 1 ? 4 : 6
  return n.toLocaleString('en-US', { maximumFractionDigits: digits })
}

const usdcText = (n: number) =>
  `${n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })} USDC`

export function ExitFeature() {
  const router = useRouter()
  const { account, chain } = useTimelyWallet()
  const { state } = useTimelyState()
  const owner = account ? String(account.address) : (state?.owner ?? null)

  const goHome = () => (router.canGoBack() ? router.back() : router.replace('/home'))

  if (!owner) return <NoWallet onBack={goHome} />
  if (chain && chain !== 'solana:mainnet') {
    return (
      <StepScreen footer={<Action label="Back" onPress={goHome} variant="secondary" />} step={null} topInset={false}>
        <Header />
        <Notice tone="error">Timely is set to a test network, so it can’t swap real coins. Nothing was sent.</Notice>
      </StepScreen>
    )
  }
  return <ExitFlow onDone={goHome} owner={owner} />
}

function Header({ eyebrow, title = 'Move to USDC' }: { eyebrow?: string; title?: string }) {
  return (
    <View className="gap-3 pt-2">
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <Txt accessibilityRole="header" role="display">
        {title}
      </Txt>
    </View>
  )
}

function NoWallet({ onBack }: { onBack: () => void }) {
  const connectAndSignIn = useConnectAndSignIn()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const connect = async () => {
    setBusy(true)
    setError(null)
    try {
      const addr = await connectAndSignIn()
      if (Hodl && Hodl.getState().owner !== addr) Hodl.setOwner(addr)
    } catch (e) {
      setError(isWalletCancel(e) ? 'The wallet closed before you approved.' : `Couldn’t connect: ${formatError(e)}`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <StepScreen
      footer={
        <>
          <Action busy={busy} label="Connect wallet" onPress={() => void connect()} />
          <Action label="Not now" onPress={onBack} variant="quiet" />
        </>
      }
      step={null}
      topInset={false}
    >
      <Header />
      <Txt role="muted">{INTRO}</Txt>
      <Panel>
        <Txt role="strong">No wallet connected</Txt>
        <Txt role="body">
          Connect the wallet that holds your coins. Timely reads what it holds and builds the swaps. You approve them in
          your wallet, and nothing moves without that.
        </Txt>
      </Panel>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </StepScreen>
  )
}

function ExitFlow({ onDone, owner }: { onDone: () => void; owner: string }) {
  const flow = useExitFlow(owner)
  const { phase } = flow
  if (phase === 'confirming' || phase === 'done') return <ResultView flow={flow} onDone={onDone} />
  if (phase === 'review' || phase === 'refreshing' || phase === 'signing') return <ReviewView flow={flow} />
  return <PickView flow={flow} owner={owner} />
}

type Flow = ReturnType<typeof useExitFlow>

// ---------- a) pick ----------

function PickView({ flow, owner }: { flow: Flow; owner: string }) {
  const { bagQuery, candidates, selected, selectedUsd } = flow
  const bag = bagQuery.data
  const usdcHeld = bag?.holdings.find((h) => h.mint === USDC_MINT)
  const loading = bagQuery.isPending
  const failed = !bag && bagQuery.isError

  return (
    <StepScreen
      footer={
        <>
          {flow.error ? <Notice tone="error">{flow.error}</Notice> : null}
          {candidates.length > 0 ? (
            <Action
              busy={flow.phase === 'quoting'}
              disabled={selected.size === 0}
              label={flow.phase === 'quoting' ? 'Asking Jupiter for quotes…' : 'Review'}
              onPress={() => void flow.review()}
            />
          ) : null}
        </>
      }
      onRefresh={() => void bagQuery.refetch()}
      refreshing={bagQuery.isRefetching}
      step={null}
      topInset={false}
    >
      <Header />
      <View className="gap-3">
        <Txt role="muted">{INTRO}</Txt>
        <SeekerWalletTag address={owner} prefix="From" />
      </View>

      {loading ? <Loading label="Reading your wallet…" /> : null}
      {failed ? (
        <Notice action={{ label: 'Try again', onPress: () => void bagQuery.refetch() }} tone="error">
          {explainError(bagQuery.error)}
        </Notice>
      ) : null}

      {bag && candidates.length === 0 ? (
        <Panel>
          <Txt role="strong">Nothing to move</Txt>
          <Txt role="body">
            {usdcHeld
              ? `This wallet holds ${usd(usdcHeld.usd)} in USDC and no other coin worth $0.50 or more.`
              : 'This wallet has no coin worth $0.50 or more to swap.'}
          </Txt>
        </Panel>
      ) : null}

      {bag && candidates.length > 0 ? (
        <View className="gap-3">
          <View className="flex-row items-baseline justify-between">
            <Eyebrow>Pick coins</Eyebrow>
            <Eyebrow>Value · 24h</Eyebrow>
          </View>
          <View>
            {candidates.map((h) => (
              <PickRow
                atLimit={selected.size >= EXIT_MAX_MINTS}
                checked={selected.has(h.mint)}
                holding={h}
                key={h.mint}
                onPress={() => flow.toggle(h.mint)}
              />
            ))}
          </View>
          {candidates.length > EXIT_MAX_MINTS ? (
            <Txt role="caption">Up to {EXIT_MAX_MINTS} coins at a time. Untick one to pick another.</Txt>
          ) : null}
          <View className="flex-row items-baseline justify-between border-t border-border pt-3">
            <Txt role="strong">{selected.size} selected</Txt>
            <Text className="font-mono-medium text-lg text-foreground">{usd(selectedUsd)}</Text>
          </View>
          {usdcHeld ? <Txt role="caption">Already in USDC: {usd(usdcHeld.usd)}.</Txt> : null}
          <Txt role="caption">Each coin you pick is swapped in full. SOL keeps 0.02 for network fees.</Txt>
        </View>
      ) : null}

      {bag ? <CoinGeckoAttribution asOf={bag.asOf} /> : null}
    </StepScreen>
  )
}

function PickRow({
  atLimit,
  checked,
  holding: h,
  onPress,
}: {
  atLimit: boolean
  checked: boolean
  holding: Holding
  onPress: () => void
}) {
  const [fg, muted] = useCSSVariable(['--color-foreground', '--color-muted'])
  const disabled = !checked && atLimit
  return (
    <Pressable
      accessibilityLabel={`${h.symbol}, ${amountText(h.amount)}, ${usd(h.usd)}${h.change24hPct != null ? `, ${signedPct(h.change24hPct)} in 24 hours` : ''}`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      className={cn('min-h-16 flex-row items-center gap-3 border-t border-border py-2', disabled && 'opacity-40')}
      disabled={disabled}
      onPress={onPress}
    >
      <Ionicons color={String(checked ? fg : muted)} name={checked ? 'checkbox' : 'square-outline'} size={24} />
      <View className="flex-1">
        <Text className="font-mono-medium text-base text-foreground" numberOfLines={1}>
          {h.symbol}
        </Text>
        <Text className="font-mono text-sm text-muted" numberOfLines={1}>
          {amountText(h.amount)} {h.symbol}
        </Text>
      </View>
      <Text className="font-mono-medium text-base text-foreground">{usd(h.usd)}</Text>
      <Text className="w-16 text-right font-mono text-sm text-muted">
        {h.change24hPct != null ? signedPct(h.change24hPct) : '—'}
      </Text>
    </Pressable>
  )
}

// ---------- b) review, c) sign ----------

function ReviewView({ flow }: { flow: Flow }) {
  const { candidates, failure, phase, quote } = flow
  if (!quote) return null
  const symbolOf = (mint: string, fallback?: string) =>
    fallback || candidates.find((c) => c.mint === mint)?.symbol || shortAddress(mint)
  const total = quote.txs.reduce((s, t) => s + t.expectedUsdcOut, 0)
  const hasSol = quote.txs.some((t) => t.mint === SOL_MINT)
  const nothing = quote.txs.length === 0
  const working = phase === 'refreshing' || phase === 'signing'

  return (
    <StepScreen
      footer={
        <>
          {phase === 'signing' ? (
            <Txt role="caption">In your wallet: approve the connection, then the swaps.</Txt>
          ) : null}
          {nothing ? (
            <Action label="Back" onPress={flow.back} />
          ) : (
            <>
              <Action
                busy={working}
                label={
                  phase === 'refreshing'
                    ? 'Getting a fresh quote…'
                    : phase === 'signing'
                      ? 'Waiting for your wallet…'
                      : 'Sign in wallet'
                }
                onPress={() => void flow.sign()}
              />
              <Action disabled={working} label="Back" onPress={flow.back} variant="quiet" />
            </>
          )}
        </>
      }
      step={null}
      topInset={false}
    >
      <Header eyebrow="Review" title={nothing ? 'Nothing can be swapped' : `About ${usdcText(total)}`} />
      {!nothing ? (
        <Txt role="muted">
          What you should receive if prices hold. Your wallet shows the final numbers before you approve.
        </Txt>
      ) : null}

      {flow.notice ? <Notice>{flow.notice}</Notice> : null}
      {failure ? <Notice tone={failure.kind === 'rejected' ? 'plain' : 'error'}>{failure.message}</Notice> : null}
      {flow.error ? <Notice tone="error">{flow.error}</Notice> : null}

      {quote.txs.length > 0 ? (
        <View>
          {quote.txs.map((t) => (
            <View
              accessibilityLabel={`${symbolOf(t.mint, t.symbol)}: swap ${amountText(t.inAmountUi)} for about ${usdcText(t.expectedUsdcOut)}, price impact ${t.priceImpactPct.toFixed(2)} percent`}
              accessible
              className="gap-1 border-t border-border py-3"
              key={t.mint}
            >
              <View className="flex-row items-baseline justify-between gap-3">
                <Text className="font-mono-medium text-base text-foreground">{symbolOf(t.mint, t.symbol)}</Text>
                <Text className="font-mono-medium text-base text-foreground">≈ {usdcText(t.expectedUsdcOut)}</Text>
              </View>
              <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
                <Text className="shrink font-mono text-sm text-muted">
                  {amountText(t.inAmountUi)} {symbolOf(t.mint, t.symbol)}
                  {t.mint === SOL_MINT ? ' (all but 0.02)' : ' (all)'}
                </Text>
                <Text className="font-mono text-sm text-muted">impact {t.priceImpactPct.toFixed(2)}%</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {quote.refusals.length > 0 ? (
        <Panel>
          <Txt role="strong">Left out</Txt>
          {quote.refusals.map((r) => (
            <View className="gap-0.5" key={r.mint}>
              <Text className="font-mono-medium text-base text-foreground">{symbolOf(r.mint)}</Text>
              <Txt role="caption">{explainRefusal(r.reason)}</Txt>
            </View>
          ))}
        </Panel>
      ) : null}

      <View className="gap-1">
        {hasSol ? <Txt role="caption">SOL keeps 0.02 for network fees.</Txt> : null}
        <Txt role="caption">Jupiter finds the route · you sign in your wallet.</Txt>
        <Txt role="caption">
          {quote.quotedAt > 0
            ? `Quoted at ${new Date(quote.quotedAt).toLocaleTimeString([], { hour12: false })}. After 30 s, Timely gets a fresh quote before you sign.`
            : 'Timely gets a fresh quote before you sign.'}
        </Txt>
      </View>
    </StepScreen>
  )
}

// ---------- d) result ----------

function ResultView({ flow, onDone }: { flow: Flow; onDone: () => void }) {
  const { phase, results } = flow
  const confirming = phase === 'confirming'
  const count = (s: string) => results.filter((r) => r.outcome.state === s).length
  const confirmed = count('confirmed')
  const pending = count('pending')
  const failed = count('failed')
  const title = confirming
    ? 'Sent to the network'
    : confirmed === results.length
      ? 'Moved to USDC'
      : failed === results.length
        ? 'The swaps didn’t go through'
        : pending > 0
          ? 'Sent, still confirming'
          : 'Partly done'

  return (
    <StepScreen footer={<Action disabled={confirming} label="Done" onPress={onDone} />} step={null} topInset={false}>
      <Header eyebrow="Result" title={title} />
      {confirming ? <Loading label="Waiting for the network to confirm. This can take up to a minute." /> : null}

      <View>
        {results.map((r) => (
          <ResultRow confirming={confirming} key={r.outcome.signature} line={r} />
        ))}
      </View>

      {!confirming && pending > 0 ? (
        <Notice>
          Pending means the network hasn’t confirmed it yet. It may still go through. Check Solscan in a minute before
          trying again.
        </Notice>
      ) : null}
      {!confirming && failed > 0 ? (
        <Txt role="caption">A failed swap didn’t move that coin. Only the small network fee was used.</Txt>
      ) : null}
      {!confirming ? <Txt role="caption">Your bag is being refreshed.</Txt> : null}
    </StepScreen>
  )
}

function ResultRow({ confirming, line }: { confirming: boolean; line: ExitResultLine }) {
  const { outcome, tx } = line
  const state = confirming ? 'sending' : outcome.state
  const label =
    state === 'confirmed' ? 'Confirmed' : state === 'failed' ? 'Failed' : state === 'pending' ? 'Pending' : 'Sending'
  return (
    <View className="gap-1 border-t border-border py-3">
      <View className="flex-row items-baseline justify-between gap-3">
        <Text className="font-mono-medium text-base text-foreground">{tx.symbol || shortAddress(tx.mint)}</Text>
        <Text
          className={cn(
            'font-mono text-xs uppercase tracking-[1.5px]',
            state === 'confirmed' ? 'text-accent' : state === 'failed' ? 'text-danger' : 'text-muted',
          )}
        >
          {label}
        </Text>
      </View>
      <Text className="font-mono text-sm text-muted">
        {amountText(tx.inAmountUi)} → ≈ {usdcText(tx.expectedUsdcOut)}
      </Text>
      <Pressable
        accessibilityRole="link"
        className="min-h-11 justify-center self-start"
        onPress={() => openUrl(`https://solscan.io/tx/${outcome.signature}`)}
      >
        <Text className="font-body-medium text-[15px] text-foreground underline">View on Solscan</Text>
      </Pressable>
    </View>
  )
}
