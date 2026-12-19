import { bullet, duplicatePlatform, emptyDraft, entry, profile, section } from '../../shared/draft.js'
import { contactFields, containsContact } from '../../shared/review.js'
import { webLink } from './draft.js'

const headings = {
  experience: /^(?:(?:relevant|professional|work|employment|industry|internship) )?(?:experience[s]?|work history|employment|employment history|internships?)$/i,
  education: /^(?:education(?:al background| & qualifications)?|academic(?:s| background| qualifications))$/i,
  projects: /^(?:(?:key|personal|selected|academic|technical|open[ -]source) )?projects?(?:\s*(?:\/|&|and)\s*open[ -]source)?$/i,
  skills: /^(?:(?:key|technical|core|professional) )?(?:skills?|competencies|technologies|skills & tools)$/i,
  certifications: /^(?:certifications?|certificates?|licenses and certifications|courses)$/i,
  awards: /^(?:(?:honou?rs (?:and|&) )?awards?|honou?rs|achievements|awards (?:and|&) achievements)$/i,
  custom: /^(?:(?:professional|career|personal) )?(?:summary|objective|profile|about me|languages|interests|volunteering|publications|references|activities|leadership|hobbies|additional information)$/i,
}
const point = /^[•●▪◦‣➢✓★\uf0b7]\s*|^[-–*]\s+/
const urlPattern = /(?:https?:\/\/|www\.|(?:github|linkedin|leetcode|hackerrank)\.com\/)[^\s|•]+/gi
const emailPattern = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i
const phonePattern = /\+?\d(?:[\s().-]*\d){8,14}\b/
const month = '(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?\\s+|\\d{1,2}[/.])?'
const year = month + '(?:19|20)\\d{2}'
const period = new RegExp('\\b(' + year + ')(?:\\s*(?:[-–—]|to)\\s*(' + year + '|present|current|now))?\\b', 'i')
const role = /\b(?:engineer|developer|designer|analyst|manager|intern|lead|consultant|associate|specialist|scientist|assistant|officer|executive|coordinator|architect|trainee|mentor)\b/i
const action = /^(?:built|created|implemented|achieved|managed|led|designed|developed|worked|reduced|improved|increased|delivered|deployed|launched|tested|added|automated|collaborated|maintained|supported|relevant coursework)\b/i
const trim = text => text.replace(/^[\s|·•,:–—-]+|[\s|·•,:–—-]+$/g, '')
const append = (a, b) => [a, b].filter(Boolean).join(' ')

function heading(line) {
  const name = line.replace(/:$/, '').trim()
  return Object.keys(headings).find(kind => headings[kind].test(name))
}

function parseHeader(lines) {
  const contact = emptyDraft().contact
  contact.links = []
  const other = []
  for (let line of lines) {
    line = line.replace(urlPattern, raw => {
      const url = webLink(raw)
      if (!url) return raw
      const host = new URL(url).hostname.replace(/^www\./, '')
      const label = ({ 'github.com': 'GitHub', 'linkedin.com': 'LinkedIn', 'leetcode.com': 'LeetCode',
        'hackerrank.com': 'HackerRank' })[host] || 'Portfolio'
      const link = profile(label, url)
      if (contact.links.length >= 5 || duplicatePlatform(contact.links, link)) return raw
      contact.links.push(link)
      return ''
    })
    const hasContact = emailPattern.test(line) || phonePattern.test(line)
    for (const [key, pattern] of [['email', emailPattern], ['phone', phonePattern]]) {
      if (!contact[key]) line = line.replace(pattern, value => {
        contact[key] = value
        return ''
      })
    }
    for (const part of line.split(/[|·•]/).map(trim).filter(Boolean)) {
      if (/^(?:email|phone|mobile|tel|contact|e-mail)$/i.test(part) && hasContact) continue
      if (contact.links.some(link => link.label.toLowerCase() === part.toLowerCase())) continue
      if (part.length > 90 || containsContact(part)) other.push(part)
      else if (!contact.name && !part.includes(',')) contact.name = part
      else if (!contact.location && (part.includes(',') || hasContact || contact.title || /^location:/i.test(part))) {
        contact.location = part.replace(/^location:\s*/i, '')
      } else if (!contact.title && contact.name) contact.title = part
      else other.push(part)
    }
  }
  return { contact, other }
}

