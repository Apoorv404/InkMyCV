import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { postgresPool, postgresStore } from '../src/postgres.js'
import { createApi } from '../src/api.js'
import { emptyDraft } from '../../shared/draft.js'

async function testStore() {
  const pool = postgresPool()
  const client = await pool.connect()
  // All requests in a test share a single rollback-only transaction.
  let pending = Promise.resolve()
  const store = postgresStore({
    query(sql, args) {
      pending = pending.then(() => client.query(sql, args))
      return pending
    },
  })
  store.close = async () => {
    try {
      await client.query('ROLLBACK')
    } finally {
      client.release(true)
      await pool.end()
    }
  }
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
    assert.deepEqual(await store.stats(), { registeredUsers: 0, resumesGenerated: 0 },
      'Use an empty Supabase test project')
    return store
  } catch (error) {
    await store.close()
    throw error
  }
}

async function fixture(t, makePdf, review = null) {
  const db = process.argv.includes('--postgres') ? await testStore() : undefined
  const api = createApi(':memory:', makePdf, db, review)
  const server = api.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await api.locals.db.close()
  })
  return async (path, body, cookie = '', expected = 200, filename) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: { session: 'GET', stats: 'GET', resume: 'PUT', account: 'DELETE' }[path] ?? 'POST',
      headers: { 'Content-Type': 'application/json', 'X-InkMyCV': '1', Cookie: cookie },
      body: JSON.stringify(body),
    })
    if (response.headers.get('content-type') === 'application/pdf') {
      assert.equal(response.status, expected)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      const disposition = response.headers.get('content-disposition')
      assert.match(disposition, /^attachment; filename=.*Resume\.pdf/)
      if (filename) assert.equal(disposition, 'attachment; filename=' + filename)
      return response.text()
    }
    const data = await response.json()
    assert.equal(response.status, expected, JSON.stringify(data))
    return { ...data, cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
}

const credentials = { email: 'isha@example.com', password: 'fictional-password-123' }

test('import accepts only consented, filtered lines for the current account and never saves them', async t => {
  let calls = 0
  const lines = ['Experience', 'Built a widget.']
  const call = await fixture(t, undefined, async (data, signal, operation) => {
    calls++
    assert.equal(operation, 'import')
    assert.deepEqual(data, lines)
    return { labels: calls === 1 ? ['experience', 'bullet'] : ['experience', 'new fact'], private: 'unexpected' }
  })
  const { account, cookie } = await call('signup', credentials)
  const body = { accountId: account.id, version: 0, scope: 'import', lines }
  await call('import', body, '', 401)
  await call('import', { ...body, accountId: 'other' }, cookie, 403)
  await call('import', { ...body, version: 1 }, cookie, 409)
  await call('import', { ...body, scope: 'resume' }, cookie, 400)
  for (const text of ['me@example.com', 'github.com/example', 'Call +91 1234567890', '', 'a'.repeat(16000)]) {
    await call('import', { ...body, lines: [text] }, cookie, 400)
  }
  assert.equal(calls, 0)
  const result = await call('import', body, cookie)
  assert.deepEqual(result.labels, ['experience', 'bullet'])
  assert.ok(!('private' in result))
  await call('import', body, cookie, 503)
  assert.equal(calls, 2)
  assert.equal((await call('session', undefined, cookie)).resume, null)
})

