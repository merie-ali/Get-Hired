---
name: apply
description: Help submit one application the person explicitly asked for, by prefilling the form in a browser and stopping before submit, or record that they applied.
---

# Apply

By default the person applies themselves from the files and `apply-link.md`, then says so: set Status
`Applied` and move the row to Archive (sheet-rules).

Assisted applying happens only when they ask for one named job, and needs a browser tool (Claude in Chrome or
the desktop app's browser).

1. Check live that the ad is open and the package is current.
2. Not for LinkedIn, Indeed or other sites that forbid automation, and never for email (make a draft at most;
   they send it).
3. Fill only confirmed information. Ask for anything missing: salary, notice period, work permit, consent
   boxes. Never tick legal consent or accept terms for them.
4. No account creation, no passwords. At a CAPTCHA, stop, say so and let them click it; then continue.
5. If the form says answers must be your own or without AI, tell them and leave those fields to them.
6. **Stop before submit.** Show every field, file and text that will be sent. Submit only after a clear yes for
   this application; one yes never covers two.
7. Then set Status `Applied`, record the date in `apply-link.md`, and move the row to Archive.
