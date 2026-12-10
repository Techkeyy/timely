import Ionicons from '@expo/vector-icons/Ionicons'
import { cn } from 'heroui-native/utils'
import { type ComponentProps, type ReactNode, useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useCSSVariable } from 'uniwind'

import type { CoinMoveRule, MoveDirection, PriceCrossRule, Rules, StoredBag } from '../../../modules/hodl-lock'
import { pctText, signedPct, usd } from '@/features/timely/format'
import {
  bagDownSentence,
  bagUpSentence,
  coinMoveSentence,
  coinOptions,
  conditionCount,
  crossLine,
  crossSentence,
  defaultCross,
  MAX_CONDITIONS,
  PCT_STEPS,
  priceStep,
  quoteFor,
  quoteLine,
  roundTo,
  stepPct,
} from '@/features/timely/rules'
import { Chip, Txt } from '@/features/timely/ui'

type IconName = ComponentProps<typeof Ionicons>['name']

/** Live context for the sentences: the last bag (with CoinGecko market coins) and the move since lock. */
export interface BuilderContext {
  bag: StoredBag | null
  movePct: number | null
  solOnly: boolean
}

/**
 * "Open my apps when ANY of these happens": one card per condition, an "or" between cards, and an
 * add row. Edits the market part of the rule; the daily window is its own panel.
 */
