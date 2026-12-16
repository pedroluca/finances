import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, CreditCard, ReceiptText, RotateCw } from 'lucide-react'
import { Card } from '../ui/card'
import { Badge } from '../ui/misc'
import { IconButton } from '../ui/icon-button'
import { Skeleton } from '../ui/skeleton'
import { cn } from '../../lib/cn'
import { compactCurrency, dayMonth, money, monthYearLabel, monthYearTitle, weekdayInitials, weekdayLabel } from '../../lib/format'
import { toDateKey } from '../../lib/invoices'
import {
  type CalendarPayment, type DayTone, type PaymentStatus,
  dayTone, daysUntil, fetchCalendarMonth, monthGrid, monthSummary, parseDateKey, paymentStatus, paymentsByDay, shiftMonth,
} from '../../lib/payments-calendar'
import { useAuthStore } from '../../store/auth.store'

// Meses já carregados, por usuário: voltar à Início ou a um mês já visto mostra na hora e atualiza por trás
const monthCache = new Map<string, CalendarPayment[]>()

function useCalendarMonth(userId: number | undefined, year: number, month: number) {
  const key = `${userId ?? 0}:${year}-${month}`
  const [loaded, setLoaded] = useState<Record<string, CalendarPayment[]>>({})
  const [failed, setFailed] = useState<Record<string, boolean>>({})
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    fetchCalendarMonth(year, month)
      .then((payments) => {
        monthCache.set(key, payments)
        if (!active) return
        setLoaded((previous) => ({ ...previous, [key]: payments }))
        setFailed((previous) => ({ ...previous, [key]: false }))
      })
      .catch(() => {
        if (active) setFailed((previous) => ({ ...previous, [key]: true }))
      })
    return () => {
      active = false
    }
  }, [key, year, month, attempt])

  const payments = loaded[key] ?? monthCache.get(key) ?? null
  return {
    payments,
    error: payments === null && !!failed[key],
    retry: () => {
      setFailed((previous) => ({ ...previous, [key]: false }))
      setAttempt((value) => value + 1)
    },
  }
}

const toneCell: Record<DayTone, string> = {
  paid: 'bg-success/15 text-success hover:bg-success/25',
  pending: 'bg-primary/15 text-primary hover:bg-primary/25',
  overdue: 'bg-danger/15 text-danger hover:bg-danger/25',
  projected: 'border border-dashed border-subtle text-muted hover:bg-surface-2',
}

const toneSwatch: Record<DayTone, string> = {
  paid: 'bg-success',
  pending: 'bg-primary',
  overdue: 'bg-danger',
  projected: 'border border-dashed border-subtle',
}

const LEGEND: DayTone[] = ['paid', 'pending', 'overdue', 'projected']

/** Valor que o pagamento mostra: o que falta enquanto está em aberto, o total quando pago ou previsto */
function shownAmount(payment: CalendarPayment, status: PaymentStatus): number {
  if (status === 'paid' || status === 'projected') return payment.amount ?? 0
  return payment.open_amount
}

