import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, AlertTriangle, CreditCard, KeyRound, Lock, Mail, MessageSquareText, ReceiptText, Repeat, Share2, Tags, Trash2, UserX, Users } from 'lucide-react'
import { StackContent, StackHeader } from '../../components/app-header'
import ConfirmModal from '../../components/ConfirmModal'
import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import { FieldLabel, TextField } from '../../components/ui/field'
import { ListRow, ListSection } from '../../components/ui/list'
import { Callout, Chip, SwitchField } from '../../components/ui/misc'
import { accents } from '../../lib/colors'
import { cn } from '../../lib/cn'
import { fieldClass } from '../../lib/formStyles'
import { useAppStore } from '../../store/app.store'
import { useAuthStore } from '../../store/auth.store'
import type { CardWithBalance } from '../../types/database'

/** Mesmos códigos que o auth.php aceita (deleteAccount) e que o app nativo manda */
const DELETE_REASONS = ['no_longer_use', 'other_app', 'missing_feature', 'hard_to_use', 'bugs', 'privacy', 'other'] as const
type DeleteReason = (typeof DELETE_REASONS)[number]
type Step = 1 | 2 | 3
const COMMENT_MAX = 1000

/**
 * Exclusão de conta em três etapas, como no app: o que acontece → por que está saindo (opcional) →
 * senha. Exclui na hora; a página pública /delete-account segue com o pedido por email para quem
 * não consegue entrar.
 */
export default function DeleteAccountFlow() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user, logout, deleteAccount } = useAuthStore()
  const { cards, bills, subscriptions, authors, categories, pixKeys } = useAppStore()

  const [step, setStep] = useState<Step>(1)
  const [reasons, setReasons] = useState<DeleteReason[]>([])
  const [comment, setComment] = useState('')
  const [password, setPassword] = useState('')
  const [understood, setUnderstood] = useState(false)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)

  const goTo = (next: Step) => {
    setStep(next)
    window.scrollTo({ top: 0 })
  }
  // Voltar: uma etapa por vez; da primeira, para as configurações
  const back = () => (step > 1 ? goTo((step - 1) as Step) : navigate('/settings'))

  const toggleReason = (reason: DeleteReason) =>
    setReasons((current) => (current.includes(reason) ? current.filter((item) => item !== reason) : [...current, reason]))

  const skipReason = () => {
    setReasons([])
    setComment('')
    goTo(3)
  }

  const canSubmit = !!password && understood && !deleting
  const submit = async () => {
    if (!canSubmit) return
    setError('')
    setDeleting(true)
    const result = await deleteAccount(password, reasons, comment)
    // Deu certo: o store limpa o navegador e vai para /login?deleted=1
    if (result.success) return
    setDeleting(false)
    setError(result.message || t('deleteAccount.error'))
    if (result.wrongPassword) setPassword('')
  }

  return (
    <div className="min-h-screen bg-background">
      <StackHeader title={t('deleteAccount.flowTitle')} onBack={back} />

      <StackContent className="space-y-6">
        <Steps step={step} />

        {step === 1 && (
          <IntroStep
            cards={cards as CardWithBalance[]}
            counts={{
              bills: bills.length,
              subscriptions: subscriptions.length,
              people: authors.filter((author) => !author.is_owner).length,
              categories: categories.filter((category) => !category.is_default).length,
              pix: pixKeys.length,
            }}
            sharesOut={authors.some((author) => !author.is_owner && !!author.linked_user_id)}
            onContinue={() => goTo(2)}
            onSignOut={() => setConfirmLogout(true)}
          />
        )}

        {step === 2 && (
          <section className="space-y-6">
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-foreground">{t('deleteAccount.reasonTitle')}</h2>
              <p className="text-sm leading-5 text-muted">{t('deleteAccount.reasonText')}</p>
            </div>

            <div className="flex flex-wrap gap-2">
              {DELETE_REASONS.map((reason) => (
                <Chip key={reason} label={t(`deleteAccount.reasons.${reason}`)} selected={reasons.includes(reason)} onClick={() => toggleReason(reason)} />
              ))}
            </div>

            <div>
              <FieldLabel label={t('deleteAccount.commentLabel')} icon={MessageSquareText} htmlFor="delete-comment" />
              <textarea
                id="delete-comment"
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder={t('deleteAccount.commentPlaceholder')}
                maxLength={COMMENT_MAX}
                rows={4}
                className={cn(fieldClass, 'h-auto min-h-24 py-3 resize-y')}
              />
              <p className="text-xs text-subtle mt-1.5">{t('deleteAccount.commentHint')}</p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <Button label={t('deleteAccount.skip')} variant="ghost" onClick={skipReason} />
              <Button label={t('deleteAccount.continue')} variant="danger" onClick={() => goTo(3)} />
            </div>
          </section>
        )}

        {step === 3 && (
          <form
            className="space-y-6"
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-foreground">{t('deleteAccount.confirmTitle')}</h2>
              <p className="text-sm leading-5 text-muted">{t('deleteAccount.confirmText')}</p>
            </div>

            <Card className="flex items-center gap-3 px-4 py-3.5">
              <Mail size={18} className="text-muted shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-subtle">{t('deleteAccount.accountLabel')}</p>
                <p className="text-sm font-semibold text-foreground truncate">{user?.email}</p>
              </div>
            </Card>

            {error && <Callout tone="danger" icon={AlertCircle}>{error}</Callout>}

            <TextField
              label={t('deleteAccount.passwordLabel')}
              leadingIcon={Lock}
              name="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              secureToggle
              autoComplete="current-password"
              hint={t('deleteAccount.passwordHint')}
              disabled={deleting}
            />

            <SwitchField title={t('deleteAccount.understand')} checked={understood} onChange={setUnderstood} />

            <Button type="submit" label={t('deleteAccount.submit')} icon={Trash2} variant="danger" fullWidth loading={deleting} disabled={!canSubmit} />
          </form>
        )}
      </StackContent>

      <ConfirmModal
        isOpen={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={logout}
        title={t('settings.signOut')}
        message={t('settings.signOutMessage')}
        confirmText={t('settings.signOutConfirm')}
      />
    </div>
  )
}

