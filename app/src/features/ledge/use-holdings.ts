import { address, type Address } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { getUniverse, type UniverseCoin } from '@/features/ledge/api'
import { TOKEN_2022_PROGRAM } from '@/features/ledge/config'
import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'

export const useUniverse = () => useQuery({ queryFn: getUniverse, queryKey: ['universe'], staleTime: 5 * 60_000 })

export interface Holding {
  coin: UniverseCoin
  uiAmount: string
  valueUsd: number | null
}

interface ParsedTokenAccount {
  account: { data: { parsed: { info: { mint: string; tokenAmount: { uiAmountString: string } } } } }
}

/** xStock holdings on mainnet (Token-2022). Amounts use the parsed uiAmountString: xStocks have a scaledUiAmount extension. */
export function useHoldings(owner: Address | undefined) {
  const universe = useUniverse()
  return useQuery({
    enabled: !!owner && !!universe.data,
    queryFn: async (): Promise<Holding[]> => {
      const res = await mainnetRpc
        .getTokenAccountsByOwner(owner!, { programId: address(TOKEN_2022_PROGRAM) }, { encoding: 'jsonParsed' })
        .send()
      const byMint = new Map(universe.data!.map((c) => [c.mint, c]))
      const holdings: Holding[] = []
      for (const { account } of res.value as unknown as ParsedTokenAccount[]) {
        const { mint, tokenAmount } = account.data.parsed.info
        const coin = byMint.get(mint)
        const amount = Number(tokenAmount.uiAmountString)
        if (!coin || !(amount > 0)) continue
        holdings.push({
          coin,
          uiAmount: tokenAmount.uiAmountString,
          valueUsd: coin.priceUsd == null ? null : amount * coin.priceUsd,
        })
      }
      return holdings.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
    },
    queryKey: ['holdings', owner, universe.data?.length],
  })
}
