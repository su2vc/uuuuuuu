"""Synchronize complete administrative datasets into country-sized static files."""
import argparse
import hashlib
import concurrent.futures
from collections import Counter
import json
import re
import unicodedata
from pathlib import Path
import time
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1] / 'public/pages/travel-journal/boundaries'
AGENT = 'TravelJournalBoundarySync/1.0'

# geoBoundaries supplies French régions, while Natural Earth keys France by département.
# https://fr.china-embassy.gov.cn/zgzfg/zgsg/lsqwc/qt/
REGION_NAMES_ZH = {
    'FR-IDF': '法兰西岛', 'FR-CVL': '中央—卢瓦尔河谷', 'FR-BFC': '勃艮第—弗朗什—孔泰',
    'FR-NOR': '诺曼底', 'FR-HDF': '上法兰西', 'FR-GES': '大东部',
    'FR-PDL': '卢瓦尔河地区', 'FR-BRE': '布列塔尼', 'FR-NAQ': '新阿基坦',
    'FR-OCC': '奥克西塔尼', 'FR-ARA': '奥弗涅—罗讷—阿尔卑斯',
    'FR-PAC': '普罗旺斯—阿尔卑斯—蓝色海岸', 'FR-20R': '科西嘉',
}


def download(url):
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': AGENT})
            with urllib.request.urlopen(request, timeout=45) as response:
                return json.load(response)
        except Exception:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    temporary.replace(path)


def simplify_line(points, tolerance=0.005):
    if len(points) < 5:
        return points
    kept = {0, len(points) - 1}
    pending = [(0, len(points) - 1)]
    while pending:
        start, end = pending.pop()
        ax, ay = points[start]
        bx, by = points[end]
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        maximum, selected = tolerance * tolerance, None
        for index in range(start + 1, end):
            px, py = points[index]
            ratio = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / length)) if length else 0
            distance = (px - ax - ratio * dx) ** 2 + (py - ay - ratio * dy) ** 2
            if distance > maximum:
                maximum, selected = distance, index
        if selected is not None:
            kept.add(selected)
            pending.extend([(start, selected), (selected, end)])
    result = [points[index] for index in sorted(kept)]
    return result if len(result) >= 4 else points


def geometry_shape(geometry):
    polygons = [geometry['coordinates']] if geometry['type'] == 'Polygon' else geometry['coordinates']
    output = []
    for polygon in polygons:
        rings = []
        for ring in polygon:
            points = [[round(float(point[0]), 5), round(float(point[1]), 5)] for point in ring]
            points = [point for index, point in enumerate(points) if index == 0 or point != points[index - 1]]
            if points and points[0] != points[-1]:
                points.append(points[0])
            if len(points) >= 4:
                rings.append(simplify_line(points))
        if rings:
            output.append(rings)
    return {'type': 'MultiPolygon', 'coordinates': output}


def center(geometry):
    # Find a point inside the largest polygon, including concave coasts and holes.
    polygon = max(geometry['coordinates'], key=lambda rings: abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(rings[0], rings[0][1:]))))
    ys = [point[1] for point in polygon[0]]
    low, high = min(ys), max(ys)
    best = (0, polygon[0][0])
    for fraction in [0.5, 0.4, 0.6, 0.3, 0.7]:
        y = low + (high - low) * fraction
        intersections = []
        for ring in polygon:
            for a, b in zip(ring, ring[1:]):
                if (a[1] > y) != (b[1] > y):
                    intersections.append(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]))
        intersections.sort()
        for left, right in zip(intersections[::2], intersections[1::2]):
            if right - left > best[0]:
                best = (right - left, [(left + right) / 2, y])
    return [round(value, 5) for value in best[1]]


def feature(identifier, name, country, level, geometry, **properties):
    shape = geometry_shape(geometry)
    return {'type': 'Feature', 'id': identifier, 'properties': {
        'id': identifier, 'name': name, 'countryCode': country, 'level': level,
        'center': center(shape), **properties,
    }, 'geometry': shape}


