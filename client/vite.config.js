import { defineConfig, loadEnv, runnerImport } from 'vite'
import react from '@vitejs/plugin-react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { siteMetadata, siteOrigin } from './seo.js'

// Keep cookies on the page origin while Express runs independently.
const proxy = { '/api': 'http://127.0.0.1:' + (process.env.PORT || 3000) }

// Render the same anonymous landing page before Vite resolves images and scripts.
function landingHtml(appOrigin, mode) {
  return {
    name: 'inkmycv-landing-html',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      async handler(html, { path }) {
        if (path !== '/index.html') return
        const { module: { default: Landing, Brand, ThemeToggle } } = await runnerImport('/src/Landing.jsx', {
          mode, esbuild: { jsx: 'automatic' },
        })
        const markup = renderToStaticMarkup(createElement(Landing, { appOrigin, pending: !appOrigin },
          createElement(Brand), createElement(ThemeToggle)))
        if (appOrigin) {
          html = html.replace('/src/main.jsx', '/src/public.jsx')
            .replace('<title>InkMyCV</title>', '<title>Free Resume Builder with PDF Export | InkMyCV</title>')
        }
        return html.replace('<!-- landing -->', () => markup)
      },
    },
  }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, import.meta.dirname, ['VITE_', 'RENDER_EXTERNAL_URL', 'GOOGLE_SITE_VERIFICATION'])
  const local = command === 'serve' ? 'http://localhost:5173' : 'http://127.0.0.1:' + (process.env.PORT || 3000)
  const publicOnly = mode === 'public'
  const site = env.VITE_SITE_URL || env.RENDER_EXTERNAL_URL
  if (publicOnly && !site) throw new Error('Set VITE_SITE_URL to the public site origin.')
  const appOrigin = publicOnly ? siteOrigin(env.VITE_APP_URL || 'https://inkmycv.onrender.com') : undefined
  if (publicOnly && siteOrigin(site) === appOrigin) throw new Error('Use a separate public site and editor origin.')
  const input = ['index.html', 'privacy.html', 'terms.html']
  if (!publicOnly) input.push('pdf.html')
  return {
    plugins: [react(), landingHtml(appOrigin, mode), siteMetadata(site || local, env.GOOGLE_SITE_VERIFICATION)],
    define: { __APP_ORIGIN__: JSON.stringify(appOrigin || '') },
    build: { outDir: publicOnly ? 'dist-public' : 'dist', rollupOptions: { input } },
    server: {
      proxy,
      fs: {
        allow: ['.', '../shared', '../node_modules'],
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.data/**', '**/*.sqlite*'],
      },
    },
    preview: { proxy },
  }
})
