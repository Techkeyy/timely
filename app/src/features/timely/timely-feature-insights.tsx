import { View } from 'react-native'

import { Hodl } from '../../../modules/hodl-lock'
import { BagLine, DayBars, ReasonBars } from '@/features/timely/insights-charts'
import { insightLine, useInsights } from '@/features/timely/insights-data'
import { signedPct, usd } from '@/features/timely/format'
import { Action, CardHeader, CoinGeckoAttribution, Eyebrow, Notice, Page, Panel, Stat, Txt } from '@/features/timely/ui'
import { useTimelyState } from '@/features/timely/use-timely-state'

export function TimelyFeatureInsights() {
  const { available, data } = useInsights()
  const { bag, state } = useTimelyState(30_000)
  const solOnly = bag ? bag.solOnly : (state?.owner ?? null) == null

  if (!available) {
    return (
      <Page>
        <Notice tone="error">This build doesn’t include Timely’s lock, so there is nothing recorded to show.</Notice>
      </Page>
    )
  }

  const s = data.stats
  const shown = s?.shown ?? 0
  const opened = s?.openedAnyway ?? 0
  const reasonTotal = s ? Object.values(s.reasons).reduce((a, b) => a + b, 0) : 0
  const autoOpens = s?.autoUnlocks ?? 0
  const windowOpens = s?.windowOpens ?? 0
  const change = data.bagChange
  const waitedAvg = opened > 0 && s ? Math.round(s.waitedSTotal / opened) : null

  return (
    <Page>
      {/* The headline */}
      <View className="gap-3 pt-2">
        <Eyebrow>Last 7 days</Eyebrow>
        {data.hasEvents ? (
          <Txt accessibilityRole="header" role="display">
            {insightLine(data, solOnly)}
          </Txt>
        ) : (
          <>
            <Txt accessibilityRole="header" role="display">
              Your first week starts now.
            </Txt>
            <Txt role="muted">
              Each time a paused app shows the Pause card, Timely counts it here: what you did, why, and what your bag
              did meanwhile. Everything stays on this phone.
            </Txt>
          </>
        )}
        {data.hasEvents && change && !change.priceOnly && !solOnly ? (
          <Txt role="caption">Value change includes any tokens sent or received.</Txt>
        ) : null}
      </View>

      {!data.hasEvents ? (
        <Action label="Show me the card" onPress={() => Hodl?.launchDemo()} variant="secondary" />
      ) : null}

      {data.hasEvents ? (
        <>
          {/* Headline numbers */}
          <Panel>
            <View className="flex-row gap-4">
              <Stat label="Paused you" value={String(shown)} />
              <Stat
                hint={data.keptPct != null ? `${data.keptPct}% of pauses kept` : undefined}
                label="Closed"
                value={String(s?.closed ?? 0)}
              />
            </View>
            <View className="h-px bg-border" />
            <View className="flex-row gap-4">
              <Stat
                hint={
                  (s?.emergency ?? 0) > 0
                    ? `+${s?.emergency} emergency open${s?.emergency === 1 ? '' : 's'}`
                    : waitedAvg != null
                      ? `waited ${waitedAvg} s on average`
                      : undefined
                }
                label="Opened anyway"
                value={String(opened)}
              />
              <Stat
                hint={
                  windowOpens > 0
                    ? `+${windowOpens} daily window${windowOpens === 1 ? '' : 's'}`
                    : 'your rule came true'
                }
                label="Opened by itself"
                value={String(autoOpens)}
              />
            </View>
            <Txt role="caption">
              Kept means the card came up and you didn’t open the app anyway: you closed it, went back or left.
            </Txt>
          </Panel>

          {/* Streak */}
          {data.streak != null ? (
            <Panel>
              <CardHeader eyebrow="Streak" />
              <View className="flex-row items-baseline gap-3">
                <Txt role="numeral">{String(data.streak)}</Txt>
                <Txt className="flex-1" role="body">
                  {data.streak === 1 ? 'day' : 'days'} in a row without opening anyway
                </Txt>
              </View>
              {data.streak === 0 ? (
                <Txt role="caption">You opened anyway today. A new streak starts tomorrow.</Txt>
              ) : null}
            </Panel>
          ) : null}

          {/* Per day */}
          <Panel>
            <CardHeader eyebrow="Pauses per day" />
            <DayBars days={data.days} />
          </Panel>

          {/* Reasons */}
          <Panel>
            <CardHeader eyebrow="Why you opened anyway" />
            {reasonTotal === 0 ? (
              <Txt role="muted">{opened === 0 ? 'You didn’t open anyway this week.' : 'No reasons recorded yet.'}</Txt>
            ) : (
              <ReasonBars reasons={s!.reasons} />
            )}
          </Panel>
        </>
      ) : null}

      {/* Bag line */}
      <Panel>
        <CardHeader eyebrow={solOnly ? 'SOL price this week' : 'Your bag this week'} />
        {data.history.length >= 2 ? (
          <>
            {change ? (
              <View className="flex-row flex-wrap items-baseline gap-x-3">
                <Txt role="numeral">{usd(change.lastUsd)}</Txt>
                <Txt role="muted">
                  {signedPct(change.pct)} {change.priceOnly || solOnly ? 'price move' : 'value change'}
                </Txt>
              </View>
            ) : null}
            <BagLine points={data.history} />
            <CoinGeckoAttribution asOf={data.history[data.history.length - 1].t} />
          </>
        ) : (
          <Txt role="muted">
            Timely saves your bag’s value at most every 10 minutes while it checks. The line appears after a couple of
            checks.
          </Txt>
        )}
      </Panel>

      <Txt className="px-1" role="caption">
        Recorded on this phone only. The demo card isn’t counted.
      </Txt>
    </Page>
  )
}
