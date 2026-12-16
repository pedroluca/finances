import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertCircle, Mail } from 'lucide-react'
import { useAuthStore } from '../store/auth.store'
import { AuthShell } from '../components/auth-shell'
import { TextField } from '../components/ui/field'
import { Button } from '../components/ui/button'
import { Callout } from '../components/ui/misc'
import { resetPasswordPath, type ResetPasswordState } from '../lib/reset-password'

/** Esqueci minha senha: pede o email e manda o código (a senha nova é na tela seguinte) */
export default function ForgotPassword() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const requestReset = useAuthStore((s) => s.requestPasswordReset)

  const [email, setEmail] = useState(params.get('email') ?? '')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!email.trim()) {
      setError(t('auth.fillAllFields'))
      return
    }
    setSending(true)
    const result = await requestReset(email.trim())
    setSending(false)
    if (result.success && result.email) {
      const state: ResetPasswordState = { retryAfter: result.retryAfter }
      navigate(resetPasswordPath(result.email), { state })
      return
    }
    setError(result.message || t('auth.forgot.error'))
  }

  return (
    <AuthShell title={t('auth.forgot.title')} subtitle={t('auth.forgot.subtitle')}>
      {error && <Callout tone="danger" icon={AlertCircle}>{error}</Callout>}

      <form onSubmit={handleSubmit} className="space-y-6">
        <TextField
          id="email"
          type="email"
          label={t('auth.email')}
          leadingIcon={Mail}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={t('auth.emailPlaceholder')}
          autoComplete="email"
          disabled={sending}
          autoFocus
        />
        <Button type="submit" label={sending ? t('auth.forgot.sending') : t('auth.forgot.send')} loading={sending} fullWidth />
      </form>

      <p className="text-center text-sm">
        <Link to="/login" className="font-semibold text-primary hover:underline">{t('auth.verify.backToLogin')}</Link>
      </p>
    </AuthShell>
  )
}
