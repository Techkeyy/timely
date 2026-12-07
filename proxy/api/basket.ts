import { buildBasket } from '../lib/basketService.js'
import { handle, readJson, OPTIONS as options } from '../lib/http.js'

export const POST = handle(async (req) => buildBasket(await readJson(req)))
export const OPTIONS = options
