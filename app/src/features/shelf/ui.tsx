import { Linking, Pressable, Text } from 'react-native'

export const openUrl = (url: string) => void Linking.openURL(url)

export function LinkText({ children, url }: { children: string; url: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => openUrl(url)}>
      <Text className="text-sm text-blue-600 underline dark:text-blue-400">{children}</Text>
    </Pressable>
  )
}

export function CoinGeckoAttribution() {
  return (
    <Text className="text-xs text-neutral-500">
      Data by{' '}
      <Text className="text-blue-600 underline" onPress={() => openUrl('https://www.coingecko.com')}>
        CoinGecko
      </Text>
    </Text>
  )
}

export const usd = (n: number | null | undefined, digits = 2) =>
  n == null
    ? 'unavailable'
    : `$${n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`
