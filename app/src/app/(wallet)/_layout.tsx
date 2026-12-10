import { Stack } from 'expo-router/stack'

import { useTheme } from '@/features/shell/data-access/use-theme'
import { ShellUiHeaderTitle } from '@/features/shell/ui/shell-ui-page-header'

export default function WalletLayout() {
  const { foregroundColor, navigationHeaderOptions, tintColor } = useTheme()

  return (
    <Stack
      screenOptions={{
        gestureEnabled: true,
        ...navigationHeaderOptions,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          headerTitle: () => (
            <ShellUiHeaderTitle
              foregroundColor={foregroundColor}
              icon="library-outline"
              tintColor={tintColor}
              title="Your ledge"
            />
          ),
          title: 'Your ledge',
        }}
      />
      <Stack.Screen name="scan" options={{ title: 'Scan' }} />
      <Stack.Screen name="basket" options={{ title: 'Basket' }} />
      <Stack.Screen name="activity" options={{ title: 'Activity' }} />
      <Stack.Screen name="hodl" options={{ title: 'Hodl Mode spike' }} />
    </Stack>
  )
}
