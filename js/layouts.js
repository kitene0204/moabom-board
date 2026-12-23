// 9가지 형식 + 끌어서 옮기기
import { h, ago, toast, menu, uid } from './util.js';
import { store } from './store.js';
import { card, composer, attachView } from './post.js';

export const LAYOUTS = [
  ['wall', '담벼락', '🧱'], ['columns', '컬럼', '🏛️'], ['grid', '그리드', '🔳'], ['table', '테이블', '📋'], ['free', '프리폼', '🧩'],
  ['rows', '행', '➖'], ['timeline', '타임라인', '⏳'], ['stream', '스트림', '📜'], ['map', '지도', '📍'],
];

export function sortPosts(posts, board, seed) {
  const list = [...posts];
  const hash = (id) => [...(id + seed)].reduce((s, c) => (s * 31 + c.codePointAt(0)) | 0, 7);
  const by = {
    manual: (a, b) => (a.pos ?? 0) - (b.pos ?? 0),
    date: (a, b) => (board.newPos === 'first' ? -1 : 1) * (new Date(a.createdAt) - new Date(b.createdAt)),
    title: (a, b) => (a.subject || '').localeCompare(b.subject || '', 'ko'),
    random: (a, b) => hash(a.id) - hash(b.id),
  };
  return list.sort(by[board.sort] || by.manual);
}

const canDrag = (p, board) => store.isTeacher() || (p.mine && !board.locked);

function cardsOf(posts, ctx) {
  return posts.map((p) => card(p, ctx, { draggable: ctx.board.sort === 'manual' && canDrag(p, ctx.board) }));
}

// ───────── 섹션 머리 ─────────
function sectionHead(ctx, s) {
  const { board } = ctx;
  const save = (sections) => ctx.act(() => store.saveBoard({ ...board, sections }));
  const i = board.sections.findIndex((x) => x.id === s.id);
  const swap = (d) => { const a = [...board.sections]; if (!a[i + d]) return; [a[i], a[i + d]] = [a[i + d], a[i]]; save(a); };
  const more = h('button', { class: 'icon', 'aria-label': '섹션 메뉴', onclick: () => menu(more, [
    ['✏️ 이름 바꾸기', () => { const t = prompt('섹션 이름', s.title); if (t?.trim()) save(board.sections.map((x) => x.id === s.id ? { ...x, title: t.trim() } : x)); }],
    ['⬅ 앞으로', () => swap(-1)], ['➡ 뒤로', () => swap(1)],
    ['🗑️ 섹션 지우기', () => confirm(`'${s.title}' 섹션을 지울까요? 안의 게시물은 첫 섹션으로 옮겨져요.`) && save(board.sections.filter((x) => x.id !== s.id))],
  ]) }, '⋯');
  return h('div', { class: 'section-head' }, h('h2', {}, s.title),
    (!board.locked && !['read', 'comment'].includes(board.access)) || store.isTeacher() ? h('button', { class: 'icon add', 'aria-label': s.title + '에 게시', onclick: () => composer(ctx, null, { sectionId: s.id }) }, '＋') : null,
    store.isTeacher() ? more : null);
}

export function addSection(ctx) {
  const t = prompt('새 섹션 이름');
  if (!t?.trim()) return;
  ctx.act(() => store.saveBoard({ ...ctx.board, sections: [...(ctx.board.sections || []), { id: uid().slice(0, 8), title: t.trim() }] }));
}

const inSection = (posts, board, s) => posts.filter((p) =>
  (board.sections.some((x) => x.id === p.sectionId) ? p.sectionId : board.sections[0].id) === s.id);

// ───────── 형식별 그리기 ─────────
function masonry(posts, ctx, sectionId) {
  const w = ctx.board.postSize === 'wide' ? 360 : 280;
  const n = Math.max(1, Math.min(posts.length || 1, Math.floor((ctx.width - 16) / (w + 16))));
  const cols = Array.from({ length: n }, () => h('div', { class: 'mcol' }));
  cardsOf(posts, ctx).forEach((c, i) => cols[i % n].append(c));
  return h('div', { class: 'wall dropzone', 'data-section': sectionId }, cols);
}

