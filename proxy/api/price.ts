import { cached, handle, OPTIONS as options } from '../lib/http.js'
import { solPriceUsd } from '../lib/basket.js'

export const GET = handle(async () => ({ solUsd: await cached('sol-usd', 60_000, solPriceUsd) }))
export const OPTIONS = options
