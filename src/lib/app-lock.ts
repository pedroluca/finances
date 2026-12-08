import { create } from 'zustand'
import { useAuthStore } from '../store/auth.store'
import { phpApiRequest } from './api'

/**
 * Bloqueio do Finances com PIN, por navegador (o app nativo usa a trava do celular).
 *
 * O PIN fica só neste navegador, com hash e sal (PBKDF2), nunca o número em si: muita gente
 * repete a senha do cartão. Esquecer o PIN se resolve com a senha da conta, conferida na API.
 *
 * É uma cortina contra quem pega o computador ou o celular aberto: quem abre o DevTools lê o
 * localStorage do mesmo jeito.
 *
 * O tempo sem uso é contado no localStorage, então vale para todas as abas: usar uma aba
 * mantém as outras abertas, recarregar a página não pede o PIN de novo e destravar uma
 * destrava todas.
 *
 * Com o PIN ligado, dá para destravar também com o Windows Hello (ou Face ID, Touch ID,
 * digital): uma credencial WebAuthn do próprio aparelho, conferida só aqui no navegador.
 */

/** Tempo sem mexer no Finances até pedir o PIN. "Na hora" trava também ao sair da aba */
export type LockDelay = 'immediate' | '1m' | '5m' | '15m'
export const LOCK_DELAYS: LockDelay[] = ['immediate', '1m', '5m', '15m']
// Parado com a aba aberta não tem "na hora": vale 1 minuto
const IDLE_MS: Record<LockDelay, number> = { immediate: 60_000, '1m': 60_000, '5m': 300_000, '15m': 900_000 }

export const PIN_MIN = 4
export const PIN_MAX = 6

// A partir do 5º erro seguido, espera 30 s (dobrando a cada novo erro); no 10º, só com a senha
const FREE_ATTEMPTS = 5
const MAX_ATTEMPTS = 10
const BASE_WAIT_MS = 30_000

const ITERATIONS = 150_000

const KEYS = {
  pin: 'appLockPin',
  delay: 'appLockDelay',
  locked: 'appLockLocked',
  activity: 'appLockActivity',
  failures: 'appLockFailures',
  passkey: 'appLockPasskey',
}

type PinRecord = { userId: number; salt: string; hash: string; length: number; iterations: number }
type Failures = { count: number; until: number }
/** Credencial do Windows Hello (ou Face ID, Touch ID...) criada neste aparelho; id em base64url */
type PasskeyRecord = { userId: number; id: string }

const NO_FAILURES: Failures = { count: 0, until: 0 }

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Sem armazenamento (modo privado antigo): o bloqueio vale só enquanto a aba está aberta
  }
}

const remove = (key: string) => {
  try {
    localStorage.removeItem(key)
  } catch {
    // idem
  }
}

function parse<T>(text: string | null): T | null {
  if (!text) return null
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}

const readDelay = (): LockDelay => LOCK_DELAYS.find((delay) => delay === read(KEYS.delay)) ?? '5m'

/** O hash do PIN precisa do crypto.subtle, que o navegador só libera em https (e no localhost) */
export const pinSupported = typeof window !== 'undefined' && window.isSecureContext && !!globalThis.crypto?.subtle

interface LockState {
  pin: PinRecord | null
  delay: LockDelay
  locked: boolean
  failures: Failures
  passkey: PasskeyRecord | null
}

const currentUserId = () => Number(useAuthStore.getState().user?.id) || null

/** O PIN guardado é da conta que está aberta? (outra conta no mesmo navegador não herda) */
const belongsTo = (pin: { userId: number } | null, userId: number | string | null | undefined) =>
  pinSupported && !!pin && !!userId && pin.userId === Number(userId)

const isEnabled = () => belongsTo(useLockStore.getState().pin, currentUserId())