function table(posts, ctx) {
  const meta = ctx.board.showAuthor !== false;
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['제목', '내용', '첨부', meta ? '작성자' : null, meta ? '날짜' : null, ''].filter((x) => x !== null).map((t) => h('th', {}, t)))),
    h('tbody', {}, posts.map((p) => h('tr', {},
      h('td', {}, p.subject || '—'), h('td', { class: 'body' }, p.body || ''),
      h('td', {}, attachView(p.attach, ctx.board)),
      meta ? h('td', {}, p.author || '익명') : null, meta ? h('td', {}, ago(p.createdAt)) : null,
      h('td', {}, h('button', { class: 'mini', onclick: () => ctx.openPost(p.id) }, '열기')))))));
}

function free(posts, ctx) {
  const canvas = h('div', { class: 'free' }, posts.map((p) => {
    const c = card(p, ctx, { draggable: canDrag(p, ctx.board) });
    c.style.left = (p.x ?? 40) + 'px'; c.style.top = (p.y ?? 40) + 'px';
    return c;
  }));
  canvas.style.minWidth = Math.max(ctx.width, ...posts.map((p) => (p.x ?? 0) + 420)) + 'px';
  canvas.style.minHeight = Math.max(innerHeight - 140, ...posts.map((p) => (p.y ?? 0) + 500)) + 'px';
  canvas.addEventListener('dblclick', (e) => {
    if (e.target !== canvas) return;
    const r = canvas.getBoundingClientRect();
    composer(ctx, null, { x: e.clientX - r.left, y: e.clientY - r.top });
  });
  return h('div', { class: 'free-wrap' }, canvas);
}

