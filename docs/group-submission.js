import { normalizeSubmission, submissionKinds } from './submissions.js?v=20261215-2';
import { categoryOptions } from './packaged-catalog.js?v=2';

const header = '【肥猪俱乐部投稿】';
const divider = '【评价正文】';
const allowed = new Set(['名称', '类型', '地区', '栏目', '地点', '评分']);

// Plain text for people to read in QQ. Never include account, approval or image metadata.
export function formatGroupSubmission(input, categories) {
  const review = normalizeSubmission(input);
  const lines = [header, '名称｜' + review.restaurant, '类型｜' + submissionKinds[review.kind]];
  if (review.region) lines.push('地区｜' + review.region);
  if (review.category) {
    const section = categoryOptions(categories).find(({ id }) => id === review.category);
    if (!section) throw new Error('请重新选择食品栏目。');
    lines.push('栏目｜' + section.name);
  }
  if (review.location) lines.push('地点｜' + review.location);
  lines.push('评分｜' + review.rating.toFixed(1) + ' / 10', '', divider, review.body);
  return lines.join('\n');
}

export function parseGroupSubmission(text, categories) {
  const lines = text.trim().replace(/\r\n?/g, '\n').split('\n');
  const split = lines.findIndex((line) => line.trim() === divider);
  if (lines[0] !== header || split < 1) throw new Error('请粘贴完整的群投稿，保留开头的「肥猪俱乐部投稿」和「评价正文」标记。');
  const fields = new Map();
  for (const raw of lines.slice(1, split)) {
    const line = raw.trim();
    if (!line) continue;
    const at = line.search(/[｜|：:]/);
    const key = line.slice(0, at).trim();
    if (at < 1 || !allowed.has(key) || fields.has(key)) throw new Error('投稿中有重复或无法识别的字段，请核对原稿。');
    fields.set(key, line.slice(at + 1).trim());
  }
  const kind = Object.keys(submissionKinds).find((id) => submissionKinds[id] === fields.get('类型'));
  if (!kind) throw new Error('无法识别评价类型，请核对原稿。');
  if ((kind !== 'packaged' && fields.has('栏目')) || (['packaged', 'delivery'].includes(kind) && fields.has('地区'))) {
    throw new Error('地区或栏目与评价类型不符，请核对原稿。');
  }
  let category;
  if (kind === 'packaged') {
    const matches = categoryOptions(categories).filter(({ name }) => name === fields.get('栏目'));
    if (matches.length !== 1) throw new Error('食品栏目不存在或名称重复，请核对栏目，或用「新增评价」手动录入。');
    category = matches[0].id;
  }
  return normalizeSubmission({
    kind, category, restaurant: fields.get('名称'), region: fields.get('地区'), location: fields.get('地点'),
    rating: fields.get('评分')?.replace(/\s*\/\s*10$/, ''), body: lines.slice(split + 1).join('\n'),
  });
}
