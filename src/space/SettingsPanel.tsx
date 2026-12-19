import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  GLOW_MAX,
  GLOW_MIN,
  QUALITY_CHOICES,
  type DeepPartial,
  type MotionMode,
  type QualityChoice,
  type Resolved,
  type Settings,
} from '@site/scene/api'
import type { L } from '../i18n/types'
import { useLocale } from '../i18n/useLocale'
import { AlertIcon, CheckIcon, CloseIcon, ExternalIcon, RetryIcon } from './icons'
import { autosave, useResolved, useSaveStatus, useScene, useSettings } from './scene'
import { s, tierLabels } from './strings'

type SectionId = 'quality' | 'effects' | 'motion' | 'sound'

const SECTIONS: readonly { id: SectionId; label: L }[] = [
  { id: 'quality', label: s.sectionQuality },
  { id: 'effects', label: s.sectionEffects },
  { id: 'motion', label: s.sectionMotion },
  { id: 'sound', label: s.sectionSound },
]

/**
 * Scene settings. One section at a time, chosen from a left index (desktop) or tabs (phone).
 * Every control saves itself: the scene applies it at once and the write to this device is
 * debounced, with its state shown at the bottom (Guardando… / Guardado / error with Reintentar).
 */
export default function SettingsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const [section, setSection] = useState<SectionId>('quality')
  const tabIds = useId()

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])

  // Leaving with a write still pending: send it now.
  useEffect(() => {
    if (!open) autosave.flush()
  }, [open])

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End']
    if (!keys.includes(e.key)) return
    e.preventDefault()
    const i = SECTIONS.findIndex((x) => x.id === section)
    const n = SECTIONS.length
    const j =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? n - 1
          : e.key === 'ArrowDown' || e.key === 'ArrowRight'
            ? (i + 1) % n
            : (i - 1 + n) % n
    const next = SECTIONS[j]!.id
    setSection(next)
    document.getElementById(`${tabIds}-tab-${next}`)?.focus()
  }

  return (
    <dialog
      ref={dialog}
      className="settings"
      aria-labelledby={`${tabIds}-title`}
      onClose={onClose}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) onClose()
      }}
    >
      {open && (
        <div className="settings__frame glass">
          <header className="settings__head">
            <h2 id={`${tabIds}-title`} className="settings__title">
              {t(s.settingsTitle)}
            </h2>
            <button
              type="button"
              className="btn btn--quiet btn--icon glass"
              onClick={onClose}
              aria-label={t(s.settingsClose)}
            >
              <CloseIcon />
            </button>
          </header>

          <div
            className="settings__nav"
            role="tablist"
            aria-label={t(s.settingsSections)}
            aria-orientation="vertical"
            onKeyDown={onTabKey}
          >
            {SECTIONS.map((x) => (
              <button
                key={x.id}
                id={`${tabIds}-tab-${x.id}`}
                type="button"
                role="tab"
                className="menu-item"
                aria-selected={section === x.id}
                aria-controls={`${tabIds}-panel`}
                tabIndex={section === x.id ? 0 : -1}
                onClick={() => setSection(x.id)}
              >
                {t(x.label)}
              </button>
            ))}
          </div>

          <div
            id={`${tabIds}-panel`}
            className="settings__section"
            role="tabpanel"
            aria-labelledby={`${tabIds}-tab-${section}`}
            key={section}
          >
            <SectionBody id={section} />
          </div>

          <footer className="settings__foot">
            <SaveState />
            <p className="settings__privacy">{t(s.privacy)}</p>
            <ResetAll />
          </footer>
        </div>
      )}
    </dialog>
  )
}

function SectionBody({ id }: { id: SectionId }) {
  const settings = useSettings()
  const resolved = useResolved()
  const scene = useScene()
  if (!settings || !resolved || !scene) return null
  const update = scene.settings.update
  if (id === 'quality')
    return <QualitySection settings={settings} resolved={resolved} update={update} />
  if (id === 'effects')
    return <EffectsSection settings={settings} resolved={resolved} update={update} />
  if (id === 'motion')
    return (
      <MotionSection
        settings={settings}
        update={update}
        systemReduced={scene.settings.getSystem().reducedMotion}
      />
    )
  return <SoundSection settings={settings} update={update} />
}

type Update = (patch: DeepPartial<Settings>) => void

