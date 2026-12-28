# InkMyCV

[**Open InkMyCV**](https://inkmycv.onrender.com/) · [Privacy Policy](https://inkmycv.onrender.com/privacy.html) · [Terms of Service](https://inkmycv.onrender.com/terms.html)

InkMyCV is a free résumé builder for students and early-career professionals. Start from scratch or [import a PDF or DOCX](#import-an-existing-résumé) without an account. See your changes in a live A4 preview and save a PDF without a watermark.

Sign in for a live [ATS Readiness Score](#ats-readiness-score) as you write. When [AI review](#optional-ai-review) is available, you can also request feedback on your saved résumé and approve suggested edits one at a time.

![InkMyCV résumé builder showing an example ATS Readiness Score and AI review tip](client/public/og-image.png)

## What you can customise

- **Sections** — Put projects above work experience, add a section for volunteer work or hide a section without losing its contents.
- **Education** — The location appears beside the school name and the dates align on the right. An optional GPA, CGPA or percentage appears below the degree and field of study.
- **Experience** — Enter the organisation and position on the left, with location and duration on the right. If you previously typed the location in the organisation field, you can move it to **Location**. Existing text stays intact until you edit it.
- **Skills** — Choose any combination of **Programming Languages**, **Libraries/Frameworks**, **Tools / Platforms** and **Databases**, or add your own categories. Empty presets stay out of the résumé.
- **Links** — Make social profiles, projects, certificates and awards clickable in your résumé.
- **Appearance** — Choose from six résumé fonts and switch between light and dark editor themes. Inter is the default. For smaller PDFs, try Computer Modern, Classic or Roboto Slab. File size varies by résumé and browser. Computer Modern uses CMU Serif with small caps for the name and section headings.

## Import an existing résumé

InkMyCV reads the file in your browser and puts the text into editable fields. It uses InkMyCV’s layout and keeps your selected font and **Show icons** setting. The original file stays on your device.

1. Select **Import résumé from PDF or DOCX** on the home page or **Import résumé** in the editor. Choose or drop a file up to **5 MB**. PDFs can have up to **15 pages** and need selectable text on every page.
2. Under **Entries**, expand each section to check names, links, dates, scores and bullets. Open **Compare extracted text** to see what InkMyCV read. Check **Other information** for ungrouped text.
3. Select **Preview layout** to see the formatted résumé. You can switch back to **Entries** or cancel without changing your draft.
4. Choose **Import & edit** for an empty draft. If you already have a résumé, tick the confirmation box and choose **Replace résumé**. Wait for **Saved locally** or **Saved to account** before closing the editor.

**Replacing a résumé removes the previous draft, including hidden sections.** Before replacing, you can choose **Download current data (JSON)** to keep a private copy of the old fields and font. InkMyCV cannot restore a draft from JSON. To keep a formatted copy, cancel and export the current résumé as a PDF first.

### Optional help organising entries

When available, signed-in users can select **Organise with AI (optional)** before saving. InkMyCV skips the detected header and lines with detected contact details or links. Check the remaining lines for private information. Unticking a line excludes it from the AI request and keeps it in the local import.

**Send to Groq** shares the selected lines with GroqCloud. The model labels lines so InkMyCV can group the original text into entries and bullets. Switch between **Local** and **AI-assisted** to choose the result to import. Cancelling cannot recall lines already sent. [AI request limits](#availability-and-limits) also apply to import assistance.

### Troubleshooting imports

| What happened | What to try |
| --- | --- |
| The PDF has no readable text | Remove blank pages. For scans, use text recognition (OCR) first or export a DOCX from the original editor. Unlock password-protected PDFs before importing. |
| Sections or bullets are mixed together | Try a single-column file with headings such as Education, Experience, Skills and Projects. Tables and unusual headings can change the reading order. Compare the result with the original file and correct fields in the editor. |
| Import is unavailable in the editor | Wait for the current save or download to finish. If saving failed, use **Retry save** first. |
| AI help is missing or fails | Local import works without AI. AI help requires a signed-in account, an enabled service, a recognised section heading and eligible lines. Select up to 180 lines within 16,000 characters, including formatting. |

## Guest mode and accounts

| | Guest | Signed in |
| --- | --- | --- |
| Draft storage | One draft in this browser | One résumé saved automatically to your account |
| PDF or DOCX import | Local processing and preview | Local processing and preview, with optional AI help when enabled |
| Access | Same device and browser profile | Any device where you sign in |
| PDF export | Print or save as PDF in your browser | Download a PDF after autosave finishes |
| ATS Readiness Score | Unavailable | Live score and suggestions in your browser |
| AI review | Unavailable | Optional review of your saved résumé when enabled |

Logging in restores your saved account résumé and font. It leaves the guest draft on this device untouched. You can choose to copy a guest draft only when the account is empty.

Direct downloads use the first and last names on your résumé to name the file, for example `Isha_Patil_Resume.pdf`.

## ATS Readiness Score

The score estimates how ready your résumé is for an applicant tracking system (ATS). **100/100 means you passed all of InkMyCV’s checks.** It cannot predict an employer’s decision, verify your claims or measure your fit for a specific job.

Select **ATS Readiness** beside **Resume editor** (**ATS** on small screens). Expand a category to see the points earned for each check. Select a suggestion to jump to the relevant field or bullet. You decide what to change or unhide.

The score updates as you type, even before autosave finishes. It uses visible résumé content and runs entirely in your browser. Scoring sends no extra requests, uses no AI quota and stays out of your PDF.

| Category | Points | What InkMyCV checks |
| --- | ---: | --- |
| Contact details and links | 10 | Name, email, phone and any supplied profile, project, credential or award links |
| Structure and readability | 14 | Institution and qualification, named roles or projects, distinct headings |
| Experience and project quality | 19 | Employer or technologies, at least one bullet per entry and specific descriptions of 35 words or fewer per bullet |
| Action verbs and impact | 14 | Opening verbs and signs of results or scale in individual bullets |
| Skills in context | 14 | Up to 6 points for three distinct skills and up to 8 for the share mentioned in roles or projects |
| Grammar, spelling and consistency | 10 | Common typos, repeated words, capitalisation and mixed verb tense |
| Repetition and content quality | 10 | Duplicate bullets, overused openings and matches to InkMyCV examples |
| Dates and chronology | 9 | Graduation year, job or project years and reversed date ranges |
| **Total** | **100** | |

Projects and work experience count equally. You can earn full credit with projects alone. Links are optional. InkMyCV checks their format and looks for placeholders without opening them.

Checks across entries or bullets round partial credit down to whole points. For example, listing four distinct skills earns the full 6 points for variety. Mentioning three of those four in your work or projects earns 6 of 8 points for context. Together that gives you **12/14 for Skills in context**.

The English wording checks can miss errors or flag valid text. If a suggestion asks for evidence of impact, describe what changed or who benefited. Only include numbers you can verify.

## Optional AI review

AI review looks at your saved résumé as a whole. It can give you an overall assessment in English, a prioritised list of improvements and feedback on individual bullets. When there’s enough supporting detail, it can also suggest a field and two job titles to explore, with quotes from your résumé.

### Request a review

1. Sign in, make your changes and wait for **Saved to account**. Select **Review résumé with AI**.
2. Expand **Preview what will be sent**. InkMyCV excludes the contact header, hidden sections, link destinations and fields or bullets with detected contact details. The filter can miss personal information. Check the preview for anything you want to keep private, including names of employers or schools.
3. Select **Send to Groq** to send the previewed content to GroqCloud for review by GPT-OSS 120B. Opening the preview alone sends nothing to Groq. **Stop waiting** closes the review, but a request already sent may still finish.
4. Compare **Original** and **Suggested** where an edit is available. **Accept edit** updates that bullet and triggers autosave. **Dismiss** leaves it unchanged. If the bullet has changed since the review, request a fresh review.

### Understand the feedback

| Label | What to do |
| --- | --- |
| **Keep as is** | Read what works well. No edit is proposed. |
| **Rewrite** | Check the proposed correction or wording advice against your original meaning. |
| **Missing context** | Add the missing fact yourself, such as the task you handled. |
| **Shorten** | Check whether you can remove filler while keeping the important details. |

An **InkMyCV tip** is read-only guidance generated locally. **No verified edit** means InkMyCV could not verify the feedback for that bullet. Check every proposed change for accuracy before accepting it.

### Availability and limits

AI review and import assistance share a limit of five requests per account every 15 minutes on each server process. Groq also applies its own limits. If you reach a limit, wait before trying again. InkMyCV never automatically retries a quota error or switches to a paid provider.

The filtered review request must fit within 16,000 characters, including formatting and identifiers. If it’s too long, shorten the text or hide a section, wait for autosave and check the preview again. Editing, ATS scoring and PDF export still work when AI review is unavailable.

## Privacy and account deletion

Anyone who uses the same browser profile can open a guest draft. Clearing site data removes it.

Deleting your account removes your account and saved résumé from the active database and ends all sessions. Guest drafts, source files, downloaded PDFs and JSON copies stay on your devices. Copies in backups may remain until those backups expire.

## Support InkMyCV

InkMyCV is free to use. If it helped you, you can [buy Apoorv a chai](https://buymeachai.in/apoorv) in India or [buy him a coffee](https://buymeacoffee.com/apoorvjadhav) internationally.

## Search indexing on Render

After 15 minutes of inactivity, [Render Free can block crawlers](https://render.com/docs/free#automatic-robotstxt-responses) by serving its own `robots.txt` while the web service sleeps. A request for that file won't wake the app. [Google can cache those rules](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec#caching), so visiting the editor before submitting a sitemap is only a temporary measure.

### Publish the public pages

1. Deploy the updated app to the existing Docker service. Keep the editor at its current address to preserve access to guest drafts and account sessions. Check that `/#login`, `/#signup`, `/#builder` and `/#import` work in a signed-out browser.
2. Create a separate Render Blueprint from [render.yaml](render.yaml). It defines one [static site](https://render.com/docs/static-sites) for the homepage, privacy policy and terms. To configure it manually, run `npm ci --include=dev && npm run build:public` from the repository root and publish `client/dist-public`. Set `VITE_APP_URL` to the editor origin if it differs from `https://inkmycv.onrender.com`. The static site never needs database credentials or API keys.
3. Use the static site's assigned HTTPS URL as the public address. The build reads [RENDER_EXTERNAL_URL](https://render.com/docs/environment-variables#render_external_url) by default. For a custom domain, set `VITE_SITE_URL` to its HTTPS origin on the static site and rebuild. Once the public pages work, set `VITE_SITE_URL` to that same public origin on the Docker service and rebuild so both copies point to one canonical address. Share the public URL for new visitors.
4. Check the public site's `/robots.txt` and `/sitemap.xml` after the editor has been idle for 15 minutes. The sitemap should list only the public homepage, privacy policy and terms. Opening the homepage should make no API calls. Following an editor link can still take about a minute.

### Verify with Google

1. In [Search Console](https://search.google.com/search-console/welcome), add the exact public HTTPS address as a **URL prefix** property. Choose [HTML tag verification](https://support.google.com/webmasters/answer/9008080?hl=en).
2. Set `GOOGLE_SITE_VERIFICATION` on the static site to just the tag's `content` value. Rebuild, check the homepage source for the tag and click **Verify**. Keep the value configured for future checks.
3. Under **Sitemaps**, submit `sitemap.xml`. In **URL Inspection**, inspect the public homepage, select **Test live URL** and then **Request indexing**. Monitor the **Page indexing** report. [Google decides when and whether to index each page](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl).

To test locally, run `npm run build`, set `VITE_SITE_URL` to `https://public.example` for `npm run build:public`, then run `node review/seo-smoke.mjs`. The test uses local build files and intercepts browser requests.
