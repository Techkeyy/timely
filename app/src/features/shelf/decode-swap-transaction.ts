import { getBase64Encoder, getTransactionDecoder, type Transaction } from '@solana/kit'

/** Decode a base64 Jupiter swapTransaction (as returned by /api/basket) into a kit Transaction. */
export function decodeSwapTransaction(base64: string): Transaction {
  return getTransactionDecoder().decode(getBase64Encoder().encode(base64))
}
