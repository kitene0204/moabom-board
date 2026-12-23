// 설정, 공유, 슬라이드쇼, 내보내기, 가져오기
import { h, toast, modal, download, uid, safeUrl, normalizeLink, ago } from './util.js';
import { store, prepareFile } from './store.js';
import { card, kindOf } from './post.js';
import { LAYOUTS } from './layouts.js';

export const BACKGROUNDS = ['plain', 'mint', 'cream', 'sky', 'pink', 'lavender', 'ocean', 'navy', 'violet', 'sunset', 'aurora', 'candy', 'forest', 'cork', 'paper', 'grid', 'night'];
export const FONTS = [['sans', '고딕'], ['serif', '명조'], ['round', '둥근'], ['hand', '손글씨']];

export const defaults = () => ({
  title: '새 게시판', description: '', icon: '', bg: 'mint', bgImage: '', theme: 'light', font: 'sans', postSize: 'standard',
  layout: 'wall', groupBySection: true, sections: [], sort: 'manual', newPos: 'first', showAuthor: true, comments: true,
  commentNames: true, reaction: 'like', moderation: 'none', copyProtect: false, locked: false,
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

  modal('설정', [
    h('h4', {}, '머리글'),
    h('div', { class: 'group' }, row('제목', text('title', '제목', 80)), row('설명', text('description', '설명', 200)), row('아이콘', text('icon', '이모지 (예: 📌)', 4))),
    h('h4', {}, '디자인'),
    h('div', { class: 'group' }, h('b', {}, '배경 화면'), bgBox, row('내 사진으로', bgFile),
      row('색상 구성', seg('theme', [['dark', '다크'], ['light', '라이트']])),
      row('글꼴', seg('font', FONTS)), row('게시물 크기', seg('postSize', [['standard', '표준'], ['wide', '넓게']]))),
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
    h('h4', {}, '고급'),
    h('div', { class: 'group' }, row('주소(코드) 직접 정하기', h('input', { value: b.code, maxlength: 40, 'aria-label': '게시판 주소', onchange: (e) => set('code', e.target.value.trim().toLowerCase()) }),
      '영어 소문자·숫자 4자 이상. 바꾸면 예전 링크·QR은 안 열려요. 쉬운 주소는 남이 맞힐 수 있어요')),
  ], { cls: 'side' });
}

export const boardUrl = (code) => location.origin + location.pathname + '#/b/' + code;

export function share(board) {
  const url = boardUrl(board.code);
  const qr = window.qrcode(0, 'M');
  qr.addData(url); qr.make();
  const img = h('img', { class: 'qr', alt: '게시판 QR 코드', src: qr.createDataURL(8, 16) });
  modal('공유', h('div', { class: 'share' }, img, h('p', { class: 'code' }, board.code),
    h('input', { value: url, readonly: true, 'aria-label': '게시판 주소', onclick: (e) => e.target.select() }),
    h('button', { class: 'primary', onclick: () => navigator.clipboard.writeText(url).then(() => toast('주소를 복사했어요'), () => toast('주소를 눌러 직접 복사해 주세요')) }, '링크 복사'),
    store.isTeacher() && !url.startsWith('https') ? h('small', {}, '인터넷에 올린 주소(https)로 열어야 학생 기기에서 접속돼요.') : null));
}

export function slideshow(posts, ctx) {
  if (!posts.length) return toast('보여 줄 게시물이 없어요');
  let i = 0;
  const stage = h('div', { class: 'stage' });
  const num = h('span');
  const go = (d) => { i = (i + d + posts.length) % posts.length; stage.replaceChildren(card(posts[i], ctx, { full: true })); num.textContent = `${i + 1} / ${posts.length}`; };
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
  attach: ['attachment', 'attachments', '첨부', '첨부파일', 'link', 'url'], author: ['author', '작성자', 'name', '이름'],
  date: ['created at', 'created', '작성일', '만든 날짜', 'date', 'published at'],
};

export function fromCsv(text, title) {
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
    const date = new Date(get(r, 'date'));
    return {
      sectionId: sections.find((x) => x.title === s)?.id, subject: strip(get(r, 'subject')), body: strip(get(r, 'body')),
      author: get(r, 'author'), attach: url ? { type, url: safeUrl(url) || normalizeLink(url), name: decodeURIComponent(file.replace(/%(?![0-9a-f]{2})/gi, '%25')) } : null,
      createdAt: isNaN(date) ? undefined : date.toISOString(), pos: i,
    };
  });
  return { board: { ...defaults(), title, sections, layout: sections.length ? 'rows' : 'wall' }, posts };
}

// 패들렛에 있는 파일은 구독을 끊으면 사라질 수 있어 가능한 것은 옮겨 담는다.
async function copyFile(attach) {
  if (!attach || attach.type === 'link' || !/padlet/i.test(attach.url)) return { attach, ok: true };
  try {
    const res = await fetch(attach.url);
    if (!res.ok) throw 0;
    const blob = await res.blob();
    const file = await prepareFile(new File([blob], attach.name || 'file', { type: blob.type }));
    return { attach: { type: kindOf(file), url: await store.upload(file), name: file.name, size: file.size }, ok: true };
  } catch { return { attach, ok: false }; }
}

export async function importFile(file, progress) {
  const text = await file.text();
  const data = /\.json$/i.test(file.name) ? JSON.parse(text) : fromCsv(text, file.name.replace(/\.\w+$/, ''));
  const { id, code, createdAt, count, pending, ...rest } = data.board;
  const board = await store.saveBoard({ ...defaults(), ...rest });
  let failed = 0;
  for (const [i, p] of data.posts.entries()) {
    progress(`${i + 1} / ${data.posts.length} 옮기는 중…`);
    const { id: _, boardId, comments, reactions, approved, mine, updatedAt, ...post } = p;
    const copied = await copyFile(post.attach);
    if (!copied.ok) failed++;
    const newId = await store.savePost(board.code, { ...post, attach: copied.attach });
    for (const c of comments || []) await store.addComment(newId, c.author, c.body);
  }
  return { board, total: data.posts.length, failed };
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