export function prepareImport(raw) {
  const lines = []
  let group
  for (const line of raw) {
    const colon = line.indexOf(':')
    const inline = colon > 0 && line.slice(colon + 1).trim()
    const name = inline ? line.slice(0, colon) : line
    const category = group === 'skills' && /^(languages|technologies)$/i.test(name)
    const kind = inline && category ? null : heading(name)
    if (kind) group = kind
    if (kind && inline) lines.push(name, line.slice(colon + 1).trim())
    else lines.push(line)
  }
  const first = lines.findIndex(line => heading(line))
  const { contact, other } = parseHeader(lines.slice(0, first < 0 ? 0 : first))
  const fields = contactFields(contact)
  const body = first < 0 ? lines : lines.slice(first)
  // Never offer the preamble or guess the boundary for an unstructured document.
  const candidates = first < 0 ? [] : body.flatMap((text, index) =>
    containsContact(text, fields) ? [] : [{ text, index }])
  return { contact, other, body, candidates, unstructured: first < 0 }
}

function readDates(item, text, kind) {
  const match = text.match(period)
  if (!match || item.dates || item.graduationDate) return text
  if (kind === 'education') {
    item.startDate = match[2] ? match[1] : ''
    item.graduationDate = match[2] || match[1]
  } else item.dates = match[0]
  return trim(text.replace(match[0], ''))
}

const qualification = /^(?:[bm]\.?\s?(?:tech|sc|com|eng|ed|arch|ca|ba|e|a)\.?|ph\.?d\.?|[hs]sc|cbse|icse)$/i
const degreeStart = /^(?:bachelor|master|doctor|diploma|degree)\b/i

function program(part) {
  // Some formats put the qualification after the subject, e.g. "Science HSC".
  const suffix = part.match(/^(.+?)\s+(\S+)$/)
  if (suffix && qualification.test(suffix[2])) {
    return { detail: suffix[2], fieldOfStudy: /^degree in$/i.test(suffix[1]) ? '' : suffix[1] }
  }
  const [degree, field = ''] = part.split(/\s+in\s+(.+)/i)
  if (qualification.test(degree) || degreeStart.test(degree)) return { detail: degree, fieldOfStudy: field }
}

function education(item, text) {
  const score = text.match(/\b(CGPA|GPA|Percentage)\s*[:=-]?\s*(\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?)%?/i)
    || text.match(/()\b(\d+(?:\.\d+)?)%/)
  if (score && !item.score) {
    item.scoreType = /gpa/i.test(score[1]) ? score[1].toUpperCase() : 'Percentage'
    item.score = score[2]
    text = trim(text.replace(score[0], ''))
  }
  const institutionRow = !item.title && /[|·]/.test(text)
  for (const part of text.split(/[|·]/).map(trim).filter(Boolean)) {
    const course = program(part)
    if (course && !item.detail) {
      Object.assign(item, course)
    } else if (!item.title) {
      item.title = part
    } else if (item.detail && !item.fieldOfStudy && text.includes('·')) {
      item.fieldOfStudy = part
    } else if (!item.location && (institutionRow || /^.{1,40},\s*[\p{L} ]+$/u.test(part))) {
      item.location = part
    } else if (!item.detail) {
      item.detail = part
    } else if (!item.location) item.location = part
    else item.detail = append(item.detail, part)
  }
}

