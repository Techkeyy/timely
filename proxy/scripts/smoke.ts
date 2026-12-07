// Live smoke test: calls the real handlers against live public APIs.
import { GET as universeGET } from '../api/universe.js'
import { POST as verdictPOST } from '../api/verdict.js'
import { POST as basketPOST } from '../api/basket.js'
import { POST as identifyPOST } from '../api/identify.js'

const call = async (h: (r: Request) => Promise<Response>, body?: unknown) => {
  const res = await h(new Request('http://localhost/x', { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined }))
  return { status: res.status, body: await res.json() }
}

async function main() {
const u = await call(universeGET)
const coins = u.body as { coingeckoId: string; symbol: string; kind: string; mint: string; volume24hUsd: number | null; ticker: string; company: string }[]
console.log(`UNIVERSE status=${u.status} count=${coins.length} withMint=${coins.filter((c) => c.mint).length} kinds=${JSON.stringify(Object.fromEntries(['stock', 'etf', 'commodity'].map((k) => [k, coins.filter((c) => c.kind === k).length])))}`)
console.log('sample', JSON.stringify(coins.find((c) => c.symbol === 'AAPLx')))

const id = (sym: string) => coins.find((c) => c.symbol === sym)!
// Thinnest candidate: lowest 24h volume among non-wrapped stocks with a price
const thinCandidates = coins.filter((c) => c.kind === 'stock' && c.volume24hUsd != null).sort((a, b) => a.volume24hUsd! - b.volume24hUsd!)
const thin = thinCandidates.find((c) => c.symbol === 'UBERx') ?? thinCandidates[0]

const ids = [id('AAPLx').coingeckoId, id('KOx').coingeckoId, thin.coingeckoId]
const v = await call(verdictPOST, { coingeckoIds: ids })
console.log(`VERDICT status=${v.status}`)
for (const x of v.body as any[]) {
  console.log(`  ${x.symbol}: ${x.verdict} liq=$${x.solana.liquidityUsd} vol24h=$${x.solana.volume24hUsd} dex=${x.solana.topPoolDex} price=${x.priceUsd} ref=${JSON.stringify(x.reference)} premium=${x.premiumPct == null ? null : x.premiumPct.toFixed(2) + '%'} weekend=${JSON.stringify(x.weekendMove)} controls=${JSON.stringify(x.issuerControls)} reasons=${JSON.stringify(x.reasons)} asOf=${x.asOf}`)
}

const owner = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const b = await call(basketPOST, { owner, inputMint: usdc, lines: [id('AAPLx'), id('KOx'), thin].map((c) => ({ mint: c.mint, usd: 1 })) })
console.log(`BASKET status=${b.status} txs=${b.body.txs?.length} refused=${b.body.refused?.length}`)
for (const t of b.body.txs ?? []) console.log(`  tx ${t.symbol} usd=${t.usd} quote=${JSON.stringify(t.quote)} base64len=${t.swapTransaction.length}`)
for (const r of b.body.refused ?? []) console.log(`  refused ${r.mint}: ${r.reason}`)
if (b.status !== 200) console.log(JSON.stringify(b.body))

const bad = await call(basketPOST, { owner, inputMint: usdc, lines: [{ mint: 'NotAMint111', usd: 1 }] })
console.log(`BASKET not-in-universe: status=${bad.status} ${JSON.stringify(bad.body)}`)

if (process.env.GEMINI_API_KEY) {
  const img = process.env.SMOKE_IMAGE
  if (!img) console.log('IDENTIFY SKIPPED (set SMOKE_IMAGE=path to run)')
  else {
    const { readFileSync } = await import('node:fs')
    const r = await call(identifyPOST, { imageBase64: readFileSync(img).toString('base64'), mimeType: 'image/jpeg', kind: 'product' })
    console.log('IDENTIFY', r.status, JSON.stringify(r.body, null, 1))
  }
} else {
  const r = await call(identifyPOST, { imageBase64: 'x', mimeType: 'image/jpeg', kind: 'receipt' })
  console.log(`IDENTIFY SKIPPED (no GEMINI_API_KEY); handler returns ${r.status} ${JSON.stringify(r.body)}`)
}
}
main().catch((e) => { console.error(e); process.exit(1) })
