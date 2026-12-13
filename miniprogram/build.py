import argparse
import json
import re
import shutil
import tarfile
import tempfile
from pathlib import Path
from urllib.request import urlopen

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
WEB = ROOT.parent / 'docs'
DIST = ROOT / 'dist'
PHOTO = re.compile(r'\./assets/reviews/([a-f0-9]{64}\.(?:webp|jpg))\Z')
DATA_FILES = {'reviews.json', 'regions.json', 'packaged.json'}
DATA_ARCHIVE = 'https://codeload.github.com/infr025t/feizhu_reviews/tar.gz/refs/heads/main'
PACKAGE_LIMIT = 2_000_000
DETAIL_PHOTO_LIMIT = 1_760_000


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def download_content(directory):
    with urlopen(DATA_ARCHIVE, timeout=45) as response, tarfile.open(fileobj=response, mode='r|gz') as archive:
        for member in archive:
            _, _, relative = member.name.partition('/')
            if not member.isfile() or (relative not in DATA_FILES and not PHOTO.fullmatch('./' + relative)):
                continue
            path = directory / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(member) as source, path.open('wb') as target:
                shutil.copyfileobj(source, target)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def module(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    compact = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    # Keep large datasets as strings so the developer tools do not expand each coordinate as JavaScript.
    literal = json.dumps(compact, ensure_ascii=False).replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
    path.write_text(f'export default JSON.parse({literal});\n', encoding='utf-8')


def make_jpeg(source, output, size, quality=87):
    output.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as original:
        image = ImageOps.exif_transpose(original)
        image.thumbnail(size, Image.Resampling.LANCZOS)
        image.convert('RGB').save(output, format='JPEG', quality=quality, optimize=True)


def review_paths(review):
    images = review.get('images')
    values = [review.get('image'), *(images if isinstance(images, list) else [])]
    paths = []
    for value in values:
        match = PHOTO.fullmatch(value) if isinstance(value, str) else None
        if match and match.group(1) not in paths:
            paths.append(match.group(1))
    return paths


def detail_photo_sources(stage, photos, galleries):
    sources = {name: photos / name for gallery in galleries for name in gallery}
    # DevTools omitted local WebP files from the uploaded details packages.
    # Convert only the staged copies and budget the actual packaged bytes.
    for name, source in sources.items():
        if source.suffix == '.webp':
            jpeg = stage.parent / 'detail-jpegs' / f'{source.stem}-webp.jpg'
            make_jpeg(source, jpeg, (960, 960), quality=86)
            sources[name] = jpeg
    sizes = {name: path.stat().st_size for name, path in sources.items()}
    limits = {}
    for gallery in galleries:
        if sum(sizes[name] for name in gallery) > DETAIL_PHOTO_LIMIT:
            budget = DETAIL_PHOTO_LIMIT // len(gallery)
            for name in gallery:
                limits[name] = min(limits.get(name, budget), budget)
    for name, budget in limits.items():
        if sizes[name] <= budget:
            continue
        compact = stage.parent / 'compact-photos' / f'{sources[name].stem}-mini.jpg'
        for edge in (960, 720, 540, 380, 240, 150):
            make_jpeg(photos / name, compact, (edge, edge))
            if compact.stat().st_size <= budget:
                sources[name] = compact
                break
        else:
            raise ValueError(f'配图 {name} 无法压缩到小程序分包容量内。')
    return sources


def photos_and_details(stage, reviews, photos):
    names = {review['id']: review_paths(review) for review in reviews}
    sources = detail_photo_sources(stage, photos, names.values())
    sizes = {name: path.stat().st_size for name, path in sources.items()}
    package_assets, package_posts, size = set(), [], 0
    packages = []

    def flush():
        package = f'details{len(packages)}'
        route = f'/{package}/index'
        target = stage / package
        shutil.copytree(ROOT / 'templates/detail', target)
        for name in sorted(package_assets):
            (target / 'assets').mkdir(exist_ok=True)
            shutil.copyfile(sources[name], target / 'assets' / sources[name].name)
        for review in package_posts:
            review['detailRoute'] = route
            review['photos'] = [f'/{package}/assets/{sources[name].name}' for name in names[review['id']]]
        packages.append({'root': package, 'pages': ['index']})

    thumbs = {}
    for review in reviews:
        attachments = names[review['id']]
        added = sum(sizes[name] for name in attachments if name not in package_assets)
        if package_posts and size + added > DETAIL_PHOTO_LIMIT:
            flush()
            package_assets, package_posts, size = set(), [], 0
            added = sum(sizes[name] for name in attachments)
        package_assets.update(attachments)
        package_posts.append(review)
        size += added
        review['thumb'] = '/assets/placeholder.jpg'
        if attachments:
            source = attachments[0]
            thumb = f'{source.rsplit(".", 1)[0]}.jpg'
            path = stage / 'assets/thumbs' / thumb
            thumbs[path] = photos / source
            review['thumb'] = f'/assets/thumbs/{thumb}'
    if package_posts:
        flush()
    # Leave room in the main package for more posts without touching gallery images.
    for size, quality in [((360, 260), 85), ((320, 240), 80), ((260, 190), 77), ((200, 150), 75)]:
        for path, source in thumbs.items():
            make_jpeg(source, path, size, quality)
        if sum(path.stat().st_size for path in thumbs) <= 820_000:
            break
    return packages


def thin(shape, step):
    if step == 1:
        return shape
    return [[ring[::min(step, max(1, len(ring) // 4))] for ring in polygon] for polygon in shape]


def browser_module(name, target, imports='./'):
    content = (WEB / name).read_text(encoding='utf-8')
    content = re.sub(r"""(from ['"])\./([^?'"]+)(?:\?v=[^'"]+)?(['"])""",
                     lambda m: m[1] + imports + m[2] + m[3], content)
    (target / name).write_text(content, encoding='utf-8')


def maps(stage, regions):
    target = stage / 'atlas'
    shutil.copytree(ROOT / 'templates/atlas', target)
    # Only the atlas uses the camera, marker layout and geographic totals.
    browser_module('atlas-core.js', target, '../shared/')
    world = read(WEB / 'map/world.json')
    countries = {path.stem: read(path) for path in sorted((WEB / 'map').glob('*.json')) if path.stem != 'world'}
    detailed = {(place['country'], place['division']) for region in regions if isinstance(region, dict)
                and (place := region.get('place')) and place.get('division')}
    for step in [1, 2, 3, 4, 6, 10, 16, 24]:
        compact = {
            key: {
                'cities': [[item['id'], item['name'], item['division'], item['center']] for item in country['cities']],
                'divisions': [[item['id'], item['name'], item['center'], thin(item.get('shape') or [],
                              max(1, step // 8) if (key, item['id']) in detailed else step)]
                              for item in country['divisions']],
            }
            for key, country in countries.items()
        }
        module(target / 'world.js', [{**country, 'shape': thin(country['shape'], min(step, 3))} for country in world])
        module(target / 'countries.js', compact)
        if sum(path.stat().st_size for path in target.rglob('*') if path.is_file()) <= 1_700_000:
            return {'root': 'atlas', 'pages': ['index']}
    raise ValueError('地图分包超过微信容量。')


def build(stage, data):
    shutil.copytree(ROOT / 'src', stage, dirs_exist_ok=True)
    assets = stage / 'assets'
    make_jpeg(WEB / 'assets/hainan-chicken.png', assets / 'hero.jpg', (1000, 730))
    make_jpeg(WEB / 'assets/review-placeholder.png', assets / 'placeholder.jpg', (680, 460))
    group = read(WEB / 'group.json')
    qr = WEB / group['qr']
    shutil.copyfile(qr, assets / 'group-full.jpg')
    reviews = read(data / 'reviews.json')
    packages = photos_and_details(stage, reviews, data / 'assets/reviews')
    regions = read(data / 'regions.json')
    packages.append(maps(stage, regions))
    module(stage / 'shared/data.js', {'reviews': reviews, 'regions': regions,
                                     'categories': read(data / 'packaged.json'), 'group': group})
    for name in ['draw', 'geography', 'dining-service', 'packaged-catalog', 'review-store', 'review-list', 'submissions', 'wechat-config']:
        browser_module(f'{name}.js', stage / 'shared')
    config = read(stage / 'app.json')
    config['subpackages'] = packages
    write(stage / 'app.json', config)
    limits = {'main': 0, **{p['root']: 0 for p in packages}}
    for path in stage.rglob('*'):
        if path.is_file():
            root = path.relative_to(stage).parts[0]
            limits[root if root in limits else 'main'] += path.stat().st_size
    if max(limits.values()) >= PACKAGE_LIMIT or sum(limits.values()) >= 20_000_000:
        raise ValueError(f'分包容量超过微信限制：{limits}')
    print(f'Packaged {len(reviews)} reviews. Bytes by package: {limits}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='构建肥猪俱乐部微信小程序。')
    parser.add_argument('--content-dir', type=Path, help='使用已检出的评价仓库目录，省略时下载 main 分支快照。')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='feizhu-build-', dir=ROOT) as temporary:
        staged = Path(temporary) / 'mini'
        data = args.content_dir if args.content_dir is not None else Path(temporary) / 'content'
        if args.content_dir is None:
            download_content(data)
        build(staged, data)
        (staged / '.feizhu-build').touch()
        if DIST.exists():
            if DIST.resolve() != ROOT / 'dist' or not (DIST / '.feizhu-build').is_file():
                raise ValueError(f'拒绝覆盖非本构建脚本输出的目录 {DIST}')
            shutil.rmtree(DIST)
        # DevTools watches app.json. Expose the new manifest and pages together.
        staged.rename(DIST)
