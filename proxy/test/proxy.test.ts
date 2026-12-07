import { describe, expect, it } from 'vitest'
import { deriveStock } from '../lib/derive.js'
import { buildUniverse } from '../lib/universe.js'
import { matchItems } from '../lib/identify.js'
import { premiumPct, verdictRule } from '../lib/rules.js'
import { checkLine, impactRefusal, validateRequest, verdictRefusal } from '../lib/basket.js'
import { lastUsClose, weekendMove } from '../lib/market.js'
import { parseControls, pickTopPool } from '../lib/verdict.js'

const mk = (id: string, symbol: string, name: string) => ({ id, symbol, name, image: '', current_price: 100, total_volume: 5000 })
const universe = buildUniverse(
  [mk('apple-xstock', 'aaplx', 'Apple xStock'), mk('coca-cola-xstock', 'kox', 'Coca-Cola xStock'), mk('wrapped-apple-xstock', 'waaplx', 'Wrapped Apple xStock'), mk('walmart-xstock', 'wmtx', 'Walmart xStock'), mk('wrapped-x-xstock', 'wfoox', 'Wrapped Foo xStock'), mk('nomint', 'nomx', 'Nomint xStock')],
  [
    { id: 'apple-xstock', platforms: { solana: 'MintAAPL' } },
    { id: 'coca-cola-xstock', platforms: { solana: 'MintKO' } },
    { id: 'wrapped-apple-xstock', platforms: { solana: 'MintWAAPL' } },
    { id: 'walmart-xstock', platforms: { solana: 'MintWMT' } },
    { id: 'wrapped-x-xstock', platforms: { solana: 'MintWFOO' } },
    { id: 'nomint', platforms: { ethereum: '0x1' } },
  ],
)

describe('verdict rule', () => {
  it('refuse below liquidity floor', () => expect(verdictRule(9_999.99, 50_000).verdict).toBe('refuse'))
  it('not refused at exactly 10k liquidity', () => expect(verdictRule(10_000, 1_000).verdict).toBe('thin'))
  it('refuse below volume floor', () => expect(verdictRule(500_000, 999.99).verdict).toBe('refuse'))
  it('thin below 100k', () => expect(verdictRule(99_999, 5_000).verdict).toBe('thin'))
  it('ok at 100k', () => expect(verdictRule(100_000, 5_000).verdict).toBe('ok'))
  it('refuse when no pool', () => expect(verdictRule(null, null).verdict).toBe('refuse'))
})

describe('premium', () => {
  it('null when reference missing (never 0)', () => {
    expect(premiumPct(100, null)).toBeNull()
    expect(premiumPct(100, undefined)).toBeNull()
  })
  it('computes percent', () => expect(premiumPct(102, 100)).toBeCloseTo(2))
})

describe('derivation + universe', () => {
  it('derives ticker/company/kind', () => {
    expect(deriveStock('aaplx', 'Apple xStock')).toEqual({ ticker: 'AAPL', company: 'Apple', kind: 'stock' })
    expect(deriveStock('brk.bx', 'Berkshire Hathaway xStock').ticker).toBe('BRK.B')
    expect(deriveStock('spyx', 'SP500 xStock').kind).toBe('etf')
    expect(deriveStock('gldx', 'Gold xStock').kind).toBe('commodity')
    expect(deriveStock('wmtx', 'Walmart xStock').ticker).toBe('WMT')
  })
  it('keeps only solana mints, drops wrapped duplicates, keeps w-prefixed real tickers', () => {
    const ids = universe.map((c) => c.coingeckoId)
    expect(ids).toContain('walmart-xstock')
    expect(ids).not.toContain('wrapped-apple-xstock')
    expect(ids).not.toContain('nomint')
    expect(ids).toContain('wrapped-x-xstock') // no non-wrapped version exists
    expect(universe.find((c) => c.coingeckoId === 'apple-xstock')?.symbol).toBe('AAPLx')
  })
})

