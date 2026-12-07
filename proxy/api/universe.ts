import { handle, OPTIONS as options } from '../lib/http'
import { getUniverse } from '../lib/universe'

export const GET = handle(() => getUniverse())
export const OPTIONS = options
