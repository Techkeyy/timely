import { PROXY_URL } from '@/features/shelf/config'

export interface UniverseCoin {
  coingeckoId: string
  symbol: string
  name: string
  company: string
  ticker: string
  mint: string
  priceUsd: number | null
  volume24hUsd: number | null
  image: string
}

export interface IdentifiedItem {
  label: string
  brand: string
  parentCompany: string
  parentTicker: string | null
  match: { coingeckoId: string; symbol: string; mint: string } | null
  status: 'tokenized' | 'not_tokenized' | 'unknown'
}

export interface Verdict {
  coingeckoId: string
  symbol: string
  priceUsd: number | null
  asOf: string
  solana: { liquidityUsd: number | null; volume24hUsd: number | null }
  weekendMove: { pctSinceLastUsClose: number | null; usMarketOpen: boolean }
  reference: { ticker: string; priceUsd: number; marketState: string } | null
  premiumPct: number | null
  issuerControls: { permanentDelegate: boolean; pausable: boolean; transferHook: boolean }
  verdict: 'ok' | 'thin' | 'refuse'
  reasons: string[]
}

export interface BasketTx {
  mint: string
  symbol: string
  usd: number
  quote: { inAmount: string; outAmount: string; priceImpactPct: string }
  swapTransaction: string
}

export interface BasketResponse {
  txs: BasketTx[]
  refused: { mint: string; reason: string }[]
}

export class ProxyError extends Error {
  constructor(
    public status: number,
    public code: string,
    detail: string,
  ) {
    super(detail ? `${code}: ${detail}` : code)
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${PROXY_URL}${path}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method: body === undefined ? 'GET' : 'POST',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ProxyError(res.status, data.error ?? 'error', data.detail ?? '')
  return data as T
}

export const getUniverse = () => call<UniverseCoin[]>('/api/universe')
export const getSolUsd = () => call<{ solUsd: number }>('/api/price').then((r) => r.solUsd)
export const identify = (imageBase64: string, kind: 'receipt' | 'product') =>
  call<{ items: IdentifiedItem[] }>('/api/identify', { imageBase64, kind, mimeType: 'image/jpeg' })
export const getVerdicts = (coingeckoIds: string[]) => call<Verdict[]>('/api/verdict', { coingeckoIds })
export const buildBasket = (owner: string, inputMint: string, lines: { mint: string; usd: number }[]) =>
  call<BasketResponse>('/api/basket', { inputMint, lines, owner })
