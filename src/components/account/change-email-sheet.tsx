import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, CheckCircle, Lock, Mail } from 'lucide-react'
import { useAuthStore } from '../../store/auth.store'
import { useToast } from '../Toast'
import { Button } from '../ui/button'
import { CodeInput } from '../ui/code-input'
import { TextField } from '../ui/field'
import { Callout } from '../ui/misc'
import { Sheet } from '../ui/sheet'

const CODE_LENGTH = 6

/**
 * Trocar o email nas configurações, em dois passos: o email novo com a senha da conta, depois o
 * código que foi para o email novo. O email atual só muda quando o código confere.
 */
export function ChangeEmailSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { showToast } = useToast()
  const currentEmail = useAuthStore((s) => s.user?.email ?? '')
  const requestEmailChange = useAuthStore((s) => s.requestEmailChange)
  const confirmEmailChange = useAuthStore((s) => s.confirmEmailChange)

  const [step, setStep] = useState<'form' | 'code'>('form')
  const [newEmail, setNewEmail] = useState('')
  const [password, setPassword] = useState('')
  // Email para onde o código foi, como o servidor gravou
  const [target, setTarget] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [shakeKey, setShakeKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [resending, setResending] = useState(false)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const requestCode = async (e: FormEvent) => {
    e.preventDefault()
    if (!newEmail.trim() || !password || busy) return
    setError('')
    setBusy(true)
    const result = await requestEmailChange(newEmail.trim(), password)
    setBusy(false)
    if (result.success && result.email) {
      setTarget(result.email)
      setWait(result.retryAfter ?? 60)
      setCode('')
      setInvalid(false)
      setNotice('')
      setStep('code')
      return
    }
    setError(result.message || t('account.email.sendError'))
    if (result.wrongPassword) setPassword('')
  }

  const confirm = async (value: string) => {
    if (value.length !== CODE_LENGTH || busy) return
    setError('')
    setNotice('')
    setBusy(true)
    const result = await confirmEmailChange(value)
    setBusy(false)
    if (result.success) {
      showToast(t('account.email.changed', { email: result.email ?? target }), 'success')
      onClose()
      return
    }
    setError(result.message || t('account.email.error'))
    setInvalid(true)
    setShakeKey((key) => key + 1)
    setCode('')
    if (result.expired) setWait(0)
  }

  const resend = async () => {
    setError('')
    setNotice('')
    setResending(true)
    const result = await requestEmailChange(target, password)
    setResending(false)
    if (result.success) {
      if (result.sent) {
        setNotice(t('auth.verify.resent'))
        setCode('')
        setInvalid(false)
      }
      setWait(result.retryAfter ?? 60)
      return
    }
    setError(result.message || t('auth.verify.sendFailed'))
    if (result.retryAfter) setWait(result.retryAfter)
  }

  const backToForm = () => {
    setError('')
    setNotice('')
    setStep('form')
  }

  if (step === 'code') {
    return (
      <Sheet open={open} onClose={onClose} title={t('account.email.codeTitle')} description={t('account.email.codeDescription', { email: target })}>
        <form
          className="space-y-5 pb-1"
          onSubmit={(e) => {
            e.preventDefault()
            confirm(code)
          }}
        >
          {error && <Callout tone="danger" icon={AlertCircle}>{error}</Callout>}
          {notice && <Callout tone="success" icon={CheckCircle}>{notice}</Callout>}
          <CodeInput
            value={code}
            onChange={(value) => {
              setCode(value)
              setInvalid(false)
            }}
            onComplete={confirm}
            length={CODE_LENGTH}
            label={t('auth.verify.codeLabel')}
            disabled={busy}
            invalid={invalid}
            shakeKey={shakeKey}
            autoFocus
          />
          <Button
            type="submit"
            label={busy ? t('auth.verify.confirming') : t('auth.verify.confirm')}
            loading={busy}
            disabled={code.length !== CODE_LENGTH}
            fullWidth
          />
          <div className="flex flex-col items-center gap-3 text-sm text-center">
            <button
              type="button"
              onClick={resend}
              disabled={wait > 0 || resending}
              className="font-semibold text-primary hover:underline disabled:text-subtle disabled:no-underline disabled:cursor-default tabular-nums"
            >
              {wait > 0 ? t('auth.verify.resendIn', { seconds: wait }) : t('auth.verify.resend')}
            </button>
            <p className="text-muted">{t('auth.verify.spamHint')}</p>
            <button type="button" onClick={backToForm} className="font-medium text-primary hover:underline">
              {t('auth.reset.otherEmail')}
            </button>
          </div>
        </form>
      </Sheet>
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('account.email.change')} description={t('account.email.description', { email: currentEmail })}>
      <form onSubmit={requestCode} className="space-y-5 pb-1">
        {error && <Callout tone="danger" icon={AlertCircle}>{error}</Callout>}
        <div className="space-y-4">
          <TextField
            id="newEmail"
            type="email"
            label={t('account.email.newEmail')}
            leadingIcon={Mail}
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder={t('auth.emailPlaceholder')}
            autoComplete="email"
            disabled={busy}
            autoFocus
          />
          <TextField
            id="changeEmailPassword"
            label={t('account.email.password')}
            leadingIcon={Lock}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            secureToggle
            disabled={busy}
            hint={t('account.email.passwordHint')}
          />
        </div>
        <Button
          type="submit"
          label={busy ? t('auth.forgot.sending') : t('auth.forgot.send')}
          loading={busy}
          disabled={!newEmail.trim() || !password}
          fullWidth
        />
      </form>
    </Sheet>
  )
}