def collection(features):
    unique = {}
    for item in features:
        identifier = item['id']
        if identifier in unique:
            unique[identifier]['geometry']['coordinates'].extend(item['geometry']['coordinates'])
            unique[identifier]['properties']['center'] = center(unique[identifier]['geometry'])
        else:
            unique[identifier] = item
    return {'type': 'FeatureCollection', 'features': list(unique.values())}


def region_key(properties, codes):
    code = properties.get('shapeISO')
    if code and code not in ['nan', 'None', '-99'] and codes[code] == 1:
        return code
    name = properties['shapeName'].strip().casefold()
    return 'name-' + hashlib.sha256(name.encode()).hexdigest()[:16]


def sync_country(metadata, reuse=False):
    iso = metadata['boundaryISO']
    path = ROOT / 'countries' / f'{iso}.json'
    if reuse and path.exists():
        data = json.loads(path.read_text())
    else:
        url = metadata['simplifiedGeometryGeoJSON'].replace('https://github.com/', 'https://media.githubusercontent.com/media/').replace('/raw/', '/')
        data = download(url)
        codes = Counter(row['properties'].get('shapeISO') for row in data['features'])
        data = collection([feature(
            f"gb:{iso}:ADM1:{region_key(row['properties'], codes)}", row['properties']['shapeName'], iso, 'ADM1', row['geometry'],
            code=row['properties'].get('shapeISO', ''), previousId=f"gb:{iso}:ADM1:{row['properties']['shapeID']}",
        ) for row in data['features'] if row['geometry']['type'] in ['Polygon', 'MultiPolygon']])
        write(path, data)
    print(f'{iso} {len(data["features"])} regions', flush=True)
    return iso, {'path': f'countries/{iso}.json', 'count': len(data['features']), 'source': 'geoBoundaries',
                 'sourceUrl': metadata['gjDownloadURL'], 'license': metadata['boundaryLicense'], 'year': metadata['boundaryYearRepresented']}


def sync_china(reuse=False):
    provinces = download('https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json')
    rows = []
    for row in provinces['features']:
        properties = row['properties']
        if not properties.get('name') or not properties.get('adcode'):
            continue
        code = properties['adcode']
        rows.append(feature(f'cn:{code}', properties['name'], 'CHN', 'ADM1', row['geometry'], adcode=str(code), children=properties.get('childrenNum', 0)))
    write(ROOT / 'countries/CHN.json', collection(rows))

    def province_cities(province):
        code = province['properties']['adcode']
        path = ROOT / 'china' / f'{code}.json'
        if reuse and path.exists():
            data = json.loads(path.read_text())
        else:
            source = download(f'https://geo.datav.aliyun.com/areas_v3/bound/{code}_full.json')
            data = collection([feature(
                f"cn:{row['properties']['adcode']}", row['properties']['name'], 'CHN', 'ADM2', row['geometry'],
                adcode=str(row['properties']['adcode']), parent=province['properties']['id'],
            ) for row in source['features'] if row['properties'].get('name') and row['properties'].get('level') == 'city'])
            if data['features']:
                write(path, data)
        if not data['features'] and path.exists():
            path.unlink()
        return province['properties']['id'], {'path': f'china/{code}.json', 'count': len(data['features'])}

    children = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for identifier, entry in pool.map(province_cities, [row for row in rows if row['properties']['children']]):
            if entry['count']:
                children[identifier] = entry
    return {'path': 'countries/CHN.json', 'count': len(rows), 'source': '阿里云 DataV.GeoAtlas',
            'sourceUrl': 'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json', 'license': 'DataV.GeoAtlas data attribution', 'year': '', 'children': children}


