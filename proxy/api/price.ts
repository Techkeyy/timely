import { cached, handle, OPTIONS as options } from '../lib/http.js'
import { solPriceUsd } from '../lib/jupiter.js'
import { marketCoins } from '../lib/bag.js'

// solUsd for the no-wallet / demo path; market (BTC/ETH/SOL from CoinGecko) for market-signal rules.
export const GET = handle(async () => {
  const [solUsd, market] = await Promise.all([
    cached('sol-usd', 60_000, solPriceUsd),
    marketCoins().catch(() => []),
  ])
  return { solUsd, market }
})
export const OPTIONS = options
