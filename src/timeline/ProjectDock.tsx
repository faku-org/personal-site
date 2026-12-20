import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { orgById } from '../config'
import type { Project } from '../config'
import { statusLabels, ui } from '../i18n/strings'
import { useLocale } from '../i18n/useLocale'
import { CloseIcon, ExternalIcon } from '../space/icons'
import { ICON_SMALL } from '../ui/iconSizes'
import './dock.css'

type Tab = 'context' | 'evolution'

/* ─── Parts ─── */

function DockHeader({ project, onClose }: { project: Project; onClose: () => void }) {
  const { t } = useLocale()
  return (
    <header className="dock__head">
      <p className="dock__meta tabular">
        <span>{project.started.slice(0, 4)}</span>
        <span className="status" data-status={project.status}>
          {t(statusLabels[project.status])}
        </span>
      </p>
      <button
        type="button"
        className="btn btn--quiet btn--icon glass"
        onClick={onClose}
        aria-label={t(ui.modalClose)}
      >
        <CloseIcon />
      </button>
    </header>
  )
}

function DockTabs({
  ids,
  current,
  hasEvolution,
  onChoose,
}: {
  ids: string
  current: Tab
  hasEvolution: boolean
  onChoose: (next: Tab, focus?: boolean) => void
}) {
  const { t } = useLocale()
  const tabs: { id: Tab; label: string }[] = [
    { id: 'context', label: t(ui.modalBackground) },
    ...(hasEvolution ? [{ id: 'evolution' as const, label: t(ui.modalEvolution) }] : []),
  ]

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || !hasEvolution) return
    e.preventDefault()
    onChoose(current === 'context' ? 'evolution' : 'context', true)
  }

  return (
    <div
      className="dock__tabs tabs-row"
      role="tablist"
      aria-label={t(ui.dockSections)}
      onKeyDown={onKey}
    >
      {tabs.map((x) => (
        <button
          key={x.id}
          id={`${ids}-tab-${x.id}`}
          type="button"
          role="tab"
          className="menu-item"
          aria-selected={current === x.id}
          aria-controls={`${ids}-panel`}
          tabIndex={current === x.id ? 0 : -1}
          onClick={() => onChoose(x.id)}
        >
          {x.label}
        </button>
      ))}
    </div>
  )
}

function DockContext({ project }: { project: Project }) {
  const { t } = useLocale()
  return (
    <>
      <dl className="dock__facts">
        <div>
          <dt>{t(ui.modalRole)}</dt>
          <dd>{t(project.role)}</dd>
        </div>
        <div>
          <dt>{t(ui.modalOrg)}</dt>
          <dd>
            <a
              className="link"
              href={orgById[project.org].url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {orgById[project.org].name}
            </a>
          </dd>
        </div>
        <div>
          <dt>{t(ui.modalStack)}</dt>
          <dd>{project.stack.join(' · ')}</dd>
        </div>
        <div>
          <dt>{t(ui.modalTags)}</dt>
          <dd className="dock__tags">
            {project.tags.map((tag) => (
              <span className="tag" key={tag}>
                {tag}
              </span>
            ))}
          </dd>
        </div>
      </dl>
      <div className="dock__prose">
        {t(project.story).map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
    </>
  )
}

function DockMilestones({ project }: { project: Project }) {
  const { t } = useLocale()
  return (
    <ol className="dock__milestones">
      {project.milestones.map((m) => (
        <li key={`${m.when}-${t(m.title)}`}>
          <p className="dock__when tabular">{m.when}</p>
          <h3 className="dock__mtitle">{t(m.title)}</h3>
          <p className="dock__mdetail">{t(m.detail)}</p>
        </li>
      ))}
    </ol>
  )
}

function DockBody({ project, current, ids }: { project: Project; current: Tab; ids: string }) {
  return (
    <div
      id={`${ids}-panel`}
      className="dock__body section-in"
      role="tabpanel"
      aria-labelledby={`${ids}-tab-${current}`}
      key={`${project.id}-${current}`}
    >
      {current === 'context' ? (
        <DockContext project={project} />
      ) : (
        <DockMilestones project={project} />
      )}
    </div>
  )
}

function DockFooter({ project }: { project: Project }) {
  const { t } = useLocale()
  return (
    <footer className="dock__foot">
      <a
        className="btn btn--primary glass"
        href={project.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        <span>{t(ui.modalVisit)(project.title)}</span>
        <ExternalIcon size={ICON_SMALL} />
      </a>
      {project.links?.map((link) => (
        <a
          className="btn btn--quiet glass"
          key={link.url}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {link.label}
        </a>
      ))}
    </footer>
  )
}

/* ─── Component ─── */

/**
 * A project's story in the house Dock: docked on the right over the dimmed page (full screen on the
 * phone), bounded by one glass line, no fill. Two sections, one at a time: context and evolution.
 * Native `<dialog>`: focus trap, Esc and the inert page come from `showModal()`.
 */
function useDockDialog(
  ref: { current: HTMLDialogElement | null },
  project: Project | null,
  onClose: () => void,
) {
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (project && !d.open) d.showModal()
    else if (!project && d.open) d.close()
  }, [ref, project])

  useEffect(() => {
    const d = ref.current
    if (!d) return
    const onClick = (event: MouseEvent) => {
      if (event.target === d) onClose()
    }
    d.addEventListener('click', onClick)
    return () => d.removeEventListener('click', onClick)
  }, [ref, onClose])
}

function useDockTab(project: Project | null, ids: string) {
  const [tab, setTab] = useState<{ project: string; tab: Tab } | null>(null)
  const current: Tab = project && tab?.project === project.id ? tab.tab : 'context'
  const hasEvolution = (project?.milestones.length ?? 0) > 0
  const choose = (next: Tab, focus = false) => {
    if (!project) return
    setTab({ project: project.id, tab: next })
    if (focus) document.getElementById(`${ids}-tab-${next}`)?.focus()
  }
  return { current, hasEvolution, choose }
}

/**
 * A project's story in the house Dock: docked on the right over the dimmed page (full screen on the
 * phone), bounded by one glass line, no fill. Two sections, one at a time: context and evolution.
 * Native `<dialog>`: focus trap, Esc and the inert page come from `showModal()`.
 */
export default function ProjectDock({
  project,
  onClose,
}: {
  /** `null` closes the dock. */
  project: Project | null
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { t } = useLocale()
  const ids = useId()
  useDockDialog(ref, project, onClose)
  const { current, hasEvolution, choose } = useDockTab(project, ids)

  return (
    <dialog
      ref={ref}
      className="dock"
      aria-labelledby={project ? `${ids}-title` : undefined}
      onClose={onClose}
      onCancel={onClose}
    >
      {project && (
        <article className="dock__frame edge-line">
          <DockHeader project={project} onClose={onClose} />
          <h2 className="dock__title" id={`${ids}-title`}>
            {project.title}
          </h2>
          <p className="dock__lede">{t(project.description)}</p>
          <DockTabs ids={ids} current={current} hasEvolution={hasEvolution} onChoose={choose} />
          <DockBody project={project} current={current} ids={ids} />
          <DockFooter project={project} />
        </article>
      )}
    </dialog>
  )
}
