// 화면 요소를 만드는 도우미. 사용자가 쓴 글은 항상 textContent 로만 넣는다.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const uid = () => crypto.randomUUID ? crypto.randomUUID()
  : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

// http(s), blob, 이미지 data 주소만 링크·그림으로 쓴다.
export function safeUrl(u) {
  if (typeof u !== 'string') return '';
  if (/^(https?:|blob:|idb:)/i.test(u)) return u;
  if (/^data:(image|video|audio)\//i.test(u) || /^data:application\/pdf/i.test(u)) return u;
  return '';
}

export function normalizeLink(text) {
  const t = text.trim();
  if (!t) return '';
  return safeUrl(/^https?:\/\//i.test(t) ? t : 'https://' + t);
}

export const youtubeId = (u) =>
  (u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/)?.[1] || '';

export const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

export function ago(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return '방금 전';
  if (s < 3600) return Math.floor(s / 60) + '분 전';
  if (s < 86400) return Math.floor(s / 3600) + '시간 전';
  if (s < 86400 * 30) return Math.floor(s / 86400) + '일 전';
  if (s < 86400 * 365) return Math.floor(s / 86400 / 30) + '개월 전';
  return Math.floor(s / 86400 / 365) + '년 전';
}

export const kb = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB';

let toastTimer;
export function toast(msg) {
  let t = document.querySelector('.toast');
  if (!t) document.body.append(t = h('div', { class: 'toast', role: 'status' }));
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}

// 창(모달). close() 로 닫는다.
export function modal(title, body, { cls = '', actions = [] } = {}) {
  const close = () => { wrap.remove(); removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape' && wrap === [...document.querySelectorAll('.overlay')].pop()) close(); };
  const wrap = h('div', { class: 'overlay' },
    h('div', { class: 'modal ' + cls, role: 'dialog', 'aria-label': title },
      h('header', {},
        h('h2', {}, title), h('div', { class: 'acts' }, actions),
        h('button', { class: 'icon', 'aria-label': '닫기', onclick: () => close() }, '✕')),
      h('div', { class: 'modal-body' }, body)));
  addEventListener('keydown', key);
  document.body.append(wrap);
  return { el: wrap, close };
}

export function menu(anchor, items) {
  document.querySelector('.menu')?.remove();
  const m = h('div', { class: 'menu' }, items.filter(Boolean).map(([label, fn]) =>
    h('button', { onclick: () => { m.remove(); fn(); } }, label)));
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8)) + 'px';
  setTimeout(() => addEventListener('pointerdown', function off(e) {
    if (!m.contains(e.target)) { m.remove(); removeEventListener('pointerdown', off); } else if (!m.isConnected) removeEventListener('pointerdown', off);
  }));
}

export function download(name, data, type) {
  const a = h('a', { href: URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
