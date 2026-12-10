import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { cn } from 'heroui-native/utils'
import type { ComponentProps, ReactNode } from 'react'
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, Switch, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useCSSVariable } from 'uniwind'

export const openUrl = (url: string) => void Linking.openURL(url)

/** Text roles. Sizes come from one small scale; fonts and colors come from the tokens in global.css. */
const TEXT = {
  body: 'font-body text-base leading-6 text-foreground',
  caption: 'font-body text-sm leading-5 text-muted',
  display: 'font-display text-[34px] leading-[40px] text-foreground',
  heading: 'font-body-semibold text-lg leading-6 text-foreground',
  muted: 'font-body text-base leading-6 text-muted',
  numeral: 'font-mono-medium text-[44px] leading-[52px] text-foreground',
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

/** Small mono uppercase label above a headline. */
export function Eyebrow({ children }: { children: string }) {
  return <Text className="font-mono text-xs uppercase tracking-[2.5px] text-muted">{children}</Text>
}

/** The single primary action on a screen is `primary`; everything else is `secondary` or `quiet`. */
export function Action({
  busy,
  disabled,
  icon,
  label,
  onPress,
  variant = 'primary',
}: {
  busy?: boolean
  disabled?: boolean
  icon?: ComponentProps<typeof Ionicons>['name']
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'quiet'
}) {
  const off = disabled || busy
  const [accent, accentFg] = useCSSVariable(['--color-accent', '--color-accent-foreground'])
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: off }}
      className={cn(
        'min-h-14 flex-row items-center justify-center gap-3 rounded-xl px-5 active:scale-[0.97] active:opacity-90',
        variant === 'primary' && 'bg-accent',
        variant === 'secondary' && 'border border-accent',
        variant === 'quiet' && 'min-h-12',
        off && 'opacity-40',
      )}
      disabled={off}
      onPress={onPress}
    >
      {busy ? <Spinner onAccent={variant === 'primary'} /> : null}
      {icon && !busy ? (
        <Ionicons color={String(variant === 'primary' ? accentFg : accent)} name={icon} size={20} />
      ) : null}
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

export function Loading({ label }: { label: string }) {
  return (
    <View accessibilityLiveRegion="polite" className="min-h-12 flex-row items-center gap-3">
      <Spinner />
      <Txt role="muted">{label}</Txt>
    </View>
  )
}

export function CoinGeckoAttribution({ asOf, prefix = 'Data by' }: { asOf?: string | number; prefix?: string }) {
  const time = asOf ? new Date(asOf) : null
  const stamp =
    time && !Number.isNaN(time.getTime()) && time.getTime() > 0
      ? ` · as of ${time.toLocaleTimeString([], { hour: '2-digit', hour12: false, minute: '2-digit' })}`
      : ''
  return (
    <Text className="font-body text-sm leading-5 text-muted">
      {prefix}{' '}
      <Text
        accessibilityRole="link"
        className="text-accent underline"
        onPress={() => openUrl('https://www.coingecko.com')}
      >
        CoinGecko
      </Text>
      {stamp}
    </Text>
  )
}

/** Quiet bordered group. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={cn('gap-3 rounded-2xl border border-border bg-surface p-4', className)}>{children}</View>
}

/** Plain notice. `error` uses the one muted red. */
export function Notice({
  action,
  children,
  tone = 'plain',
}: {
  action?: { label: string; onPress: () => void }
  children: ReactNode
  tone?: 'plain' | 'error'
}) {
  return (
    <View
      accessibilityLiveRegion="polite"
      className={cn(
        'gap-2 rounded-xl border px-4 py-3',
        tone === 'error' ? 'border-danger' : 'border-border bg-surface',
      )}
    >
      <Text className={cn('font-body text-[15px] leading-5', tone === 'error' ? 'text-danger' : 'text-foreground')}>
        {children}
      </Text>
      {action ? (
        <Pressable accessibilityRole="button" className="min-h-11 justify-center self-start" onPress={action.onPress}>
          <Text className="font-body-semibold text-[15px] text-accent">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

/** A row with a label, optional hint and a switch; the whole row is the tap target. */
export function ToggleRow({
  hint,
  label,
  onChange,
  value,
}: {
  hint?: string
  label: string
  onChange: (v: boolean) => void
  value: boolean
}) {
  const [accent, border] = useCSSVariable(['--color-accent', '--color-border'])
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      className="min-h-16 flex-row items-center gap-4 py-2"
      onPress={() => onChange(!value)}
    >
      <View className="flex-1 gap-0.5">
        <Txt role="strong">{label}</Txt>
        {hint ? <Txt role="caption">{hint}</Txt> : null}
      </View>
      <Switch
        onValueChange={onChange}
        thumbColor="#fbf8f1"
        trackColor={{ false: String(border), true: String(accent) }}
        value={value}
      />
    </Pressable>
  )
}

/** A big selectable card (rule presets). */
export function ChoiceCard({
  detail,
  onPress,
  selected,
  subtitle,
  title,
}: {
  detail?: string
  onPress: () => void
  selected: boolean
  subtitle: string
  title: string
}) {
  const [accent] = useCSSVariable(['--color-accent'])
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      className={cn(
        'min-h-20 flex-row items-center gap-4 rounded-2xl border p-4 active:opacity-90',
        selected ? 'border-2 border-accent bg-surface' : 'border-border bg-surface',
      )}
      onPress={onPress}
    >
      <View className="flex-1 gap-1">
        <View className="flex-row items-baseline gap-3">
          <Txt role="title">{title}</Txt>
          <Text className="font-mono-medium text-lg text-foreground">{subtitle}</Text>
        </View>
        {detail ? <Txt role="caption">{detail}</Txt> : null}
      </View>
      <Ionicons
        color={selected ? String(accent) : '#a29c8b'}
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={24}
      />
    </Pressable>
  )
}

/** Small pill (hour chips, locked app chips). */
export function Chip({ label, onPress, selected }: { label: string; onPress?: () => void; selected?: boolean }) {
  const body = (
    <Text className={cn('font-mono-medium text-[15px]', selected ? 'text-accent-foreground' : 'text-foreground')}>
      {label}
    </Text>
  )
  const cls = cn(
    'min-h-11 items-center justify-center rounded-full border px-4',
    selected ? 'border-accent bg-accent' : 'border-border bg-surface',
  )
  if (!onPress) return <View className={cls}>{body}</View>
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: !!selected }}
      className={cn(cls, 'min-w-16')}
      onPress={onPress}
    >
      {body}
    </Pressable>
  )
}

