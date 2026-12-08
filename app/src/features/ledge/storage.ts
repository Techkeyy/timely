import { createMMKV } from 'react-native-mmkv'

const storage = createMMKV({ id: 'ledge' })

export interface Purchase {
  date: string
  mint: string
  symbol: string
  usd: number
  signature: string
}

/** 'yes' = confirmed region, 'practice' = declined (devnet practice only). */
export type Onboarding = 'yes' | 'practice' | null

export const getOnboarding = () => (storage.getString('onboarding') as Onboarding) ?? null
export const setOnboarding = (value: 'yes' | 'practice') => storage.set('onboarding', value)

export function getPurchases(): Purchase[] {
  try {
    return JSON.parse(storage.getString('purchases') ?? '[]') as Purchase[]
  } catch {
    return []
  }
}
export function addPurchases(items: Purchase[]) {
  storage.set('purchases', JSON.stringify([...items, ...getPurchases()]))
}
