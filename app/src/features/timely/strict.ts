import { getBase58Decoder, getUtf8Encoder } from '@solana/kit'
import { createMMKV } from 'react-native-mmkv'

import { Hodl, type HodlState } from '../../../modules/hodl-lock'
import { labelFor } from '@/features/timely/config'
import { clock } from '@/features/timely/format'

const storage = createMMKV({ id: 'timely-strict' })

export interface StrictPledge {
  text: string
  untilMs: number
  signature: string | null
  signedBy: string | null
}

/** The last pledge (for showing its text while strict runs). The signature itself lives natively. */
export function getPledge(): StrictPledge | null {
  const raw = storage.getString('pledge')
  if (!raw) return null
  try {
    return JSON.parse(raw) as StrictPledge
  } catch {
    return null
  }
}

const savePledge = (p: StrictPledge) => storage.set('pledge', JSON.stringify(p))

export type StrictChoiceKey = '1h' | '4h' | 'evening' | 'tomorrow'

export interface StrictChoice {
  key: StrictChoiceKey
  label: string
  untilMs: number
}

export const atMinute = (now: number, minuteOfDay: number) => {
  const d = new Date(now)
  d.setHours(Math.floor(minuteOfDay / 60), minuteOfDay % 60, 0, 0)
  let t = d.getTime()
  if (t <= now + 5 * 60_000) t += 24 * 60 * 60_000
  return t
}

/** 1 h, 4 h, until 20:00 (or the next daily open window), until tomorrow 09:00. */
export function strictChoices(state: HodlState | null, now = Date.now()): StrictChoice[] {
  const eveningMinute = state?.windowEnabled ? state.windowStartMinute : 20 * 60
  const evening = atMinute(now, eveningMinute)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  tomorrow.setHours(9, 0, 0, 0)
  return [
    { key: '1h', label: '1 hour', untilMs: now + 60 * 60_000 },
    { key: '4h', label: '4 hours', untilMs: now + 4 * 60 * 60_000 },
    {
      key: 'evening',
      label: state?.windowEnabled ? `Until ${clock(eveningMinute)} (open window)` : `Until ${clock(eveningMinute)}`,
      untilMs: evening,
    },
    { key: 'tomorrow', label: 'Until tomorrow 09:00', untilMs: tomorrow.getTime() },
  ]
}

const isSameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** "20:00 today", "09:00 tomorrow", "09:00 on Fri 12 Dec". */
export function whenText(untilMs: number, now = Date.now()) {
  const u = new Date(untilMs)
  const t = clock(u.getHours() * 60 + u.getMinutes())
  const n = new Date(now)
  if (isSameDay(u, n)) return `${t} today`
  const tm = new Date(now)
  tm.setDate(tm.getDate() + 1)
  if (isSameDay(u, tm)) return `${t} tomorrow`
  return `${t} on ${u.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', weekday: 'short' })}`
}

/** "2 h 14 min", "38 min". */
export function leftText(untilMs: number, now = Date.now()) {
  const min = Math.max(1, Math.ceil((untilMs - now) / 60_000))
  const h = Math.floor(min / 60)
  return h > 0 ? `${h} h ${min % 60} min` : `${min} min`
}

function appsText(packages: string[]) {
  const names = packages.map(labelFor)
  if (names.length === 0) return 'my trading apps'
  if (names.length === 1) return names[0]
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** "I'm keeping Phantom and Jupiter paused until 20:00 today. — signed with Timely" */
export function pledgeText(packages: string[], untilMs: number, now = Date.now()) {
  return `I'm keeping ${appsText(packages)} paused until ${whenText(untilMs, now)}. — signed with Timely`
}

/**
 * MWA signMessages returns the signed payload; wallets append the 64-byte ed25519 signature to the
 * message (some return only the signature). Either way the signature is the last 64 bytes.
 */
export function signatureFromSigned(signed: Uint8Array): string | null {
  if (!signed || signed.length < 64) return null
  return getBase58Decoder().decode(signed.slice(signed.length - 64))
}

export const encodePledge = (text: string) => new Uint8Array(getUtf8Encoder().encode(text))

/** Stores the pledge and turns strict on natively. False when it would shorten a running strict. */
export function startStrict(p: StrictPledge): boolean {
  if (!Hodl) return false
  const ok = Hodl.setStrict(p.untilMs, p.signature)
  if (ok) savePledge(p)
  return ok
}
