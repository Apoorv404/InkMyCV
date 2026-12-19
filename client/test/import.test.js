import test from 'node:test'
import assert from 'node:assert/strict'
import { buildImport, prepareImport } from '../src/importDraft.js'
import { extractLines, pdfPageLines } from '../src/importFile.js'
import { repeatedPlatforms, validDraft } from '../../shared/draft.js'
import { validImportLines, validLabels } from '../../shared/import.js'

test('maps a local import to editable fields and retains source wording', () => {
  const draft = buildImport(prepareImport([
    'Anika Example', 'Software Engineer', 'Pune, India | anika@example.com | +91 00000 00000',
    'GitHub | LinkedIn | https://github.com/example https://linkedin.com/in/example',
    'EXPERIENCE', 'Software Engineer | Example Labs', 'Pune, India | June 2023 – Present',
    '• Helped develop API tests', 'for the reporting service.', 'Reduced dashboard latency by 30%.',
    'North Labs · Pune | Student Mentor | 2021–2022', 'Led weekly labs for 45 students.',
    'EDUCATION', 'Example University | Pune, India | Aug 2018 – Jun 2022',
    'B.Tech · Computer Science | CGPA: 8.65', 'West College 2018', 'Higher Secondary | 92%',
    'Projects', 'Rail Planner | Java | Feb 2024 https://github.com/example/rail',
    '• Built tools for 3 stations.', 'Skills', 'Tools: | Git, Docker',
    'Certifications', '• Cloud – Test Academy | 2025 https://example.com/cert',
    'Honours and Awards', '• First Prize – College | 2024', 'Interests', 'Photography',
  ]))
  assert.ok(validDraft(draft))
  assert.equal(draft.contact.phone, '+91 00000 00000')
  assert.equal(draft.contact.location, 'Pune, India')
  assert.equal(draft.contact.links.length, 2)
  assert.equal(repeatedPlatforms(draft.contact.links).size, 0)
  const [work, school, projects, skills, certificates, awards, interests] = draft.sections.map(s => s.entries)
  assert.equal(work.length, 2)
  assert.equal(work[0].title, 'Software Engineer')
  assert.equal(work[0].detail, 'Example Labs')
  assert.equal(work[0].dates, 'June 2023 – Present')
  assert.equal(work[0].location, 'Pune, India')
  assert.deepEqual(work[0].bullets.map(b => b.text),
    ['Helped develop API tests for the reporting service.', 'Reduced dashboard latency by 30%.'])
  assert.equal(work[1].title, 'Student Mentor')
  assert.equal(work[1].bullets.length, 1)
  assert.equal(school.length, 2)
  assert.equal(school[0].fieldOfStudy, 'Computer Science')
  assert.equal(school[0].score, '8.65')
  assert.equal(school[0].startDate, 'Aug 2018')
  assert.equal(school[1].title, 'West College')
  assert.equal(school[1].scoreType, 'Percentage')
  assert.equal(projects[0].url, 'https://github.com/example/rail')
  assert.equal(skills[0].detail, 'Git, Docker')
  assert.equal(certificates[0].detail, 'Test Academy')
  assert.equal(awards[0].title, 'First Prize')
  assert.equal(interests[0].detail, 'Photography')
})

test('inline section headings preserve the text and keep the header local', () => {
  const source = prepareImport(['Anika Example | anika@example.com', 'Skills: Python, Java'])
  assert.equal(source.contact.name, 'Anika Example')
  assert.deepEqual(source.candidates.map(line => line.text), ['Skills', 'Python, Java'])
  assert.equal(buildImport(source).sections[0].entries[0].detail, 'Python, Java')
})

