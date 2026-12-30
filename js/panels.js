// 설정, 공유, 슬라이드쇼, 내보내기, 가져오기
import { h, toast, modal, download, uid, safeUrl, normalizeLink, ago } from './util.js';
import { store, prepareFile } from './store.js';
import { MAX_FILE_MB } from './config.js';
import { makeZip, readZip } from './zip.js';
import { card, kindOf } from './post.js';
import { LAYOUTS } from './layouts.js';

export const BACKGROUNDS = ['plain', 'mint', 'cream', 'sky', 'pink', 'lavender', 'ocean', 'navy', 'violet', 'sunset', 'aurora', 'candy', 'forest', 'cork', 'paper', 'grid', 'night'];
export const FONTS = [['sans', '고딕'], ['serif', '명조'], ['round', '둥근'], ['hand', '손글씨']];

export const defaults = () => ({
  title: '새 게시판', description: '', icon: '', bg: 'mint', bgImage: '', theme: 'light', font: 'sans', cover: '', postSize: 'standard', cardSize: 'same',
  layout: 'wall', groupBySection: true, sections: [], sort: 'manual', newPos: 'first', showAuthor: true, comments: true,
  commentNames: true, access: 'write', pass: '', reaction: 'like', moderation: 'none', copyProtect: false, locked: false,
  fields: { subject: true, body: true, attach: true },
});

