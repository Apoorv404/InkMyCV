import test from 'node:test'
import assert from 'node:assert/strict'
import { fonts } from '../../shared/fonts.js'
import { loadAppearance, saveAppearance } from '../src/appearance.js'
import { emptyDraft, validDraft } from '../../shared/draft.js'
import { loadDraft, saveDraft } from '../src/draft.js'

function browser(dark = false) {
  const data = new Map()
  return {
    matchMedia: () => ({ matches: dark }),
    localStorage: {
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    },
  }
}

test('Classic, Computer Modern and Inter use distinct families for the document', () => {
  assert.match(fonts.Classic, /Georgia/)
  assert.match(fonts['Computer Modern'], /CMU Serif/)
  assert.match(fonts.Inter, /Inter Variable/)
  assert.notEqual(fonts.Classic, fonts.Inter)
})

test('professional title saves locally and remains optional on older drafts', () => {
  const store = browser()
  const draft = emptyDraft()
  draft.contact.title = 'Software Engineer'
  saveDraft(draft, store)
  assert.equal(loadDraft(store).contact.title, draft.contact.title)
  delete draft.contact.title
  assert.equal(validDraft(draft), true)
  draft.contact.title = 42
  assert.equal(validDraft(draft), false)
})

test('social icon settings round-trip without changing the link or breaking old drafts', () => {
  const store = browser()
  const draft = emptyDraft()
  assert.equal(draft.contact.showSocialIcons, true)
  const link = draft.contact.links[0]
  link.url = 'https://github.com/isha-example'
  draft.contact.showSocialIcons = false
  saveDraft(draft, store)
  const saved = loadDraft(store)
  assert.equal(saved.contact.showSocialIcons, false)
  assert.deepEqual(saved.contact.links[0], link)
  delete draft.contact.showSocialIcons
  assert.equal(validDraft(draft), true)
  draft.contact.showSocialIcons = 'false'
  assert.equal(validDraft(draft), false)
})

test('first visit follows the device theme and defaults to Inter', () => {
  assert.deepEqual(loadAppearance(browser()), { theme: 'light', font: 'Inter' })
  assert.deepEqual(loadAppearance(browser(true)), { theme: 'dark', font: 'Inter' })
})

test('theme and font choices persist independently of résumé data', () => {
  const store = browser(true)
  const draft = emptyDraft('Asha')
  saveDraft(draft, store)
  for (const font of Object.keys(fonts)) {
    const choice = { theme: 'light', font }
    assert.equal(saveAppearance(choice, store), true)
    assert.deepEqual(loadAppearance(store), choice)
    assert.deepEqual(loadDraft(store), draft)
  }
})

test('unsupported values, corrupt JSON and blocked storage fall back safely', () => {
  const store = browser()
  saveAppearance({ theme: 'dark', font: 'unknown' }, store)
  assert.deepEqual(loadAppearance(store), { theme: 'dark', font: 'Inter' })
  saveAppearance({ theme: 'unknown', font: 'Lora' }, store)
  assert.deepEqual(loadAppearance(store), { theme: 'light', font: 'Lora' })
  store.localStorage.getItem = () => '{'
  assert.equal(loadAppearance(store).font, 'Inter')
  const blocked = { get localStorage() { throw Error('blocked') } }
  assert.equal(saveAppearance({ theme: 'dark', font: 'Inter' }, blocked), false)
  assert.deepEqual(loadAppearance(blocked), { theme: 'light', font: 'Inter' })
})
