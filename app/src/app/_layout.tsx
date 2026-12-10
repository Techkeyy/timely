import '../global.css'

import { Fraunces_400Regular, Fraunces_600SemiBold } from '@expo-google-fonts/fraunces'
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter'
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
  JetBrainsMono_700Bold,
} from '@expo-google-fonts/jetbrains-mono'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useFonts } from 'expo-font'
import { useRouter } from 'expo-router'
import { Stack } from 'expo-router/stack'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect } from 'react'
import { Pressable } from 'react-native'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { useTheme } from '@/features/shell/data-access/use-theme'
import { OwnerSync } from '@/features/timely/owner-sync'

void SplashScreen.preventAutoHideAsync()

export default function Layout() {
  const [fontsLoaded, fontError] = useFonts({
    Fraunces_400Regular,
    Fraunces_600SemiBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
    JetBrainsMono_700Bold,
  })
  const ready = fontsLoaded || !!fontError

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync()
  }, [ready])

  if (!ready) return null

  return (
    <AppProviders>
      <OwnerSync />
      <AppStack />
    </AppProviders>
  )
}

function AppStack() {
  const { backgroundColor, navigationHeaderOptions } = useTheme()
  const bare = { headerShown: false } as const

  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor }, ...navigationHeaderOptions }}>
      <Stack.Screen name="index" options={bare} />
      <Stack.Screen name="welcome" options={bare} />
      <Stack.Screen name="connect" options={bare} />
      <Stack.Screen name="apps" options={bare} />
      <Stack.Screen name="rule" options={bare} />
      <Stack.Screen name="turn-on" options={bare} />
      <Stack.Screen name="home" options={{ headerRight: () => <SettingsButton />, title: 'Timely' }} />
      <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
      <Stack.Screen name="settings/apps" options={{ title: 'Paused apps' }} />
      <Stack.Screen name="settings/rule" options={{ title: 'Rule' }} />
      <Stack.Screen name="settings/permission" options={{ title: 'Permission' }} />
      <Stack.Screen name="settings/how" options={{ title: 'How Timely works' }} />
      <Stack.Screen name="settings/diagnostics" options={{ title: 'Diagnostics' }} />
    </Stack>
  )
}

function SettingsButton() {
  const router = useRouter()
  const { tintColor } = useTheme()
  return (
    <Pressable
      accessibilityLabel="Settings"
      accessibilityRole="button"
      className="h-12 w-12 items-center justify-center"
      onPress={() => router.push('/settings')}
    >
      <Ionicons color={tintColor} name="settings-outline" size={24} />
    </Pressable>
  )
}