export function settings(board, onSave) {
  const b = { ...defaults(), ...structuredClone(board) };
  const set = (k, v) => { b[k] = v; onSave(b); };
  const row = (label, control, help) => h('div', { class: 'row' }, h('div', {}, h('b', {}, label), help ? h('small', {}, help) : null), control);
  const seg = (key, options) => {
    const box = h('div', { class: 'seg' }, options.map(([v, label]) => h('button', { type: 'button', class: b[key] === v ? 'on' : '', onclick: (e) => {
      set(key, v); [...box.children].forEach((x) => x.classList.toggle('on', x === e.currentTarget));
    } }, label)));
    return box;
  };
  const toggle = (get, put) => h('input', { type: 'checkbox', class: 'switch', ...(get() ? { checked: true } : {}), onchange: (e) => put(e.target.checked) });
  const check = (key) => toggle(() => b[key], (v) => set(key, v));
  const field = (key, label) => toggle(() => b.fields[key], (v) => set('fields', { ...b.fields, [key]: v }));
  const text = (key, ph, max) => h('input', { value: b[key], placeholder: ph, maxlength: max, 'aria-label': ph, onchange: (e) => set(key, e.target.value.trim()) });

  const bgBox = h('div', { class: 'swatches bg' }, BACKGROUNDS.map((n) => h('button', { type: 'button', 'data-bg': n, 'aria-label': '배경 ' + n, class: b.bg === n && !b.bgImage ? 'on' : '', onclick: (e) => {
    b.bg = n; set('bgImage', ''); [...bgBox.children].forEach((x) => x.classList.toggle('on', x === e.currentTarget));
  } })));
  const bgFile = h('input', { type: 'file', accept: 'image/*', 'aria-label': '배경 사진', onchange: async (e) => {
    try { set('bgImage', await store.upload(await prepareFile(e.target.files[0]))); toast('배경을 바꿨어요'); } catch (err) { toast(err.message); }
  } });

  const coverFile = h('input', { type: 'file', accept: 'image/*', 'aria-label': '표지 사진', onchange: async (e) => {
    try { set('cover', await store.upload(await prepareFile(e.target.files[0]))); toast('표지를 바꿨어요'); } catch (err) { toast(err.message); }
  } });

  modal('설정', [
    h('h4', {}, '머리글'),
    h('div', { class: 'group' }, row('제목', text('title', '제목', 80)), row('설명', text('description', '설명', 200)), row('아이콘', text('icon', '이모지 (예: 📌)', 4)),
      row('표지 사진', coverFile, '게시판 목록에 보이는 썸네일이에요'), row('표지 빼기', h('button', { onclick: () => { set('cover', ''); coverFile.value = ''; toast('표지를 뺐어요'); } }, '빼기'))),
    h('h4', {}, '디자인'),
    h('div', { class: 'group' }, h('b', {}, '배경 화면'), bgBox, row('내 사진으로', bgFile),
      row('색상 구성', seg('theme', [['dark', '다크'], ['light', '라이트']])),
      row('글꼴', seg('font', FONTS)), row('게시물 크기', seg('postSize', [['standard', '표준'], ['wide', '넓게']])),
      row('카드 높이', seg('cardSize', [['same', '모두 같게'], ['auto', '글에 맞게']]))),
    h('h4', {}, '레이아웃'),
    h('div', { class: 'group' }, h('b', {}, '형식'), seg('layout', LAYOUTS.map(([v, l, i]) => [v, i + ' ' + l])),
      row('섹션별로 게시물 그룹화', check('groupBySection')),
      row('정렬 기준', seg('sort', [['manual', '드래그 앤 드롭'], ['date', '게시된 날짜'], ['title', '게시물 제목'], ['random', '무작위']])),
      row('새 게시물 위치', seg('newPos', [['first', '첫 번째'], ['last', '마지막']]))),
    h('h4', {}, '게시물'),
    h('div', { class: 'group' }, row('제목 칸', field('subject')), row('본문 칸', field('body')), row('첨부 칸', field('attach')),
      row('작성자 이름 및 시간', check('showAuthor'))),
    h('h4', {}, '참여도'),
    h('div', { class: 'group' }, row('댓글', check('comments')),
      row('반응', seg('reaction', [['none', '끄기'], ['like', '좋아요'], ['vote', '투표'], ['star', '별점'], ['grade', '점수'], ['emoji', '이모지']])),
      row('댓글 작성자 이름 및 시간', check('commentNames'))),
    h('h4', {}, '콘텐츠'),
    h('div', { class: 'group' },
      row('콘텐츠 검토', seg('moderation', [['none', '바로 게시'], ['approve', '선생님 승인']]), '학생 글·댓글을 승인한 뒤 보이게 해요'),
      row('복사 방지', check('copyProtect'), '학생의 글자 복사·파일 내려받기를 막아요'),
      row('게시판 잠그기', check('locked'), '학생은 보기만 할 수 있어요')),
    h('h4', {}, '방문자'),
    h('div', { class: 'group' },
      row('QR 화면에 띄우기', toggle(() => isFloating(), (v) => (v ? floatQR(board) : closeFloat())), '다른 창을 봐도 QR이 맨 위에 남아요 (크롬·엣지 PC)'),
      row('링크로 들어온 사람', seg('access', [['write', '글쓰기'], ['comment', '댓글만'], ['read', '보기만'], ['submit', '제출만(남의 글 안 보임)']])),
      row('게시판 비밀번호', text('pass', '비워 두면 없음', 20), '학생이 들어올 때 물어봐요')),
    h('h4', {}, '고급'),
    h('div', { class: 'group' }, row('주소(코드) 직접 정하기', h('input', { value: b.code, maxlength: 40, 'aria-label': '게시판 주소', onchange: (e) => set('code', e.target.value.trim().toLowerCase()) }),
      '영어 소문자·숫자 4자 이상. 바꾸면 예전 링크·QR은 안 열려요. 쉬운 주소는 남이 맞힐 수 있어요')),
  ], { cls: 'side' });
}

export const copy = (text, done) => navigator.clipboard.writeText(text).then(() => toast(done), () => toast('복사하지 못했어요'));
export const boardUrl = (code) => location.origin + location.pathname + '#/b/' + code;

const qrImage = (url) => {
  const qr = window.qrcode(0, 'M');
  qr.addData(url); qr.make();
  return h('img', { class: 'qr', alt: '게시판 QR 코드', src: qr.createDataURL(8, 16) });
};

let floating = null; // { close }
export const isFloating = () => !!floating;
export const closeFloat = () => floating?.close();
export async function floatQR(board) {
  closeFloat();
  const content = h('div', { class: 'floatqr-body' }, qrImage(boardUrl(board.code)), h('b', {}, board.code));
  if (window.documentPictureInPicture) {
    try {
      const win = await window.documentPictureInPicture.requestWindow({ width: 320, height: 370 });
      document.querySelectorAll('link[rel=stylesheet], style').forEach((n) => win.document.head.append(n.cloneNode(true)));
      win.document.title = board.title;
      win.document.body.className = 'floatqr-win';
      win.document.body.append(content);
      const mine = floating = { close: () => win.close() };
      win.addEventListener('pagehide', () => { if (floating === mine) floating = null; });
      return;
    } catch { /* 안 되는 곳은 화면 안 창으로 */ }
  }
  const box = floatBox(board.title, content, () => { floating = null; });
  floating = { close: () => { box.remove(); floating = null; } };
}

