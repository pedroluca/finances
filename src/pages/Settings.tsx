import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  ExternalLink,
  EyeOff,
  GripVertical,
  KeyRound,
  Languages,
  LogOut,
  Moon,
  Repeat,
  ShieldCheck,
  Sun,
  Tag,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react'
import { useTheme } from '../hooks/useTheme'
import { useAuthStore } from '../store/auth.store'
import { useAppStore } from '../store/app.store'
import { usePrefsStore, type LanguagePreference } from '../store/prefs.store'
import type { ThemeMode } from '../contexts/ThemeContext'
import type { BillingCycle } from '../types/database'
import { LogoMark, StackContent, StackHeader } from '../components/app-header'
import { Card } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { IconTile, ListRow, ListSection, SwitchRow } from '../components/ui/list'
import { SegmentedControl } from '../components/ui/misc'
import ConfirmModal from '../components/ConfirmModal'
import { LockSettingsSection } from '../components/lock/lock-settings'
import { AccountSection } from '../components/account/account-section'
import { accents } from '../lib/colors'
import { money } from '../lib/format'
import { version } from '../../package.json'

const THEMES: ThemeMode[] = ['light', 'dark', 'system']

function toMonthlyEquivalent(amount: number, cycle?: BillingCycle): number {
  if (cycle === 'annual') return amount / 12
  if (cycle === 'semiannual') return amount / 6
  return amount
}

const openExternal = (url: string) => window.open(url, '_blank', 'noopener,noreferrer')

