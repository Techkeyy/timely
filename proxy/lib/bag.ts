import { cg, onchain } from './cg.js'
import { BAG_DUST_USD, CG_ADDRESS_CHUNK, MARKET_TTL_MS, SOL_DECIMALS, SOL_MINT, TOKEN_2022_PROGRAM, TOKEN_PROGRAM, solanaRpcUrl } from './config.js'
import { HttpError, cached, fetchJson } from './http.js'

const PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
export const isPubkey = (s: unknown): s is string => typeof s === 'string' && PUBKEY_RE.test(s)

export function validateOwner(owner: unknown): string {
  if (!isPubkey(owner)) throw new HttpError(400, 'bad_request', 'owner must be a base58 public key (32-44 chars)')
  return owner
}

// ---------- balances (RPC) ----------

/** One balance per mint. `raw` is the on-chain integer amount; `amount` is UI units (scaled-UI-aware). */
export interface Balance {
  mint: string
  raw: bigint
  amount: number
  decimals: number
  /** SOL only: native lamports (wSOL token accounts are merged into `raw`/`amount` but are not native). */
  nativeLamports?: bigint
}

export interface ParsedTokenAccount {
  account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number; uiAmount: number | null; uiAmountString: string } } } } }
}

/**
 * Merge native SOL + token accounts (SPL Token and Token-2022) by mint.
 * UI amount comes from the RPC's jsonParsed `uiAmountString`, which already applies Token-2022
 * scaledUiAmount / interest-bearing multipliers (xStocks), so it matches what wallets show.
 * Zero balances are dropped.
 */
export function mergeBalances(lamports: bigint, accounts: ParsedTokenAccount[]): Balance[] {
  const byMint = new Map<string, Balance>()
  if (lamports > 0n) byMint.set(SOL_MINT, { mint: SOL_MINT, raw: lamports, amount: Number(lamports) / 10 ** SOL_DECIMALS, decimals: SOL_DECIMALS, nativeLamports: lamports })
  for (const a of accounts) {
    const info = a?.account?.data?.parsed?.info
    if (!info?.mint || !info.tokenAmount) continue
    const raw = BigInt(info.tokenAmount.amount)
    if (raw <= 0n) continue
    const ui = Number(info.tokenAmount.uiAmountString ?? info.tokenAmount.uiAmount ?? 0)
    const prev = byMint.get(info.mint)
    if (prev) {
      prev.raw += raw
      prev.amount += ui
    } else {
      byMint.set(info.mint, { mint: info.mint, raw, amount: ui, decimals: info.tokenAmount.decimals })
    }
  }
  return [...byMint.values()]
}

interface RpcResponse<T> { result?: T; error?: { code: number; message: string } }

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const r = await fetchJson<RpcResponse<T>>(solanaRpcUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }, 2)
  if (r.error || r.result === undefined) throw new HttpError(502, 'rpc_error', `${method}: ${r.error?.message ?? 'no result'}`)
  return r.result
}

/** Read the owner's native SOL and all SPL Token + Token-2022 balances, merged by mint. */
export async function readBalances(owner: string): Promise<Balance[]> {
  const accounts = (programId: string) =>
    rpc<{ value: ParsedTokenAccount[] }>('getTokenAccountsByOwner', [owner, { programId }, { encoding: 'jsonParsed', commitment: 'confirmed' }]).then((r) => r.value)
  const [bal, spl, t22] = await Promise.all([
    rpc<{ value: number }>('getBalance', [owner, { commitment: 'confirmed' }]),
    accounts(TOKEN_PROGRAM),
    accounts(TOKEN_2022_PROGRAM),
  ])
  return mergeBalances(BigInt(bal.value), [...spl, ...t22])
}

// ---------- CoinGecko onchain prices + token info ----------

export interface TokenPrice { priceUsd: number; change24hPct: number | null }
export interface TokenInfo { symbol: string; name: string; logo?: string }

const chunk = <T>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

/** A price is accepted only if it is a finite positive number; anything else is "unpriced" (never 0, never invented). */
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

