"""Build the browser's atlas from Natural Earth GeoJSON 5.1.2.

Usage: python tools/build-map-data.py <directory containing source GeoJSON files>
"""

import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path


SOURCE = Path(sys.argv[1])
OUTPUT = Path(__file__).resolve().parents[1] / 'docs' / 'map'
CONTINENTS = {
    'Asia': 'AS', 'Africa': 'AF', 'Europe': 'EU', 'South America': 'SA',
    'North America': 'NA', 'Oceania': 'OC', 'Antarctica': 'AN',
}
CHINESE_DIVISIONS = {
    'HKG': ('CN-HK', '中国香港'),
    'MAC': ('CN-MO', '中国澳门'),
    'TWN': ('CN-TW', '台湾省'),
}
DIRECT_TO_CITY = {'JPN', 'SGP'}


def features(name):
    return json.loads((SOURCE / f'{name}.geojson').read_text(encoding='utf-8'))['features']


def compact_point(pair):
    return [round(value, 3) for value in pair]


def simplify(points, tolerance):
    if len(points) <= 2:
        return points
    ax, ay = points[0]
    bx, by = points[-1]
    dx, dy = bx - ax, by - ay
    denominator = dx * dx + dy * dy
    best = tolerance * tolerance
    split = 0
    for index, (x, y) in enumerate(points[1:-1], start=1):
        t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / denominator)) if denominator else 0
        distance = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2
        if distance > best:
            best, split = distance, index
    if not split:
        return [points[0], points[-1]]
    return simplify(points[:split + 1], tolerance)[:-1] + simplify(points[split:], tolerance)


def compact_shape(geometry, tolerance):
    if not geometry:
        return []
    polygons = geometry['coordinates']
    if geometry['type'] == 'Polygon':
        polygons = [polygons]
    if geometry['type'] not in ('Polygon', 'MultiPolygon'):
        return []
    result = []
    for polygon in polygons:
        simplified = [[compact_point(point) for point in simplify(ring, tolerance)] for ring in polygon]
        if len(simplified[0]) >= 4:
            result.append([ring for ring in simplified if len(ring) >= 4])
    return result


def key(name):
    name = unicodedata.normalize('NFKD', name or '').casefold()
    return re.sub(r'[^a-z0-9]', '', name)


def in_ring(x, y, ring):
    inside = False
    for (ax, ay), (bx, by) in zip(ring, ring[1:]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            inside = not inside
    return inside


def in_shape(point, shape):
    x, y = point
    for outer, *holes in shape:
        xs, ys = zip(*outer)
        if min(xs) <= x <= max(xs) and min(ys) <= y <= max(ys) and in_ring(x, y, outer):
            if not any(in_ring(x, y, ring) for ring in holes):
                return True
    return False


def write(name, value):
    (OUTPUT / f'{name}.json').write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    countries = {}
    divisions = defaultdict(dict)
    aliases = defaultdict(dict)
    extra_polygons = []
    for feature in features('ne_50m_admin_0_countries'):
        info = feature['properties']
        code = info['ADM0_A3']
        center = compact_point([info['LABEL_X'], info['LABEL_Y']])
        if code in CHINESE_DIVISIONS:
            division, name = CHINESE_DIVISIONS[code]
            shape = compact_shape(feature['geometry'], 0.025)
            divisions['CHN'][division] = {'id': division, 'name': name, 'center': center, 'shape': shape}
            extra_polygons.extend(shape)
            continue
        countries[code] = {
            'id': code,
            'name': '中国' if code == 'CHN' else info['NAME_ZH'] or info['NAME'],
            'continent': CONTINENTS.get(info['CONTINENT'], 'OC'),
            'center': center,
            'shape': compact_shape(feature['geometry'], 0.09),
        }
    countries['CHN']['shape'].extend(extra_polygons)

    for feature in features('ne_10m_admin_1_states_provinces'):
        info = feature['properties']
        code = info['adm0_a3']
        if code not in countries or code in DIRECT_TO_CITY:
            continue
        division = info['adm1_code']
        center = compact_point([info['longitude'], info['latitude']])
        divisions[code][division] = {
            'id': division,
            'name': info['name_zh'] or info['name_en'] or info['name'],
            'center': center,
            'shape': compact_shape(feature['geometry'], 0.035),
        }
        for name in (info['name'], info['name_en'], info['name_alt'], info['gn_name']):
            if key(name):
                aliases[code].setdefault(key(name), division)

    cities = defaultdict(list)
    for feature in features('ne_10m_populated_places'):
        info = feature['properties']
        previous_code = info['ADM0_A3']
        code = 'CHN' if previous_code in CHINESE_DIVISIONS else previous_code
        if code not in countries or not feature['geometry']:
            continue
        point = compact_point(feature['geometry']['coordinates'])
        special = CHINESE_DIVISIONS.get(previous_code)
        province = special[0] if special else aliases[code].get(key(info['ADM1NAME']), '')
        if not province and code not in DIRECT_TO_CITY:
            province = next((item['id'] for item in divisions[code].values() if in_shape(point, item['shape'])), '')
        name = info['NAME_ZH'] or info['NAME']
        city = str(info['NE_ID'])
        if code == 'CHN' and info['NAMEASCII'] in ('Haikou', 'Sanya'):
            city = info['NAMEASCII'].lower()
        cities[code].append({'id': city, 'name': name, 'division': province, 'center': point})

    cities['CHN'].append({'id': 'lingshui', 'name': '陵水', 'division': 'CHN-1775', 'center': [110.022, 18.5]})
    write('world', list(countries.values()))
    for code in countries:
        write(code, {'divisions': list(divisions[code].values()), 'cities': cities[code]})


if __name__ == '__main__':
    main()
