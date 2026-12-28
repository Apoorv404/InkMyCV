// Run after both builds. Serve the generated files entirely inside the test browser.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const site = resolve(import.meta.dirname, '../client/dist-public')
const app = resolve(import.meta.dirname, '../client/dist')
const read = name => readFileSync(resolve(site, name), 'utf8')
const home = read('index.html')
const origin = new URL(home.match(/rel="canonical" href="([^"]+)"/)[1]).origin
const editor = new URL(home.match(/href="([^"]+\/#builder)"/)[1]).origin
assert.notEqual(origin, editor)
assert.equal(existsSync(resolve(site, 'pdf.html')), false)
assert.ok(read('robots.txt').includes('Sitemap: ' + origin + '/sitemap.xml'))
assert.deepEqual([...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]),
  ['/', '/privacy.html', '/terms.html'].map(path => origin + path))
assert.match(home, /<h1>.*résumé/)
assert.match(home, /Watermark-free PDFs/)
assert.match(readFileSync(resolve(app, 'index.html'), 'utf8'), /Watermark-free PDFs/)

const executablePath = process.env.INKMYCV_CHROME_PATH
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: 'light' })
  context.setDefaultTimeout(6000)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const wakeUrl = editor + '/healthz'
  let wakeCount = 0
  const coldStart = Promise.withResolvers()
  let allowEditor = false
  let offline = false
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.href === wakeUrl) {
      wakeCount++
      if (wakeCount === 1) {
        await coldStart.promise
        return route.abort()
      }
      return route.fulfill({ body: 'OK' })
    }
    const isApp = allowEditor && url.origin === editor
    if (isApp && offline && url.pathname.startsWith('/api/')) return route.abort()
    if (isApp && url.pathname === '/api/session') return route.fulfill({ json: { account: null } })
    if (isApp && url.pathname === '/api/stats') return route.fulfill({ json: { registeredUsers: 0, resumesGenerated: 0 } })
    const path = resolve(isApp ? app : site, url.pathname === '/' ? 'index.html' : url.pathname.slice(1))
    if ((!isApp && url.origin !== origin) || !existsSync(path)) {
      errors.push(url.href)
      return route.abort()
    }
    return route.fulfill({ path })
  })
  await page.route('**/*.js', route => route.abort())
  await page.goto(origin)
  assert.equal(await page.locator('h1').count(), 1)
  assert.equal(await page.locator('a.app-link').count(), 5)
  await page.unroute('**/*.js')
  // Keep the first wake request pending while the visitor uses the homepage.
  const [wake] = await Promise.all([page.waitForRequest(wakeUrl), page.goto(origin)])
  assert.equal(wake.method(), 'GET')
  assert.equal(wake.postData(), null)
  assert.equal(await wake.headerValue('referer'), null)
  assert.equal(await wake.headerValue('cookie'), null)
  const theme = page.getByRole('button', { name: 'Dark mode' })
  await theme.click()
  assert.equal(await theme.getAttribute('aria-pressed'), 'true')
  assert.equal(wakeCount, 1)
  const failed = page.waitForEvent('requestfailed', request => request.url() === wakeUrl)
  coldStart.resolve()
  await failed
  await theme.click()
  assert.equal(await theme.getAttribute('aria-pressed'), 'false')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  allowEditor = true
  for (const [intent, heading] of [
    ['login', 'Welcome back'], ['signup', 'Create your account'],
    ['builder', 'Resume editor'], ['import', 'Import résumé'],
  ]) {
    await page.goto(origin)
    await page.locator('a[href$="#' + intent + '"]').first().click()
    await page.getByRole('heading', { name: heading, exact: true }).waitFor()
    assert.equal(new URL(page.url()).origin, editor)
  }
  offline = true
  await page.goto(editor)
  await page.getByRole('button', { name: 'Retry', exact: true }).waitFor()
  assert.ok(await page.getByText('Watermark-free PDFs').isVisible())
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await page.getByRole('heading', { name: 'Resume editor' }).waitFor()
  assert.equal(wakeCount, 5) // One per public visit, none from the editor.
  assert.deepEqual(errors, [])
  console.log('Public HTML, crawl files, background wake, mobile layout and editor links passed.')
} finally {
  await browser.close()
}
