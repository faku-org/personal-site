/**
 * /admin/src/components/Frontmatter/TagSelector.tsx
 * Tag picker: fetches known tags, toggles selection, creates new tags.
 * Max 8 tags with visual warning.
 *
 * Dependencies: react, ../../api/client, ../../copy
 */

import { useState, useEffect, useId, useMemo } from 'react'
import { api } from '../../api/client'
import { t } from '../../copy'
import './TagSelector.css'

const MAX_TAGS = 8

interface TagSelectorProps {
  selectedTags: string[]
  onTagsChange: (tags: string[]) => void
}

interface TagPillsProps {
  knownTags: string[]
  selectedSet: Set<string>
  onToggle: (tag: string) => void
}

function TagPills({ knownTags, selectedSet, onToggle }: TagPillsProps) {
  return (
    <div className="tag-selector__pills">
      {knownTags.map((tag) => {
        const isSelected = selectedSet.has(tag)
        return (
          <button
            key={tag}
            type="button"
            className={`tag-pill ${isSelected ? 'tag-pill--active' : ''}`}
            aria-pressed={isSelected}
            onClick={() => onToggle(tag)}
          >
            {tag}
          </button>
        )
      })}
    </div>
  )
}

interface AddTagFieldProps {
  inputId: string
  value: string
  onChange: (value: string) => void
  onAdd: () => void
}

function AddTagField({ inputId, value, onChange, onAdd }: AddTagFieldProps) {
  return (
    <div className="tag-selector__add">
      <label className="sr-only" htmlFor={inputId}>
        {t('newTag')}
      </label>
      <input
        id={inputId}
        type="text"
        className="tag-selector__input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            onAdd()
          }
        }}
        placeholder={t('newTagPlaceholder')}
      />
      <button type="button" className="tag-selector__add-btn" onClick={onAdd}>
        {t('addTag')}
      </button>
    </div>
  )
}

export default function TagSelector({ selectedTags, onTagsChange }: TagSelectorProps) {
  const [knownTags, setKnownTags] = useState<string[]>([])
  const [newTag, setNewTag] = useState('')
  const groupLabelId = useId()
  const newTagInputId = useId()
  const selectedSet = useMemo(() => new Set(selectedTags), [selectedTags])

  useEffect(() => {
    api.tags
      .list()
      .then(setKnownTags)
      .catch(() => {})
  }, [])

  const toggleTag = (tag: string) => {
    if (selectedSet.has(tag)) {
      onTagsChange(selectedTags.filter((selected) => selected !== tag))
    } else if (selectedTags.length < MAX_TAGS) {
      onTagsChange([...selectedTags, tag])
    }
  }

  const addNewTag = async () => {
    const tag = newTag.trim().toLowerCase()
    if (!tag || knownTags.includes(tag)) return
    try {
      await api.tags.create(tag)
      setKnownTags((prev) => [...prev, tag].sort())
      if (selectedTags.length < MAX_TAGS) {
        onTagsChange([...selectedTags, tag])
      }
      setNewTag('')
    } catch {
      /* tag creation failed silently */
    }
  }

  return (
    <div className="tag-selector" role="group" aria-labelledby={groupLabelId}>
      <span id={groupLabelId} className="tag-selector__label">
        {t('tags')}
      </span>

      <TagPills knownTags={knownTags} selectedSet={selectedSet} onToggle={toggleTag} />

      {selectedTags.length >= MAX_TAGS && <p className="tag-selector__warning">{t('maxTags')}</p>}

      <AddTagField inputId={newTagInputId} value={newTag} onChange={setNewTag} onAdd={addNewTag} />
    </div>
  )
}
