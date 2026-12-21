"""Build the offline directory and ETOPO fallback. See README for inputs."""
import csv
import gzip
import math
import json
import pathlib
import sys
import unicodedata
import zipfile

base = pathlib.Path('.cache')
public = pathlib.Path('public')


def records(name):
    with zipfile.ZipFile(base / (name + '.zip')) as archive:
        with archive.open(name + '.txt') as source:
            for line in source:
                yield line.decode('utf8').rstrip('\r\n').split('\t')


def table(name):
    with (base / name).open(encoding='utf8') as f:
        for line in f:
            if not line.startswith('#') and line.strip():
                yield line.rstrip('\r\n').split('\t')


def fold(s):
    return ''.join(c for c in unicodedata.normalize('NFD', s.lower().strip())
                   if not unicodedata.combining(c))


# Check the actual release. These populated places can be absent below 500.
destinations = [
    ('AT', 'Hallstatt'), ('AT', 'Innsbruck'), ('AT', 'Salzburg'),
    ('DE', 'Munich'), ('LI', 'Vaduz'), ('US', 'Santa Cruz'),
    ('ES', 'Santa Cruz'), ('US', 'Paris'), ('US', 'Atlanta'),
    ('CH', 'Zermatt'), ('NO', 'Reine'), ('IT', 'Monterosso al Mare'),
    ('IT', 'Manarola'), ('IT', 'Corniglia'), ('IT', 'Vernazza'), ('IT', 'Riomaggiore')
]


def verify(rows):
    names = {(c[8], c[1]) for c in rows}
    missing = [town for town in destinations if town not in names]
    if not any(c[8] == 'US' and c[10] == 'TX' and c[1] == 'Paris' for c in rows):
        missing.append(('US.TX', 'Paris'))
    print('Missing destinations:', missing, flush=True)
    return missing


def core():
    rows = list(records('cities500'))
    if not verify(rows):
        return rows
    wanted = {c[0] for c in rows}
    rows.clear()
    # Scan class P once, splitting the long tail into temporary buckets on disk.
    # A query for any country uses the same prefix buckets.
    shards = public / 'villages'
    shards.mkdir(exist_ok=True)
    from contextlib import ExitStack
    with ExitStack() as stack:
        buckets = [stack.enter_context((base/f'villages-{i}.tsv').open('wb')) for i in range(256)]
        source = stack.enter_context(zipfile.ZipFile(base / 'allCountries.zip'))
        for line in source.open('allCountries.txt'):
            if b'\tP\t' not in line:
                continue
            c = line.split(b'\t')
            if c[6] != b'P':
                continue
            pop = int(c[14])
            if (c[0].decode() in wanted or c[7] == b'PPLC' or pop >= 500 or
                    (pop and c[3].count(b',') >= 10) or
                    (c[8].decode(), c[1].decode()) in destinations):
                rows.append(line.decode('utf8').rstrip('\r\n').split('\t'))
                continue
            # Retain the native name and alternate romanization when they differ.
            # Group by three leading code points. No typed text goes into URLs.
            name = c[1].decode()
            canonical = fold(name)
            ascii_name = fold(c[2].decode())
            for key_name in (canonical, ascii_name) if ascii_name != canonical else (canonical,):
                if not key_name:
                    continue
                prefix = key_name[:3]
                shard = 0
                for ch in prefix:
                    shard = (shard * 31 + ord(ch)) & 255
                buckets[shard].write(b'\t'.join([key_name.encode(), c[8]+b'.'+c[10], c[4], c[5], c[14], c[1]]) + b'\n')
    if verify(rows):
        raise ValueError('Check the latest GeoNames release before publishing.')
    print('Building village shards', flush=True)
    for i in range(256):
        temp = base/f'villages-{i}.tsv'
        data = b''.join(sorted(temp.read_bytes().splitlines(keepends=True)))
        (shards / f'{i}.gz').write_bytes(gzip.compress(data, compresslevel=5, mtime=0))
        temp.unlink()
    return rows


def aliases(c):
    name = fold(c[1])
    extra = [c[2], *c[3].split(',')]
    if (c[8], name) == ('DE', 'munich'):
        extra.extend(('München', 'Muenchen', 'Múnich'))
    names = dict.fromkeys(fold(v) for v in extra)
    return '|'.join(a for a in names if a and a != name and
                    (a.isascii() or all(not ch.isalpha() or 'LATIN' in unicodedata.name(ch, '') for ch in a)))


def nations(rows):
    # Natural Earth label points are guaranteed map locations for territories
    # without a national capital. Prefer the actual seat whenever one exists.
    # GeoNames PCLD records for islands absent at Natural Earth's 1:50m scale.
    locations = {'BV': (-54.43333, 3.4), 'UM': (5.875, -162.057)}
    for layer in ('units', 'countries'):
        for feature in json.loads((base / (layer+'.json')).read_text(encoding='utf8'))['features']:
            p = feature['properties']
            locations[p['ISO_A2_EH']] = (p['LABEL_Y'], p['LABEL_X'])
    by_country = {}
    for c in rows:
        by_country.setdefault(c[8], []).append(c)
    countries = []
    for r in table('countryInfo.txt'):
        cc, iso, name, capital = r[0], r[1], r[4].strip(), r[5].strip()
        if cc in ('AN','CS','YU'):
            continue
        cities = by_country.get(cc, [])
        seat = next((p for p in cities if capital and fold(capital) == fold(p[1])), None)
        if not seat:
            seat = next((p for p in cities if p[7] == 'PPLC'), None)
        if seat:
            capital = seat[1]
            lat, lon = map(float, seat[4:6])
        else:
            if cc == 'EH':
                capital, lat, lon = 'Laayoune', 27.1418, -13.18797
            elif cc == 'IO':
                capital, lat, lon = 'Diego Garcia', -7.31264, 72.45161
            else:
                lat, lon = locations[cc]
                capital = ''
        countries.append([cc, iso, name, capital, int(r[7] or 0), lat, lon])
    return countries