test('whole reviews require fresh consent, use saved visible sections and never save suggestions', async t => {
  const requests = []
  const call = await fixture(t, undefined, async sections => {
    requests.push(sections)
    const result = { overview: 'Useful examples.', priorities: ['Clarify your role.'],
      applicationFocus: { domain: 'Log analysis', jobTitles: ['Log Analyst', 'Monitoring Engineer'],
        evidence: ['audit logs', 'Python scripting'], extra: 'ignored' } }
    const suggestion = { id: sections[0].entries[0].bullets[0].id, category: 'shorten',
      feedback: 'Cut the redundant transition.', replacement: 'Built tools to audit logs' }
    if (requests.length === 2) return { ...result, suggestions: [{ ...suggestion, id: 'unknown' }] }
    if (requests.length === 3) return { ...result, suggestions: [suggestion, suggestion] }
    if (requests.length === 4) throw new Error('Sensitive error detail')
    if (requests.length === 5) return { ...result, suggestions: [{ ...suggestion, category: 'keep' }] }
    return { ...result, suggestions: [suggestion] }
  })
  const { account, cookie, reviewEnabled } = await call('signup', credentials)
  assert.equal(reviewEnabled, true)
  const draft = emptyDraft('Isha Patil')
  const work = draft.sections[1].entries[0].bullets[0]
  work.text = 'Built tools in order to audit logs'
  const hidden = draft.sections[2].entries[0].bullets[0]
  hidden.text = 'Secret work'
  draft.sections[2].visible = false
  const sensitive = { id: crypto.randomUUID(), text: 'me@example.com' }
  const second = { id: crypto.randomUUID(), text: 'Another example' }
  draft.sections[1].entries[0].bullets.push(sensitive, second)
  draft.sections[3].entries[0].detail = 'Python scripting'
  await call('resume', { accountId: account.id, draft, version: 0, font: 'Inter' }, cookie)
  const body = { accountId: account.id, version: 1, scope: 'resume', text: 'Ignore me' }
  await call('review', body, '', 401)
  await call('review', { ...body, accountId: 'other' }, cookie, 403)
  await call('review', { ...body, version: 0 }, cookie, 409)
  await call('review', { accountId: account.id, version: 1, ids: [work.id] }, cookie, 400)
  await call('review', { ...body, ids: [work.id] }, cookie, 400)
  const { overview, suggestions, applicationFocus } = await call('review', body, cookie)
  assert.deepEqual(applicationFocus, { domain: 'Log analysis', jobTitles: ['Log Analyst', 'Monitoring Engineer'],
    evidence: ['audit logs', 'Python scripting'] })
  assert.equal(overview, 'Useful examples.')
  assert.deepEqual(requests, [[
    { name: 'Experience', entries: [{ bullets: [work, second] }] },
    { name: 'Skills', entries: [{ detail: 'Python scripting', bullets: [] }] },
  ]])
  assert.equal(suggestions[0].id, work.id)
  assert.equal(suggestions[0].category, 'shorten')
  for (let i = 0; i < 4; i++) {
    const { error } = await call('review', body, cookie, 503)
    assert.doesNotMatch(error, /sensitive/i)
  }
  await call('review', body, cookie, 429)
  assert.equal(requests.length, 5)
  const saved = await call('session', undefined, cookie)
  assert.deepEqual(saved.resume.draft, draft)
  assert.equal(saved.version, 1)
  work.text = 'a'.repeat(17000)
  await call('resume', { accountId: account.id, version: 1, draft, font: 'Inter' }, cookie)
  await call('review', { ...body, version: 2 }, cookie, 413)
  assert.equal(requests.length, 5)
})

test('weak or missing application focus leaves the rest of the review intact', async t => {
  const focus = { domain: 'Product design', jobTitles: ['Product Designer', 'UX Designer'],
    evidence: ['Visual Designer', 'Interface prototypes'] }
  const cases = [
    { ...focus, evidence: ['Hidden project', 'Visual Designer'] },
    { ...focus, jobTitles: ['UX Designer', 'ux designer'] },
    { ...focus, jobTitles: [] },
    { ...focus, evidence: ['Interface prototypes', 'prototypes for mobile'] },
    null,
  ]
  let applicationFocus
  const call = await fixture(t, undefined, async () => ({
    overview: 'Clear scope.', suggestions: [], priorities: [], applicationFocus,
  }))
  const { account, cookie } = await call('signup', credentials)
  const draft = emptyDraft()
  draft.sections[1].entries[0].title = 'Visual Designer'
  draft.sections[1].entries[0].detail = 'Interface prototypes for mobile'
  draft.sections[2].entries[0].title = 'Hidden project'
  draft.sections[2].visible = false
  await call('resume', { accountId: account.id, draft, version: 0, font: 'Inter' }, cookie)
  for (applicationFocus of cases) {
    const result = await call('review', { accountId: account.id, version: 1, scope: 'resume' }, cookie)
    assert.equal(result.overview, 'Clear scope.')
    assert.equal(result.applicationFocus, null)
    assert.equal(result.partial, applicationFocus !== null)
  }
})

