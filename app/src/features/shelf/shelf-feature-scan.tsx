import { CameraView, useCameraPermissions } from 'expo-camera'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { Linking, Pressable, View } from 'react-native'
import { identify, ProxyError } from '@/features/shelf/api'
import { $scanItems } from '@/features/shelf/scan-store'
import { Action, Notice, Spinner, Txt } from '@/features/shelf/ui'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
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

  if (!permission) return <View className="flex-1 bg-background" />
  if (!permission.granted) {
    return (
      <ShellUiPage contentClassName="gap-6" contentContainerClassName="justify-center px-5 pb-10 pt-6">
        <Txt accessibilityRole="header" role="title">
          Shelf needs the camera
        </Txt>
        <Txt role="muted">
          It is only used to read your {scanKind === 'receipt' ? 'receipt' : 'product'}. When you take the photo, it is
          sent to the Shelf reading service to identify the companies behind it.
        </Txt>
        {permission.canAskAgain ? (
          <Action label="Allow camera" onPress={() => void requestPermission()} />
        ) : (
          <Action label="Open settings" onPress={() => void Linking.openSettings()} />
        )}
      </ShellUiPage>
    )
  }

  const isReceipt = scanKind === 'receipt'
  const noun = isReceipt ? 'receipt' : 'product'

  return (
    <View className="flex-1 bg-black">
      <CameraView facing="back" ref={camera} style={{ flex: 1 }} />

      <View className="absolute inset-0 items-center justify-center" pointerEvents="none">
        <View className={isReceipt ? 'aspect-[3/5] w-[66%]' : 'aspect-square w-[78%]'} style={{ marginBottom: 72 }}>
          <Corner className="left-0 top-0 rounded-tl-lg border-l-4 border-t-4" />
          <Corner className="right-0 top-0 rounded-tr-lg border-r-4 border-t-4" />
          <Corner className="bottom-0 left-0 rounded-bl-lg border-b-4 border-l-4" />
          <Corner className="bottom-0 right-0 rounded-br-lg border-b-4 border-r-4" />
        </View>
      </View>

      <View className="absolute inset-x-0 top-0 items-center px-5 pt-4" pointerEvents="none">
        <View className="rounded-full bg-black/60 px-4 py-2">
          <Txt className="text-center text-[15px] text-white" role="body">
            {isReceipt ? 'Fit the whole receipt inside the frame.' : 'Center the product inside the frame.'}
          </Txt>
        </View>
      </View>

      <View className="absolute inset-x-0 bottom-0 items-center gap-3 px-5 pb-8 pt-4">
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Pressable
          accessibilityLabel={`Take a photo of the ${noun}`}
          accessibilityRole="button"
          accessibilityState={{ busy }}
          className="h-[76px] w-[76px] items-center justify-center rounded-full border-4 border-white active:opacity-80"
          disabled={busy}
          onPress={() => void capture()}
        >
          <View className="h-[56px] w-[56px] rounded-full bg-white" />
        </Pressable>
      </View>

      {busy ? (
        <View
          accessibilityLiveRegion="polite"
          className="absolute inset-0 items-center justify-center gap-4 bg-black/75 px-8"
        >
          <Spinner onAccent />
          <Txt className="text-center text-white" role="title">
            {isReceipt ? 'Reading your receipt…' : 'Reading your product…'}
          </Txt>
          <Txt className="text-center text-white" role="body">
            Finding the companies behind it. This takes a few seconds.
          </Txt>
        </View>
      ) : null}
    </View>
  )
}

function Corner({ className }: { className: string }) {
  return <View className={`absolute h-10 w-10 border-white ${className}`} />
}
