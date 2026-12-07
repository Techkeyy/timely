import { cg, onchain } from './cg.js'
import { DATA_TTL_MS, solanaRpcUrl } from './config.js'
import { yahooTicker } from './derive.js'
import { cached, fetchJson } from './http.js'
import { weekendMove } from './market.js'
import { premiumPct, verdictRule, type VerdictLabel } from './rules.js'
import type { UniverseCoin } from './universe.js'

export interface Verdict {
  coingeckoId: string
  symbol: string
  priceUsd: number | null
  asOf: string
  solana: { topPoolAddress: string | null; topPoolDex: string | null; liquidityUsd: number | null; volume24hUsd: number | null }
  weekendMove: { pctSinceLastUsClose: number | null; usMarketOpen: boolean }
  reference: { ticker: string; priceUsd: number; marketState: string } | null
  premiumPct: number | null
  issuerControls: { permanentDelegate: boolean; pausable: boolean; transferHook: boolean }
  verdict: VerdictLabel
  reasons: string[]
}

// ---- pure parsers (unit tested) ----
interface Pool { attributes: { address: string; reserve_in_usd: string; volume_usd: { h24: string } }; relationships: { dex: { data: { id: string } } } }

/** Top pool = highest reserve_in_usd. Liquidity and volume are both that pool's figures (conservative). */
export function pickTopPool(pools: Pool[]) {
  if (!pools.length) return { topPoolAddress: null, topPoolDex: null, liquidityUsd: null, volume24hUsd: null }
  const top = pools.reduce((a, b) => (+b.attributes.reserve_in_usd > +a.attributes.reserve_in_usd ? b : a))
  return {
    topPoolAddress: top.attributes.address,
    topPoolDex: top.relationships.dex.data.id,
    liquidityUsd: +top.attributes.reserve_in_usd,
    volume24hUsd: +top.attributes.volume_usd.h24,
  }
}

export function parseControls(extensions: { extension: string; state?: Record<string, unknown> }[] = []) {
  const get = (n: string) => extensions.find((e) => e.extension === n)
  return {
    permanentDelegate: !!get('permanentDelegate')?.state?.delegate,
    pausable: !!get('pausableConfig'),
    transferHook: !!get('transferHook')?.state?.programId,
  }
}

// ---- upstream fetches ----
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

async function fetchPools(mint: string) {
  const r = await cached(`pools:${mint}`, DATA_TTL_MS, () => onchain<{ data: Pool[] }>(`/networks/solana/tokens/${mint}/pools`))
  return pickTopPool(r.data)
}

async function fetchChart(id: string) {
  const r = await cached(`chart:${id}`, DATA_TTL_MS, () => cg<{ prices: [number, number][] }>(`/coins/${id}/market_chart?vs_currency=usd&days=3`))
  return r.prices
}

export async function fetchReference(ticker: string, nowMs: number) {
  type Y = { chart: { result?: { meta: { regularMarketPrice: number; currentTradingPeriod: Record<'pre' | 'regular' | 'post', { start: number; end: number }> } }[] } }
  const r = await cached(`yahoo:${ticker}`, DATA_TTL_MS, () =>
    fetchJson<Y>(`https://query1.finance.yahoo.com/v8/finance/chart/${yahooTicker(ticker)}?range=1d&interval=5m`, { headers: { 'user-agent': UA } }, 1),
  )
  const meta = r.chart.result?.[0]?.meta
  if (!meta || !(meta.regularMarketPrice > 0)) return null
  const t = nowMs / 1000
  const { pre, regular, post } = meta.currentTradingPeriod
  const within = (p: { start: number; end: number }) => t >= p.start && t < p.end
  const marketState = within(regular) ? 'REGULAR' : within(pre) ? 'PRE' : within(post) ? 'POST' : 'CLOSED'
  return { ticker, priceUsd: meta.regularMarketPrice, marketState }
}

async function fetchControls(mint: string) {
  type R = { result: { value: { data: { parsed?: { info?: { extensions?: { extension: string; state?: Record<string, unknown> }[] } } } } | null } }
  const r = await cached(`mint:${mint}`, 10 * 60_000, () =>
    fetchJson<R>(solanaRpcUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [mint, { encoding: 'jsonParsed' }] }),
    }),
  )
  return parseControls(r.result.value?.data.parsed?.info?.extensions)
}

export async function computeVerdict(coin: UniverseCoin): Promise<Verdict> {
  const now = Date.now()
  const [pools, chart, ref, controls] = await Promise.allSettled([
    fetchPools(coin.mint),
    fetchChart(coin.coingeckoId),
    fetchReference(coin.ticker, now),
    fetchControls(coin.mint),
  ])
  const solana = pools.status === 'fulfilled' ? pools.value : { topPoolAddress: null, topPoolDex: null, liquidityUsd: null, volume24hUsd: null }
  const reference = ref.status === 'fulfilled' ? ref.value : null
  const rule = verdictRule(solana.liquidityUsd, solana.volume24hUsd)
  const reasons = [...rule.reasons]
  if (pools.status === 'rejected') reasons.push(`Liquidity data unavailable: ${pools.reason?.detail ?? pools.reason}`)
  if (controls.status === 'rejected') reasons.push('Issuer controls could not be read from the chain')
  const move = weekendMove(chart.status === 'fulfilled' ? chart.value : [], now)
  return {
    coingeckoId: coin.coingeckoId,
    symbol: coin.symbol,
    priceUsd: coin.priceUsd,
    asOf: new Date(now).toISOString(),
    solana,
    weekendMove: { ...move, usMarketOpen: reference ? reference.marketState === 'REGULAR' : move.usMarketOpen },
    reference,
    premiumPct: premiumPct(coin.priceUsd, reference?.priceUsd),
    issuerControls: controls.status === 'fulfilled' ? controls.value : { permanentDelegate: false, pausable: false, transferHook: false },
    verdict: rule.verdict,
    reasons,
  }
}
