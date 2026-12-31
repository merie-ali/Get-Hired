"""Shared helpers for the CV and letter tools: paths, settings, CV markdown, browser, PDF reading.
Works on Windows, macOS and Linux."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'my-data'
DEFAULT_DESIGN = ROOT / 'pipeline' / 'design'

SECTIONS = ('Professional Summary', 'Work Experience', 'Projects', 'Education', 'Skills', 'Languages')
MONTHS = {m: i + 1 for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}


def utf8_console():
    """Windows consoles default to a legacy code page; print UTF-8 instead of crashing."""
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8', errors='replace')
        except (AttributeError, ValueError):
            pass


def read_text(path):
    return Path(path).read_text(encoding='utf-8-sig')  # -sig drops the BOM some Windows editors add


def write_text(path, text):
    Path(path).write_text(text, encoding='utf-8')


def settings():
    path = DATA / 'settings.json'
    if not path.exists():
        return {}
    try:
        return json.loads(read_text(path))
    except ValueError as err:
        raise SystemExit('my-data/settings.json is not valid JSON: %s' % err)


def design_dir():
    """The person's own design if they made one, otherwise the default."""
    custom = DATA / 'design'
    return custom if (custom / 'tokens.css').exists() else DEFAULT_DESIGN


def copy_design(out_dir, css_files):
    src = design_dir()
    for name in css_files:
        source = src / name
        if not source.exists():
            source = DEFAULT_DESIGN / name
        shutil.copy(source, out_dir / name)
    fonts = src / 'fonts' if (src / 'fonts').exists() else DEFAULT_DESIGN / 'fonts'
    shutil.copytree(fonts, out_dir / 'fonts', dirs_exist_ok=True)


# ---------------------------------------------------------------- CV markdown

def parse_cv(md):
    """Reads the CV markdown format described in pipeline/templates/cv.md.
    A heading may be written '## Work Experience = Berufserfahrung' to show another title in the PDF."""
    d = dict(name='', role='', contact='', extra=[], summary='', exp=[], projects=[], project_subs={},
             skills=[], edu=[], languages=[], headings={s: s for s in SECTIONS})
    section = None
    current = None
    for raw in md.split('\n'):
        line = raw.rstrip()
        if not line.strip() or line.startswith('<!--'):
            continue
        if line.startswith('## '):
            key, _, shown = line[3:].partition(' = ')
            key = key.strip()
            section = 'Projects' if key.startswith('Projects') else key
            if section not in SECTIONS:
                raise SystemExit('Unknown section "## %s". Use: %s' % (key, ', '.join(SECTIONS)))
            d['headings'][section] = shown.strip() or key
            current = None
            continue
        if section is None:
            if line.startswith('# '):
                d['name'] = line[2:].strip()
            elif line.startswith('**') and line.endswith('**') and not d['role']:
                d['role'] = line.strip('*')
            elif '@' in line and not d['contact']:
                d['contact'] = line
            else:
                d['extra'].append(line)
        elif section == 'Professional Summary':
            d['summary'] += (' ' if d['summary'] else '') + line
        elif section == 'Work Experience':
            if line.startswith('### '):
                if ' | ' not in line:
                    raise SystemExit('Write each job as "### Title | Jan 2021 – Present": %s' % line)
                title, dates = line[4:].rsplit(' | ', 1)
                current = dict(title=title, dates=dates, org='', notes=[], bullets=[])
                d['exp'].append(current)
            elif current is None:
                raise SystemExit('Text before the first job title in Work Experience: %s' % line)
            elif line.startswith('- '):
                current['bullets'].append(line[2:])
            elif not current['org']:
                current['org'] = line
            else:
                current['notes'].append(line)
        elif section == 'Projects':
            sub = re.match(r'^( +)- (.*)', line)
            if sub and d['projects']:
                level = 1 + len(sub.group(1)) // 2
                d['project_subs'].setdefault(len(d['projects']) - 1, []).append((level, sub.group(2)))
            else:
                d['projects'].append(line[2:] if line.startswith('- ') else line)
        elif section in ('Skills', 'Languages'):
            m = re.match(r'- \*\*(.+?):\*\* (.*)', line)
            key = 'skills' if section == 'Skills' else 'languages'
            d[key].append(m.groups() if m else ('', line.lstrip('- ')))
        elif section == 'Education':
            m = re.match(r'\*\*(.+?)\*\* \| (.*)', line)
            if m:
                current = dict(degree=m.group(1), dates=m.group(2), school='', note='')
                d['edu'].append(current)
            elif current is None:
                raise SystemExit('Write each degree as "**Degree** | 2015 – 2019": %s' % line)
            elif not current['school']:
                current['school'] = line
            else:
                current['note'] += (' ' if current['note'] else '') + line
    if not d['name']:
        raise SystemExit('The CV needs a first line "# Full Name".')
    return d


