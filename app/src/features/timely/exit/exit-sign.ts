import {
  getAddressDecoder,
  getBase58Decoder,
  getBase64Encoder,
  getTransactionDecoder,
  signature,
  type Transaction,
} from '@solana/kit'
import { transact, type AppIdentity, type AuthorizationStore, type useMobileWallet } from '@wallet-ui/react-native-kit'

import { withWalletKeepAlive } from '../../../../modules/wallet-keepalive'
import { mainnetRpc } from '@/features/wallet/data-access/mainnet-rpc'

/**
 * Decode a base64 Jupiter swap transaction (from /api/exit) into a kit Transaction. Same path as
 * Ledge's proven buy (kill test A1): base64 → bytes → getTransactionDecoder.
 */
export function decodeSwapTransaction(base64: string): Transaction {
  return getTransactionDecoder().decode(getBase64Encoder().encode(base64))
}

const base64ToAddress = (b64: string) => String(getAddressDecoder().decode(getBase64Encoder().encode(b64)))

export class AccountMismatchError extends Error {
  constructor(readonly approved: string) {
    super('account_mismatch')
  }
}

/**
 * Sign and send every swap in ONE wallet session, held open by the Battery-saver keep-alive.
 *
 * The session starts with a fresh `authorize` (no cached auth token): Phantom declines
 * `reauthorize` for an unverified app identity (seen in Ledge kill test A1), which is why Ledge
 * needed a fresh Connect before each buy. Doing the fresh authorize inside the same session
 * means one trip to the wallet: approve the connection, then approve the swaps.
 *
 * Refuses (before anything is signed) if the wallet approves a different account than `owner`,
 * because the proxy built the swaps with `owner` as the only signer.
 */
export async function signAndSendExit({
  chain,
  identity,
  owner,
  store,
  txs,
}: {
  chain: ReturnType<typeof useMobileWallet>['chain']
  identity: AppIdentity
  owner: string
  store?: AuthorizationStore
  txs: string[]
}): Promise<string[]> {
  const transactions = txs.map(decodeSwapTransaction)
  const {
    context: { slot },
  } = await mainnetRpc.getLatestBlockhash({ commitment: 'confirmed' }).send()

  const sigs = await withWalletKeepAlive(() =>
    transact(async (wallet) => {
      const auth = await wallet.authorize({ chain, identity })
      const accounts = auth.accounts.map((a) => {
        const address = base64ToAddress(a.address)
        return { address, addressBase64: a.address, icon: a.icon, label: a.label }
      })
      const approved = accounts.find((a) => a.address === owner)
      if (!approved) throw new AccountMismatchError(accounts[0]?.address ?? '')
      // Keep the app's cached authorization fresh (best effort).
      try {
        await store?.persist({
          accounts: accounts as never,
          authToken: auth.auth_token,
          selectedAccount: approved as never,
        })
      } catch {
        // the cache is a convenience only
      }
      return await wallet.signAndSendTransactions({ minContextSlot: Number(slot), transactions })
    }),
  )
  const decoder = getBase58Decoder()
  return sigs.map((s) => decoder.decode(s))
}

export type TxOutcome =
  | { state: 'confirmed'; signature: string }
  | { state: 'failed'; signature: string }
  | { state: 'pending'; signature: string }

/**
 * Poll mainnet until each signature is confirmed/finalized or errored, or until the timeout.
 * Anything still unknown is reported as pending, never as failed.
 */
export async function pollSignatures(signatures: string[], timeoutMs = 60_000): Promise<TxOutcome[]> {
  const outcomes: (TxOutcome | undefined)[] = signatures.map(() => undefined)
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline && outcomes.some((o) => !o)) {
    try {
      const { value } = await mainnetRpc
        .getSignatureStatuses(signatures.map(signature), { searchTransactionHistory: true })
        .send()
      value.forEach((status, i) => {
        if (outcomes[i] || !status) return
        if (status.err) outcomes[i] = { signature: signatures[i], state: 'failed' }
        else if (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized')
          outcomes[i] = { signature: signatures[i], state: 'confirmed' }
      })
    } catch {
      // RPC hiccup or offline: keep trying until the deadline, then report pending.
    }
    if (outcomes.some((o) => !o)) await new Promise((r) => setTimeout(r, 2000))
  }
  return outcomes.map((o, i) => o ?? { signature: signatures[i], state: 'pending' })
}

export type WalletFailure =
  | { kind: 'rejected'; message: string }
  | { kind: 'mismatch'; message: string }
  | { kind: 'no-wallet'; message: string }
  | { kind: 'error'; message: string }

const errorCode = (e: unknown) => (e && typeof e === 'object' && 'code' in e ? String(e.code) : '')
const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e ?? '')

/** Plain, calm words for a failed wallet session. No signature came back, so nothing is known to have been sent. */
export function explainWalletFailure(e: unknown, short: (a: string) => string): WalletFailure {
  if (e instanceof AccountMismatchError)
    return {
      kind: 'mismatch',
      message: `Your wallet approved a different account${e.approved ? ` (${short(e.approved)})` : ''}. These swaps are for the wallet Timely watches. Nothing was sent.`,
    }
  const code = errorCode(e)
  const msg = errorMessage(e)
  if (
    code === 'ERROR_ASSOCIATION_CANCELLED' ||
    code === '-3' || // ERROR_NOT_SIGNED: the user declined
    code === '-1' || // ERROR_AUTHORIZATION_FAILED: the user declined the connection
    /cancel|declin|reject/i.test(msg)
  )
    return { kind: 'rejected', message: 'Nothing was sent. The wallet closed before the swaps were approved.' }
  if (code === 'ERROR_WALLET_NOT_FOUND')
    return {
      kind: 'no-wallet',
      message: 'No wallet app on this phone answered. Install Phantom or Solflare, then try again.',
    }
  if (code === '-4')
    return {
      kind: 'error',
      message:
        "Your wallet signed but couldn't send the swaps to the network. Check your wallet's activity before trying again.",
    }
  return {
    kind: 'error',
    message: `The wallet didn't finish (${msg || 'no reason given'}). Timely received no transaction. Check your wallet's activity before trying again.`,
  }
}