export function RuleBuilder({
  ctx,
  onChange,
  rules,
}: {
  ctx: BuilderContext
  onChange: (next: Rules) => void
  rules: Rules
}) {
  const options = coinOptions(ctx.bag)
  const count = conditionCount(rules)
  const full = count >= MAX_CONDITIONS
  const set = (patch: Partial<Rules>) => onChange({ ...rules, ...patch })

  const cards: ReactNode[] = []
  if (rules.bagUpPct != null) {
    const v = rules.bagUpPct
    cards.push(
      <ConditionCard
        icon="trending-up"
        key="bagUp"
        label={ctx.solOnly ? 'SOL goes up' : 'Bag goes up'}
        now={bagNow(ctx)}
        onRemove={() => set({ bagUpPct: null })}
        sentence={bagUpSentence(v, ctx.solOnly)}
      >
        <PctStepper onChange={(n) => set({ bagUpPct: n })} prefix="+" value={v} />
      </ConditionCard>,
    )
  }
  if (rules.bagDownPct != null) {
    const v = rules.bagDownPct
    cards.push(
      <ConditionCard
        icon="trending-down"
        key="bagDown"
        label={ctx.solOnly ? 'SOL goes down' : 'Bag goes down'}
        now={bagNow(ctx)}
        onRemove={() => set({ bagDownPct: null })}
        sentence={bagDownSentence(v, ctx.solOnly)}
      >
        <PctStepper onChange={(n) => set({ bagDownPct: n })} prefix="−" value={v} />
      </ConditionCard>,
    )
  }
  rules.coinMoves.forEach((m, i) => {
    const update = (patch: Partial<CoinMoveRule>) =>
      set({ coinMoves: rules.coinMoves.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
    cards.push(
      <ConditionCard
        icon="pulse"
        key={`move-${i}`}
        label="A coin moves"
        now={quoteLine(m.symbol, quoteFor(m.key, ctx.bag))}
        onRemove={() => set({ coinMoves: rules.coinMoves.filter((_, j) => j !== i) })}
        sentence={coinMoveSentence(m)}
      >
        <CoinPicker
          onPick={(o) => update({ key: o.key, symbol: o.symbol })}
          options={options}
          selected={m.key}
          symbol={m.symbol}
        />
        <Segmented<MoveDirection>
          onChange={(d) => update({ direction: d })}
          options={[
            { label: 'Up', value: 'up' },
            { label: 'Down', value: 'down' },
            { label: 'Either way', value: 'either' },
          ]}
          value={m.direction}
        />
        <PctStepper onChange={(n) => update({ pct: n })} suffix=" in 24h" value={m.pct} />
      </ConditionCard>,
    )
  })
  rules.priceCrosses.forEach((p, i) => {
    const side: 'above' | 'below' = p.above != null ? 'above' : 'below'
    const target = p.above ?? p.below ?? 0
    const q = quoteFor(p.key, ctx.bag)
    const update = (next: PriceCrossRule) =>
      set({ priceCrosses: rules.priceCrosses.map((x, j) => (j === i ? next : x)) })
    const withTarget = (s: 'above' | 'below', v: number) =>
      s === 'above' ? { above: v, below: null } : { above: null, below: v }
    cards.push(
      <ConditionCard
        icon="flag-outline"
        key={`cross-${i}`}
        label="A coin crosses a price"
        now={crossLine(p, q)}
        onRemove={() => set({ priceCrosses: rules.priceCrosses.filter((_, j) => j !== i) })}
        sentence={crossSentence(p)}
      >
        <CoinPicker
          onPick={(o) => {
            const nq = quoteFor(o.key, ctx.bag)
            const v = nq ? defaultCross(nq.priceUsd, side) : target
            update({ key: o.key, symbol: o.symbol, ...withTarget(side, v) })
          }}
          options={options}
          selected={p.key}
          symbol={p.symbol}
        />
        <Segmented<'above' | 'below'>
          onChange={(s) => update({ ...p, ...withTarget(s, q ? defaultCross(q.priceUsd, s) : target) })}
          options={[
            { label: 'Goes above', value: 'above' },
            { label: 'Goes below', value: 'below' },
          ]}
          value={side}
        />
        <PriceField
          onChange={(v) => update({ ...p, ...withTarget(side, v) })}
          step={priceStep(q?.priceUsd ?? target)}
          value={target}
        />
      </ConditionCard>,
    )
  })

  const firstCoin = options[0]
  const addMove = () => {
    if (!firstCoin) return
    set({
      coinMoves: [...rules.coinMoves, { direction: 'down', key: firstCoin.key, pct: 5, symbol: firstCoin.symbol }],
    })
  }
  const addCross = () => {
    if (!firstCoin) return
    const q = quoteFor(firstCoin.key, ctx.bag)
    if (!q) return
    set({
      priceCrosses: [
        ...rules.priceCrosses,
        { above: defaultCross(q.priceUsd, 'above'), below: null, key: firstCoin.key, symbol: firstCoin.symbol },
      ],
    })
  }

  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text className="font-mono text-[11px] uppercase tracking-[2.4px] text-muted">Custom rule</Text>
        <Txt role="title">Open my apps when any of these happens</Txt>
      </View>

      {cards.length === 0 ? (
        <View className="rounded-[20px] border border-dashed border-separator p-5">
          <Txt role="muted">No market conditions yet. Add one below, or use only the daily open window.</Txt>
        </View>
      ) : (
        cards.map((card, i) => (
          <View className="gap-4" key={`wrap-${i}`}>
            {i > 0 ? <OrDivider /> : null}
            {card}
          </View>
        ))
      )}

      {full ? (
        <Txt role="caption">
          That’s {MAX_CONDITIONS} conditions, the most a rule can hold. Remove one to add another.
        </Txt>
      ) : (
        <View className="gap-2">
          <Txt role="caption">Add a condition</Txt>
          <View className="flex-row flex-wrap gap-2">
            {rules.bagUpPct == null ? (
              <AddButton
                icon="trending-up"
                label={ctx.solOnly ? 'SOL goes up' : 'Bag goes up'}
                onPress={() => set({ bagUpPct: 5 })}
              />
            ) : null}
            {rules.bagDownPct == null ? (
              <AddButton
                icon="trending-down"
                label={ctx.solOnly ? 'SOL goes down' : 'Bag goes down'}
                onPress={() => set({ bagDownPct: 5 })}
              />
            ) : null}
            {firstCoin ? <AddButton icon="pulse" label="A coin moves" onPress={addMove} /> : null}
            {firstCoin && quoteFor(firstCoin.key, ctx.bag) ? (
              <AddButton icon="flag-outline" label="A coin crosses a price" onPress={addCross} />
            ) : null}
          </View>
          {!firstCoin ? <Txt role="caption">Coin conditions appear after Timely’s first price check.</Txt> : null}
        </View>
      )}
    </View>
  )
}

function bagNow(ctx: BuilderContext) {
  if (!ctx.bag) return 'Not checked yet.'
  const what = ctx.solOnly ? 'SOL' : 'Your bag'
  const move = ctx.movePct != null ? `, ${signedPct(ctx.movePct)} since you locked` : ''
  return `${what} is ${usd(ctx.bag.totalUsd)} now${move}.`
}

/** One condition: what it is, its controls, the live sentence and the current CoinGecko value. */
function ConditionCard({
  children,
  icon,
  label,
  now,
  onRemove,
  sentence,
}: {
  children: ReactNode
  icon: IconName
  label: string
  now: string
  onRemove: () => void
  sentence: string
}) {
  const [fg, muted] = useCSSVariable(['--color-foreground', '--color-muted'])
  return (
    <View className="gap-4 rounded-[20px] border border-border bg-surface p-5">
      <View className="flex-row items-center gap-3">
        <View className="h-9 w-9 items-center justify-center rounded-full bg-surface-tertiary">
          <Ionicons color={String(fg)} name={icon} size={18} />
        </View>
        <Text className="flex-1 font-mono text-xs uppercase tracking-[2px] text-muted">{label}</Text>
        <Pressable
          accessibilityLabel={`Remove: ${sentence}`}
          accessibilityRole="button"
          className="h-11 w-11 items-center justify-center rounded-full active:opacity-60"
          hitSlop={4}
          onPress={onRemove}
        >
          <Ionicons color={String(muted)} name="close" size={20} />
        </Pressable>
      </View>
      {children}
      <View accessibilityLiveRegion="polite" className="gap-1 border-t border-border pt-3">
        <Text className="font-display-regular text-xl leading-7 text-foreground">{sentence}</Text>
        <Text className="font-mono text-[13px] leading-5 text-muted">{now}</Text>
      </View>
    </View>
  )
}

function OrDivider() {
  return (
    <View
      accessibilityElementsHidden
      className="flex-row items-center gap-3"
      importantForAccessibility="no-hide-descendants"
    >
      <View className="h-px flex-1 bg-border" />
      <Text className="font-mono text-xs uppercase tracking-[3px] text-muted">or</Text>
      <View className="h-px flex-1 bg-border" />
    </View>
  )
}

function AddButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const [fg, muted] = useCSSVariable(['--color-foreground', '--color-muted'])
  return (
    <Pressable
      accessibilityLabel={`Add: ${label}`}
      accessibilityRole="button"
      className="min-h-12 flex-row items-center gap-2 rounded-full border border-dashed border-separator px-4 active:scale-[0.97] active:bg-surface-secondary"
      onPress={onPress}
    >
      <Ionicons color={String(fg)} name="add" size={18} />
      <Ionicons color={String(muted)} name={icon} size={16} />
      <Text className="font-body-medium text-[15px] text-foreground">{label}</Text>
    </Pressable>
  )
}

