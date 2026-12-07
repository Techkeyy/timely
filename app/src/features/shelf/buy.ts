import { address, getBase58Decoder, signature, type Address, type SignatureBytes } from '@solana/kit'
import type { SolanaClient } from '@/features/cluster/data-access/create-solana-client'
import { SOL_FEE_RESERVE, SOL_MINT, USDC_MINT } from '@/features/shelf/config'

type Rpc = SolanaClient['rpc']

/** USDC if it covers the total, else SOL (total + fee reserve), else an error message. */
export async function pickInputMint(
  rpc: Rpc,
  owner: Address,
  totalUsd: number,
): Promise<{ mint: string } | { error: string }> {
  const [tokens, lamports] = await Promise.all([
    rpc.getTokenAccountsByOwner(owner, { mint: address(USDC_MINT) }, { encoding: 'jsonParsed' }).send(),
    rpc.getBalance(owner, { commitment: 'confirmed' }).send(),
  ])
  const usdc = (
    tokens.value as unknown as {
      account: { data: { parsed: { info: { tokenAmount: { uiAmountString: string } } } } }
    }[]
  ).reduce((sum, t) => sum + Number(t.account.data.parsed.info.tokenAmount.uiAmountString), 0)
  if (usdc >= totalUsd) return { mint: USDC_MINT }

  const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd')
  const solUsd = res.ok ? ((await res.json()) as { solana?: { usd?: number } }).solana?.usd : undefined
  if (!solUsd) return { error: 'Could not price SOL right now. Try again, or add USDC.' }
  const needSol = (totalUsd / solUsd) * 1.05 + SOL_FEE_RESERVE
  if (Number(lamports.value) / 1e9 >= needSol) return { mint: SOL_MINT }
  return { error: `Add USDC or SOL: you need about $${totalUsd.toFixed(2)} in USDC, or ${needSol.toFixed(3)} SOL.` }
}

export type TxOutcome =
  { state: 'confirmed'; signature: string } | { state: 'failed'; signature: string; error: string }

export const toBase58 = (sig: SignatureBytes) => getBase58Decoder().decode(sig)

/** Poll signature statuses until each is confirmed/finalized, errored, or the timeout passes. */
export async function pollSignatures(rpc: Rpc, signatures: string[], timeoutMs = 60_000): Promise<TxOutcome[]> {
  const outcomes: (TxOutcome | undefined)[] = signatures.map(() => undefined)
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline && outcomes.some((o) => !o)) {
    const { value } = await rpc
      .getSignatureStatuses(signatures.map(signature), { searchTransactionHistory: true })
      .send()
    value.forEach((status, i) => {
      if (outcomes[i] || !status) return
      if (status.err)
        outcomes[i] = {
          error: JSON.stringify(status.err, (_, v) => (typeof v === 'bigint' ? v.toString() : v)),
          signature: signatures[i],
          state: 'failed',
        }
      else if (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized')
        outcomes[i] = { signature: signatures[i], state: 'confirmed' }
    })
    if (outcomes.some((o) => !o)) await new Promise((r) => setTimeout(r, 2000))
  }
  return outcomes.map(
    (o, i) =>
      o ?? { error: 'Not confirmed within 60 seconds. Check Solscan.', signature: signatures[i], state: 'failed' },
  )
}
