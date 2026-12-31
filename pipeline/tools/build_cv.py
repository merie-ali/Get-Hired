"""Builds the designed CV (single column, up to two A4 pages) from a CV markdown file.

usage: build_cv.py <application folder> [--md onepage.md] [--keep-order] [--bottom-mm N]
  Reads  <folder>/<md>. Writes <folder>/design/<Name>-CV.pdf (another --md writes to design-<md name>/).
  --keep-order   keep the jobs in file order (default: newest first by end date)
  --bottom-mm N  larger bottom margin (default 12). Try 22 if check_ats.py fails on a date at the foot of page 1.
"""
import argparse
import html
import re
from pathlib import Path

import common as c


def esc(text):
    text = html.escape(text, quote=False)
    text = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', text)
    return re.sub(r"(?<=\w)'(?=\w)", '’', text)


def heading_line(title, dates, small=False):
    cls = 'rs-item-title-sm' if small else 'rs-item-title'
    return ('<div class="rs1-line rs1-top"><h3 class="%s rs1-title">%s</h3>'
            '<span class="rs-date rs1-date">%s</span></div>' % (cls, esc(title), esc(dates)))


def sub_list(subs):
    """Nested list for project sub-bullets: [(level 2 or 3, text), ...]."""
    if not subs:
        return ''
    out, depth = ['<ul class="rs1-sub">'], 2
    for level, text in subs:
        while depth < level:
            out.append('<ul class="rs1-sub rs1-sub3">')
            depth += 1
        while depth > level:
            out.append('</ul>')
            depth -= 1
        out.append('<li>%s</li>' % esc(text))
    out.append('</ul>' * (depth - 1))
    return ''.join(out)


def section(title, inner, keep_together=False):
    cls = 'rs1-sec rs1-keep' if keep_together else 'rs1-sec'
    return '<section class="%s"><h2 class="rs-h rs1-h">%s</h2>%s</section>' % (cls, esc(title), inner)


def body_html(d):
    h = d['headings']
    out = ['<div class="rs1-doc">', '<header class="rs1-head">',
           '<h1 class="rs-name rs1-name">%s</h1>' % esc(d['name']),
           '<p class="rs-role rs1-role">%s</p>' % esc(d['role']),
           '<p class="rs-side-contact rs1-contact">%s</p>' % esc(d['contact'])]
    out += ['<p class="rs-side-contact rs1-extra">%s</p>' % esc(x) for x in d['extra']]
    out.append('</header>\n<main class="rs1-main">')
    if d['summary']:
        out.append(section(h['Professional Summary'], '<p class="rs-summary rs1-summary">%s</p>' % esc(d['summary'])))
    jobs = []
    for e in d['exp']:
        bullets = ''.join('<li>%s</li>' % esc(b) for b in e['bullets'])
        notes = ''.join('<p class="rs-body rs1-body rs1-note">%s</p>' % esc(n) for n in e['notes'])
        short = ' rs1-entry-short' if len(e['bullets']) <= 3 else ''
        jobs.append('<article class="rs1-entry%s">%s<p class="rs-org rs1-org">%s</p>%s'
                    '<ul class="rs-body rs1-body rs1-bullets">%s</ul></article>'
                    % (short, heading_line(e['title'], e['dates']), esc(e['org']), notes, bullets))
    if jobs:
        out.append(section(h['Work Experience'], ''.join(jobs)))
    if d['projects']:
        items = ''.join('<li>%s%s</li>' % (esc(p), sub_list(d['project_subs'].get(i, [])))
                        for i, p in enumerate(d['projects']))
        out.append(section(h['Projects'], '<ul class="rs-body rs1-body rs1-bullets">%s</ul>' % items, True))
    if d['edu']:
        degrees = []
        for e in d['edu']:
            note = '<p class="rs-body rs1-body rs1-note rs1-edu-note">%s</p>' % esc(e['note']) if e['note'] else ''
            degrees.append('<article class="rs1-entry rs1-entry-short">%s<p class="rs-org rs1-org">%s</p>%s</article>'
                           % (heading_line(e['degree'], e['dates'], small=True), esc(e['school']), note))
        out.append(section(h['Education'], ''.join(degrees), True))
    for key, field in (('Skills', 'skills'), ('Languages', 'languages')):
        if d[field]:
            lines = ''.join('<p class="rs-body rs1-body rs1-line-item">%s%s</p>'
                            % ('<b>%s:</b> ' % esc(label[:1].upper() + label[1:]) if label else '', esc(text))
                            for label, text in d[field])
            out.append(section(h[key], lines, True))
    out.append('</main>\n</div>')
    return '\n'.join(out) + '\n'


