import { handle, OPTIONS as options } from '../lib/http.js'
import { getUniverse } from '../lib/universe.js'

export const GET = handle(() => getUniverse())
export const OPTIONS = options
