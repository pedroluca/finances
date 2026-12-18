import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useAuthStore } from '../store/auth.store'
import { Mail, Lock, AlertCircle, CheckCircle2 } from 'lucide-react'
import { AuthShell } from '../components/auth-shell'
import { TextField } from '../components/ui/field'
import { Button } from '../components/ui/button'
import { Callout } from '../components/ui/misc'
import { verifyEmailPath, type VerifyEmailState } from '../lib/verify-email'
import { forgotPasswordPath } from '../lib/reset-password'

export default function Login() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { login, isLoading } = useAuthStore()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  // Vindo da exclusão da conta (Configurações → Excluir conta)
  const [searchParams] = useSearchParams()
  const accountDeleted = searchParams.get('deleted') === '1'

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')

    if (!email || !password) {
      setError(t('auth.fillAllFields'))
      return
    }

    const result = await login(email, password)

    if (result.success) {
      navigate('/dashboard')
    } else if (result.needsVerification && result.email) {
      const state: VerifyEmailState = { retryAfter: result.retryAfter, emailFailed: result.emailFailed }
      navigate(verifyEmailPath(result.email), { state })
    } else {
      setError(result.message || t('auth.loginError'))
    }
  }

  return (
    <AuthShell
      title={t('auth.loginTitle')}
      subtitle={t('auth.loginSubtitle')}
      footer={(
        <p className="text-center text-sm text-muted">
          {t('auth.developedBy')}{' '}
          <a href="https://pedroluca.dev.br" target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
            Pedro Luca Prates
          </a>
        </p>
      )}
    >
      {accountDeleted && !error && <Callout tone="success" icon={CheckCircle2}>{t('deleteAccount.done')}</Callout>}
      {error && <Callout tone="danger" icon={AlertCircle}>{error}</Callout>}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="space-y-4">
          <TextField
            id="email"
            type="email"
            label={t('auth.email')}
            leadingIcon={Mail}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('auth.emailPlaceholder')}
            autoComplete="email"
            disabled={isLoading}
            autoFocus
          />
          <TextField
            id="password"
            label={t('auth.password')}
            leadingIcon={Lock}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            secureToggle
            disabled={isLoading}
          />
          <div className="flex justify-end -mt-1">
            <Link to={forgotPasswordPath(email)} className="text-sm font-medium text-primary hover:underline">
              {t('auth.forgotLink')}
            </Link>
          </div>
        </div>

        <Button type="submit" label={isLoading ? t('auth.signingIn') : t('auth.signIn')} loading={isLoading} fullWidth />
      </form>

      <p className="text-center text-sm text-muted">
        {t('auth.noAccount')}{' '}
        <Link to="/register" className="font-semibold text-primary hover:underline">
          {t('auth.createAccount')}
        </Link>
      </p>
    </AuthShell>
  )
}
