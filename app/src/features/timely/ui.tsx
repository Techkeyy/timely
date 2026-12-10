import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { cn } from 'heroui-native/utils'
import type { ComponentProps, ReactNode } from 'react'
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, Switch, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useCSSVariable } from 'uniwind'

export const openUrl = (url: string) => void Linking.openURL(url)

export type IconName = ComponentProps<typeof Ionicons>['name']

/**
 * Text roles. One small scale; fonts and colors come from the tokens in global.css.
 * Serif (Fraunces) for display words, Inter for reading, JetBrains Mono for every number.
 */
const TEXT = {
  body: 'font-body text-base leading-6 text-foreground',
  caption: 'font-body text-sm leading-5 text-muted',
  display: 'font-display-regular text-[34px] leading-[40px] text-foreground',
  heading: 'font-body-semibold text-[17px] leading-6 text-foreground',
  hero: 'font-display-regular text-[64px] leading-[70px] text-foreground',
  muted: 'font-body text-base leading-6 text-muted',
  numeral: 'font-mono-medium text-[40px] leading-[48px] text-foreground',
  strong: 'font-body-semibold text-base leading-6 text-foreground',
  title: 'font-display-regular text-[24px] leading-[30px] text-foreground',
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
  accessibilityLabel?: string
}) {
  return (
    <Text className={cn(TEXT[role], className)} {...rest}>
      {children}
    </Text>
  )
}

/** Small mono uppercase label above a headline or a card. */
export function Eyebrow({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'accent' }) {
  return (
    <Text
      className={cn(
        'font-mono text-[11px] uppercase leading-4 tracking-[2.4px]',
        tone === 'accent' ? 'text-accent' : 'text-muted',
      )}
    >
      {children}
    </Text>
  )
}

/** A number in mono with tabular figures. */
export function Num({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Text
      className={cn('font-mono-medium text-base text-foreground', className)}
      style={{ fontVariant: ['tabular-nums'] }}
    >
      {children}
    </Text>
  )
}

/** A small status dot. Green only means "something is on". */
export function Dot({ on = true, size = 8 }: { on?: boolean; size?: number }) {
  return (
    <View className={on ? 'bg-accent' : 'bg-faint'} style={{ borderRadius: size / 2, height: size, width: size }} />
  )
}

/**
 * Buttons. One `primary` per screen (bone fill, like the Close button on the native Pause card);
 * `secondary` is outlined; `quiet` is a text button. Pressed buttons shrink, never grow.
 */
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
  icon?: IconName
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'quiet'
}) {
  const off = disabled || busy
  const [bg, fg] = useCSSVariable(['--color-background', '--color-foreground'])
  const primary = variant === 'primary'
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: off }}
      className={cn(
        'min-h-14 flex-row items-center justify-center gap-2.5 rounded-[14px] px-5 active:scale-[0.97]',
        primary && 'bg-foreground active:opacity-90',
        variant === 'secondary' && 'border border-separator active:bg-surface-secondary',
        variant === 'quiet' && 'min-h-12 active:opacity-60',
        off && 'opacity-40',
      )}
      disabled={off}
      onPress={onPress}
    >
      {busy ? <Spinner onInk={primary} /> : null}
      {icon && !busy ? <Ionicons color={String(primary ? bg : fg)} name={icon} size={19} /> : null}
      <Text
        className={cn(
          'text-center text-base',
          primary ? 'font-body-semibold text-background' : 'font-body-medium text-foreground',
          variant === 'quiet' && 'text-muted',
        )}
      >
        {label}
      </Text>
    </Pressable>
  )
}

export function Spinner({ onInk }: { onInk?: boolean }) {
  const [bg, muted] = useCSSVariable(['--color-background', '--color-muted'])
  return <ActivityIndicator color={String(onInk ? bg : muted)} />
}

export function Loading({ label }: { label: string }) {
  return (
    <View accessibilityLiveRegion="polite" className="min-h-12 flex-row items-center gap-3">
      <Spinner />
      <Txt role="muted">{label}</Txt>
    </View>
  )
}

/** "Data by CoinGecko · as of 14:02". Shown under every CoinGecko number. */
export function CoinGeckoAttribution({ asOf, prefix = 'Data by' }: { asOf?: string | number; prefix?: string }) {
  const time = asOf ? new Date(asOf) : null
  const stamp =
    time && !Number.isNaN(time.getTime()) && time.getTime() > 0
      ? ` · as of ${time.toLocaleTimeString([], { hour: '2-digit', hour12: false, minute: '2-digit' })}`
      : ''
  return (
    <Text className="font-mono text-xs leading-5 text-faint">
      {prefix}{' '}
      <Text
        accessibilityRole="link"
        className="text-muted underline"
        onPress={() => openUrl('https://www.coingecko.com')}
      >
        CoinGecko
      </Text>
      {stamp}
    </Text>
  )
}

