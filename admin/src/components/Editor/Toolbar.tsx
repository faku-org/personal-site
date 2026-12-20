/**
 * /admin/src/components/Editor/Toolbar.tsx
 * Formatting toolbar that inserts/wraps Markdown syntax at cursor position.
 * Receives a ref to the textarea and a content setter.
 *
 * Dependencies: react, ../../copy
 */

import { Fragment } from 'react'
import type { ReactNode, RefObject } from 'react'
import { t, type CopyKey } from '../../copy'
import './Toolbar.css'

interface ToolbarProps {
  textareaRef: RefObject<HTMLTextAreaElement | null>
  onContentChange: (content: string) => void
}

/** Wrap selected text (or insert placeholder) with before/after markers */
function wrapSelection(
  ta: HTMLTextAreaElement,
  before: string,
  after: string,
  placeholder: string,
  onContentChange: (content: string) => void,
) {
  const { selectionStart, selectionEnd, value } = ta
  const selected = value.slice(selectionStart, selectionEnd) || placeholder
  const newValue =
    value.slice(0, selectionStart) + before + selected + after + value.slice(selectionEnd)
  onContentChange(newValue)

  const cursorStart = selectionStart + before.length
  const cursorEnd = cursorStart + selected.length
  requestAnimationFrame(() => {
    ta.focus()
    ta.setSelectionRange(cursorStart, cursorEnd)
  })
}

/** Insert a prefix at the beginning of the current line */
function prefixLine(
  ta: HTMLTextAreaElement,
  prefix: string,
  onContentChange: (content: string) => void,
) {
  const { selectionStart, value } = ta
  const lineStart = value.lastIndexOf('\n', selectionStart - 1) + 1
  const newValue = value.slice(0, lineStart) + prefix + value.slice(lineStart)
  onContentChange(newValue)

  const newPos = selectionStart + prefix.length
  requestAnimationFrame(() => {
    ta.focus()
    ta.setSelectionRange(newPos, newPos)
  })
}

type ToolbarAction =
  | { kind: 'wrap'; before: string; after: string; placeholder: string }
  | { kind: 'prefix'; prefix: string }

interface ToolbarItem {
  label: CopyKey
  content: ReactNode
  className?: string
  action: ToolbarAction
}

const GROUPS: ToolbarItem[][] = [
  [
    {
      label: 'bold',
      content: <b>B</b>,
      className: 'toolbar__btn--bold',
      action: { kind: 'wrap', before: '**', after: '**', placeholder: 'bold text' },
    },
    {
      label: 'italic',
      content: <i>I</i>,
      className: 'toolbar__btn--italic',
      action: { kind: 'wrap', before: '*', after: '*', placeholder: 'italic text' },
    },
  ],
  [
    { label: 'heading1', content: 'H1', action: { kind: 'prefix', prefix: '# ' } },
    { label: 'heading2', content: 'H2', action: { kind: 'prefix', prefix: '## ' } },
    { label: 'heading3', content: 'H3', action: { kind: 'prefix', prefix: '### ' } },
  ],
  [
    {
      label: 'inlineCode',
      content: <code>&lt;/&gt;</code>,
      action: { kind: 'wrap', before: '`', after: '`', placeholder: 'code' },
    },
    {
      label: 'codeBlock',
      content: '{ }',
      action: { kind: 'wrap', before: '```\n', after: '\n```', placeholder: 'code block' },
    },
    { label: 'blockquote', content: '“', action: { kind: 'prefix', prefix: '> ' } },
  ],
  [
    {
      label: 'link',
      content: '🔗',
      action: { kind: 'wrap', before: '[', after: '](url)', placeholder: 'link text' },
    },
    { label: 'unorderedList', content: '•', action: { kind: 'prefix', prefix: '- ' } },
    { label: 'orderedList', content: '1.', action: { kind: 'prefix', prefix: '1. ' } },
    {
      label: 'center',
      content: '⊡',
      action: {
        kind: 'wrap',
        before: '<div align="center">',
        after: '</div>',
        placeholder: 'centered text',
      },
    },
  ],
]

function ToolbarButton({
  item,
  textareaRef,
  onContentChange,
}: {
  item: ToolbarItem
  textareaRef: RefObject<HTMLTextAreaElement | null>
  onContentChange: (content: string) => void
}) {
  const onClick = () => {
    const ta = textareaRef.current
    if (!ta) return
    if (item.action.kind === 'wrap') {
      wrapSelection(
        ta,
        item.action.before,
        item.action.after,
        item.action.placeholder,
        onContentChange,
      )
    } else {
      prefixLine(ta, item.action.prefix, onContentChange)
    }
  }

  return (
    <button
      type="button"
      className={`toolbar__btn ${item.className ?? ''}`.trim()}
      title={t(item.label)}
      aria-label={t(item.label)}
      onClick={onClick}
    >
      {item.content}
    </button>
  )
}

export default function Toolbar({ textareaRef, onContentChange }: ToolbarProps) {
  return (
    <div className="toolbar" role="toolbar" aria-label={t('toolbar')}>
      {GROUPS.map((group, groupIndex) => (
        <Fragment key={group[0].label}>
          {groupIndex > 0 && <span className="toolbar__sep" />}
          {group.map((item) => (
            <ToolbarButton
              key={item.label}
              item={item}
              textareaRef={textareaRef}
              onContentChange={onContentChange}
            />
          ))}
        </Fragment>
      ))}
    </div>
  )
}
