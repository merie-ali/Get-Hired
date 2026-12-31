"""Checks that this computer has what the pipeline needs. Run it with the Python you will use for the tools."""
import importlib
import shutil
import subprocess
import sys

import common as c


def line(ok, label, hint=''):
    print('%-8s %s%s' % ('OK' if ok else 'MISSING', label, '' if ok or not hint else ' -> ' + hint))
    return ok


def main():
    c.utf8_console()
    good = line(sys.version_info >= (3, 9), 'Python %d.%d' % sys.version_info[:2], 'install Python 3.9 or newer')
    for module, package in (('pypdf', 'pypdf'), ('pdfplumber', 'pdfplumber'), ('docx', 'python-docx')):
        try:
            importlib.import_module(module)
            found = True
        except ImportError:
            found = False
        good = line(found, package, 'python -m pip install -r pipeline/requirements.txt') and good
    try:
        print('OK       browser: %s' % c.find_browser())
    except SystemExit as err:
        good = line(False, 'browser', str(err))
    line(bool(shutil.which('node')), 'Node.js (needed to publish the app)', 'install Node.js LTS from nodejs.org')
    line(bool(shutil.which('clasp')), 'clasp (needed to publish the app)', 'npm install -g @google/clasp')
    line((c.DATA / 'settings.json').exists(), 'my-data/settings.json', 'run /setup in Claude Code')
    if shutil.which('git') and (c.ROOT / '.git').exists():
        ignored = subprocess.run(['git', 'check-ignore', '-q', 'my-data/settings.json'], cwd=c.ROOT).returncode == 0
        good = line(ignored, 'my-data/ is ignored by git', 'restore my-data/.gitignore before committing') and good
    sys.exit(0 if good else 1)


if __name__ == '__main__':
    main()
