# Job search and CV pipeline for Claude Code

The process behind the Job Vacancies app: find jobs, record and score them in one Google Sheet, build a
tailored CV and cover letter for the ones you pick, and help you apply and prepare. You decide which jobs to
pursue and you approve every application.

## You need
- Claude Code (terminal or desktop app), signed in with your claude.ai account
- The Google Sheets connector in claude.ai (Google Drive and Gmail are optional)
- Python 3.9 or newer
- Google Chrome or Microsoft Edge (to make PDFs)
- Node.js 22 or newer and clasp (only to publish the app)
- Windows: Git for Windows is recommended

## Start
1. Open the repository folder in Claude Code and accept the folder trust question.
2. Type `/setup`. It asks for your sheet, your master CV (or helps you write one), the jobs you want, sites
   and design, and connects the app. You can stop and resume.
3. Then ask, for example: "search for jobs", set `Go` in the app, and say "prepare my Go jobs".

| Say | What happens |
|---|---|
| "search for jobs" | New openings are scored and added to the sheet |
| "prepare my Go jobs" | Tailored CV, cover letter, PDF and Word files |
| "I applied to J005" | The row moves to Archive |
| "help me apply to J005" | The form is filled and stops before submit |
| "prepare me for the J005 interview" | Questions, stories and a mock interview |

## Where things are
```text
.claude/rules/        fixed rules, loaded in every session
.claude/skills/       setup, job-search, tailor-cv, cover-letter, cv-build, apply, interview-prep
.claude/settings.json one startup hook that reminds you to run /setup (needs Node.js)
pipeline/tools/       CV and letter builders and checks (Python)
pipeline/design/      default CV and letter design, fonts
pipeline/guides/      sheet rules, CV playbook, design, letters, files, interviews
pipeline/templates/   settings, master CV, CV format, sheet, scheduled tasks
my-data/              yours: ignored by git, never commit it
```
Back up `my-data/` yourself: git does not keep it.

## Status
The tools were tested on Linux and on Windows 11 (Chrome and Edge) with a made-up person. macOS has not been
run yet. `/setup`, the sheet connection and publishing the app are not yet tested end to end. If a PDF is not
created, run `pipeline/tools/doctor.py` and tell Claude the message.

## License
MIT, see `LICENSE` in the repository root. The bundled fonts are under the SIL Open Font License
(`pipeline/design/fonts/`).
