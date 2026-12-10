import { buildBag, validateOwner } from '../lib/bag.js'
import { BAG_TTL_MS } from '../lib/config.js'
import { cached, handle, OPTIONS as options } from '../lib/http.js'

export const GET = handle(async (req) => {
  const owner = validateOwner(new URL(req.url).searchParams.get('owner'))
  return cached(`bag:${owner}`, BAG_TTL_MS, () => buildBag(owner))
})
export const OPTIONS = options
