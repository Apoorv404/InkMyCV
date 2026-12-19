# InkMyCV

[**Open InkMyCV**](https://inkmycv.onrender.com/) · [Privacy Policy](https://inkmycv.onrender.com/privacy.html) · [Terms of Service](https://inkmycv.onrender.com/terms.html)

InkMyCV is a free résumé builder for students and early-career professionals. You can start without an account, see your changes in a live A4 preview and save a PDF without a watermark.

Sign in for a live [ATS Readiness Score](#ats-readiness-score) as you write. When [AI review](#optional-ai-review) is available, you can also request feedback on your saved résumé and approve suggested edits one at a time.

![InkMyCV résumé builder showing an example ATS Readiness Score and AI review tip](client/public/og-image.png)

## What you can customise

- **Sections** — Put projects above work experience, add a section for volunteer work or hide a section without losing its contents.
- **Education** — Show a GPA, CGPA or percentage for each qualification, or leave the score out.
- **Experience** — Enter the organisation and position on the left, with location and duration on the right. If you previously typed the location in the organisation field, you can move it to **Location**. Existing text stays intact until you edit it.
- **Skills** — Choose any combination of **Programming Languages**, **Libraries/Frameworks**, **Tools / Platforms** and **Databases**, or add your own categories. Empty presets stay out of the résumé.
- **Links** — Make social profiles, projects, certificates and awards clickable in your résumé.
- **Appearance** — Choose from five résumé fonts and switch between light and dark editor themes.

## Import an existing résumé

Choose **Import résumé** on the home page or in the editor. Pick or drop a text-based PDF (up to 15 pages) or DOCX up to 5 MB. InkMyCV reads the file in your browser and uses its own layout. It doesn’t perform OCR. Multi-column layouts, tables and unusual headings can mix up entries. Expand each section to check it against **Compare extracted text**, especially dates, links and bullets.

Guests can complete the entire import locally. When AI is available, signed-in users can choose **Organise with AI**, deselect private lines and select **Send to Groq**. The model suggests how to group lines. Compare the local and assisted results before choosing one. No AI request is needed to import.

Only the final **Import & edit** or **Replace résumé** action changes the draft. Replacing also removes hidden sections. You can download the previous data as JSON for reference before confirming. Keep that file private. The importer accepts PDF and DOCX only.

## Guest mode and accounts

| | Guest | Signed in |
| --- | --- | --- |
| Draft storage | One draft in this browser | One résumé saved automatically to your account |
| Access | Same device and browser profile | Any device where you sign in |
| PDF export | Print or save as PDF in your browser | Browser printing or a direct PDF download |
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

Deleting your account removes your account and saved résumé from the active database and ends all sessions. Guest drafts and downloaded PDFs stay on your devices. Copies in backups may remain until those backups expire.

## Support InkMyCV

InkMyCV is free to use. If it helped you, you can [buy Apoorv a chai](https://buymeachai.in/apoorv) in India or [buy him a coffee](https://buymeacoffee.com/apoorvjadhav) internationally.
