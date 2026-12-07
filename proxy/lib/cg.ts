import { fetchJson } from './http.js'

const PRO = 'https://pro-api.coingecko.com/api/v3'
const PUBLIC = 'https://api.coingecko.com/api/v3'
const GECKOTERMINAL = 'https://api.geckoterminal.com/api/v2'

const key = () => process.env.COINGECKO_API_KEY
const headers = (): Record<string, string> => (key() ? { 'x-cg-pro-api-key': key()! } : {})

/** /coins/* style endpoints. */
export function cg<T>(path: string): Promise<T> {
  return fetchJson<T>(`${key() ? PRO : PUBLIC}${path}`, { headers: headers() })
}

/**
 * Onchain (DEX pool) endpoints. Pro: /onchain/networks/... on the CoinGecko pro API.
 * Keyless: the same data from the public GeckoTerminal API at /networks/...
 */
export function onchain<T>(path: string): Promise<T> {
  return key()
    ? fetchJson<T>(`${PRO}/onchain${path}`, { headers: headers() })
    : fetchJson<T>(`${GECKOTERMINAL}${path}`)
}
