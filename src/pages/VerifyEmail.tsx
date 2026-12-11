import { useTranslation } from 'react-i18next'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertCircle, CheckCircle } from 'lucide-react'
import { useAuthStore } from '../store/auth.store'
import { AuthShell } from '../components/auth-shell'
import { Button } from '../components/ui/button'
import { Callout } from '../components/ui/misc'
import { CodeInput } from '../components/ui/code-input'
import type { VerifyEmailState } from '../lib/verify-email'

const CODE_LENGTH = 6

/** Confirmação do email: o código de 6 dígitos que o servidor mandou no cadastro (ou no login) */
export default function VerifyEmail() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const email = params.get('email') ?? ''
  const state = (useLocation().state ?? {}) as VerifyEmailState
  const verifyEmail = useAuthStore((s) => s.verifyEmail)
  const resendCode = useAuthStore((s) => s.resendVerificationCode)

  const [code, setCode] = useState('')
  const [error, setError] = useState(state.emailFailed ? t('auth.verify.sendFailed') : '')
  const [notice, setNotice] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [shakeKey, setShakeKey] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [resending, setResending] = useState(false)
  const [alreadyVerified, setAlreadyVerified] = useState(false)
  // Segundos até liberar o "Reenviar código" (o email que falhou já pode ser reenviado)
  const [wait, setWait] = useState(state.emailFailed ? 0 : state.retryAfter ?? 60)

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  if (!email) return <Navigate to="/login" replace />

  const submit = async (value: string) => {
    if (value.length !== CODE_LENGTH || submitting) return
    setError('')
    setNotice('')
    setSubmitting(true)
    const result = await verifyEmail(email, value)
    setSubmitting(false)
    if (result.success) {
      navigate('/dashboard', { replace: true })
      return
    }
    setError(result.message || t('auth.verify.error'))
    setInvalid(true)
    setShakeKey((key) => key + 1)
    setCode('')
    if (result.alreadyVerified) setAlreadyVerified(true)
    // Código vencido ou tentativas esgotadas: libera pedir outro na hora
    if (result.expired) setWait(0)
  }

  const resend = async () => {
    setError('')
    setNotice('')
    setResending(true)
    const result = await resendCode(email)
    setResending(false)
    if (result.success) {
      setNotice(t('auth.verify.resent'))
      setWait(result.retryAfter ?? 60)
      setCode('')
      setInvalid(false)
      return
    }
    setError(result.message || t('auth.verify.sendFailed'))
    if (result.retryAfter) setWait(result.retryAfter)
    if (result.alreadyVerified) setAlreadyVerified(true)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit(code)
  }

  return (
    <AuthShell title={t('auth.verify.title')} subtitle={t('auth.verify.subtitle', { email })}>
      {error && <Callout tone="danger" icon={AlertCircle}>{error}</Callout>}
      {notice && <Callout tone="success" icon={CheckCircle}>{notice}</Callout>}

      {alreadyVerified ? (
        <Button label={t('auth.signIn')} onClick={() => navigate('/login', { replace: true })} fullWidth />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          <CodeInput
            value={code}
            onChange={(value) => {
              setCode(value)
              setInvalid(false)
            }}
            onComplete={submit}
            length={CODE_LENGTH}
            label={t('auth.verify.codeLabel')}
            disabled={submitting}
            invalid={invalid}
            shakeKey={shakeKey}
            autoFocus
          />
          <Button
            type="submit"
            label={submitting ? t('auth.verify.confirming') : t('auth.verify.confirm')}
            loading={submitting}
            disabled={code.length !== CODE_LENGTH}
            fullWidth
          />
        </form>
      )}

      <div className="flex flex-col items-center gap-3 text-sm text-center">
        {!alreadyVerified && (
          <button
            type="button"
            onClick={resend}
            disabled={wait > 0 || resending}
            className="font-semibold text-primary hover:underline disabled:text-subtle disabled:no-underline disabled:cursor-default tabular-nums"
          >
            {wait > 0 ? t('auth.verify.resendIn', { seconds: wait }) : t('auth.verify.resend')}
          </button>
        )}
        <p className="text-muted">{t('auth.verify.spamHint')}</p>
        <p className="text-muted">
          <Link to="/register" className="font-medium text-primary hover:underline">{t('auth.verify.otherEmail')}</Link>
          <span className="mx-2" aria-hidden>·</span>
          <Link to="/login" className="font-medium text-primary hover:underline">{t('auth.verify.backToLogin')}</Link>
        </p>
      </div>
    </AuthShell>
  )
}
