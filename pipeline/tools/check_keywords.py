"""Checks that a rebuilt CV lost none of the job ad's words that the earlier version had.

usage: check_keywords.py <ad.txt> <before .md|.txt|.pdf> <after .md|.txt|.pdf> [--curated terms.txt]
Ad terms are single words, pairs and triples. Simple plurals are folded. With --curated (one term per line),
also shows which of your chosen terms each version has. Exit code 1 if a term was lost.
"""
import argparse
import re
import sys

import common as c

STOP = set('''a an and are as at be been being by can do does for from had has have how i if in into is it its may
more most not of on or our out so such than that the their them then there these they this those to up us was we were
what when which who will with within you your yours about across also any both each every other over per via while
whether whatever where whose should would could must well using use used want wants like new'''.split())


def read(path):
    return c.pdf_text_layout(path) if path.lower().endswith('.pdf') else c.read_text(path)


def tokens(text):
    text = text.lower().replace('c++', 'cplusplus').replace('c#', 'csharp')
    text = re.sub(r"[’']s\b", '', text)
    out = []
    for w in re.findall(r'[^\W_]+', text):
        if len(w) > 3 and w.endswith('ies'):
            w = w[:-3] + 'y'
        elif len(w) > 3 and w.endswith('s') and not w.endswith(('ss', 'us')):
            w = w[:-1]
        out.append(w)
    return out


def grams(toks):
    found = set()
    for n in (1, 2, 3):
        for i in range(len(toks) - n + 1):
            part = toks[i:i + n]
            if part[0] in STOP or part[-1] in STOP:
                continue
            if n == 1 and (len(part[0]) < 2 or part[0].isdigit()):
                continue
            found.add(' '.join(part))
    return found


def main():
    c.utf8_console()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('ad')
    ap.add_argument('before')
    ap.add_argument('after')
    ap.add_argument('--curated')
    a = ap.parse_args()
    before = ' ' + ' '.join(tokens(read(a.before))) + ' '
    after = ' ' + ' '.join(tokens(read(a.after))) + ' '
    ad_terms = grams(tokens(read(a.ad)))
    had = sorted(t for t in ad_terms if ' %s ' % t in before)
    lost = [t for t in had if ' %s ' % t not in after]
    gained = sorted(t for t in ad_terms if ' %s ' % t in after and ' %s ' % t not in before)
    print('ad terms: %d | in the earlier CV: %d | lost now: %d' % (len(ad_terms), len(had), len(lost)))
    if lost:
        print('LOST:', '; '.join(lost))
    print('newly present:', '; '.join(gained) or 'none')
    if a.curated:
        print('chosen terms (earlier -> now):')
        for line in c.read_text(a.curated).split('\n'):
            term = line.split('#')[0].strip()
            if term:
                t = ' %s ' % ' '.join(tokens(term))
                print('  %-34s %s -> %s' % (term, 'yes' if t in before else 'no', 'yes' if t in after else 'no'))
    sys.exit(1 if lost else 0)


if __name__ == '__main__':
    main()
