// All tunable safety constants live here.
export const REFUSE_LIQUIDITY_USD = 10_000
export const REFUSE_VOLUME_USD = 1_000
export const THIN_LIQUIDITY_USD = 100_000

export const MAX_PRICE_IMPACT_PCT = 1 // percent
export const MIN_LINE_USD = 0.5
export const MAX_LINE_USD = 100
export const MAX_LINES = 8
export const SLIPPAGE_BPS = 100

export const UNIVERSE_TTL_MS = 10 * 60 * 1000
export const DATA_TTL_MS = 60 * 1000

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const SOL_MINT = 'So11111111111111111111111111111111111111112'
export const USDC_DECIMALS = 6
export const SOL_DECIMALS = 9

export const solanaRpcUrl = () => process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com'
