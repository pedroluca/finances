import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ArrowDownRight, ArrowUpRight, CalendarRange, DollarSign, HandCoins, Repeat } from 'lucide-react'
import type { Subscription, BillingCycle } from '../../types/database'
import { StatCard, StatValue } from './d-stat-card'
import { accents } from '../../lib/colors'
import { AnimatedCurrency } from '../ui/animated-currency'

function toMonthlyEquivalent(amount: number, cycle?: BillingCycle): number {
  if (cycle === 'annual')     return amount / 12
  if (cycle === 'semiannual') return amount / 6
  return amount
}

interface DashboardStatsProps {
  totalLimit: number
  /** Gasto no ciclo atual e no anterior (parte do usuário) */
  comparison: { current: number; previous: number; change: number | null }
  /** Quanto as outras pessoas devem ao usuário */
  owedToMe: number
  hideValues: boolean
  subscriptions: Subscription[]
  ownerAuthorId?: number
  animateOnMount: boolean
}

export function DashboardStats({ totalLimit, comparison, owedToMe, hideValues, subscriptions, ownerAuthorId, animateOnMount }: DashboardStatsProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const activeSubscriptions = subscriptions.filter((s) =>
    s.active &&
    !s.paused &&
    (ownerAuthorId == null || s.author_id === ownerAuthorId)
  )
  const monthlySubTotal = activeSubscriptions.reduce((sum, s) => sum + toMonthlyEquivalent(s.amount, s.billing_cycle), 0)
  const hasSubscriptions = activeSubscriptions.length > 0

  // Gastar mais que no mês passado é ruim (vermelho); menos, bom (verde)
  const change = comparison.change
  const flat = change === null || Math.abs(change) < 0.5
  const up = change !== null && change > 0
  const changeColor = flat ? 'var(--color-muted)' : up ? accents.red : accents.green
  const ChangeIcon = up ? ArrowUpRight : ArrowDownRight

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
      <StatCard
        variant="inline"
        label={t('dashboard.stats.thisMonth')}
        value={(
          <div className="space-y-0.5 min-w-0">
            <StatValue size="lg"><AnimatedCurrency value={comparison.current} hide={hideValues} animateOnMount={animateOnMount} /></StatValue>
            {change === null ? (
              <p className="text-xs text-subtle truncate">{t('dashboard.stats.noLastMonth')}</p>
            ) : (
              <p className="flex items-center gap-0.5 text-xs font-semibold truncate" style={{ color: changeColor }}>
                {!flat && <ChangeIcon size={12} strokeWidth={2.4} className="shrink-0" />}
                <span className="truncate">{t('dashboard.stats.vsLastMonth', { value: `${Math.abs(Math.round(change))}%` })}</span>
              </p>
            )}
          </div>
        )}
        icon={CalendarRange}
        color="var(--color-primary)"
      />

      <StatCard
        variant="inline"
        label={t('dashboard.stats.totalLimit')}
        value={<StatValue size="lg"><AnimatedCurrency value={totalLimit} hide={hideValues} animateOnMount={animateOnMount} /></StatValue>}
        icon={DollarSign}
        color={accents.green}
      />

      <StatCard
        variant="inline"
        label={t('dashboard.stats.owedToMe')}
        value={<StatValue size="lg"><AnimatedCurrency value={owedToMe} hide={hideValues} animateOnMount={animateOnMount} /></StatValue>}
        icon={HandCoins}
        color={accents.amber}
        onClick={() => navigate('/receivables')}
      />

      <StatCard
        variant="inline"
        label={t('dashboard.stats.subscriptions')}
        value={
          hasSubscriptions ? (
            <StatValue size="lg"><AnimatedCurrency value={monthlySubTotal} hide={hideValues} animateOnMount={animateOnMount} /></StatValue>
          ) : (
            <p className="text-sm font-semibold text-primary">{t('dashboard.stats.manage')}</p>
          )
        }
        icon={Repeat}
        color={accents.violet}
        onClick={() => navigate('/settings/subscriptions')}
      />
    </div>
  )
}
