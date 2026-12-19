import { containsContact, reviewSizeLimit } from './review.js'

// Only line roles may travel back from the model. Text always comes from the file.
const roles = new Set(['auto', 'entry', 'detail', 'position', 'organisation', 'location',
  'bullet', 'continuation', 'heading', 'education', 'experience', 'skills', 'projects', 'certifications', 'awards'])

export function validLabels(labels, lines) {
  return Array.isArray(labels) && labels.length === lines.length && labels.every(label => roles.has(label))
}

export function validImportLines(lines) {
  return Array.isArray(lines) && lines.length > 0 && lines.length <= 180 &&
    JSON.stringify(lines).length <= reviewSizeLimit &&
    lines.every(line => typeof line === 'string' && line.trim() && !containsContact(line))
}
