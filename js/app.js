import { h, toast, modal, menu } from './util.js';
import { store, online } from './store.js';
import { composer, card } from './post.js';
import { LAYOUTS, renderLayout, sortPosts, enableDrag, pickMap, addSection } from './layouts.js';
import { defaults, settings, share, slideshow, exportBoard, importFile, duplicate, activity, details, report } from './panels.js';

const app = document.getElementById('app');
const seed = String(Math.random());
let shelf = 'mine';
let ctx = null;
let timer = null;

const logo = () => h('a', { class: 'logo', href: './', onclick: (e) => { e.preventDefault(); location.hash = ''; route(); } },
  h('img', { src: 'favicon.svg', alt: '' }), h('span', {}, '모아봄'));
const practice = () => online ? null : h('p', { class: 'practice' }, '연습 모드: 지금은 이 컴퓨터에만 저장돼요.');

function route() {
  clearInterval(timer); ctx = null;
  document.querySelectorAll('.overlay,.menu,.slides').forEach((x) => x.remove());
  const code = location.hash.match(/^#\/b\/([\w-]+)/)?.[1];
  code ? openBoard(code) : home();
}

// ───────── 첫 화면 ─────────
async function home() {
  Object.assign(document.body.dataset, { theme: localStorage.getItem('md_theme') || 'light', bg: 'plain', font: 'sans' });
  document.body.style.backgroundImage = '';
  document.body.classList.remove('nocopy');
  document.title = '모아봄';
  const themeBtn = h('button', { class: 'tool', 'aria-label': '밝기 바꾸기', onclick: () => {
    const t = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('md_theme', t); document.body.dataset.theme = t;
  } }, '🌓');
  const head = h('header', { class: 'top' }, logo(), h('div', { class: 'tools' }, themeBtn,
    online && store.isTeacher() ? h('button', { class: 'tool', onclick: () => { store.logout(); home(); } }, '나가기') : null));

  const join = h('input', { placeholder: '게시판 코드 입력', maxlength: 40, 'aria-label': '게시판 코드' });
  const joinForm = h('form', { class: 'join', onsubmit: (e) => { e.preventDefault(); const c = join.value.trim().toLowerCase(); if (c) location.hash = '#/b/' + encodeURIComponent(c); } },
    join, h('button', { class: 'primary' }, '들어가기'));

  if (!store.isTeacher()) {
    const pw = h('input', { type: 'password', placeholder: '선생님 비밀번호', autocomplete: 'current-password' });
    app.replaceChildren(head, h('main', { class: 'welcome' }, h('h1', {}, '우리 반 생각을 모아서 봐요'), joinForm,
      h('form', { class: 'join', onsubmit: async (e) => {
        e.preventDefault();
        try { if (await store.login(pw.value)) home(); else toast('비밀번호가 맞지 않아요'); } catch (err) { toast(err.message); }
      } }, pw, h('button', {}, '선생님 들어가기'))));
    return;
  }

  let boards = [];
  try { boards = await store.boards(); } catch (e) { toast(e.message); }
  const create = async (extra = {}) => {
    try { const b = await store.saveBoard({ ...defaults(), ...extra }); location.hash = '#/b/' + b.code; } catch (e) { toast(e.message); }
  };
  const chooser = () => {
    const title = h('input', { placeholder: '게시판 제목', maxlength: 80 });
    const m = modal('새 게시판 만들기', [title, h('p', {}, '형식을 골라 주세요'), h('div', { class: 'layout-pick' }, LAYOUTS.map(([v, l, i]) =>
      h('button', { onclick: () => {
        m.close();
        const sections = v === 'columns' || v === 'rows' ? [{ id: 's1', title: '섹션 1' }, { id: 's2', title: '섹션 2' }] : [];
        create({ layout: v, sections, title: title.value.trim() || '새 게시판' });
      } }, h('span', {}, i), l)))]);
  };
  const importer = () => {
    const note = h('p', {}, '');
    const input = h('input', { type: 'file', accept: '.csv,.json', onchange: async () => {
      input.disabled = true;
      try {
        const r = await importFile(input.files[0], (t) => { note.textContent = t; });
        note.textContent = `${r.total}개를 옮겼어요.` + (r.failed ? ` 그중 ${r.failed}개의 파일은 옮기지 못해 원래 패들렛 주소로 남겼어요.` : '');
        note.after(h('button', { class: 'primary', onclick: () => { m.close(); location.hash = '#/b/' + r.board.code; } }, '게시판 열기'));
      } catch (e) { note.textContent = e.message; input.disabled = false; }
    } });
    const m = modal('가져오기', [h('p', {}, '패들렛에서 [공유 → 내보내기 → CSV]로 받은 파일, 또는 모아봄 백업(.json)을 골라 주세요.'), input, note]);
  };

  const put = async (b, change) => { try { await store.saveBoard({ ...b, ...change }); home(); } catch (e) { toast(e.message); } };
  const shown = boards.filter((b) => shelf === 'trash' ? b.trashed : !b.trashed && (shelf !== 'fav' || b.favorite) && (shelf !== 'tpl' || b.template));
  const shelves = h('div', { class: 'seg' }, [['mine', '내가 만든'], ['fav', '★ 즐겨찾기'], ['tpl', '템플릿'], ['trash', '🗑️ 휴지통']].map(([v, l]) =>
    h('button', { class: shelf === v ? 'on' : '', onclick: () => { shelf = v; home(); } }, l)));

  const tile = (b) => {
    const more = h('button', { class: 'icon', 'aria-label': b.title + ' 메뉴', onclick: () => menu(more, [
      !b.trashed && ['📄 복제하기 (틀만)', async () => { try { await duplicate(b, [], false); home(); } catch (e) { toast(e.message); } }],
      !b.trashed && [b.favorite ? '★ 즐겨찾기 빼기' : '☆ 즐겨찾기', () => put(b, { favorite: !b.favorite })],
      !b.trashed && ['🗑️ 휴지통으로', () => put(b, { trashed: true })],
      b.trashed && ['↩ 되살리기', () => put(b, { trashed: false })],
      b.trashed && ['❌ 완전히 지우기', async () => { if (confirm(`'${b.title}' 게시판과 게시물 ${b.count}개를 완전히 지울까요? 되돌릴 수 없어요.`)) { await store.deleteBoard(b.id); home(); } }],
    ]) }, '⋮');
    return h('div', { class: 'tile' }, h('a', { class: 'thumb', href: '#/b/' + b.code, 'data-bg': b.bg, 'aria-label': b.title }, b.icon || ''),
      h('div', {}, h('span', {}, h('b', {}, b.title), h('small', {}, `게시물 ${b.count}개` + (b.pending ? ` · 승인 대기 ${b.pending}` : ''))), more));
  };
  app.replaceChildren(head, h('main', { class: 'dash' }, practice(), joinForm,
    h('div', { class: 'dash-head' }, shelves, h('button', { onclick: importer }, '⬇ 가져오기')),
    h('div', { class: 'tiles' }, shelf !== 'mine' ? null : h('div', { class: 'tile' }, h('button', { class: 'thumb new', onclick: chooser }, '＋'), h('div', {}, h('b', {}, '새 게시판 만들기'))), shown.map(tile))));
}

// ───────── 게시판 ─────────
async function openBoard(code) {
  const me = ctx = { code, board: null, posts: [], busy: false, sig: '', query: '', width: innerWidth };
  me.refresh = async (force = false) => {
    const data = await store.get(code);
    if (ctx !== me) return;
    if (!data) {
      clearInterval(timer);
      app.replaceChildren(h('header', { class: 'top' }, logo()), h('main', { class: 'welcome' }, h('h1', {}, '게시판을 찾을 수 없어요'), h('p', {}, '코드를 다시 확인해 주세요.')));
      return;
    }
    const sig = JSON.stringify(data);
    if (!force && sig === me.sig) return;
    me.sig = sig; me.board = { ...defaults(), ...data.board }; me.posts = data.posts;
    draw();
  };
  me.act = async (fn) => {
    try { await fn(); } catch (e) { toast(e.message); }
    await me.refresh(true).catch((e) => toast(e.message));
    me.onChange?.();
  };
  me.pickMap = pickMap;
  me.openPost = (id) => {
    const box = h('div');
    const fill = () => { const p = me.posts.find((x) => x.id === id); p ? box.replaceChildren(card(p, me, { full: true })) : m.close(); };
    const m = modal('게시물', box);
    me.onChange = () => { if (box.isConnected) fill(); };
    fill();
  };
  app.replaceChildren(h('p', { class: 'empty' }, '불러오는 중…'));
  try { await me.refresh(true); } catch (e) { toast(e.message); }
  timer = setInterval(() => {
    const typing = document.activeElement?.matches('input,textarea,select');
    const playing = [...document.querySelectorAll('video,audio')].some((x) => !x.paused) || document.querySelector('iframe.yt,.menu,.overlay');
    if (!document.hidden && !me.busy && !typing && !playing) me.refresh(me.board?.layout !== 'map' && false).catch(() => {});
  }, online ? 4000 : 2000);
}

function visible() {
  const q = ctx.query.toLowerCase();
  const list = sortPosts(ctx.posts, ctx.board, seed);
  return q ? list.filter((p) => [p.subject, p.body, p.author, p.attach?.name].join(' ').toLowerCase().includes(q)) : list;
}

function draw() {
  const { board } = ctx;
  const teacher = store.isTeacher();
  Object.assign(document.body.dataset, { theme: board.theme, bg: board.bg, font: board.font, size: board.postSize });
  document.body.classList.toggle('nocopy', board.copyProtect && !teacher);
  document.title = board.title + ' · 모아봄';
  if (board.bgImage) store.resolve(board.bgImage).then((u) => { document.body.style.backgroundImage = u ? `url("${u.replace(/"/g, '%22')}")` : ''; });
  else document.body.style.backgroundImage = '';

  const pending = ctx.posts.filter((p) => p.approved === false);
  const search = h('input', { type: 'search', class: 'search', placeholder: '🔍 검색', value: ctx.query, 'aria-label': '게시물 검색', oninput: (e) => { ctx.query = e.target.value; body(); } });
  const more = h('button', { class: 'tool', 'aria-label': '더 보기', onclick: () => menu(more, [
    teacher && ['➕ 섹션 추가', () => addSection(ctx)],
    (teacher || !board.copyProtect) && ['📊 CSV로 내보내기', () => exportBoard(board, ctx.posts, 'csv')],
    (teacher || !board.copyProtect) && ['💾 백업 파일 저장', () => exportBoard(board, ctx.posts, 'json')],
    ['🖨️ 인쇄 / PDF', () => print()],
    ['⛶ 전체화면', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()],
    teacher && ['📄 복제 (게시물까지)', async () => { try { toast('복제하는 중…'); location.hash = '#/b/' + (await duplicate(ctx.board, ctx.posts, true)).code; } catch (e) { toast(e.message); } }],
    teacher && ['🔔 활동 보기', () => activity(ctx.posts)],
    teacher && ['ℹ️ 세부정보', () => details(ctx.board, ctx.posts)],
    teacher && ['📝 성적표', () => report(ctx.board, ctx.posts)],
    teacher && [board.favorite ? '★ 즐겨찾기 빼기' : '☆ 즐겨찾기', () => ctx.act(() => store.saveBoard({ ...ctx.board, favorite: !board.favorite }))],
    teacher && [board.template ? '템플릿 표시 빼기' : '📐 템플릿으로 표시', () => ctx.act(() => store.saveBoard({ ...ctx.board, template: !board.template }))],
    teacher && [board.locked ? '🔓 동결 풀기' : '❄️ 보드 동결', () => ctx.act(() => store.saveBoard({ ...ctx.board, locked: !board.locked }))],
    teacher && ['🧽 게시물 모두 지우기', () => { const n = ctx.posts.length; if (n && confirm(`게시물 ${n}개를 모두 지울까요? 되돌릴 수 없어요.`)) ctx.act(async () => { for (const p of ctx.posts) await store.deletePost(p.id); }); }],
    teacher && ['🗑️ 게시판 휴지통으로', async () => { await store.saveBoard({ ...ctx.board, trashed: true }); location.hash = ''; }],
  ]) }, '⋯');
  const header = h('header', { class: 'top' }, logo(), h('div', { class: 'tools' }, search,
    h('button', { class: 'tool', onclick: () => slideshow(visible(), ctx) }, '▷ ', h('span', {}, '슬라이드쇼')),
    h('button', { class: 'tool', onclick: () => share(board) }, '↗ ', h('span', {}, '공유')),
    teacher ? h('button', { class: 'tool', 'aria-label': '설정', onclick: () => {
      settings(ctx.board, async (b) => {
        const me = ctx;
        try {
          const saved = await store.saveBoard(b);
          // 주소를 바꿨으면 새 주소로 옮겨 간다
          if (saved.code !== me.code) location.hash = '#/b/' + saved.code; else await me.refresh(true);
        } catch (e) { b.code = me.code; toast(e.message); }
      });
    } }, '⚙') : null,
    more,
    teacher && pending.length ? h('button', { class: 'tool primary', onclick: () => ctx.act(async () => { for (const p of pending) await store.approve(p.id, 'post'); }) }, `모두 승인 ${pending.length}`) : null));

  const title = h('div', { class: 'title' }, board.icon ? h('span', { class: 'bicon' }, board.icon) : null,
    h('div', {}, h('h1', {}, board.title), board.description ? h('p', {}, board.description) : null));
  const main = h('main', { class: 'board' });
  const fab = !board.locked || teacher ? h('button', { class: 'fab', onclick: () => composer(ctx) }, '＋ 게시') : h('span', { class: 'fab locked' }, '🔒 잠김');

  const scroll = [scrollX, scrollY];
  const lanes = [...app.querySelectorAll('.lane,.free-wrap,.columns,.table-wrap,.timeline')].map((x) => [x.scrollLeft, x.scrollTop]);
  app.replaceChildren(header, title, practice() || '', main, fab);
  body();
  app.querySelectorAll('.lane,.free-wrap,.columns,.table-wrap,.timeline').forEach((x, i) => { if (lanes[i]) [x.scrollLeft, x.scrollTop] = lanes[i]; });
  scrollTo(...scroll);
  enableDrag(main, ctx);

  function body() {
    const list = visible();
    main.replaceChildren(renderLayout(list, ctx));
    if (!list.length && !['map', 'columns', 'rows'].includes(board.layout)) main.append(h('p', { class: 'empty' }, ctx.query ? '검색 결과가 없어요' : '첫 게시물을 올려 보세요!'));
  }
}

let resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (ctx?.board && Math.abs(ctx.width - innerWidth) > 40 && !document.querySelector('.overlay,.slides')) { ctx.width = innerWidth; draw(); } }, 200);
});
addEventListener('hashchange', route);
// 손가락 두 개 확대 방지
document.addEventListener('gesturestart', (e) => e.preventDefault());
route();