def airports(metadata, cities):
    # GeoNames admin1 codes and OurAirports subdivisions use different systems.
    # Join to a nearby municipality where possible and keep the two code
    # systems distinct for the remaining facilities.
    regions = dict(metadata['regions'])
    by_name = {(key[:2], fold(name)): key for key, name in regions.items() if name}
    with (base / 'regions.csv').open(encoding='utf-8-sig') as file:
        subdivisions = {r['code']: r['name'] for r in csv.DictReader(file)
                        if r['local_code'] != 'U-A'}
    municipalities = {}
    for region_id, lat, lon, pop, name, _ in cities:
        key = metadata['regions'][int(region_id)][0]
        point = (key, int(lat) / 1e5, int(lon) / 1e5, int(pop))
        municipalities.setdefault((key[:2], fold(name)), []).append(point)
    output = []
    with (base/'airports.csv').open(encoding='utf-8-sig') as file:
        for a in csv.DictReader(file):
            iata, icao, kind = a['iata_code'], a['icao_code'], a['type']
            hidden = kind in ('heliport','seaplane_base','balloonport','closed')
            if not (iata or (icao and (hidden or kind in ('large_airport','medium_airport')))):
                continue
            cc = a['iso_country']
            city = a['municipality'] or a['name']
            lat = round(float(a['latitude_deg']),5)
            lon = round(float(a['longitude_deg']),5)
            candidates = municipalities.get((cc, fold(city)), [])
            def distance(p):
                dx = (p[2] - lon) * math.cos(math.radians(lat))
                return math.hypot(p[1] - lat, dx)
            near = min(candidates, key=distance, default=None)
            if near and distance(near) > 1:
                near = None  # Distant homonym, over roughly 110 km away.
            region = near[0] if near else ''
            if not regions.get(region):
                iso = a['iso_region']
                label = subdivisions.get(iso, '')
                region = by_name.get((cc, fold(label)), cc + '.ISO-' + iso[3:])
                if label and region not in regions:
                    metadata['regions'].append([region, label])
                    regions[region] = label
            output.append([city, cc, lat, lon, iata, icao, a['name'], region[3:],
                           near[3] if near else 0, int(hidden)])
    return output

def compressed(name, text):
    raw = gzip.compress(text.encode('utf8'), compresslevel=7, mtime=0)
    (public / name).write_bytes(raw)
    print(name, len(raw))


def write_airports(metadata, cities):
    planes = airports(metadata, cities)
    print(len(planes), 'airports')
    compressed('airports.json.gz', json.dumps(planes, ensure_ascii=False, separators=(',', ':')))
    (public / 'places.json').write_text(
        json.dumps(metadata, ensure_ascii=False, separators=(',', ':')), encoding='utf8')


def build(rows):
    # Hallstatt village is smaller than the municipality visitors search for.
    # Statistics Austria, 31 Oct 2025, municipality 40709 (see CREDITS.md).
    for c in rows:
        if c[0] == '2776943':
            print('Hallstatt', c[4:6], 'locality', c[14], 'municipality 755')
            c[14] = '755'
    rows.sort(key=lambda c:-int(c[14]))
    admin = {r[0]:r[1] for r in table('admin1CodesASCII.txt')}
    regions = sorted(set(admin) | {c[8]+'.'+c[10] for c in rows})
    region_id = {code:i for i,code in enumerate(regions)}
    metadata = dict(countries=nations(rows), regions=[[s,admin.get(s,'')] for s in regions])
    print(len(rows), 'cities,', sum(c[8] == 'AT' for c in rows), 'Austrian')
    data = []
    for c in rows:
        code = region_id[c[8]+'.'+c[10]]
        lat,lon = (round(float(x)*100000) for x in c[4:6])
        data.append((code,lat,lon,c[14],c[1],aliases(c)))
    data.sort()
    write_airports(metadata, data)
    compressed('cities.tsv.gz','\n'.join('\t'.join(map(str,row)) for row in data))


def terrain():
    import numpy as np
    from PIL import Image
    import rasterio
    with rasterio.open(base/'dem.tif') as dem:
        h=dem.read(1,out_shape=(1440,2880),resampling=rasterio.enums.Resampling.bilinear)
        np.maximum(0,h).astype('<u2').tofile('public/heights.bin')
        sea=dem.read(1,out_shape=(2160,4320),resampling=rasterio.enums.Resampling.bilinear)
        y,x=np.gradient(sea)
        depth=np.clip(1+sea/7200,0,1)
        Image.fromarray(np.clip(depth*225+np.clip((x+y)*.14,-42,42),0,255).astype('uint8')).save('public/depth.jpg',quality=91)

if __name__ == '__main__':
    if '--terrain-only' not in sys.argv:
        build(core())
    if '--places-only' not in sys.argv:
        terrain()