/** Settings-style row that navigates or acts. */
export function NavRow({
  detail,
  icon,
  label,
  onPress,
}: {
  detail?: string
  icon: ComponentProps<typeof Ionicons>['name']
  label: string
  onPress: () => void
}) {
  const [accent, muted] = useCSSVariable(['--color-accent', '--color-muted'])
  return (
    <Pressable
      accessibilityRole="button"
      className="min-h-16 flex-row items-center gap-4 border-b border-border py-3 active:opacity-80"
      onPress={onPress}
    >
      <Ionicons color={String(accent)} name={icon} size={22} />
      <View className="flex-1 gap-0.5">
        <Txt role="strong">{label}</Txt>
        {detail ? <Txt role="caption">{detail}</Txt> : null}
      </View>
      <Ionicons color={String(muted)} name="chevron-forward" size={18} />
    </Pressable>
  )
}

/**
 * Full-screen layout for onboarding: step header, scrolling body, actions pinned to the bottom.
 * `step` null hides the progress line (Welcome).
 */
export function StepScreen({
  children,
  footer,
  onRefresh,
  refreshing,
  step,
  topInset = true,
}: {
  children: ReactNode
  footer: ReactNode
  onRefresh?: () => void
  refreshing?: boolean
  step: number | null
  /** False when a stack header is already above the screen (Settings). */
  topInset?: boolean
}) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  return (
    <View
      className="flex-1 bg-background"
      style={{ paddingBottom: insets.bottom, paddingTop: topInset ? insets.top : 0 }}
    >
      {step != null ? (
        <View className="min-h-14 flex-row items-center justify-between px-3">
          <Pressable
            accessibilityLabel="Back"
            accessibilityRole="button"
            className="h-12 w-12 items-center justify-center"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))}
          >
            <BackIcon />
          </Pressable>
          <Text accessibilityLabel={`Step ${step} of 4`} className="font-mono text-sm text-muted">
            Step {step} of 4
          </Text>
          <View className="h-12 w-12" />
        </View>
      ) : null}
      {step != null ? <Progress step={step} /> : null}
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-6 px-6 pb-6 pt-4"
        contentContainerStyle={{ flexGrow: 1 }}
        refreshControl={onRefresh ? <RefreshControl onRefresh={onRefresh} refreshing={!!refreshing} /> : undefined}
      >
        {children}
      </ScrollView>
      <View className="gap-3 border-t border-border px-6 pb-3 pt-4">{footer}</View>
    </View>
  )
}

function BackIcon() {
  const [fg] = useCSSVariable(['--color-foreground'])
  return <Ionicons color={String(fg)} name="arrow-back" size={24} />
}

function Progress({ step }: { step: number }) {
  return (
    <View className="flex-row gap-1.5 px-6">
      {[1, 2, 3, 4].map((i) => (
        <View className={cn('h-1 flex-1 rounded-full', i <= step ? 'bg-accent' : 'bg-border')} key={i} />
      ))}
    </View>
  )
}

/** Plain page for Home and Settings screens (header comes from the stack). */
export function Page({
  children,
  onRefresh,
  refreshing,
}: {
  children: ReactNode
  onRefresh?: () => void
  refreshing?: boolean
}) {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-8 px-5 pt-4"
      contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={onRefresh ? <RefreshControl onRefresh={onRefresh} refreshing={!!refreshing} /> : undefined}
    >
      {children}
    </ScrollView>
  )
}
