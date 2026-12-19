import { skillCategory } from './draft.js'

// Reject an oversized document rather than silently reviewing only part of it.
export const reviewSizeLimit = 16000

export const reviewCategories = {
  keep: 'Keep as is',
  rewrite: 'Rewrite',
  missing_context: 'Missing context',
  shorten: 'Shorten',
}

// Skip the entire bullet when contact details are detected. A rewrite of a
// partially redacted bullet could otherwise erase information on acceptance.
function contactText(value) {
  return value.normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function containsContact(text, fields = []) {
  const normalized = contactText(text)
  const withoutYears = normalized.replace(/\b(?:19|20)\d\d\s*[-–—]\s*(?:19|20)\d\d\b/g, '')
  const withoutDegrees = normalized.replace(/\b[bm]\.(?:tech|sc|com|eng|ed|arch)\b/g, '')
  if (/@|https?:|www\.|\b(?:email|phone|tel|address)\s*:/u.test(normalized)) return true
  if (/[\p{L}\d-]{1,63}\.(?!js\b)[\p{L}]{2,}\b/u.test(withoutDegrees)) return true
  if (/(?:\p{Nd}[\s().+–-]*){7}/u.test(withoutYears)) return true
  if (/(?:\bat\b|\[at\]|\(at\))\s*\S+?\s*(?:\bdot\b|\[dot\]|\(dot\))\s*\w+/.test(normalized)) return true
  return fields.some(field => normalized.includes(field))
}

export function contactFields({ name, location, phone, email }) {
  return [name, location, phone, email].map(contactText).filter(Boolean)
}

export function reviewSections(draft) {
  const fields = contactFields(draft.contact)
  const clean = value => value?.trim() && !containsContact(value, fields) ? value : ''
  const sections = []
  const seen = new Set()
  for (const section of draft.sections) {
    const entries = []
    for (const entry of section.entries) {
      const bullets = []
      for (const { id, text } of entry.bullets) {
        // Never forward arbitrary strings from imported drafts as identifiers.
        if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) continue
        if (seen.has(id)) return []
        seen.add(id)
        if (section.visible && clean(text)) bullets.push({ id, text })
      }
      if (!section.visible) continue
      // Match the fields rendered by ResumeDocument. Never spread stored objects
      // into a review request, even when a section is visible.
      const info = { title: clean(entry.title), detail: clean(entry.detail) }
      if (section.kind === 'skills' && skillCategory(info.title) && !info.detail && !bullets.length) continue
      if (section.kind !== 'skills') info.dates = clean(entry.dates)
      if (section.kind === 'experience') info.location = clean(entry.location)
      if (section.kind === 'education') {
        info.location = clean(entry.location)
        info.fieldOfStudy = clean(entry.fieldOfStudy)
        if (!entry.dates) info.dates = [clean(entry.startDate), clean(entry.graduationDate)].filter(Boolean).join(' – ')
        const score = clean(entry.score)?.replace(/%/g, '').trim()
        if (score) info.score = (entry.scoreType || 'GPA') + ' ' + score + (entry.scoreType === 'Percentage' ? '%' : '')
      }
      for (const key of Object.keys(info)) if (!info[key]) delete info[key]
      if (bullets.length || Object.keys(info).length) entries.push({ ...info, bullets })
    }
    if (entries.length) sections.push({ name: clean(section.name), entries })
  }
  return sections
}

export function reviewBullets(sections) {
  return sections.flatMap(section => section.entries.flatMap(entry => entry.bullets))
}

export function applySuggestion(draft, original, replacement) {
  if (!replacement || !reviewBullets(reviewSections(draft)).some(b => b.id === original.id && b.text === original.text)) {
    return draft
  }
  return {
    ...draft,
    sections: draft.sections.map(section => ({
      ...section,
      entries: section.entries.map(entry => ({
        ...entry,
        bullets: entry.bullets.map(b => b.id === original.id ? { ...b, text: replacement } : b),
      })),
    })),
  }
}