// 끌어서 옮기고 크기를 바꿀 수 있는 작은 창
function floatBox(title, content, onClose, cls = '') {
  const box = h('div', { class: 'floatbox ' + cls });
  const bar = h('div', { class: 'floatbox-bar' }, h('span', {}, '⠿ ' + title),
    h('button', { class: 'icon', 'aria-label': title + ' 닫기', onclick: () => { box.remove(); onClose?.(); } }, '✕'));
  const front = () => { document.querySelectorAll('.floatbox').forEach((b) => { b.style.zIndex = b === box ? 36 : 35; }); };
  box.addEventListener('pointerdown', front);
  bar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    bar.setPointerCapture(e.pointerId);
    box.classList.add('moving');
    bar.onpointermove = (m) => Object.assign(box.style, { right: 'auto', left: Math.max(0, Math.min(innerWidth - 80, m.clientX - dx)) + 'px', top: Math.max(0, Math.min(innerHeight - 50, m.clientY - dy)) + 'px' });
    bar.onpointerup = bar.onpointercancel = () => { bar.onpointermove = null; box.classList.remove('moving'); };
  });
  box.append(bar, content);
  document.body.append(box);
  front();
  return box;
}

// 선생님이 만든 다른 웹앱을 화면 한쪽에 띄운다
const tools = new Map();
export function floatTool(title, url) {
  if (tools.get(url)?.isConnected) return;
  const box = floatBox(title, h('div', { class: 'floatbox-frame' },
    h('iframe', { src: url, title, allow: 'autoplay; fullscreen' }),
    h('a', { href: url, target: '_blank', rel: 'noopener' }, '새 창에서 크게 열기 ↗')), null, 'tool-box');
  box.style.top = 70 + (tools.size % 3) * 30 + 'px';
  tools.set(url, box);
}

export function share(board) {
  const url = boardUrl(board.code);
  const img = qrImage(url);
  modal('공유', h('div', { class: 'share' }, img, h('p', { class: 'code' }, board.code),
    h('input', { value: url, readonly: true, 'aria-label': '게시판 주소', onclick: (e) => e.target.select() }),
    h('button', { class: 'primary', onclick: () => copy(url, '주소를 복사했어요') }, '링크 복사'),
    h('div', { class: 'chips' },
      h('button', { onclick: () => floatQR(board) }, '📌 QR 띄우기'),
      h('button', { onclick: () => copy(`<iframe src="${url}" width="100%" height="600" style="border:0"></iframe>`, '삽입 코드를 복사했어요') }, '</> 삽입 코드'),
      navigator.share ? h('button', { onclick: () => navigator.share({ title: board.title, url }).catch(() => {}) }, '📤 다른 앱으로') : null),
    store.isTeacher() && !url.startsWith('https') ? h('small', {}, '인터넷에 올린 주소(https)로 열어야 학생 기기에서 접속돼요.') : null));
}

export function slideshow(posts, ctx) {
  if (!posts.length) return toast('보여 줄 게시물이 없어요');
  let i = 0;
  const stage = h('div', { class: 'stage' });
  const num = h('span');
  const go = (d) => { i = (i + d + posts.length) % posts.length; stage.replaceChildren(card(posts[i], ctx, { full: true })); num.textContent = `${i + 1} / ${posts.length}`; };
  ctx.onChange = () => {
    if (!stage.isConnected) return;
    posts = posts.map((p) => ctx.posts.find((x) => x.id === p.id)).filter(Boolean);
    if (!posts.length) return end();
    i = Math.min(i, posts.length - 1); go(0);
  };
  let timer = null;
  const auto = h('button', { onclick: () => { timer ? (clearInterval(timer), timer = null) : timer = setInterval(() => go(1), 5000); auto.textContent = timer ? '⏸ 멈춤' : '▶ 자동'; } }, '▶ 자동');
  const end = () => { clearInterval(timer); removeEventListener('keydown', key); show.remove(); ctx.busy = false; };
  const key = (e) => { if (e.key === 'ArrowRight' || e.key === ' ') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') end(); };
  const show = h('div', { class: 'slides' }, stage, h('nav', {},
    h('button', { onclick: () => go(-1) }, '◀ 이전'), num, h('button', { onclick: () => go(1) }, '다음 ▶'), auto, h('button', { onclick: end }, '✕ 닫기')));
  let sx = null;
  show.addEventListener('pointerdown', (e) => { sx = e.clientX; });
  show.addEventListener('pointerup', (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 60) go(e.clientX < sx ? 1 : -1); sx = null; });
  ctx.busy = true;
  addEventListener('keydown', key);
  document.body.append(show);
  go(0);
}

