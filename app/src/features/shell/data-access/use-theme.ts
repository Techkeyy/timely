import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { Uniwind, useCSSVariable, useUniwind } from 'uniwind'

export type Theme = 'dark' | 'light' | 'system'
export type ThemeOption = { label: string; name: Theme }

/** Colors are resolved from the tokens in src/global.css, so there is one source of truth. */
const asColor = (value: unknown) => (typeof value === 'string' ? value : 'transparent')

const themes: ThemeOption[] = [
  { label: 'Dark', name: 'dark' },
  { label: 'Light', name: 'light' },
  { label: 'System', name: 'system' },
]

export interface UseThemeResult {
  activeTheme: Theme
  backgroundColor: string
  borderColor: string
  foregroundColor: string
  iconColor: { default: string; selected: string }
  indicatorColor: string
  isDark: boolean
  isLight: boolean
  mutedColor: string
  navigationHeaderOptions: {
    headerShadowVisible: false
    headerStyle: { backgroundColor: string }
    headerTitleAlign: 'left'
    headerTintColor: string
    headerTitleStyle: { color: string; fontFamily: string; fontSize: number }
  }
  theme: 'dark' | 'light'
  themes: ThemeOption[]
  tintColor: string
}

export function setTheme(theme: Theme) {
  Uniwind.setTheme(theme)
}

export function useTheme(): UseThemeResult {
  const { hasAdaptiveThemes, theme } = useUniwind()
  const isDark = theme === 'dark'
  const isLight = theme === 'light'
  const [bg, fg, muted, accent, surfaceSecondary, border] = useCSSVariable([
    '--color-background',
    '--color-foreground',
    '--color-muted',
    '--color-accent',
    '--color-surface-secondary',
    '--color-border',
  ])
  const backgroundColor = asColor(bg)
  const foregroundColor = asColor(fg)
  const mutedColor = asColor(muted)
  const tintColor = asColor(accent)

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(backgroundColor).catch(() => undefined)
  }, [backgroundColor])

  return {
    activeTheme: hasAdaptiveThemes ? 'system' : theme,
    backgroundColor,
    borderColor: asColor(border),
    foregroundColor,
    iconColor: { default: mutedColor, selected: tintColor },
    indicatorColor: asColor(surfaceSecondary),
    isDark,
    isLight,
    mutedColor,
    navigationHeaderOptions: {
      headerShadowVisible: false,
      headerStyle: { backgroundColor },
      headerTitleAlign: 'left',
      headerTintColor: foregroundColor,
      headerTitleStyle: { color: foregroundColor, fontFamily: 'Fraunces_400Regular', fontSize: 22 },
    },
    theme,
    themes,
    tintColor,
  }
}
