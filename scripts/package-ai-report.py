"""Package an approved company report for the public AI Research Reports library.

Run locally with py; requires beautifulsoup4. This copies only named report
artifacts, not the source workspace. It prepares publication but does not deploy.
"""

import argparse
import json
import re
import shutil
from pathlib import Path

from bs4 import BeautifulSoup


def package(source, site, ticker, date, holdings_image, quality_source):
    """Copy an explicit report bundle, rewrite local links and update its manifest."""
    if not re.fullmatch(r'[A-Z0-9.-]{1,12}', ticker) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
        raise ValueError('Invalid ticker or date')
    root = site / 'content' / 'ai-research'
    target = root / ticker / date
    target.mkdir(parents=True, exist_ok=True)
    names = ['report.html', 'evidence.html', 'report.md', 'evidence.md',
             'research/financial_inputs.json', 'research/forward_inputs.json', 'valuation_inputs.json']
    for name in names:
        dest = target / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source / name, dest)
    (target / 'assets').mkdir(exist_ok=True)
    shutil.copy2(holdings_image, target / 'assets/holdings.png')
    code = quality_source.read_text(encoding='utf-8-sig')
    # Remove a private workstation locator from a comment; preserve scoring logic.
    code = re.sub(r'^See: C:.*$', 'Source: quality scorer snapshot; local design-note path omitted.', code, flags=re.M)
    (target / 'assets/compute_quality.py').write_text(code, encoding='utf-8')
    names += ['assets/holdings.png', 'assets/compute_quality.py']
    for name in ['report.html', 'evidence.html', 'report.md', 'evidence.md']:
        p = target / name
        text = p.read_text(encoding='utf-8')
        text = re.sub(r'C:/[^\s)"<>]+/compute_quality\.py', 'assets/compute_quality.py', text)
        text = text.replace('../../../../data/raw/holdings/screenshots/' + holdings_image.name, 'assets/holdings.png')
        if name.endswith('.md'):
            title_line, body = text.split('\n', 1)
            text = title_line + '\n\nAI-generated research, directed by Drew. Research and drafting performed by AI agents. This report does not necessarily represent Drew\'s investment views.\n' + body
        if name.endswith('.html'):
            # Hosted navigation stays on the current site; standalone files use full URLs.
            text = text.replace('href="https://drewt.uk/writing', 'href="/writing')
            soup = BeautifulSoup(text, 'html.parser')
            text = str(soup)
            ids = {node['id'] for node in soup.select('[id]')}
            for anchor in soup.select('a[href]'):
                href = anchor['href']
                if href.startswith('#'):
                    if href != '#' and href[1:] not in ids:
                        raise ValueError(f'Broken section: {href}')
                elif href != '/writing' and not href.startswith(('https://', 'http://', '/writing/')):
                    if href not in names:
                        raise ValueError(f'Unpackaged link: {href}')
            if not soup.select_one('.authorship'):
                raise ValueError('Missing AI authorship disclosure')
        p.write_text(text, encoding='utf-8')
    manifest = root / 'index.json'
    entries = json.loads(manifest.read_text(encoding='utf-8')) if manifest.exists() else []
    title = BeautifulSoup((target/'report.html').read_text(encoding='utf-8'), 'html.parser').h1.get_text()
    entry = {'ticker': ticker, 'date': date, 'title': title,
             'summary': 'Products, growth drivers, customers, financial quality, capacity and valuation.',
             'status': 'published', 'authorship': 'ai', 'files': names}
    entries = [item for item in entries if (item['ticker'], item['date']) != (ticker, date)]
    entries.append(entry)
    manifest.write_text(json.dumps(entries, indent=2)+'\n', encoding='utf-8')
    print(f'Packaged {len(names)} allowlisted files at {target}')


def main():
    """Accept explicit source paths for the approved publication bundle."""
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['source', 'site', 'holdings-image', 'quality-source']:
        parser.add_argument('--'+name, type=Path, required=True)
    parser.add_argument('--ticker', required=True)
    parser.add_argument('--date', required=True)
    args = parser.parse_args()
    package(args.source, args.site, args.ticker, args.date, args.holdings_image, args.quality_source)


if __name__ == '__main__':
    main()
