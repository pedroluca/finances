import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { CircleAlert, Fingerprint, LogOut, ScanFace } from 'lucide-react'
import {
  attemptsLeft,
  biometricKind,
  lastBiometricAttempt,
  PIN_MAX,
  removePin,
  savePin,
  takeOpenPrompt,
  unlockWithBiometric,
  unlockWithPin,
  useBiometricEnabled,
  useLockEnabled,
  useLockStore,
  verifyPassword,
} from '../../lib/app-lock'
import { useKeyboardEntry } from '../../hooks/useKeyboardEntry'
import { useAuthStore } from '../../store/auth.store'
import { LogoMark } from '../app-header'
import { useToast } from '../Toast'
import { Button } from '../ui/button'
import { TextField } from '../ui/field'
import { Callout } from '../ui/misc'
import { PinFlow } from './pin-flow'
import { PinKeypad, PinSlots } from './pin-pad'

/** Cobre o Finances enquanto está bloqueado (src/lib/app-lock.ts) */
export function AppLockScreen() {
  const locked = useLockStore((state) => state.locked)
  const enabled = useLockEnabled()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  // Sem ninguém logado não há dados para esconder
  if (!locked || !enabled || !isAuthenticated) return null
  // Fora do #root: fica por cima também das folhas e diálogos abertos, que vão para o body
  return createPortal(<LockOverlay />, document.body)
}

type Mode = 'pin' | 'password' | 'setup'

/** Espera em "0:30", "2:00"... */
function formatWait(ms: number) {
  const seconds = Math.ceil(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * Tira do alcance (teclado, leitor de tela) tudo o que está atrás, inclusive o que abrir depois,
 * e segura o Esc para não fechar uma folha aberta por baixo.
 */
function useIsolate(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const self = ref.current
    if (!self) return
    const isolated: Element[] = []
    const isolate = (element: Element) => {
      if (element === self || element.hasAttribute('inert')) return
      element.setAttribute('inert', '')
      isolated.push(element)
    }
    Array.from(document.body.children).forEach(isolate)
    const observer = new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach((node) => node instanceof Element && isolate(node)))
    })
    observer.observe(document.body, { childList: true })

    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const holdEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') event.stopImmediatePropagation()
    }
    window.addEventListener('keydown', holdEscape, true)
    // Tira o foco do que ficou atrás (sem roubar o do campo de senha, que já abre focado)
    if (!self.contains(document.activeElement)) self.focus()

    return () => {
      observer.disconnect()
      isolated.forEach((element) => element.removeAttribute('inert'))
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', holdEscape, true)
    }
  }, [ref])
}

