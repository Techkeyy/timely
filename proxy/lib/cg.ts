import { HttpError, fetchJson } from './http.js'

const PRO = 'https://pro-api.coingecko.com/api/v3'
const PUBLIC = 'https://api.coingecko.com/api/v3'
const GECKOTERMINAL = 'https://api.geckoterminal.com/api/v2'

const key = () => process.env.COINGECKO_API_KEY?.trim() || undefined

/**
 * How the key authenticates. Paid plans (Analyst/Lite/Pro) use the pro host with x-cg-pro-api-key;
 * Demo keys use the public host with x-cg-demo-api-key. We try pro first and remember what works,
 * so a key of either kind (or no key) keeps the app running.
 */
type Mode = 'pro' | 'demo' | 'none'
let mode: Mode | null = null
const isAuthError = (e: unknown) => e instanceof HttpError && / returned (400|401|403):/.test(e.detail ?? '')

function base(m: Mode, onchainPath: boolean): { url: string; headers: Record<string, string> } {
  const k = key()
  if (m === 'pro' && k) return { url: `${PRO}${onchainPath ? '/onchain' : ''}`, headers: { 'x-cg-pro-api-key': k } }
  if (m === 'demo' && k) return { url: `${PUBLIC}${onchainPath ? '/onchain' : ''}`, headers: { 'x-cg-demo-api-key': k } }
  return { url: onchainPath ? GECKOTERMINAL : PUBLIC, headers: {} }
}

async function call<T>(path: string, onchainPath: boolean): Promise<T> {
  const order: Mode[] = !key() ? ['none'] : mode ? [mode] : ['pro', 'demo', 'none']
  let last: unknown
  for (const m of order) {
    const b = base(m, onchainPath)
    try {
      const out = await fetchJson<T>(`${b.url}${path}`, { headers: b.headers })
      if (key() && mode !== m) {
        mode = m
        console.log(`[cg] key mode: ${m}`)
      }
      return out
    } catch (e) {
      last = e
      if (!isAuthError(e)) throw e
      console.warn(`[cg] ${m} auth failed: ${(e as HttpError).detail?.slice(0, 160)}`)
    }
  }
  throw last
}

/** /coins/* style endpoints. */
export const cg = <T>(path: string): Promise<T> => call<T>(path, false)

/**
 * Onchain (DEX pool) endpoints. Pro/Demo: /onchain/networks/... on the CoinGecko API.
 * Keyless: the same data from the public GeckoTerminal API at /networks/...
 */
export const onchain = <T>(path: string): Promise<T> => call<T>(path, true)

/** For the smoke script / logs: which mode the key resolved to (null until the first call). */
export const cgMode = () => mode
