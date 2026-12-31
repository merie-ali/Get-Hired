"""Builds the cover letter PDF (one A4 page, same design as the CV).

usage: build_letter.py <application folder> --position "..." --company "..." [--role "..."]
                       [--letter cover-letter.txt] [--greeting "Dear Hiring Team,"] [--signoff "Kind regards,"]
  Reads <folder>/cover-letter.txt (paragraphs separated by blank lines) and the "contact" block of
  my-data/settings.json. Writes <folder>/design/<Name>-Cover-Letter.pdf.
  By default there is no greeting and no sign-off, because the text is usually pasted into a company form.
"""
import argparse
import html
import re
import sys
from pathlib import Path

import common as c


def esc(text):
    return re.sub(r"(?<=\w)'(?=\w)", '’', html.escape(text, quote=False))


def item(label, value, style='rs-side-contact'):
    return ('<div class="lt-item"><span class="lt-label rs-label">%s</span><div class="%s">%s</div></div>'
            % (label, style, esc(value)))


def page_html(contact, position, company, role, paragraphs, greeting, signoff):
    rows = [item(label, contact[key]) for label, key in
            (('Email', 'email'), ('Phone', 'phone'), ('Location', 'location')) if contact.get(key)]
    rows += [item('Link', link) for link in contact.get('links', [])]
    name = contact['name']
    body = ''
    if greeting:
        body += '<p class="lt-greet">%s</p>' % esc(greeting)
    body += ''.join('<p>%s</p>' % esc(p) for p in paragraphs)
    if signoff:
        body += '<div class="lt-close"><p>%s</p><p class="lt-sign">%s</p></div>' % (esc(signoff), esc(name))
    return ('<!doctype html><html><head><meta charset="utf-8"><title>%s</title>\n'
            '<link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="letter.css"></head><body>\n'
            '<div class="lt-page">\n<aside class="lt-side">\n'
            '<section class="lt-side-sec"><h3 class="lt-side-h rs-side-h">Contact</h3>%s</section>\n'
            '<section class="lt-side-sec"><h3 class="lt-side-h rs-side-h">Application</h3>%s%s</section>\n</aside>\n'
            '<main class="lt-main">\n<header><h1 class="lt-name rs-name">%s</h1><p class="lt-role rs-role">%s</p></header>\n'
            '<p class="lt-sub">Cover letter</p>\n<div class="lt-body">%s</div>\n</main>\n</div></body></html>'
            % (esc('%s - Cover Letter' % name), ''.join(rows),
               item('Position', position, 'rs-side-text'), item('Company', company, 'rs-side-text'),
               '<br>'.join(esc(part) for part in name.split(' ', 1)), esc(role), body))


def main():
    c.utf8_console()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('folder')
    ap.add_argument('--position', required=True)
    ap.add_argument('--company', required=True)
    ap.add_argument('--role', default='')
    ap.add_argument('--letter', default='cover-letter.txt')
    ap.add_argument('--greeting', default='')
    ap.add_argument('--signoff', default='')
    a = ap.parse_args()
    contact = c.settings().get('contact') or {}
    if not contact.get('name'):
        raise SystemExit('Add your "contact" details to my-data/settings.json (run /setup).')
    folder = Path(a.folder).resolve()
    text = c.read_text(folder / a.letter)
    paragraphs = [' '.join(p.split()) for p in re.split(r'\n\s*\n', text.strip()) if p.strip()]
    out_dir = folder / 'design'
    out_dir.mkdir(parents=True, exist_ok=True)
    c.copy_design(out_dir, ('tokens.css', 'letter.css'))
    page = out_dir / 'letter.html'
    c.write_text(page, page_html(contact, a.position, a.company, a.role, paragraphs, a.greeting, a.signoff))
    pdf = out_dir / ('%s-Cover-Letter.pdf' % c.file_stem(contact['name']))
    c.print_pdf(page, pdf)

    pages = c.pdf_pages(pdf)
    _, embedded = c.pdf_fonts(pdf)
    words, height = c.pdf_words(pdf, 1)
    bottom = max((w['bottom'] for w in words), default=0) / height
    missing = c.missing_words(text, c.pdf_text_layout(pdf))
    ok = pages == 1 and embedded and not missing and bottom <= 0.93
    print('pdf:', pdf)
    print('pages %d | fonts embedded %s | text ends at %d%% of the page | missing words %s | %d words | %s'
          % (pages, 'yes' if embedded else 'NO', round(bottom * 100), missing[:10] or 'none',
             len(text.split()), 'OK' if ok else 'CHECK (shorten the letter if words are missing)'))
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