function startsLocked(pin: PinRecord | null, delay: LockDelay) {
  if (!belongsTo(pin, currentUserId())) return false
  if (read(KEYS.locked) === '1') return true
  if (Date.now() - (Number(read(KEYS.activity)) || 0) < IDLE_MS[delay]) return false
  // Grava a marca: é apagando ela que destravar numa aba destrava as outras
  write(KEYS.locked, '1')
  return true
}

export const useLockStore = create<LockState>()(() => {
  const pin = parse<PinRecord>(read(KEYS.pin))
  const delay = readDelay()
  return {
    pin,
    delay,
    locked: startsLocked(pin, delay),
    failures: parse<Failures>(read(KEYS.failures)) ?? NO_FAILURES,
    passkey: parse<PasskeyRecord>(read(KEYS.passkey)),
  }
})

/** O bloqueio está ligado para a conta aberta */
export function useLockEnabled() {
  const pin = useLockStore((state) => state.pin)
  const userId = useAuthStore((state) => state.user?.id)
  return belongsTo(pin, userId)
}

/** O Windows Hello está ligado para a conta aberta (só vale junto com o PIN) */
export function useBiometricEnabled() {
  const passkey = useLockStore((state) => state.passkey)
  const userId = useAuthStore((state) => state.user?.id)
  return useLockEnabled() && belongsTo(passkey, userId)
}

// ─── Hash ────────────────────────────────────────────────────────────────────

const toBase64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
const toBase64Url = (bytes: ArrayBuffer) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromBase64Url = (text: string) => fromBase64(text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '='))
const randomBytes = (length: number) => crypto.getRandomValues(new Uint8Array(length))

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  return toBase64(bits)
}

// ─── Travar e destravar ──────────────────────────────────────────────────────

let lastActivityWrite = 0

function markActivity(force = false) {
  const now = Date.now()
  // Gravar a cada evento de mouse seria demais: de 5 em 5 segundos basta para contar minutos
  if (!force && now - lastActivityWrite < 5_000) return
  lastActivityWrite = now
  write(KEYS.activity, String(now))
}

function setFailures(failures: Failures) {
  if (failures.count) write(KEYS.failures, JSON.stringify(failures))
  else remove(KEYS.failures)
  useLockStore.setState({ failures })
}

function markUnlocked() {
  // Destravou pelo PIN com o Windows Hello aberto: fecha o diálogo
  biometricAbort?.abort()
  remove(KEYS.locked)
  markActivity(true)
  setFailures(NO_FAILURES)
  useLockStore.setState({ locked: false })
}

export function lockNow() {
  if (!isEnabled()) return
  write(KEYS.locked, '1')
  useLockStore.setState({ locked: true })
}

/** Passou do tempo sem uso (em qualquer aba)? */
function checkIdle() {
  const { locked, delay } = useLockStore.getState()
  if (locked || !isEnabled()) return
  if (Date.now() - (Number(read(KEYS.activity)) || 0) >= IDLE_MS[delay]) lockNow()
}

export type PinCheck = 'ok' | 'wrong' | 'wait' | 'blocked'

/** Confere o PIN contando os erros (a espera e o limite valem também nas Configurações) */
export async function checkPin(pin: string): Promise<PinCheck> {
  const { pin: record, failures } = useLockStore.getState()
  if (!record) return 'ok'
  if (failures.count >= MAX_ATTEMPTS) return 'blocked'
  if (failures.until > Date.now()) return 'wait'

  if ((await derive(pin, fromBase64(record.salt), record.iterations)) === record.hash) {
    setFailures(NO_FAILURES)
    return 'ok'
  }
  const count = failures.count + 1
  const until = count >= FREE_ATTEMPTS ? Date.now() + BASE_WAIT_MS * 2 ** (count - FREE_ATTEMPTS) : 0
  setFailures({ count, until })
  return count >= MAX_ATTEMPTS ? 'blocked' : 'wrong'
}

/** Erros que ainda faltam até o PIN parar de valer e o Finances pedir a senha da conta */
export const attemptsLeft = (failures: Failures) => MAX_ATTEMPTS - failures.count

