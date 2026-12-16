import { diningServiceLabels } from './dining-service.js?v=20261211-1';
import { reviewRepository } from './review-store.js?v=1';

const legacyRepository = 'infr025t/feizhu';
const issuePage = (repository) => `https://github.com/${repository}/issues`;
const prefix = '[食评投稿]';
const marker = '<!-- feizhu-review:v1 -->';
const guestMarker = '<!-- feizhu-guest:v1 -->';
const guestStart = guestMarker + '\n网页访客投稿，站点账号代为提交。内容未经审核，不代表账号持有人的观点。\n\n```json\n';
const guestEnd = '\n```';
export const submissionKinds = { ...diningServiceLabels, packaged: '预包装食品' };
export const draftKey = 'feizhu-submission-draft-v1';

// Keep unfinished fields as text. A region name and category ID survive reordering.
export function submissionDraft(input) {
  const data = {};
  for (const [name, limit] of Object.entries({ rating: 16, restaurant: 100, location: 80, body: 6000, region: 45, category: 100 })) {
    data[name] = typeof input?.[name] === 'string' ? input[name].slice(0, limit) : '';
  }
  if (![data.rating, data.restaurant, data.location, data.body].some((value) => value.trim())) return null;
  data.kind = Object.prototype.hasOwnProperty.call(submissionKinds, input.kind) ? input.kind : 'dining';
  return data;
}
const fields = { kind: '类型', restaurant: '名称', region: '地区', category: '食品栏目', location: '说明地点', rating: '评分' };

export function normalizeSubmission(input) {
  const clean = (name) => typeof input[name] === 'string' ? input[name].trim() : '';
  const kind = clean('kind');
  const restaurant = clean('restaurant');
  const location = clean('location');
  const body = clean('body');
  const region = clean('region');
  const category = clean('category');
  const ratingText = clean('rating');
  const rating = Number(ratingText);
  const dining = kind === 'dining' || kind === 'both';
  const validFields = [[restaurant, 100], [location, 80], [region, 45], [category, 100]]
    .every(([value, limit]) => value.length <= limit && !/[\r\n]/.test(value));
  if (!Object.prototype.hasOwnProperty.call(submissionKinds, kind) || !restaurant || !validFields || !body || body.length > 6000 ||
      (dining && (!region || !location)) || (kind === 'packaged' && !category) ||
      !/^\d+(?:\.\d)?$/.test(ratingText) || rating < 0 || rating > 10) {
    throw new Error('请检查名称、地区或栏目、评分和评价正文。');
  }
  return { kind, restaurant, region: dining ? region : '', category: kind === 'packaged' ? category : '', location, rating, body };
}

// Retained for the archived mini-program build. The website only submits via the Worker.
export function prepareSubmission(input) {
  const review = normalizeSubmission(input);
  const lines = [marker, ...Object.entries(fields).map(([key, label]) => `${label}：${key === 'kind' ? submissionKinds[review.kind] : review[key]}`)];
  const body = `${lines.join('\n')}\n\n---\n\n${review.body}`;
  const blankUrl = `${issuePage(reviewRepository)}/new?title=${encodeURIComponent(`${prefix} ${review.restaurant}`)}`;
  const url = `${blankUrl}&body=${encodeURIComponent(body)}`;
  return { body, url: url.length <= 7500 ? url : null, blankUrl };
}

export function prepareGuestIssue(input) {
  const review = normalizeSubmission(input);
  // Keep visitor text inside a single code block, including line breaks, mentions and Markdown.
  const json = JSON.stringify(review, null, 2).replace(/[@`<>&]/g, char =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
  return { title: prefix + ' 网页访客投稿', body: guestStart + json + guestEnd };
}

export function parseSubmission(issue, repository = reviewRepository) {
  if (issue.pull_request || !Number.isSafeInteger(issue.number) || issue.number <= 0 || !issue.title?.startsWith(prefix)) return null;
  let review = null;
  const body = issue.body?.replace(/\r\n/g, '\n') ?? '';
  const split = body.indexOf('\n\n---\n\n');
  const guest = body.startsWith(guestMarker);
  if (body.startsWith(guestStart) && body.endsWith(guestEnd)) {
    try {
      const input = JSON.parse(body.slice(guestStart.length, -guestEnd.length));
      review = normalizeSubmission({ ...input, rating: String(input.rating) });
    } catch { /* A malformed or edited issue needs manual review. */ }
  } else if (body.startsWith(`${marker}\n`) && split >= 0) {
    const rows = body.slice(marker.length + 1, split).split('\n');
    const input = Object.fromEntries(Object.entries(fields).map(([key, label]) => [key, rows.find((row) => row.startsWith(`${label}：`))?.slice(label.length + 1)]));
    input.kind = Object.keys(submissionKinds).find((kind) => submissionKinds[kind] === input.kind);
    input.body = body.slice(split + '\n\n---\n\n'.length);
    try { review = normalizeSubmission(input); } catch { /* The reviewer can read and enter the original manually. */ }
  }
  const key = repository === legacyRepository ? String(issue.number) : `reviews:${issue.number}`;
  return { key, repository, number: issue.number, url: `${issuePage(repository)}/${issue.number}`, author: issue.user?.login ?? '', guest, title: issue.title, review };
}

async function openSubmissions(repository) {
  const submissions = [];
  for (let page = 1; ; page += 1) {
    const url = new URL(`https://api.github.com/repos/${repository}/issues`);
    url.search = new URLSearchParams({ state: 'open', per_page: '100', page: String(page) });
    const response = await fetch(url, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('暂时无法读取待审核投稿，请稍后重试。');
    const issues = await response.json();
    submissions.push(...issues.map((issue) => parseSubmission(issue, repository)).filter(Boolean));
    if (issues.length < 100) return submissions;
  }
}

export async function listSubmissions() {
  const [current, legacy] = await Promise.allSettled([openSubmissions(reviewRepository), openSubmissions(legacyRepository)]);
  if (current.status === 'rejected' && legacy.status === 'rejected') throw current.reason;
  const warning = current.status === 'rejected' ? '新仓库的投稿暂时无法读取。' : legacy.status === 'rejected' ? '迁移前的投稿暂时无法读取。' : '';
  return { entries: [...(current.value ?? []), ...(legacy.value ?? [])], warning };
}
