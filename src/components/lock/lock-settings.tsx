import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Fingerprint, LockKeyhole, RectangleEllipsis, ScanFace, Timer } from 'lucide-react'
import {
  biometricAvailable,
  biometricKind,
  disableBiometric,
  enableBiometric,
  LOCK_DELAYS,
  pinSupported,
  removePin,
  savePin,
  setLockDelay,
  useBiometricEnabled,
  useLockEnabled,
  useLockStore,
} from '../../lib/app-lock'
import { accents } from '../../lib/colors'
import { useToast } from '../Toast'
import { IconTile, ListRow, ListSection, SwitchRow } from '../ui/list'
import { SegmentedControl } from '../ui/misc'
import { Sheet } from '../ui/sheet'
import { PinFlow, type PinStep } from './pin-flow'

type Flow = 'create' | 'change' | 'disable'

const STEPS: Record<Flow, PinStep[]> = {
  create: ['new', 'confirm'],
  change: ['current', 'new', 'confirm'],
  disable: ['current'],
}

/** Configurações > Segurança: bloqueio com PIN neste navegador (src/lib/app-lock.ts) */
export function LockSettingsSection() {
  const { t } = useTranslation()
  const { showToast } = useToast()
  const enabled = useLockEnabled()
  const biometric = useBiometricEnabled()
  const delay = useLockStore((state) => state.delay)
  const locked = useLockStore((state) => state.locked)
  const [flow, setFlow] = useState<Flow | null>(null)
  // O aparelho tem Windows Hello (ou Face ID, Touch ID, digital)? A resposta do navegador é assíncrona
  const [canBiometric, setCanBiometric] = useState(false)
  const [enrolling, setEnrolling] = useState(false)

  useEffect(() => {
    biometricAvailable().then(setCanBiometric)
  }, [])

  const kind = biometricKind()
  const biometricName = t(`lock.biometric.names.${kind}`)
  const delayOptions = LOCK_DELAYS.map((value) => ({ value, label: t(`lock.delays.${value}`) }))
  const close = () => setFlow(null)

  const complete = async (pin?: string) => {
    if (flow === 'disable') {
      removePin()
      showToast(t('lock.setup.removed'), 'success')
    } else if (pin) {
      await savePin(pin)
      showToast(t(flow === 'change' ? 'lock.setup.changed' : 'lock.setup.created'), 'success')
    }
    close()
  }

  const toggleBiometric = async () => {
    if (biometric) {
      disableBiometric()
      return showToast(t('lock.biometric.disabled', { name: biometricName }), 'success')
    }
    if (enrolling) return
    setEnrolling(true)
    const result = await enableBiometric()
    setEnrolling(false)
    if (result === 'ok') showToast(t('lock.biometric.enabled', { name: biometricName }), 'success')
    // Fechou o diálogo do sistema: não é erro
    else if (result === 'error') showToast(t('lock.biometric.enableError', { name: biometricName }), 'error')
  }

  return (
    <>
      <ListSection title={t('lock.section')}>
        <SwitchRow
          title={t('lock.toggle')}
          description={pinSupported ? t('lock.toggleHint') : t('lock.unavailable')}
          icon={LockKeyhole}
          checked={enabled}
          onChange={() => setFlow(enabled ? 'disable' : 'create')}
          disabled={!pinSupported}
        />
        {enabled && canBiometric && (
          <SwitchRow
            title={t('lock.biometric.toggle', { name: biometricName })}
            description={t('lock.biometric.toggleHint')}
            icon={kind === 'other' ? Fingerprint : ScanFace}
            iconColor={accents.blue}
            checked={biometric}
            onChange={toggleBiometric}
            disabled={enrolling}
          />
        )}
        {enabled && (
          <div className="px-4 py-3.5 space-y-3">
            <div className="flex items-center gap-3">
              <IconTile icon={Timer} color={accents.amber} />
              <div className="flex-1 min-w-0">
                <p className="text-base text-foreground">{t('lock.after')}</p>
                <p className="text-xs text-muted mt-0.5">{t('lock.afterHint')}</p>
              </div>
            </div>
            <SegmentedControl options={delayOptions} value={delay} onChange={setLockDelay} />
          </div>
        )}
        {enabled && (
          <ListRow title={t('lock.change')} icon={RectangleEllipsis} iconColor={accents.gray} onClick={() => setFlow('change')} />
        )}
      </ListSection>

      {/* Sem título, a folha não tem respiro em cima no desktop */}
      <Sheet open={!!flow} onClose={close} contentClassName="sm:pt-7">
        {/* Bloqueou com a folha aberta: o teclado físico fica com a tela de bloqueio */}
        {flow && <PinFlow key={flow} steps={STEPS[flow]} onComplete={complete} onCancel={close} active={!locked} />}
      </Sheet>
    </>
  )
}
