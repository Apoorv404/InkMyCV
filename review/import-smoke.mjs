// Run after npm run build. No real files, accounts or provider requests.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import express from 'express'
import { chromium } from 'playwright-core'
import { strToU8, zipSync } from 'fflate'
import { createApi } from '../server/src/api.js'
import { reviewClient } from '../server/src/review.js'

const servers = []
async function listen(app) {
  const server = app.listen(0, '127.0.0.1')
  servers.push(server)
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}

const token = crypto.randomUUID()
const mock = express()
const calls = []
const waiting = Promise.withResolvers()
mock.post('/import', express.json(), (req, res) => {
  calls.push(req.body)
  if (calls.length === 1) return res.sendStatus(429)
  if (calls.length === 2) return waiting.resolve() // Wait for cancellation.
  res.json({ labels: ['experience', 'position', 'organisation', 'bullet'] })
})
const lines = ['Tara Example', 'tara@example.com', 'Experience', 'Data Associate', 'School Labs',
  'Mapped school enrolment', 'Private line', 'See https://example.com', 'Email tara@example.com']
const xml = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
  lines.map(text => '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p>').join('') + '</w:body></w:document>'
const word = { name: 'example.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  buffer: Buffer.from(zipSync({ 'word/document.xml': strToU8(xml) })) }
let browser, api
try {
  const service = reviewClient({ INKMYCV_REVIEW_URL: await listen(mock), INKMYCV_REVIEW_TOKEN: token })
  api = createApi(':memory:', undefined, undefined, service)
  const url = await listen(express().use('/api', api).use(express.static(resolve(import.meta.dirname, '../client/dist'))))
  const executablePath = process.env.INKMYCV_CHROME_PATH
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } })
  const errors = [], writes = []
  page.setDefaultTimeout(9000)
  page.on('pageerror', e => errors.push(e))
  page.on('request', r => { if (r.method() !== 'GET') writes.push(new URL(r.url()).pathname) })
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog')
  const choose = async file => {
    await dialog.locator('input[type=file]').setInputFiles(file)
    await dialog.getByText('Review import').or(dialog.getByRole('alert')).waitFor()
    assert.equal(await dialog.getByRole('alert').count(), 0, await dialog.innerText())
    assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth))
  }
  await page.setContent('<div>Anika Example</div><div>anika@example.org</div><div>Skills</div><div>Languages: Python, SQL</div>')
  const pdf = { name: 'guest.pdf', mimeType: 'application/pdf', buffer: await page.pdf() }
  await page.goto(url)
  await click('Import résumé from PDF or DOCX')
  await choose(pdf)
  await dialog.getByText('Anika Example', { exact: true }).waitFor()
  assert.equal(await dialog.getByText(/Organise with AI/).count(), 0)
  await click('Preview layout')
  await dialog.locator('article .skills').getByText('Python, SQL').waitFor()
  assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth))
  assert.equal(await page.evaluate(() => localStorage.getItem('folio.draft.v1')), null)
  await click('Entries')
  await click('Import & edit')
  await page.locator('article').getByText('Python, SQL').waitFor()
  await click('Import résumé')
  await choose(word)
  assert.ok(await dialog.getByRole('button', { name: 'Replace résumé' }).isDisabled())
  await click('Cancel')
  await page.reload()
  await page.locator('article').getByText('Anika Example').waitFor()
  const fontPicker = page.getByLabel('Résumé font')
  assert.equal(await fontPicker.inputValue(), 'Inter')
  assert.deepEqual(await fontPicker.locator('optgroup').evaluateAll(groups =>
    groups.map(group => [group.label, ...Array.from(group.children, option => option.value)])), [
    ['Recommended', 'Computer Modern', 'Classic', 'Roboto Slab'],
    ['Other fonts', 'Inter', 'Lora', 'Source Sans 3'],
  ])
  // Print and re-import to catch non-searchable small caps in the PDF.
  await fontPicker.selectOption('Computer Modern')
  await page.evaluate(() => document.fonts.ready)
  const printed = await page.pdf({ preferCSSPageSize: true })
  assert.match(printed.toString('latin1'), /CMUSerif-Roman/)
  await click('Import résumé')
  await choose({ ...pdf, buffer: printed })
  await dialog.getByText('ANIKA EXAMPLE', { exact: true }).waitFor()
  await click('Cancel')
  assert.deepEqual(writes, [])

  const headers = { 'X-InkMyCV': '1' }
  const signup = await page.request.post(url + '/api/signup', {
    headers, data: { email: 'test@example.org', password: crypto.randomUUID() },
  })
  assert.ok(signup.ok())
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.reload()
  await click('Import résumé')
  await choose(word)
  assert.deepEqual(writes, [])
  const assist = async () => {
    await click('Organise with AI (optional)')
    await dialog.getByLabel('Private line').uncheck()
    assert.doesNotMatch(await dialog.innerText(), /Tara|example\.com/)
    await click('Send to Groq')
  }
  await assist()
  await dialog.getByRole('alert').filter({ hasText: /free limit/ }).waitFor()
  assert.equal(calls.length, 1)
  await click('Back')
  await assist()
  await Promise.race([waiting.promise, dialog.getByRole('alert').waitFor()])
  await click('Stop waiting')
  await assist()
  await click('Local')
  await click('AI-assisted')
  assert.deepEqual(calls, Array(3).fill({ lines: lines.slice(2, 6) }))
  assert.deepEqual(writes, Array(3).fill('/api/import'))
  await click('Import & edit')
  await page.getByText('Saved to account').waitFor()
  await page.reload()
  await page.locator('article li').getByText('Mapped school enrolment').waitFor()
  await page.locator('article').getByText('Tara Example').waitFor()
  await click('Import résumé')
  await choose(pdf)
  assert.ok(await dialog.getByRole('button', { name: 'Replace résumé' }).isDisabled())
  const backup = page.waitForEvent('download')
  await click('Download current data (JSON)')
  assert.equal((await backup).suggestedFilename(), 'InkMyCV-backup.json')
  await dialog.getByRole('checkbox').check()
  assert.ok(await dialog.getByRole('button', { name: 'Replace résumé' }).isEnabled())
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(writes.filter(path => path === '/api/resume').length, 1)
  assert.deepEqual(errors, [])
  console.log('Guest PDF, DOCX, replacement guard, consent, quota, cancellation and account restore passed.')
} finally {
  await browser?.close()
  for (const server of servers) server.close()
  await api?.locals.db.close()
}
