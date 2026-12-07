import { cg } from './cg.js'
import { cached } from './http.js'
import { UNIVERSE_TTL_MS } from './config.js'
import { deriveStock, isWrapped, type Kind } from './derive.js'

export interface UniverseCoin {
  coingeckoId: string
  symbol: string
  name: string
  company: string
  ticker: string
  kind: Kind
  mint: string
  priceUsd: number | null
  volume24hUsd: number | null
  image: string
}

interface Market { id: string; symbol: string; name: string; image: string; current_price: number | null; total_volume: number | null }
interface ListCoin { id: string; platforms?: Record<string, string> }

/** Build the universe from raw CG payloads (pure, testable). */
export function buildUniverse(markets: Market[], list: ListCoin[]): UniverseCoin[] {
  const solana = new Map(list.map((c) => [c.id, c.platforms?.solana]))
  const all: UniverseCoin[] = []
  for (const m of markets) {
    const mint = solana.get(m.id)
    if (!mint) continue
    all.push({
      coingeckoId: m.id,
      symbol: m.symbol.toUpperCase().replace(/X$/, 'x'),
      name: m.name,
      ...deriveStock(m.symbol, m.name),
      mint,
      priceUsd: m.current_price,
      volume24hUsd: m.total_volume,
      image: m.image,
    })
  }
  // Drop wrapped duplicates unless no non-wrapped coin has that ticker.
  const plain = new Set(all.filter((c) => !isWrapped(c.name)).map((c) => c.ticker))
  return all.filter((c) => !isWrapped(c.name) || !plain.has(c.ticker))
}

export function getUniverse(): Promise<UniverseCoin[]> {
  return cached('universe', UNIVERSE_TTL_MS, async () => {
    const markets = await cg<Market[]>('/coins/markets?vs_currency=usd&category=xstocks-ecosystem&per_page=250')
    const list = await cg<ListCoin[]>('/coins/list?include_platform=true')
    return buildUniverse(markets, list)
  })
}
