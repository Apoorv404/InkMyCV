import { useEffect, useRef, useState } from 'react'
import { ChevronRight, FileText, FileUp, List, Sparkles, X } from 'lucide-react'
import { validImportLines, validLabels } from '../../shared/import'
import { validDraft } from '../../shared/draft'
import { request } from './account'
import { visibleSections } from './draft'
import { extractLines, ImportError } from './importFile'
import { buildImport, prepareImport } from './importDraft'
import ResumeDocument from './ResumeDocument'
import './import.css'

function backup(draft, font) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify({ draft, font }, null, 2)], { type: 'application/json' }))
  link.download = 'InkMyCV-backup.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

function Preview({ draft }) {
  const { contact } = draft
  const sections = visibleSections(draft)
  return <div className="import-preview">
    <div>
      <strong>{contact.name || 'Name not detected'}</strong>
      <div>{[contact.title, contact.location, contact.email, contact.phone].filter(Boolean).join(' · ')}</div>
      {contact.links.map(link => <div key={link.id}>{link.label} · {link.url}</div>)}
    </div>
    {sections.map(({ id, name, entries }) =>
      <details key={id} open={name === 'Other information'}>
        <summary><ChevronRight />{name}<span>{entries.length}</span></summary>
        {entries.map(item => <div key={item.id}>
          <strong>{item.title}</strong>
          <div>{[item.detail, item.fieldOfStudy, item.location, item.dates,
            [item.startDate, item.graduationDate].filter(Boolean).join(' – '),
            item.score && item.scoreType + ' ' + item.score, item.url].filter(Boolean).join(' · ')}</div>
          {item.bullets.length > 0 && <ul>{item.bullets.map(b => <li key={b.id}>{b.text}</li>)}</ul>}
        </div>)}
      </details>)}
  </div>
}

function Organise({ candidates, accountId, version, onResult, cancel }) {
  const [selected, setSelected] = useState(candidates)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const controller = useRef(null)
  useEffect(() => () => controller.current?.abort(), [])
  const lines = selected.map(row => row.text)
  const valid = validImportLines(lines)

  async function send() {
    if (pending || !valid) return
    setPending(true)
    setError('')
    controller.current = new AbortController()
    const { signal } = controller.current
    try {
      const { labels } = await request('import', 'POST', { accountId, version, scope: 'import', lines },
        AbortSignal.any([signal, AbortSignal.timeout(40000)]))
      if (!validLabels(labels, lines)) throw new Error()
      if (!signal.aborted) onResult(new Map(selected.map(({ index }, i) => [index, labels[i]])))
    } catch (err) {
      if (!signal.aborted) {
        setPending(false)
        setError(err.status ? err.message : 'AI help is unavailable. You can still use the local result.')
      }
    }
  }

  return <>
    <p>Groq labels selected lines to help group entries and bullets. We skip the detected header and lines with detected contact details or links. Untick any other private lines. They stay in your import and won’t go to Groq. <a href="/privacy.html#importing" target="_blank" rel="noopener">Privacy policy</a></p>
    <div className="import-lines">
      {candidates.map(row => <label key={row.index}>
        <input type="checkbox" checked={selected.includes(row)} disabled={pending}
          onChange={e => setSelected(e.target.checked ? candidates.filter(r => r === row || selected.includes(r))
            : selected.filter(r => r !== row))} />
        {row.text}
      </label>)}
    </div>
    {!valid && <p>Select 1–180 lines totalling up to 16,000 characters, including formatting.</p>}
    {error && <p role="alert">{error}</p>}
    {pending && <p role="status">Organising lines… Stopping cannot retract text already sent.</p>}
    <div className="import-actions">
      <button onClick={cancel}>{pending ? 'Stop waiting' : 'Back'}</button>
      <button className="primary" disabled={!valid || pending} onClick={send}>Send to Groq</button>
    </div>
  </>
}