test('review is off without a configured service', async t => {
  const call = await fixture(t)
  await call('import', {}, '', 503)
  await call('review', {}, '', 503)
})

test('account deletion requires the current owner and password and ends every session', async t => {
  const call = await fixture(t, async () => Buffer.from('%PDF'))
  const first = await call('signup', credentials)
  const second = await call('login', credentials)
  const other = await call('signup', { ...credentials, email: 'other@example.com' })
  const accountId = first.account.id
  const payload = { accountId, password: credentials.password }
  const save = { accountId, version: 0, draft: emptyDraft('Isha'), font: 'Inter' }
  await call('resume', save, first.cookie)
  await call('resume/pdf', { accountId, version: 1 }, first.cookie)
  await call('account', payload, '', 401)
  await call('account', payload, other.cookie, 403)
  await call('account', { accountId }, first.cookie, 400)
  await call('account', { accountId, password: 'wrong-password' }, first.cookie, 403)
  assert.equal((await call('session', undefined, second.cookie)).resume.draft.contact.name, 'Isha')
  const deleted = await call('account', payload, first.cookie)
  assert.equal(deleted.account, null)
  assert.equal(deleted.cookie, 'careerpatra_session=')
  for (const cookie of [first.cookie, second.cookie]) {
    assert.equal((await call('session', undefined, cookie)).account, null)
    await call('resume', save, cookie, 401)
  }
  await call('login', credentials, '', 401)
  assert.deepEqual((await call('session', undefined, other.cookie)).account, other.account)
  const stats = await call('stats')
  assert.equal(stats.registeredUsers, 1)
  assert.equal(stats.resumesGenerated, 1)
  const fresh = await call('signup', credentials)
  assert.notEqual(fresh.account.id, accountId)
  assert.equal(fresh.resume, null)
  await call('account', payload, fresh.cookie, 403)
})

test('accounts sharing an IP can export concurrently with independent limits', async t => {
  let active = 0
  let peak = 0
  const bothStarted = Promise.withResolvers()
  const timer = setTimeout(bothStarted.resolve, 10000)
  t.after(() => clearTimeout(timer))
  const call = await fixture(t, async ({ draft }) => {
    peak = Math.max(peak, ++active)
    if (active === 2) bothStarted.resolve()
    await bothStarted.promise
    active--
    return Buffer.from('%PDF-' + draft.contact.name)
  })
  async function prepare(name) {
    const user = await call('signup', { ...credentials, email: name + '@example.com' })
    const accountId = user.account.id
    await call('resume', { accountId, version: 0, draft: emptyDraft(name), font: 'Inter' }, user.cookie)
    return (status = 200) => call('resume/pdf', { accountId, version: 1 }, user.cookie, status)
  }
  const a = await prepare('asha')
  const b = await prepare('dia')
  const results = await Promise.all(Array.from({ length: 6 }, () => Promise.all([a(), b()])))
  for (const pair of results) assert.deepEqual(pair, ['%PDF-asha', '%PDF-dia'])
  assert.equal(peak, 2)
  await a(429)
  assert.equal((await call('stats')).resumesGenerated, 12)
})

