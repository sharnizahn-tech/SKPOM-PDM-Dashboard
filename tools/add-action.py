"""Publish a mill action and its photos to the dashboard (writes actions.js and photos/).

  python tools/add-action.py --sn 63 --month 2026-08 --action "Cleaned the impeller" --date 2026-09-13 ^
         --before before1.jpg --after after1.jpg after2.jpg
  python tools/add-action.py --sn 63 --month 2026-08 --remove

Photos are resized to 1600 px and saved without camera metadata (no GPS location). Then commit and push.
"""
import argparse, datetime, json, os, sys
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HEAD = '/* Mill actions and photos published with the dashboard. Add entries with: python tools/add-action.py --help */\n'


def read_js(name):
    text = open(os.path.join(ROOT, name), encoding='utf-8').read()
    return json.loads(text[text.index('=', text.index('window.')) + 1:].strip().rstrip(';'))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--sn', type=int, required=True, help='machine SN, as on the dashboard')
    ap.add_argument('--month', required=True, help='report month the action answers, e.g. 2026-08')
    ap.add_argument('--action', help='what was done')
    ap.add_argument('--date', help='date done, YYYY-MM-DD')
    ap.add_argument('--before', nargs='+', default=[], metavar='PHOTO')
    ap.add_argument('--after', nargs='+', default=[], metavar='PHOTO')
    ap.add_argument('--photo', nargs='+', default=[], metavar='PHOTO', help='photos that are neither before nor after')
    ap.add_argument('--caption', default='', help='one caption for the photos added now')
    ap.add_argument('--remove', action='store_true', help='remove this published action and its photos')
    a = ap.parse_args()

    data = read_js('data.js')
    machine = next((e for e in data['equipment'] if e['sn'] == a.sn), None)
    if not machine:
        sys.exit('No machine with SN %d.' % a.sn)
    if a.month not in data['months']:
        sys.exit('Month %s has no data. Months: %s' % (a.month, ', '.join(data['months'])))
    if a.date:
        datetime.date.fromisoformat(a.date)

    entries = read_js('actions.js')
    entry = next((x for x in entries if x['month'] == a.month and x['sn'] == a.sn), None)
    if a.remove:
        if not entry:
            sys.exit('Nothing published for that machine and month.')
        for p in entry['photos']:
            path = os.path.join(ROOT, p['src'])
            if os.path.exists(path):
                os.remove(path)
        entries.remove(entry)
    else:
        new = [(stage, path) for stage, paths in (('Before', a.before), ('After', a.after), ('', a.photo)) for path in paths]
        if not (new or a.action or a.date):
            sys.exit('Give --action, --date or at least one photo.')
        images = []  # open every photo first, so a bad file changes nothing
        for stage, path in new:
            im = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
            im.thumbnail((1600, 1600))
            clean = Image.new('RGB', im.size)
            clean.paste(im)
            images.append((stage, clean))
        if not entry:
            entry = {'month': a.month, 'sn': a.sn, 'action': '', 'date': '', 'photos': []}
            entries.append(entry)
        if a.action:
            entry['action'] = a.action.strip()
        if a.date:
            entry['date'] = a.date
        os.makedirs(os.path.join(ROOT, 'photos', a.month), exist_ok=True)
        for stage, im in images:
            n = 1
            while True:
                src = 'photos/%s/sn%d-%s-%d.jpg' % (a.month, a.sn, (stage or 'photo').lower(), n)
                if not os.path.exists(os.path.join(ROOT, src)):
                    break
                n += 1
            im.save(os.path.join(ROOT, src), 'JPEG', quality=82, optimize=True)
            entry['photos'].append({'src': src, 'stage': stage, 'caption': a.caption.strip()})

    entries.sort(key=lambda x: (x['month'], x['sn']))
    with open(os.path.join(ROOT, 'actions.js'), 'w', encoding='utf-8') as f:
        f.write(HEAD + 'window.SKPOM_ACTIONS = ' + json.dumps(entries, ensure_ascii=False, indent=1) + ';\n')
    print('%s (SN %d), %s: %s' % (machine['name'], a.sn, a.month,
          'removed' if a.remove else '%d photo(s) published' % len(entry['photos'])))


if __name__ == '__main__':
    main()