export async function unlockWithPin(pin: string): Promise<PinCheck> {
  const result = await checkPin(pin)
  if (result === 'ok') markUnlocked()
  return result
}

/** Confere a senha da conta na API (o mesmo login da tela de entrada) */
export async function verifyPassword(password: string): Promise<'ok' | 'wrong' | 'error'> {
  const email = useAuthStore.getState().user?.email
  try {
    const response = await phpApiRequest('auth.php?action=login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    if (!response.success) return 'wrong'
    // A senha prova quem é: zera os erros do PIN
    setFailures(NO_FAILURES)
    return 'ok'
  } catch {
    return 'error'
  }
}

/** Cria ou troca o PIN (e deixa o Finances destravado) */
export async function savePin(pin: string) {
  const userId = currentUserId()
  if (!userId) return
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const record: PinRecord = { userId, salt: toBase64(salt), hash: await derive(pin, salt, ITERATIONS), length: pin.length, iterations: ITERATIONS }
  write(KEYS.pin, JSON.stringify(record))
  useLockStore.setState({ pin: record })
  markUnlocked()
}

export function removePin() {
  // O Windows Hello é um atalho para o PIN: sem PIN, sai junto
  disableBiometric()
  remove(KEYS.pin)
  remove(KEYS.locked)
  setFailures(NO_FAILURES)
  useLockStore.setState({ pin: null, locked: false })
}

export function setLockDelay(delay: LockDelay) {
  write(KEYS.delay, delay)
  markActivity(true)
  useLockStore.setState({ delay })
}

// ─── Windows Hello (WebAuthn) ────────────────────────────────────────────────

export type BiometricKind = 'windows' | 'apple' | 'other'

/** Nome que a pessoa conhece: Windows Hello, Face ID/Touch ID ou digital */
export function biometricKind(): BiometricKind {
  const agent = navigator.userAgent
  if (/Windows/i.test(agent)) return 'windows'
  if (/Macintosh|iPhone|iPad/i.test(agent)) return 'apple'
  return 'other'
}

/** O aparelho tem rosto, digital ou PIN do sistema para conferir quem é? */
export async function biometricAvailable() {
  if (!pinSupported || typeof PublicKeyCredential === 'undefined') return false
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

export type BiometricResult = 'ok' | 'cancelled' | 'error'

// Fechar o diálogo ou deixar o tempo passar dá NotAllowedError: não é erro para avisar
const resultOf = (error: unknown): BiometricResult =>
  error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError') ? 'cancelled' : 'error'

/** Cria a credencial neste aparelho (o sistema pede o rosto, a digital ou o PIN dele) */
export async function enableBiometric(): Promise<BiometricResult> {
  const user = useAuthStore.getState().user
  const userId = currentUserId()
  if (!user || !userId) return 'error'
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { name: 'Finances' },
        user: { id: new TextEncoder().encode(`finances-lock-${userId}`), name: user.email, displayName: user.name },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        attestation: 'none',
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null
    if (!credential) return 'error'
    const record: PasskeyRecord = { userId, id: toBase64Url(credential.rawId) }
    write(KEYS.passkey, JSON.stringify(record))
    useLockStore.setState({ passkey: record })
    return 'ok'
  } catch (error) {
    return resultOf(error)
  }
}

export function disableBiometric() {
  const record = useLockStore.getState().passkey
  remove(KEYS.passkey)
  useLockStore.setState({ passkey: null })
  // O Chrome (e gerenciadores de senha) apagam a credencial quando avisados; o Windows ignora
  if (!record || typeof PublicKeyCredential === 'undefined') return
  const api = PublicKeyCredential as unknown as {
    signalUnknownCredential?: (options: { rpId: string; credentialId: string }) => Promise<void>
  }
  api.signalUnknownCredential?.({ rpId: location.hostname, credentialId: record.id }).catch(() => {})
}

let biometricPending: Promise<BiometricResult> | null = null
let biometricAbort: AbortController | null = null
let biometricEndedAt = 0

/** Quando terminou a última tentativa: o diálogo do sistema devolve o foco à janela ao fechar */
export const lastBiometricAttempt = () => biometricEndedAt

// A página abriu já bloqueada (aba nova, recarregou, voltou no dia seguinte): pede uma vez sozinho
let promptOnOpen = useLockStore.getState().locked

/** Deve pedir o Windows Hello assim que a tela de bloqueio aparece? Só na primeira vez da página */
export function takeOpenPrompt() {
  const take = promptOnOpen
  promptOnOpen = false
  return take
}

/** Pede o Windows Hello; com várias telas pedindo ao mesmo tempo, aparece uma vez só */
export function unlockWithBiometric(): Promise<BiometricResult> {
  const record = useLockStore.getState().passkey
  if (!record) return Promise.resolve('error')
  biometricPending ??= (async (): Promise<BiometricResult> => {
    const abort = new AbortController()
    biometricAbort = abort
    try {
      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: randomBytes(32),
          allowCredentials: [{ type: 'public-key', id: fromBase64Url(record.id) }],
          userVerification: 'required',
          timeout: 60_000,
        },
        signal: abort.signal,
      })) as PublicKeyCredential | null
      const response = assertion?.response as AuthenticatorAssertionResponse | undefined
      // Byte 32 do authenticatorData: flags; 0x04 = o sistema conferiu quem é (não só um toque)
      const flags = response ? new Uint8Array(response.authenticatorData)[32] : 0
      if (!(flags & 0x04)) return 'error'
      markUnlocked()
      return 'ok'
    } catch (error) {
      return resultOf(error)
    } finally {
      biometricPending = null
      biometricAbort = null
      biometricEndedAt = Date.now()
    }
  })()
  return biometricPending
}