function QualitySection({
  settings,
  resolved,
  update,
}: {
  settings: Settings
  resolved: Resolved
  update: Update
}) {
  const { t } = useLocale()
  const options = QUALITY_CHOICES.map((q: QualityChoice) => ({
    value: q,
    label: q === 'auto' ? t(s.qualityAuto) : t(tierLabels[q]),
  }))
  return (
    <>
      <RadioList
        legend={t(s.qualityLabel)}
        help={t(s.qualityHelp)}
        name="quality"
        value={settings.quality}
        options={options}
        onChange={(v) => update({ quality: v as QualityChoice })}
      />
      <p className="settings__status">
        {t(s.qualityInUse)(t(tierLabels[resolved.tier]), resolved.auto)}
      </p>
      <Switch
        label={t(s.scene3d)}
        help={t(s.scene3dHelp)}
        checked={settings.scene3d}
        onChange={(v) => update({ scene3d: v })}
      />
    </>
  )
}

function EffectsSection({
  settings,
  resolved,
  update,
}: {
  settings: Settings
  resolved: Resolved
  update: Update
}) {
  const { t } = useLocale()
  const fx = settings.effects
  return (
    <>
      <Slider
        label={t(s.glow)}
        help={t(s.glowHelp)}
        min={GLOW_MIN}
        max={GLOW_MAX}
        step={5}
        value={resolved.effects.glow}
        format={(v) => `${v} %`}
        followsQuality={fx.glow === null}
        onChange={(v) => update({ effects: { glow: v } })}
        onFollow={() => update({ effects: { glow: null } })}
      />
      <Switch
        label={t(s.lensing)}
        help={t(s.lensingHelp)}
        checked={resolved.effects.haze}
        followsQuality={fx.haze === null}
        onChange={(v) => update({ effects: { haze: v } })}
        onFollow={() => update({ effects: { haze: null } })}
      />
      <Switch
        label={t(s.particles)}
        help={t(s.particlesHelp)}
        checked={resolved.effects.particles}
        followsQuality={fx.particles === null}
        onChange={(v) => update({ effects: { particles: v } })}
        onFollow={() => update({ effects: { particles: null } })}
      />
    </>
  )
}

function MotionSection({
  settings,
  update,
  systemReduced,
}: {
  settings: Settings
  update: Update
  systemReduced: boolean
}) {
  const { t } = useLocale()
  const options: { value: MotionMode; label: string }[] = [
    { value: 'system', label: t(s.motionSystem) },
    { value: 'full', label: t(s.motionFull) },
    { value: 'reduced', label: t(s.motionReduced) },
  ]
  return (
    <>
      <RadioList
        legend={t(s.motionLabel)}
        help={`${t(s.motionHelp)} ${t(s.motionSystemNow)(systemReduced)}`}
        name="motion"
        value={settings.motion.mode}
        options={options}
        onChange={(v) => update({ motion: { mode: v as MotionMode } })}
      />
      <Switch
        label={t(s.skipTravel)}
        help={t(s.skipTravelHelp)}
        checked={settings.motion.skipTravel}
        onChange={(v) => update({ motion: { skipTravel: v } })}
      />
    </>
  )
}

function SoundSection({ settings, update }: { settings: Settings; update: Update }) {
  const { t } = useLocale()
  return (
    <>
      <Switch
        label={t(s.soundEnabled)}
        help={t(s.soundHelp)}
        checked={settings.sound.enabled}
        onChange={(v) => update({ sound: { enabled: v } })}
      />
      <Slider
        label={t(s.volume)}
        min={0}
        max={100}
        step={5}
        value={settings.sound.volume}
        format={(v) => `${v} %`}
        disabled={!settings.sound.enabled}
        onChange={(v) => update({ sound: { volume: v } })}
      />
      <p className="settings__credits">
        <span>{t(s.soundCredits)}</span>{' '}
        <a
          className="settings__credit-link"
          href={`${import.meta.env.BASE_URL}audio/credits.html`}
          target="_blank"
          rel="noreferrer"
        >
          {t(s.soundCreditsLink)}
          <ExternalIcon size={14} />
        </a>
      </p>
    </>
  )
}

// ─── Controls ───

function Field({
  children,
  help,
  helpId,
  after,
}: {
  children: ReactNode
  help?: string
  helpId: string
  after?: ReactNode
}) {
  return (
    <div className="field">
      {children}
      {help && (
        <p id={helpId} className="field__help">
          {help}
        </p>
      )}
      {after}
    </div>
  )
}

function FollowQuality({ follows, onFollow }: { follows?: boolean; onFollow?: () => void }) {
  const { t } = useLocale()
  if (follows === undefined || !onFollow) return null
  if (follows) return <span className="field__tag">{t(s.followQuality)}</span>
  return (
    <button type="button" className="field__reset" onClick={onFollow}>
      {t(s.useQualityValue)}
    </button>
  )
}

