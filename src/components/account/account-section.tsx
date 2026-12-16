import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Key, Mail } from 'lucide-react'
import { useAuthStore } from '../../store/auth.store'
import { accents } from '../../lib/colors'
import { ListRow, ListSection } from '../ui/list'
import { ChangeEmailSheet } from './change-email-sheet'
import { ChangePasswordSheet } from './change-password-sheet'

type Open = 'email' | 'password' | null

/** Configurações → Conta: trocar o email e a senha */
export function AccountSection() {
  const { t } = useTranslation()
  const email = useAuthStore((s) => s.user?.email ?? '')
  const [open, setOpen] = useState<Open>(null)
  // Muda a cada abertura: a folha começa do zero (sem o que foi digitado da outra vez)
  const [session, setSession] = useState(0)

  const show = (which: Exclude<Open, null>) => {
    setSession((value) => value + 1)
    setOpen(which)
  }
  const close = () => setOpen(null)

  return (
    <>
      <ListSection title={t('account.section')}>
        <ListRow title={t('account.email.title')} description={email} icon={Mail} iconColor={accents.blue} onClick={() => show('email')} />
        <ListRow title={t('account.password.title')} description={t('account.password.rowDescription')} icon={Key} iconColor={accents.amber} onClick={() => show('password')} />
      </ListSection>

      <ChangeEmailSheet key={`email-${session}`} open={open === 'email'} onClose={close} />
      <ChangePasswordSheet key={`password-${session}`} open={open === 'password'} onClose={close} />
    </>
  )
}
