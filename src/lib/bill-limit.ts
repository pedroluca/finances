import type { Bill, BillCharge } from '../types/database'

/** Menor e maior total aceitos no formulário (a API aceita de 1 a 360) */
export const BILL_TOTAL_MIN = 2
export const BILL_TOTAL_MAX = 360
/** Total sugerido quando liga "Tem fim" */
export const BILL_TOTAL_DEFAULT = 3

/** Mês como um número só (ano * 12 + mês - 1), pra comparar e somar meses */
const monthIndex = (year: number, month: number) => year * 12 + month - 1
const fromIndex = (index: number) => ({ year: Math.floor(index / 12), month: (index % 12) + 1 })

/** Mesma regra do backend (recurring_lib.php): se o vencimento deste mês já passou, o ciclo vigente é o do mês seguinte */
function currentCycleIndex(dueDay: number, today: Date): number {
  const index = monthIndex(today.getFullYear(), today.getMonth() + 1)
  return today.getDate() > dueDay ? index + 1 : index
}

/** Conta com fim: em que parcela está a cobrança mostrada no card ("2 de 3") */
export function billProgress(bill: Bill, charge: BillCharge | null): { current: number; total: number } | null {
  if (!bill.is_recurring || bill.total_charges == null || !charge) return null
  const ordered = [...bill.charges].sort((a, b) => monthIndex(a.reference_year, a.reference_month) - monthIndex(b.reference_year, b.reference_month))
  const position = ordered.findIndex(c => c.id === charge.id) + 1
  return { current: Math.max(position, 1), total: bill.total_charges }
}

/**
 * Mês da última cobrança de uma conta com `total` cobranças. Sem cobranças, a
 * primeira é a do ciclo vigente; com cobranças, as que faltam vêm depois da mais
 * recente (ou a partir do ciclo vigente, se a conta ficou parada).
 */
export function lastChargeMonth(total: number, dueDay: number, charges: BillCharge[] = [], today = new Date()): { month: number; year: number } {
  const cycle = currentCycleIndex(dueDay, today)
  if (charges.length === 0) return fromIndex(cycle + total - 1)
  const latest = Math.max(...charges.map(c => monthIndex(c.reference_year, c.reference_month)))
  const remaining = total - charges.length
  if (remaining <= 0) return fromIndex(latest)
  return fromIndex(Math.max(latest + 1, cycle) + remaining - 1)
}

/** A mesma regra do servidor (castBill em bills.php), para atualizar a lista logo depois de marcar uma cobrança como paga */
export function isBillFinished(bill: Bill): boolean {
  return bill.is_recurring && bill.total_charges != null && bill.charges.length >= bill.total_charges && bill.charges.every(c => c.is_paid)
}
