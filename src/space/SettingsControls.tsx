import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react'
import { useLocale } from '../i18n/useLocale'
import { AlertIcon, CheckIcon, RetryIcon } from './icons'
import { autosave, useScene } from './scene'
import { useSaveStatus } from './scene-hooks'
import { s } from './strings'
import { ICON_SM } from './icon'

interface Range {
  min: number
  max: number
  step: number
}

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

export function Switch({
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

export function Slider({
  label,
  help,
  range,
  value,
  format,
  disabled,
  followsQuality,
  onChange,
  onFollow,
}: {
  label: string
  help?: string
  range: Range
  value: number
  format: (v: number) => string
  disabled?: boolean
  followsQuality?: boolean
  onChange: (v: number) => void
  onFollow?: () => void
}) {
  const id = useId()
  const fill = ((value - range.min) / (range.max - range.min)) * 100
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
      <div className="slider__control" style={{ '--fill': `${fill}%` } as CSSProperties}>
        <div className="slider__rail" aria-hidden="true">
          <span className="slider__fill" />
        </div>
        <input
          id={id}
          className="slider"
          type="range"
          min={range.min}
          max={range.max}
          step={range.step}
          value={value}
          disabled={disabled}
          aria-describedby={help ? `${id}-help` : undefined}
          onChange={(e) => onChange(Number(e.currentTarget.value))}
        />
      </div>
    </Field>
  )
}

export function RadioList({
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

export function SaveState() {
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
          <CheckIcon size={ICON_SM} />
          {t(s.saved)}
        </span>
      )}
      {status.kind === 'error' && (
        <span className="save__text save__text--error">
          <AlertIcon size={ICON_SM} />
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

export function ResetAll() {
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
