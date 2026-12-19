import { openDatabase } from './sqlite.js'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { createPdfQueue, renderPdf } from './pdf.js'
import { addReviewRoute, reviewClient } from './review.js'
import { repeatedPlatforms, validDraft } from '../../shared/draft.js'
import { fonts } from '../../shared/fonts.js'
import { resumeFilename } from '../../shared/resumeFilename.js'
import {
  register, authenticate, startSession, readSession, endSession, deleteAccount, sessionSeconds,
} from './accounts.js'

const cookie = 'careerpatra_session'

export function createApi(directory, makePdf = renderPdf, db = openDatabase(directory), review = reviewClient()) {
  const api = express()
  api.disable('x-powered-by')
  const proxyHops = process.env.INKMYCV_PROXY_HOPS ?? process.env.CAREERPATRA_PROXY_HOPS
  if (proxyHops) {
    const hops = Number(proxyHops)
    if (!Number.isSafeInteger(hops) || hops < 1) throw new Error('Invalid proxy hop count')
    api.set('trust proxy', hops)
  }
  api.locals.db = db
  const cookieOptions = {
    httpOnly: true, sameSite: 'lax', path: '/api', secure: process.env.NODE_ENV === 'production',
  }

  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    // Only the same-origin client sends our custom header. Do not enable CORS here.
    if ((req.get('X-InkMyCV') ?? req.get('X-CareerPatra')) !== '1' || req.get('Sec-Fetch-Site') === 'cross-site') {
      return res.status(403).json({ error: 'Open InkMyCV directly to continue.' })
    }
    req.token = req.headers.cookie?.split(/;\s*/).find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1) || ''
    next()
  })
  api.use(express.json({ limit: '512kb' }))

  async function sessionData(token) {
    const data = await readSession(db, token)
    if (review && data.account) data.reviewEnabled = true
    return data
  }
  api.get('/session', async (req, res) => res.json(await sessionData(req.token)))
  api.get('/stats', async (req, res) => res.json(await db.stats()))
  addReviewRoute(api, db, review)

  const limit = rateLimit({
    windowMs: 15 * 60 * 1000, limit: 30,
    message: { error: 'Too many attempts. Try again in 15 minutes.' },
  })
  api.post(['/signup', '/login'], limit, async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const password = req.body?.password
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' })
    }
    if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
      return res.status(400).json({ error: 'Use a password with 12 to 128 characters.' })
    }
    const signup = req.path === '/signup'
    const id = signup ? await register(db, email, password) : await authenticate(db, email, password)
    if (!id) {
      if (signup) return res.status(409).json({ error: 'This email is registered. Log in instead.' })
      return res.status(401).json({ error: 'Email or password is incorrect.' })
    }
    const token = await startSession(db, id, req.token)
    res.cookie(cookie, token, { ...cookieOptions, maxAge: sessionSeconds * 1000 })
    res.json(await sessionData(token))
  })

  api.put('/resume', async (req, res) => {
    const { account, resume } = await readSession(db, req.token)
    if (!account) return res.status(401).json({ error: 'Session expired. Log in again.' })
    const { accountId, version, draft, font } = req.body ?? {}
    // The cookie identifies the owner. The ID check detects an account switch in another tab.
    if (account.id !== accountId) return res.status(403).json({ error: 'Your signed-in account changed.' })
    if (!Number.isSafeInteger(version) || !validDraft(draft) || !Array.isArray(draft.contact.links)
      || typeof font !== 'string' || !Object.hasOwn(fonts, font)) {
      return res.status(400).json({ error: 'Invalid résumé data.' })
    }
    const repeated = repeatedPlatforms(draft.contact.links)
    if (repeated.size) {
      const previous = repeatedPlatforms(resume?.draft.contact.links ?? [])
      if ([...repeated].some(key => !previous.has(key))) {
        return res.status(400).json({ error: 'Use each social platform only once.' })
      }
    }
    const saved = await db.save(JSON.stringify({ draft, font }), account.id, version)
    if (!saved) return res.status(409).json({ error: 'A newer résumé exists. Reload to open it.' })
    res.json({ version: version + 1 })
  })

  const pdfConcurrency = Number(process.env.INKMYCV_PDF_CONCURRENCY ?? process.env.CAREERPATRA_PDF_CONCURRENCY ?? 2)
  if (![1, 2].includes(pdfConcurrency)) throw new Error('INKMYCV_PDF_CONCURRENCY must be 1 or 2')
  const enqueuePdf = createPdfQueue(makePdf, pdfConcurrency)
  const exportLimit = rateLimit({
    windowMs: 60000, limit: 6,
    keyGenerator: (req, res) => res.locals.accountId,
    message: { error: 'Please wait a minute before downloading another PDF.' },
  })
  api.post('/resume/pdf', async (req, res, next) => {
    const { account, resume, version } = await readSession(db, req.token)
    if (!account) return res.status(401).json({ error: 'Session expired. Log in again.' })
    if (account.id !== req.body?.accountId) {
      return res.status(403).json({ error: 'Your signed-in account changed.' })
    }
    if (!resume || version !== req.body.version) {
      return res.status(409).json({ error: 'The saved résumé changed. Reload before downloading.' })
    }

    res.locals.accountId = account.id
    res.locals.resume = resume
    next()
  }, exportLimit, async (req, res) => {
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    if (res.destroyed) return
    try {
      const pdf = await enqueuePdf(res.locals.resume, controller.signal)
      if (res.destroyed) return
      try {
        await db.countExport()
      } catch (err) {
        // A statistics failure should never block a completed PDF.
        console.error('Could not count PDF export:', err.name)
      }
      res.attachment(resumeFilename(res.locals.resume.draft.contact.name)).send(pdf)
    } catch (err) {
      if (res.destroyed) return
      console.error('PDF export failed:', err.name)
      res.status(503).json({ error: 'PDF download is temporarily unavailable. Please try again later.' })
    }
  })

  api.delete('/account', limit, async (req, res) => {
    const { account } = await readSession(db, req.token)
    if (!account) return res.status(401).json({ error: 'Session expired. Log in again.' })
    const { accountId, password } = req.body ?? {}
    if (account.id !== accountId) return res.status(403).json({ error: 'Your signed-in account changed. Reload before continuing.' })
    if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
      return res.status(400).json({ error: 'Enter your current password.' })
    }
    if (!await deleteAccount(db, account, password, req.token)) {
      return res.status(403).json({ error: 'Check your password and make sure you’re still signed in.' })
    }
    res.clearCookie(cookie, cookieOptions)
    res.json({ account: null })
  })

  api.post('/logout', async (req, res) => {
    await endSession(db, req.token)
    res.clearCookie(cookie, cookieOptions)
    res.json({ account: null })
  })
  api.use((req, res) => res.status(404).json({ error: 'Unknown endpoint.' }))
  api.use((err, req, res, next) => {
    if (err.status === 413) return res.status(413).json({ error: 'Résumé exceeds 512 KB.' })
    if (err.status === 400) return res.status(400).json({ error: 'Invalid request.' })
    res.status(500).json({ error: 'Account service unavailable. Please retry.' })
  })
  return api
}