def _year_month(text):
    text = text.strip()
    if text.lower() == 'present':
        return (9999, 12)
    m = re.fullmatch(r'([A-Z][a-z]{2})[a-z]* (\d{4})', text)
    if m and m.group(1) in MONTHS:
        return (int(m.group(2)), MONTHS[m.group(1)])
    m = re.fullmatch(r'(\d{4})', text)
    return (int(m.group(1)), 12) if m else None


def date_key(dates):
    """(end, start) of 'Jan 2021 – Present'; None when it cannot be read."""
    parts = re.split(r'\s+[–—-]\s+', re.sub(r'\s*\(expected\)', '', dates).strip())
    values = [_year_month(p) for p in parts]
    if not values or None in values:
        return None
    return (values[-1], values[0])


def sort_experience(exp):
    """Newest first by end date. Keeps the file order when a date cannot be read."""
    keys = [date_key(e['dates']) for e in exp]
    if None in keys:
        print('WARNING: a date could not be read, experience kept in file order:',
              [e['dates'] for e, k in zip(exp, keys) if k is None])
        return exp, False
    order = sorted(range(len(exp)), key=lambda i: keys[i], reverse=True)
    return [exp[i] for i in order], order != list(range(len(exp)))


def contact_parts(line):
    email = re.search(r'[\w.+-]+@[\w-]+(?:\.[\w-]+)+', line)
    phone = re.search(r'\+?\d[\d\s().-]{6,}\d', line)
    return (email.group(0) if email else None), (phone.group(0).strip() if phone else None)


def file_stem(name):
    return re.sub(r'[^\w]+', '-', name).strip('-') or 'CV'


# ---------------------------------------------------------------- Browser -> PDF

def find_browser():
    """Chrome, Edge, Chromium or Brave. Edge comes with Windows."""
    found = []
    chosen = os.environ.get('CV_BROWSER') or settings().get('browser')
    if chosen:
        found.append(chosen)
    if sys.platform == 'win32':
        for var in ('PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'):
            base = os.environ.get(var)
            if base:
                found += [os.path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
                          os.path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
                          os.path.join(base, 'Chromium', 'Application', 'chrome.exe')]
    elif sys.platform == 'darwin':
        for base in ('/Applications', os.path.expanduser('~/Applications')):
            found += [base + '/Google Chrome.app/Contents/MacOS/Google Chrome',
                      base + '/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
                      base + '/Chromium.app/Contents/MacOS/Chromium',
                      base + '/Brave Browser.app/Contents/MacOS/Brave Browser']
    for name in ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'):
        path = shutil.which(name)
        if path:
            found.append(path)
    for path in found:
        if os.path.isfile(path):
            return path
    raise SystemExit('No Chrome, Edge or Chromium found. Install one, or put its full path in "browser" '
                     'in my-data/settings.json.')


