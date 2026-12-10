import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildBag, mergeBalances, parseTokenInfo, parseTokenPrices, snapshotMovePct, validateOwner, valueBag, type Balance, type ParsedTokenAccount } from '../lib/bag.js'
import { base58Decode, buildExit, ownerIsSoleSigner, requiredSigners, sellAmount, validateExit } from '../lib/exit.js'
import { impactRefusal } from '../lib/jupiter.js'
import { SOL_MINT, USDC_MINT } from '../lib/config.js'
import { GET as bagGET } from '../api/bag.js'

// Real Jupiter v0 swap tx (SOL -> USDC) built live for this public owner; never signed. Cross-checked with @solana/kit.
const OWNER = 'eMMEh84r6rodPg3QNKfUX8dhi34Swd1kChsrDG54obK'
const OTHER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const TX = readFileSync(new URL('./fixtures/jup-swap-sol-usdc.b64', import.meta.url), 'utf8').trim()
const USDG = '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH'
const AAPLX = 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp'
const JUNK = 'JunkMint1111111111111111111111111111111111'

const acct = (mint: string, amount: string, decimals: number, uiAmountString: string): ParsedTokenAccount => ({
  account: { data: { parsed: { info: { mint, tokenAmount: { amount, decimals, uiAmount: Number(uiAmountString), uiAmountString } } } } },
})

afterEach(() => vi.unstubAllGlobals())

describe('owner validation', () => {
  it('accepts base58 32-44', () => expect(validateOwner(OWNER)).toBe(OWNER))
  it('rejects bad owners with 400', () => {
    for (const bad of [undefined, null, '', 'short', 'O0Il' + OWNER.slice(4), OWNER + 'xxxxx', 123])
      expect(() => validateOwner(bad)).toThrow(expect.objectContaining({ status: 400 }))
  })
  it('handler returns 400 for a bad owner', async () => {
    const res = await bagGET(new Request('http://x/api/bag?owner=nope'))
    expect(res.status).toBe(400)
  })
})

describe('mergeBalances', () => {
  it('merges accounts of the same mint across programs, adds native SOL, drops zeros', () => {
    const b = mergeBalances(79_777_997n, [
      acct(USDC_MINT, '500000', 6, '0.5'),
      acct(USDC_MINT, '22736', 6, '0.022736'),
      acct(USDG, '0', 6, '0'),
      acct(SOL_MINT, '1000000000', 9, '1'), // wSOL account merges into SOL
    ])
    const usdc = b.find((x) => x.mint === USDC_MINT)!
    expect(usdc.raw).toBe(522_736n)
    expect(usdc.amount).toBeCloseTo(0.522736)
    expect(b.find((x) => x.mint === USDG)).toBeUndefined()
    const sol = b.find((x) => x.mint === SOL_MINT)!
    expect(sol.raw).toBe(1_079_777_997n)
    expect(sol.amount).toBeCloseTo(1.079777997)
    expect(sol.nativeLamports).toBe(79_777_997n)
  })
  it('uses uiAmountString (scaled UI amount for Token-2022 xStocks), not raw/10^decimals', () => {
    const [x] = mergeBalances(0n, [acct(AAPLX, '1000000000', 8, '10.03269')])
    expect(x.amount).toBeCloseTo(10.03269)
    expect(x.raw).toBe(1_000_000_000n)
  })
  it('no SOL entry when lamports are 0', () => expect(mergeBalances(0n, [])).toEqual([]))
})

