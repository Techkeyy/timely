import { CameraView, useCameraPermissions } from 'expo-camera'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { identify, ProxyError } from '@/features/shelf/api'
import { $scanItems } from '@/features/shelf/scan-store'
import { formatError } from '@/features/wallet/util/format-error'

const MAX_EDGE = 1280

export function ShelfFeatureScan() {
  const { kind } = useLocalSearchParams<{ kind?: string }>()
  const scanKind = kind === 'product' ? 'product' : 'receipt'
  const router = useRouter()
  const camera = useRef<CameraView>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function capture() {
    setBusy(true)
    setError(null)
    try {
      const photo = await camera.current?.takePictureAsync({ quality: 1, skipProcessing: false })
      if (!photo) throw new Error('No photo was captured.')
      const context = ImageManipulator.manipulate(photo.uri)
      context.resize(
        photo.width >= photo.height
          ? { width: Math.min(photo.width, MAX_EDGE) }
          : { height: Math.min(photo.height, MAX_EDGE) },
      )
      const image = await context.renderAsync()
      const { base64 } = await image.saveAsync({ base64: true, compress: 0.7, format: SaveFormat.JPEG })
      if (!base64) throw new Error('Could not encode the photo.')
      const { items } = await identify(base64, scanKind)
      $scanItems.set(items)
      router.push('/basket')
    } catch (e) {
      if (e instanceof ProxyError && e.status === 503) {
        setError('Photo reading is temporarily unavailable (vision service is not configured). Please try again later.')
      } else {
        setError(formatError(e))
      }
    } finally {
      setBusy(false)
    }
  }

  if (!permission) return <View className="flex-1" />
  if (!permission.granted) {
    return (
      <View className="flex-1 justify-center gap-4 p-6">
        <Text className="text-base text-neutral-900 dark:text-white">
          Shelf needs the camera to read your receipt or product.
        </Text>
        <Button onPress={() => void requestPermission()}>
          <Button.Label>Allow camera</Button.Label>
        </Button>
      </View>
    )
  }

  return (
    <View className="flex-1 bg-black">
      <CameraView facing="back" ref={camera} style={{ flex: 1 }} />
      <View className="gap-3 bg-white p-4 dark:bg-black">
        <Text className="text-base text-neutral-900 dark:text-white">
          {scanKind === 'receipt'
            ? 'Fit the whole receipt in view, then take the photo.'
            : 'Point at the product, then take the photo.'}
        </Text>
        {error ? <Text className="text-red-600">{error}</Text> : null}
        <Button isDisabled={busy} onPress={() => void capture()} size="lg">
          <Button.Label>{busy ? 'Reading…' : 'Take photo'}</Button.Label>
        </Button>
      </View>
    </View>
  )
}
