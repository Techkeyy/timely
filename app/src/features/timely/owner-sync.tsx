import { useEffect } from 'react'

import { Hodl } from '../../../modules/hodl-lock'
import { useTimelyWallet } from '@/features/wallet/data-access/use-timely-wallet'

/**
 * Passes the connected wallet to the native watcher. Only sets an address: clearing it happens on
 * an explicit disconnect or "watch SOL only", because the account is briefly undefined at startup
 * while the wallet cache loads, and clearing then would reset the user's lock.
 */
export function OwnerSync() {
  const { account } = useTimelyWallet()
  const address = account ? String(account.address) : null
  useEffect(() => {
    if (!address || !Hodl) return
    try {
      if (Hodl.getState().owner !== address) Hodl.setOwner(address)
    } catch {
      // native side unavailable; nothing to sync
    }
  }, [address])
  return null
}
