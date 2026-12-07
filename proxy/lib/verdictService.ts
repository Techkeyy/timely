import { HttpError } from './http.js'
import { getUniverse } from './universe.js'
import { computeVerdict } from './verdict.js'

export async function verdicts(coingeckoIds: unknown) {
  if (!Array.isArray(coingeckoIds) || !coingeckoIds.length || coingeckoIds.length > 12 || coingeckoIds.some((x) => typeof x !== 'string'))
    throw new HttpError(400, 'bad_request', 'coingeckoIds must be a string array of 1-12 ids')
  const universe = await getUniverse()
  const coins = (coingeckoIds as string[]).map((id) => {
    const c = universe.find((u) => u.coingeckoId === id)
    if (!c) throw new HttpError(404, 'not_in_universe', id)
    return c
  })
  return Promise.all(coins.map(computeVerdict))
}
