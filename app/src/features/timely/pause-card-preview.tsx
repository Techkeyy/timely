import { Text, View } from 'react-native'

/**
 * A static drawing of the Pause card for the Welcome screen. Illustrative only: the numbers are
 * labelled as an example, not the user's data.
 */
export function PauseCardPreview() {
  return (
    <View
      accessibilityLabel="Example of the Pause card: Pause. You opened Phantom. Nothing to do right now."
      accessible
      className="gap-2 self-center rounded-[28px] px-6 py-7"
      style={{ backgroundColor: '#111111', maxWidth: 320, width: '86%' }}
    >
      <Text className="font-mono text-[11px] tracking-[2.5px]" style={{ color: '#A8A39A' }}>
        TIMELY · EXAMPLE
      </Text>
      <Text className="font-display-regular text-[40px] leading-[46px]" style={{ color: '#F4EFE6' }}>
        Pause.
      </Text>
      <Text className="font-body text-[16px]" style={{ color: '#F4EFE6' }}>
        You opened Phantom.
      </Text>
      <Text className="mt-2 font-body text-[14px]" style={{ color: '#F4EFE6' }}>
        Your bag $412.30 · −1.2% since you locked
      </Text>
      <Text className="font-body text-[13px]" style={{ color: '#A8A39A' }}>
        Opens by itself if your bag moves 5% either way.
      </Text>
      <Text className="mt-2 font-body text-[16px]" style={{ color: '#F4EFE6' }}>
        Nothing to do right now.
      </Text>
      <View className="mt-2 min-h-11 items-center justify-center rounded-xl" style={{ backgroundColor: '#F4EFE6' }}>
        <Text className="font-body-semibold text-[14px]" style={{ color: '#111111' }}>
          Close Phantom
        </Text>
      </View>
      <View
        className="min-h-11 items-center justify-center overflow-hidden rounded-xl border"
        style={{ borderColor: 'rgba(244,239,230,0.45)' }}
      >
        <View className="absolute bottom-0 left-0 top-0" style={{ backgroundColor: '#2F6B4A', width: '38%' }} />
        <Text className="font-body-semibold text-[14px]" style={{ color: '#F4EFE6' }}>
          Hold to open anyway
        </Text>
      </View>
      <Text className="mt-1 font-body text-[11px]" style={{ color: '#A8A39A' }}>
        Prices: CoinGecko
      </Text>
    </View>
  )
}
