import { atom } from 'nanostores'
import type { IdentifiedItem } from '@/features/ledge/api'

/** Items identified by the last scan, handed from the Scan screen to the Basket screen. */
export const $scanItems = atom<IdentifiedItem[]>([])