export default function Settings() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { theme, themeMode, setThemeMode } = useTheme()
  const { user, logout } = useAuthStore()
  const { cards, authors, categories, subscriptions, pixKeys } = useAppStore()
  const pixBanks = new Set(pixKeys.map((key) => (key.bank === 'other' ? 'other:' + (key.bank_name ?? '').toLowerCase() : key.bank))).size
  const hideValues = usePrefsStore((state) => state.hideValues)
  const setHideValues = usePrefsStore((state) => state.setHideValues)
  const language = usePrefsStore((state) => state.language)
  const setLanguage = usePrefsStore((state) => state.setLanguage)
  const [confirmLogout, setConfirmLogout] = useState(false)

  const people = authors.filter((author) => !author.is_owner)
  const linkedPeople = people.filter((author) => !!author.linked_user_email).length
  const personalCategories = categories.filter((category) => !category.is_default).length
  const activeSubscriptions = subscriptions.filter((sub) => sub.active && !sub.paused)
  const subscriptionsMonthly = activeSubscriptions.reduce((sum, sub) => sum + toMonthlyEquivalent(sub.amount, sub.billing_cycle), 0)
  const initial = user?.name?.trim().charAt(0).toUpperCase() || '?'
  const themeOptions = THEMES.map((value) => ({ value, label: t(`settings.themes.${value}`) }))
  // Cada idioma aparece com o próprio nome, que é como a pessoa o reconhece
  const languageOptions: { value: LanguagePreference; label: string }[] = [
    { value: 'system', label: t('language.system') },
    { value: 'pt-BR', label: 'Português' },
    { value: 'en', label: 'English' },
  ]

  const external = <ExternalLink size={16} className="text-subtle shrink-0" />

  return (
    <div className="min-h-screen bg-background">
      <StackHeader title={t('screens.settings')} onBack={() => navigate('/dashboard')} />

      <StackContent className="space-y-6">
        {/* Perfil */}
        <Card className="p-4 md:p-5 space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 shrink-0 rounded-full bg-primary text-on-primary flex items-center justify-center text-[22px] font-bold">
              {initial}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-lg font-semibold text-foreground truncate">{user?.name}</p>
              <p className="text-sm text-muted truncate">{user?.email}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <ProfileStat label={t('settings.stats.cards', { count: cards.length })} value={cards.length} />
            <ProfileStat label={t('settings.stats.people', { count: people.length })} value={people.length} />
            <ProfileStat label={t('settings.stats.subscriptions', { count: activeSubscriptions.length })} value={activeSubscriptions.length} />
          </div>
        </Card>

        <ListSection title={t('settings.manage')}>
          <ListRow
            title={t('settings.people.title')}
            description={people.length
              ? t('settings.people.count', { count: people.length }) + (linkedPeople ? ` · ${t('settings.people.linked', { count: linkedPeople })}` : '')
              : t('settings.people.empty')}
            icon={Users}
            iconColor={accents.violet}
            onClick={() => navigate('/settings/manage-authors')}
          />
          <ListRow
            title={t('settings.cardOrder.title')}
            description={t('settings.cardOrder.description')}
            icon={GripVertical}
            iconColor={accents.blue}
            onClick={() => navigate('/settings/card-order')}
          />
          <ListRow
            title={t('settings.categories.title')}
            description={personalCategories
              ? t('settings.categories.count', { count: personalCategories })
              : t('settings.categories.empty')}
            icon={Tag}
            iconColor={accents.emerald}
            onClick={() => navigate('/settings/categories')}
          />
          <ListRow
            title={t('settings.subscriptions.title')}
            description={activeSubscriptions.length ? t('settings.subscriptions.perMonth', { amount: money(subscriptionsMonthly, hideValues) }) : t('settings.subscriptions.empty')}
            icon={Repeat}
            iconColor={accents.amber}
            onClick={() => navigate('/settings/subscriptions')}
          />
          <ListRow
            title={t('settings.pixKeys.title')}
            description={pixKeys.length
              ? `${t('settings.pixKeys.count', { count: pixKeys.length })} · ${t('settings.pixKeys.banks', { count: pixBanks })}`
              : t('settings.pixKeys.empty')}
            icon={KeyRound}
            iconColor={accents.teal}
            onClick={() => navigate('/settings/pix-keys')}
          />
        </ListSection>

        <ListSection title={t('settings.preferences')}>
          <div className="px-4 py-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <IconTile icon={theme === 'dark' ? Moon : Sun} color={accents.amber} />
              <div className="flex-1 min-w-0">
                <p className="text-base text-foreground">{t('settings.appearance')}</p>
                <p className="text-xs text-muted mt-0.5">{t('settings.appearanceHint')}</p>
              </div>
            </div>
            <SegmentedControl options={themeOptions} value={themeMode} onChange={setThemeMode} />
          </div>
          <div className="px-4 py-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <IconTile icon={Languages} color={accents.blue} />
              <div className="flex-1 min-w-0">
                <p className="text-base text-foreground">{t('language.title')}</p>
                <p className="text-xs text-muted mt-0.5">{t('language.description')}</p>
              </div>
            </div>
            <SegmentedControl options={languageOptions} value={language} onChange={setLanguage} />
          </div>
          <SwitchRow
            title={t('settings.hideValues')}
            description={t('settings.hideValuesHint')}
            icon={EyeOff}
            iconColor={accents.gray}
            checked={hideValues}
            onChange={setHideValues}
          />
        </ListSection>

        <AccountSection />

        <LockSettingsSection />

        <ListSection title={t('settings.about')}>
          <ListRow title={t('settings.privacy')} icon={ShieldCheck} iconColor={accents.blue} onClick={() => navigate('/privacy')} />
          <ListRow
            title={t('settings.developer')}
            description="Pedro Luca Prates"
            icon={UserRound}
            iconColor={accents.violet}
            accessory={external}
            onClick={() => openExternal('https://pedroluca.dev.br')}
          />
          <ListRow title={t('settings.deleteAccount')} icon={Trash2} destructive onClick={() => navigate('/settings/delete-account')} />
        </ListSection>

        <Button label={t('settings.signOut')} icon={LogOut} variant="danger-soft" fullWidth onClick={() => setConfirmLogout(true)} />

        <div className="flex flex-col items-center gap-2 pb-2">
          <LogoMark size={36} />
          <div className="text-center">
            <p className="text-sm font-semibold text-foreground">Finances</p>
            <p className="text-xs text-subtle">{t('settings.version', { version })}</p>
          </div>
        </div>
      </StackContent>

      <ConfirmModal
        isOpen={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        onConfirm={logout}
        title={t('settings.signOut')}
        message={t('settings.signOutMessage')}
        confirmText={t('settings.signOutConfirm')}
        icon={LogOut}
        isDestructive
      />
    </div>
  )
}

function ProfileStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex-1 min-w-0 bg-surface-2 rounded-xl px-3 py-2.5">
      <p className="text-lg font-bold text-foreground">{value}</p>
      <p className="text-xs text-muted truncate">{label}</p>
    </div>
  )
}
