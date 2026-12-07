import { buildBasket } from '../lib/basketService'
import { handle, readJson, OPTIONS as options } from '../lib/http'

export const POST = handle(async (req) => buildBasket(await readJson(req)))
export const OPTIONS = options
