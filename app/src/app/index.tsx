import { Redirect } from 'expo-router'

import { getOnboarded } from '@/features/timely/storage'

export default function Index() {
  return <Redirect href={getOnboarded() ? '/home' : '/welcome'} />
}