interface SimpleTokenPriceRes {
  data?: { attributes?: { token_prices?: Record<string, string | null>; h24_price_change_percentage?: Record<string, string | null> } }
}

export function parseTokenPrices(res: SimpleTokenPriceRes): Record<string, TokenPrice> {
  const out: Record<string, TokenPrice> = {}
  const prices = res?.data?.attributes?.token_prices ?? {}
  const ch = res?.data?.attributes?.h24_price_change_percentage ?? {}
  for (const [mint, p] of Object.entries(prices)) {
    const price = num(p)
    if (price == null || price <= 0) continue
    out[mint] = { priceUsd: price, change24hPct: num(ch[mint]) }
  }
  return out
}

/**
 * CoinGecko onchain simple token price, many Solana addresses per call, with 24h change.
 * Pro: /onchain/simple/networks/solana/token_price/{addrs}; keyless: GeckoTerminal /simple/networks/solana/token_price/{addrs}.
 * Throws (-> 502) if CoinGecko fails: callers must not substitute zeros.
 */
export async function tokenPrices(mints: string[]): Promise<Record<string, TokenPrice>> {
  const parts = await Promise.all(
    chunk(mints, CG_ADDRESS_CHUNK).map((c) =>
      onchain<SimpleTokenPriceRes>(`/simple/networks/solana/token_price/${c.join(',')}?include_24hr_price_change=true`),
    ),
  )
  return Object.assign({}, ...parts.map(parseTokenPrices))
}

interface TokensMultiRes {
  data?: { attributes?: { address?: string; symbol?: string; name?: string; image_url?: string | null } }[]
}

export function parseTokenInfo(res: TokensMultiRes): Record<string, TokenInfo> {
  const out: Record<string, TokenInfo> = {}
  for (const t of res?.data ?? []) {
    const a = t?.attributes
    if (!a?.address) continue
    const logo = a.image_url && a.image_url !== 'missing.png' && /^https?:\/\//.test(a.image_url) ? a.image_url : undefined
    out[a.address] = { symbol: a.symbol ?? '', name: a.name ?? '', ...(logo ? { logo } : {}) }
  }
  return out
}

/** CoinGecko onchain multi-token info (symbol, name, image). /networks/solana/tokens/multi/{addrs}. */
export async function tokenInfo(mints: string[]): Promise<Record<string, TokenInfo>> {
  const parts = await Promise.all(chunk(mints, CG_ADDRESS_CHUNK).map((c) => onchain<TokensMultiRes>(`/networks/solana/tokens/multi/${c.join(',')}`)))
  return Object.assign({}, ...parts.map(parseTokenInfo))
}

// ---------- the bag ----------

export interface Holding {
  mint: string
  symbol: string
  name: string
  logo?: string
  amount: number
  decimals: number
  priceUsd: number
  usd: number
  change24hPct: number | null
}

export interface Bag {
  asOf: string
  owner: string
  totalUsd: number
  holdings: Holding[]
  other: { dustCount: number; unpricedCount: number }
  source: 'CoinGecko'
  /** BTC/ETH/SOL market signals for rules like "BTC drops 5%". Empty if CoinGecko's market call failed. */
  market?: MarketCoin[]
}

// ---------- market signals (CoinGecko /simple/price) ----------
export interface MarketCoin { id: string; symbol: string; priceUsd: number; change24hPct: number | null }
export const MARKET_COINS: { id: string; symbol: string }[] = [
  { id: 'bitcoin', symbol: 'BTC' },
  { id: 'ethereum', symbol: 'ETH' },
  { id: 'solana', symbol: 'SOL' },
]
type SimplePriceRes = Record<string, { usd?: number; usd_24h_change?: number | null }>

/** Pure: never invents a price; coins without a positive price are left out. */
export function parseMarket(res: SimplePriceRes): MarketCoin[] {
  const out: MarketCoin[] = []
  for (const c of MARKET_COINS) {
    const r = res?.[c.id]
    const price = Number(r?.usd)
    if (!Number.isFinite(price) || price <= 0) continue
    const ch = r?.usd_24h_change
    out.push({ id: c.id, symbol: c.symbol, priceUsd: price, change24hPct: typeof ch === 'number' && Number.isFinite(ch) ? ch : null })
  }
  return out
}

