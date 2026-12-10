import { MAX_LINE_USD, MAX_LINES, MAX_PRICE_IMPACT_PCT, MIN_LINE_USD, SLIPPAGE_BPS, SOL_DECIMALS, SOL_MINT, USDC_DECIMALS, USDC_MINT } from './config.js'
import { cg } from './cg.js'
import { HttpError, fetchJson } from './http.js'
import type { UniverseCoin } from './universe.js'
import type { Verdict } from './verdict.js'

export interface BasketLine { mint: string; usd: number }
export interface Refusal { mint: string; reason: string }

const JUP = 'https://lite-api.jup.ag/swap/v1'

/** Static line checks (before any network): bounds and universe membership. */
export function checkLine(line: BasketLine, universe: UniverseCoin[]): { coin?: UniverseCoin; refusal?: Refusal } {
  const coin = universe.find((c) => c.mint === line.mint)
  if (!coin) return { refusal: { mint: line.mint, reason: 'not_in_universe' } }
  if (!(line.usd >= MIN_LINE_USD)) return { refusal: { mint: line.mint, reason: `amount_below_min_${MIN_LINE_USD}_usd` } }
  if (line.usd > MAX_LINE_USD) return { refusal: { mint: line.mint, reason: `amount_above_max_${MAX_LINE_USD}_usd` } }
  return { coin }
}

export const verdictRefusal = (mint: string, v: Pick<Verdict, 'verdict' | 'reasons'>): Refusal | null =>
  v.verdict === 'refuse' ? { mint, reason: `verdict_refuse: ${v.reasons.join('; ')}` } : null

/** Jupiter returns priceImpactPct as a fraction string (0.01 = 1%). */
export const impactRefusal = (mint: string, priceImpactPct: string | number, maxPct = MAX_PRICE_IMPACT_PCT): Refusal | null => {
  const pct = Math.abs(Number(priceImpactPct)) * 100
  if (!Number.isFinite(pct)) return { mint, reason: 'price_impact_unknown' }
  return pct > maxPct ? { mint, reason: `price_impact_${pct.toFixed(2)}pct_exceeds_${maxPct}pct` } : null
}

export const validateRequest = (owner: unknown, inputMint: unknown, lines: unknown) => {
  if (typeof owner !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(owner)) throw new HttpError(400, 'bad_request', 'owner must be a base58 public key')
  if (inputMint !== USDC_MINT && inputMint !== SOL_MINT) throw new HttpError(400, 'bad_request', 'inputMint must be USDC or SOL')
  if (!Array.isArray(lines) || !lines.length) throw new HttpError(400, 'bad_request', 'lines must be a non-empty array')
  if (lines.length > MAX_LINES) throw new HttpError(400, 'too_many_lines', `max ${MAX_LINES} lines`)
  for (const l of lines) if (typeof l?.mint !== 'string' || typeof l?.usd !== 'number') throw new HttpError(400, 'bad_request', 'each line needs {mint: string, usd: number}')
}

export async function solPriceUsd(): Promise<number> {
  const r = await cg<{ solana: { usd: number } }>('/simple/price?ids=solana&vs_currencies=usd')
  return r.solana.usd
}

export const inputAmount = (inputMint: string, usd: number, solUsd: number) =>
  inputMint === USDC_MINT ? Math.round(usd * 10 ** USDC_DECIMALS) : Math.round((usd / solUsd) * 10 ** SOL_DECIMALS)

export interface Quote { inAmount: string; outAmount: string; priceImpactPct: string }

export const jupQuote = (inputMint: string, outputMint: string, amount: number | bigint | string) =>
  fetchJson<Quote>(`${JUP}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${SLIPPAGE_BPS}`, {}, 1)

export const jupSwap = (owner: string, quote: Quote) =>
  fetchJson<{ swapTransaction: string }>(`${JUP}/swap`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userPublicKey: owner, quoteResponse: quote, dynamicComputeUnitLimit: true, prioritizationFeeLamports: 'auto' }),
  }, 1)