/** The one card shape used everywhere. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={cn('gap-4 rounded-[20px] border border-border bg-surface p-5', className)}>{children}</View>
}

/** Card header: eyebrow on the left, optional text link on the right. */
export function CardHeader({
  action,
  eyebrow,
}: {
  action?: { label: string; onPress: () => void; disabled?: boolean }
  eyebrow: ReactNode
}) {
  return (
    <View className="min-h-6 flex-row items-center justify-between gap-3">
      <View className="flex-1">
        <Eyebrow>{eyebrow}</Eyebrow>
      </View>
      {action ? <TextLink {...action} /> : null}
    </View>
  )
}

/** Small text link ("Change", "See all"). 48 dp tall touch area. */
export function TextLink({ disabled, label, onPress }: { disabled?: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      className={cn('-my-3 min-h-12 min-w-12 items-end justify-center active:opacity-60', disabled && 'opacity-40')}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
    >
      <Text className="font-body-medium text-[15px] text-foreground underline">{label}</Text>
    </Pressable>
  )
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
        'gap-1 rounded-[14px] border px-4 py-3',
        tone === 'error' ? 'border-danger-line bg-danger-soft' : 'border-border bg-surface-secondary',
      )}
    >
      <Text
        className={cn('font-body text-[15px] leading-[22px]', tone === 'error' ? 'text-danger' : 'text-foreground')}
      >
        {children}
      </Text>
      {action ? (
        <Pressable
          accessibilityRole="button"
          className="min-h-12 justify-center self-start active:opacity-60"
          onPress={action.onPress}
        >
          <Text className="font-body-semibold text-[15px] text-foreground underline">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

/** Locked-by-strict notice with the lock icon. */
export function StrictLockNotice({ children }: { children: ReactNode }) {
  const [accent] = useCSSVariable(['--color-accent'])
  return (
    <View
      accessibilityLiveRegion="polite"
      className="flex-row items-start gap-3 rounded-[14px] border border-accent-line bg-accent-soft px-4 py-3"
    >
      <View className="pt-0.5">
        <Ionicons color={String(accent)} name="lock-closed" size={16} />
      </View>
      <Text className="flex-1 font-body text-[15px] leading-[22px] text-foreground">{children}</Text>
    </View>
  )
}

/** A row with a label, optional hint and a switch; the whole row is the tap target. */
export function ToggleRow({
  disabled,
  hint,
  label,
  onChange,
  value,
}: {
  disabled?: boolean
  hint?: string
  label: string
  onChange: (v: boolean) => void
  value: boolean
}) {
  const [accent, separator, fg, muted] = useCSSVariable([
    '--color-accent',
    '--color-separator',
    '--color-foreground',
    '--color-muted',
  ])
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      className={cn('min-h-16 flex-row items-center gap-4 py-2', disabled && 'opacity-50')}
      disabled={disabled}
      onPress={() => onChange(!value)}
    >
      <View className="flex-1 gap-0.5">
        <Txt role="strong">{label}</Txt>
        {hint ? <Txt role="caption">{hint}</Txt> : null}
      </View>
      <Switch
        disabled={disabled}
        onValueChange={onChange}
        thumbColor={String(value ? fg : muted)}
        trackColor={{ false: String(separator), true: String(accent) }}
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
  return (
    <Pressable
      accessibilityLabel={`${title}, ${subtitle}${detail ? `. ${detail}` : ''}`}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      className={cn(
        'min-h-20 flex-row items-center gap-4 rounded-[20px] border bg-surface px-5 py-4 active:scale-[0.99]',
        selected ? 'border-foreground' : 'border-border',
      )}
      onPress={onPress}
    >
      <View className="flex-1 gap-1">
        <View className="flex-row flex-wrap items-baseline gap-x-3">
          <Txt role="title">{title}</Txt>
          <Num className="text-[17px] text-muted">{subtitle}</Num>
        </View>
        {detail ? <Txt role="caption">{detail}</Txt> : null}
      </View>
      <Radio on={selected} />
    </Pressable>
  )
}

function Radio({ on }: { on: boolean }) {
  return (
    <View
      className={cn(
        'h-6 w-6 items-center justify-center rounded-full border-2',
        on ? 'border-foreground' : 'border-separator',
      )}
    >
      {on ? <View className="h-2.5 w-2.5 rounded-full bg-foreground" /> : null}
    </View>
  )
}

/** Small pill (hour chips, coin chips, paused app chips). */
export function Chip({
  disabled,
  label,
  onPress,
  selected,
}: {
  disabled?: boolean
  label: string
  onPress?: () => void
  selected?: boolean
}) {
  const body = (
    <Text className={cn('font-mono-medium text-[15px]', selected ? 'text-background' : 'text-foreground')}>
      {label}
    </Text>
  )
  const cls = cn(
    'min-h-12 items-center justify-center rounded-full border px-4',
    selected ? 'border-foreground bg-foreground' : 'border-separator',
  )
  if (!onPress) return <View className={cn(cls, 'min-h-9 px-3')}>{body}</View>
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: !!selected, disabled }}
      className={cn(cls, 'min-w-16 active:scale-[0.97]', disabled && 'opacity-40')}
      disabled={disabled}
      onPress={onPress}
    >
      {body}
    </Pressable>
  )
}

