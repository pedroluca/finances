import type { Bill, CardWithBalance, MonthlyTotal } from '../types/database'

// Card "Este mês" do Início: gasto (parte do usuário, pago ou não) no ciclo atual e no anterior.
// Mesma conta do app nativo (monthComparison em finances-app/src/lib/finance.ts)

type Ref = { month: number; year: number }

const next = ({ month, year }: Ref): Ref => (month === 12 ? { month: 1, year: year + 1 } : { month: month + 1, year })
const prev = ({ month, year }: Ref): Ref => (month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year })

export function monthComparison(cards: CardWithBalance[], totals: MonthlyTotal[], bills: Bill[], ownerAuthorId?: number) {
  const today = new Date()
  const thisMonth: Ref = { month: today.getMonth() + 1, year: today.getFullYear() }

  const sum = (offset: 0 | -1) => {
    let total = 0
    for (const card of cards) {
      const cardId = card.card_id ?? card.id
      if (!card.closing_day || !cardId) continue
      // Fatura aberta hoje: depois do fechamento, a do mês seguinte
      let ref = today.getDate() > card.closing_day ? next(thisMonth) : thisMonth
      if (offset === -1) ref = prev(ref)
      const invoice = totals.find((t) => t.card_id === cardId && t.reference_month === ref.month && t.reference_year === ref.year)
      if (invoice) total += Number(invoice.user_total_amount ?? invoice.user_unpaid_amount ?? 0)
    }
    for (const bill of bills) {
      if (ownerAuthorId != null && bill.author_id != null && bill.author_id !== ownerAuthorId) continue
      // Mesma regra do backend (recurring_lib.php): vencimento deste mês já passou → cobrança do mês seguinte
      let cycle = today.getDate() > bill.due_day ? next(thisMonth) : thisMonth
      if (offset === -1) cycle = prev(cycle)
      const charge = (bill.charges ?? []).find((c) => c.reference_month === cycle.month && c.reference_year === cycle.year)
      if (!charge) continue
      const amount = charge.is_paid ? charge.paid_amount : charge.amount
      if (amount != null) total += Number(amount)
    }
    return total
  }

  const current = sum(0)
  const previous = sum(-1)
  /** Variação em % (null quando não há base no mês anterior) */
  const change = previous > 0 ? ((current - previous) / previous) * 100 : null
  return { current, previous, change }
}
