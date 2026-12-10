import { Text, View } from 'react-native'

import { signedPct, usd } from '@/features/timely/format'
import { Txt } from '@/features/timely/ui'

export interface BagRow {
  mint: string
  symbol: string
  name: string
  usd: number
  change24hPct: number | null
}

/** Holdings list: symbol and name, value, CoinGecko 24h change. */
export function HoldingRows({ limit, rows }: { limit: number; rows: BagRow[] }) {
  const shown = [...rows].sort((a, b) => b.usd - a.usd).slice(0, limit)
  return (
    <View>
      <View className="flex-row justify-between pb-2">
        <Text className="font-mono text-[11px] uppercase tracking-[1.5px] text-faint">Token</Text>
        <Text className="font-mono text-[11px] uppercase tracking-[1.5px] text-faint">Value · 24h</Text>
      </View>
      {shown.map((h) => (
        <View
          accessibilityLabel={`${h.symbol} ${usd(h.usd)}${h.change24hPct != null ? `, ${signedPct(h.change24hPct)} in 24 hours` : ''}`}
          accessible
          className="min-h-14 flex-row items-center gap-3 border-t border-border py-2.5"
          key={h.mint}
        >
          <View className="flex-1">
            <Text className="font-mono-medium text-base text-foreground" numberOfLines={1}>
              {h.symbol}
            </Text>
            {h.name ? (
              <Text className="font-body text-sm text-muted" numberOfLines={1}>
                {h.name}
              </Text>
            ) : null}
          </View>
          <Text className="font-mono-medium text-base text-foreground" style={{ fontVariant: ['tabular-nums'] }}>
            {usd(h.usd)}
          </Text>
          <Text className="w-20 text-right font-mono text-sm text-muted" style={{ fontVariant: ['tabular-nums'] }}>
            {h.change24hPct != null ? signedPct(h.change24hPct) : '—'}
          </Text>
        </View>
      ))}
      {rows.length > shown.length ? (
        <Txt className="pt-2" role="caption">
          and {rows.length - shown.length} more
        </Txt>
      ) : null}
    </View>
  )
}

export function otherLine(other?: { dustCount?: number; unpricedCount?: number }) {
  if (!other) return null
  const parts: string[] = []
  if (other.dustCount) parts.push(`${other.dustCount} small balance${other.dustCount === 1 ? '' : 's'} under $0.50`)
  if (other.unpricedCount)
    parts.push(`${other.unpricedCount} token${other.unpricedCount === 1 ? '' : 's'} without a CoinGecko price`)
  return parts.length ? `Not counted: ${parts.join(', ')}.` : null
}
