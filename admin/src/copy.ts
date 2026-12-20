/**
 * /admin/src/copy.ts
 * Every interface string of the admin editor, in one dictionary.
 * Components read t('key'); a label is never written inline.
 */

const en = {
  brand: 'facupresa.com',
  brandArea: 'admin',
  toggleSidebar: 'Toggle drafts list',
  closeSidebar: 'Close drafts list',

  statusSaving: 'Saving…',
  statusSaved: 'Saved',
  statusError: 'Save failed',

  publish: 'Publish',
  publishTitle: 'Publish post',
  publishConfirm: 'Confirm publish',
  publishFailed: 'Publish failed',
  publishedToast: 'Published. Slug:',
  cannotPublish: 'Cannot publish:',
  errTitleRequired: 'Title is required',
  errTagRequired: 'At least one tag is required',
  errDescriptionRequired: 'Description is required',
  fieldTitle: 'Title:',
  fieldSlug: 'Slug:',
  fieldTags: 'Tags:',
  fieldReadingTime: 'Reading time:',
  minutesShort: 'min',

  cancel: 'Cancel',
  emptyEditor: 'Select a draft or create a new one to start writing.',
  metadata: 'Metadata',
  emptyMetadata: 'Select a draft to edit metadata.',

  drafts: 'Drafts',
  newDraftButton: '+ New',
  newDraftTitle: 'New draft',
  draftName: 'Draft name',
  draftNamePlaceholder: 'My new post…',
  create: 'Create',
  noDrafts: 'No drafts yet. Create one to start.',
  deleteDraft: 'Delete draft',
  deleteDraftTitle: 'Delete draft',
  deleteConfirm: 'Delete this draft? This cannot be undone.',
  delete: 'Delete',

  editorLabel: 'Markdown source',
  editorPlaceholder: 'Write your markdown here…',
  resizePanels: 'Drag to resize the editor and preview',
  toolbar: 'Formatting',
  bold: 'Bold',
  italic: 'Italic',
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  inlineCode: 'Inline code',
  codeBlock: 'Code block',
  blockquote: 'Blockquote',
  link: 'Link',
  unorderedList: 'Unordered list',
  orderedList: 'Ordered list',
  center: 'Center',

  tags: 'Tags',
  newTag: 'New tag',
  newTagPlaceholder: 'Add new tag…',
  addTag: 'Add',
  maxTags: 'Maximum of 8 tags reached',
} as const

export type CopyKey = keyof typeof en

export const t = (key: CopyKey): string => en[key]
