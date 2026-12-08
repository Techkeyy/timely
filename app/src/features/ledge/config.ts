export const PROXY_URL = (process.env.EXPO_PUBLIC_PROXY_URL ?? 'https://ledge-proxy.vercel.app').replace(/\/$/, '')

export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const SOL_MINT = 'So11111111111111111111111111111111111111112'

/** SOL kept back for transaction fees and rent when paying with SOL. */
export const SOL_FEE_RESERVE = 0.02

export const AMOUNTS_USD = [1, 2, 5] as const

export const solscanToken = (mint: string) => `https://solscan.io/token/${mint}`
export const solscanTx = (signature: string, devnet = false) =>
  `https://solscan.io/tx/${signature}${devnet ? '?cluster=devnet' : ''}`
