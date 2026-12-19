import { useEffect, useState } from 'react'
import { CheckCheck, CloudCheck, Download, FileUp, House, Printer } from 'lucide-react'
import { defaultFont } from '../../shared/fonts.js'
import { emptyDraft } from '../../shared/draft.js'
import { resumeFilename } from '../../shared/resumeFilename.js'
import { saveDraft } from './draft'
import { savedGuestDraft } from './sample'
import { autosave, request } from './account'
import AccountMenu from './AccountMenu'
import Editor from './Editor'
import Preview from './Preview'
import { ReviewButton, SupportButton } from './Upcoming'
import ReviewDialog from './ReviewDialog'
import ImportDialog from './ImportDialog'

export default function Workspace({ user, appearance, updateAppearance, children, openAuth, leaving, onLogout, onHome, onDelete, startImport }) {
  const { account, resume, version } = user
  // Only an explicitly empty account can copy a guest draft.
  const emptyAccount = account && version === 0 && resume === null
  const [guest] = useState(() => !account || emptyAccount ? savedGuestDraft() : null)
  const [draft, setDraft] = useState(() => {
    if (!account) return guest ?? emptyDraft()
    return emptyAccount ? emptyDraft() : resume.draft
  })
  const [font, setFont] = useState(() => {
    if (!account) return appearance.font
    return emptyAccount ? defaultFont : resume.font
  })
  const [offerImport, setOfferImport] = useState(Boolean(emptyAccount && guest))
  const [status, setStatus] = useState(resume ? 'saved' : 'ready')
  const [error, setError] = useState(null)
  const [download, setDownload] = useState(null)
  const [reviewing, setReviewing] = useState(false)
  const [importing, setImporting] = useState(startImport)
  const downloading = Boolean(download)
  const [queue] = useState(() => account && autosave(account.id, version, (state, failure) => {
    setStatus(state)
    setError(failure)
  }))

  useEffect(() => {
    if (!queue) return
    function guard(event) {
      if (!queue.dirty()) return
      queue.flush()
      event.preventDefault()
      event.returnValue = true
    }
    function flushHidden() {
      if (document.hidden && queue.dirty()) queue.flush()
    }
    window.addEventListener('beforeunload', guard)
    document.addEventListener('visibilitychange', flushHidden)
    return () => {
      window.removeEventListener('beforeunload', guard)
      document.removeEventListener('visibilitychange', flushHidden)
    }
  }, [queue])

  function edit(next, nextFont = font) {
    setDraft(next)
    setFont(nextFont)
    setOfferImport(false)
    if (queue) {
      queue.edit({ draft: next, font: nextFont })
    } else {
      if (font !== nextFont) updateAppearance({ font: nextFont })
      setStatus(saveDraft(next) ? 'saved' : 'failed')
    }
  }

  async function printResume() {
    await document.fonts.ready
    const title = document.title
    try {
      document.title = resumeFilename(draft.contact.name).slice(0, -4)
      window.print()
    } finally {
      document.title = title
    }
  }

  async function downloadPdf() {
    const controller = new AbortController()
    setDownload(controller)
    setError(null)
    try {
      const pdf = await request('resume/pdf', 'POST', {
        accountId: account.id, version: queue.savedVersion(),
      }, controller.signal)
      if (controller.signal.aborted) return
      const link = document.createElement('a')
      link.href = URL.createObjectURL(pdf)
      link.download = resumeFilename(draft.contact.name)
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    } catch (err) {
      if (!controller.signal.aborted) setError(err)
    } finally {
      setDownload(null)
    }
  }

  function leave(action) {
    if (blocked) return
    if (status === 'failed' && !window.confirm('Leave and discard unsaved edits?')) return
    action()
  }

  const messages = {
    ready: account ? 'Account autosave on' : 'Guest mode',
    saving: 'Saving…',
    saved: account ? 'Saved to account' : 'Saved locally',
    failed: 'Not saved',
  }
  const blocked = leaving || downloading || status === 'saving'
  return <>
    <header>
      <nav className="builder-nav">
        {children}
        <div className="builder-links">
          <button onClick={() => leave(onHome)} disabled={blocked}><House aria-hidden="true" />Home</button>
          <SupportButton />
        </div>
        <div role="status" className={status === 'failed' ? 'danger' : ''}>
          {status === 'saved' && (account ? <CloudCheck /> : <CheckCheck />)}
          {messages[status]}
        </div>
        {account ? <div className="export-actions">
          <button className="print" disabled={blocked || status !== 'saved'} onClick={downloadPdf}
            aria-label={downloading ? 'Preparing PDF' : 'Download PDF'} title="Download your saved résumé as a PDF">
            <Download /><span>{downloading ? 'Preparing…' : 'Download PDF'}</span>
          </button>
          <button className="print-icon" aria-label="Print / Save as PDF" title="Print / Save as PDF"
            onClick={printResume}><Printer /></button>
        </div> : <button className="print" onClick={printResume}><Printer />Print / Save as PDF</button>}
        {account && <AccountMenu email={account.email} disabled={blocked} onLogout={() => leave(onLogout)}
          onDelete={onDelete} />}
      </nav>
    </header>
    <div className="account-strip">
      <button onClick={() => setImporting(true)} disabled={blocked || status === 'failed'}><FileUp />Import résumé</button>
      {!account && <>
        <span>Saved on this browser only</span>
        <button onClick={() => openAuth('login')}>Log in</button>
      </>}
      {account && user.reviewEnabled
        ? <ReviewButton onClick={() => setReviewing(true)} disabled={blocked || status === 'failed'} />
        : <ReviewButton onLogin={!account ? () => openAuth('review-login') : undefined} />}
    </div>
    {importing && <ImportDialog current={draft} font={font} account={account} version={queue?.savedVersion()}
      replacing={status === 'saved' || !!resume || (!account && !!guest)}
      allowAI={account && user.reviewEnabled} close={() => setImporting(false)}
      apply={next => { edit(next); setImporting(false) }} />}
    {reviewing && <ReviewDialog draft={draft} edit={edit} accountId={account.id}
      version={queue.savedVersion()} saveStatus={status} close={() => setReviewing(false)} />}
    {download && <div className="notice">
      <span role="status">Preparing your PDF. It may take longer if other downloads are ahead of yours.</span>
      <button onClick={() => download.abort()}>Cancel download</button>
    </div>}
    {offerImport && <div className="notice">
      <span>There’s a guest résumé on this browser. Copy it to your empty account?</span>
      <button onClick={() => edit(guest, appearance.font)}>Copy guest résumé</button>
      <button onClick={() => setOfferImport(false)}>Start blank</button>
    </div>}
    {(error || status === 'failed') && <div role="alert" className="notice">
      <span>{error?.message || 'Browser storage is unavailable.'}</span>
      {status === 'failed' && <button onClick={() => queue ? queue.flush() : edit(draft)}>Retry save</button>}
    </div>}
    <main inert={leaving}>
      <Editor draft={draft} change={edit} signedIn={Boolean(account)} />
      <Preview draft={draft} font={font} onFontChange={next => edit(draft, next)} />
    </main>
  </>
}
