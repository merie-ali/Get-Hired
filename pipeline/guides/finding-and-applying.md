# Lessons from running the pipeline

## Checking that a job is still open
- A plain web fetch often returns a stored copy. A "closed" notice in it is reliable; an "open" reading is not.
  A real browser gives the live answer.
- Aggregators keep dead ads and state wrong eligibility. Confirm on the employer's own page or hiring system.
- Many ad pages carry JobPosting structured data (allowed countries, expiry date). Trust it over the title.
- Closed signals: 404 or 410; "no longer accepting applications"; a redirect to a not-found page; the job id
  missing from the employer's board API; a past expiry date.
- Some boards rate-limit after a few parallel requests; some sit behind a bot check. Skip those, never bypass.

## Applying
- Check each form again before saying it can be prefilled. In late 2026, Teamtailor and Breezy forms often had
  no CAPTCHA; Greenhouse, Ashby, Workable, JazzHR and BambooHR usually did.
- A hidden honeypot field is not a CAPTCHA. Any visible or invisible CAPTCHA on submit means `Manually`.

## Why applications may get no reply
- The CV lacks the ad's words for things the person really has done (compare with check_keywords.py).
- A minimum requirement is not met: say so before building the package.
- The PDF reads badly as text (run check_ats.py).
