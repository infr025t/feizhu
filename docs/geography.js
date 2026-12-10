export const LINGSHUI = 'lingshui';
export const ZONES = [
  { id: 'campus', name: '大学城附近', center: [110.02, 18.40] },
  { id: 'outside', name: '大学城外', center: [110.02, 18.51] },
];

export const CONTINENTS = [
  { id: 'AS', name: '亚洲', center: [96, 48], bounds: [25, -12, 190, 85], color: '#bfd0a7' },
  { id: 'AF', name: '非洲', center: [19, 6], bounds: [-26, -38, 55, 39], color: '#e0c191' },
  { id: 'EU', name: '欧洲', center: [19, 54], bounds: [-27, 34, 65, 80], color: '#c7b8ce' },
  { id: 'SA', name: '南美洲', center: [-60, -19], bounds: [-85, -57, -32, 15], color: '#d6bd85' },
  { id: 'NA', name: '北美洲', center: [-102, 50], bounds: [-171, 5, -12, 85], color: '#b7c9aa' },
  { id: 'OC', name: '大洋洲', center: [149, -26], bounds: [110, -51, 188, 4], color: '#ddb7a3' },
];

const chinaGroups = new Map([
  ['西北', ['陕西', '甘肃', '青海', '宁夏', '新疆']],
  ['东北', ['辽宁', '吉林', '黑龙江']],
  ['华北', ['北京', '天津', '河北', '山西', '内蒙古']],
  ['西南', ['重庆', '四川', '贵州', '云南', '西藏']],
  ['华中', ['河南', '湖北', '湖南']],
  ['华南', ['广东', '广西', '海南', '中国香港', '中国澳门']],
  ['华东', ['上海', '江苏', '浙江', '安徽', '福建', '江西', '山东', '台湾']],
]);

export const DOMESTIC_GROUPS = [...chinaGroups.keys()];
export const regionName = (region) => typeof region === 'string' ? region : region.name;
export const placeKey = ({ country, city, zone }) => `${country}/${city}/${zone ?? ''}`;

export function domesticGroup(divisionName) {
  for (const [group, names] of chinaGroups) {
    if (names.some((name) => divisionName.startsWith(name))) return group;
  }
  return '';
}

export async function mapJson(name) {
  const response = await fetch(`./map/${name}.json`);
  if (!response.ok) throw new Error('无法读取地图数据。');
  return response.json();
}

export function customCity(place) {
  return { id: place.city, name: place.cityName, division: place.division, center: place.coordinates };
}

export function selectPosts(reviews, regions, leaf) {
  if (leaf.legacy) return reviews.filter((review) => review.region === leaf.id);
  const key = placeKey(leaf);
  const names = new Set(regions.filter(({ place }) => place && placeKey(place) === key).map(regionName));
  return reviews.filter((review) => names.has(review.region));
}
