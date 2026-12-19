export class ImportError extends Error {}
const sizeError = 'This document is too large to import. Try a shorter résumé.'

export async function extractLines(file, signal) {
  if (!/\.(pdf|docx)$/i.test(file.name)) throw new ImportError('Choose a PDF or DOCX file.')
  if (!file.size || file.size > 5 * 1024 * 1024) throw new ImportError('Choose a non-empty file up to 5 MB.')
  const data = new Uint8Array(await file.arrayBuffer())
  signal.throwIfAborted()
  const raw = /\.pdf$/i.test(file.name) ? await pdfLines(data, signal) : await wordLines(data)
  const lines = raw.map(line => line.replace(/[\u0000-\u001f\s]+/g, ' ').trim()).filter(Boolean)
  if (!lines.length) throw new ImportError('No readable text found. Choose a text-based PDF or DOCX instead of a scan.')
  if (lines.length > 500 || lines.join('\n').length > 60000 || lines.some(line => line.length > 4000)) {
    throw new ImportError(sizeError)
  }
  return lines
}

function linkedText(text, url) {
  if (!url || !/^(https?:\/\/|mailto:|tel:)/i.test(url)) return text
  const address = url.replace(/^(mailto:|tel:)/i, '')
  if (/^tel:/i.test(url) && text.replace(/\D/g, '').includes(address.replace(/\D/g, ''))) return text
  if (text.includes(address) || (text && address.includes(text))) return text || address
  return text + ' ' + address
}

// Some pdfTeX documents lack a Unicode map. Decode T1 ligatures before
// extractLines removes control characters, keeping other encodings intact.
const ligatures = ['ff', 'fi', 'fl', 'ffi', 'ffl']
function pdfText(text, tex) {
  if (tex) text = text.replace(/[\x1b-\x1f]/g, c => ligatures[c.charCodeAt(0) - 0x1b])
  return text.replace(/[\ufb00-\ufb04]/g, c => ligatures[c.charCodeAt(0) - 0xfb00])
}

export function pdfPageLines(items, links, tex = false) {
  const rows = []
  const words = items.filter(i => i.str?.trim()).sort((a, b) => b.transform[5] - a.transform[5])
  if (!words.length) throw new ImportError('A page has no readable text. Remove blank pages or convert scans to text first.')
  for (const word of words) {
    const y = word.transform[5]
    if (!rows.length || rows.at(-1).y - y > 3) rows.push({ y, words: [] })
    rows.at(-1).words.push(word)
  }

  const lines = []
  let wrap, previousY
  for (const row of rows) {
    const [first] = row.words.sort((a, b) => a.transform[4] - b.transform[4])
    const left = first.transform[4]
    let text = '', right = -Infinity, valueX
    for (const word of row.words) {
      const x = word.transform[4]
      const gap = x - right
      if (text && gap > word.height * .14) {
        if (text.trimEnd().endsWith(':')) valueX = x
        text += gap > word.height * 1.6 ? ' | ' : ' '
      }
      text += pdfText(word.str, tex)
      right = x + word.width
    }
    text = text.trim().replace(/^\x88\s*/, '• ')
    for (const link of links) {
      if (row.y >= link.rect[1] - 1 && row.y <= link.rect[3] + 1) text = linkedText(text, link.url)
    }

    // A hanging indent can carry a capitalised word or a product name onto
    // the next line. Only join lines aligned with the preceding content.
    const marker = /^[•●▪◦‣➢✓★\uf0b7]|^[-–*]\s/.test(text)
    if (wrap && !marker && !text.includes('|') && previousY - row.y < first.height * 1.6 &&
        left >= wrap.min && left <= wrap.max) {
      lines[lines.length - 1] += ' ' + text
    } else {
      lines.push(text)
      if (marker) wrap = { min: left + first.height * .4, max: left + first.height * 2 }
      else if (valueX !== undefined) wrap = { min: valueX - 2, max: valueX + 2 }
      else wrap = null
    }
    previousY = row.y
  }
  return lines
}

