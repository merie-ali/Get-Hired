---
name: job-search
description: Find job openings that fit the person's settings, score them, record them in the tracking sheet, and check whether ads are still open. Never applies.
---

# Job search

Criteria come from `my-data/settings.json` (`search`) and `my-data/master-cv.md` with
`my-data/confirmations.md`. Known jobs are every Job URL in the Tracker and Archive tabs. The "Open check"
section also works alone.

## Search
1. Sources in order: connected job connectors, then web search and page fetch, then a browser for pages that
   need one. The person's sites first. If time is short, cut the broadest and say so.
2. Search role titles in the ad language plus place or remote words. One job on several sites is one result;
   the other sites go in Source.
3. JobPosting structured data on a page (countries, posting and expiry dates) beats the title; then confirm on
   the employer's own page.
4. Never automate LinkedIn, Indeed or any site whose terms forbid it. Never log in, create accounts, pay or get
   past a paywall or bot check. Name such sites in the summary.
5. At most about six parallel requests to a site.

## Evaluate each ad
- Three layers: daily tasks, minimum requirements, differentiators. Match weights 60/30/10; a quick estimate.
- Record hard stops apart from the score (required language, location, "native", work authorisation). Do not
  hide the ad; report it. Ads limited to residents of a country the person cannot work from may be left out,
  and the summary says so.
- Leave out unpaid internships and talent pools, and say so.
- At or above `save_ad_from_match`, read the live page and save a structured summary (three layers and
  keywords). Never write an ad from memory.

## Open check
An ad is open only if its own page was checked in this run.
- **Open:** the employer's or board's own page loads the whole ad, offers a way to apply, not expired.
- **Closed:** 404 or 410; "no longer available", "no longer accepting applications", "filled"; a not-found
  redirect; the id missing from the employer's board API; expiry in the past.
- **Unverified:** a snippet, a cached copy, a blocked or login page, a failed load. Say why. Never call it open.

## Record and report
Write new results to Tracker as `pipeline/guides/sheet-rules.md` says. Then a short table of new results
(title, company, place and mode, URL, match, hard stops, open state) and counts, blocked sites and exclusions.
Ask which to mark Go. Preparing a package is not part of this skill.
Lessons: `pipeline/guides/finding-and-applying.md`.
