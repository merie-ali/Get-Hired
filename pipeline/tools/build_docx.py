"""Turns a CV markdown file into a Word document.

usage: build_docx.py <source.md> <out.docx> [--compact] [--size PT] [--margin MM]
  Long CV:     build_docx.py long.md <name>_Long.docx
  One page:    build_docx.py onepage.md <name>_OnePage.docx --compact
"""
import argparse
import re

import common as c

try:
    from docx import Document
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Mm, Pt
except ImportError:
    raise SystemExit('Missing Python packages. Run: python -m pip install -r pipeline/requirements.txt')

FONT = 'Calibri'


def add_runs(paragraph, text, size=None, bold=False):
    for part in re.split(r'(\*\*[^*]+\*\*)', text):
        if not part:
            continue
        marked = part.startswith('**') and part.endswith('**')
        run = paragraph.add_run(part[2:-2] if marked else part)
        run.bold = marked or bold
        run.font.name = FONT
        if size:
            run.font.size = Pt(size)


def compact_lines(lines):
    """Joins short lines so that the one-page version fits on one page."""
    out, i, section = [], 0, ''
    while i < len(lines):
        line = lines[i]
        nxt = lines[i + 1] if i + 1 < len(lines) else ''
        if line.startswith('## '):
            section = line[3:]
        if line.startswith('### ') and nxt and not nxt.startswith(('#', '- ', '**')):
            out.append(line + '  ||  ' + nxt)
            i += 2
        elif line.startswith('**') and '|' in line and section.startswith('Education') and nxt \
                and not nxt.startswith(('#', '- ', '**')):
            out.append(line + ' · ' + nxt)
            i += 2
        elif section.startswith('Languages') and line.startswith('- '):
            items = []
            while i < len(lines) and lines[i].startswith('- '):
                items.append(lines[i][2:])
                i += 1
            out.append('- ' + ' · '.join(items))
        else:
            out.append(line)
            i += 1
    return out


def convert(source, target, size, margin, compact):
    text = c.read_text(source)
    name = next((l[2:].strip() for l in text.split('\n') if l.startswith('# ')), '')
    doc = Document()
    page = doc.sections[0]
    page.page_width, page.page_height = Mm(210), Mm(297)
    page.left_margin = page.right_margin = Mm(margin + 2)
    page.top_margin = page.bottom_margin = Mm(margin)
    page.header_distance = page.footer_distance = Mm(5)
    normal = doc.styles['Normal']
    normal.font.name, normal.font.size = FONT, Pt(size)
    normal.element.rPr.rFonts.set(qn('w:eastAsia'), FONT)
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(2)

    lines = [l.rstrip() for l in text.split('\n') if l.strip() and not l.startswith('<!--')]
    if compact:
        lines = compact_lines(lines)
    for line in lines:
        if line.startswith('# '):
            p = doc.add_paragraph()
            add_runs(p, line[2:], size + 6, bold=True)
        elif line.startswith('## '):
            key, _, shown = line[3:].partition(' = ')
            p = doc.add_paragraph()
            add_runs(p, (shown or key).upper(), size + 0.5, bold=True)
            p.paragraph_format.space_before, p.paragraph_format.space_after = Pt(5), Pt(0)
            p.paragraph_format.keep_with_next = True
            border, bottom = OxmlElement('w:pBdr'), OxmlElement('w:bottom')
            for key_, value in (('w:val', 'single'), ('w:sz', '4'), ('w:space', '1'), ('w:color', '808080')):
                bottom.set(qn(key_), value)
            border.append(bottom)
            p._p.get_or_add_pPr().append(border)
        elif line.startswith('### '):
            p = doc.add_paragraph()
            title, _, rest = line[4:].partition('  ||  ')
            add_runs(p, title, size + 0.5, bold=True)
            if rest:
                add_runs(p, ' — ' + rest, size)
            p.paragraph_format.space_before, p.paragraph_format.space_after = Pt(3), Pt(0)
            p.paragraph_format.keep_with_next = True
        elif re.match(r'^ *- ', line):
            level = min(1 + (len(line) - len(line.lstrip(' '))) // 2, 3)
            p = doc.add_paragraph(style='List Bullet' if level == 1 else 'List Bullet %d' % level)
            add_runs(p, line.strip()[2:], size)
            p.paragraph_format.space_after = Pt(0)
        else:
            add_runs(doc.add_paragraph(), line, size)
    doc.core_properties.author = name
    doc.core_properties.title = '%s - CV' % name
    doc.save(target)
    print('docx:', target)


def main():
    c.utf8_console()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('source')
    ap.add_argument('target')
    ap.add_argument('--compact', action='store_true')
    ap.add_argument('--size', type=float)
    ap.add_argument('--margin', type=float)
    a = ap.parse_args()
    convert(a.source, a.target, a.size or (9.5 if a.compact else 10.5),
            a.margin if a.margin is not None else (12 if a.compact else 15), a.compact)


if __name__ == '__main__':
    main()
