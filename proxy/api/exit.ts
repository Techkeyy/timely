import { buildExit } from '../lib/exit.js'
import { handle, readJson, OPTIONS as options } from '../lib/http.js'

export const POST = handle(async (req) => buildExit(await readJson(req)))
export const OPTIONS = options
