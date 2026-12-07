import { SOL_MINT } from './config.js'
import { checkLine, impactRefusal, inputAmount, jupQuote, jupSwap, solPriceUsd, validateRequest, verdictRefusal, type BasketLine, type Refusal } from './basket.js'
import { getUniverse } from './universe.js'
import { computeVerdict } from './verdict.js'

export async function buildBasket(body: { owner?: unknown; inputMint?: unknown; lines?: unknown }) {
  validateRequest(body.owner, body.inputMint, body.lines)
  const owner = body.owner as string
  const inputMint = body.inputMint as string
  const lines = body.lines as BasketLine[]
  const universe = await getUniverse()
  const solUsd = inputMint === SOL_MINT ? await solPriceUsd() : 1

  const txs: unknown[] = []
  const refused: Refusal[] = []
  const seen = new Set<string>()
  for (const line of lines) {
    const { coin, refusal } = checkLine(line, universe)
    if (!coin) { refused.push(refusal!); continue }
    if (seen.has(coin.mint)) { refused.push({ mint: coin.mint, reason: 'duplicate_line' }); continue }
    seen.add(coin.mint)
    // Server-side re-check: never trust the app's verdict.
    const vRefusal = verdictRefusal(coin.mint, await computeVerdict(coin))
    if (vRefusal) { refused.push(vRefusal); continue }
    const quote = await jupQuote(inputMint, coin.mint, inputAmount(inputMint, line.usd, solUsd)).catch((e: Error) => e)
    if (quote instanceof Error) { refused.push({ mint: coin.mint, reason: `no_route: ${quote.message}` }); continue }
    const iRefusal = impactRefusal(coin.mint, quote.priceImpactPct)
    if (iRefusal) { refused.push(iRefusal); continue }
    const { swapTransaction } = await jupSwap(owner, quote)
    txs.push({
      mint: coin.mint,
      symbol: coin.symbol,
      usd: line.usd,
      quote: { inAmount: quote.inAmount, outAmount: quote.outAmount, priceImpactPct: quote.priceImpactPct },
      swapTransaction,
    })
  }
  return { txs, refused }
}