function LockOverlay() {
  const { t } = useTranslation()
  const { showToast } = useToast()
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const length = useLockStore((state) => state.pin?.length ?? PIN_MAX)
  const failures = useLockStore((state) => state.failures)
  const left = attemptsLeft(failures)
  const keyboard = useKeyboardEntry()
  const [mode, setMode] = useState<Mode>(left > 0 ? 'pin' : 'password')
  const ref = useRef<HTMLDivElement>(null)
  useIsolate(ref)

  // PIN
  const [pin, setPin] = useState('')
  const [pinError, setPinError] = useState<string | null>(null)
  const [shake, setShake] = useState(0)
  const [checking, setChecking] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const waitMs = Math.max(0, failures.until - now)
  const waiting = waitMs > 0

  // Relógio da espera depois de muitos erros
  useEffect(() => {
    setNow(Date.now())
    if (failures.until <= Date.now()) return
    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= failures.until) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [failures.until])

  // Windows Hello (Face ID, Touch ID ou digital fora do Windows)
  const biometric = useBiometricEnabled()
  const kind = biometricKind()
  const biometricName = t(`lock.biometric.names.${kind}`)
  const BiometricIcon = kind === 'other' ? Fingerprint : ScanFace

  const tryBiometric = useCallback(async () => {
    const result = await unlockWithBiometric()
    if (result === 'error') setPinError(t('lock.biometric.error', { name: biometricName }))
  }, [t, biometricName])

  useEffect(() => {
    if (!biometric) return
    // Página que abriu bloqueada, já na frente: pede na hora. Se bloqueou depois (tempo parado,
    // "Bloquear agora"), espera a pessoa voltar (Enter ou o botão) em vez de abrir o diálogo para ninguém
    if (takeOpenPrompt() && document.visibilityState === 'visible' && document.hasFocus()) tryBiometric()
    // Voltando de outra janela ou aba. O diálogo do sistema também devolve o foco ao fechar: ignora logo depois dele
    const onFocus = () => {
      if (Date.now() - lastBiometricAttempt() > 1500) tryBiometric()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [biometric, tryBiometric])

  const biometricButton = biometric && (
    <Button label={t('lock.biometric.unlock', { name: biometricName })} icon={BiometricIcon} variant="secondary" onClick={tryBiometric} />
  )

  // Senha
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)

  const submitPin = async (value: string) => {
    if (checking) return
    setChecking(true)
    const result = await unlockWithPin(value)
    // Certo: a tela some sozinha
    if (result === 'ok') return
    if (result === 'blocked') {
      setChecking(false)
      setPin('')
      return setMode('password')
    }
    const { failures } = useLockStore.getState()
    const remaining = attemptsLeft(failures)
    setPinError(result === 'wrong' && remaining <= 3 ? t('lock.wrongLeft', { count: remaining }) : t('lock.wrong'))
    setShake((count) => count + 1)
    // Os espaços ficam vermelhos e tremem um instante antes de limpar
    setTimeout(() => {
      setPin('')
      setChecking(false)
    }, 450)
  }

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (!password || verifying) return
    setVerifying(true)
    setPasswordError(null)
    const result = await verifyPassword(password)
    setVerifying(false)
    if (result === 'ok') return setMode('setup')
    setPasswordError(result === 'wrong' ? t('lock.password.wrong') : t('lock.password.error'))
  }

  const content = () => {
    if (mode === 'setup') {
      return (
        <PinFlow
          steps={['new', 'confirm']}
          cancelLabel={t('lock.setup.skip')}
          onCancel={() => {
            removePin()
            showToast(t('lock.setup.skipped'), 'info')
          }}
          onComplete={async (newPin) => {
            if (!newPin) return
            await savePin(newPin)
            showToast(t('lock.setup.changed'), 'success')
          }}
        />
      )
    }

    if (mode === 'password') {
      return (
        <>
          <LogoMark size={64} />
          <h1 className="mt-5 text-xl font-bold text-foreground text-center">{t('lock.password.title')}</h1>
          <p className="mt-1.5 text-sm text-muted text-center leading-5 max-w-xs break-words">
            {t('lock.password.description', { email: user?.email ?? '' })}
          </p>
          <form onSubmit={submitPassword} className="w-full max-w-xs mt-7 space-y-4">
            {left <= 0 && <Callout tone="warning" icon={CircleAlert}>{t('lock.password.blocked')}</Callout>}
            {/* O gerenciador de senhas do navegador precisa saber de qual conta é a senha */}
            <input type="email" name="email" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
            <TextField
              label={t('lock.password.label')}
              name="password"
              secureToggle
              autoFocus
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
                setPasswordError(null)
              }}
              error={passwordError}
            />
            <Button type="submit" label={t('lock.password.submit')} fullWidth loading={verifying} disabled={!password} />
            {left > 0 ? (
              <Button label={t('lock.password.back')} variant="ghost" fullWidth onClick={() => setMode('pin')} />
            ) : (
              biometricButton && <div className="flex justify-center">{biometricButton}</div>
            )}
          </form>
        </>
      )
    }

    return (
      <>
        <LogoMark size={64} />
        <h1 className="mt-5 text-xl font-bold text-foreground text-center">{t('lock.title')}</h1>
        <p className="mt-1.5 text-sm text-muted text-center leading-5">
          {biometric ? t('lock.descriptionBiometric', { name: biometricName }) : t('lock.description')}
        </p>

        <div className="mt-8">
          <PinSlots min={length} max={length} filled={pin.length} error={!!pinError && !!pin} shakeKey={shake} focused={!checking && !waiting} />
        </div>
        <p role="alert" className="mt-3 min-h-5 max-w-xs text-sm text-danger text-center leading-5">
          {waiting ? t('lock.wait', { time: formatWait(waitMs) }) : pinError}
        </p>

        <PinKeypad
          value={pin}
          onChange={(value) => {
            setPin(value)
            if (value) setPinError(null)
          }}
          className="mt-4"
          maxLength={length}
          onComplete={submitPin}
          // Enter sem nada digitado chama o Windows Hello
          onEnter={() => biometric && !pin && tryBiometric()}
          disabled={waiting}
          busy={checking}
          extraKey={
            biometric && (
              <button
                type="button"
                onClick={tryBiometric}
                aria-label={t('lock.biometric.unlock', { name: biometricName })}
                className="w-[72px] h-[72px] rounded-full flex items-center justify-center text-primary hover:bg-primary/10 active:scale-[0.92] transition-all"
              >
                <BiometricIcon size={30} strokeWidth={1.8} />
              </button>
            )
          }
        />
        {/* No desktop não há teclado na tela: o Windows Hello vira um botão */}
        {keyboard && biometricButton && <div className="mt-3">{biometricButton}</div>}

        <div className={keyboard ? 'mt-8 flex flex-col items-center gap-1' : 'mt-6 flex flex-col items-center gap-1'}>
          <Button label={t('lock.forgot')} variant="ghost" size="sm" onClick={() => setMode('password')} />
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium text-muted hover:text-foreground hover:bg-surface-2 transition-colors"
          >
            <LogOut size={15} />
            {t('lock.signOut')}
          </button>
        </div>
      </>
    )
  }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={t('lock.title')}
      tabIndex={-1}
      // Sem animação de entrada: o conteúdo de trás não pode aparecer nem por um instante
      className="fixed inset-0 z-[100] bg-background overflow-y-auto overscroll-contain outline-none"
    >
      <div className="min-h-full flex flex-col items-center justify-center px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        {content()}
      </div>
    </div>
  )
}
