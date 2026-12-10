import { requireOptionalNativeModule } from 'expo'

interface WalletKeepAliveNative {
  start(): Promise<boolean>
  stop(): Promise<boolean>
}

const native = requireOptionalNativeModule<WalletKeepAliveNative>('LedgeWalletKeepAlive')
let open = 0

/**
 * Run a wallet (MWA) request with Timely held in the foreground-service state, so Battery
 * saver does not cut the local websocket to the wallet while the wallet app is in front.
 */
export async function withWalletKeepAlive<T>(request: () => Promise<T>): Promise<T> {
  open += 1
  if (open === 1 && native) {
    try {
      await native.start()
      // Let the service reach startForeground before the wallet takes the screen.
      await new Promise((resolve) => setTimeout(resolve, 300))
    } catch {
      // Without the service the request can still work when Battery saver is off.
    }
  }
  try {
    return await request()
  } finally {
    open -= 1
    if (open === 0) native?.stop().catch(() => undefined)
  }
}
