// Live smoke for Timely: calls the real /api/bag and /api/exit handlers against live RPC, CoinGecko and Jupiter.
// Builds an exit tx for the largest non-USDC holding but never signs or sends anything.
import { GET as bagGET } from '../api/bag.js'
import { POST as exitPOST } from '../api/exit.js'
import { ownerIsSoleSigner } from '../lib/exit.js'
import { USDC_MINT } from '../lib/config.js'

const owner = process.argv[2] ?? 'eMMEh84r6rodPg3QNKfUX8dhi34Swd1kChsrDG54obK'

const call = async (h: (r: Request) => Promise<Response>, url: string, body?: unknown) => {
  const res = await h(new Request(url, { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined }))
  return { status: res.status, body: (await res.json()) as any }
}

async function main() {
  console.log(`COINGECKO_API_KEY ${process.env.COINGECKO_API_KEY ? 'set (Pro onchain)' : 'not set (keyless GeckoTerminal)'}; SOLANA_RPC_URL ${process.env.SOLANA_RPC_URL ? 'set' : 'default public RPC'}`)
  const t0 = Date.now()
  const bag = await call(bagGET, `http://localhost/api/bag?owner=${owner}`)
  console.log(`BAG status=${bag.status} in ${Date.now() - t0} ms`)
  if (bag.status !== 200) { console.log(JSON.stringify(bag.body)); process.exit(1) }
  const b = bag.body
  console.log(`  asOf=${b.asOf} source=${b.source} totalUsd=$${b.totalUsd.toFixed(2)} other=${JSON.stringify(b.other)}`)
  for (const h of b.holdings) console.log(`  ${h.symbol.padEnd(6)} ${h.name.padEnd(14)} amount=${h.amount} dec=${h.decimals} price=$${h.priceUsd} usd=$${h.usd.toFixed(2)} 24h=${h.change24hPct == null ? 'null' : h.change24hPct.toFixed(2) + '%'} logo=${h.logo ? 'yes' : 'no'}`)

  const t1 = Date.now()
  const cachedBag = await call(bagGET, `http://localhost/api/bag?owner=${owner}`)
  console.log(`BAG (cached) status=${cachedBag.status} in ${Date.now() - t1} ms sameAsOf=${cachedBag.body.asOf === b.asOf}`)

  const bad = await call(bagGET, 'http://localhost/api/bag?owner=nope')
  console.log(`BAG bad owner: status=${bad.status} ${JSON.stringify(bad.body)}`)

  const target = b.holdings.find((h: any) => h.mint !== USDC_MINT)
  if (!target) { console.log('EXIT skipped: no non-USDC holding'); return }
  const ex = await call(exitPOST, 'http://localhost/api/exit', { owner, mints: [target.mint] })
  console.log(`EXIT ${target.symbol} status=${ex.status}`)
  for (const t of ex.body.txs ?? []) console.log(`  tx ${t.symbol} inAmountUi=${t.inAmountUi} expectedUsdcOut=${t.expectedUsdcOut} impact=${t.priceImpactPct.toFixed(4)}% base64len=${t.tx.length} ownerIsSoleSigner=${ownerIsSoleSigner(t.tx, owner)}`)
  for (const r of ex.body.refusals ?? []) console.log(`  refused ${r.mint}: ${r.reason}`)
  if (ex.status !== 200) console.log(JSON.stringify(ex.body))

  const usdc = await call(exitPOST, 'http://localhost/api/exit', { owner, mints: [USDC_MINT] })
  console.log(`EXIT usdc: status=${usdc.status} ${JSON.stringify(usdc.body)}`)
}
main().catch((e) => { console.error(e); process.exit(1) })
