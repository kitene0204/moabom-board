import { h, toast, modal, menu, ago, safeUrl, youtubeId } from './util.js';
import { store, prepareFile, online, boardPass } from './store.js';
import { composer, card } from './post.js';
import { LAYOUTS, renderLayout, sortPosts, enableDrag, pickMap, addSection } from './layouts.js';
import { defaults, settings, share, slideshow, exportBoard, importFile, duplicate, activity, details, report, copy, exportExcel, markdown, allFiles, exportImage, breakout, whoIsMissing, floatTool } from './panels.js';

const app = document.getElementById('app');
const seed = String(Math.random());
let shelf = 'mine';
let ctx = null;
let timer = null;

// 표지를 직접 넣지 않은 게시판은 안에 올라온 첫 사진(유튜브는 미리보기 그림)을 쓴다
const autoCovers = new Map();
// QR 코드처럼 거의 검정·흰색뿐인 그림은 표지로 쓰지 않는다 (확인할 수 없는 그림은 그냥 쓴다)
async function looksLikeCode(url) {
  try {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = await store.resolve(url); await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    let dark = 0, light = 0;
    for (let i = 0; i < d.length; i += 4) {
      const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]);
      if (hi < 70) dark++; else if (lo > 185) light++;
    }
    const n = d.length / 4;
    return (dark + light) / n > 0.85 && dark / n > 0.2 && light / n > 0.2;
  } catch { return false; }
}
function autoCover(b) {
  const key = b.code + ':' + b.count;
  if (!autoCovers.has(key)) {
    autoCovers.set(key, b.count === 0 ? Promise.resolve('') : store.get(b.code).then(async (d) => {
      for (const { approved, attach: a } of d?.posts || []) {
        if (approved === false || !a?.url || !safeUrl(a.url)) continue;
        if (a.type === 'image') { if (await looksLikeCode(a.url)) continue; return a.url; }
        const yt = youtubeId(a.url);
        if (yt) return `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`;
      }
      return '';
    }).catch(() => { autoCovers.delete(key); return ''; }));
  }
  return autoCovers.get(key);
}

const logo = () => h('a', { class: 'logo', href: './', onclick: (e) => { e.preventDefault(); location.hash = ''; route(); } },
  h('img', { src: 'favicon.svg', alt: '' }), h('span', {}, '모아봄'));
const practice = () => online ? null : h('p', { class: 'practice' }, '연습 모드: 지금은 이 컴퓨터에만 저장돼요.');