// ───────── 내보내기 ─────────
const HEAD = ['Section', 'Subject', 'Body', 'Attachment', 'Author', 'Created At', 'Comments'];
export function exportBoard(board, posts, kind) {
  const name = board.title.replace(/[\\/:*?"<>|]/g, '_');
  const sec = (p) => board.sections?.find((s) => s.id === p.sectionId)?.title || '';
  if (kind === 'json') return download(name + '.moabom.json', JSON.stringify({ board, posts: posts.map(({ mine, ...p }) => p) }, null, 1), 'application/json');
  // 수식으로 해석될 수 있는 글자는 앞에 ' 를 붙인다
  const q = (v) => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const rows = posts.map((p) => [sec(p), p.subject, p.body, p.attach?.url, p.author, p.createdAt,
    (p.comments || []).map((c) => `${c.author}: ${c.body}`).join('\n')].map(q).join(','));
  download(name + '.csv', '﻿' + [HEAD.join(','), ...rows].join('\r\n'), 'text/csv');
}

// ───────── 가져오기 (패들렛 CSV, 모아봄 백업) ─────────
export function parseCsv(text) {
  const rows = [[]]; let cell = '', quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell);
  return rows.filter((r) => r.some((x) => x.trim()));
}

const COLUMNS = {
  section: ['section', '섹션', 'column'], subject: ['subject', 'title', '제목', '주제'], body: ['body', 'text', '본문', '내용', 'description'],
  attach: ['attachment', 'attachments', '첨부', '첨부 링크', '첨부파일', 'link', 'url'], author: ['author', '작성자', '저자', 'name', '이름'],
  number: ['게시물 번호'], color: ['게시물 색상'],
  date: ['created at', 'created', '작성일', '만든 시간', '만든 날짜', 'date', 'published at'],
};

// "09월 26일 12:26" 처럼 해가 없으면 가장 가까운 지난 날로 본다
function parseDate(text) {
  const m = text.match(/(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일\s*(\d{1,2}):(\d{2})/);
  if (!m) return new Date(text);
  const now = new Date();
  const d = new Date(Number(m[1] || now.getFullYear()), m[2] - 1, m[3], m[4], m[5]);
  if (!m[1] && d > now) d.setFullYear(d.getFullYear() - 1);
  return d;
}

export function fromCsv(text, title, extra = []) {
  const [head, ...rows] = parseCsv(text);
  if (!head) throw new Error('빈 파일이에요');
  const names = head.map((x) => x.trim().toLowerCase());
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([k, a]) => [k, names.findIndex((n) => a.includes(n))]));
  if (col.subject < 0 && col.body < 0 && col.attach < 0) throw new Error('제목·본문·첨부 칸을 찾지 못했어요. 첫 줄: ' + head.join(', '));
  const get = (r, k) => col[k] >= 0 ? (r[col[k]] || '').trim() : '';
  const strip = (v) => v.includes('<') ? new DOMParser().parseFromString(v.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n'), 'text/html').body.textContent.trim() : v;
  const sections = [];
  const posts = rows.map((r, i) => {
    const s = get(r, 'section');
    if (s && !sections.some((x) => x.title === s)) sections.push({ id: uid().slice(0, 8), title: s });
    const url = (get(r, 'attach').match(/https?:\/\/[^\s,]+/) || [''])[0];
    const file = url.split('?')[0].split('/').pop() || '';
    const type = /\.(jpe?g|png|gif|webp|bmp)$/i.test(file) ? 'image' : /\.(mp4|webm|mov)$/i.test(file) ? 'video'
      : /\.(mp3|m4a|wav|ogg)$/i.test(file) ? 'audio' : /\.(pdf|hwp|hwpx|zip|html?|pptx?|docx?|xlsx?|exe)$/i.test(file) ? 'file' : 'link';
    const date = parseDate(get(r, 'date'));
    const number = get(r, 'number');
    return {
      sectionId: sections.find((x) => x.title === s)?.id, subject: strip(get(r, 'subject')), body: strip(get(r, 'body')),
      author: get(r, 'author'), attach: url ? { type, url: safeUrl(url) || normalizeLink(url), name: decodeURIComponent(file.replace(/%(?![0-9a-f]{2})/gi, '%25')) } : null,
      createdAt: isNaN(date) ? undefined : date.toISOString(), pos: i,
      comments: number ? extra.filter((c) => c.number === number) : [],
    };
  });
  return { board: { ...defaults(), title, sections, layout: sections.length ? 'rows' : 'wall' }, posts };
}

// 패들렛 내보내기 ZIP: 게시판 정보·게시물·댓글·반응 CSV 가 들어 있다
export async function fromZip(file) {
  const tables = (await readZip(file)).map(parseCsv);
  const posts = tables.find((t) => t[0]?.includes('게시물 번호') && t[0].includes('섹션'));
  if (!posts) throw new Error('패들렛에서 받은 ZIP 이 아니에요');
  const title = tables.find((t) => t[0]?.[0] === '제목')?.[0][1] || file.name.replace(/\.\w+$/, '');
  const comments = (tables.find((t) => t[0]?.join() === '게시물 번호,이름,댓글') || []).slice(1)
    .map(([number, author, body]) => ({ number, author, body }));
  const csv = posts.map((r) => r.map((v) => '"' + v.replace(/"/g, '""') + '"').join(',')).join('\n');
  return fromCsv(csv, title, comments);
}

// 패들렛에 있는 파일은 구독을 끊으면 사라질 수 있어 가능한 것은 옮겨 담는다.
// 저장 공간을 아끼려고 200MB 넘는 파일은 빼고, 5MB 넘는 파일과 설치 프로그램·압축파일은 원래 주소만 남긴다.
const COPY_MAX_MB = 5;
const LINK_ONLY = /\.(exe|msi|zip|apk|dmg|7z|rar)$/i;
async function copyFile(attach) {
  if (!attach || attach.type === 'link' || !/padlet/i.test(attach.url)) return { attach, ok: true };
  if (LINK_ONLY.test(attach.name || attach.url.split('?')[0])) return { attach, ok: true, linked: true };
  try {
    const stop = new AbortController();
    const res = await fetch(attach.url, { signal: stop.signal });
    if (!res.ok) throw 0;
    const size = Number(res.headers.get('content-length') || 0);
    if (size > 200 * 1048576) { stop.abort(); return { attach: null, ok: true, dropped: true }; }
    if (size > COPY_MAX_MB * 1048576) { stop.abort(); return { attach, ok: true, linked: true }; }
    const blob = await res.blob();
    const file = await prepareFile(new File([blob], attach.name || 'file', { type: blob.type }));
    return { attach: { type: kindOf(file), url: await store.upload(file), name: file.name, size: file.size }, ok: true };
  } catch { return { attach, ok: false }; }
}

export async function importFile(file, progress) {
  const data = /\.zip$/i.test(file.name) ? await fromZip(file)
    : /\.json$/i.test(file.name) ? JSON.parse(await file.text()) : fromCsv(await file.text(), file.name.replace(/\.\w+$/, ''));
  const { id, code, createdAt, count, pending, ...rest } = data.board;
  const board = await store.saveBoard({ ...defaults(), ...rest });
  let failed = 0, dropped = 0, linked = 0, skipped = 0;
  for (const [i, p] of data.posts.entries()) {
    progress(`${i + 1} / ${data.posts.length} 옮기는 중…`);
    const { id: _, boardId, comments, reactions, approved, mine, updatedAt, ...post } = p;
    const copied = await copyFile(post.attach);
    if (!copied.ok) failed++;
    if (copied.dropped) dropped++;
    if (copied.linked) linked++;
    // 하나가 실패해도 나머지는 계속 옮긴다
    try {
      const newId = await store.savePost(board.code, { ...post, body: (post.body || '').slice(0, 20000), attach: copied.attach });
      for (const c of comments || []) {
        if (c.body?.trim()) await store.addComment(newId, c.author, c.body.slice(0, 2000)).catch(() => skipped++);
      }
    } catch { skipped++; }
  }
  return { board, total: data.posts.length, failed, dropped, linked, skipped };
}

// ───────── 추가 옵션 ─────────
export async function duplicate(board, posts, withPosts) {
  const { id, code, createdAt, count, pending, ...rest } = board;
  const copy = await store.saveBoard({ ...defaults(), ...rest, title: board.title + ' 복제', trashed: false, favorite: false });
  if (withPosts) {
    for (const p of posts) {
      const { id: _, boardId, comments, reactions, approved, mine, updatedAt, ...post } = p;
      await store.savePost(copy.code, post);
    }
  }
  return copy;
}

const list = (rows) => h('div', { class: 'list' }, rows.length ? rows : h('p', {}, '아직 없어요'));

export function activity(posts) {
  const items = posts.flatMap((p) => [
    { at: p.createdAt, text: `${p.author || '익명'} 님이 게시: ${p.subject || p.body || p.attach?.name || '첨부'}` },
    ...(p.comments || []).map((c) => ({ at: c.createdAt, text: `${c.author || '익명'} 님의 댓글: ${c.body}` })),
  ]).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 100);
  modal('활동', list(items.map((x) => h('p', {}, x.text.slice(0, 80), h('br'), h('small', {}, ago(x.at))))));
}

export function details(board, posts) {
  const comments = posts.reduce((s, p) => s + (p.comments?.length || 0), 0);
  modal('세부정보', list([
    ['제목', board.title], ['게시판 코드', board.code], ['만든 날', new Date(board.createdAt).toLocaleDateString('ko-KR')],
    ['게시물', posts.length + '개'], ['댓글', comments + '개'], ['참여한 이름', new Set(posts.map((p) => p.author).filter(Boolean)).size + '명'],
  ].map(([k, v]) => h('p', {}, h('b', {}, k + ': '), v))));
}

export function report(board, posts) {
  const who = new Map();
  const get = (n) => who.get(n || '익명') || who.set(n || '익명', { posts: 0, comments: 0, scores: [] }).get(n || '익명');
  posts.forEach((p) => {
    const a = get(p.author); a.posts++;
    if (board.reaction === 'grade' || board.reaction === 'star') p.reactions?.forEach((r) => a.scores.push(Number(r.value) || 0));
    p.comments?.forEach((c) => get(c.author).comments++);
  });
  const rows = [...who].sort((a, b) => a[0].localeCompare(b[0], 'ko')).map(([n, v]) =>
    [n, v.posts, v.comments, v.scores.length ? (v.scores.reduce((s, x) => s + x, 0) / v.scores.length).toFixed(1) : '']);
  const head = ['이름', '게시물', '댓글', '평균 점수'];
  const save = () => download(board.title.replace(/[\\/:*?"<>|]/g, '_') + '_성적표.csv',
    '\uFEFF' + [head, ...rows].map((r) => r.map((v) => '"' + String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"').join(',')).join('\r\n'), 'text/csv');
  modal('성적표', [h('div', { class: 'table-wrap' }, h('table', { class: 'report' },
    h('tr', {}, head.map((t) => h('th', {}, t))), rows.map((r) => h('tr', {}, r.map((v) => h('td', {}, String(v))))))),
    h('button', { class: 'primary', onclick: save }, 'CSV로 저장')], { cls: 'wide' });
}

// ───────── 파일 내보내기 더 ─────────
const safeName = (s) => s.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
const sectionOf = (board, p) => board.sections?.find((s) => s.id === p.sectionId)?.title || '';
const commentText = (p) => (p.comments || []).map((c) => `${c.author}: ${c.body}`).join('\n');

export function exportExcel(board, posts) {
  const x = (v) => String(v ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const rows = [['섹션', '제목', '본문', '첨부', '작성자', '만든 시간', '댓글'],
    ...posts.map((p) => [sectionOf(board, p), p.subject, p.body, p.attach?.url, p.author, new Date(p.createdAt).toLocaleString('ko-KR'), commentText(p)])];
  const sheet = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
    + rows.map((r) => '<row>' + r.map((v) => `<c t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`).join('') + '</row>').join('')
    + '</sheetData></worksheet>';
  const ns = 'http://schemas.openxmlformats.org';
  download(safeName(board.title) + '.xlsx', makeZip([
    { name: '[Content_Types].xml', data: `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>` },
    { name: '_rels/.rels', data: `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="게시물" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>` },
    { name: 'xl/worksheets/sheet1.xml', data: sheet },
  ]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export function markdown(board, posts) {
  return `# ${board.title}\n\n` + posts.map((p) => [
    `## ${[sectionOf(board, p), p.subject].filter(Boolean).join(' · ') || '게시물'}`,
    `_${p.author || '익명'}_`, p.body, p.attach?.url && !p.attach.url.startsWith('idb:') ? `[${p.attach.name || '링크'}](${p.attach.url})` : '',
    commentText(p).split('\n').filter(Boolean).map((c) => '> ' + c).join('\n'),
  ].filter(Boolean).join('\n\n')).join('\n\n');
}

export async function allFiles(board, posts) {
  const list = posts.filter((p) => p.attach?.url && p.attach.type !== 'link');
  if (!list.length) return toast('내려받을 파일이 없어요');
  const files = [];
  let failed = 0;
  for (const [i, p] of list.entries()) {
    toast(`파일 모으는 중 ${i + 1} / ${list.length}`);
    try {
      const res = await fetch(await store.resolve(safeUrl(p.attach.url)));
      if (!res.ok) throw 0;
      files.push({ name: `${String(i + 1).padStart(3, '0')}_${safeName(p.author || '익명')}_${safeName(p.attach.name || 'file')}`, data: new Uint8Array(await res.arrayBuffer()) });
    } catch { failed++; }
  }
  if (files.length) download(safeName(board.title) + '_파일.zip', makeZip(files), 'application/zip');
  toast(failed ? `${files.length}개를 담았고 ${failed}개는 못 받았어요` : `${files.length}개를 담았어요`);
}

export async function exportImage(board, node) {
  toast('그림으로 만드는 중…');
  try {
    if (!window.html2canvas) await new Promise((ok, no) => document.head.append(h('script', {
      src: 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', onload: ok, onerror: no })));
    const canvas = await window.html2canvas(node, { useCORS: true, backgroundColor: getComputedStyle(document.body).backgroundColor,
      scale: Math.min(1, 6000 / Math.max(node.scrollWidth, node.scrollHeight)) });
    canvas.toBlob((b) => b ? download(safeName(board.title) + '.png', b, 'image/png') : toast('그림을 만들지 못했어요'));
  } catch { toast('그림을 만들지 못했어요. 인쇄 / PDF 를 써 주세요.'); }
}

export async function breakout(board) {
  const n = Math.min(12, parseInt(prompt('모둠 수를 적어 주세요 (2~12). 지금 게시판의 틀을 모둠 수만큼 만들어요.', '4'), 10) || 0);
  if (n < 2) return;
  const { id, code, createdAt, count, pending, ...rest } = board;
  const rooms = [];
  for (let i = 1; i <= n; i++) rooms.push(await store.saveBoard({ ...rest, title: `${board.title} ${i}모둠`, folder: board.title, favorite: false, template: false }));
  modal('소회의실', list(rooms.map((r, i) => h('p', {}, h('b', {}, `${i + 1}모둠 `), h('a', { href: '#/b/' + r.code }, boardUrl(r.code)), ' ',
    h('button', { class: 'mini', onclick: () => share(r) }, 'QR')))), { cls: 'wide' });
}

// ───────── 수업 도구 ─────────
// 명단은 이 컴퓨터에만 저장한다
export function whoIsMissing(board, posts) {
  const key = 'md_roster';
  const out = h('p', {});
  const area = h('textarea', { rows: 6, placeholder: '우리 반 이름을 쉼표나 줄바꿈으로 적어 주세요', 'aria-label': '반 명단' });
  area.value = localStorage.getItem(key) || '';
  const check = () => {
    localStorage.setItem(key, area.value);
    const names = area.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    const done = posts.map((p) => (p.author || '').replace(/\s/g, ''));
    const missing = names.filter((n) => !done.some((a) => a.includes(n.replace(/\s/g, ''))));
    out.textContent = !names.length ? '' : missing.length ? `아직 ${missing.length}명: ${missing.join(', ')}` : '모두 올렸어요 🎉';
  };
  area.addEventListener('input', check);
  check();
  modal('아직 안 올린 사람', h('div', { class: 'composer' }, area, out, h('small', {}, '게시물의 작성자 이름과 비교해요. 명단은 이 컴퓨터에만 남아요.')));
}
