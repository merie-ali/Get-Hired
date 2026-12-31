---
name: setup
description: First-run setup of the job pipeline. Asks for the tracking sheet, master CV, job titles, sites and design, then connects the app. Use when my-data/settings.json is missing or the person wants to change settings.
---

# Setup

Ask one step at a time and save after each, so that setup can stop and resume. If `my-data/settings.json`
exists, show what is set and change only what the person asks. Everything goes in `my-data/`. Start from
`pipeline/templates/settings.example.json`; never leave its example values in the real file.

## 0. Language and tools (do this quietly, report only problems)
- Ask which language to talk in (default English).
- Find Python 3.9+ (`python3` on macOS and Linux; `python` or `py` on Windows). With the person's OK, create
  `my-data/.venv` and install `pipeline/requirements.txt` into it. Save the venv's Python path as `python`
  (`my-data/.venv/bin/python`, or `my-data/.venv/Scripts/python.exe` on Windows).
- Run `pipeline/tools/doctor.py` with it. Chrome or Edge is needed to make PDFs.
- Check the connectors: Google Sheets (required), Google Drive (files and saved ads), Gmail (optional status
  check). They come with a claude.ai sign-in in Claude Code; `/mcp` shows them. If Sheets is missing, ask the
  person to connect it in claude.ai settings, then restart the session.

## 1. The tracking sheet
Ask for the link to their Google Sheet, or ask them to create an empty one. An Excel file must be saved as a
Google Sheet first. Read it. Create the missing tabs, headers and dropdowns from
`pipeline/templates/sheet.md`. Never clear or reorder existing data; if a Tracker tab exists with other
headers, show the difference and ask. Save `sheet_url`. Optionally ask for a Drive folder for the CV files
and save `drive_folder_url`.

## 2. Master CV
Ask: "Do you have a master CV with all your experience?"
- **Yes:** take the file or pasted text. Save it as `my-data/master-cv.md` following
  `pipeline/templates/master-cv.md`, losing nothing and adding nothing.
- **No:** build one.
  1. Collect everything: every old CV (one or several), a profile export (for example the LinkedIn PDF),
     certificates, project links, or their own description, job by job.
  2. Merge it into one long document in the template's structure. Keep every distinct fact; merge repeats.
  3. Ask follow-up questions, a few at a time: unclear duties, missing dates, what a number measured and their
     own part in it, tools they really used, gaps in the timeline.
  4. Check for contradictions (different dates, titles or figures between versions, overlapping jobs, a level
     claimed two ways) and ask which is right.
  5. Write only what they confirm. Show them the result and get their approval.
Start `my-data/confirmations.md` from the template. Take `contact` for settings from the CV and confirm it.

## 3. What to search for
Ask for job titles or domains. Then places and work modes (remote, hybrid, on-site), ad languages they accept,
and anything to exclude. Save under `search`.

## 4. Sites (optional)
Ask whether there are sites to search first. If none, use employers' career pages and hiring systems, public
remote boards and web search. LinkedIn, Indeed and similar are never automated; the person can paste links
from them.

## 5. Design
Ask: default design or their own? Show the default by building `pipeline/templates/cv.md` (copy it to a
folder under `my-data/applications/sample/`, then run the cv-build skill).
For their own: follow `pipeline/guides/cv-design.md`, copy the design to `my-data/design/`, change it with them
and accept it only when the checks pass. Save `cv.design`.

## 6. Connect the app to the sheet
The app is a Google Apps Script web app bound to the sheet; each person publishes their own copy. It needs
Node.js 22+ and `npm install -g @google/clasp` (ask before installing). The repository README has the details.
If `.clasp.json` already exists, the app is connected: do not create another.
1. The person turns on the Apps Script API at https://script.google.com/home/usersettings and runs
   `clasp login` themselves (it opens a browser sign-in; never handle their password).
2. Create the script **in an empty scratch folder**, because clasp downloads files into the folder it runs in
   and would overwrite the app's source:
   make `my-data/clasp-new/`, and there run
   `clasp create-script --parentId <SHEET_ID> --title "Job Vacancies app"`.
3. Copy `.clasp.example.json` to `.clasp.json` at the repository root (git ignores it) and put in the
   `scriptId` from `my-data/clasp-new/.clasp.json`.
4. Run `clasp push` from the repository root. It replaces the online project with `src/`. Confirm with the
   person first if the sheet already had a script of its own.
   Offer to set `timeZone` in `src/appsscript.json` to theirs (that file is tracked; tell them).
5. The person, in the Apps Script editor (`clasp open-script`): adds the script property `FILES_FOLDER_ID`
   (only if using Drive), runs `installTriggers` once and accepts the permissions, then Deploy > New deployment
   > Web app, execute as **Me**, access **Only myself**. These consent screens are theirs to click.
6. Ask them to open the app's URL and say whether it lists the sheet's jobs. Do not write the URL to a tracked
   file.

## 7. Optional automation
Offer, and leave off unless they say yes: a scheduled job search and a daily email status check, using the
prompts in `pipeline/templates/`. Local scheduled tasks run only while the computer is on and the app is open.

## Finish
Save `my-data/settings.json`, run `doctor.py` again, and summarize what is set, what was skipped and the next
step (usually: "search for jobs").