function Switch({
  label,
  help,
  checked,
  followsQuality,
  onChange,
  onFollow,
}: {
  label: string
  help?: string
  checked: boolean
  followsQuality?: boolean
  onChange: (v: boolean) => void
  onFollow?: () => void
}) {
  const { t } = useLocale()
  const id = useId()
  return (
    <Field
      help={help}
      helpId={`${id}-help`}
      after={<FollowQuality follows={followsQuality} onFollow={onFollow} />}
    >
      <div className="field__row">
        <span id={`${id}-label`} className="field__label">
          {label}
        </span>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={checked}
          aria-labelledby={`${id}-label`}
          aria-describedby={help ? `${id}-help` : undefined}
          onClick={() => onChange(!checked)}
        >
          <span className="switch__track" aria-hidden="true">
            <span className="switch__thumb" />
          </span>
          <span className="switch__text">{checked ? t(s.on) : t(s.off)}</span>
        </button>
      </div>
    </Field>
  )
}

function Slider({
  label,
  help,
  min,
  max,
  step,
  value,
  format,
  disabled,
  followsQuality,
  onChange,
  onFollow,
}: {
  label: string
  help?: string
  min: number
  max: number
  step: number
  value: number
  format: (v: number) => string
  disabled?: boolean
  followsQuality?: boolean
  onChange: (v: number) => void
  onFollow?: () => void
}) {
  const id = useId()
  return (
    <Field
      help={help}
      helpId={`${id}-help`}
      after={<FollowQuality follows={followsQuality} onFollow={onFollow} />}
    >
      <div className="field__row">
        <label htmlFor={id} className="field__label">
          {label}
        </label>
        <output htmlFor={id} className="field__value">
          {format(value)}
        </output>
      </div>
      <input
        id={id}
        className="slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
    </Field>
  )
}

function RadioList({
  legend,
  help,
  name,
  value,
  options,
  onChange,
}: {
  legend: string
  help?: string
  name: string
  value: string
  options: readonly { value: string; label: string }[]
  onChange: (v: string) => void
}) {
  const id = useId()
  return (
    <fieldset className="field radios" aria-describedby={help ? `${id}-help` : undefined}>
      <legend className="field__label">{legend}</legend>
      {help && (
        <p id={`${id}-help`} className="field__help">
          {help}
        </p>
      )}
      <div className="radios__list glass">
        {options.map((o) => (
          <label key={o.value} className="radio glass">
            <input
              type="radio"
              name={`${id}-${name}`}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function SaveState() {
  const { t } = useLocale()
  const status = useSaveStatus()
  // "Guardado" is quiet and leaves on its own.
  const [dismissed, setDismissed] = useState<number | null>(null)
  const savedAt = status.kind === 'saved' ? status.at : null
  const showSaved = savedAt !== null && dismissed !== savedAt

  useEffect(() => {
    if (savedAt === null) return
    const id = window.setTimeout(() => setDismissed(savedAt), 2400)
    return () => window.clearTimeout(id)
  }, [savedAt])

  return (
    <div className="save" role="status" aria-live="polite">
      {status.kind === 'saving' && <span className="save__text">{t(s.saving)}</span>}
      {status.kind === 'saved' && showSaved && (
        <span className="save__text save__text--ok">
          <CheckIcon size={16} />
          {t(s.saved)}
        </span>
      )}
      {status.kind === 'error' && (
        <span className="save__text save__text--error">
          <AlertIcon size={16} />
          {t(s.saveError)}
          <button type="button" className="field__reset" onClick={() => autosave.flush()}>
            <RetryIcon size={14} />
            {t(s.retry)}
          </button>
        </span>
      )}
    </div>
  )
}

function ResetAll() {
  const { t } = useLocale()
  const scene = useScene()
  const [asking, setAsking] = useState(false)
  if (!scene) return null
  if (!asking)
    return (
      <button
        type="button"
        className="btn btn--small btn--danger glass"
        onClick={() => setAsking(true)}
      >
        {t(s.resetAll)}
      </button>
    )
  return (
    <div className="reset" role="group" aria-label={t(s.resetAll)}>
      <span className="reset__q">{t(s.resetConfirm)}</span>
      <button
        type="button"
        className="btn btn--small btn--danger glass"
        onClick={() => {
          scene.settings.reset()
          setAsking(false)
        }}
      >
        {t(s.resetAll)}
      </button>
      <button
        type="button"
        className="btn btn--quiet btn--small glass"
        onClick={() => setAsking(false)}
      >
        {t(s.cancel)}
      </button>
    </div>
  )
}
