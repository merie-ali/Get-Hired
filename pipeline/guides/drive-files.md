# Files: on this computer and on Drive

## In the repository (ignored by git)
```text
my-data/applications/<ID> <Title> - <Company>/
  ad.md            the ad as read when the job was checked
  onepage.md       the CV that goes into the designed PDF
  long.md          the full CV (source copy and the _Long.docx)
  cover-letter.txt
  apply-link.md    ad link, apply link, date of the last live check
  design/          built PDFs
```
Keep a folder where it is once created; the sheet says what was applied for.

## On Google Drive (only if `drive_folder_url` is set)
- One folder per job inside that folder, named `<ID>-<Position>-<Company>`. Put the folder link in `Package`.
- Current files sit directly in it: `<ID>-<Position>-<Company>_Long.docx`, `..._OnePage.docx`,
  `<Name>-CV.pdf`, `<Name>-Cover-Letter.pdf`. The app lists direct children only.
- Saved ad texts go in a separate `Job Ads` folder, named `<ID>-<Title>-<Company>.md`.
- Never overwrite, delete or share a file. Before uploading a new version, move the old one into an `_old`
  subfolder with the date added to its name.
- Search the folder before creating it or uploading, so nothing is duplicated.
- If the connector cannot upload a file, say so and give the local path for the person to upload.
- Remove characters such as `/ \ : * ? " < > |` from names.