describe('CoinGecko parsers', () => {
  it('token prices: strings parsed, null/zero/garbage dropped (unpriced, never 0)', () => {
    const p = parseTokenPrices({ data: { attributes: {
      token_prices: { [SOL_MINT]: '61.16', [USDC_MINT]: '1.0013', [JUNK]: null, a: '0', b: 'NaN' } as Record<string, string | null>,
      h24_price_change_percentage: { [SOL_MINT]: '-1.158', [USDC_MINT]: null } as Record<string, string | null>,
    } } })
    expect(p).toEqual({ [SOL_MINT]: { priceUsd: 61.16, change24hPct: -1.158 }, [USDC_MINT]: { priceUsd: 1.0013, change24hPct: null } })
  })
  it('token info: symbol/name/logo, missing.png dropped', () => {
    const i = parseTokenInfo({ data: [
      { attributes: { address: USDC_MINT, symbol: 'USDC', name: 'USD Coin', image_url: 'https://coin-images.coingecko.com/x.png' } },
      { attributes: { address: JUNK, symbol: 'J', name: 'Junk', image_url: 'missing.png' } },
    ] })
    expect(i[USDC_MINT]).toEqual({ symbol: 'USDC', name: 'USD Coin', logo: 'https://coin-images.coingecko.com/x.png' })
    expect(i[JUNK].logo).toBeUndefined()
  })
})

describe('valueBag', () => {
  const balances: Balance[] = [
    { mint: USDC_MINT, raw: 522_736n, amount: 0.522736, decimals: 6 },
    { mint: SOL_MINT, raw: 79_777_997n, amount: 0.079777997, decimals: 9, nativeLamports: 79_777_997n },
    { mint: USDG, raw: 46_770n, amount: 0.04677, decimals: 6 },
    { mint: JUNK, raw: 5n, amount: 5, decimals: 0 },
  ]
  const prices = { [SOL_MINT]: { priceUsd: 61.16, change24hPct: -1.2 }, [USDC_MINT]: { priceUsd: 1, change24hPct: 0 }, [USDG]: { priceUsd: 1, change24hPct: null } }
  const bag = valueBag(OWNER, balances, prices, { [SOL_MINT]: { symbol: 'SOL', name: 'Wrapped SOL', logo: 'https://l/sol.png' } }, '2026-12-10T00:00:00.000Z')
  it('sorted by usd desc, dust and unpriced counted, not listed', () => {
    expect(bag.holdings.map((h) => h.mint)).toEqual([SOL_MINT, USDC_MINT])
    expect(bag.other).toEqual({ dustCount: 1, unpricedCount: 1 })
    expect(bag.source).toBe('CoinGecko')
  })
  it('totalUsd = sum of listed holdings; usd = amount x price', () => {
    expect(bag.holdings[0].usd).toBeCloseTo(0.079777997 * 61.16)
    expect(bag.totalUsd).toBeCloseTo(0.079777997 * 61.16 + 0.522736)
  })
  it('SOL labelled as native SOL; unknown metadata falls back to short mint', () => {
    expect(bag.holdings[0]).toMatchObject({ symbol: 'SOL', name: 'Solana', logo: 'https://l/sol.png' })
    expect(bag.holdings[1].symbol).toBe('EPjF…Dt1v')
  })
  it('exactly $0.50 is listed, below is dust', () => {
    const b = valueBag(OWNER, [{ mint: USDG, raw: 1n, amount: 0.5, decimals: 6 }, { mint: USDC_MINT, raw: 1n, amount: 0.4999, decimals: 6 }], { [USDG]: { priceUsd: 1, change24hPct: null }, [USDC_MINT]: { priceUsd: 1, change24hPct: null } }, {}, 'x')
    expect(b.holdings.map((h) => h.mint)).toEqual([USDG])
    expect(b.other.dustCount).toBe(1)
  })
})

/** Route fetch by URL. Each route returns [status, body]. */
function mockFetch(routes: { match: (url: string, init?: RequestInit) => boolean; reply: (url: string, init?: RequestInit) => [number, unknown] }[]) {
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(url)
    const r = routes.find((x) => x.match(url, init))
    if (!r) return new Response('no route in mock: ' + url, { status: 404 })
    const [status, body] = r.reply(url, init)
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
  }))
  return calls
}

const rpcRoute = (lamports: number, accounts: ParsedTokenAccount[]) => ({
  match: (u: string) => u.includes('solana.com'),
  reply: (_u: string, init?: RequestInit): [number, unknown] => {
    const { method, params } = JSON.parse(String(init!.body))
    if (method === 'getBalance') return [200, { jsonrpc: '2.0', id: 1, result: { value: lamports } }]
    const program = params[1].programId as string
    return [200, { jsonrpc: '2.0', id: 1, result: { value: program.startsWith('Tokenkeg') ? accounts : [] } }]
  },
})

