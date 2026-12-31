# CV design and style guide

## Default design (`pipeline/design/`)
- **One column, up to two A4 pages.** A two-column layout was tried and dropped: text extraction read the
  sidebar first, split the name and separated dates from job titles.
- Header band: name, role (target title), contact line. Then Professional Summary, Work Experience (title
  left, dates right on the same line, newest first), Projects, Education, Skills, Languages.
- Colors: navy `#323b4c` header band, copper `#d18c5c` accent rules, ink `#414042` text.
- Fonts: Montserrat (name, headings, titles) and Open Sans (body), embedded in the PDF. Both are under the
  SIL Open Font License (`fonts/OFL-*.txt`).
- Body 13px, summary justified, real bullet characters. No photo, icons, tables, text boxes or skill bars.
- The cover letter is one A4 page with a navy contact column.

## Writing style
- Summary: 3 to 5 lines of plain sentences. Bullets: action verb, task, result; one idea each.
- Real numbers only. No buzzwords, no "I am passionate". Dates as `Jan 2021 – Present`.
- One-page source about 480 to 600 words. If it runs past two pages, cut text; never shrink fonts or margins.

## Making your own design
Copy the whole `pipeline/design/` folder to `my-data/design/` and edit it there (`tokens.css` for colors and
fonts; the `:root` line at the end of `single-column.css` for sizes). The tools use your copy automatically.
Keep it one column with real text. A new design is accepted only when:
1. `check_ats.py` passes every check in both reading modes,
2. the fonts are embedded and no word is missing,
3. you looked at the PDF and like it.
Fonts you add must be licensed for embedding. The design reads left to right; a right-to-left CV needs its own.

## Known traps
- A date at the very bottom of page 1 can be read out of order: build with `--bottom-mm 22`.
- Ligatures (fi, fl) can reach a tracking system as one odd character; the default design turns them off.
  Keep `font-variant-ligatures:none` in your own design.
- After every rebuild, run `check_keywords.py` so that no keyword the previous version had is lost.
- Never use an earlier tailored CV as a source of facts. The master CV is the only source.
