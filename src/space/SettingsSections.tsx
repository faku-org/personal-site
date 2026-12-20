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
import { useLocale } from '../i18n/useLocale'
import { ExternalIcon } from './icons'
import { useScene } from './scene'
import { useResolved, useSettings } from './scene-hooks'
import { RadioList, Slider, Switch } from './SettingsControls'
import type { SectionId } from './sections'
import { s, tierLabels } from './strings'

type Update = (patch: DeepPartial<Settings>) => void

interface SectionProps {
  settings: Settings
  resolved: Resolved
  update: Update
}

export function SectionBody({ id }: { id: SectionId }) {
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

function QualitySection({ settings, resolved, update }: SectionProps) {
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

function EffectsSection({ settings, resolved, update }: SectionProps) {
  const { t } = useLocale()
  const fx = settings.effects
  return (
    <>
      <Slider
        label={t(s.glow)}
        help={t(s.glowHelp)}
        range={{ min: GLOW_MIN, max: GLOW_MAX, step: 5 }}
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
        range={{ min: 0, max: 100, step: 5 }}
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
