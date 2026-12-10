import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useMemo } from 'react'
import { withWalletKeepAlive } from '../../../../modules/wallet-keepalive'

const held =
  <A extends unknown[], R>(request: (...args: A) => Promise<R>) =>
  (...args: A) =>
    withWalletKeepAlive(() => request(...args))

/**
 * useMobileWallet with every wallet round-trip held open by the keep-alive service, so it
 * still works with Battery saver on (see modules/wallet-keepalive).
 */
export function useTimelyWallet(): ReturnType<typeof useMobileWallet> {
  const wallet = useMobileWallet()
  return useMemo(
    () => ({
      ...wallet,
      connect: held(wallet.connect),
      disconnect: held(wallet.disconnect),
      getTransactionSigner: (...args: Parameters<typeof wallet.getTransactionSigner>) => {
        const signer = wallet.getTransactionSigner(...args)
        return { ...signer, signAndSendTransactions: held(signer.signAndSendTransactions) }
      },
      signAndSendTransactions: held(wallet.signAndSendTransactions),
      signIn: held(wallet.signIn),
      signMessages: held(wallet.signMessages),
      signTransactions: held(wallet.signTransactions),
    }),
    [wallet],
  )
}