def print_pdf(html_path, pdf_path):
    browser = find_browser()
    html_path = Path(html_path).resolve()
    pdf_path = Path(pdf_path).resolve()
    if pdf_path.exists():
        pdf_path.unlink()  # never mistake an old file for a new build
    profile = tempfile.mkdtemp(prefix='cv-browser-')  # own profile, so an open browser does not interfere
    args = [browser, '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
            '--user-data-dir=' + profile, '--no-pdf-header-footer', '--virtual-time-budget=5000',
            '--print-to-pdf=' + str(pdf_path), html_path.as_uri()]
    if hasattr(os, 'geteuid') and os.geteuid() == 0:
        args.insert(1, '--no-sandbox')  # only needed when running as root (containers)
    error = ''
    try:
        run = subprocess.run(args, capture_output=True, timeout=120)
        error = run.stderr.decode('utf-8', 'replace')[-600:]
    except subprocess.TimeoutExpired:
        error = 'the browser did not finish within 120 seconds'
    finally:
        for _ in range(50):
            if pdf_path.exists() and pdf_path.stat().st_size > 0:
                break
            time.sleep(0.2)
        shutil.rmtree(profile, ignore_errors=True)
    if not pdf_path.exists():
        raise SystemExit('The PDF was not created by %s\n%s' % (browser, error))


# ---------------------------------------------------------------- PDF reading

def pdf_libs():
    try:
        import pdfplumber
        import pypdf
    except ImportError:
        raise SystemExit('Missing Python packages. Run: python -m pip install -r pipeline/requirements.txt '
                         '(with the Python named in my-data/settings.json)')
    return pypdf, pdfplumber


def pdf_pages(pdf):
    pypdf, _ = pdf_libs()
    return len(pypdf.PdfReader(str(pdf)).pages)


def pdf_text_stream(pdf):
    """Text in the order it is written inside the file."""
    pypdf, _ = pdf_libs()
    return '\n'.join(page.extract_text() or '' for page in pypdf.PdfReader(str(pdf)).pages)


def pdf_text_layout(pdf):
    """Text in visual reading order (top to bottom, left to right)."""
    _, pdfplumber = pdf_libs()
    with pdfplumber.open(str(pdf)) as doc:
        return '\n'.join(page.extract_text(x_tolerance=1.2) or '' for page in doc.pages)


def pdf_words(pdf, page_number):
    """(words, page height) of one page, numbered from 1."""
    _, pdfplumber = pdf_libs()
    with pdfplumber.open(str(pdf)) as doc:
        page = doc.pages[page_number - 1]
        return page.extract_words(x_tolerance=1.2), float(page.height)


def pdf_fonts(pdf):
    """(names of fonts used, True if every one of them is embedded)."""
    pypdf, _ = pdf_libs()
    names, ok = set(), True
    for page in pypdf.PdfReader(str(pdf)).pages:
        resources = page.get('/Resources')
        fonts = resources.get_object().get('/Font') if resources else None
        if not fonts:
            continue
        for ref in fonts.get_object().values():
            font = ref.get_object()
            if font.get('/Subtype') == '/Type3':  # glyphs are drawn inside the file
                names.add('Type3')
                continue
            if font.get('/Subtype') == '/Type0':
                font = font['/DescendantFonts'].get_object()[0].get_object()
            names.add(str(font.get('/BaseFont', '?')).lstrip('/').split('+')[-1])
            descriptor = font.get('/FontDescriptor')
            if not descriptor or not any(k in descriptor.get_object()
                                         for k in ('/FontFile', '/FontFile2', '/FontFile3')):
                ok = False
    return sorted(names), bool(names) and ok


def squash(text):
    """Letters and digits only, lower case: compares text regardless of spacing and punctuation."""
    return ''.join(ch for ch in text.lower() if ch.isalnum())


def missing_words(source_text, pdf_text):
    flat = squash(pdf_text)
    words = [w for w in re.findall(r"[\w'’+%.,&/-]+", source_text) if len(w) > 2]
    return [w for w in words if squash(w) and squash(w) not in flat]