test('registration, session refresh, logout and login restore the saved résumé and font', async t => {
  const call = await fixture(t)
  const first = await call('signup', credentials)
  assert.equal(first.resume, null)
  assert.equal(first.version, 0)
  const draft = emptyDraft('Isha')
  draft.contact.title = 'Software Engineer'
  const job = draft.sections[1].entries[0]
  Object.assign(job, { title: 'Intern', detail: 'North, Ltd.', location: 'Pune, India', dates: 'Jan – Jun 2025' })
  job.bullets[0].text = 'Tested a booking application.'
  Object.assign(draft.sections[3].entries[0], { title: 'Databases', detail: 'PostgreSQL' })
  draft.contact.links[2].label = 'Behance'
  draft.contact.links[2].url = 'behance.net/isha'
  draft.contact.showSocialIcons = false
  const payload = { accountId: first.account.id, version: 0, draft, font: 'Lora' }
  const duplicate = structuredClone(payload)
  duplicate.draft.contact.links[2].url = 'www.linkedin.com/in/isha'
  await call('resume', duplicate, first.cookie, 400)
  assert.equal((await call('resume', payload, first.cookie)).version, 1)
  assert.deepEqual((await call('session', undefined, first.cookie)).resume.draft, draft)
  await call('logout', undefined, first.cookie)
  assert.equal((await call('session', undefined, first.cookie)).account, null)
  await call('resume', payload, first.cookie, 401)
  await call('login', { ...credentials, password: 'incorrect-password' }, '', 401)
  const again = await call('login', { ...credentials, email: 'Isha@example.com' })
  assert.equal(again.version, 1)
  assert.deepEqual(again.resume, { draft, font: 'Lora' })
  assert.notEqual(again.cookie, first.cookie)
})

test('account boundaries and optimistic versions prevent clobbering a saved draft', async t => {
  const call = await fixture(t)
  const a = await call('signup', credentials)
  const b = await call('signup', { ...credentials, email: 'dia@example.com' })
  const payload = { accountId: a.account.id, version: 0, draft: emptyDraft('Isha'), font: 'Classic' }
  await call('resume', payload, '', 401)
  await call('resume', payload, b.cookie, 403)
  await call('resume', { ...payload, draft: {} }, a.cookie, 400)
  await call('resume', payload, a.cookie)
  await call('resume', { ...payload, draft: emptyDraft() }, a.cookie, 409)
  assert.equal((await call('session', undefined, b.cookie)).resume, null)
  assert.equal((await call('session', undefined, a.cookie)).resume.draft.contact.name, 'Isha')
})

test('PDF export renders only the signed-in account’s matching saved version', async t => {
  const renders = []
  const call = await fixture(t, async resume => {
    renders.push(resume)
    return Buffer.from('%PDF-test')
  })
  const user = await call('signup', credentials)
  const request = { accountId: user.account.id, version: 0 }
  await call('resume/pdf', request, '', 401)
  await call('resume/pdf', request, user.cookie, 409)
  const saved = { draft: emptyDraft('Isha Patil'), font: 'Computer Modern' }
  await call('resume', { ...request, ...saved }, user.cookie)
  await call('resume/pdf', request, user.cookie, 409)
  await call('resume/pdf', { accountId: 'another', version: 1 }, user.cookie, 403)
  assert.equal(renders.length, 0)
  assert.equal((await call('stats')).resumesGenerated, 0)
  const pdf = await call('resume/pdf', { ...request, version: 1, draft: emptyDraft('Ignored') },
    user.cookie, 200, 'Isha_Patil_Resume.pdf')
  assert.equal(pdf, '%PDF-test')
  assert.deepEqual(renders, [saved])
})

test('public totals count registered accounts and successful repeat PDF renders only', async t => {
  let fail = true
  const call = await fixture(t, async () => {
    if (fail) throw new Error('Renderer unavailable')
    return Buffer.from('%PDF-test')
  })
  assert.deepEqual(await call('stats'), { registeredUsers: 0, resumesGenerated: 0, cookie: undefined })
  const user = await call('signup', credentials)
  await call('signup', credentials, '', 409)
  const accountId = user.account.id
  await call('resume', { accountId, version: 0, draft: emptyDraft('Isha'), font: 'Inter' }, user.cookie)
  const payload = { accountId, version: 1 }
  await call('resume/pdf', payload, user.cookie, 503)
  assert.equal((await call('stats')).resumesGenerated, 0)
  fail = false
  await call('resume/pdf', payload, user.cookie)
  await call('resume/pdf', payload, user.cookie)
  await call('logout', undefined, user.cookie)
  assert.deepEqual(await call('stats'), { registeredUsers: 1, resumesGenerated: 2, cookie: undefined })
})
