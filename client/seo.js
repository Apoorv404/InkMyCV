const descriptions = {
  '/': 'Build a resume or import a PDF or DOCX for free. Export a watermark-free PDF. Sign in for a live ATS Readiness Score and optional AI review.',
  '/privacy.html': 'Learn how InkMyCV reads PDF and DOCX files in your browser, stores drafts, handles optional AI requests and lets you delete your account.',
  '/terms.html': 'Read the terms for using InkMyCV, including resume imports, account access, ownership of your content, free exports and optional contributions.',
}

const imageAlt = 'InkMyCV free résumé builder showing a sample ATS Readiness Score of 84 and the AI review tip “Show your impact with numbers.”'

export function siteOrigin(siteUrl) {
  const url = new URL(siteUrl)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Use a public site origin without credentials, paths, queries or fragments.')
  }
  return url.origin
}

export function siteMetadata(siteUrl, verification = '') {
  const origin = siteOrigin(siteUrl)
  verification = verification.trim()
  if (verification && !/^[A-Za-z0-9_-]+$/.test(verification)) {
    throw new Error('Set GOOGLE_SITE_VERIFICATION to the content value of the Google HTML tag.')
  }
  const image = origin + '/og-image.png?v=2'
  const files = {
    'robots.txt': 'User-agent: *\nDisallow: /api/\n\nSitemap: ' + origin + '/sitemap.xml\n',
    'sitemap.xml': [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...Object.keys(descriptions).map(path => '  <url><loc>' + origin + path + '</loc></url>'),
      '</urlset>',
    ].join('\n'),
  }

  return {
    name: 'inkmycv-site-metadata',
    generateBundle() {
      for (const [fileName, source] of Object.entries(files)) {
        this.emitFile({ type: 'asset', fileName, source })
      }
    },
    configureServer(server) {
      for (const [name, content] of Object.entries(files)) {
        server.middlewares.use('/' + name, (req, res) => {
          res.setHeader('Content-Type', name.endsWith('.xml') ? 'application/xml' : 'text/plain')
          res.end(content)
        })
      }
    },
    transformIndexHtml(html, context) {
      const path = context.path === '/index.html' ? '/' : context.path
      if (!Object.hasOwn(descriptions, path)) return
      const title = html.match(/<title>(.*?)<\/title>/)[1]
      const description = descriptions[path]
      const canonical = origin + path
      const tags = [
        { tag: 'link', attrs: { rel: 'canonical', href: canonical } },
        { tag: 'meta', attrs: { name: 'description', content: description } },
        { tag: 'meta', attrs: { name: 'robots', content: 'max-image-preview:large' } },
      ]
      const social = {
        'og:type': 'website',
        'og:site_name': 'InkMyCV',
        'og:title': title,
        'og:description': description,
        'og:url': canonical,
        'og:image': image,
        'og:image:type': 'image/png',
        'og:image:width': '1200',
        'og:image:height': '630',
        'og:image:alt': imageAlt,
        'twitter:card': 'summary_large_image',
        'twitter:title': title,
        'twitter:description': description,
        'twitter:image': image,
        'twitter:image:alt': imageAlt,
      }
      for (const [key, content] of Object.entries(social)) {
        const attribute = key.startsWith('og:') ? 'property' : 'name'
        tags.push({ tag: 'meta', attrs: { [attribute]: key, content } })
      }
      if (path === '/') {
        if (verification) {
          tags.push({ tag: 'meta', attrs: { name: 'google-site-verification', content: verification } })
        }
        tags.push({
          tag: 'script', attrs: { type: 'application/ld+json' },
          children: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              { '@type': 'WebSite', name: 'InkMyCV', url: canonical },
              {
                '@type': 'WebApplication', name: 'InkMyCV', url: canonical, description, image,
                applicationCategory: 'BusinessApplication', operatingSystem: 'Any',
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
              },
            ],
          }),
        })
      }
      // Keep the original charset declaration within the first 1024 bytes.
      return tags.map(tag => ({ ...tag, injectTo: 'head' }))
    },
  }
}