async function pdfLines(data, signal) {
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  signal.throwIfAborted()
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdf.getDocument({ data, useWorkerFetch: false, disableFontFace: true, useWasm: false })
  const cancel = () => task.destroy()
  signal.addEventListener('abort', cancel, { once: true })
  const lines = []
  try {
    const doc = await task.promise
    if (doc.numPages > 15) throw new ImportError('Choose a PDF with up to 15 pages.')
    const { info } = await doc.getMetadata()
    const tex = /tex\b/i.test(info?.Producer) || /latex\b/i.test(info?.Creator)
    for (let n = 1; n <= doc.numPages; n++) {
      signal.throwIfAborted()
      const page = await doc.getPage(n)
      const { items } = await page.getTextContent()
      if (items.length > 30000) throw new ImportError(sizeError)
      const links = (await page.getAnnotations()).filter(a => a.url && a.rect)
      if (links.length > 200) throw new ImportError(sizeError)
      lines.push(...pdfPageLines(items, links, tex))
      page.cleanup()
    }
    return lines
  } finally {
    signal.removeEventListener('abort', cancel)
    if (!signal.aborted) await task.destroy()
  }
}

// Inflate only the document text and hyperlink metadata. Bound actual decoded
// bytes as well as declared sizes, and never render embedded HTML or media.
async function wordLines(data) {
  const { Unzip, UnzipInflate } = await import('fflate')
  let remaining = 4 * 1024 * 1024
  const parts = new Map()
  const zip = new Unzip(file => {
    if (!/^word\/(document\.xml|header\d+\.xml|_rels\/(?:document|header\d+)\.xml\.rels)$/.test(file.name)) return
    if (file.originalSize > remaining || parts.size > 30) throw new ImportError(sizeError)
    const decoder = new TextDecoder()
    let xml = ''
    file.ondata = (error, chunk, final) => {
      if (error) throw error
      remaining -= chunk.length
      if (remaining < 0) throw new ImportError(sizeError)
      xml += decoder.decode(chunk, { stream: !final })
      if (!final) return
      if (/<!DOCTYPE/i.test(xml)) throw new ImportError('Unsupported Word document.')
      const doc = new DOMParser().parseFromString(xml, 'application/xml')
      if (doc.querySelector('parsererror')) throw new ImportError('Invalid Word document.')
      parts.set(file.name, doc)
    }
    file.start()
  })
  zip.register(UnzipInflate)
  for (let i = 0; i < data.length; i += 8192) zip.push(data.subarray(i, i + 8192), i + 8192 >= data.length)
  if (!parts.has('word/document.xml')) throw new ImportError('Choose a valid DOCX file.')
  const lines = []
  const headers = [...parts.keys()].filter(name => /^word\/header\d+\.xml$/.test(name))
  for (const name of [...headers, 'word/document.xml']) {
    const rels = parts.get(name.replace('word/', 'word/_rels/') + '.rels')
    const targets = new Map([...rels?.querySelectorAll('Relationship') ?? []].map(r =>
      [r.getAttribute('Id'), r.getAttribute('Target')]))
    for (const p of parts.get(name).getElementsByTagNameNS('*', 'p')) {
      let text = ''
      for (const node of p.getElementsByTagNameNS('*', '*')) {
        if (node.localName === 't') text += node.textContent
        if (node.localName === 'tab') text += ' | '
        if (node.localName === 'br') text += '\n'
      }
      for (const link of p.getElementsByTagNameNS('*', 'hyperlink')) {
        text = linkedText(text, targets.get(link.getAttribute('r:id')))
      }
      if (text.trim() && p.getElementsByTagNameNS('*', 'numPr').length) text = '• ' + text
      lines.push(...text.split('\n'))
    }
  }
  return lines
}