export const marketCoins = (): Promise<MarketCoin[]> =>
  cached('market', MARKET_TTL_MS, async () =>
    parseMarket(await cg<SimplePriceRes>(`/simple/price?ids=${MARKET_COINS.map((c) => c.id).join(',')}&vs_currencies=usd&include_24hr_change=true`)),
  )

const marketOrEmpty = () => marketCoins().catch(() => [] as MarketCoin[])

const shortMint = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`

/** Pure: value balances with CoinGecko prices. totalUsd is the sum of the listed holdings (dust/unpriced excluded). */
export function valueBag(owner: string, balances: Balance[], prices: Record<string, TokenPrice>, info: Record<string, TokenInfo>, asOf: string): Bag {
  let dustCount = 0
  let unpricedCount = 0
  const holdings: Holding[] = []
  for (const b of balances) {
    const p = prices[b.mint]
    if (!p) { unpricedCount++; continue }
    const usd = b.amount * p.priceUsd
    if (!(usd >= BAG_DUST_USD)) { dustCount++; continue }
    // SOL is native SOL (+ any wSOL), so label it as such rather than "Wrapped SOL".
    const i = b.mint === SOL_MINT ? { symbol: 'SOL', name: 'Solana', logo: info[b.mint]?.logo } : info[b.mint]
    holdings.push({
      mint: b.mint,
      symbol: i?.symbol || shortMint(b.mint),
      name: i?.name || '',
      ...(i?.logo ? { logo: i.logo } : {}),
      amount: b.amount,
      decimals: b.decimals,
      priceUsd: p.priceUsd,
      usd,
      change24hPct: p.change24hPct,
    })
  }
  holdings.sort((a, b) => b.usd - a.usd)
  const totalUsd = holdings.reduce((s, h) => s + h.usd, 0)
  return { asOf, owner, totalUsd, holdings, other: { dustCount, unpricedCount }, source: 'CoinGecko' }
}

export async function buildBag(owner: string): Promise<Bag> {
  const balances = await readBalances(owner)
  const mints = balances.map((b) => b.mint)
  if (!mints.length) return { ...valueBag(owner, [], {}, {}, new Date().toISOString()), market: await marketOrEmpty() }
  const [prices, info, market] = await Promise.all([
    tokenPrices(mints).catch((e: Error) => {
      throw new HttpError(502, 'coingecko_unavailable', `CoinGecko price lookup failed: ${e instanceof HttpError ? e.detail : e.message}`)
    }),
    // Metadata is cosmetic: a failure here falls back to short mint labels, never to wrong prices.
    tokenInfo(mints).catch(() => ({}) as Record<string, TokenInfo>),
    marketOrEmpty(),
  ])
  return { ...valueBag(owner, balances, prices, info, new Date().toISOString()), market }
}

// ---------- move since lock (mirrored in Kotlin by the app) ----------

export interface SnapshotLine { mint: string; amount: number; priceUsd: number }

/**
 * Bag move since lock, in percent, ignoring deposits/withdrawals (amounts are frozen at lock):
 *
 *   move% = ( Σ amount_i × price_now_i / Σ amount_i × price_lock_i − 1 ) × 100
 *
 * summed over snapshot lines i that have a current price (finite, > 0) and a valid lock price.
 * Lines with no current price are excluded from BOTH numerator and denominator.
 * Returns null when no line is comparable (denominator 0) — callers must treat that as "unknown", not 0%.
 */
export function snapshotMovePct(snapshot: SnapshotLine[], prices: Record<string, number>): number | null {
  let now = 0
  let lock = 0
  for (const l of snapshot) {
    const p = prices[l.mint]
    if (!(typeof p === 'number' && Number.isFinite(p) && p > 0)) continue
    if (!(Number.isFinite(l.amount) && l.amount > 0 && Number.isFinite(l.priceUsd) && l.priceUsd > 0)) continue
    now += l.amount * p
    lock += l.amount * l.priceUsd
  }
  return lock > 0 ? (now / lock - 1) * 100 : null
}