function fill(item, line, kind, hint) {
  if (['projects', 'certifications', 'awards'].includes(kind) && !item.url) {
    const raw = line.match(urlPattern)?.[0]
    if (raw && webLink(raw)) {
      item.url = webLink(raw)
      line = trim(line.replace(raw, ''))
      if (kind === 'projects') line = trim(line.replace(/\|\s*link\s*(?=\||$)/i, ''))
    }
  }
  const text = readDates(item, line, kind)
  if (!text) return
  if (hint === 'location' && ['education', 'experience'].includes(kind)) item.location = append(item.location, text)
  else if (kind === 'education') education(item, text)
  else if (kind === 'experience') {
    const parts = text.split(/\s*[|·]\s*|\s+[-–—]\s+|\s+at\s+/i).map(trim).filter(Boolean)
    const position = parts.findIndex(part => role.test(part))
    if (position > 0) item.title = append(item.title, parts.splice(position, 1)[0])
    for (const part of parts) {
      if (!item.title && hint !== 'organisation' && (hint === 'position' || role.test(part))) item.title = part
      else if (!item.detail && hint !== 'location') item.detail = part
      else if (!item.title) item.title = part
      else item.location = append(item.location, part)
    }
  } else if (!item.title && hint !== 'detail') {
    const [title, ...rest] = text.split(/\s*[|·]\s*|\s+[-–—]\s+/)
    item.title = title
    item.detail = append(item.detail, rest.join(' | '))
  } else item.detail = append(item.detail, text)
}

function startsEntry(item, line, kind, hint) {
  if (!item || hint === 'entry') return true
  if (hint === 'position') return !!item.title
  if (hint === 'organisation') return !!item.detail
  if (hint && hint !== 'auto') return false
  if (kind === 'education') {
    if (item.title && item.graduationDate && period.test(line)) return true
    if (/university|college|institute/i.test(line) && item.title) return true
    return !!item.title && !!item.detail && !/^(?:cgpa|gpa|percentage|\d+(?:\.\d+)?%)/i.test(line) && !period.test(line)
  }
  if (kind === 'experience') return !!item.bullets.length || (!!item.title && !!item.detail && !!item.dates)
  if (kind === 'projects') return !!item.bullets.length || !!item.detail
  return true
}

export function buildImport(source, hints = new Map()) {
  const draft = emptyDraft()
  draft.contact = source.contact
  const sections = []
  const other = [...source.other]
  let current, item
  for (const [index, line] of source.body.entries()) {
    const hint = hints.get(index)
    const kind = heading(line) || (hint === 'heading' ? 'custom' : Object.hasOwn(headings, hint) && hint)
    if (kind) {
      current = section(line.replace(/:$/, ''), kind, [])
      sections.push(current)
      item = null
      continue
    }
    if (!current) {
      other.push(line)
      continue
    }
    const type = current.kind
    if (type === 'skills') {
      const text = line.replace(point, '')
      const colon = text.search(/:(?!\/\/)/)
      if (hint === 'continuation' && current.entries.length && colon < 0) {
        const previous = current.entries.at(-1)
        previous.detail = append(previous.detail, text)
        continue
      }
      current.entries.push(colon > 0 ? entry(text.slice(0, colon), trim(text.slice(colon + 1))) : entry('', text))
      continue
    }
    if (type === 'custom') {
      current.entries.push(entry('', line))
      continue
    }
    // PDF text extraction often drops list markers. Infer them only inside an entry.
    const infer = !hint || hint === 'auto'
    const sentence = infer && item && !line.includes('|') && !period.test(line) &&
      (action.test(line) || (/^[A-Z].{15,}[.!?]$/.test(line) && !role.test(line)))
    if ((point.test(line) || hint === 'bullet' || sentence) && !['awards', 'certifications'].includes(type)) {
      if (!item) current.entries.push(item = entry())
      item.bullets.push(bullet(line.replace(point, '')))
      continue
    }
    if (item?.bullets.length && (hint === 'continuation' ||
        infer && /^[a-z]/.test(line) && !period.test(line) && !line.includes('|'))) {
      const last = item.bullets.at(-1)
      last.text = append(last.text, line)
      continue
    }
    if (startsEntry(item, line, type, hint)) current.entries.push(item = entry())
    fill(item, line.replace(point, ''), type, hint)
  }
  if (other.length) sections.push(section('Other information', 'custom', other.map(text => entry('', text))))
  for (const group of sections) {
    if (!group.entries.length) group.entries.push(entry())
  }
  draft.sections = [...sections, ...draft.sections.filter(s => !sections.some(group => group.kind === s.kind))]
  return draft
}
