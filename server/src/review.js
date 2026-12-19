import { rateLimit } from 'express-rate-limit'
import { readSession } from './accounts.js'
import { validImportLines, validLabels } from '../../shared/import.js'
import { reviewSections, reviewBullets, reviewCategories, reviewSizeLimit } from '../../shared/review.js'

export function reviewClient(env = process.env) {
  const { INKMYCV_REVIEW_URL: url, INKMYCV_REVIEW_TOKEN: token } = env
  if (!url || !token || token.length < 32) return null
  const endpoint = new URL('/review', url)
  if (endpoint.protocol !== 'https:' &&
      !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname))) {
    throw new Error('Use HTTPS or loopback for INKMYCV_REVIEW_URL')
  }
  return async (data, signal, operation = 'review') => {
    const importing = operation === 'import'
    const response = await fetch(importing ? new URL('/import', endpoint) : endpoint, {
      method: 'POST', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(importing ? { lines: data } : { sections: data }),
    })
    if (!response.ok) {
      // Only known codes may reach the browser. Provider messages can contain private text.
      const { detail } = await response.json().catch(() => ({})) ?? {}
      const code = typeof detail === 'string' && Object.hasOwn(messages, detail) ? detail
        : ({ 401: 'service_auth', 413: 'too_long', 422: 'schema', 429: 'quota',
          503: 'configuration', 504: 'timeout' })[response.status] ?? 'unavailable'
      throw new ReviewError(code)
    }
    return response.json()
  }
}

const tooLong = { error: 'This résumé is too long for one review. Hide a section or shorten the text and try again.' }
const messages = {
  too_long: tooLong.error,
  quota: 'Groq’s free review limit was reached. Try again later. Your résumé is unchanged.',
  schema: 'The review service rejected the résumé format. Restart the Python review service and refresh the editor.',
  service_auth: 'The editor and review service could not authenticate. Restart them together.',
  configuration: 'AI review is not configured. Check the Groq key and Free plan confirmation.',
  contact_detected: 'A field may contain contact information. Check the preview before trying again.',
  groq_key: 'Groq rejected the API key. Check the key and restart the review service.',
  groq_access: 'Groq denied access to the review model. Check the project permissions.',
  groq_request: 'Groq rejected the review request. Check the model configuration.',
  groq_unavailable: 'Groq is temporarily unavailable. Try again later.',
  groq_connection: 'The review service could not connect to Groq. Check its internet connection.',
  timeout: 'The review timed out. Your résumé is unchanged.',
  incomplete_output: 'Groq stopped before finishing the review. Your résumé is unchanged.',
  wrong_language: 'Groq did not return feedback in English. Please try again.',
  invalid_output: 'Groq returned an unusable review. Your résumé is unchanged.',
  unavailable: 'The review service is unavailable. Check that the Python service is running.',
}
class ReviewError extends Error {}
const validText = (value, max) => typeof value === 'string' && value.trim() && value.length <= max

function applicationFocusFor(focus, sections) {
  if (!validText(focus?.domain, 80) || !Array.isArray(focus.jobTitles) || focus.jobTitles.length !== 2 ||
      !focus.jobTitles.every(title => validText(title, 80)) ||
      new Set(focus.jobTitles.map(title => title.trim().toLowerCase())).size !== 2 ||
      !Array.isArray(focus.evidence) || focus.evidence.length !== 2 ||
      new Set(focus.evidence).size !== 2) return null
  const fields = sections.flatMap(section => section.entries.flatMap(entry =>
    [entry.title, entry.detail, entry.fieldOfStudy, ...entry.bullets.map(b => b.text)].filter(Boolean)))
  if (!focus.evidence.every(quote => validText(quote, 140))) return null
  const matches = focus.evidence.map(quote => fields.filter(text => text.includes(quote)))
  if (matches.some(sources => !sources.length) || new Set(matches.flat()).size < 2) return null
  return { domain: focus.domain, jobTitles: focus.jobTitles, evidence: focus.evidence }
}