// ─── Eventos ─────────────────────────────────────────────────────────────────

let initialized = false

export function initAppLock() {
  if (initialized || typeof window === 'undefined') return
  initialized = true

  // Qualquer toque, tecla ou rolagem conta como uso (só com a aba à vista e destravada)
  const onActivity = () => {
    if (!document.hidden && !useLockStore.getState().locked && isEnabled()) markActivity()
  }
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']) {
    window.addEventListener(type, onActivity, { capture: true, passive: true })
  }

  document.addEventListener('visibilitychange', () => {
    if (!isEnabled()) return
    // "Na hora": cobre já, para a lista de apps abertos do celular não mostrar os valores
    if (document.hidden) {
      if (useLockStore.getState().delay === 'immediate') lockNow()
    } else {
      checkIdle()
    }
  })

  // Também com a aba escondida (o navegador roda isso no máximo uma vez por minuto): ao voltar, já está coberto
  setInterval(checkIdle, 5_000)

  // O que acontece numa aba vale para as outras
  window.addEventListener('storage', (event) => {
    if (event.key === null) {
      // localStorage.clear(): saiu da conta em outra aba
      useLockStore.setState({ pin: null, locked: false, failures: NO_FAILURES, passkey: null })
    } else if (event.key === KEYS.locked) {
      useLockStore.setState({ locked: event.newValue === '1' && isEnabled() })
    } else if (event.key === KEYS.pin) {
      useLockStore.setState({ pin: parse<PinRecord>(event.newValue) })
    } else if (event.key === KEYS.delay) {
      useLockStore.setState({ delay: readDelay() })
    } else if (event.key === KEYS.failures) {
      useLockStore.setState({ failures: parse<Failures>(event.newValue) ?? NO_FAILURES })
    } else if (event.key === KEYS.passkey) {
      useLockStore.setState({ passkey: parse<PasskeyRecord>(event.newValue) })
    }
  })

  // Acabou de entrar com email e senha: não faz sentido pedir o PIN em seguida
  useAuthStore.subscribe((state, previous) => {
    if (state.isAuthenticated && !previous.isAuthenticated) markUnlocked()
  })
}
