import { prepareGuestIssue } from '../docs/submissions.js';
import { reviewRepository } from '../docs/review-store.js';

const origin = 'https://infr025t.github.io';
const issues = 'https://api.github.com/repos/' + reviewRepository + '/issues';
const verify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const maxBytes = 32768;
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Methods': 'POST',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
  'Vary': 'Origin',
};

function reply(status, data = {}) {
  return Response.json(data, { status, headers });
}

async function readPayload(request) {
  // Content-Length may be absent. Bound the actual stream before decoding it.
  const reader = request.body.getReader();
  const bytes = new Uint8Array(maxBytes);
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.length + offset > maxBytes) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset)));
}

export default {
  async fetch(request, env) {
    if (request.headers.get('Origin') !== origin) return reply(403);
    const { pathname } = new URL(request.url);
    const ready = Boolean(env.ISSUE_TOKEN?.trim() && env.TURNSTILE_SECRET?.trim() && env.SUBMISSION_LIMIT);
    if (pathname === '/status' && request.method === 'GET') return reply(200, { ready });
    if (pathname !== '/submit') return reply(404);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405);
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415);
    if (Number(request.headers.get('Content-Length')) > maxBytes) return reply(413);
    const ip = request.headers.get('CF-Connecting-IP');
    if (!ip || !ready) return reply(503);

    try {
      if (!(await env.SUBMISSION_LIMIT.limit({ key: ip })).success) return reply(429);
    } catch { return reply(503); }

    let issue, challenge;
    try {
      const data = await readPayload(request);
      if (!data) return reply(400);
      challenge = data.challenge;
      if (typeof challenge !== 'string' || !challenge || challenge.length > 2048) return reply(403);
      if (data.publicConsent !== true) return reply(400);
      issue = prepareGuestIssue(data.review);
    } catch { return reply(400); }

    try {
      const response = await fetch(verify, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
        body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: challenge, remoteip: ip }),
      });
      if (!response.ok) return reply(503);
      const check = await response.json();
      if (check.success !== true || check.hostname !== new URL(origin).hostname || check.action !== 'submit_review') return reply(403);
    } catch { return reply(503); }

    // A failed connection may conceal a successful creation. Never retry automatically.
    try {
      const response = await fetch(issues, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
        headers: {
          'User-Agent': 'feizhu-submit',
          'Authorization': 'Bearer ' + env.ISSUE_TOKEN,
          'Accept': 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(issue),
      });
      if (response.status >= 400 && response.status < 500) return reply(503);
      if (response.status !== 201) return reply(502);
      const { number } = await response.json();
      if (!Number.isSafeInteger(number) || number < 1) return reply(502);
      return reply(201, { number });
    } catch { return reply(502); }
  },
};
