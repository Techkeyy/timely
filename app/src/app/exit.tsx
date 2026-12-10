import { Stack } from 'expo-router'

import { ExitFeature } from '@/features/timely/exit/exit-feature'

/** Move to USDC. Also opened by the deep link timely://exit (unlock notification action). */
export default function Exit() {
  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <ExitFeature />
    </>
  )
}
