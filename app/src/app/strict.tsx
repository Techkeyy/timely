import { Stack } from 'expo-router'

import { TimelyFeatureStrict } from '@/features/timely/timely-feature-strict'

export default function Strict() {
  return (
    <>
      <Stack.Screen options={{ title: 'Strict mode' }} />
      <TimelyFeatureStrict />
    </>
  )
}
