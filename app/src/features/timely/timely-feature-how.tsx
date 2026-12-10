import { View } from 'react-native'

import { CoinGeckoAttribution, Eyebrow, Page, Txt } from '@/features/timely/ui'

const SECTIONS: { title: string; body: string }[] = [
  {
    body: 'When you turn Timely on, it notes what each token in your wallet is worth, using CoinGecko prices. That is your lock point.',
    title: 'It remembers your bag',
  },
  {
    body: 'Open a paused app and Timely shows the Pause card first: your bag, how much it moved, and the top movers. Close the app, or hold the button for 2 seconds to open it anyway for 10 minutes. Opening them becomes a deliberate choice.',
    title: 'It asks you to pause',
  },
  {
    body: 'Timely checks prices every couple of minutes, when you wake the phone, and when the card opens. If your bag moves past your rule since the lock point, your apps open freely for 10 minutes and you get a notification. Checks can be delayed while the phone sleeps, so the notification may come late; the card always checks again when it opens.',
    title: 'It steps aside when the market moves',
  },
  {
    body: 'Only price moves count. Sending or receiving tokens after the lock does not change the measure. Tap "Lock again from now" to start a new lock point.',
    title: "Deposits don't count",
  },
  {
    body: 'If Timely cannot check prices within a few seconds, it lets you in rather than keep the card up.',
    title: 'It never traps you',
  },
  {
    body: "Timely sees only which app is opening. It does not read your screen, keystrokes or messages. Your wallet address is sent to Timely's price service to read your holdings; nothing else leaves the phone. Timely never moves funds.",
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
      <View className="gap-2">
        <Eyebrow>How it works</Eyebrow>
        <Txt accessibilityRole="header" role="display">
          A pause before the trade.
        </Txt>
      </View>
      {SECTIONS.map((s) => (
        <View className="gap-1" key={s.title}>
          <Txt role="heading">{s.title}</Txt>
          <Txt role="muted">{s.body}</Txt>
        </View>
      ))}
      <CoinGeckoAttribution prefix="Prices and 24h changes by" />
    </Page>
  )
}
