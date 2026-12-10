import { useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { AppState } from 'react-native'

import { Hodl, type HodlState, parseBag } from '../../../modules/hodl-lock'

function read(): HodlState | null {
  if (!Hodl) return null
  try {
    return Hodl.getState()
  } catch {
    return null
  }
}

/** Native lock state, re-read while the screen is focused and whenever the app comes back. */
export function useTimelyState(pollMs = 4000) {
  const [state, setState] = useState<HodlState | null>(read)
  const refresh = useCallback(() => setState(read()), [])

  useFocusEffect(
    useCallback(() => {
      refresh()
      const id = setInterval(refresh, pollMs)
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'active') refresh()
      })
      return () => {
        clearInterval(id)
        sub.remove()
      }
    }, [refresh, pollMs]),
  )

  const bag = useMemo(() => parseBag(state?.bagJson), [state?.bagJson])
  return { bag, refresh, state }
}
