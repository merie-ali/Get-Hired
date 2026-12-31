"""Flags anything in a tailored CV or letter that its sources do not contain.

usage: check_facts.py <tailored file> <master-cv.md> [more source files...]
Flags numbers, month-year dates, job titles and employers that appear in no source, and any phrase listed in
"cv.never_claim" in my-data/settings.json. A flag means "look at this", not proof of an error; a clean run
does not prove every claim is true. Exit code 1 if anything is flagged.
"""
import re
import sys

import common as c

NUMBER = re.compile(r'\d+(?:[.,]\d+)*(?:\s?%|[kKmM]\b)?')
MONTH_YEAR = re.compile(r'\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{4})\b')


def numbers(text):
    return {m.group(0).replace(',', '').replace(' ', '').lower() for m in NUMBER.finditer(text)}


def main():
    c.utf8_console()
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    tailored = c.read_text(sys.argv[1])
    sources = '\n'.join(c.read_text(p) for p in sys.argv[2:])
    flags = []
    for n in sorted(numbers(tailored) - numbers(sources)):
        flags.append('number not in the sources: %s' % n)
    known = {(m, y) for m, y in MONTH_YEAR.findall(sources)}
    for m, y in sorted(set(MONTH_YEAR.findall(tailored))):
        if (m, y) not in known:
            flags.append('date not in the sources: %s %s' % (m, y))
    if '## Work Experience' in tailored:
        flat = c.squash(sources)
        for job in c.parse_cv(tailored)['exp']:
            if c.squash(job['title']) not in flat:
                flags.append('job title not in the sources: %s' % job['title'])
            employer = re.split(r'\s+[|·]\s+|, ', job['org'])[0]
            if employer and c.squash(employer) not in flat:
                flags.append('employer not in the sources: %s' % employer)
    for phrase in c.settings().get('cv', {}).get('never_claim', []):
        m = re.search(re.escape(phrase), tailored, re.I)
        if m:
            flags.append('phrase you said never to claim: "%s"' % phrase)
    if flags:
        print('\n'.join('FLAG ' + f for f in flags))
        sys.exit(1)
    print('no flags')


if __name__ == '__main__':
    main()
