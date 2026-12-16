import { useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertCircle, Lock } from 'lucide-react'
import { useAuthStore } from '../../store/auth.store'
import { useToast } from '../Toast'
import { PasswordHint } from '../password-hint'
import { Button } from '../ui/button'
import { TextField } from '../ui/field'
import { Callout } from '../ui/misc'
import { Sheet } from '../ui/sheet'

const MIN_PASSWORD = 6

/** Trocar a senha nas configurações: a atual + a nova duas vezes. Este navegador continua na conta. */
export function ChangePasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const { showToast } = useToast()
  const email = useAuthStore((s) => s.user?.email ?? '')
  const changePassword = useAuthStore((s) => s.changePassword)

  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const canSubmit = !!current && !!password && !!confirmPassword

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit || saving) return
    setError('')
    if (password.length < MIN_PASSWORD) return setError(t('auth.passwordTooShort'))
    if (password !== confirmPassword) return setError(t('auth.passwordsDontMatch'))
    setSaving(true)
    const result = await changePassword(current, password)
    setSaving(false)
    if (result.success) {
      showToast(t('account.password.changed'), 'success')
      onClose()
      return
    }
    setError(result.message || t('account.password.error'))
    if (result.wrongPassword) setCurrent('')
  }

  return (
    <Sheet open={open} onClose={onClose} title={t('account.password.change')} description={t('account.password.hint')}>
      <form onSubmit={handleSubmit} className="space-y-5 pb-1">
        {/* Para o gerenciador de senhas guardar a senha nova na conta certa */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
        {error && <Callout tone="danger" icon={AlertCircle}>{error}</Callout>}
        <div className="space-y-4">
          <TextField
            id="currentPassword"
            label={t('account.password.current')}
            leadingIcon={Lock}
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            placeholder="••••••••"
            autoComplete="current-password"
            secureToggle
            disabled={saving}
            autoFocus
          />
          <TextField
            id="changeNewPassword"
            label={t('account.password.new')}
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
            id="changeConfirmPassword"
            label={t('account.password.confirm')}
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
        <Button
          type="submit"
          label={saving ? t('account.password.saving') : t('account.password.save')}
          loading={saving}
          disabled={!canSubmit}
          fullWidth
        />
      </form>
    </Sheet>
  )
}
