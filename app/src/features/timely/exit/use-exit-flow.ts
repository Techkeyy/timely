import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'

import { Hodl } from '../../../../modules/hodl-lock'
import { fetchBag, type Holding } from '@/features/timely/api'
import {
  EXIT_MAX_MINTS,
  type ExitQuote,
  type ExitTx,
  explainExitError,
  fetchExitQuote,
  QUOTE_TTL_MS,
  USDC_MINT,
} from '@/features/timely/exit/exit-api'
import {
  explainWalletFailure,
  pollSignatures,
  signAndSendExit,
  type TxOutcome,
  type WalletFailure,
} from '@/features/timely/exit/exit-sign'
import { shortAddress } from '@/features/timely/format'
import { useTimelyWallet } from '@/features/wallet/data-access/use-timely-wallet'

export type ExitPhase = 'pick' | 'quoting' | 'review' | 'refreshing' | 'signing' | 'confirming' | 'done'

export interface ExitResultLine {
  tx: ExitTx
  outcome: TxOutcome
}

const MIN_USD = 0.5

/** Swappable holdings: not USDC, worth $0.50 or more, by value. */
export const exitCandidates = (holdings: Holding[]) =>
  holdings.filter((h) => h.mint !== USDC_MINT && h.usd >= MIN_USD).sort((a, b) => b.usd - a.usd)

/** True when a fresh quote matches the one the user reviewed closely enough to sign without another look. */
function sameQuote(a: ExitQuote, b: ExitQuote) {
  if (a.txs.length !== b.txs.length) return false
  return a.txs.every((t) => {
    const u = b.txs.find((x) => x.mint === t.mint)
    if (!u) return false
    const drift = t.expectedUsdcOut > 0 ? Math.abs(u.expectedUsdcOut - t.expectedUsdcOut) / t.expectedUsdcOut : 1
    return drift <= 0.01
  })
}

export function useExitFlow(owner: string | null) {
  const wallet = useTimelyWallet()
  const queryClient = useQueryClient()

  const bagQuery = useQuery({
    enabled: !!owner,
    queryFn: () => fetchBag(owner as string),
    queryKey: ['exit-bag', owner],
    retry: 1,
    staleTime: 0,
  })
  const candidates = useMemo(() => exitCandidates(bagQuery.data?.holdings ?? []), [bagQuery.data])

  // null = the default selection (the largest five); a Set once the user changes anything.
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const selected = useMemo(
    () => picked ?? new Set(candidates.slice(0, EXIT_MAX_MINTS).map((c) => c.mint)),
    [picked, candidates],
  )
  const selectedRows = candidates.filter((c) => selected.has(c.mint))
  const selectedUsd = selectedRows.reduce((s, c) => s + c.usd, 0)

  const [phase, setPhase] = useState<ExitPhase>('pick')
  const [quote, setQuote] = useState<ExitQuote | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [failure, setFailure] = useState<WalletFailure | null>(null)
  const [results, setResults] = useState<ExitResultLine[]>([])
  const quotedMints = useRef<string[]>([])

  const toggle = (mint: string) => {
    const next = new Set(selected)
    if (next.has(mint)) next.delete(mint)
    else if (next.size < EXIT_MAX_MINTS) next.add(mint)
    setPicked(next)
  }

  const review = async () => {
    if (!owner || selected.size === 0) return
    setError(null)
    setNotice(null)
    setFailure(null)
    setPhase('quoting')
    try {
      const mints = selectedRows.map((c) => c.mint)
      quotedMints.current = mints
      setQuote(await fetchExitQuote(owner, mints))
      setPhase('review')
    } catch (e) {
      setError(explainExitError(e))
      setPhase('pick')
    }
  }

  const sign = async () => {
    if (!owner || !quote || quote.txs.length === 0) return
    setError(null)
    setNotice(null)
    setFailure(null)
    let current = quote

    // Quotes go stale (price and blockhash). Re-request if the user lingered.
    if (Date.now() - quote.quotedAt > QUOTE_TTL_MS) {
      setPhase('refreshing')
      try {
        const fresh = await fetchExitQuote(owner, quotedMints.current)
        setQuote(fresh)
        if (!sameQuote(quote, fresh)) {
          setNotice(
            fresh.txs.length === 0
              ? 'Prices moved while you were reviewing, and nothing can be swapped now.'
              : 'Prices moved while you were reviewing. This is the updated quote. Check it, then sign.',
          )
          setPhase('review')
          return
        }
        current = fresh
      } catch (e) {
        setError(explainExitError(e))
        setPhase('review')
        return
      }
    }

    setPhase('signing')
    let signatures: string[]
    try {
      signatures = await signAndSendExit({
        chain: wallet.chain,
        identity: wallet.identity,
        owner,
        store: wallet.store,
        txs: current.txs.map((t) => t.tx),
      })
    } catch (e) {
      setFailure(explainWalletFailure(e, shortAddress))
      // The quote's blockhash may be near expiry after a wallet round-trip; force a refresh next time.
      setQuote({ ...current, quotedAt: 0 })
      setPhase('review')
      return
    }

    setPhase('confirming')
    const lines = current.txs.slice(0, signatures.length)
    setResults(lines.map((tx, i) => ({ outcome: { signature: signatures[i], state: 'pending' }, tx })))
    const outcomes = await pollSignatures(signatures)
    setResults(lines.map((tx, i) => ({ outcome: outcomes[i], tx })))
    setPhase('done')
    // Refresh the bag here and for the native watcher.
    void queryClient.invalidateQueries({ queryKey: ['exit-bag'] })
    Hodl?.refreshNow().catch(() => false)
  }

  const back = () => {
    setError(null)
    setNotice(null)
    setFailure(null)
    setQuote(null)
    setPhase('pick')
  }

  return {
    back,
    bagQuery,
    candidates,
    error,
    failure,
    notice,
    phase,
    quote,
    results,
    review,
    selected,
    selectedUsd,
    sign,
    toggle,
  }
}
