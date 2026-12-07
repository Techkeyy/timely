export type Kind = 'stock' | 'etf' | 'commodity'

const ETF = new Set(['spyx', 'qqqx', 'tqqqx', 'iwmx', 'vtix', 'vtx', 'iemgx', 'schfx', 'xlex', 'copxx', 'urax', 'tbllx', 'vcxx', 'smhx'])
const COMMODITY = new Set(['gldx', 'slvx', 'ppltx', 'pallx'])

/** "AAPLx" / "Apple xStock" -> underlying ticker, company, kind. */
export function deriveStock(symbol: string, name: string) {
  const wrapped = isWrapped(name)
  const s = wrapped ? symbol.toLowerCase().replace(/^w/, '') : symbol.toLowerCase()
  const ticker = s.replace(/x$/, '').toUpperCase()
  const company = name.replace(/^wrapped\s+/i, '').replace(/\s+xStocks?$/i, '').trim()
  const kind: Kind = COMMODITY.has(s) ? 'commodity' : ETF.has(s) ? 'etf' : 'stock'
  return { ticker, company, kind }
}

export const isWrapped = (name: string) => /^wrapped\s/i.test(name)

/** Yahoo uses "-" for share classes (BRK-B). */
export const yahooTicker = (ticker: string) => ticker.replace('.', '-')