def page(title, body, bottom_mm=None):
    extra = '<style>@page{margin-bottom:%dmm}</style>\n' % bottom_mm if bottom_mm else ''
    return ('<!doctype html><html><head><meta charset="utf-8"><title>%s</title>\n'
            '<link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="single-column.css">\n'
            '%s</head><body>\n%s</body></html>' % (html.escape(title), extra, body))


def summary_gaps(pdf, headings):
    """Justified text check: widest word gap in the summary against the typical gap (page 1, last line excluded)."""
    words, _ = c.pdf_words(pdf, 1)
    first = headings['Professional Summary'].split()[-1]
    second = headings['Work Experience'].split()[-1]
    top = next((w['top'] for w in words if w['text'] == first and w['top'] > 60), None)
    end = next((w['top'] for w in words if top is not None and w['text'] == second and w['top'] > top), None)
    if top is None or end is None:
        return None
    rows = {}
    for w in words:
        if top + 8 < w['top'] < end - 8:
            rows.setdefault(round(w['top'] / 3), []).append(w)
    lines = [sorted(r, key=lambda w: w['x0']) for _, r in sorted(rows.items())]
    gaps = sorted(b['x0'] - a['x1'] for line in lines[:-1] for a, b in zip(line, line[1:]))
    if not gaps or gaps[len(gaps) // 2] <= 0:
        return None
    typical, widest = gaps[len(gaps) // 2], gaps[-1]
    return len(lines), widest / typical


def build(folder, md_name='onepage.md', keep_order=False, bottom_mm=None):
    folder = Path(folder).resolve()
    md = c.read_text(folder / md_name)
    d = c.parse_cv(md)
    if not keep_order:
        d['exp'], moved = c.sort_experience(d['exp'])
        print('experience order:', 'changed to newest first' if moved else 'as in the file')
    out_dir = folder / ('design' if md_name == 'onepage.md' else 'design-' + Path(md_name).stem)
    out_dir.mkdir(parents=True, exist_ok=True)
    c.copy_design(out_dir, ('tokens.css', 'single-column.css'))
    c.write_text(out_dir / 'page.html', page('%s - CV' % d['name'], body_html(d), bottom_mm))
    pdf = out_dir / ('%s-CV.pdf' % c.file_stem(d['name']))
    c.print_pdf(out_dir / 'page.html', pdf)

    pages = c.pdf_pages(pdf)
    words, height = c.pdf_words(pdf, pages)
    fill = max((w['bottom'] for w in words), default=0) / height
    names, embedded = c.pdf_fonts(pdf)
    print('pdf:', pdf)
    print('pages: %d | last page filled to %d%% | fonts embedded: %s (%s)'
          % (pages, round(fill * 100), 'yes' if embedded else 'NO', ', '.join(names)))
    gaps = summary_gaps(pdf, d['headings'])
    if gaps:
        print('summary: %d lines, widest word gap x%.1f of typical%s'
              % (gaps[0], gaps[1], '  <== loose, look at it' if gaps[1] > 2.2 else ''))
    plain = []
    for line in md.split('\n'):
        if line.startswith('<!--'):
            continue
        if line.startswith('## '):  # only the shown title is in the PDF
            line = line[3:].partition(' = ')[2] or line[3:]
        plain.append(line)
    plain = re.sub(r'[*#|]', ' ', '\n'.join(plain)).replace('·', ' ')
    print('words missing from the pdf:', c.missing_words(plain, c.pdf_text_layout(pdf))[:20] or 'none')
    if pages > 2:
        print('WARNING: more than 2 pages. Shorten the text.')
    return pdf


def main():
    c.utf8_console()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('folder')
    ap.add_argument('--md', default='onepage.md')
    ap.add_argument('--keep-order', action='store_true')
    ap.add_argument('--bottom-mm', type=int)
    a = ap.parse_args()
    build(a.folder, a.md, a.keep_order, a.bottom_mm)


if __name__ == '__main__':
    main()
