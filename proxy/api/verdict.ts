import { handle, readJson, OPTIONS as options } from '../lib/http.js'
import { verdicts } from '../lib/verdictService.js'

export const POST = handle(async (req) => verdicts((await readJson<{ coingeckoIds: unknown }>(req)).coingeckoIds))
export const OPTIONS = options