def localize_regions(index, names):
    def normalized(value):
        text = unicodedata.normalize('NFKD', value or '').encode('ascii', 'ignore').decode().lower()
        return re.sub(r'[^a-z0-9]', '', re.sub(r'\b(province|prefecture|governorate|region|state|metropolis)\b', '', text))
    by_code, by_name = {}, {}
    for row in names['features']:
        properties = row['properties']
        if not properties.get('name_zh'):
            continue
        code = properties.get('iso_3166_2')
        if code and code != '-99':
            by_code[code] = properties['name_zh']
        for key in ['name', 'name_en', 'name_alt']:
            if properties.get(key):
                by_name[(properties.get('adm0_a3'), normalized(properties[key]))] = properties['name_zh']
    by_code.update(REGION_NAMES_ZH)
    for path in (ROOT / 'countries').glob('*.json'):
        if path.stem == 'CHN':
            continue
        data = json.loads(path.read_text())
        for row in data['features']:
            properties = row['properties']
            original = properties.get('english', properties['name'])
            translation = by_code.get(properties.get('code')) or by_name.get((path.stem, normalized(original)))
            if translation:
                properties.update(english=original, name=translation)
        write(path, data)
    taiwan = ROOT / 'countries/TWN.json'
    if taiwan.exists():
        data = json.loads(taiwan.read_text())
        for row in data['features']:
            row['properties'].update(countryCode='CHN', level='ADM2', parent='cn:710000')
        write(ROOT / 'china/710000.json', data)
        index['CHN']['children']['cn:710000'] = {'path': 'china/710000.json', 'count': len(data['features'])}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--reuse-downloads', action='store_true')
    options = parser.parse_args()
    world_path = Path(tempfile.gettempdir()) / ('travel-world.json')
    catalog_path = Path(tempfile.gettempdir()) / ('travel-catalog.json')
    world = json.loads(world_path.read_text()) if options.reuse_downloads and world_path.exists() else download('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson')
    catalog = json.loads(catalog_path.read_text()) if options.reuse_downloads and catalog_path.exists() else download('https://www.geoboundaries.org/api/current/gbOpen/ALL/ADM1/')
    by_iso = {}
    populations = {}
    index = {}
    for row in world['features']:
        properties = row['properties']
        iso = properties['ISO_A3_EH'] if properties['ISO_A3_EH'] != '-99' else properties['ADM0_A3']
        iso = {'KOS': 'XKX', 'SDS': 'SSD'}.get(iso, iso)
        name = properties.get('NAME_ZH') or properties['NAME']
        item = feature(f'country:{iso}', name, iso, 'ADM0', row['geometry'], iso2=properties['ISO_A2_EH'], english=properties['NAME_EN'])
        if iso in by_iso:
            geometry = by_iso[iso]['geometry']
            geometry['coordinates'].extend(item['geometry']['coordinates'])
            if properties['POP_EST'] > populations[iso]:
                by_iso[iso]['properties'] = item['properties']
        else:
            by_iso[iso] = item
        populations[iso] = max(populations.get(iso, 0), properties['POP_EST'])
    countries = list(by_iso.values())
    for item in countries:
        properties = item['properties']
        properties['center'] = center(item['geometry'])
        index[properties['countryCode']] = {'name': properties['name'], 'iso2': properties['iso2'], 'english': properties['english']}
    write(ROOT / 'world.json', collection(countries))
    failures = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        jobs = {pool.submit(sync_country, item, options.reuse_downloads): item for item in catalog if item['boundaryISO'] != 'CHN'}
        for job in concurrent.futures.as_completed(jobs):
            item = jobs[job]
            try:
                iso, data = job.result()
                index.setdefault(iso, {'name': item['boundaryName'], 'english': item['boundaryName']}).update(data)
            except Exception as error:
                failures.append(item['boundaryISO'])
                print(f"FAILED {item['boundaryISO']} {error}", flush=True)
    index['CHN'].update(sync_china(options.reuse_downloads))
    names_path = Path(tempfile.gettempdir()) / ('travel-region-names.json')
    names = json.loads(names_path.read_text()) if options.reuse_downloads and names_path.exists() else download('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson')
    localize_regions(index, names)
    digest = hashlib.sha256()
    for path in sorted(ROOT.rglob('*.json')):
        if path.name != 'catalog.json':
            digest.update(path.read_bytes())
    write(ROOT / 'catalog.json', {'version': 1, 'revision': digest.hexdigest()[:16], 'countries': index, 'worldSource': 'https://www.naturalearthdata.com/', 'failedCountries': failures})
    print(json.dumps({'countries': len(index), 'countryDatasets': sum('path' in item for item in index.values()), 'failures': failures}, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