describe('buildBag (mocked network)', () => {
  it('reads RPC, prices with CoinGecko onchain (keyless GeckoTerminal), one price + one info call', async () => {
    const calls = mockFetch([
      rpcRoute(79_777_997, [acct(USDC_MINT, '522736', 6, '0.522736')]),
      { match: (u) => u.includes('/simple/networks/solana/token_price/'), reply: () => [200, { data: { attributes: { token_prices: { [SOL_MINT]: '61.16', [USDC_MINT]: '1' }, h24_price_change_percentage: { [SOL_MINT]: '-1.1' } } } }] },
      { match: (u) => u.includes('/tokens/multi/'), reply: () => [200, { data: [{ attributes: { address: USDC_MINT, symbol: 'USDC', name: 'USD Coin' } }] }] },
    ])
    const bag = await buildBag(OWNER)
    expect(bag.holdings.map((h) => h.symbol)).toEqual(['SOL', 'USDC'])
    expect(bag.holdings[0].change24hPct).toBe(-1.1)
    expect(calls.filter((c) => c.includes('geckoterminal')).length).toBe(2)
    expect(calls.find((c) => c.includes('token_price'))).toContain('include_24hr_price_change=true')
  })
  it('CoinGecko price failure -> 502 coingecko_unavailable, never zeros', async () => {
    mockFetch([rpcRoute(79_777_997, []), { match: (u) => u.includes('geckoterminal'), reply: () => [403, 'forbidden'] }])
    await expect(buildBag(OWNER)).rejects.toMatchObject({ status: 502, code: 'coingecko_unavailable' })
  })
  it('metadata failure alone still returns prices', async () => {
    mockFetch([
      rpcRoute(1_000_000_000, []),
      { match: (u) => u.includes('token_price'), reply: () => [200, { data: { attributes: { token_prices: { [SOL_MINT]: '60' } } } }] },
      { match: (u) => u.includes('/tokens/multi/'), reply: () => [400, 'bad'] },
    ])
    const bag = await buildBag(OWNER)
    expect(bag.totalUsd).toBeCloseTo(60)
    expect(bag.holdings[0].change24hPct).toBeNull()
  })
  it('RPC error -> 502', async () => {
    mockFetch([{ match: (u) => u.includes('solana.com'), reply: () => [200, { jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'bad' } }] }])
    await expect(buildBag(OWNER)).rejects.toMatchObject({ status: 502, code: 'rpc_error' })
  })
  it('chunks > 30 mints into several price calls', async () => {
    const many = Array.from({ length: 31 }, (_, i) => acct(`Mint${String(i).padStart(2, '0')}111111111111111111111111111111111`, '1', 0, '1'))
    const calls = mockFetch([
      rpcRoute(0, many),
      { match: (u) => u.includes('token_price'), reply: () => [200, { data: { attributes: { token_prices: {} } } }] },
      { match: (u) => u.includes('/tokens/multi/'), reply: () => [200, { data: [] }] },
    ])
    const bag = await buildBag(OWNER)
    expect(calls.filter((c) => c.includes('token_price')).length).toBe(2)
    expect(bag.other.unpricedCount).toBe(31)
  })
})

describe('snapshotMovePct (T4)', () => {
  const snap = [
    { mint: 'A', amount: 2, priceUsd: 50 }, // $100 at lock
    { mint: 'B', amount: 100, priceUsd: 1 }, // $100 at lock
  ]
  it('value-weighted move since lock', () => expect(snapshotMovePct(snap, { A: 45, B: 1 })).toBeCloseTo(-5))
  it('mints with no current price are excluded from numerator and denominator', () => expect(snapshotMovePct(snap, { A: 55 })).toBeCloseTo(10))
  it('mints not in the snapshot (deposits) are ignored', () => expect(snapshotMovePct(snap, { A: 50, B: 1, C: 999 })).toBeCloseTo(0))
  it('null when nothing is comparable', () => {
    expect(snapshotMovePct(snap, {})).toBeNull()
    expect(snapshotMovePct([], { A: 1 })).toBeNull()
    expect(snapshotMovePct(snap, { A: 0, B: Number.NaN })).toBeNull()
  })
})

