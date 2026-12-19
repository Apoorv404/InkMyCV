// Run after npm run build. Uses only localhost, an in-memory DB and fictional data.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import express from 'express'
import { chromium } from 'playwright-core'
import { createApi } from '../server/src/api.js'
import { reviewClient } from '../server/src/review.js'
import { emptyDraft, bullet, section, entry } from '../shared/draft.js'

const servers = []
async function listen(app) {
  const server = app.listen(0, '127.0.0.1')
  servers.push(server)
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}

const token = crypto.randomUUID()
const draft = emptyDraft('Test User')
const points = [
  bullet('Used SQL in order to audit invoices.'), bullet('Helped with documentation.'),
  bullet('Led weekly Python labs for 15 students.'), bullet('Utilized a routing table.'),
  bullet('Checked monthly records.'),
]
draft.sections[1].entries[0].bullets = [...points, bullet('Email me@example.com')]
draft.sections[3].entries[0].detail = 'JavaScript, SQL'
draft.sections[0].entries[0].title = 'Example College'
draft.sections[2].entries[0].title = 'Search demo'
draft.sections[4].entries[0].title = 'Testing certificate'
draft.sections[5].entries[0].title = 'Student award'
draft.sections.push(section('Service', 'custom', [entry('Volunteer')]))
const mock = express()
const firstCall = Promise.withResolvers()
let calls = 0
mock.post('/review', express.json(), (req, res) => {
  assert.equal(req.headers.authorization, 'Bearer ' + token)
  assert.deepEqual(req.body, { sections: [
    { name: 'Education', entries: [{ title: 'Example College', bullets: [] }] },
    { name: 'Experience', entries: [{ bullets: points }] },
    { name: 'Projects', entries: [{ title: 'Search demo', bullets: [] }] },
    { name: 'Skills', entries: [{ detail: 'JavaScript, SQL', bullets: [] }] },
    { name: 'Certifications', entries: [{ title: 'Testing certificate', bullets: [] }] },
    { name: 'Honours and Awards', entries: [{ title: 'Student award', bullets: [] }] },
    { name: 'Service', entries: [{ title: 'Volunteer', bullets: [] }] },
  ] })
  if (++calls === 1) return firstCall.resolve() // Wait for cancellation.
  if (calls === 2) return res.status(422).json({ detail: 'private error from old service' })
  if (calls === 3) return res.sendStatus(429)
  res.json({ overview: 'Your experience shows a focus on testing.',
    priorities: ['Show where you applied SQL.'], suggestions: [
    { id: points[0].id, category: 'shorten', feedback: 'Remove “in order” from the SQL bullet.', replacement: 'Used SQL to audit invoices.' },
    { id: points[1].id, category: 'missing_context', feedback: 'Name your documentation task.', replacement: null, localTip: true },
    { id: points[2].id, category: 'keep', feedback: '“Led weekly Python labs for 15 students” shows frequency and audience size.', replacement: null },
    { id: points[3].id, category: 'rewrite', feedback: 'Use a simpler verb for the routing table.', replacement: 'Used a routing table.' },
    { id: points[4].id, category: 'keep', feedback: 'Check the original wording.', replacement: null, localTip: true },
  ] })
})

