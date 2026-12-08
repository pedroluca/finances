import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Delete } from 'lucide-react'
import { useKeyboardEntry } from '../../hooks/useKeyboardEntry'
import { cn } from '../../lib/cn'

/**
 * Espaços do PIN. No desktop, quadrados com o cursor no próximo; no toque, bolinhas.
 * Com min < max (criando o PIN), os quadrados opcionais ficam tracejados.
 */
export function PinSlots({ min, max, filled, error, shakeKey, focused = true }: {
  min: number
  max: number
  filled: number
  error?: boolean
  /** Muda a cada erro, para tremer de novo */
  shakeKey?: number
  /** Mostra o cursor (some enquanto confere ou espera) */
  focused?: boolean
}) {
  const keyboard = useKeyboardEntry()

  if (keyboard) {
    return (
      <div key={shakeKey} className={cn('flex items-center justify-center gap-2.5', error && 'animate-shake')} aria-hidden>
        {Array.from({ length: max }, (_, index) => {
          const isFilled = index < filled
          const current = focused && index === filled
          const optional = index >= min && !isFilled && !current
          return (
            <span
              key={index}
              className={cn(
                'w-12 h-14 rounded-xl border-2 flex items-center justify-center transition-colors duration-150',
                error && isFilled
                  ? 'border-danger bg-danger/8'
                  : current
                    ? 'border-primary bg-surface'
                    : optional
                      ? 'border-dashed border-surface-3 bg-transparent'
                      : 'border-transparent bg-surface-2',
              )}
            >
              {isFilled ? (
                <span className={cn('w-3 h-3 rounded-full', error ? 'bg-danger' : 'bg-foreground')} />
              ) : current ? (
                <span className="w-0.5 h-6 rounded-full bg-primary animate-caret" />
              ) : null}
            </span>
          )
        })}
      </div>
    )
  }

  // Criando, as bolinhas crescem conforme digita (de 4 até 6)
  const slots = min === max ? max : Math.max(min, Math.min(max, filled + 1))
  return (
    <div key={shakeKey} className={cn('flex items-center justify-center gap-3.5 h-4', error && 'animate-shake')} aria-hidden>
      {Array.from({ length: slots }, (_, index) => (
        <span
          key={index}
          className={cn(
            'w-3.5 h-3.5 rounded-full transition-colors duration-150',
            index < filled ? (error ? 'bg-danger' : 'bg-primary') : 'bg-surface-3',
          )}
        />
      ))}
    </div>
  )
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'extra', '0', 'delete'] as const

/**
 * Entrada do PIN: escuta o teclado físico (números, Backspace e Enter) enquanto está ativa e,
 * no toque, mostra o teclado numérico na tela.
 */
export function PinKeypad({ value, onChange, maxLength, onComplete, onEnter, disabled, busy, active = true, extraKey, className }: {
  value: string
  onChange: (value: string) => void
  maxLength: number
  /** Chamado quando o PIN chega ao tamanho máximo */
  onComplete?: (value: string) => void
  /** Enter no teclado do computador */
  onEnter?: () => void
  disabled?: boolean
  /** Conferindo ou mostrando o erro: ignora os toques sem apagar o teclado */
  busy?: boolean
  /** Só um teclado escuta o teclado físico por vez (o do bloqueio passa à frente das Configurações) */
  active?: boolean
  /** Tecla do canto de baixo à esquerda (Face ID, digital) */
  extraKey?: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  const keyboard = useKeyboardEntry()
  // Os atalhos leem sempre o valor atual sem recriar o listener a cada dígito
  const latest = useRef({ value, onChange, onComplete, onEnter, disabled: disabled || busy, maxLength })
  latest.current = { value, onChange, onComplete, onEnter, disabled: disabled || busy, maxLength }

  const press = useCallback((key: string) => {
    const { value, onChange, onComplete, disabled, maxLength } = latest.current
    if (disabled) return
    if (key === 'delete') return onChange(value.slice(0, -1))
    if (value.length >= maxLength) return
    const next = value + key
    onChange(next)
    // Um instante para o último espaço aparecer cheio antes de conferir
    if (next.length === maxLength) setTimeout(() => onComplete?.(next), 120)
  }, [])

  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select')) return
      if (/^[0-9]$/.test(event.key)) press(event.key)
      else if (event.key === 'Backspace') press('delete')
      // Enter num botão focado é o clique dele, não o "continuar" do PIN
      else if (event.key === 'Enter' && !target?.closest('button')) latest.current.onEnter?.()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, press])

  if (keyboard) return null

  return (
    <div className={cn('grid grid-cols-3 gap-x-5 gap-y-3', className)}>
      {KEYS.map((key) => {
        if (key === 'extra') return <div key={key} className="flex items-center justify-center">{extraKey}</div>
        const isDelete = key === 'delete'
        return (
          <button
            key={key}
            type="button"
            onClick={() => press(key)}
            disabled={disabled || (isDelete && !value)}
            aria-label={isDelete ? t('lock.keypadDelete') : key}
            className={cn(
              'w-[72px] h-[72px] rounded-full flex items-center justify-center select-none transition-all active:scale-[0.92] disabled:opacity-40 disabled:active:scale-100',
              isDelete ? 'text-muted hover:text-foreground hover:bg-surface-2' : 'bg-surface-2 hover:bg-surface-3 text-foreground text-[26px] font-medium tabular-nums',
            )}
          >
            {isDelete ? <Delete size={24} strokeWidth={1.8} /> : key}
          </button>
        )
      })}
    </div>
  )
}
