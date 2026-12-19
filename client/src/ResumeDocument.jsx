import '@fontsource-variable/inter'
import '@fontsource-variable/lora'
import '@fontsource-variable/roboto-slab'
import '@fontsource-variable/source-sans-3'
import './computer-modern.css'
import './style.css'
import { fonts } from '../../shared/fonts.js'
import { visibleSections, webLink } from './draft'
import { ProfileLinks } from './SocialLinks'
import { educationDates, formatScore } from './education'

// CMU's native small caps copy out of Chrome PDFs as private-use characters.
// Size ordinary letters instead so names and headings stay searchable.
function headingText(text, font) {
  if (font !== 'Computer Modern') return text
  return text.split(/(\p{Ll}+)/u).map((part, i) =>
    i % 2 ? <span key={i}>{part}</span> : part)
}

function ContactHeader({ contact, font }) {
  const { name, title, location, email, phone, links } = contact
  return <div className="identity">
    {name.trim() ? <h1>{headingText(name, font)}</h1> : <h1 className="name-hint">Your Name</h1>}
    {title?.trim() && <div className="professional-title">{title.trim()}</div>}
    <div className="contact-line">
      {location.trim() && <span>{location}</span>}
      {email.trim() && <a href={'mailto:' + email.trim()}>{email}</a>}
      {phone.trim() && <a href={'tel:' + phone.replace(/[^+\d]/g, '')}>{phone}</a>}
    </div>
    <ProfileLinks links={links} showIcons={contact.showSocialIcons} />
  </div>
}

function EducationHeading({ item }) {
  const { startDate, graduationDate } = educationDates(item)
  const dates = item.dates.trim() || [startDate.trim(), graduationDate.trim()].filter(Boolean).join(' – ')
  const school = item.title.trim()
  const location = item.location?.trim()
  const program = [item.detail.trim(), item.fieldOfStudy?.trim()].filter(Boolean).join(' · ')
  const score = formatScore(item)
  return <div className="education-heading">
    {(school || location) && <div>
      {school && <b>{school}</b>}
      {school && location && ' · '}
      {location}
    </div>}
    {dates && <time>{dates}</time>}
    {program && <em>{program}</em>}
    {score && <span>{score}</span>}
  </div>
}

function ExperienceHeading({ item }) {
  const organisation = item.detail.trim()
  const position = item.title.trim()
  const period = [item.location, item.dates].map(text => text?.trim()).filter(Boolean).join(' | ')
  if (!organisation && !position && !period) return null
  return <div className="experience-heading">
    {(organisation || position) && <div>
      {organisation && <b>{organisation}</b>}
      {organisation && position && ' | '}
      {position && <b>{position}</b>}
    </div>}
    {period && <span>{period}</span>}
  </div>
}

function EntryHeading({ item, kind }) {
  if (kind === 'education') return <EducationHeading item={item} />
  if (kind === 'experience') return <ExperienceHeading item={item} />
  const href = webLink(item.url)
  if (kind === 'certifications' || kind === 'awards') {
    const fallback = kind === 'certifications' ? 'View credential' : 'View award'
    const title = item.title.trim() || (href ? fallback : '')
    const issuer = item.detail.trim()
    return <div className="row">
      <span>• {href ? <a href={href} target="_blank" rel="noreferrer">{title}</a> : title}
        {title && issuer && ' – '}{issuer}
      </span>
      {item.dates && <time>{item.dates}</time>}
    </div>
  }
  const title = <b>{href ? <a href={href} target="_blank" rel="noreferrer">{item.title || 'View project'}</a> : item.title}</b>
  if (kind === 'projects') {
    const technologies = item.detail.trim()
    const dates = item.dates.trim()
    return <div className="project-heading">
      {(item.title.trim() || href) && title}
      {(technologies || dates) && <span>
        {technologies && <em>{technologies}</em>}
        {technologies && dates && ' | '}
        {dates && <time>{dates}</time>}
      </span>}
    </div>
  }
  return <>
    <div className="row">{title}<time>{item.dates}</time></div>
    {item.detail && <em>{item.detail}</em>}
  </>
}

function ResumeEntry({ item, kind }) {
  const points = item.bullets.filter(point => point.text.trim())
  const list = points.length > 0 && <ul>{points.map(point => <li key={point.id}>{point.text}</li>)}</ul>
  if (kind === 'skills') {
    const label = item.title.trim()
    const content = item.detail.trim()
    return <div className="record">
      {label && <span>{label}{(content || list) && ':'}</span>}
      {(content || list) && <div>{content}{list}</div>}
    </div>
  }
  return <div className="record">
    <EntryHeading item={item} kind={kind} />
    {list}
  </div>
}

export default function ResumeDocument({ draft, font }) {
  return (
    <article data-font={font} style={{ fontFamily: fonts[font] }}>
      <ContactHeader contact={draft.contact} font={font} />
      {visibleSections(draft).map(s =>
        <section key={s.id} className={s.kind}>
          <h2>{headingText(s.name, font)}</h2>
          {s.entries.map(item => <ResumeEntry key={item.id} item={item} kind={s.kind} />)}
        </section>
      )}
    </article>
  )
}