function Steps({ step }: { step: Step }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-[0.6px] text-subtle">{t('deleteAccount.step', { step, total: 3 })}</p>
      <div className="flex gap-1.5">
        {[1, 2, 3].map((index) => (
          <div key={index} className={cn('flex-1 h-1.5 rounded-full', index <= step ? 'bg-danger' : 'bg-surface-2')} />
        ))}
      </div>
    </div>
  )
}

function IntroStep({ cards, counts, sharesOut, onContinue, onSignOut }: {
  cards: CardWithBalance[]
  counts: { bills: number; subscriptions: number; people: number; categories: number; pix: number }
  sharesOut: boolean
  onContinue: () => void
  onSignOut: () => void
}) {
  const { t } = useTranslation()
  const sharesIn = cards.some((card) => !!card.is_shared)
  const rows = [
    { key: 'cards', icon: CreditCard, color: 'var(--color-primary)', count: cards.filter((card) => !card.is_shared).length },
    { key: 'bills', icon: ReceiptText, color: accents.amber, count: counts.bills },
    { key: 'subscriptions', icon: Repeat, color: accents.violet, count: counts.subscriptions },
    { key: 'people', icon: Users, color: accents.blue, count: counts.people },
    { key: 'categories', icon: Tags, color: accents.teal, count: counts.categories },
    { key: 'pix', icon: KeyRound, color: accents.green, count: counts.pix },
  ] as const

  return (
    <section className="space-y-6">
      <div className="flex flex-col items-center text-center gap-3 px-2">
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center bg-danger/10 text-danger">
          <UserX size={30} strokeWidth={2.1} />
        </div>
        <h2 className="text-xl font-bold text-foreground">{t('deleteAccount.introTitle')}</h2>
        <p className="text-sm leading-5 text-muted max-w-md">{t('deleteAccount.introText')}</p>
      </div>

      <ListSection title={t('deleteAccount.whatGoes')} footer={t('deleteAccount.whatGoesFooter')}>
        {rows.map((row) => (
          <ListRow
            key={row.key}
            title={t(`deleteAccount.items.${row.key}`)}
            icon={row.icon}
            iconColor={row.color}
            value={row.count > 0 ? String(row.count) : undefined}
          />
        ))}
      </ListSection>

      {(sharesOut || sharesIn) && (
        <Callout tone="info" icon={Share2} title={t('deleteAccount.sharedTitle')}>
          {[sharesOut && t('deleteAccount.sharedOut'), sharesIn && t('deleteAccount.sharedIn')].filter(Boolean).join(' ')}
        </Callout>
      )}

      <Callout tone="danger" icon={AlertTriangle} title={t('deleteAccount.noUndoTitle')}>
        {t('deleteAccount.noUndo')}
      </Callout>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
        <Button label={t('deleteAccount.signOutInstead')} variant="ghost" onClick={onSignOut} />
        <Button label={t('deleteAccount.continue')} variant="danger" onClick={onContinue} />
      </div>
    </section>
  )
}