test('TeX PDF text restores bullets and ligatures, wraps by indentation and keeps links on projects', () => {
  const word = (str, x, y, width = 90) => ({ str, transform: [10, 0, 0, 10, x, y], height: 10, width })
  const lines = pdfPageLines([
    word('Experience', 40, 650),
    word('Example | Intern', 55, 630), word('City | 2024 - 2025', 400, 630),
    word('\x88 Built work\x1dows for new sta\x1b', 70, 618),
    word('\x88 Improved e\x1eciency', 70, 606),
    word('Skills', 40, 580),
    word('Tools:', 60, 560), word('Editor, Studio', 190, 560),
    word('Code', 190, 548),
    word('Languages:', 60, 536), word('Python, SQL', 190, 536),
    word('Projects / Open-Source', 40, 510),
    word('File Classi\x1ccation | Link', 55, 490), word('Python, SQL', 390, 490),
    word('\x88 Sent the results to', 70, 478), word('Example API.', 80, 466),
    word('\x88 Logged all requests.', 70, 454),
    word('Other project | Link', 55, 430), word('React', 390, 430),
    word('\x88 Added a new dashboard.', 70, 418),
    word('Certifications', 40, 396),
    word('\x88 Testing Certi\x1ccate - Example Board', 55, 380),
    word('Honors & Awards', 40, 360),
    word('\x88 First prize - Example College', 55, 344),
  ], [
    { url: 'https://example.org/files', rect: [120, 488, 142, 498] },
    { url: 'https://example.org/ui', rect: [120, 428, 142, 438] },
  ], true)
  const source = prepareImport(lines)
  assert.ok(!source.candidates.some(row => row.text.includes('example.org')))
  const draft = buildImport(source)
  assert.ok(validDraft(draft))
  const [jobs, skills, projects, certificates, awards] = draft.sections.map(s => s.entries)
  assert.equal(jobs.length, 1)
  assert.deepEqual(jobs[0].bullets.map(b => b.text), ['Built workflows for new staff', 'Improved efficiency'])
  assert.equal(skills.length, 2)
  assert.equal(skills[0].detail, 'Editor, Studio Code')
  assert.equal(projects.length, 2)
  assert.equal(projects[0].title, 'File Classification')
  assert.equal(projects[0].detail, 'Python, SQL')
  assert.equal(projects[0].url, 'https://example.org/files')
  assert.deepEqual(projects[0].bullets.map(b => b.text), ['Sent the results to Example API.', 'Logged all requests.'])
  assert.equal(projects[1].url, 'https://example.org/ui')
  assert.equal(certificates[0].title, 'Testing Certificate')
  assert.equal(awards[0].title, 'First prize')
})

test('a city opposite an institution and a qualification after the subject go to the right fields', () => {
  const draft = buildImport(prepareImport([
    'Education', 'Example Institute | City',
    'Computer Science (AI & ML) B.Tech | May 2020 - June 2024', 'CGPA: 8.4',
    'Example College | Town', 'Science HSC | 2018 - 2020', 'Percentage: 85%',
    'Example School | Town', 'Degree in SSC | 2017 - 2018', 'Percentage: 92%',
  ]))
  const schools = draft.sections[0].entries
  assert.deepEqual(schools.map(s => [s.location, s.detail, s.fieldOfStudy, s.score]), [
    ['City', 'B.Tech', 'Computer Science (AI & ML)', '8.4'],
    ['Town', 'HSC', 'Science', '85'],
    ['Town', 'SSC', '', '92'],
  ])
  assert.equal(schools[0].graduationDate, 'June 2024')
})

test('education rows keep the school and city together above the program and score', () => {
  const draft = buildImport(prepareImport([
    'Education', 'Example Institute · Pune | 2020 – 2024', 'B.Tech · Computing | CGPA: 8.4',
    'Example School · Mumbai | 2018 – 2020', 'HSC · Science | Percentage: 85%',
  ]))
  assert.deepEqual(draft.sections[0].entries.map(s =>
    [s.title, s.location, s.detail, s.fieldOfStudy, s.score]), [
    ['Example Institute', 'Pune', 'B.Tech', 'Computing', '8.4'],
    ['Example School', 'Mumbai', 'HSC', 'Science', '85'],
  ])
})

test('no recognised heading preserves text locally without an AI payload', () => {
  const text = ['Example Name', 'School of Arts', 'Curated a show']
  const source = prepareImport(text)
  assert.deepEqual(source.candidates, [])
  assert.deepEqual(buildImport(source).sections[0].entries.map(e => e.detail), text)
})

test('AI roles use source indexes after exclusions and cannot replace content', () => {
  const source = prepareImport(['Asha Example', 'Test Manager', 'Bengaluru, Karnataka | asha@example.com',
    'Experience', 'Tester', 'https://example.com', '• Email other@example.com', 'Asha Example',
    'Call 1234567890', 'Tested ten endpoints', 'Side ventures', 'Map demo'])
  assert.deepEqual(source.candidates.map(r => r.text), ['Experience', 'Tester', 'Tested ten endpoints', 'Side ventures', 'Map demo'])
  const draft = buildImport(source, new Map([[1, 'position'], [6, 'bullet'], [7, 'projects']]))
  const [work, projects] = draft.sections
  assert.equal(work.entries[0].title, 'Tester')
  assert.equal(work.entries.at(-1).bullets.at(-1).text, 'Tested ten endpoints')
  assert.equal(projects.entries[0].title, 'Map demo')
  assert.equal(validLabels(['auto', 'invented'], ['one', 'two']), false)
  assert.equal(validLabels(['entry'], ['one', 'two']), false)
  assert.equal(validImportLines(['x'.repeat(16000)]), false)
})

test('rejects unsupported, empty, oversized and malformed files locally', async () => {
  for (const file of [new File(['x'], 'notes.txt'), new File([], 'empty.docx'),
    new File(['broken'], 'bad.docx'), { name: 'big.pdf', size: 6 * 1024 * 1024 }]) {
    await assert.rejects(extractLines(file, new AbortController().signal), /Choose/)
  }
})
