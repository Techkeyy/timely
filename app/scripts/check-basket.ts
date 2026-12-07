// Run: npx tsx scripts/check-basket.ts
// Calls the live proxy /api/basket and decodes each tx with the SAME function the app uses.
import { getCompiledTransactionMessageDecoder } from '@solana/kit'
import { decodeSwapTransaction } from '../src/features/shelf/decode-swap-transaction'

const PROXY = process.env.EXPO_PUBLIC_PROXY_URL ?? 'https://shelf-proxy.vercel.app'
const OWNER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${PROXY}${path}`, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
  if (!res.ok) throw new Error(`${path} ${res.status}: ${await res.text()}`)
  return (await res.json()) as T
}

async function main() {
  const universe = (await (await fetch(`${PROXY}/api/universe`)).json()) as { symbol: string; mint: string }[]
  const aapl = universe.find((c) => c.symbol === 'AAPLx')
  if (!aapl) throw new Error('AAPLx not in universe')

  const basket = await post<{ txs: { symbol: string; swapTransaction: string }[]; refused: unknown[] }>('/api/basket', {
    inputMint: USDC,
    lines: [{ mint: aapl.mint, usd: 1 }],
    owner: OWNER,
  })
  console.log(`txs: ${basket.txs.length}, refused: ${JSON.stringify(basket.refused)}`)
  if (basket.txs.length === 0) process.exit(1)

  for (const t of basket.txs) {
    const tx = decodeSwapTransaction(t.swapTransaction)
    const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes)
    const feePayer = message.staticAccounts[0]
    const required = message.header.numSignerAccounts
    const signers = Object.keys(tx.signatures)
    console.log(`${t.symbol}: feePayer=${feePayer} signaturesRequired=${required} signerSlots=${signers.join(',')}`)
    if (feePayer !== OWNER || required !== 1 || signers.length !== 1 || signers[0] !== OWNER)
      throw new Error('user is not the only signer')
  }
  console.log('OK: user is fee payer and the only signer')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
