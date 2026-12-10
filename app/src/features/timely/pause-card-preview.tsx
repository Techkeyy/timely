import { Text, View } from 'react-native'

/**
 * A drawing of the native Pause card (HodlLockActivity) for the Welcome screen: same colours,
 * same order (eyebrow, "Pause.", the app, the bag line, top holdings, the rule, "Nothing to do
 * right now.", Close / Open anyway, attribution). Labelled EXAMPLE: the numbers are not the user's.
 */
const BG = '#12110E'
const INK = '#F1ECE0'
const MUTED = '#A29C8B'
const LINE = '#3D3A32'

const ROWS: [string, string, string][] = [
  ['SOL', '$318.40', '−1.8%'],
  ['JUP', '$61.25', '+0.6%'],
  ['USDC', '$32.65', '0.0%'],
]

export function PauseCardPreview() {
  return (
    <View
      accessibilityLabel="Example of the Pause card. Pause. You opened Phantom. Your bag 412 dollars 30, down 1.2 percent since you locked. Nothing to do right now. Close Phantom, or Open anyway."
      accessible
      className="self-center overflow-hidden rounded-[32px] border-[6px]"
      style={{ backgroundColor: BG, borderColor: '#24221D', maxWidth: 330, width: '88%' }}
    >
      <View className="gap-1 px-6 pb-6 pt-7">
        <Text className="font-mono text-[10px] tracking-[2.4px]" style={{ color: MUTED }}>
          TIMELY · EXAMPLE
        </Text>
        <Text className="font-display-regular text-[46px] leading-[52px]" style={{ color: INK }}>
          Pause.
        </Text>
        <Text className="font-body text-[17px] leading-6" style={{ color: INK }}>
          You opened Phantom.
        </Text>

        <Text className="mt-4 font-body text-[15px]" style={{ color: INK }}>
          Your bag <Text className="font-mono-medium">$412.30</Text>
          <Text style={{ color: MUTED }}> · −1.2% since you locked</Text>
        </Text>
        <View className="mt-1">
          {ROWS.map(([sym, val, ch]) => (
            <View className="flex-row items-center py-[3px]" key={sym}>
              <Text className="flex-1 font-mono text-[13px]" style={{ color: INK }}>
                {sym}
              </Text>
              <Text className="font-mono text-[13px]" style={{ color: INK }}>
                {val}
              </Text>
              <Text className="w-16 text-right font-mono text-[13px]" style={{ color: MUTED }}>
                {ch}
              </Text>
            </View>
          ))}
        </View>
        <Text className="mt-3 font-body text-[13px] leading-[18px]" style={{ color: MUTED }}>
          Opens by itself if your bag moves 5% either way since you locked.
        </Text>

        <Text className="mt-4 font-body text-[17px]" style={{ color: INK }}>
          Nothing to do right now.
        </Text>
        <View className="mt-3 h-12 items-center justify-center rounded-[12px]" style={{ backgroundColor: INK }}>
          <Text className="font-body-semibold text-[15px]" style={{ color: BG }}>
            Close Phantom
          </Text>
        </View>
        <View className="mt-2 h-12 items-center justify-center rounded-[12px] border" style={{ borderColor: LINE }}>
          <Text className="font-body-medium text-[15px]" style={{ color: INK }}>
            Open anyway
          </Text>
        </View>
        <Text className="mt-3 font-body text-[11px]" style={{ color: MUTED }}>
          Prices: CoinGecko · checked just now
        </Text>
      </View>
    </View>
  )
}