describe('exit validation', () => {
  it('1-5 unique non-USDC base58 mints', () => {
    expect(validateExit({ owner: OWNER, mints: [SOL_MINT] }).mints).toEqual([SOL_MINT])
    expect(() => validateExit({ owner: OWNER, mints: [] })).toThrow()
    expect(() => validateExit({ owner: OWNER, mints: [SOL_MINT, USDG, AAPLX, JUNK, OTHER] })).not.toThrow()
    expect(() => validateExit({ owner: OWNER, mints: [SOL_MINT, USDG, AAPLX, JUNK, OTHER, OWNER] })).toThrow()
    expect(() => validateExit({ owner: OWNER, mints: [SOL_MINT, SOL_MINT] })).toThrow(expect.objectContaining({ detail: 'mints must be unique' }))
    expect(() => validateExit({ owner: OWNER, mints: [USDC_MINT] })).toThrow(expect.objectContaining({ detail: expect.stringContaining('USDC') }))
    expect(() => validateExit({ owner: OWNER, mints: ['not a mint'] })).toThrow()
    expect(() => validateExit({ owner: 'x', mints: [SOL_MINT] })).toThrow(expect.objectContaining({ status: 400 }))
    expect(() => validateExit({ owner: OWNER, mints: SOL_MINT })).toThrow()
  })
})

describe('sell amount + SOL reserve', () => {
  const sol = (lamports: bigint, wsol = 0n): Balance => ({ mint: SOL_MINT, raw: lamports + wsol, amount: 0, decimals: 9, nativeLamports: lamports })
  it('SOL sells native minus 0.02 SOL', () => expect(sellAmount(SOL_MINT, sol(79_777_997n))).toEqual({ raw: 59_777_997n, ui: 0.059777997 }))
  it('SOL at or below the reserve is refused', () => {
    expect(sellAmount(SOL_MINT, sol(20_000_000n))).toHaveProperty('refusal.reason', 'sol_balance_below_0.02_reserve')
    expect(sellAmount(SOL_MINT, sol(5n))).toHaveProperty('refusal')
    expect(sellAmount(SOL_MINT, undefined)).toHaveProperty('refusal')
  })
  it('wSOL token-account balance is not counted as sellable native SOL', () => expect(sellAmount(SOL_MINT, sol(30_000_000n, 1_000_000_000n))).toEqual({ raw: 10_000_000n, ui: 0.01 }))
  it('tokens sell the full raw balance', () => expect(sellAmount(USDG, { mint: USDG, raw: 46_770n, amount: 0.04677, decimals: 6 })).toEqual({ raw: 46_770n, ui: 0.04677 }))
  it('not held is refused', () => expect(sellAmount(USDG, undefined)).toHaveProperty('refusal.reason', 'not_held'))
})

describe('tx signer check', () => {
  it('base58 decodes a pubkey to 32 bytes', () => expect(base58Decode(OWNER).length).toBe(32))
  it('real Jupiter tx: owner is fee payer and only signer', () => {
    expect(requiredSigners(TX).length).toBe(1)
    expect(ownerIsSoleSigner(TX, OWNER)).toBe(true)
    expect(ownerIsSoleSigner(TX, OTHER)).toBe(false)
    expect(ownerIsSoleSigner('garbage', OWNER)).toBe(false)
  })
  it('exit impact limit is 3%', () => {
    expect(impactRefusal('m', '0.03')).toBeNull()
    expect(impactRefusal('m', '0.0301')).toBeTruthy()
    expect(impactRefusal('m', '0.0301', 3)).toBeTruthy()
    expect(impactRefusal('m', 'abc', 3)).toHaveProperty('reason', 'price_impact_unknown')
  })
})