export default function ImportDialog({ current, font, replacing, account, version, allowAI, apply, close }) {
  const dialog = useRef(null)
  const input = useRef(null)
  const [controller] = useState(() => new AbortController())
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const [organising, setOrganising] = useState(false)
  const [useAI, setUseAI] = useState(false)
  const [layout, setLayout] = useState(false)
  useEffect(() => {
    dialog.current.showModal()
    return () => controller.abort()
  }, [controller])

  async function read(file) {
    if (!file || reading) return
    setReading(true)
    setError('')
    setConfirm(false)
    try {
      const lines = await extractLines(file, controller.signal)
      if (controller.signal.aborted) return
      const source = prepareImport(lines)
      source.contact.showSocialIcons = current.contact.showSocialIcons ?? true
      const local = buildImport(source)
      setResult({ source, local, lines, name: file.name })
      setUseAI(false)
    } catch (err) {
      if (!controller.signal.aborted) setError(err.name === 'PasswordException' ? 'Unlock the PDF and try again.'
        : err instanceof ImportError ? err.message : 'Could not read this file. Choose a valid PDF or DOCX.')
    } finally {
      if (!controller.signal.aborted) setReading(false)
    }
  }

  function showAI(value) {
    setOrganising(value)
    dialog.current.scrollTop = 0
  }
  const draft = useAI ? result.assisted : result?.local
  const valid = draft && validDraft(draft) && new Blob([JSON.stringify(draft)]).size < 510 * 1024
  return <dialog className="auth import-dialog" data-layout={layout && !organising} ref={dialog} onCancel={close} aria-labelledby="import-title">
    <button className="tool close" aria-label="Close import" onClick={close}><X /></button>
    <h2 id="import-title">{organising ? 'Check what you’ll send' : result ? 'Review import' : 'Import résumé'}</h2>
    {organising ? <Organise candidates={result.source.candidates} accountId={account.id} version={version}
      cancel={() => showAI(false)} onResult={hints => {
        setResult({ ...result, assisted: buildImport(result.source, hints) })
        setUseAI(true)
        showAI(false)
      }} /> : !result ? <>
      <p>We’ll put your text into InkMyCV’s layout. Review the entries and preview the page before saving.</p>
      <input hidden type="file" ref={input} accept=".pdf,.docx" aria-label="Résumé file"
        onChange={e => { read(e.target.files[0]); e.target.value = '' }} />
      <button className="import-drop" disabled={reading} onClick={() => input.current.click()}
        onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); read(e.dataTransfer.files[0]) }}>
        <FileUp />{reading ? 'Reading file…' : 'Choose a file or drop it here'}
        <span>PDF or DOCX · Up to 5 MB</span>
      </button>
      <p>PDFs can have up to 15 pages. Each page needs selectable text. Remove blank pages and convert scans to text first.</p>
      {error && <p role="alert">{error}</p>}
      <p>Your file stays on this device. {account ? 'Confirming the import saves the result to your account.' : 'Guest imports stay in this browser.'}</p>
    </> : <>
      <p>{result.name} · Expand each section to check dates, links and bullets. Compare the layout with your original before importing.</p>
      {result.assisted ? <div className="import-modes">
        <button aria-pressed={!useAI} onClick={() => setUseAI(false)}>Local</button>
        <button aria-pressed={useAI} onClick={() => setUseAI(true)}>AI-assisted</button>
      </div> : allowAI && result.source.candidates.length > 0 &&
        <button className="link" onClick={() => showAI(true)}><Sparkles />Organise with AI (optional)</button>}
      {result.source.unstructured &&
        <p>We couldn’t find section headings. Check Other information or try a file with headings such as Education and Experience.</p>}
      <div className="import-modes" role="group" aria-label="Import preview">
        <button aria-pressed={!layout} onClick={() => setLayout(false)}><List />Entries</button>
        <button aria-pressed={layout} onClick={() => setLayout(true)}><FileText />Preview layout</button>
      </div>
      {layout ? <div className="import-paper">
        <div className="sheet"><ResumeDocument draft={draft} font={font} /></div>
      </div> : <Preview draft={draft} />}
      <details className="import-original">
        <summary>Compare extracted text</summary>
        <pre>{result.lines.join('\n')}</pre>
      </details>
      {!valid && <p role="alert">This résumé is too large to save. Choose a shorter file.</p>}
      {replacing && <div className="import-replace">
        <button className="link" onClick={() => backup(current, font)}>Download current data (JSON)</button>
        <p>Keep this copy private. You can use it for reference, but InkMyCV can’t restore a résumé from JSON.</p>
        <label><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} />
          Replace my current {account ? 'account' : 'guest'} résumé, including hidden sections.</label>
      </div>}
      <div className="import-actions">
        <button onClick={close}>Cancel</button>
        <button className="primary" onClick={() => apply(draft)} disabled={!valid || (replacing && !confirm)}>
          {replacing ? 'Replace résumé' : 'Import & edit'}
        </button>
      </div>
    </>}
  </dialog>
}
