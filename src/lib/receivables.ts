import { phpApiRequest } from './api'

// "Me devem" (receivables.php): quanto cada pessoa ainda deve ao usuário, por cartão e por conta.
// Mesmas regras do app nativo (finances-app/src/lib/receivables.ts)

export interface ReceivableItem {
  id: number
  description: string
  amount: number
  reference_month: number
  reference_year: number
  installment_number: number | null
  total_installments: number | null
  /** Só nas contas ("2026-12-10") */
  due_date: string | null
}

export interface ReceivableGroup {
  kind: 'card' | 'bill'
  id: number
  label: string
  color: string
  icon: string | null
  amount: number
  items: ReceivableItem[]
}

export interface ReceivablePerson {
  author_id: number
  name: string
  total: number
  groups: ReceivableGroup[]
}

export interface Receivables {
  total: number
  people: ReceivablePerson[]
}

export async function fetchReceivables(): Promise<Receivables> {
  const data = await phpApiRequest('receivables.php', { method: 'GET' })
  if (!data?.success) throw new Error(data?.message ?? 'receivables')
  return {
    total: Number(data.total ?? 0),
    people: ((data.people ?? []) as ReceivablePerson[]).map((person) => ({
      ...person,
      total: Number(person.total),
      groups: person.groups.map((group) => ({
        ...group,
        amount: Number(group.amount),
        items: group.items.map((item) => ({ ...item, amount: Number(item.amount) })),
      })),
    })),
  }
}
