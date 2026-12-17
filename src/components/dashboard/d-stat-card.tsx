import { ChevronRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { IconTile } from '../ui/list'

interface StatCardProps {
  label: string
  /** Texto/número simples ou um nó já formatado (ex.: valor animado) */
  value: ReactNode
  icon: LucideIcon
  color: string
  onClick?: () => void
  className?: string
  /**
   * tile: ícone num quadrado tingido ao lado do texto (cards largos);
   * inline: ícone pequeno antes do rótulo, valor com a largura toda (grade do Início)
   */
  variant?: 'tile' | 'inline'
}

/** Card de resumo: ícone, rótulo e valor */
export function StatCard({ label, value, icon, color, onClick, className, variant = 'tile' }: StatCardProps) {
  const Wrapper = onClick ? 'button' : 'div'
  const Icon = icon
  const plainValue = typeof value === 'string' || typeof value === 'number'

  if (variant === 'inline') {
    return (
      <Wrapper
        {...(onClick ? { type: 'button' as const, onClick } : {})}
        className={cn(
          'flex flex-col gap-1 min-w-0 bg-surface rounded-2xl border border-border px-3.5 py-3 md:px-4 md:py-3.5 text-left',
          onClick && 'hover:bg-surface-2 transition-colors',
          className,
        )}
      >
        <div className="flex items-center gap-1.5 w-full">
          <Icon size={15} strokeWidth={2.3} className="shrink-0" style={{ color }} />
          <p className="flex-1 min-w-0 text-[13px] font-medium text-muted truncate">{label}</p>
          {onClick && <ChevronRight size={15} className="shrink-0 text-muted" />}
        </div>
        {plainValue ? <StatValue>{value}</StatValue> : value}
      </Wrapper>
    )
  }

  return (
    <Wrapper
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'flex items-center gap-3 min-w-0 bg-surface rounded-2xl border border-border px-3 py-3.5 md:px-4 md:py-4 text-left',
        onClick && 'hover:bg-surface-2 transition-colors',
        className,
      )}
    >
      <IconTile icon={icon} color={color} size="lg" />
      <div className="flex-1 min-w-0 space-y-0.5">
        <p className="text-[13px] font-medium text-muted truncate">{label}</p>
        {plainValue ? <StatValue>{value}</StatValue> : value}
      </div>
    </Wrapper>
  )
}

/** Valor do card; lg na grade do Início (variante inline, com a largura toda) */
export function StatValue({ children, size = 'md' }: { children: ReactNode; size?: 'md' | 'lg' }) {
  return <p className={cn('font-bold text-foreground truncate', size === 'lg' ? 'text-lg md:text-xl' : 'text-base md:text-lg')}>{children}</p>
}