function RoundButton({
  disabled,
  icon,
  label,
  onPress,
}: {
  disabled?: boolean
  icon: IconName
  label: string
  onPress: () => void
}) {
  const [fg] = useCSSVariable(['--color-foreground'])
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className={cn(
        'h-12 w-12 items-center justify-center rounded-full border border-border bg-background active:scale-[0.95]',
        disabled && 'opacity-30',
      )}
      disabled={disabled}
      onPress={onPress}
    >
      <Ionicons color={String(fg)} name={icon} size={22} />
    </Pressable>
  )
}

/** − 5% + on the PCT_STEPS ladder. */
export function PctStepper({
  onChange,
  prefix = '',
  suffix = '',
  value,
}: {
  onChange: (v: number) => void
  prefix?: string
  suffix?: string
  value: number
}) {
  const min = PCT_STEPS[0]
  const max = PCT_STEPS[PCT_STEPS.length - 1]
  return (
    <View accessibilityLabel={`${pctText(value)} percent`} className="flex-row items-center gap-4">
      <RoundButton disabled={value <= min} icon="remove" label="Less" onPress={() => onChange(stepPct(value, -1))} />
      <View className="min-w-24 flex-row items-baseline justify-center">
        <Text className="font-mono-medium text-[32px] leading-10 text-foreground">
          {prefix}
          {pctText(value)}%
        </Text>
        {suffix ? <Text className="font-mono text-sm text-muted">{suffix}</Text> : null}
      </View>
      <RoundButton disabled={value >= max} icon="add" label="More" onPress={() => onChange(stepPct(value, 1))} />
    </View>
  )
}

