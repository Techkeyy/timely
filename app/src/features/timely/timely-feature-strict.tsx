import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { Hodl } from '../../../modules/hodl-lock'
import { shortAddress } from '@/features/timely/format'
import {
  atMinute,
  encodePledge,
  getPledge,
  leftText,
  pledgeText,
  signatureFromSigned,
  startStrict,
  type StrictChoiceKey,
  strictChoices,
  whenText,
} from '@/features/timely/strict'
import { TimeStepper } from '@/features/timely/time-stepper'
import { turnTimelyOn } from '@/features/timely/timely-feature-turn-on'
import { Action, Chip, Dot, Eyebrow, Notice, Num, Page, Panel, Txt } from '@/features/timely/ui'
import { isWalletCancel } from '@/features/timely/use-connect'
import { useTimelyState } from '@/features/timely/use-timely-state'
import { useTimelyWallet } from '@/features/wallet/data-access/use-timely-wallet'
import { formatError } from '@/features/wallet/util/format-error'

const STILL_OPENS = [
  'Your rule. When the market moves past it, your apps open as usual.',
  'Your daily open window, if you have one.',
  'Emergency open on the card, after a 3-minute wait.',
  'If Timely can’t check prices, it lets you in rather than keep you out.',
]

export function TimelyFeatureStrict() {
  const router = useRouter()
  const { refresh, state } = useTimelyState(15_000)
  const wallet = useTimelyWallet()
  const [pick, setPick] = useState<StrictChoiceKey | 'custom'>('evening')
  // Custom end time, as a minute of the day; defaults to two hours from now, on the quarter hour.
  const [customMinute, setCustomMinute] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 60_000)
    return (d.getHours() * 60 + Math.ceil(d.getMinutes() / 15) * 15) % (24 * 60)
  })
  const [busy, setBusy] = useState<'sign' | 'plain' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  if (!Hodl || !state) {
    return (
      <Page>
        <Notice tone="error">This build doesn’t include Timely’s lock, so strict mode isn’t available.</Notice>
      </Page>
    )
  }

  const now = state.now
  const active = state.strictActive
  const customUntil = atMinute(now, customMinute)
  const customOk = !active || customUntil > state.strictUntil
  const choices = strictChoices(state, now).filter((c) => !active || c.untilMs > state.strictUntil)
  const choice =
    pick === 'custom'
      ? customOk
        ? { key: 'custom' as const, label: 'Pick a time', untilMs: customUntil }
        : null
      : (choices.find((c) => c.key === pick) ?? choices[0] ?? null)
  const apps = state.lockedPackages
  const text = choice ? pledgeText(apps, choice.untilMs, now) : ''
  const account = wallet.account ? String(wallet.account.address) : null
  const pledge = active ? getPledge() : null

  /** A pledge to keep apps paused means nothing while Timely is off, so strict mode switches it on. */
  const ensureOn = async () => {
    if (!state.lockEnabled) await turnTimelyOn()
    else if (!state.watcherRunning) await Hodl?.start()
  }

  const turnOn = async (sign: boolean) => {
    if (!choice) return
    if (!state.canPause) {
      // Without the two Android switches nothing would be paused: sort those out before the pledge.
      router.push('/settings/permission')
      return
    }
    setError(null)
    setDone(null)
    setBusy(sign ? 'sign' : 'plain')
    try {
      let signature: string | null = null
      if (sign) {
        const signed = await wallet.signMessages(encodePledge(text))
        signature = signatureFromSigned(signed)
        if (!signature) throw new Error('The wallet returned no signature.')
      }
      const ok = startStrict({ signature, signedBy: sign ? account : null, text, untilMs: choice.untilMs })
      if (!ok) {
        setError('Strict mode is already on until later than that. It can be extended, not shortened.')
        return
      }
      try {
        await ensureOn()
      } catch (e) {
        setError(`Strict mode is set, but Timely couldn’t start watching: ${String(e)}`)
        return
      }
      setDone(
        sign ? 'Signed. Strict mode is on and your apps are paused.' : 'Strict mode is on and your apps are paused. Not signed.',
      )
    } catch (e) {
      setError(
        isWalletCancel(e)
          ? 'The wallet closed before you signed. Nothing changed.'
          : `Couldn’t sign: ${formatError(e)}`,
      )
    } finally {
      setBusy(null)
      refresh()
    }
  }

  return (
    <Page>
      {active ? (
        <View className="gap-3 pt-2">
          <View className="flex-row items-center gap-2">
            <Dot />
            <Eyebrow tone="accent">Strict mode is on</Eyebrow>
          </View>
          <Txt accessibilityRole="header" role="display">
            Until {whenText(state.strictUntil, now)}
          </Txt>
          <Num className="text-[15px] text-muted">{leftText(state.strictUntil, now)} left</Num>
        </View>
      ) : (
        <View className="gap-3 pt-2">
          <Eyebrow>Strict mode</Eyebrow>
          <Txt accessibilityRole="header" role="display">
            Make opening them anyway harder.
          </Txt>
          <Txt role="muted">
            While strict mode is on, the Pause card has no “Open anyway”. There’s only an emergency open, which waits 3
            minutes first. You sign a short pledge with your wallet so it counts.
          </Txt>
        </View>
      )}

      {active && !state.lockEnabled ? (
        <View className="gap-3">
          <Notice tone="error">Timely is off, so your apps aren’t paused right now.</Notice>
          <Action
            label="Turn Timely on"
            onPress={() =>
              void ensureOn()
                .catch((e: unknown) => setError(`Timely couldn’t start watching: ${String(e)}`))
                .finally(refresh)
            }
          />
        </View>
      ) : null}

      {active ? (
        <Panel>
          <Eyebrow>Your pledge</Eyebrow>
          <Text className="font-display-regular text-2xl leading-8 text-foreground">
            {pledge && pledge.untilMs === state.strictUntil ? pledge.text : pledgeText(apps, state.strictUntil, now)}
          </Text>
          {state.strictSignature ? (
            <Text className="font-mono text-[13px] text-muted">
              Signed{pledge?.signedBy ? ` by ${shortAddress(pledge.signedBy)}` : ''} ·{' '}
              {shortAddress(state.strictSignature)}
            </Text>
          ) : (
            <Text className="font-mono text-[13px] text-muted">Not signed</Text>
          )}
        </Panel>
      ) : null}

      <Panel>
        <Eyebrow>What still opens your apps</Eyebrow>
        {STILL_OPENS.map((line) => (
          <View className="flex-row items-start gap-3" key={line}>
            <View className="mt-[10px] h-1 w-3 rounded-full bg-separator" />
            <Txt className="flex-1" role="body">
              {line}
            </Txt>
          </View>
        ))}
      </Panel>

      {choices.length > 0 ? (
        <View className="gap-3">
          <Txt role="title">{active ? 'Extend it' : 'Until when?'}</Txt>
          <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
            {choices.map((c) => (
              <Chip key={c.key} label={c.label} onPress={() => setPick(c.key)} selected={pick === c.key} />
            ))}
            <Chip label="Pick a time" onPress={() => setPick('custom')} selected={pick === 'custom'} />
          </View>
          {pick === 'custom' ? (
            <View className="gap-2">
              <TimeStepper
                caption={`until ${whenText(customUntil, now)}`}
                minuteOfDay={customMinute}
                onChange={setCustomMinute}
              />
              {!customOk ? (
                <Txt role="caption">
                  Strict mode can only be extended. Pick a time after {whenText(state.strictUntil, now)}.
                </Txt>
              ) : null}
            </View>
          ) : null}

          <View className="gap-3 rounded-[20px] bg-surface-secondary p-5">
            <Eyebrow>The pledge</Eyebrow>
            <Text accessibilityLiveRegion="polite" className="font-display-regular text-2xl leading-8 text-foreground">
              {text}
            </Text>
            <Txt role="caption">
              Signing only proves this wallet agreed to the text. It doesn’t move funds or approve a transaction.
            </Txt>
          </View>

          {account ? (
            <>
              <Action
                busy={busy === 'sign'}
                disabled={busy != null}
                icon="create-outline"
                label="Sign pledge in wallet"
                onPress={() => void turnOn(true)}
              />
              <Action
                busy={busy === 'plain'}
                disabled={busy != null}
                label="Turn on without signing"
                onPress={() => void turnOn(false)}
                variant="quiet"
              />
            </>
          ) : (
            <>
              <Action
                busy={busy === 'plain'}
                disabled={busy != null}
                label={active ? 'Extend (not signed)' : 'Turn on strict mode'}
                onPress={() => void turnOn(false)}
              />
              <Txt role="caption">No wallet is connected, so this pledge won’t be signed.</Txt>
            </>
          )}
        </View>
      ) : null}

      {done ? <Notice>{done}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <Txt className="px-1" role="caption">
        Strict mode can’t be shortened once it’s on, and your rule and paused apps can’t be changed until it ends.
        Turning off Timely’s permissions in Android, or uninstalling Timely, still turns the Pause card off.
      </Txt>
    </Page>
  )
}