function route() {
  clearInterval(timer); ctx = null;
  document.querySelectorAll('.overlay,.menu,.slides').forEach((x) => x.remove());
  const code = location.hash.match(/^#\/b\/([\w-]+)/)?.[1];
  code ? openBoard(code) : home();
}

// ───────── 첫 화면 (패들렛 대시보드 모양) ─────────
const load = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
let sortBy = 'new';
let finding = '';

function topBar(teacher, actions = {}) {
  const theme = h('button', { class: 'round', 'aria-label': '밝기 바꾸기', onclick: () => {
    const t = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('md_theme', t); document.body.dataset.theme = t;
  } }, '🌓');
  return h('header', { class: 'top home-top' }, logo(),
    teacher ? h('nav', {},
      h('button', { class: 'nav on', onclick: () => { shelf = 'mine'; home(); } }, '홈'), h('i', {}, '/'),
      h('button', { class: 'nav', onclick: actions.join }, '합류하기'), h('i', {}, '/'),
      h('button', { class: 'nav make', onclick: actions.make }, '+ 만들기')) : null,
    h('div', { class: 'tools' }, theme,
      teacher && online ? h('button', { class: 'round', 'aria-label': '나가기', onclick: () => { store.logout(); home(); } }, '🚪') : null));
}

async function home() {
  Object.assign(document.body.dataset, { theme: localStorage.getItem('md_theme') || 'dark', bg: 'plain', font: 'sans' });
  document.body.style.backgroundImage = '';
  document.body.classList.remove('nocopy');
  document.title = '모아봄';

  const join = h('input', { placeholder: '게시판 코드 입력', maxlength: 40, 'aria-label': '게시판 코드' });
  const joinForm = h('form', { class: 'join', onsubmit: (e) => { e.preventDefault(); const c = join.value.trim().toLowerCase(); if (c) location.hash = '#/b/' + encodeURIComponent(c); } },
    join, h('button', { class: 'primary' }, '합류하기'));

  if (!store.isTeacher()) {
    const pw = h('input', { type: 'password', placeholder: '선생님 비밀번호', autocomplete: 'current-password', 'aria-label': '선생님 비밀번호' });
    app.replaceChildren(topBar(false), h('main', { class: 'welcome' }, h('div', { class: 'login' },
      h('img', { src: 'favicon.svg', alt: '' }), h('h1', {}, '우리 반 생각을 모아서 봐요'),
      h('h2', {}, '게시판에 합류하기'), joinForm,
      h('p', { class: 'or' }, '선생님'),
      h('form', { class: 'join', onsubmit: async (e) => {
        e.preventDefault();
        try { if (await store.login(pw.value)) home(); else toast('비밀번호가 맞지 않아요'); } catch (err) { toast(err.message); }
      } }, pw, h('button', {}, '로그인')))));
    return;
  }

  let boards = [];
  try { boards = await store.boards(); } catch (e) { toast(e.message); }
  if (location.hash.startsWith('#/b/')) return;
  const create = async (extra = {}) => {
    try {
      const folder = shelf.startsWith('f:') ? shelf.slice(2) : '';
      const b = await store.saveBoard({ ...defaults(), folder, ...extra }); location.hash = '#/b/' + b.code;
    } catch (e) { toast(e.message); }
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
    const input = h('input', { type: 'file', accept: '.zip,.csv,.json', onchange: async () => {
      input.disabled = true;
      try {
        const r = await importFile(input.files[0], (t) => { note.textContent = t; });
        note.textContent = `${r.total}개를 옮겼어요.` + (r.linked ? ` 큰 파일·설치 프로그램 ${r.linked}개는 링크만 남겼어요.` : '') + (r.dropped ? ` 200MB 넘는 파일 ${r.dropped}개는 뺐어요.` : '') + (r.skipped ? ` 글·댓글 ${r.skipped}개는 옮기지 못했어요.` : '') + (r.failed ? ` 그중 ${r.failed}개의 파일은 옮기지 못해 원래 패들렛 주소로 남겼어요.` : '');
        note.after(h('button', { class: 'primary', onclick: () => { m.close(); location.hash = '#/b/' + r.board.code; } }, '게시판 열기'));
      } catch (e) { note.textContent = e.message; input.disabled = false; }
    } });
    const m = modal('가져오기', [h('p', {}, '패들렛에서 [공유 → CSV로 내보내기]로 받은 ZIP 파일을 그대로 골라 주세요. CSV·모아봄 백업(.json)도 돼요.'), input, note]);
  };
  const joinDialog = () => modal('합류하기', joinForm);
  const newFolder = () => {
    const name = prompt('새 폴더 이름')?.trim().slice(0, 30);
    if (!name) return;
    localStorage.setItem('md_folders', JSON.stringify([...new Set([...load('md_folders'), name])]));
    shelf = 'f:' + name; home();
  };

  const put = async (b, change) => { try { await store.saveBoard({ ...b, ...change }); home(); } catch (e) { toast(e.message); } };
  const folders = [...new Set([...load('md_folders'), ...boards.map((b) => b.folder).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'ko'));
  const recent = load('md_recent');

  // 목록에 보이는 표지(썸네일) 사진을 고른다
  const pickCover = (b) => h('input', { type: 'file', accept: 'image/*', onchange: async (e) => {
    try { toast('사진 올리는 중…'); await put(b, { cover: await store.upload(await prepareFile(e.target.files[0])) }); } catch (err) { toast(err.message); }
  } }).click();
  const tile = (b) => {
    const more = h('button', { class: 'icon', 'aria-label': b.title + ' 메뉴', onclick: () => menu(more, b.trashed ? [
      ['↩ 되살리기', () => put(b, { trashed: false })],
      ['❌ 완전히 지우기', async () => { if (confirm(`'${b.title}' 게시판과 게시물 ${b.count}개를 완전히 지울까요? 되돌릴 수 없어요.`)) { await store.deleteBoard(b.id); home(); } }],
    ] : [
      ['🔗 공유', () => share(b)],
      ['🖼️ 표지 사진 넣기', () => pickCover(b)],
      b.cover && ['🚫 표지 사진 빼기', () => put(b, { cover: '' })],
      ['📄 복제하기 (틀만)', async () => { try { await duplicate(b, [], false); home(); } catch (e) { toast(e.message); } }],
      [b.favorite ? '★ 즐겨찾기 빼기' : '☆ 즐겨찾기', () => put(b, { favorite: !b.favorite })],
      ...folders.filter((f) => f !== b.folder).map((f) => ['📁 ' + f + ' 에 넣기', () => put(b, { folder: f })]),
      b.folder && ['📂 폴더에서 빼기', () => put(b, { folder: '' })],
      ['🗑️ 휴지통으로', () => put(b, { trashed: true })],
    ]) }, '⋮');
    const thumb = h('a', { class: 'thumb', href: '#/b/' + b.code, 'data-bg': b.bg || 'mint', 'aria-label': b.title }, b.cover ? '' : h('span', { class: 'label' }, (b.icon ? b.icon + ' ' : '') + b.title));
    const paint = async (url) => {
      const u = url && await store.resolve(url);
      if (u) { thumb.style.backgroundImage = `url("${u.replace(/"/g, '%22')}")`; thumb.replaceChildren(); }
    };
    if (b.cover) paint(b.cover);
    else autoCover(b).then((u) => paint(u || b.bgImage));
    return h('div', { class: 'tile' }, thumb, h('div', {}, h('span', {}, h('b', {}, b.title),
      h('small', {}, `${me} • ${ago(b.createdAt)}` + (b.pending ? ` • 승인 대기 ${b.pending}` : ''))), more));
  };

  const me = localStorage.getItem('md_name') || '선생님';
  const rename = () => { const n = prompt('화면에 보일 이름', me); if (n?.trim()) { localStorage.setItem('md_name', n.trim().slice(0, 30)); home(); } };
  const title = h('h1');
  const grid = h('div', { class: 'tiles' });
  const fill = () => {
    let list = boards.filter((b) => shelf === 'trash' ? b.trashed : !b.trashed);
    if (shelf === 'fav') list = list.filter((b) => b.favorite);
    if (shelf === 'tpl') list = list.filter((b) => b.template);
    if (shelf === 'recent') list = recent.map((c) => list.find((b) => b.code === c)).filter(Boolean);
    if (shelf.startsWith('f:')) list = list.filter((b) => b.folder === shelf.slice(2));
    if (finding) list = list.filter((b) => (b.title + ' ' + (b.description || '')).toLowerCase().includes(finding.toLowerCase()));
    if (shelf !== 'recent') list.sort((a, b) => sortBy === 'name' ? a.title.localeCompare(b.title, 'ko') : new Date(b.createdAt) - new Date(a.createdAt));
    const canMake = !finding && (shelf === 'mine' || shelf.startsWith('f:'));
    grid.replaceChildren(...(canMake ? [h('div', { class: 'tile' }, h('button', { class: 'thumb new', 'aria-label': '새 게시판 만들기', onclick: chooser }, '＋'), h('div', {}, h('b', {}, '게시판 만들기')))] : []),
      ...list.map(tile));
    if (!list.length && !canMake) grid.append(h('p', { class: 'empty' }, '게시판이 없어요'));
  };

  const item = (key, icon, label, fn) => h('button', { class: shelf === key ? 'on' : '', onclick: fn || (() => { shelf = key; home(); }) }, h('span', {}, icon), label);
  const sortBox = h('div', { class: 'sorts' }, [['name', '이름'], ['new', '최신순']].map(([v, l]) =>
    h('button', { class: sortBy === v ? 'on' : '', onclick: (e) => { sortBy = v; [...sortBox.children].forEach((x) => x.classList.toggle('on', x === e.currentTarget)); fill(); } }, l)));
  title.textContent = { mine: '내가 만든', recent: '최근', trash: '휴지통', fav: '즐겨찾기', tpl: '템플릿' }[shelf] || shelf.slice(2);
  const side = h('aside', {},
    h('button', { class: 'hello', title: '이름 바꾸기', onclick: rename }, h('b', {}, `안녕하세요 ${me}${me.endsWith('님') ? '' : ' 님'}`), h('small', {}, '지금 이 순간을 즐기자!')),
    h('input', { type: 'search', class: 'find', placeholder: '🔍 게시판 검색', value: finding, 'aria-label': '게시판 검색', oninput: (e) => { finding = e.target.value; fill(); } }),
    h('div', { class: 'side-list' }, item('recent', '🕘', '최근'), item('mine', '✂️', '내가 만든'), item('trash', '🗑️', '휴지통')),
    h('small', { class: 'label' }, '북마크'),
    h('div', { class: 'side-list' }, item('fav', '💟', '즐겨찾기'), boards.some((b) => b.template && !b.trashed) ? item('tpl', '📐', '템플릿') : null, item('import', '📥', '가져오기', importer),
      folders.map((f) => item('f:' + f, '📁', f)), item('newfolder', '➕', '새 폴더', newFolder)));
  fill();
  app.replaceChildren(topBar(true, { make: chooser, join: joinDialog }),
    h('div', { class: 'dash' }, side, h('main', {}, practice(), h('div', { class: 'dash-head' }, title, sortBox), grid)));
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
    if (data.locked_by_pass) {
      clearInterval(timer);
      const input = h('input', { type: 'password', placeholder: '게시판 비밀번호', 'aria-label': '게시판 비밀번호' });
      app.replaceChildren(h('header', { class: 'top' }, logo()), h('main', { class: 'welcome' }, h('div', { class: 'login' }, h('h1', {}, '비밀번호가 있는 게시판이에요'),
        h('form', { class: 'join', onsubmit: (e) => { e.preventDefault(); sessionStorage.setItem('md_pass_' + code, input.value); route(); } }, input, h('button', { class: 'primary' }, '들어가기')),
        boardPass(code) ? h('p', {}, '비밀번호가 맞지 않아요') : null)));
      return;
    }
    const sig = JSON.stringify(data);
    if (!force && sig === me.sig) return;
    me.sig = sig; me.board = { ...defaults(), ...data.board }; me.posts = data.posts;
    localStorage.setItem('md_recent', JSON.stringify([code, ...load('md_recent').filter((c) => c !== code)].slice(0, 12)));
    draw();
  };
  me.act = async (fn) => {
    try { await fn(); } catch (e) { toast(e.message); }
    await me.refresh(true).catch((e) => toast(e.message));
    me.onChange?.();
  };
  me.pickMap = pickMap;
  me.openPost = (id, opts) => {
    const box = h('div');
    const fill = () => { const p = me.posts.find((x) => x.id === id); p ? box.replaceChildren(card(p, me, { full: true })) : m.close(); };
    const m = modal(me.posts.find((x) => x.id === id)?.subject || '게시물', box, opts);
    me.onChange = () => { if (box.isConnected) fill(); };
    fill();
  };
  app.replaceChildren(h('p', { class: 'empty' }, '불러오는 중…'));
  timer = setInterval(() => {
    const typing = document.activeElement?.matches('input,textarea,select');
    const playing = [...document.querySelectorAll('video,audio')].some((x) => !x.paused) || document.querySelector('iframe.yt,.menu,.overlay');
    if (!document.hidden && !me.busy && !typing && !playing) me.refresh(me.board?.layout !== 'map' && false).catch(() => {});
  }, online ? 4000 : 2000);
  try { await me.refresh(true); } catch (e) { toast(e.message); }
}

function visible() {
  const q = ctx.query.toLowerCase();
  const list = sortPosts(ctx.posts, ctx.board, seed);
  return q ? list.filter((p) => [p.subject, p.body, p.author, p.attach?.name].join(' ').toLowerCase().includes(q)) : list;
}

function draw() {
  const { board } = ctx;
  const teacher = store.isTeacher();
  Object.assign(document.body.dataset, { theme: board.theme, bg: board.bg, font: board.font, size: board.postSize, cards: board.cardSize });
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
    (teacher || !board.copyProtect) && ['📗 Excel로 내보내기', () => exportExcel(ctx.board, ctx.posts)],
    (teacher || !board.copyProtect) && ['🖼️ 이미지로 내보내기', () => exportImage(ctx.board, app.querySelector('main.board'))],
    (teacher || !board.copyProtect) && ['📦 모든 파일 내려받기', () => allFiles(ctx.board, ctx.posts)],
    (teacher || !board.copyProtect) && ['📝 마크다운으로 복사', () => copy(markdown(ctx.board, ctx.posts), '마크다운을 복사했어요')],
    teacher && ['🎲 발표 뽑기', () => floatTool('발표 뽑기', 'https://kitene0204.github.io/choice/')],
    teacher && ['⏱️ 타이머', () => floatTool('타이머', 'https://kitene0204.github.io/timer/')],
    teacher && ['🙋 안 올린 사람 확인', () => whoIsMissing(ctx.board, ctx.posts)],
    teacher && ['👥 소회의실 만들기', () => breakout(ctx.board).catch((e) => toast(e.message))],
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
  const fab = !teacher && ['read', 'comment'].includes(board.access) ? '' : !board.locked || teacher ? h('button', { class: 'fab', onclick: () => composer(ctx) }, '＋ 게시') : h('span', { class: 'fab locked' }, '🔒 잠김');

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
