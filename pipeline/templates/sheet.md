# The tracking sheet: tabs and headers

One native Google Sheet. An Excel file must first be saved as a Google Sheet (File > Save as Google Sheets).
Headers go in row 1, spelled exactly as below. The app and the pipeline find columns by header name.

| Tab | Headers, in order |
|---|---|
| Tracker (first tab) | ID, Title, Category, Company, Location, Work Mode, Salary, Source, Job URL, Apply URL, Date Found, Match %, Hard Stop, Decision, Status, Package, Notes, My Input, Apply Method |
| Archive | ID, Title, Category, Company, Location, Work Mode, Salary, Source, Job URL, Apply URL, Date Found, Match %, Hard Stop, Decision, Status, Package, Notes, Archived On, My Input |
| Guide | Column, Meaning |
| Inbox | Date, URL |
| Answers | JobID, QID, Question, Answer, Answered On |
| Files | JobID, Type, FileId, Date |

## Dropdowns (strict data validation)
- Tracker `Decision`: Go, Skip
- Tracker `Status`: New, Needs Input, Ready, Applied, Closed, Skipped
- Tracker `Apply Method`: Manually, Automatically
- Archive `Status`: Applied, Interview, Rejected, Unavailable

## Formatting
- Freeze row 1 and columns A:B of Tracker. Put a basic filter over all Tracker columns, A to S.
  The filter must include the last column, or sorting separates it from its rows. Do not set a sort order
  through the API: that reorders the rows for real.
- `Date Found` and `Archived On` are dates shown as YYYY-MM-DD. `Match %` is a number.
- Optional conditional formatting: a non-empty Hard Stop in red, Needs Input in yellow.

## Guide tab rows
| Column | Meaning |
|---|---|
| Decision | You write Go to get the application package, or Skip. |
| My Input | You write what you want highlighted for this job. Only you write here. |
| Match % | Estimate: 60% daily tasks, 30% minimum requirements, 10% extras. |
| Hard Stop | A requirement that may rule you out. "To confirm: ..." is a question, not an exclusion. |
| Status | New, Needs Input, Ready, Applied, Closed, Skipped. |
| Package | Link to the job's Drive folder. |
| Notes | Open questions for you, one per line: Q1: ... |
| Apply Method | Automatically: a plain web form that can be prefilled. Manually: you apply yourself. |
