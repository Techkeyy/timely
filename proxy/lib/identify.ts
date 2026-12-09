import { HttpError, fetchJson } from './http.js'
import type { UniverseCoin } from './universe.js'

export interface IdentifiedItem {
  label: string
  brand: string
  parentCompany: string
  parentTicker: string | null
  match: { coingeckoId: string; symbol: string; mint: string } | null
  status: 'tokenized' | 'not_tokenized' | 'unknown'
}

interface RawItem { label: string; brand?: string; parentCompany?: string; parentTicker?: string | null }

// Same company, different listed share class.
const ALIASES: Record<string, string> = { GOOG: 'GOOGL', 'BRK.A': 'BRK.B', BRK: 'BRK.B', 'BRK-B': 'BRK.B', 'BRK-A': 'BRK.B' }

export const normalizeTicker = (t: string) => {
  const u = t.trim().toUpperCase().replace(/^\$/, '').replace(/^[A-Z]+:/, '')
  return ALIASES[u] ?? u
}

/** HARD allow-list: a match exists only if the ticker is in the universe. */
export function matchItems(raw: RawItem[], universe: UniverseCoin[]): IdentifiedItem[] {
  const byTicker = new Map(universe.map((c) => [c.ticker, c]))
  return raw.map((r) => {
    const parentTicker = r.parentTicker ? normalizeTicker(r.parentTicker) : null
    const coin = parentTicker ? byTicker.get(parentTicker) : undefined
    return {
      label: r.label,
      brand: r.brand ?? '',
      parentCompany: r.parentCompany ?? '',
      parentTicker,
      match: coin ? { coingeckoId: coin.coingeckoId, symbol: coin.symbol, mint: coin.mint } : null,
      status: coin ? 'tokenized' : parentTicker ? 'not_tokenized' : 'unknown',
    }
  })
}

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'What was seen, e.g. "Doritos Nacho 9oz"' },
          brand: { type: 'string' },
          parentCompany: { type: 'string', description: 'Ultimate publicly traded parent company, or empty string if private/unknown/store brand' },
          parentTicker: { type: ['string', 'null'], description: 'US ticker of the ultimate parent, null if private, unknown, or a store brand' },
        },
        required: ['label', 'brand', 'parentCompany', 'parentTicker'],
      },
    },
  },
  required: ['items'],
}

const PROMPTS = {
  receipt: 'This is a shopping receipt. List each distinct branded product line (expand abbreviations to the real product name when you are confident).',
  product: 'This is a photo of a product or products. List each distinct branded product visible.',
}

export async function identifyWithGemini(imageBase64: string, mimeType: string, kind: 'receipt' | 'product'): Promise<RawItem[]> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new HttpError(503, 'vision_unavailable', 'GEMINI_API_KEY is not configured')
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
  const prompt = `${PROMPTS[kind]} For each item give its brand and the ULTIMATE publicly traded parent company (the top-level listed company that owns the brand) and that company's US ticker (the ticker an American broker would use). Return parentTicker null and parentCompany "" if the brand is privately held, a store/private-label brand, or you are not sure. Never guess a ticker. Do not list the same product twice.`
  // Low thinking: this is lookup, not reasoning, and default thinking made a receipt take 40-70 s.
  // Gemini 3 also advises against temperature 0 (it can loop), so the default temperature is kept.
  const level = process.env.GEMINI_THINKING || 'low'
  const call = (thinking: boolean) =>
    fetchJson<{ candidates?: { content?: { parts?: { text?: string }[] } }[] }>(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: imageBase64 } }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: SCHEMA,
            ...(thinking ? { thinkingConfig: { thinkingLevel: level } } : {}),
          },
        }),
      },
      1,
    )
  const started = Date.now()
  let res
  try {
    res = await call(true)
  } catch (e) {
    // A model that rejects thinkingLevel answers 400; retry once without it rather than fail the scan.
    if (!(e instanceof HttpError) || !/returned 400/.test(e.message)) throw e
    res = await call(false)
  }
  console.log(`identify ${kind} via ${model} in ${Date.now() - started} ms`)
  const text = res.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')
  if (!text) throw new HttpError(502, 'vision_empty', 'Gemini returned no content')
  try {
    return (JSON.parse(text) as { items: RawItem[] }).items
  } catch {
    throw new HttpError(502, 'vision_bad_output', 'Gemini returned invalid JSON')
  }
}
