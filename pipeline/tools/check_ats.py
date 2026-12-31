"""Reading-order check of a CV PDF, the way a text-only applicant tracking system sees it.

usage: check_ats.py <cv.pdf> <source.md> [--show N]
Reads the PDF text in two ways (visual reading order, and the order inside the file) and checks both
against the markdown it was built from. Exit code 0 only if every check passes. This is a proxy for real
tracking systems, not a guarantee.
"""
import argparse
import re
import sys

import common as c


def norm(text):
    return re.sub(r'\s+', ' ', text.replace('–', '-').replace('—', '-').replace('’', "'")).strip().lower()


def run_checks(text, d):
    lines = [line.strip() for line in text.split('\n') if line.strip()]
    nl = [norm(line) for line in lines]
    flat = c.squash(text)
    h = d['headings']
    email, phone = c.contact_parts(d['contact'])
    results = []

    results.append(('the name is the first line', bool(nl) and c.squash(nl[0]) == c.squash(d['name'])))

    heads = {norm(v) for v in h.values()}
    first_section = next((i for i, line in enumerate(nl) if line in heads), len(nl))
    found = [next((i for i, line in enumerate(lines) if c.squash(value) in c.squash(line)), None)
             for value in (email, phone) if value]
    results.append(('contact details follow the name, before the first section',
                    bool(found) and None not in found and max(found) < first_section and min(found) <= 3))

    results.append(('the summary is one unbroken block', c.squash(d['summary'].replace('**', '')) in flat))

    wanted = [norm(h[k]) for k, present in (('Work Experience', d['exp']), ('Education', d['edu']),
                                            ('Skills', d['skills'])) if present]
    positions = [next((i for i, line in enumerate(nl) if line == w), None) for w in wanted]
    results.append(('section order: experience, education, skills',
                    None not in positions and positions == sorted(positions)))

    exp = c.sort_experience(d['exp'])[0]
    start = next((i for i, line in enumerate(nl) if line == norm(h['Work Experience'])), 0)
    title_at = [next((i for i, line in enumerate(nl) if i > start and
                      (line == norm(e['title']) or line.startswith(norm(e['title']) + ' '))), None) for e in exp]
    results.append(('every job title found, newest first',
                    None not in title_at and title_at == sorted(title_at)))

    dated = sum(1 for e, i in zip(exp, title_at)
                if i is not None and norm(e['dates']) in ' | '.join(nl[max(0, i - 1):i + 3]))
    results.append(('each job title is next to its full dates (%d of %d)' % (dated, len(exp)), dated == len(exp)))

    total = sum(len(e['bullets']) for e in exp)
    whole = sum(1 for e in exp for b in e['bullets'] if c.squash(b.replace('**', '')) in flat)
    results.append(('experience bullets are unbroken (%d of %d)' % (whole, total), whole == total))
    return results, lines


def main():
    c.utf8_console()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('pdf')
    ap.add_argument('source')
    ap.add_argument('--show', type=int, default=0, help='print the first N extracted lines')
    a = ap.parse_args()
    d = c.parse_cv(c.read_text(a.source))
    all_ok = True
    for label, extract in (('reading order', c.pdf_text_layout), ('file order', c.pdf_text_stream)):
        results, lines = run_checks(extract(a.pdf), d)
        passed = sum(1 for _, ok in results if ok)
        all_ok = all_ok and passed == len(results)
        print('== %s: %d of %d checks pass' % (label, passed, len(results)))
        for name, ok in results:
            print('  [%s] %s' % ('PASS' if ok else 'FAIL', name))
        for line in lines[:a.show]:
            print('    ' + line)
    sys.exit(0 if all_ok else 1)


if __name__ == '__main__':
    main()
