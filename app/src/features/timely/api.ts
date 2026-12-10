import { PROXY_URL } from '@/features/timely/config'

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
  source: string
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

async function getJson<T>(path: string, timeoutMs = 12_000): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${PROXY_URL}${path}`, { signal: controller.signal })
    if (!res.ok) {
      let detail = ''
      try {
        const body = (await res.json()) as { error?: string }
        detail = body.error ?? ''
      } catch {
        // not JSON
      }
      throw new ApiError(detail || `HTTP ${res.status}`, res.status)
    }
    return (await res.json()) as T
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError('offline', 0)
  } finally {
    clearTimeout(timer)
  }
}

/** The wallet's holdings valued with CoinGecko prices (via the proxy). */
export const fetchBag = (owner: string) =>
  getJson<Bag>(`/api/bag?owner=${encodeURIComponent(owner)}&src=timely-app&t=${Date.now()}`)

/** Plain-words reason for a failed request. */
export function explainError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return "Couldn't reach Timely's price service. Check your connection and try again."
    if (e.status === 400) return "That wallet address doesn't look right."
    if (e.status === 502) return "CoinGecko didn't answer just now. Try again in a minute."
    return `Something went wrong (${e.message}). Try again.`
  }
  return 'Something went wrong. Try again.'
}
