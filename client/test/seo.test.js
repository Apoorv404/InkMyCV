import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { siteMetadata } from '../seo.js'

const origin = 'https://inkmycv.example'
const site = siteMetadata(origin + '/')
const read = path => readFileSync(new URL('../' + path, import.meta.url))

test('Google ownership verification uses only a configured token on the homepage', () => {
  const verified = siteMetadata(origin, '  public-token_123  ')
  const verification = (plugin, path) => plugin.transformIndexHtml('<title>InkMyCV</title>', { path })
    .filter(({ attrs }) => attrs.name === 'google-site-verification')
  for (const path of ['/', '/index.html']) {
    assert.deepEqual(verification(verified, path), [{
      tag: 'meta', attrs: { name: 'google-site-verification', content: 'public-token_123' }, injectTo: 'head',
    }])
    assert.deepEqual(verification(site, path), [])
  }
  assert.deepEqual(verification(verified, '/terms.html'), [])
  assert.deepEqual(verification(verified, '/privacy.html'), [])
  assert.throws(() => siteMetadata(origin, '<meta name="google-site-verification" content="token">'),
    /GOOGLE_SITE_VERIFICATION/)
})

test('public pages have unique descriptions and share the branded preview', () => {
  const descriptions = new Set()
  for (const path of ['/', '/privacy.html', '/terms.html']) {
    const html = read(path === '/' ? 'index.html' : path.slice(1)).toString()
    const tags = site.transformIndexHtml(html, { path })
    const meta = key => tags.find(({ attrs }) => (attrs.name || attrs.property) === key).attrs.content
    assert.equal(meta('og:site_name'), 'InkMyCV')
    assert.match(meta('og:title'), /InkMyCV/)
    assert.match(html, /href="\/inkmycv\.svg"/)
    descriptions.add(meta('description'))
    assert.equal(tags.find(t => t.attrs.rel === 'canonical').attrs.href, origin + path)
    assert.equal(meta('og:url'), origin + path)
    const image = new URL(meta('og:image'))
    assert.equal(image.origin, origin)
    assert.equal(image.pathname, '/og-image.png')
    assert.equal(meta('twitter:image'), meta('og:image'))
    assert.equal(meta('twitter:image:alt'), meta('og:image:alt'))
    const png = read('public/og-image.png')
    assert.equal(png.readUInt32BE(16), Number(meta('og:image:width')))
    assert.equal(png.readUInt32BE(20), Number(meta('og:image:height')))
    if (path === '/') {
      assert.equal(meta('og:title'), 'InkMyCV')
      assert.match(meta('description'), /import.*PDF.*DOCX/i)
      assert.match(meta('og:description'), /Sign in.*ATS Readiness Score.*optional AI review/i)
      assert.equal(meta('twitter:title'), meta('og:title'))
      assert.equal(meta('twitter:description'), meta('og:description'))
      const schema = JSON.parse(tags.find(t => t.attrs.type === 'application/ld+json').children)
      assert.equal(schema['@graph'][1].url, origin + '/')
      assert.equal(schema['@graph'][1].description, meta('og:description'))
      assert.equal(schema['@graph'][1].image, meta('og:image'))
    }
  }
  assert.equal(descriptions.size, 3)
})

test('the sitemap includes only public pages and the PDF renderer stays unindexed', () => {
  const files = {}
  site.generateBundle.call({ emitFile({ fileName, source }) { files[fileName] = source } })
  assert.ok(files['robots.txt'].includes('Sitemap: ' + origin + '/sitemap.xml'))
  const links = [...files['sitemap.xml'].matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1])
  assert.deepEqual(links, ['/', '/privacy.html', '/terms.html'].map(path => origin + path))
  const pdf = read('pdf.html').toString()
  assert.match(pdf, /name="robots" content="noindex/)
  assert.equal(site.transformIndexHtml(pdf, { path: '/pdf.html' }), undefined)
})
