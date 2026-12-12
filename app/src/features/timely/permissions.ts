import { PermissionsAndroid, Platform } from 'react-native'

export const needsNotificationPermission = () => Platform.OS === 'android' && Number(Platform.Version) >= 33

export async function hasNotificationPermission(): Promise<boolean> {
  if (!needsNotificationPermission()) return true
  try {
    return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
  } catch {
    return false
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!needsNotificationPermission()) return true
  try {
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
    return result === PermissionsAndroid.RESULTS.GRANTED
  } catch {
    return false
  }
}

/** Android 15+ can hold back usage access and overlays for apps installed outside a store until "Allow restricted settings" is on. */
export const mayNeedRestrictedSettings = () => Platform.OS === 'android' && Number(Platform.Version) >= 35
