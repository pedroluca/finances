import { useRef, useState } from 'react'
import { cn } from '../../lib/cn'

/**
 * Código numérico em quadradinhos (a confirmação do email). Um input de verdade fica por cima,
 * invisível: aceita colar o código inteiro (até com espaço ou traço), o preenchimento automático
 * de código do celular e o teclado numérico. Os quadrados seguem o visual do PIN no desktop,
 * mas mostram os números.
 */
export function CodeInput({ value, onChange, onComplete, length = 6, label, disabled, invalid, shakeKey, autoFocus }: {
  value: string
  onChange: (value: string) => void
  /** Chamado quando o código fica completo */
  onComplete?: (value: string) => void
  length?: number
  /** Nome do campo para leitores de tela */
  label: string
  disabled?: boolean
  /** Quadrados em vermelho (código recusado) */
  invalid?: boolean
  /** Muda a cada erro, para tremer de novo */
  shakeKey?: number
  autoFocus?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)

  const change = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, length)
    onChange(digits)
    if (digits.length === length && digits !== value) onComplete?.(digits)
  }

  return (
    <div className="relative">
      {/* A key reinicia o tremor a cada erro sem recriar o input (que perderia o foco) */}
      <div
        key={shakeKey}
        className={cn('grid gap-2', invalid && 'animate-shake')}
        style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }}
        aria-hidden
      >
        {Array.from({ length }, (_, index) => {
          const digit = value[index]
          const current = focused && !disabled && index === Math.min(value.length, length - 1) && !(value.length === length && index < length - 1)
          return (
            <span
              key={index}
              className={cn(
                'h-14 rounded-xl border-2 flex items-center justify-center text-2xl font-semibold tabular-nums text-foreground transition-colors duration-150',
                invalid
                  ? 'border-danger bg-danger/8'
                  : current
                    ? 'border-primary bg-surface'
                    : 'border-transparent bg-surface-2',
                disabled && 'opacity-60',
              )}
            >
              {digit ?? (current ? <span className="w-0.5 h-6 rounded-full bg-primary animate-caret" /> : null)}
            </span>
          )
        })}
      </div>
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => change(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        aria-label={label}
        // readOnly em vez de disabled: conferindo, o campo continua com o foco para corrigir
        readOnly={disabled}
        autoFocus={autoFocus}
        // Invisível por cima dos quadrados; 16px evita o zoom do iPhone ao focar
        className="absolute inset-0 w-full h-full opacity-0 cursor-text text-base"
        style={{ caretColor: 'transparent' }}
      />
    </div>
  )
}
