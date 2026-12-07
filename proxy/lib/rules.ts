import { REFUSE_LIQUIDITY_USD, REFUSE_VOLUME_USD, THIN_LIQUIDITY_USD } from './config.js'

export type VerdictLabel = 'ok' | 'thin' | 'refuse'

/** Core safety rule. Missing liquidity data (no pool) is refused. */
export function verdictRule(liquidityUsd: number | null, volume24hUsd: number | null): { verdict: VerdictLabel; reasons: string[] } {
  if (liquidityUsd == null) return { verdict: 'refuse', reasons: ['No Solana pool found for this token'] }
  const vol = volume24hUsd ?? 0
  const reasons: string[] = []
  if (liquidityUsd < REFUSE_LIQUIDITY_USD) reasons.push(`Pool liquidity $${Math.round(liquidityUsd)} is below $${REFUSE_LIQUIDITY_USD}`)
  if (vol < REFUSE_VOLUME_USD) reasons.push(`24h volume $${Math.round(vol)} is below $${REFUSE_VOLUME_USD}`)
  if (reasons.length) return { verdict: 'refuse', reasons }
  if (liquidityUsd < THIN_LIQUIDITY_USD) return { verdict: 'thin', reasons: [`Pool liquidity $${Math.round(liquidityUsd)} is below $${THIN_LIQUIDITY_USD}; expect price impact`] }
  return { verdict: 'ok', reasons: [] }
}

/** Premium of the token price over the reference share price, in percent. null when no reference. */
export function premiumPct(tokenUsd: number | null, referenceUsd: number | null | undefined): number | null {
  if (tokenUsd == null || referenceUsd == null || referenceUsd <= 0) return null
  return ((tokenUsd - referenceUsd) / referenceUsd) * 100
}