describe('allow-list matching', () => {
  const run = (parentTicker: string | null) => matchItems([{ label: 'x', parentTicker }], universe)[0]
  it('matches a tokenized ticker', () => expect(run('KO')).toMatchObject({ status: 'tokenized', match: { mint: 'MintKO' } }))
  it('LLM ticker not in universe -> no match', () => expect(run('NSRGY')).toMatchObject({ status: 'not_tokenized', match: null }))
  it('null ticker -> unknown', () => expect(run(null)).toMatchObject({ status: 'unknown', match: null }))
  it('normalizes case/prefix', () => expect(run('$ko').match?.symbol).toBe('KOx'))
})

describe('basket refusals', () => {
  it('not in universe', () => expect(checkLine({ mint: 'Nope', usd: 1 }, universe).refusal?.reason).toBe('not_in_universe'))
  it('bounds', () => {
    expect(checkLine({ mint: 'MintKO', usd: 0.49 }, universe).refusal).toBeTruthy()
    expect(checkLine({ mint: 'MintKO', usd: 0.5 }, universe).coin).toBeTruthy()
    expect(checkLine({ mint: 'MintKO', usd: 100 }, universe).coin).toBeTruthy()
    expect(checkLine({ mint: 'MintKO', usd: 100.01 }, universe).refusal).toBeTruthy()
  })
  it('thin-refuse verdict is refused, thin/ok pass', () => {
    expect(verdictRefusal('m', { verdict: 'refuse', reasons: ['low'] })).toBeTruthy()
    expect(verdictRefusal('m', { verdict: 'thin', reasons: [] })).toBeNull()
  })
  it('price impact > 1% refused (Jupiter fraction)', () => {
    expect(impactRefusal('m', '0.0101')).toBeTruthy()
    expect(impactRefusal('m', '0.01')).toBeNull()
    expect(impactRefusal('m', '0.000625')).toBeNull()
  })
  it('max 8 lines / bad inputs', () => {
    const owner = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
    const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
    const line = { mint: 'MintKO', usd: 1 }
    expect(() => validateRequest(owner, usdc, Array(9).fill(line))).toThrow()
    expect(() => validateRequest(owner, usdc, Array(8).fill(line))).not.toThrow()
    expect(() => validateRequest('short', usdc, [line])).toThrow()
    expect(() => validateRequest(owner, 'OtherMint', [line])).toThrow()
  })
})

describe('market + parsers', () => {
  it('last US close skips the weekend (Sun 2026-12-06 12:00Z -> Fri 16:00 EST = 21:00Z)', () => {
    expect(new Date(lastUsClose(Date.UTC(2026, 11, 6, 12))).toISOString()).toBe('2026-12-04T21:00:00.000Z')
  })
  it('weekend move vs price at close', () => {
    const close = Date.UTC(2026, 11, 4, 21)
    const r = weekendMove([[close - 3600_000, 99], [close, 100], [close + 86400_000, 103]], Date.UTC(2026, 11, 6, 12))
    expect(r.pctSinceLastUsClose).toBeCloseTo(3)
    expect(r.usMarketOpen).toBe(false)
  })
  it('picks top pool by reserve', () => {
    const p = (a: string, r: string, v: string) => ({ attributes: { address: a, reserve_in_usd: r, volume_usd: { h24: v } }, relationships: { dex: { data: { id: 'd' + a } } } })
    expect(pickTopPool([p('a', '5', '1'), p('b', '50', '2')])).toMatchObject({ topPoolAddress: 'b', liquidityUsd: 50, volume24hUsd: 2 })
    expect(pickTopPool([]).liquidityUsd).toBeNull()
  })
  it('issuer controls: null hook program means no hook', () => {
    expect(parseControls([{ extension: 'permanentDelegate', state: { delegate: 'x' } }, { extension: 'pausableConfig' }, { extension: 'transferHook', state: { programId: null } }])).toEqual({ permanentDelegate: true, pausable: true, transferHook: false })
  })
})
