import type { Address } from '@solana/kit'
import { Text, View } from 'react-native'

import { shortAddress } from '@/features/timely/format'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'

const withSkr = (domain: string) => (domain.toLowerCase().endsWith('.skr') ? domain : `${domain}.skr`)

/**
 * The wallet's .skr name (or short address) and whether it holds a Seeker Genesis Token. Both are
 * mainnet reads; any error or loading state falls back to the short address and no badge.
 * Cosmetic only: nothing in Timely is gated on it.
 */
export function useSeekerIdentity(address: string) {
  const domain = useGetPrimarySkrDomain(address as Address)
  const sgt = useHasSeekerGenesisToken(address as Address)
  const name = typeof domain.data === 'string' && domain.data.length > 0 ? withSkr(domain.data) : null
  return { isSeeker: sgt.data === true, name: name ?? shortAddress(address), skr: name != null }
}

/** Small outlined "Seeker" mark. */
export function SeekerBadge() {
  return (
    <View
      accessibilityLabel="Seeker Genesis Token holder"
      accessible
      className="flex-row items-center gap-1.5 rounded-full border border-separator px-2.5 py-0.5"
    >
      <View className="h-1.5 w-1.5 rounded-full bg-foreground" />
      <Text className="font-mono text-[11px] uppercase tracking-[1.5px] text-foreground">Seeker</Text>
    </View>
  )
}

/** "Watching name.skr  [SEEKER]" line for home and settings. */
export function SeekerWalletTag({ address, prefix = 'Watching' }: { address: string; prefix?: string }) {
  const { isSeeker, name } = useSeekerIdentity(address)
  return (
    <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
      <Text className="font-body text-base leading-6 text-muted">
        {prefix ? `${prefix} ` : ''}
        <Text className="font-mono text-foreground">{name}</Text>
      </Text>
      {isSeeker ? <SeekerBadge /> : null}
    </View>
  )
}
