import { createMMKV } from 'react-native-mmkv'

const storage = createMMKV({ id: 'timely' })

export const getOnboarded = () => storage.getBoolean('onboarded') ?? false
export const setOnboarded = (value: boolean) => storage.set('onboarded', value)

/** Set once the default app selection has been written, so going back doesn't re-tick apps. */
export const getAppsPicked = () => storage.getBoolean('appsPicked') ?? false
export const setAppsPicked = (value: boolean) => storage.set('appsPicked', value)
