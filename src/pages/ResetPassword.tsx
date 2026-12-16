import { useTranslation } from 'react-i18next'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertCircle, CheckCircle, Lock } from 'lucide-react'
import { useAuthStore } from '../store/auth.store'
import { AuthShell } from '../components/auth-shell'
import { PasswordHint } from '../components/password-hint'
import { TextField } from '../components/ui/field'
import { Button } from '../components/ui/button'
import { Callout } from '../components/ui/misc'
import { CodeInput } from '../components/ui/code-input'
import { forgotPasswordPath, type ResetPasswordState } from '../lib/reset-password'

const CODE_LENGTH = 6
const MIN_PASSWORD = 6

/** Senha nova: o código que foi para o email + a senha nova duas vezes */
export default function ResetPassword() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const email = params.get('email') ?? ''
  const state = (useLocation().state ?? {}) as ResetPasswordState
  const resetPassword = useAuthStore((s) => s.resetPassword)
  const requestReset = useAuthStore((s) => s.requestPasswordReset)

  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [shakeKey, setShakeKey] = useState(0)
  const [saving, setSaving] = useState(false)
  const [resending, setResending] = useState(false)
  // Segundos até liberar o "Reenviar código"
  const [wait, setWait] = useState(state.retryAfter ?? 60)
  const passwordRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  if (!email) return <Navigate to="/forgot-password" replace />

  const canSubmit = code.length === CODE_LENGTH && !!password && !!confirmPassword

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit || saving) return
    setError('')
    setNotice('')
    if (password.length < MIN_PASSWORD) {
      setError(t('auth.passwordTooShort'))
      return
    }
    if (password !== confirmPassword) {
      setError(t('auth.passwordsDontMatch'))
      return
    }
    setSaving(true)
    const result = await resetPassword(email, code, password)
    setSaving(false)
    if (result.success) {
      navigate('/dashboard', { replace: true })
      return
    }
    // A senha já foi conferida aqui: o que o servidor recusa é o código
    setError(result.message || t('auth.reset.error'))
    setInvalid(true)
    setShakeKey((key) => key + 1)
    setCode('')
    // Código vencido ou tentativas esgotadas: libera pedir outro na hora
    if (result.expired) setWait(0)
  }

  const resend = async () => {
    setError('')
    setNotice('')
    setResending(true)
    const result = await requestReset(email)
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
  }

  return (
    <AuthShell title={t('auth.reset.title')} subtitle={t('auth.reset.subtitle', { email })}>
      {error && <Callout tone="danger" icon={AlertCircle}>{error}</Callout>}
      {notice && <Callout tone="success" icon={CheckCircle}>{notice}</Callout>}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Para o gerenciador de senhas guardar a senha nova na conta certa */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
        <CodeInput
          value={code}
          onChange={(value) => {
            setCode(value)
            setInvalid(false)
          }}
          onComplete={() => passwordRef.current?.focus()}
          length={CODE_LENGTH}
          label={t('auth.reset.codeLabel')}
          disabled={saving}
          invalid={invalid}
          shakeKey={shakeKey}
          autoFocus
        />
        <div className="space-y-4">
          <TextField
            ref={passwordRef}
            id="newPassword"
            label={t('auth.reset.newPassword')}
            leadingIcon={Lock}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="new-password"
            secureToggle
            disabled={saving}
            hint={password && <PasswordHint ok={password.length >= MIN_PASSWORD} okText={t('auth.passwordValid')} errorText={t('auth.passwordMin')} />}
          />
          <TextField
            id="confirmNewPassword"
            label={t('auth.reset.confirmPassword')}
            leadingIcon={Lock}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="new-password"
            secureToggle
            disabled={saving}
            hint={confirmPassword && <PasswordHint ok={password === confirmPassword} okText={t('auth.passwordsMatch')} errorText={t('auth.passwordsDontMatch')} />}
          />
        </div>
        <div className="space-y-2">
          <Button
            type="submit"
            label={saving ? t('auth.reset.saving') : t('auth.reset.save')}
            loading={saving}
            disabled={!canSubmit}
            fullWidth
          />
          <p className="text-xs text-center text-subtle">{t('auth.reset.signedOutHint')}</p>
        </div>
      </form>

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
        <p className="text-muted">
          <Link to={forgotPasswordPath()} className="font-medium text-primary hover:underline">{t('auth.reset.otherEmail')}</Link>
          <span className="mx-2" aria-hidden>·</span>
          <Link to="/login" className="font-medium text-primary hover:underline">{t('auth.verify.backToLogin')}</Link>
        </p>
      </div>
    </AuthShell>
  )
}
