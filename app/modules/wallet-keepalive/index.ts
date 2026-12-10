import { requireOptionalNativeModule } from 'expo'

import { Hodl } from '../hodl-lock'

interface WalletKeepAliveNative {
  start(): Promise<boolean>
  stop(): Promise<boolean>
}

const native = requireOptionalNativeModule<WalletKeepAliveNative>('LedgeWalletKeepAlive')
let open = 0

/** Longest a single wallet round-trip is allowed to skip the card. */
const WALLET_PASS_MS = 3 * 60_000

function setWalletPass(untilMs: number) {
  try {
    Hodl?.setWalletPass(untilMs)
  } catch {
    // An older native build without setWalletPass: the card may show over the wallet.
  }
}

/**
 * Run a wallet (MWA) request with Timely held in the foreground-service state, so Battery
 * saver does not cut the local websocket to the wallet while the wallet app is in front.
 */
export async function withWalletKeepAlive<T>(request: () => Promise<T>): Promise<T> {
  open += 1
  // Timely is sending the user to their wallet itself: the Pause card must not cover the approval.
  setWalletPass(Date.now() + WALLET_PASS_MS)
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
    if (open === 0) {
      native?.stop().catch(() => undefined)
      // A few seconds' grace while the wallet hands the screen back to Timely.
      setWalletPass(Date.now() + 3_000)
    }
  }
}