/** Settings-style row that navigates or acts. Put several inside a <RowGroup>. */
export function NavRow({
  detail,
  first,
  icon,
  label,
  onPress,
  trailing,
}: {
  detail?: string
  first?: boolean
  icon: IconName
  label: string
  onPress: () => void
  trailing?: ReactNode
}) {
  const [fg, faint] = useCSSVariable(['--color-foreground', '--color-faint'])
  return (
    <Pressable
      accessibilityRole="button"
      className={cn(
        'min-h-16 flex-row items-center gap-4 px-5 py-3 active:bg-surface-secondary',
        !first && 'border-t border-border',
      )}
      onPress={onPress}
    >
      <Ionicons color={String(fg)} name={icon} size={20} />
      <View className="flex-1 gap-0.5">
        <Txt role="strong">{label}</Txt>
        {detail ? <Txt role="caption">{detail}</Txt> : null}
      </View>
      {trailing}
      <Ionicons color={String(faint)} name="chevron-forward" size={18} />
    </Pressable>
  )
}

/** A card of NavRows, optionally under an eyebrow. */
export function RowGroup({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <View className="gap-3">
      {title ? (
        <View className="px-1">
          <Eyebrow>{title}</Eyebrow>
        </View>
      ) : null}
      <View className="overflow-hidden rounded-[20px] border border-border bg-surface">{children}</View>
    </View>
  )
}

/** A big number with a label under it (Insights, This week). */
export function Stat({ hint, label, value }: { hint?: string; label: string; value: string }) {
  return (
    <View accessibilityLabel={`${label}: ${value}${hint ? `. ${hint}` : ''}`} accessible className="flex-1 gap-1">
      <Num className="text-[30px] leading-[36px]">{value}</Num>
      <Txt role="strong">{label}</Txt>
      {hint ? <Txt role="caption">{hint}</Txt> : null}
    </View>
  )
}

/**
 * Full-screen layout for onboarding and flows: step header, scrolling body, actions pinned to
 * the bottom. `step` null hides the step line (Welcome, Settings subpages, Move to USDC).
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
        <View className="gap-3 pb-2">
          <View className="min-h-14 flex-row items-center px-2">
            <Pressable
              accessibilityLabel="Back"
              accessibilityRole="button"
              className="h-12 w-12 items-center justify-center rounded-full active:bg-surface-secondary"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))}
            >
              <BackIcon />
            </Pressable>
            <View className="flex-1 items-center">
              <Text
                accessibilityLabel={`Step ${step} of ${STEPS}`}
                className="font-mono text-[11px] uppercase tracking-[2.4px] text-muted"
              >
                Step {step} of {STEPS}
              </Text>
            </View>
            <View className="h-12 w-12" />
          </View>
          <Progress step={step} />
        </View>
      ) : null}
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-7 px-6 pb-8 pt-5"
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl onRefresh={onRefresh} refreshing={!!refreshing} /> : undefined}
      >
        {children}
      </ScrollView>
      <View className="gap-1 border-t border-border bg-background px-6 pb-3 pt-4">{footer}</View>
    </View>
  )
}

const STEPS = 4

function BackIcon() {
  const [fg] = useCSSVariable(['--color-foreground'])
  return <Ionicons color={String(fg)} name="arrow-back" size={24} />
}

function Progress({ step }: { step: number }) {
  return (
    <View accessibilityElementsHidden className="flex-row gap-1.5 px-6" importantForAccessibility="no-hide-descendants">
      {Array.from({ length: STEPS }, (_, i) => i + 1).map((i) => (
        <View
          className={cn('h-[3px] flex-1 rounded-full', i <= step ? 'bg-foreground' : 'bg-surface-tertiary')}
          key={i}
        />
      ))}
    </View>
  )
}

/** Onboarding headline block: serif title and one plain sentence. */
export function StepTitle({ body, title }: { body?: string; title: string }) {
  return (
    <View className="gap-3">
      <Txt accessibilityRole="header" role="display">
        {title}
      </Txt>
      {body ? <Txt role="muted">{body}</Txt> : null}
    </View>
  )
}

/** Plain scrolling page for Home, Insights and Settings. `topInset` when there is no stack header. */
export function Page({
  children,
  onRefresh,
  refreshing,
  topInset = false,
}: {
  children: ReactNode
  onRefresh?: () => void
  refreshing?: boolean
  topInset?: boolean
}) {
  const insets = useSafeAreaInsets()
  // The top inset sits outside the ScrollView so scrolled content never slides under the status bar.
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: topInset ? insets.top : 0 }}>
      <ScrollView
        className="flex-1 bg-background"
        contentContainerClassName="gap-6 px-5"
        contentContainerStyle={{ paddingBottom: insets.bottom + 40, paddingTop: topInset ? 4 : 12 }}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={onRefresh ? <RefreshControl onRefresh={onRefresh} refreshing={!!refreshing} /> : undefined}
      >
        {children}
      </ScrollView>
    </View>
  )
}
