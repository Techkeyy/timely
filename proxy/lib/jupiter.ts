import { EXIT_MAX_PRICE_IMPACT_PCT, SLIPPAGE_BPS } from './config.js'
import { cg } from './cg.js'
import { fetchJson } from './http.js'

const JUP = 'https://lite-api.jup.ag/swap/v1'

export interface Refusal { mint: string; reason: string }
export interface Quote { inAmount: string; outAmount: string; priceImpactPct: string }

/** Jupiter returns priceImpactPct as a fraction string (0.01 = 1%). */
export const impactRefusal = (mint: string, priceImpactPct: string | number, maxPct = EXIT_MAX_PRICE_IMPACT_PCT): Refusal | null => {
  const pct = Math.abs(Number(priceImpactPct)) * 100
  if (!Number.isFinite(pct)) return { mint, reason: 'price_impact_unknown' }
  return pct > maxPct ? { mint, reason: `price_impact_${pct.toFixed(2)}pct_exceeds_${maxPct}pct` } : null
}

export async function solPriceUsd(): Promise<number> {
  const r = await cg<{ solana: { usd: number } }>('/simple/price?ids=solana&vs_currencies=usd')
  return r.solana.usd
}

export const jupQuote = (inputMint: string, outputMint: string, amount: number | bigint | string) =>
  fetchJson<Quote>(`${JUP}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${SLIPPAGE_BPS}`, {}, 1)

export const jupSwap = (owner: string, quote: Quote) =>
  fetchJson<{ swapTransaction: string }>(`${JUP}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userPublicKey: owner, quoteResponse: quote, dynamicComputeUnitLimit: true, prioritizationFeeLamports: 'auto' }),
  }, 1)