let leafletReady;
function leaflet() {
  return leafletReady ||= new Promise((ok, no) => {
    document.head.append(h('link', { rel: 'stylesheet', href: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css' }));
    const s = h('script', { src: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js' });
    s.onload = () => ok(window.L); s.onerror = () => { leafletReady = null; no(new Error('지도는 인터넷이 있어야 보여요')); };
    document.head.append(s);
  });
}
function tiles(L, box, center, zoom) {
  const map = L.map(box).setView(center, zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  return map;
}
const pin = (L) => L.divIcon({ className: 'pin', html: '📍', iconSize: [32, 32], iconAnchor: [16, 30] });

export function pickMap(box, place, onPick) {
  leaflet().then((L) => {
    const start = place.lat != null ? [place.lat, place.lng] : [36.3, 127.8];
    const map = tiles(L, box, start, place.lat != null ? 12 : 6);
    let marker = place.lat != null ? L.marker(start, { icon: pin(L) }).addTo(map) : null;
    map.on('click', (e) => {
      marker?.remove();
      marker = L.marker(e.latlng, { icon: pin(L) }).addTo(map);
      onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    });
    setTimeout(() => map.invalidateSize(), 100);
  }).catch((e) => toast(e.message));
}

let view = null; // 다시 그려도 지도의 위치를 기억
function mapView(posts, ctx) {
  const box = h('div', { class: 'bigmap' });
  leaflet().then((L) => {
    if (!box.isConnected) return;
    const map = tiles(L, box, view?.center || [36.3, 127.8], view?.zoom || 7);
    map.on('moveend', () => { view = { code: ctx.board.code, center: map.getCenter(), zoom: map.getZoom() }; });
    posts.filter((p) => p.lat != null).forEach((p) => {
      L.marker([p.lat, p.lng], { icon: pin(L) }).addTo(map).on('click', () => ctx.openPost(p.id));
    });
  }).catch((e) => box.replaceChildren(h('p', { class: 'empty' }, e.message)));
  return box;
}

export function renderLayout(posts, ctx) {
  const { board } = ctx;
  const sections = board.sections?.length ? board.sections : null;
  const newSection = store.isTeacher() ? h('button', { class: 'add-section', onclick: () => addSection(ctx) }, '＋ 섹션 추가') : null;

  if (board.layout === 'free') return free(posts, ctx);
  if (board.layout === 'map') return mapView(posts, ctx);
  if (board.layout === 'columns' || board.layout === 'rows') {
    const groups = sections || [{ id: '', title: '' }];
    return h('div', { class: board.layout }, groups.map((s) => {
      const list = sections ? inSection(posts, board, s) : posts;
      return h('section', {}, sections ? sectionHead(ctx, s) : null,
        h('div', { class: 'lane dropzone', 'data-section': s.id }, cardsOf(list, ctx)));
    }), newSection);
  }

  const one = (list, sectionId = '') => {
    if (board.layout === 'table') return table(list, ctx);
    if (board.layout === 'wall') return masonry(list, ctx, sectionId);
    return h('div', { class: board.layout + ' dropzone', 'data-section': sectionId }, cardsOf(list, ctx));
  };
  if (sections && board.groupBySection !== false) {
    return h('div', { class: 'grouped' }, sections.map((s) => h('section', {}, sectionHead(ctx, s), one(inSection(posts, board, s), s.id))), newSection);
  }
  return h('div', { class: 'grouped' }, one(posts), newSection);
}

// ───────── 끌어서 놓기 (마우스·터치) — 카드 윗부분(이름 줄)을 잡고 끈다 ─────────
export function enableDrag(root, ctx) {
  root.addEventListener('pointerdown', (e) => {
    const head = e.target.closest('.card-head.drag');
    if (!head || e.target.closest('button') || e.button > 0) return;
    const el = head.closest('.card');
    const isFree = ctx.board.layout === 'free';
    const start = { x: e.clientX, y: e.clientY, left: parseFloat(el.style.left) || 0, top: parseFloat(el.style.top) || 0 };
    let ghost = null, moved = false;
    const move = (ev) => {
      const dx = ev.clientX - start.x, dy = ev.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 8) return;
      if (!moved) {
        moved = true; ctx.busy = true; el.classList.add('dragging');
        if (!isFree) {
          ghost = el.cloneNode(true); ghost.classList.add('ghost'); ghost.style.width = el.offsetWidth + 'px';
          document.body.append(ghost);
        }
      }
      if (isFree) {
        el.style.left = Math.max(0, start.left + dx) + 'px'; el.style.top = Math.max(0, start.top + dy) + 'px';
      } else {
        ghost.style.left = ev.clientX - 40 + 'px'; ghost.style.top = ev.clientY - 20 + 'px';
        const under = document.elementFromPoint(ev.clientX, ev.clientY);
        const target = under?.closest('.card:not(.ghost)');
        const zone = under?.closest('.dropzone');
        if (target && target !== el && target.closest('.dropzone')) {
          const r = target.getBoundingClientRect();
          const after = ctx.board.layout === 'rows' || ctx.board.layout === 'timeline' ? ev.clientX > r.left + r.width / 2 : ev.clientY > r.top + r.height / 2;
          target[after ? 'after' : 'before'](el);
        } else if (zone && !target && !zone.contains(el) && !zone.classList.contains('wall')) zone.append(el);
      }
      if (ev.clientY > innerHeight - 60) scrollBy(0, 12); else if (ev.clientY < 90) scrollBy(0, -12);
    };
    const up = async () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      ghost?.remove(); el.classList.remove('dragging');
      if (!moved) return;
      ctx.busy = false;
      const id = el.dataset.id;
      let data;
      if (isFree) data = { id, x: parseFloat(el.style.left), y: parseFloat(el.style.top) };
      else {
        const zone = el.closest('.dropzone');
        // 담벼락은 왼→오, 위→아래 순서로 읽는다
        let order = [...zone.querySelectorAll('.card')];
        if (zone.classList.contains('wall')) {
          const cols = [...zone.children].map((c) => [...c.children]);
          order = [];
          for (let i = 0; cols.some((c) => c[i]); i++) cols.forEach((c) => c[i] && order.push(c[i]));
        }
        const pos = (n) => ctx.posts.find((p) => p.id === n?.dataset.id)?.pos;
        const at = order.indexOf(el);
        const prev = pos(order[at - 1]), next = pos(order[at + 1]);
        data = { id, pos: prev != null && next != null ? (prev + next) / 2 : prev != null ? prev + 1 : next != null ? next - 1 : 0 };
        if (zone.dataset.section) data.sectionId = zone.dataset.section;
      }
      await ctx.act(() => store.savePost(ctx.board.code, data));
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}