/** A price with − / + on a tidy step, or typed on the numeric keypad (committed on done). */
function PriceField({ onChange, step, value }: { onChange: (v: number) => void; step: number; value: number }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [muted] = useCSSVariable(['--color-muted'])
  const shown = draft ?? String(value)
  const commit = () => {
    if (draft == null) return
    const n = Number(draft.replace(/[$,\s]/g, ''))
    setDraft(null)
    if (Number.isFinite(n) && n > 0) onChange(n)
  }
  return (
    <View className="flex-row items-center gap-3">
      <RoundButton
        disabled={value - step <= 0}
        icon="remove"
        label="Lower price"
        onPress={() => onChange(roundTo(value - step, step))}
      />
      <View className="flex-1 flex-row items-center border-b border-border pb-1">
        <Text className="font-mono-medium text-[28px] text-muted">$</Text>
        <TextInput
          accessibilityLabel="Price in US dollars"
          className="flex-1 font-mono-medium text-[28px] text-foreground"
          keyboardType="decimal-pad"
          onBlur={commit}
          onChangeText={setDraft}
          onSubmitEditing={commit}
          placeholderTextColor={String(muted)}
          returnKeyType="done"
          selectTextOnFocus
          value={shown}
        />
      </View>
      <RoundButton icon="add" label="Higher price" onPress={() => onChange(roundTo(value + step, step))} />
    </View>
  )
}

/** Held coins and BTC/ETH/SOL as a scrolling chip row. */
function CoinPicker({
  onPick,
  options,
  selected,
  symbol,
}: {
  onPick: (o: { key: string; symbol: string }) => void
  options: { key: string; symbol: string; name: string }[]
  selected: string
  symbol: string
}) {
  // Keep a coin that's no longer in the bag visible, so the row still shows what the rule uses.
  const list = options.some((o) => o.key === selected) ? options : [{ key: selected, name: symbol, symbol }, ...options]
  return (
    <ScrollView
      accessibilityRole="radiogroup"
      contentContainerClassName="gap-2 pr-2"
      horizontal
      showsHorizontalScrollIndicator={false}
    >
      {list.map((o) => (
        <Chip key={o.key} label={o.symbol} onPress={() => onPick(o)} selected={o.key === selected} />
      ))}
    </ScrollView>
  )
}

/** A row of equal segments (direction, above/below). */
function Segmented<T extends string>({
  onChange,
  options,
  value,
}: {
  onChange: (v: T) => void
  options: { label: string; value: T }[]
  value: T
}) {
  return (
    <View accessibilityRole="radiogroup" className="flex-row rounded-[14px] border border-separator p-1">
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            className={cn('min-h-12 flex-1 items-center justify-center rounded-[10px] px-2', on && 'bg-foreground')}
            key={o.value}
            onPress={() => onChange(o.value)}
          >
            <Text className={cn('font-body-medium text-[15px]', on ? 'text-background' : 'text-foreground')}>
              {o.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