export function DashboardPaymentsCalendar({ hideValues }: { hideValues: boolean }) {
  const { t } = useTranslation()
  const userId = useAuthStore((state) => state.user?.id)

  const today = new Date()
  const todayKey = toDateKey(today)
  const current = { year: today.getFullYear(), month: today.getMonth() + 1 }

  const [view, setView] = useState(current)
  const [selected, setSelected] = useState<{ month: string; day: number } | null>(null)
  const { year, month } = view
  const monthKey = `${year}-${month}`
  const isCurrentMonth = year === current.year && month === current.month

  const { payments, error, retry } = useCalendarMonth(userId, year, month)
  const loading = payments === null && !error
  const byDay = useMemo(() => paymentsByDay(payments ?? []), [payments])
  const summary = monthSummary(payments ?? [], todayKey)
  const cells = monthGrid(year, month)

  // Sem escolha neste mês: hoje no mês atual, senão o primeiro dia com vencimento
  const firstDayWithPayments = byDay.size > 0 ? Math.min(...byDay.keys()) : 1
  const selectedDay = selected?.month === monthKey ? selected.day : isCurrentMonth ? today.getDate() : firstDayWithPayments
  const selectedDate = new Date(year, month - 1, selectedDay)

  const goTo = (target: { year: number; month: number }) => {
    setView(target)
    setSelected(null)
  }

  const overdue = !loading && summary.overdue > 0.004 ? t('calendar.overdueAmount', { value: money(summary.overdue, hideValues) }) : null
  const notes = [
    summary.projected > 0.004 && t('calendar.projectedNote', { value: money(summary.projected, hideValues) }),
    summary.pendingAmounts > 0 && t('calendar.pendingAmounts', { count: summary.pendingAmounts }),
  ].filter(Boolean)

  return (
    <Card className="p-4 md:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-lg font-semibold text-foreground truncate">{t('calendar.title')}</h2>
          {!isCurrentMonth && (
            <button
              type="button"
              onClick={() => goTo(current)}
              className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
            >
              {t('calendar.backToToday')}
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-1 rounded-xl bg-surface-2 p-1 sm:justify-start">
          <IconButton icon={ChevronLeft} label={t('calendar.previousMonth')} variant="surface" size={34} iconSize={18} onClick={() => goTo(shiftMonth(year, month, -1))} />
          <p className="min-w-[10.5rem] text-center text-sm font-semibold text-foreground" aria-live="polite">{monthYearTitle(month, year)}</p>
          <IconButton icon={ChevronRight} label={t('calendar.nextMonth')} variant="surface" size={34} iconSize={18} onClick={() => goTo(shiftMonth(year, month, 1))} />
        </div>
      </div>

      <div className="space-y-2">
        <div className="grid grid-cols-3 gap-2">
          <SummaryBox label={t('calendar.monthTotal')} value={money(summary.total, hideValues)} loading={loading} error={error} />
          <SummaryBox label={t('calendar.paid')} value={money(summary.paid, hideValues)} swatch="bg-success" loading={loading} error={error} />
          <SummaryBox label={t('calendar.toPay')} value={money(summary.open, hideValues)} swatch="bg-primary" loading={loading} error={error} />
        </div>
        {(overdue || notes.length > 0) && (
          <p className="text-[11px] text-subtle">
            {overdue && <span className="font-semibold text-danger">{overdue}</span>}
            {overdue && notes.length > 0 && ' · '}
            {notes.join(' · ')}
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div>
          <div className="mb-1.5 grid grid-cols-7 gap-1 sm:gap-1.5">
            {weekdayInitials().map((initial, index) => (
              <span key={index} className="text-center text-[11px] font-semibold text-subtle">{initial}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {cells.map((day, index) => {
              if (day === null) return <span key={`empty-${index}`} />
              const dayPayments = byDay.get(day) ?? []
              const date = new Date(year, month - 1, day)
              return (
                <DayCell
                  key={day}
                  day={day}
                  payments={dayPayments}
                  tone={dayTone(dayPayments, todayKey)}
                  todayKey={todayKey}
                  isToday={toDateKey(date) === todayKey}
                  isSelected={day === selectedDay}
                  hideValues={hideValues}
                  label={dayPayments.length > 0 ? t('calendar.dayLabel', { date: weekdayLabel(date), count: dayPayments.length }) : weekdayLabel(date)}
                  onSelect={() => setSelected({ month: monthKey, day })}
                />
              )
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
            {LEGEND.map((tone) => (
              <span key={tone} className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                <span className={cn('h-2.5 w-2.5 rounded-[4px]', toneSwatch[tone])} />
                {t(`calendar.legend.${tone}`)}
              </span>
            ))}
          </div>
        </div>

        <div className="min-w-0 space-y-2.5 border-t border-border pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-foreground">{weekdayLabel(selectedDate)}</p>
            {toDateKey(selectedDate) === todayKey && <Badge label={t('calendar.today')} tone="primary" />}
          </div>

          {error ? (
            <div className="flex flex-col items-start gap-2 py-1">
              <p className="text-sm text-danger">{t('calendar.error')}</p>
              <button type="button" onClick={retry} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
                <RotateCw size={14} /> {t('calendar.retry')}
              </button>
            </div>
          ) : loading ? (
            <Skeleton className="h-[4.25rem]" />
          ) : (byDay.get(selectedDay) ?? []).length === 0 ? (
            <p className="py-1 text-sm text-muted">{(payments ?? []).length === 0 ? t('calendar.nothingThisMonth') : t('calendar.nothingThisDay')}</p>
          ) : (
            <div className="space-y-2">
              {(byDay.get(selectedDay) ?? []).map((payment) => (
                <PaymentRow key={payment.key} payment={payment} status={paymentStatus(payment, todayKey)} hideValues={hideValues} />
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}

function SummaryBox({ label, value, swatch, loading, error }: {
  label: string
  value: string
  swatch?: string
  loading: boolean
  error: boolean
}) {
  return (
    <div className="min-w-0 rounded-xl bg-surface-2 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[11px] text-muted">
        {swatch && <span className={cn('h-2 w-2 shrink-0 rounded-full', swatch)} />}
        <span className="truncate">{label}</span>
      </p>
      {loading ? (
        <Skeleton className="mt-1.5 h-4 w-4/5 bg-surface-3" />
      ) : (
        <p className="truncate text-[14px] font-semibold text-foreground sm:text-[15px]">{error ? '—' : value}</p>
      )}
    </div>
  )
}

function DayCell({ day, payments, tone, todayKey, isToday, isSelected, hideValues, label, onSelect }: {
  day: number
  payments: CalendarPayment[]
  tone: DayTone | null
  todayKey: string
  isToday: boolean
  isSelected: boolean
  hideValues: boolean
  label: string
  onSelect: () => void
}) {
  const amount = payments.reduce((sum, payment) => sum + shownAmount(payment, paymentStatus(payment, todayKey)), 0)
  const showAmount = !hideValues && amount > 0.004

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={label}
      aria-pressed={isSelected}
      className={cn(
        'flex h-11 flex-col items-center justify-center gap-1 rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:h-14 lg:h-[3.75rem]',
        tone ? toneCell[tone] : 'text-foreground hover:bg-surface-2',
        isSelected ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : isToday && 'ring-1 ring-inset ring-foreground/40',
      )}
    >
      <span className={cn('text-sm leading-none', tone || isToday ? 'font-bold' : 'font-medium')}>{day}</span>
      {payments.length > 0 && (
        <>
          <span className={cn('flex gap-0.5', showAmount && 'sm:hidden')}>
            {payments.slice(0, 3).map((payment) => (
              <span key={payment.key} className="h-1 w-1 rounded-full bg-current" />
            ))}
          </span>
          {showAmount && <span className="hidden max-w-full truncate px-1 text-[10px] font-semibold leading-none sm:block">{compactCurrency(amount)}</span>}
        </>
      )}
    </button>
  )
}

function PaymentRow({ payment, status, hideValues }: { payment: CalendarPayment; status: PaymentStatus; hideValues: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const days = daysUntil(payment.due_date, new Date())
  const statusLabel: Record<PaymentStatus, { label: string; className: string }> = {
    paid: {
      label: payment.paid_at ? t('calendar.status.paidOn', { date: dayMonth(parseDateKey(payment.paid_at)) }) : t('calendar.status.paid'),
      className: 'text-success',
    },
    overdue: { label: t('calendar.status.overdue'), className: 'text-danger' },
    dueToday: { label: t('calendar.status.dueToday'), className: 'text-orange' },
    pending: {
      label: days === 1 ? t('calendar.status.tomorrow') : t('calendar.status.inDays', { count: days }),
      className: days <= 7 ? 'text-warning' : 'text-subtle',
    },
    projected: { label: t('calendar.status.projected'), className: 'text-subtle' },
  }

  const details = payment.kind === 'card'
    ? [
        t('calendar.statementOf', { month: monthYearLabel(payment.reference_month, payment.reference_year) }),
        payment.is_shared && payment.owner_name && t('calendar.sharedCard', { name: payment.owner_name }),
        !payment.is_projected && payment.projected_amount > 0.004 && t('calendar.projectedPart', { value: money(payment.projected_amount, hideValues) }),
      ]
    : [t('calendar.bill')]

  // Cartão próprio com compras de outras pessoas: mostra a parte do usuário embaixo
  const share = status === 'paid' || status === 'projected' ? payment.user_amount : payment.user_open_amount
  const showShare = payment.kind === 'card' && !payment.is_shared && share !== null && payment.amount !== null
    && share < shownAmount(payment, status) - 0.004

  const open = () => navigate(payment.kind === 'card' ? `/cards/${payment.card_id}` : '/billings')

  return (
    <button
      type="button"
      onClick={open}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl bg-surface-2 p-3 text-left transition-colors hover:bg-surface-3',
        status === 'projected' && 'opacity-80',
      )}
    >
      {payment.kind === 'card' ? (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: payment.color }}>
          <CreditCard size={19} />
        </div>
      ) : (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg" style={{ backgroundColor: `${payment.color}26`, color: payment.color }}>
          {payment.icon ?? <ReceiptText size={19} />}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-foreground">{payment.label}</p>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted">{details.filter(Boolean).join(' · ')}</p>
      </div>

      <div className="flex shrink-0 flex-col items-end">
        {payment.amount_pending ? (
          <Badge label={t('upcoming.amountPending')} tone="warning" />
        ) : (
          <p className="font-semibold text-foreground">{money(shownAmount(payment, status), hideValues)}</p>
        )}
        {showShare && <p className="text-[11px] text-subtle">{t('calendar.yourShare', { value: money(share ?? 0, hideValues) })}</p>}
        <span className={cn('mt-0.5 text-[11px] font-semibold', statusLabel[status].className)}>{statusLabel[status].label}</span>
      </div>
    </button>
  )
}
