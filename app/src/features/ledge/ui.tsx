import Ionicons from '@expo/vector-icons/Ionicons'
import { cn } from 'heroui-native/utils'
import { useState, type ReactNode } from 'react'
import { ActivityIndicator, Linking, Pressable, Text, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Line, Path } from 'react-native-svg'
import { useCSSVariable } from 'uniwind'

export const openUrl = (url: string) => void Linking.openURL(url)

/** Text roles. Sizes come from one small scale; fonts and colors come from the tokens in global.css. */
const TEXT = {
  body: 'font-body text-base leading-6 text-foreground',
  caption: 'font-body text-sm leading-5 text-muted',
  display: 'font-display text-[34px] leading-[40px] text-foreground',
  heading: 'font-body-semibold text-lg leading-6 text-foreground',
  muted: 'font-body text-base leading-6 text-muted',
  numeral: 'font-display text-[52px] leading-[58px] text-foreground',
  strong: 'font-body-semibold text-base leading-6 text-foreground',
  title: 'font-display text-2xl leading-8 text-foreground',
} as const
export type TextRole = keyof typeof TEXT

export function Txt({
  children,
  className,
  role = 'body',
  ...rest
}: {
  children: ReactNode
  className?: string
  role?: TextRole
  numberOfLines?: number
  selectable?: boolean
  accessibilityRole?: 'header' | 'text'
}) {
  return (
    <Text className={cn(TEXT[role], className)} {...rest}>
      {children}
    </Text>
  )
}

/** The single primary action on a screen is `primary`; everything else is `secondary` or `quiet`. */
export function Action({
  busy,
  disabled,
  label,
  onPress,
  variant = 'primary',
}: {
  busy?: boolean
  disabled?: boolean
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'quiet'
}) {
  const off = disabled || busy
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: off }}
      className={cn(
        'min-h-14 flex-row items-center justify-center gap-3 rounded-xl px-5 active:opacity-80',
        variant === 'primary' && 'bg-accent',
        variant === 'secondary' && 'border border-accent',
        variant === 'quiet' && 'min-h-12',
        off && 'opacity-40',
      )}
      disabled={off}
      onPress={onPress}
    >
      {busy ? <Spinner onAccent={variant === 'primary'} /> : null}
      <Text
        className={cn('font-body-semibold text-base', variant === 'primary' ? 'text-accent-foreground' : 'text-accent')}
      >
        {label}
      </Text>
    </Pressable>
  )
}

export function Spinner({ onAccent }: { onAccent?: boolean }) {
  const [onAccentColor, accent] = useCSSVariable(['--color-accent-foreground', '--color-accent'])
  return <ActivityIndicator color={String(onAccent ? onAccentColor : accent)} />
}

export function LinkText({ children, url }: { children: string; url: string }) {
  return (
    <Pressable accessibilityRole="link" className="min-h-12 justify-center self-start" onPress={() => openUrl(url)}>
      <Text className="font-body-medium text-[15px] text-accent underline">{children}</Text>
    </Pressable>
  )
}

export function CoinGeckoAttribution({ asOf, onPaper }: { asOf?: string; onPaper?: boolean }) {
  const time = asOf ? new Date(asOf) : null
  const stamp = time && !Number.isNaN(time.getTime()) ? ` · prices as of ${time.toLocaleTimeString()}` : ''
  return (
    <Text className={cn('font-body text-sm text-muted', onPaper && 'text-paper-muted')}>
      Data by{' '}
      <Text className="text-accent underline" onPress={() => openUrl('https://www.coingecko.com')}>
        CoinGecko
      </Text>
      {stamp}
    </Text>
  )
}

export const usd = (n: number | null | undefined, digits = 2) =>
  n == null
    ? 'unavailable'
    : `$${n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`

/** Quiet bordered group, used on every screen except the receipt. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={cn('gap-3 rounded-2xl border border-border bg-surface p-4', className)}>{children}</View>
}

/** Plain notice. `error` uses the one muted red; nothing else is colored. */
export function Notice({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'error' }) {
  return (
    <View
      accessibilityLiveRegion="polite"
      className={cn('rounded-xl border px-4 py-3', tone === 'error' ? 'border-danger' : 'border-border bg-surface')}
    >
      <Text className={cn('font-body text-[15px] leading-5', tone === 'error' ? 'text-danger' : 'text-foreground')}>
        {children}
      </Text>
    </View>
  )
}

