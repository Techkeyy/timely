import { Text, View } from 'react-native'

import { CoinGeckoAttribution, Eyebrow, Page, Txt } from '@/features/timely/ui'

const SECTIONS: { title: string; body: string }[] = [
  {
    body: 'When you turn Timely on, it notes what each token in your wallet is worth, using CoinGecko prices. That is your lock point.',
    title: 'It remembers your bag',
  },
  {
    body: 'Open a paused app and the Pause card comes up first: your bag, how much it moved, and the market. Close the app, or tap Open anyway: Timely asks why, waits 10 seconds (30 for the second time today, 60 after that), then you hold a button for 2 seconds. The app is then open for 10 minutes. Opening them becomes a deliberate choice.',
    title: 'It asks you to pause',
  },
  {
    body: 'Timely checks prices every couple of minutes, when you wake the phone, and when the card opens. When your rule comes true, your apps open freely for 10 minutes and you get a notification saying why. Checks can be delayed while the phone sleeps, so the notification may come late; the card always checks again when it opens.',
    title: 'It steps aside when the market moves',
  },
  {
    body: 'Sign a short pledge with your wallet and the card loses Open anyway until the time you pick. Your rule, your daily window and an emergency open (after a 3-minute wait) still work. Your rule and paused apps can’t be changed until it ends.',
    title: 'Strict mode, if you want it',
  },
  {
    body: 'Only price moves count. Sending or receiving tokens after the lock does not change the measure. Tap "Lock again from now" to start a new lock point.',
    title: 'Deposits don’t count',
  },
  {
    body: 'If Timely cannot check prices within a few seconds, it lets you in rather than keep the card up. Turning off either of Timely’s two permissions, or uninstalling Timely, turns the card off.',
    title: 'It never traps you',
  },
  {
    body: "Timely sees only which app is opening. It does not read your screen, keystrokes or messages. Your wallet address is sent to Timely's price service to read your holdings; your Insights stay on this phone. Timely never moves funds by itself: Move to USDC builds swaps that you approve in your own wallet.",
    title: 'What it sees',
  },
  {
    body: 'Timely is a habit tool, not financial advice.',
    title: 'Not advice',
  },
]

export function TimelyFeatureHow() {
  return (
    <Page>
      <View className="gap-3 pt-2">
        <Eyebrow>How it works</Eyebrow>
        <Txt accessibilityRole="header" role="display">
          A pause before the trade.
        </Txt>
      </View>
      {SECTIONS.map((s, i) => (
        <View className="flex-row gap-4 border-t border-border pt-5" key={s.title}>
          <Text className="w-7 pt-0.5 font-mono-medium text-[13px] text-faint">{String(i + 1).padStart(2, '0')}</Text>
          <View className="flex-1 gap-1.5">
            <Txt role="heading">{s.title}</Txt>
            <Txt role="muted">{s.body}</Txt>
          </View>
        </View>
      ))}
      <CoinGeckoAttribution prefix="Prices and 24h changes by" />
    </Page>
  )
}
