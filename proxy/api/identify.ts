import { HttpError, handle, readJson, OPTIONS as options } from '../lib/http.js'
import { identifyWithGemini, matchItems } from '../lib/identify.js'
import { getUniverse } from '../lib/universe.js'

export const POST = handle(async (req) => {
  if (!process.env.GEMINI_API_KEY) throw new HttpError(503, 'vision_unavailable', 'GEMINI_API_KEY is not configured')
  const { imageBase64, mimeType, kind } = await readJson<{ imageBase64?: string; mimeType?: string; kind?: string }>(req)
  if (!imageBase64 || !mimeType?.startsWith('image/') || (kind !== 'receipt' && kind !== 'product'))
    throw new HttpError(400, 'bad_request', 'need imageBase64, image mimeType, kind receipt|product')
  const [raw, universe] = await Promise.all([identifyWithGemini(imageBase64, mimeType, kind), getUniverse()])
  return { items: matchItems(raw, universe) }
})
export const OPTIONS = options