/** Two-option segmented switch (Real / Practice). */
export function Segmented<T extends string>({
  disabled,
  onChange,
  options,
  value,
}: {
  disabled?: boolean
  onChange: (v: T) => void
  options: { label: string; value: T }[]
  value: T
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      className={cn('flex-row rounded-xl border border-border bg-surface-secondary p-1', disabled && 'opacity-50')}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled }}
            className={cn('min-h-12 flex-1 items-center justify-center rounded-lg', on && 'bg-accent')}
            disabled={disabled}
            key={o.value}
            onPress={() => onChange(o.value)}
          >
            <Text className={cn('font-body-semibold text-[15px]', on ? 'text-accent-foreground' : 'text-muted')}>
              {o.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Square tick box with a 48dp touch target. */
export function Tick({
  checked,
  disabled,
  label,
  onPress,
  onPaper,
}: {
  checked: boolean
  disabled?: boolean
  label: string
  onPaper?: boolean
  onPress: () => void
}) {
  const [accentFg] = useCSSVariable(['--color-accent-foreground'])
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      className={cn('h-12 w-12 items-center justify-center', disabled && 'opacity-40')}
      disabled={disabled}
      onPress={onPress}
    >
      <View
        className={cn(
          'h-6 w-6 items-center justify-center rounded-md border-2',
          checked ? 'border-accent bg-accent' : onPaper ? 'border-paper-line' : 'border-border',
        )}
      >
        {checked ? <Ionicons color={String(accentFg)} name="checkmark" size={16} /> : null}
      </View>
    </Pressable>
  )
}

export type StampTone = 'ok' | 'thin' | 'refuse' | 'bought' | 'failed' | 'wait'
const STAMP_TONE: Record<StampTone, string> = {
  bought: 'border-accent text-accent',
  failed: 'border-danger text-danger',
  ok: 'border-accent text-accent',
  refuse: 'border-danger text-danger',
  thin: 'border-thin text-thin',
  wait: 'border-paper-line text-paper-muted',
}

/** A small stamped label. The slight tilt is the only decoration. */
export function Stamp({ label, tone }: { label: string; tone: StampTone }) {
  return (
    <View
      accessibilityLabel={label}
      className={cn('self-start rounded-sm border-2 px-2 py-0.5', STAMP_TONE[tone].split(' ')[0])}
      style={{ transform: [{ rotate: tone === 'wait' ? '0deg' : '-3deg' }] }}
    >
      <Text className={cn('font-mono-bold text-[13px] leading-4', STAMP_TONE[tone].split(' ')[1])}>{label}</Text>
    </View>
  )
}

/** Paper with a zig-zag top and bottom edge. Receipt screens only. */
export function ReceiptPaper({ children }: { children: ReactNode }) {
  const [width, setWidth] = useState(0)
  const [paper] = useCSSVariable(['--color-paper'])
  const fill = String(paper)
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))
  return (
    <View onLayout={onLayout}>
      <ZigZag fill={fill} up width={width} />
      <View className="bg-paper px-5 py-2">{children}</View>
      <ZigZag fill={fill} up={false} width={width} />
    </View>
  )
}

const TOOTH_W = 14
const TOOTH_H = 7

function ZigZag({ fill, up, width }: { fill: string; up: boolean; width: number }) {
  if (width <= 0) return <View style={{ height: TOOTH_H }} />
  const teeth = Math.max(1, Math.round(width / TOOTH_W))
  const step = width / teeth
  let d = up ? `M0 ${TOOTH_H}` : 'M0 0'
  for (let i = 0; i < teeth; i++) {
    d += up
      ? ` L${(i + 0.5) * step} 0 L${(i + 1) * step} ${TOOTH_H}`
      : ` L${(i + 0.5) * step} ${TOOTH_H} L${(i + 1) * step} 0`
  }
  return (
    <Svg height={TOOTH_H} width={width}>
      <Path d={`${d} Z`} fill={fill} />
    </Svg>
  )
}

/** Dashed perforation line between receipt sections. */
export function Perforation() {
  const [line] = useCSSVariable(['--color-paper-line'])
  return (
    <Svg height={2} style={{ marginVertical: 12 }} width="100%">
      <Line stroke={String(line)} strokeDasharray="6 5" strokeWidth={1.5} x1="0" x2="100%" y1="1" y2="1" />
    </Svg>
  )
}

/** Dotted leader between a label and an amount. */
export function Leader() {
  const [line] = useCSSVariable(['--color-paper-line'])
  return (
    <View className="mx-2 mb-1 h-4 min-w-6 flex-1 justify-end">
      <Svg height={2} width="100%">
        <Line
          stroke={String(line)}
          strokeDasharray="1 5"
          strokeLinecap="round"
          strokeWidth={2}
          x1="0"
          x2="100%"
          y1="1"
          y2="1"
        />
      </Svg>
    </View>
  )
}

/** One receipt line: label, dotted leader, amount. */
export function ReceiptRow({
  amount,
  amountClassName,
  label,
  labelClassName,
}: {
  amount: string
  amountClassName?: string
  label: string
  labelClassName?: string
}) {
  return (
    <View className="flex-row items-end">
      <Text
        className={cn('shrink font-body-medium text-base leading-6 text-paper-foreground', labelClassName)}
        numberOfLines={2}
      >
        {label}
      </Text>
      <Leader />
      <Text className={cn('font-mono-medium text-base leading-6 text-paper-foreground', amountClassName)}>
        {amount}
      </Text>
    </View>
  )
}

/** Detail line inside an expanded receipt row: muted label, mono value. */
export function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between gap-4">
      <Text className="shrink font-body text-[15px] leading-6 text-paper-muted">{label}</Text>
      <Text className="font-mono text-sm leading-6 text-paper-foreground">{value}</Text>
    </View>
  )
}
