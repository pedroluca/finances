import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight, CreditCard, HandCoins, Receipt } from 'lucide-react'
import { StackContent, StackHeader } from '../components/app-header'
import { Card } from '../components/ui/card'
import { EmptyState, LoadingState } from '../components/ui/misc'
import { accents } from '../lib/colors'
import { money, monthYearLabel, shortDate } from '../lib/format'
import { fetchReceivables, type ReceivableGroup, type ReceivablePerson } from '../lib/receivables'
import { useAppStore } from '../store/app.store'
import { usePrefsStore } from '../store/prefs.store'

/** "2026-12-10" → Date no fuso local (sem o deslocamento do UTC) */
function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** "Me devem": quanto cada pessoa deve ao usuário, por cartão e por conta (mesma tela do app nativo) */
export default function Receivables() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const hideValues = usePrefsStore((state) => state.hideValues)
  const receivables = useAppStore((state) => state.receivables)
  const setReceivables = useAppStore((state) => state.setReceivables)

  // Com cache, a tela abre direto e atualiza em silêncio
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(receivables ? 'ready' : 'loading')
  const [expanded, setExpanded] = useState<Set<number>>(new Set())

  const load = useCallback(async () => {
    try {
      const data = await fetchReceivables()
      setReceivables(data)
      setStatus('ready')
      // Com uma pessoa só, já abre a lista dela
      if (data.people.length === 1) setExpanded(new Set([data.people[0].author_id]))
    } catch {
      setStatus((current) => (current === 'ready' ? current : 'error'))
    }
  }, [setReceivables])

  useEffect(() => {
    load()
  }, [load])

  // Aberta por link direto não há para onde voltar: vai para o Início
  const back = () => (window.history.state?.idx ? navigate(-1) : navigate('/dashboard'))

  const toggle = (authorId: number) => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(authorId)) next.delete(authorId)
      else next.add(authorId)
      return next
    })
  }

  const people = receivables?.people ?? []

  return (
    <div className="min-h-screen bg-background">
      <StackHeader title={t('receivables.title')} onBack={back} />

      <StackContent className="space-y-4">
        {status === 'loading' ? (
          <LoadingState />
        ) : people.length === 0 ? (
          status === 'error' ? (
            <EmptyState icon={HandCoins} title={t('receivables.error')} />
          ) : (
            <EmptyState icon={HandCoins} title={t('receivables.empty')} description={t('receivables.emptyHint')} />
          )
        ) : (
          <>
            <Card className="px-4 py-4 md:px-5 space-y-1">
              <p className="text-[13px] font-medium text-muted">{t('receivables.total')}</p>
              <p className="text-2xl font-bold text-foreground">{money(receivables?.total ?? 0, hideValues)}</p>
              <p className="text-xs text-subtle">{t('receivables.hint')}</p>
            </Card>

            {people.map((person) => (
              <PersonCard
                key={person.author_id}
                person={person}
                open={expanded.has(person.author_id)}
                onToggle={() => toggle(person.author_id)}
                hideValues={hideValues}
              />
            ))}
          </>
        )}
      </StackContent>
    </div>
  )
}

function PersonCard({ person, open, onToggle, hideValues }: { person: ReceivablePerson; open: boolean; onToggle: () => void; hideValues: boolean }) {
  const initial = person.name.trim().charAt(0).toUpperCase()
  const Chevron = open ? ChevronDown : ChevronRight

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 md:px-5 py-3.5 text-left hover:bg-surface-2 transition-colors"
      >
        <div
          className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-base font-bold"
          style={{ backgroundColor: `color-mix(in srgb, ${accents.amber} 15%, transparent)`, color: accents.amber }}
        >
          {initial}
        </div>
        <p className="flex-1 min-w-0 text-base font-semibold text-foreground truncate">{person.name}</p>
        <p className="text-base font-bold text-foreground">{money(person.total, hideValues)}</p>
        <Chevron size={18} className="text-muted shrink-0" />
      </button>

      {open && (
        <div className="px-4 md:px-5 pb-4 space-y-3">
          {person.groups.map((group) => (
            <GroupBlock key={`${group.kind}-${group.id}`} group={group} hideValues={hideValues} />
          ))}
        </div>
      )}
    </Card>
  )
}

function GroupBlock({ group, hideValues }: { group: ReceivableGroup; hideValues: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const Icon = group.kind === 'card' ? CreditCard : Receipt
  const openGroup = group.kind === 'card' ? () => navigate(`/cards/${group.id}`) : undefined
  const Header = openGroup ? 'button' : 'div'

  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <Header
        {...(openGroup ? { type: 'button' as const, onClick: openGroup } : {})}
        className="w-full flex items-center gap-3 px-3 py-2.5 bg-surface-2 text-left"
      >
        <div className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center text-white" style={{ backgroundColor: group.color }}>
          {group.kind === 'bill' && group.icon ? <span className="text-sm">{group.icon}</span> : <Icon size={16} />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground truncate">{group.label}</p>
          <p className="text-[11px] text-subtle">{t(group.kind === 'card' ? 'receivables.card' : 'receivables.bill')}</p>
        </div>
        <p className="text-sm font-bold text-foreground">{money(group.amount, hideValues)}</p>
        {openGroup && <ChevronRight size={16} className="text-muted shrink-0" />}
      </Header>

      {group.items.map((item) => {
        const detail = group.kind === 'bill'
          ? (item.due_date ? t('receivables.dueOn', { date: shortDate(parseLocalDate(item.due_date)) }) : monthYearLabel(item.reference_month, item.reference_year))
          : t('receivables.statement', { month: monthYearLabel(item.reference_month, item.reference_year) })
        const installment = item.installment_number && item.total_installments
          ? ` · ${t('receivables.installment', { number: item.installment_number, total: item.total_installments })}`
          : ''
        return (
          <div key={`${item.id}-${item.reference_year}-${item.reference_month}`} className="flex items-center gap-3 px-3 py-2 border-t border-border">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-foreground truncate">{item.description}</p>
              <p className="text-[11px] text-subtle truncate">{detail}{installment}</p>
            </div>
            <p className="text-sm font-medium text-muted">{money(item.amount, hideValues)}</p>
          </div>
        )
      })}
    </div>
  )
}