export function addReviewRoute(api, db, review) {
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 5,
    keyGenerator: (req, res) => res.locals.accountId,
    message: { error: 'AI limit reached. Try again in 15 minutes.' },
  })
  async function authorize(req, res, next) {
    if (!review) return res.status(503).json({ error: 'AI review is unavailable.' })
    const { account, resume, version } = await readSession(db, req.token)
    if (!account) return res.status(401).json({ error: 'Session expired. Log in again.' })
    const { accountId, version: requested } = req.body ?? {}
    if (accountId !== account.id) return res.status(403).json({ error: 'Your signed-in account changed.' })
    if (version !== requested || (!resume && req.path === '/review')) {
      return res.status(409).json({ error: 'The saved résumé changed. Reload before continuing.' })
    }
    res.locals.accountId = accountId
    res.locals.resume = resume
    next()
  }
  api.post('/import', authorize, (req, res, next) => {
    if (req.body.scope !== 'import' || !validImportLines(req.body.lines)) {
      return res.status(400).json({ error: 'Check the selected lines for length and contact details.' })
    }
    next()
  }, limit, async (req, res) => {
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    if (res.destroyed) return
    try {
      const { lines } = req.body
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(35000)])
      const { labels } = await review(lines, signal, 'import')
      if (!validLabels(labels, lines)) throw new ReviewError('invalid_output')
      if (!res.destroyed) res.json({ labels })
    } catch (error) {
      if (res.destroyed) return
      if (error instanceof ReviewError && error.message === 'quota') {
        return res.status(429).json({ error: 'Groq’s free limit was reached. You can still import locally.' })
      }
      res.status(503).json({ error: 'AI could not organise these lines. You can still import locally.' })
    }
  })
  api.post('/review', authorize, (req, res, next) => {
    // A stale client with the bullet picker never consented to a full review.
    if (req.body.scope !== 'resume' || 'ids' in req.body) {
      return res.status(400).json({ error: 'Refresh the editor to review your full résumé.' })
    }
    const sections = reviewSections(res.locals.resume.draft)
    if (!sections.length) return res.status(400).json({ error: 'Add visible résumé content to review.' })
    if (JSON.stringify(sections).length > reviewSizeLimit) return res.status(413).json(tooLong)
    res.locals.sections = sections
    next()
  }, limit, async (req, res) => {
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    if (res.destroyed) return
    try {
      const { sections } = res.locals
      const result = await review(sections, AbortSignal.any([controller.signal, AbortSignal.timeout(35000)]))
      const { overview, priorities, languageWarning, partial } = result
      const applicationFocus = applicationFocusFor(result.applicationFocus, sections)
      if ((overview !== '' && !validText(overview, 800)) || !Array.isArray(priorities) || priorities.length > 5 ||
          !priorities.every(text => validText(text, 400))) throw new Error('Invalid review')
      const pending = new Set(reviewBullets(sections).map(b => b.id))
      const suggestions = result.suggestions.map(({ id, category, feedback, replacement, localTip }) => {
        const editable = (category === 'rewrite' || category === 'shorten') && !localTip
        if (!pending.delete(id) || typeof category !== 'string' || !Object.hasOwn(reviewCategories, category) ||
            !validText(feedback, 400) || (replacement !== null && (!editable || !validText(replacement, 600)))) {
          throw new Error('Invalid review')
        }
        return { id, category, feedback, replacement, localTip: localTip === true }
      })
      if (!overview && !priorities.length && !suggestions.length && !applicationFocus) throw new ReviewError('invalid_output')
      if (!res.destroyed) res.json({ overview, applicationFocus, priorities, suggestions,
        languageWarning: languageWarning === true, partial: partial === true || (!!result.applicationFocus && !applicationFocus) })
    } catch (error) {
      if (res.destroyed) return
      const code = error instanceof ReviewError ? error.message
        : error.name === 'TimeoutError' ? 'timeout' : 'unavailable'
      const status = { too_long: 413, quota: 429, contact_detected: 422, timeout: 504 }[code] ?? 503
      res.status(status).json({ error: messages[code], code })
    }
  })
}
