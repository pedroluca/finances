import { phpApiRequest } from './api'

// Calendário de pagamentos (calendar.php). Mesmas regras do app nativo (finances-app/src/features/calendar/payments-calendar.ts)

/** Um vencimento do mês: a fatura de um cartão ou a cobrança de uma conta */
export interface CalendarPayment {
  kind: 'card' | 'bill'
  key: string
  card_id?: number
  bill_id?: number
  charge_id?: number | null
  label: string
  color: string
  icon: string | null
  is_shared: boolean
  owner_name: string | null
  reference_month: number
  reference_year: number
  /** "2026-12-10" */
  due_date: string
  /** Fatura inteira (cartão próprio), a parte do usuário (compartilhado) ou o valor da conta; null = conta sem valor ainda */
  amount: number | null
  /** Quanto falta pagar (0 = pago) */
  open_amount: number
  paid_amount: number
  /** Parte do usuário (difere do amount no cartão próprio com compras de outras pessoas) */
  user_amount: number | null
  user_open_amount: number
  /** Quanto do amount é previsão (assinaturas que ainda vão cair na fatura) */
  projected_amount: number
  /** O pagamento inteiro é previsão (conta de um mês ainda não gerado, fatura só com assinaturas) */
  is_projected: boolean
  /** Conta variável ainda sem valor */
  amount_pending: boolean
  /** "2026-12-05" */
  paid_at: string | null
}

export type PaymentStatus = 'paid' | 'overdue' | 'dueToday' | 'pending' | 'projected'

/** Cor do dia no calendário */
export type DayTone = 'overdue' | 'pending' | 'projected' | 'paid'

// O dia com mais de um pagamento fica com a cor do mais urgente
const TONE_PRIORITY: DayTone[] = ['overdue', 'pending', 'projected', 'paid']

export async function fetchCalendarMonth(year: number, month: number): Promise<CalendarPayment[]> {
  const data = await phpApiRequest(`calendar.php?year=${year}&month=${month}`, { method: 'GET' })
  if (!data?.success) throw new Error(data?.message ?? 'calendar')
  return data.payments ?? []
}

/** "Vencida" depende do dia de hoje de quem usa (todayKey = "2026-12-16", no fuso local) */
export function paymentStatus(payment: CalendarPayment, todayKey: string): PaymentStatus {
  if (payment.is_projected) return 'projected'
  const open = payment.open_amount > 0.004 || payment.amount_pending
  if (!open) return 'paid'
  if (payment.due_date < todayKey) return 'overdue'
  if (payment.due_date === todayKey) return 'dueToday'
  return 'pending'
}

export function toneOf(status: PaymentStatus): DayTone {
  return status === 'dueToday' ? 'pending' : status
}

export function dayTone(payments: CalendarPayment[], todayKey: string): DayTone | null {
  if (payments.length === 0) return null
  const tones = new Set(payments.map((payment) => toneOf(paymentStatus(payment, todayKey))))
  return TONE_PRIORITY.find((tone) => tones.has(tone)) ?? null
}

export interface MonthSummary {
  total: number
  paid: number
  open: number
  overdue: number
  projected: number
  /** Contas sem valor ainda (não entram nos totais) */
  pendingAmounts: number
}

export function monthSummary(payments: CalendarPayment[], todayKey: string): MonthSummary {
  const summary: MonthSummary = { total: 0, paid: 0, open: 0, overdue: 0, projected: 0, pendingAmounts: 0 }
  for (const payment of payments) {
    summary.total += payment.amount ?? 0
    summary.paid += payment.paid_amount
    summary.open += payment.open_amount
    summary.projected += payment.projected_amount
    if (payment.amount_pending) summary.pendingAmounts += 1
    if (paymentStatus(payment, todayKey) === 'overdue') summary.overdue += payment.open_amount
  }
  return summary
}

/** Pagamentos por dia do mês */
export function paymentsByDay(payments: CalendarPayment[]): Map<number, CalendarPayment[]> {
  const byDay = new Map<number, CalendarPayment[]>()
  for (const payment of payments) {
    const day = Number(payment.due_date.slice(8, 10))
    byDay.set(day, [...(byDay.get(day) ?? []), payment])
  }
  return byDay
}

/** Casas da grade do mês, de domingo a sábado: null antes do dia 1 e depois do último dia */
export function monthGrid(year: number, month: number): (number | null)[] {
  const firstWeekday = new Date(year, month - 1, 1).getDay()
  const daysInMonth = new Date(year, month, 0).getDate()
  const cells: (number | null)[] = Array.from({ length: firstWeekday }, () => null)
  for (let day = 1; day <= daysInMonth; day++) cells.push(day)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

/** "2026-12-16" → Date no fuso local */
export function parseDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** Dias entre hoje e o vencimento (negativo = já passou) */
export function daysUntil(dateKey: string, today: Date): number {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((parseDateKey(dateKey).getTime() - start.getTime()) / 86_400_000)
}
