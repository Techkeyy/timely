import { impactRefusal, jupQuote, jupSwap, type Refusal } from './jupiter.js'
import { isPubkey, readBalances, tokenInfo, validateOwner, type Balance } from './bag.js'
import { EXIT_MAX_MINTS, EXIT_MAX_PRICE_IMPACT_PCT, EXIT_SOL_RESERVE_LAMPORTS, SOL_DECIMALS, SOL_MINT, USDC_DECIMALS, USDC_MINT } from './config.js'
import { HttpError } from './http.js'

export interface ExitTx {
  mint: string
  symbol?: string
  /** UI units being sold. */
  inAmountUi: number
  /** Jupiter quote outAmount in USDC (UI units). */
  expectedUsdcOut: number
  /** Percent (Jupiter's fraction × 100). */
  priceImpactPct: number
  /** Unsigned base64 v0 transaction; owner is fee payer and the only signer. */
  tx: string
}
export interface ExitResult { txs: ExitTx[]; refusals: Refusal[] }

export function validateExit(body: { owner?: unknown; mints?: unknown }): { owner: string; mints: string[] } {
  const owner = validateOwner(body?.owner)
  const mints = body?.mints
  if (!Array.isArray(mints) || mints.length < 1 || mints.length > EXIT_MAX_MINTS)
    throw new HttpError(400, 'bad_request', `mints must be an array of 1-${EXIT_MAX_MINTS} mint addresses`)
  if (!mints.every(isPubkey)) throw new HttpError(400, 'bad_request', 'every mint must be a base58 address')
  if (new Set(mints).size !== mints.length) throw new HttpError(400, 'bad_request', 'mints must be unique')
  if (mints.includes(USDC_MINT)) throw new HttpError(400, 'bad_request', 'cannot exit USDC into USDC')
  return { owner, mints: mints as string[] }
}

/**
 * What to sell for one mint: the full raw balance; for SOL the native lamports minus a 0.02 SOL reserve
 * (wSOL token-account balances are not sold — Jupiter wraps native SOL). Returns a refusal if nothing to sell.
 */
export function sellAmount(mint: string, bal: Balance | undefined): { raw: bigint; ui: number } | { refusal: Refusal } {
  if (mint === SOL_MINT) {
    const native = bal?.nativeLamports ?? 0n
    const raw = native - EXIT_SOL_RESERVE_LAMPORTS
    if (raw <= 0n) return { refusal: { mint, reason: 'sol_balance_below_0.02_reserve' } }
    return { raw, ui: Number(raw) / 10 ** SOL_DECIMALS }
  }
  if (!bal || bal.raw <= 0n) return { refusal: { mint, reason: 'not_held' } }
  return { raw: bal.raw, ui: bal.amount }
}

// --- minimal tx inspection (no deps): who must sign? ---
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export function base58Decode(s: string): Uint8Array {
  let n = 0n
  for (const c of s) {
    const i = B58.indexOf(c)
    if (i < 0) throw new Error('bad base58')
    n = n * 58n + BigInt(i)
  }
  const bytes: number[] = []
  while (n > 0n) { bytes.unshift(Number(n & 0xffn)); n >>= 8n }
  for (const c of s) { if (c !== '1') break; bytes.unshift(0) }
  return Uint8Array.from(bytes)
}

function shortvec(b: Uint8Array, o: number): [number, number] {
  let len = 0, size = 0
  for (;;) {
    const x = b[o + size]
    len |= (x & 0x7f) << (7 * size)
    size++
    if (!(x & 0x80)) return [len, o + size]
  }
}

/** Returns the required signer pubkeys (as raw 32-byte arrays) of a serialized (legacy or v0) transaction. */
export function requiredSigners(txBase64: string): Uint8Array[] {
  const b = Uint8Array.from(Buffer.from(txBase64, 'base64'))
  let [nSig, o] = shortvec(b, 0)
  o += nSig * 64
  if (b[o] & 0x80) o += 1 // versioned message prefix
  const numRequired = b[o]
  o += 3
  const [nKeys, k] = shortvec(b, o)
  if (numRequired > nKeys) throw new Error('malformed message header')
  return Array.from({ length: numRequired }, (_, i) => b.slice(k + i * 32, k + (i + 1) * 32))
}

/** True iff the owner is the fee payer and the only signer. */
export function ownerIsSoleSigner(txBase64: string, owner: string): boolean {
  try {
    const signers = requiredSigners(txBase64)
    const o = base58Decode(owner)
    return signers.length === 1 && signers[0].length === 32 && o.length === 32 && signers[0].every((x, i) => x === o[i])
  } catch {
    return false
  }
}

export async function buildExit(body: { owner?: unknown; mints?: unknown }): Promise<ExitResult> {
  const { owner, mints } = validateExit(body)
  // Fresh read, never the bag cache: we sell what is on chain now.
  const [balances, info] = await Promise.all([readBalances(owner), tokenInfo(mints).catch(() => ({}) as Record<string, { symbol: string }>)])
  const byMint = new Map(balances.map((b) => [b.mint, b]))

  const lines = await Promise.all(mints.map(async (mint): Promise<ExitTx | Refusal> => {
    const amt = sellAmount(mint, byMint.get(mint))
    if ('refusal' in amt) return amt.refusal
    const quote = await jupQuote(mint, USDC_MINT, amt.raw).catch((e: Error) => e)
    if (quote instanceof Error) return { mint, reason: `no_route: ${quote instanceof HttpError ? quote.detail : quote.message}` }
    if (!quote?.outAmount || quote.outAmount === '0') return { mint, reason: 'no_route: empty quote' }
    const iRefusal = impactRefusal(mint, quote.priceImpactPct, EXIT_MAX_PRICE_IMPACT_PCT)
    if (iRefusal) return iRefusal
    const swap = await jupSwap(owner, quote).catch((e: Error) => e)
    if (swap instanceof Error || !swap?.swapTransaction) return { mint, reason: `swap_build_failed: ${swap instanceof HttpError ? swap.detail : (swap as Error)?.message ?? 'no transaction'}` }
    if (!ownerIsSoleSigner(swap.swapTransaction, owner)) return { mint, reason: 'tx_signer_mismatch' }
    const symbol = (info as Record<string, { symbol?: string }>)[mint]?.symbol || (mint === SOL_MINT ? 'SOL' : undefined)
    return {
      mint,
      ...(symbol ? { symbol } : {}),
      inAmountUi: amt.ui,
      expectedUsdcOut: Number(quote.outAmount) / 10 ** USDC_DECIMALS,
      priceImpactPct: Math.abs(Number(quote.priceImpactPct)) * 100,
      tx: swap.swapTransaction,
    }
  }))
  const txs = lines.filter((l): l is ExitTx => 'tx' in l)
  const refusals = lines.filter((l): l is Refusal => 'reason' in l)
  return { txs, refusals }
}
