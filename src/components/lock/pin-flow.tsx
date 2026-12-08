import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LockKeyhole } from 'lucide-react'
import { checkPin, lockNow, PIN_MAX, PIN_MIN, useLockStore } from '../../lib/app-lock'
import { Button } from '../ui/button'
import { PinKeypad, PinSlots } from './pin-pad'

export type PinStep = 'current' | 'new' | 'confirm'

/**
 * Passo a passo do PIN: conferir o atual, criar um novo e confirmar.
 * Criar usa new → confirm; trocar, current → new → confirm; desligar, só current.
 */
export function PinFlow({ steps, onComplete, onCancel, cancelLabel, active = true }: {
  steps: PinStep[]
  /** Recebe o PIN novo (ou nada, quando o fluxo só confere o atual) */
  onComplete: (pin?: string) => void | Promise<void>
  onCancel: () => void
  cancelLabel?: string
  active?: boolean
}) {
  const { t } = useTranslation()
  const length = useLockStore((state) => state.pin?.length ?? PIN_MAX)
  const [index, setIndex] = useState(0)
  const [value, setValue] = useState('')
  const [chosen, setChosen] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [shake, setShake] = useState(0)
  const [busy, setBusy] = useState(false)

  const step = steps[index]
  const maxLength = step === 'current' ? length : step === 'confirm' ? chosen.length : PIN_MAX

  // As bolinhas ficam vermelhas e tremem um instante antes de limpar
  const fail = (message: string) => {
    setError(message)
    setShake((count) => count + 1)
    setBusy(true)
    setTimeout(() => {
      setValue('')
      setBusy(false)
    }, 450)
  }

  const next = async (pin: string) => {
    if (busy) return
    setError(null)

    if (step === 'current') {
      setBusy(true)
      const result = await checkPin(pin)
      setBusy(false)
      if (result === 'wrong') return fail(t('lock.wrong'))
      if (result === 'wait') return fail(t('lock.tooMany'))
      if (result === 'blocked') {
        // Errou demais: o bloqueio passa a pedir a senha da conta
        lockNow()
        return onCancel()
      }
    }

    if (step === 'new') setChosen(pin)
    if (step === 'confirm' && pin !== chosen) {
      // Não bate: volta para escolher de novo
      setIndex(steps.indexOf('new'))
      setChosen('')
      return fail(t('lock.setup.mismatch'))
    }

    if (index < steps.length - 1) {
      setIndex(index + 1)
      setValue('')
      return
    }

    setBusy(true)
    try {
      await onComplete(step === 'confirm' ? pin : undefined)
    } finally {
      setBusy(false)
    }
  }

  // Criando, o PIN pode ter de 4 a 6 números: com 6 segue sozinho, com menos é no botão
  const canContinue = step === 'new' && value.length >= PIN_MIN && value.length < PIN_MAX

  return (
    <div className="flex flex-col items-center text-center pt-2 pb-1">
      <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-4">
        <LockKeyhole size={24} />
      </div>
      <h2 className="text-lg font-semibold text-foreground">{t(`lock.setup.${step}Title`)}</h2>
      <p className="text-sm text-muted leading-5 mt-1 max-w-xs">{t(`lock.setup.${step}Description`)}</p>

      <div className="mt-7">
        <PinSlots
          min={step === 'new' ? PIN_MIN : maxLength}
          max={maxLength}
          filled={value.length}
          error={!!error && !!value}
          shakeKey={shake}
          focused={!busy && active}
        />
      </div>
      <p role="alert" className="text-sm text-danger h-5 mt-3">{error}</p>

      <PinKeypad
        className="mt-3"
        value={value}
        onChange={(pin) => {
          setValue(pin)
          if (pin) setError(null)
        }}
        maxLength={maxLength}
        onComplete={next}
        onEnter={() => canContinue && next(value)}
        busy={busy}
        active={active}
      />

      <div className="w-full max-w-xs mt-6 space-y-2">
        {step === 'new' && (
          <Button label={t('lock.setup.continue')} fullWidth disabled={!canContinue} onClick={() => next(value)} />
        )}
        <Button label={cancelLabel ?? t('common.cancel')} variant="ghost" fullWidth onClick={onCancel} />
      </div>
    </div>
  )
}
