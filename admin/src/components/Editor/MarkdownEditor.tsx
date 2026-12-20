/**
 * /admin/src/components/Editor/MarkdownEditor.tsx
 * Split-screen markdown editor with line numbers, toolbar,
 * live preview, draggable divider, tab-key support, and Ctrl+S.
 *
 * Dependencies: react, ./Toolbar, ./Preview, ./WordCounter, ../../copy
 */

import {
  useRef,
  useState,
  useCallback,
  useEffect,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from 'react'
import Toolbar from './Toolbar'
import Preview from './Preview'
import WordCounter from './WordCounter'
import { t } from '../../copy'
import './MarkdownEditor.css'

const MIN_SPLIT = 20
const MAX_SPLIT = 80
const INDENT = '  '

interface MarkdownEditorProps {
  content: string
  onContentChange: (content: string) => void
  onSave: () => void
}

function handleEditorKeyDown(
  event: ReactKeyboardEvent<HTMLTextAreaElement>,
  onContentChange: (content: string) => void,
  onSave: () => void,
) {
  if (event.key === 'Tab') {
    event.preventDefault()
    const ta = event.currentTarget
    const { selectionStart, selectionEnd, value } = ta
    onContentChange(value.slice(0, selectionStart) + INDENT + value.slice(selectionEnd))
    requestAnimationFrame(() => {
      ta.setSelectionRange(selectionStart + INDENT.length, selectionStart + INDENT.length)
    })
  }
  if (event.key === 's' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    onSave()
  }
}

function useSplitDrag(
  containerRef: RefObject<HTMLDivElement | null>,
  setSplitRatio: (ratio: number) => void,
) {
  const isDragging = useRef(false)

  const handleDividerDown = useCallback(() => {
    isDragging.current = true
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [])

  useEffect(() => {
    const handleMove = (event: PointerEvent) => {
      if (!isDragging.current || !containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      const ratio = ((event.clientX - rect.left) / rect.width) * 100
      setSplitRatio(Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, ratio)))
    }
    const handleUp = () => {
      if (!isDragging.current) return
      isDragging.current = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    document.addEventListener('pointermove', handleMove)
    document.addEventListener('pointerup', handleUp)
    return () => {
      document.removeEventListener('pointermove', handleMove)
      document.removeEventListener('pointerup', handleUp)
    }
  }, [containerRef, setSplitRatio])

  return handleDividerDown
}

function Gutter({
  lineCount,
  gutterRef,
}: {
  lineCount: number
  gutterRef: RefObject<HTMLDivElement>
}) {
  return (
    <div className="markdown-editor__gutter" ref={gutterRef}>
      {Array.from({ length: lineCount }, (_, index) => (
        <span key={index + 1} className="markdown-editor__line-num">
          {index + 1}
        </span>
      ))}
    </div>
  )
}

export default function MarkdownEditor({ content, onContentChange, onSave }: MarkdownEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [splitRatio, setSplitRatio] = useState(50)
  const handleDividerDown = useSplitDrag(containerRef, setSplitRatio)

  const handleScroll = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop
    }
  }

  const lineCount = content.split('\n').length

  return (
    <div className="markdown-editor">
      <Toolbar textareaRef={textareaRef} onContentChange={onContentChange} />

      <div
        className="markdown-editor__panels"
        ref={containerRef}
        style={{ '--split': `${splitRatio}%` } as CSSProperties}
      >
        <div className="markdown-editor__write">
          <Gutter lineCount={lineCount} gutterRef={gutterRef} />
          <textarea
            ref={textareaRef}
            className="markdown-editor__textarea"
            aria-label={t('editorLabel')}
            value={content}
            onChange={(event) => onContentChange(event.target.value)}
            onKeyDown={(event) => handleEditorKeyDown(event, onContentChange, onSave)}
            onScroll={handleScroll}
            spellCheck={false}
            placeholder={t('editorPlaceholder')}
          />
        </div>

        <div
          className="markdown-editor__divider"
          role="separator"
          aria-orientation="vertical"
          aria-label={t('resizePanels')}
          onPointerDown={handleDividerDown}
        />

        <div className="markdown-editor__preview-panel">
          <Preview content={content} />
        </div>
      </div>

      <WordCounter content={content} />
    </div>
  )
}
