import { useTimelyWallet } from '@/features/wallet/data-access/use-timely-wallet'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'

// TODO(assetlinks): https://getledge.vercel.app/.well-known/assetlinks.json must list fun.timely.app
// (and its signing cert) before wallets show Timely as verified.
export const SIGN_IN_DOMAIN = 'getledge.vercel.app'
export const SIGN_IN_STATEMENT =
  'Sign in to Timely. This only proves you own this wallet. It does not move any funds or approve any transaction.'

export function isWalletCancel(error: unknown): boolean {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
        ? String(error.message)
        : ''
  return (
    code === 'ERROR_ASSOCIATION_CANCELLED' ||
    code === 'ERROR_AUTHORIZATION_FAILED' ||
    message.includes('CancellationException') ||
    message.includes('cancelled') ||
    message.includes('canceled') ||
    message.includes('declined')
  )
}

/**
 * Connect with Sign in with Solana (one wallet approval that connects and signs a message).
 * Wallets that don't support it fall back to a plain connect. Returns the wallet address.
 */
export function useConnectAndSignIn() {
  const wallet = useTimelyWallet()
  return async (): Promise<string> => {
    const session = createSignInSession()
    try {
      const out = await wallet.signIn({
        domain: SIGN_IN_DOMAIN,
        issuedAt: session.issuedAt.toISOString(),
        nonce: session.nonce,
        statement: SIGN_IN_STATEMENT,
        uri: `https://${SIGN_IN_DOMAIN}`,
        version: '1',
      })
      return String(out.account.address)
    } catch (error) {
      if (isWalletCancel(error)) throw error
      const account = await wallet.connect()
      return String(account.address)
    }
  }
}
