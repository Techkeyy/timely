import { ApiError } from '@/features/timely/api'
import { PROXY_URL } from '@/features/timely/config'

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
/** The proxy accepts 1–5 mints per request (EXIT_MAX_MINTS). */
export const EXIT_MAX_MINTS = 5
/** Quotes older than this are re-requested before signing. */
export const QUOTE_TTL_MS = 30_000

/** One unsigned swap from the proxy (proxy/lib/exit.ts ExitTx). Numbers may arrive as strings; normalize. */
export interface ExitTx {
  mint: string
  symbol?: string
  inAmountUi: number
  expectedUsdcOut: number
  priceImpactPct: number
  /** Unsigned base64 v0 transaction; the owner is the fee payer and only signer. */
  tx: string
}

export interface ExitRefusal {
  mint: string
  reason: string
}

export interface ExitQuote {
  txs: ExitTx[]
  refusals: ExitRefusal[]
  /** Local time the quote arrived (ms). */
  quotedAt: number
}

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : 0
}

/** POST /api/exit: unsigned Jupiter swaps (holding → USDC) for the full balance of each chosen mint. */
export async function fetchExitQuote(owner: string, mints: string[], timeoutMs = 25_000): Promise<ExitQuote> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${PROXY_URL}/api/exit?src=timely-app`, {
      body: JSON.stringify({ mints, owner }),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
      signal: controller.signal,
    })
    if (!res.ok) {
      let detail = ''
      try {
        const body = (await res.json()) as { error?: string; detail?: string }
        detail = [body.error, body.detail].filter(Boolean).join(': ')
      } catch {
        // not JSON
      }
      throw new ApiError(detail || `HTTP ${res.status}`, res.status)
    }
    const body = (await res.json()) as { txs?: unknown[]; refusals?: unknown[] }
    const txs = (Array.isArray(body.txs) ? body.txs : []).flatMap((raw): ExitTx[] => {
      const t = raw as Record<string, unknown>
      if (typeof t?.tx !== 'string' || typeof t.mint !== 'string') return []
      return [
        {
          expectedUsdcOut: num(t.expectedUsdcOut),
          inAmountUi: num(t.inAmountUi),
          mint: t.mint,
          priceImpactPct: num(t.priceImpactPct),
          symbol: typeof t.symbol === 'string' ? t.symbol : undefined,
          tx: t.tx,
        },
      ]
    })
    const refusals = (Array.isArray(body.refusals) ? body.refusals : []).flatMap((raw): ExitRefusal[] => {
      const r = raw as Record<string, unknown>
      return typeof r?.mint === 'string' ? [{ mint: r.mint, reason: String(r.reason ?? '') }] : []
    })
    return { quotedAt: Date.now(), refusals, txs }
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError('offline', 0)
  } finally {
    clearTimeout(timer)
  }
}

/** Plain words for a proxy refusal code (proxy/lib/exit.ts, proxy/lib/basket.ts impactRefusal). */
export function explainRefusal(reason: string): string {
  if (reason === 'not_held') return 'This wallet no longer holds it.'
  if (reason === 'sol_balance_below_0.02_reserve')
    return 'Less than 0.02 SOL is left, and that much stays for network fees.'
  if (reason === 'price_impact_unknown')
    return 'Jupiter could not tell how much the price would slip, so it was left out.'
  const impact = /^price_impact_([\d.]+)pct_exceeds_([\d.]+)pct$/.exec(reason)
  if (impact)
    return `Swapping it would move the price by about ${Number(impact[1]).toFixed(1)}%, more than the ${Number(impact[2])}% Timely allows. Try a smaller amount in your wallet app.`
  if (reason.startsWith('no_route')) return 'Jupiter found no way to swap it into USDC right now.'
  if (reason.startsWith('swap_build_failed')) return 'Jupiter could not build the swap just now. Try again in a minute.'
  if (reason === 'tx_signer_mismatch')
    return 'The swap Jupiter built needed another signer besides you, so Timely left it out.'
  return 'It could not be swapped right now.'
}

/** Plain words for a failed /api/exit or /api/bag request. Nothing has been sent at this point. */
export function explainExitError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return "Couldn't reach Timely's service. Check your connection and try again. Nothing was sent."
    if (e.status === 400) return `Timely couldn't build these swaps (${e.message}). Nothing was sent.`
    if (e.status === 502 || e.status === 503 || e.status === 504)
      return "Jupiter or CoinGecko didn't answer just now. Try again in a minute. Nothing was sent."
    return `Something went wrong (${e.message}). Nothing was sent.`
  }
  return 'Something went wrong. Nothing was sent.'
}
