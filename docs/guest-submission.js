import { normalizeSubmission } from './submissions.js?v=20261215-3';
import { reviewRepository } from './review-store.js?v=1';

// Only the public Worker URL and Turnstile site key belong here. See worker/README.md.
const endpoint = 'https://feizhu-submit.378550978.workers.dev/submit';
const sitekey = '0x4AAAAAAGxM1S67fQWVCiK9';
const guestEnabled = /^https:\/\/[a-z0-9.-]+\/submit$/.test(endpoint) && !!sitekey;

export async function guestAvailable() {
  if (!guestEnabled) return false;
  try {
    const response = await fetch(new URL('/status', endpoint), {
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      cache: 'no-store', signal: AbortSignal.timeout(4500),
    });
    return response.ok && (await response.json()).ready === true;
  } catch { return false; }
}

let loading;
function loadWidget() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timeout = setTimeout(() => reject(), 12000);
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onload = () => {
        clearTimeout(timeout);
        window.turnstile ? resolve(window.turnstile) : reject();
      };
      script.onerror = () => { clearTimeout(timeout); reject(); };
      document.head.append(script);
    }).catch(() => { loading = undefined; throw new Error('加载验证失败'); });
  }
  return loading;
}

const unavailable = '验证未能加载，请重新勾选或切换到 QQ 群投稿。';
const uncertain = '未能确认提交结果。请先在公开投稿列表里核对，避免重复提交。';
const messages = {
  400: '请核对投稿内容并确认公开后再提交。',
  403: '验证已失效，请重新验证后提交。',
  413: '稿件过长，请缩短后再提交。',
  429: '当前网络投稿过于频繁，请等待一分钟再试。',
  503: '直接投稿暂不可用，可切换到 QQ 群投稿，已填内容会保留。',
};

export function setupGuestSubmission(panel) {
  const form = panel.querySelector('form');
  const box = panel.querySelector('.guest-check');
  const consent = box.querySelector('input');
  const mount = box.querySelector('.guest-widget');
  const hint = box.querySelector('[role=status]');
  const send = form.querySelector('[type=submit]');
  const status = form.querySelector('#submission-status');
  const issues = 'https://github.com/' + reviewRepository + '/issues';
  let challenge = '', widget, lastReceipt, pending = false;

  function reset() {
    if (widget !== undefined) window.turnstile.remove(widget);
    widget = undefined;
    challenge = hint.textContent = '';
    consent.checked = false;
    mount.replaceChildren();
  }

  consent.addEventListener('change', async () => {
    if (!consent.checked) return reset();
    hint.textContent = '正在加载人机验证…';
    try {
      const api = await loadWidget();
      if (!consent.checked || widget !== undefined) return;
      hint.textContent = '请完成人机验证。';
      widget = api.render(mount, {
        sitekey, action: 'submit_review', 'response-field': false,
        size: mount.clientWidth < 305 ? 'compact' : 'flexible',
        callback(token) { challenge = token; hint.textContent = '验证通过。'; },
        'expired-callback'() { challenge = ''; hint.textContent = '验证过期，请重新验证。'; },
        'error-callback'() { challenge = ''; hint.textContent = unavailable; },
      });
    } catch { hint.textContent = unavailable; }
  });

  function receipt(number) {
    const link = document.createElement('a');
    link.href = number ? issues + '/' + number : issues;
    link.textContent = number ? '查看公开原稿 #' + number : '查看公开投稿列表';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'text-link';
    status.replaceChildren(number ? '已收到投稿，等待管理员审核。' : uncertain, ' ', link);
  }

  async function submit(values) {
    if (pending || box.hidden || !guestEnabled) return;
    const fingerprint = JSON.stringify(normalizeSubmission(values));
    if (lastReceipt?.fingerprint === fingerprint) return receipt(lastReceipt.number);
    if (!consent.checked || !challenge) {
      status.textContent = '请先确认公开并完成人机验证。';
      return;
    }
    pending = true;
    const controls = [...panel.querySelectorAll('input:enabled, select:enabled, textarea:enabled, button:enabled')];
    for (const control of controls) control.disabled = true;
    status.textContent = '正在提交，请稍候…';
    send.textContent = '提交中…';
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(25000),
        body: JSON.stringify({ review: values, publicConsent: true, challenge }),
      });
      if (messages[response.status]) {
        status.textContent = messages[response.status];
        return;
      }
      if (response.status !== 201) return receipt();
      const { number } = await response.json();
      if (!Number.isSafeInteger(number) || number < 1) return receipt();
      lastReceipt = { fingerprint, number };
      receipt(number);
    } catch { receipt(); }
    finally {
      pending = false;
      for (const control of controls) control.disabled = false;
      send.textContent = '提交评价';
      reset();
    }
  }

  return {
    activate(active) {
      box.hidden = consent.disabled = !active;
      if (!active) reset();
    },
    reset, submit,
  };
}
