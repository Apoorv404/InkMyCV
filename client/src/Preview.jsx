import { useState } from 'react'
import { ChevronDown, Minus, Plus, Type } from 'lucide-react'
import { defaultFont, fonts } from '../../shared/fonts.js'
import ResumeDocument from './ResumeDocument'

const recommendedFonts = ['Computer Modern', 'Classic', 'Roboto Slab']
const otherFonts = Object.keys(fonts).filter(name => !recommendedFonts.includes(name))
const fontHint = 'Try the recommended fonts for smaller PDFs. File size varies by résumé and browser.'

function fontOption(name) {
  return <option key={name} style={{ fontFamily: fonts[name] }}>{name}</option>
}

export default function Preview({ draft, font = defaultFont, onFontChange }) {
  const [zoom, setZoom] = useState(100)
  return <div className="preview">
    <div className="row toolbar">
      <h2>Live preview</h2>
      <label className="font-picker" title={fontHint}>
        <Type aria-hidden="true" />
        <select aria-label="Résumé font" aria-description={fontHint} value={font} onChange={event => onFontChange(event.target.value)}>
          <optgroup label="Recommended">{recommendedFonts.map(fontOption)}</optgroup>
          <optgroup label="Other fonts">{otherFonts.map(fontOption)}</optgroup>
        </select>
        <ChevronDown aria-hidden="true" />
      </label>
      <span>A4</span>
      <div className="zoom">
        <button aria-label="Zoom out" disabled={zoom <= 60} onClick={() => setZoom(zoom - 10)}><Minus /></button>
        <button title="Fit to width" onClick={() => setZoom(100)}>{zoom}%</button>
        <button aria-label="Zoom in" disabled={zoom >= 160} onClick={() => setZoom(zoom + 10)}><Plus /></button>
      </div>
    </div>
    <div className="viewport">
      <div className="sheet" style={{ width: zoom + '%' }}>
        <ResumeDocument draft={draft} font={font} />
      </div>
    </div>
  </div>
}