describe('buildExit (mocked network)', () => {
  const quote = (input: string, amount: string, impact: string) => ({ inputMint: input, inAmount: amount, outputMint: USDC_MINT, outAmount: '3634623', priceImpactPct: impact })
  const setup = (opts: { impact?: Record<string, string>; noRoute?: string[]; swapTx?: string } = {}) => {
    const swapBodies: unknown[] = []
    const calls = mockFetch([
      rpcRoute(79_777_997, [acct(USDG, '46770', 6, '0.04677'), acct(AAPLX, '200000000', 8, '2.0065')]),
      { match: (u) => u.includes('/tokens/multi/'), reply: () => [200, { data: [{ attributes: { address: USDG, symbol: 'USDG', name: 'Global Dollar' } }] }] },
      {
        match: (u) => u.includes('/quote?'),
        reply: (u) => {
          const p = new URL(u).searchParams
          const m = p.get('inputMint')!
          if (opts.noRoute?.includes(m)) return [400, '{"error":"No routes found"}']
          return [200, quote(m, p.get('amount')!, opts.impact?.[m] ?? '0.0001')]
        },
      },
      { match: (u) => u.endsWith('/swap'), reply: (_u, init) => { swapBodies.push(JSON.parse(String(init!.body))); return [200, { swapTransaction: opts.swapTx ?? TX }] } },
    ])
    return { calls, swapBodies }
  }

  it('builds SOL line selling balance minus reserve; owner is the swap user', async () => {
    const { calls, swapBodies } = setup()
    const r = await buildExit({ owner: OWNER, mints: [SOL_MINT] })
    expect(r.refusals).toEqual([])
    expect(r.txs[0]).toMatchObject({ mint: SOL_MINT, symbol: 'SOL', inAmountUi: 0.059777997, expectedUsdcOut: 3.634623, tx: TX })
    expect(r.txs[0].priceImpactPct).toBeCloseTo(0.01)
    expect(calls.find((c) => c.includes('/quote?'))).toContain('amount=59777997')
    expect(swapBodies[0]).toMatchObject({ userPublicKey: OWNER })
  })
  it('sells full raw token balance, symbol from CoinGecko', async () => {
    const { calls } = setup()
    const r = await buildExit({ owner: OWNER, mints: [USDG] })
    expect(r.txs[0]).toMatchObject({ mint: USDG, symbol: 'USDG', inAmountUi: 0.04677 })
    expect(calls.find((c) => c.includes('/quote?'))).toContain('amount=46770')
  })
  it('refuses impact > 3%, no route, not held; keeps good lines', async () => {
    setup({ impact: { [AAPLX]: '0.035' }, noRoute: [USDG] })
    const r = await buildExit({ owner: OWNER, mints: [SOL_MINT, USDG, AAPLX, JUNK] })
    expect(r.txs.map((t) => t.mint)).toEqual([SOL_MINT])
    const reasons = Object.fromEntries(r.refusals.map((x) => [x.mint, x.reason]))
    expect(reasons[AAPLX]).toMatch(/^price_impact_3.50pct_exceeds_3pct/)
    expect(reasons[USDG]).toMatch(/^no_route/)
    expect(reasons[JUNK]).toBe('not_held')
  })
  it('refuses a tx whose signer is not the owner', async () => {
    setup()
    const r = await buildExit({ owner: OTHER, mints: [SOL_MINT] })
    expect(r.txs).toEqual([])
    expect(r.refusals[0].reason).toBe('tx_signer_mismatch')
  })
})

import { parseMarket } from '../lib/bag.js'
describe('parseMarket', () => {
  it('maps CoinGecko simple/price to BTC/ETH/SOL and never invents prices', () => {
    const m = parseMarket({ bitcoin: { usd: 48538, usd_24h_change: 0.59 }, ethereum: { usd: 0 }, solana: { usd: 60.66, usd_24h_change: null } })
    expect(m).toEqual([
      { id: 'bitcoin', symbol: 'BTC', priceUsd: 48538, change24hPct: 0.59 },
      { id: 'solana', symbol: 'SOL', priceUsd: 60.66, change24hPct: null },
    ])
  })
  it('handles a missing response', () => {
    expect(parseMarket(undefined as never)).toEqual([])
  })
})