let browser, api
try {
  const client = reviewClient({ INKMYCV_REVIEW_URL: await listen(mock), INKMYCV_REVIEW_TOKEN: token })
  api = createApi(':memory:', undefined, undefined, client)
  const url = await listen(express().use('/api', api).use(express.static(resolve(import.meta.dirname, '../client/dist'))))
  const executablePath = process.env.INKMYCV_CHROME_PATH
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', error => errors.push(error))
  const headers = { 'X-InkMyCV': '1' }
  const credentials = { email: 'demo@example.org', password: crypto.randomUUID() }
  const signup = await page.request.post(url + '/api/signup', { headers, data: credentials })
  const { account } = await signup.json()
  const save = await page.request.put(url + '/api/resume', {
    headers, data: { accountId: account.id, version: 0, draft, font: 'Inter' },
  })
  assert.ok(save.ok())
  assert.ok((await page.request.post(url + '/api/logout', { headers, data: {} })).ok())
  const guest = emptyDraft('Local Guest')
  await page.goto(url)
  await page.evaluate(draft => localStorage.setItem('folio.draft.v1', JSON.stringify(draft)), guest)
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog')
  const submissions = []
  page.on('request', request => {
    if (request.method() === 'POST' || request.method() === 'PUT') submissions.push(new URL(request.url()).pathname)
  })
  await click('Continue as guest')
  const printButton = page.getByRole('button', { name: 'Print / Save as PDF' })
  const downloadButton = page.getByRole('button', { name: 'Download PDF' })
  await printButton.waitFor()
  assert.equal(await downloadButton.count(), 0)
  await click('Review résumé with AI')
  await dialog.getByRole('heading', { name: 'Log in for AI review' }).waitFor()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await page.locator('article').getByText('Local Guest').waitFor()
  assert.deepEqual(submissions, [])
  await click('Review résumé with AI')
  await dialog.locator('input[name=email]').fill(credentials.email)
  await dialog.locator('input[name=password]').fill(credentials.password)
  await dialog.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.locator('article').getByText('Test User').waitFor()
  assert.equal(await printButton.count(), 0)
  assert.ok(await downloadButton.isEnabled())
  // Opening the new fields must not migrate, import or autosave an existing résumé.
  await click('Experience')
  assert.equal(await page.getByLabel('Location', { exact: true }).inputValue(), '')
  await click('Skills')
  await page.getByRole('group', { name: 'Optional skill categories' }).waitFor()
  assert.equal(await page.getByLabel('Skills', { exact: true }).inputValue(), 'JavaScript, SQL')
  assert.equal(await page.getByRole('button', { name: 'Copy guest résumé' }).count(), 0)
  await page.reload()
  await page.locator('article').getByText('Test User').waitFor()
  const restored = await (await page.request.get(url + '/api/session', { headers })).json()
  assert.equal(restored.version, 1)
  assert.deepEqual(restored.resume, { draft, font: 'Inter' })
  assert.deepEqual(submissions, ['/api/login'])
  assert.equal(calls, 0)
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('folio.draft.v1'))), guest)
  for (const width of [390, 1200]) {
    await page.setViewportSize({ width, height: 820 })
    assert.equal(await printButton.count(), 0)
    assert.ok(await downloadButton.isVisible())
    await click('Review résumé with AI')
    await dialog.getByText('7 sections included').waitFor()
    assert.equal(await dialog.getByRole('checkbox').count(), 0)
    await dialog.getByText('Preview what will be sent').click()
    await dialog.getByText('JavaScript, SQL').waitFor()
    assert.equal(await dialog.getByText(/me@example.com/).count(), 0)
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
    const submitted = page.waitForRequest(url + '/api/review')
    await click('Send to Groq')
    assert.deepEqual((await submitted).postDataJSON(), { accountId: account.id, version: 1, scope: 'resume' })
    if (width === 390) {
      await firstCall.promise
      await click('Stop waiting')
      await dialog.waitFor({ state: 'hidden' })
    } else {
      await dialog.getByText(/Restart the Python review service/).waitFor()
      assert.equal(await dialog.getByText(/private error/).count(), 0)
      assert.equal(calls, 2)
      await click('Send to Groq')
      await dialog.getByText(/free review limit was reached/).waitFor()
      assert.equal(calls, 3)
      await click('Send to Groq')
    }
  }
  await dialog.getByText('Show where you applied SQL.').waitFor()
  assert.equal(await dialog.getByText(/InkMyCV tip/).count(), 2)
  await dialog.getByText(/Name your documentation task/).waitFor()
  await dialog.getByText(/1 of 5 ready as written/).waitFor()
  assert.deepEqual(await dialog.locator('.review-category').allTextContents(),
    ['Shorten', 'Missing context', 'Keep as is', 'Rewrite', 'No verified edit'])
  for (const width of [390, 1200]) {
    await page.setViewportSize({ width, height: 820 })
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  }
  const items = dialog.locator('.review-item')
  assert.equal(await items.nth(2).locator('p').textContent(), 'Shows frequency and audience size.')
  assert.equal(await items.nth(2).getByRole('button').count(), 0)
  assert.equal(await items.nth(1).getByText('Accept edit').count(), 0)
  assert.equal(await dialog.getByText('Accept edit').count(), 2)
  assert.equal(await page.locator('article').getByText('Used SQL to audit invoices.').count(), 0)
  await items.nth(0).getByText('Accept edit').click()
  await dialog.getByText('Accepted', { exact: true }).waitFor()
  await items.nth(3).getByText('Dismiss', { exact: true }).click()
  await items.nth(3).getByText('Dismissed', { exact: true }).waitFor()
  await click('Done')
  await page.getByText('Saved to account').waitFor()
  await page.reload()
  await page.locator('article').getByText('Used SQL to audit invoices.').waitFor()
  for (const point of points.slice(1)) await page.locator('article').getByText(point.text).waitFor()
  assert.deepEqual(errors, [])
  console.log('Guest login, draft isolation, whole résumé, cancellation, free quota, approval, dismissal and saved reload passed.')
} finally {
  await browser?.close()
  for (const server of servers) {
    server.close()
    server.closeAllConnections()
  }
  api?.locals.db.close()
}
