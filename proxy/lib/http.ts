export const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...CORS },
  })
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, public detail = '') {
    super(code)
  }
}

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS })

/** Wrap a handler so thrown HttpErrors / unexpected errors become {error, detail} JSON. */
export function handle(fn: (req: Request) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    try {
      return json(await fn(req))
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code, detail: e.detail }, e.status)
      return json({ error: 'internal_error', detail: String((e as Error)?.message ?? e) }, 500)
    }
  }
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T
  } catch {
    throw new HttpError(400, 'bad_request', 'body must be valid JSON')
  }
}

const cache = new Map<string, { at: number; value: unknown }>()
/** Tiny in-memory TTL cache (per serverless instance). Failed loads are not cached. */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T
  const value = await load()
  cache.set(key, { at: Date.now(), value })
  return value
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** fetch JSON with retry on 429/5xx (exponential backoff). */
export async function fetchJson<T>(url: string, init: RequestInit = {}, retries = 3): Promise<T> {
  let lastStatus = 0
  for (let i = 0; i <= retries; i++) {
    const res = await fetch(url, init)
    if (res.ok) return (await res.json()) as T
    lastStatus = res.status
    if (res.status !== 429 && res.status < 500) {
      throw new HttpError(502, 'upstream_error', `${new URL(url).host} returned ${res.status}: ${(await res.text()).slice(0, 200)}`)
    }
    await sleep(1500 * 2 ** i)
  }
  throw new HttpError(502, 'upstream_error', `${new URL(url).host} returned ${lastStatus} after retries`)
}
