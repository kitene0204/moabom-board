// 게시물 카드, 첨부 보기, 글쓰기 창
import { h, safeUrl, normalizeLink, youtubeId, hostOf, ago, kb, toast, modal, menu } from './util.js';
import { store, prepareFile } from './store.js';

export const POST_COLORS = ['', 'red', 'orange', 'yellow', 'green', 'blue', 'purple'];
export const myName = () => localStorage.getItem('md_name') || '';

const resolved = (el, prop, url) => store.resolve(safeUrl(url)).then((u) => { if (u) el[prop] = u; });

export function kindOf(file) {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  return 'file';
}

// 학생이 만든 HTML 파일은 격리된 틀(sandbox) 안에서만 실행한다.
async function openFile(attach, board) {
  const url = await store.resolve(safeUrl(attach.url));
  if (!url) return toast('파일을 찾을 수 없어요');
  const name = attach.name || '파일';
  const frame = h('iframe', { class: 'viewer', title: name });
  if (/\.html?$/i.test(name)) {
    frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock allow-popups');
    frame.setAttribute('allow', 'camera; microphone; fullscreen');
    frame.srcdoc = await (await fetch(url)).text();
  } else if (/\.pdf$/i.test(name)) frame.src = url;
  else {
    const a = h('a', { href: url, download: name, target: '_blank', rel: 'noopener' });
    if (board.copyProtect && !store.isTeacher()) return toast('내려받기를 막아 둔 게시판이에요');
    return a.click();
  }
  modal(name, frame, { cls: 'wide' });
}

export function attachView(attach, board, { full = false } = {}) {
  if (!attach?.url || !safeUrl(attach.url)) return null;
  const { type, name = '' } = attach;
  if (type === 'image') {
    const img = h('img', { class: 'att', alt: name || '첨부 그림', loading: 'lazy' });
    resolved(img, 'src', attach.url);
    if (!full) img.addEventListener('click', () => {
      const big = h('img', { class: 'big', alt: name }); resolved(big, 'src', attach.url); modal(name || '사진', big, { cls: 'wide' });
    });
    return img;
  }
  if (type === 'video' || type === 'audio') {
    const m = h(type, { class: 'att', controls: true, preload: 'metadata', playsinline: true });
    resolved(m, 'src', attach.url);
    return m;
  }
  if (type === 'file') {
    return h('button', { class: 'att file', onclick: () => openFile(attach, board) },
      h('b', {}, (name.split('.').pop() || '파일').toUpperCase()), h('span', {}, name), h('small', {}, attach.size ? kb(attach.size) : ''));
  }
  const yt = youtubeId(attach.url);
  if (yt) {
    if (full) return h('iframe', { class: 'att yt', src: `https://www.youtube-nocookie.com/embed/${yt}`, allow: 'fullscreen; encrypted-media; picture-in-picture', title: '유튜브 영상' });
    const box = h('button', { class: 'att ytthumb', 'aria-label': '영상 재생', onclick: () => box.replaceWith(attachView(attach, board, { full: true })) },
      h('img', { src: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, alt: '', loading: 'lazy' }), h('span', {}, '▶'));
    return box;
  }
  return linkCard(attach.url);
}

// 링크 카드: 미리보기 그림(없으면 큰 아이콘) + 제목 + 주소
const previews = new Map(Object.entries(JSON.parse(localStorage.getItem('md_og2') || '{}')));
const watcher = window.IntersectionObserver && new IntersectionObserver((entries) => {
  entries.filter((e) => e.isIntersecting).forEach((e) => { watcher.unobserve(e.target); e.target.load(); });
}, { rootMargin: '300px' });

function linkCard(url) {
  const host = hostOf(url);
  const icon = h('img', { class: 'icon-only', src: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`, alt: '', loading: 'lazy' });
  const shot = h('span', { class: 'shot' }, icon);
  const title = h('b', {}, host);
  const box = h('a', { class: 'att link', href: url, target: '_blank', rel: 'noopener noreferrer' },
    shot, h('span', { class: 'link-text' }, title, h('small', {}, url)));
  const picture = (src, next) => {
    const img = h('img', { alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    img.addEventListener('load', () => shot.replaceChildren(img));
    img.addEventListener('error', () => next?.());
    img.loading = 'eager';
    img.src = src;
  };
  const apply = (info) => {
    if (info.title) title.textContent = info.title;
    if (info.image) picture(info.image);
  };
  const fromPage = () => {
    if (previews.has(url)) return apply(previews.get(url));
    fetch('/api/og?v=2&url=' + encodeURIComponent(url)).then((r) => r.ok ? r.json() : null).then((info) => {
      if (!info) return;
      previews.set(url, info);
      try { localStorage.setItem('md_og2', JSON.stringify(Object.fromEntries([...previews].slice(-400)))); } catch { /* 저장 공간 부족 */ }
      apply(info);
    }).catch(() => {});
  };
  // 구글 문서·슬라이드·드라이브는 첫 장 그림을 바로 쓸 수 있다
  const doc = url.match(/(?:docs\.google\.com\/(?:document|presentation|spreadsheets)|drive\.google\.com\/file)\/d\/([\w-]{20,})/)?.[1];
  box.load = () => {
    if (doc) picture(`https://drive.google.com/thumbnail?id=${doc}&sz=w640`, fromPage);
    else fromPage();
  };
  watcher ? watcher.observe(box) : box.load();
  return box;
}

// ───────── 반응 ─────────
const EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '👏', '🎉', '🔥', '🤔', '💯'];
function reactionBar(post, ctx) {
  const mode = ctx.board.reaction || 'like';
  if (mode === 'none') return h('span');
  const list = post.reactions || [];
  const mine = list.find((r) => r.mine)?.value || '';
  const set = (v) => ctx.act(() => store.react(post.id, v));
  const count = (v) => list.filter((r) => r.value === v).length;
  const btn = (label, value, n) => h('button', { class: 'react' + (mine === value ? ' on' : ''), onclick: () => set(mine === value ? '' : value) },
    label, n ? ' ' + n : '');
  const avg = () => list.length ? (list.reduce((s, r) => s + Number(r.value || 0), 0) / list.length).toFixed(1) : '';
  if (mode === 'like') return h('span', {}, btn(mine ? '♥' : '♡', '1', list.length));
  if (mode === 'vote') return h('span', {}, btn('👍', 'up', count('up')), btn('👎', 'down', count('down')));
  if (mode === 'star') return h('span', {}, [1, 2, 3, 4, 5].map((i) =>
    h('button', { class: 'react star', 'aria-label': i + '점', onclick: () => set(mine === String(i) ? '' : String(i)) }, Number(mine) >= i ? '★' : '☆')), h('small', {}, avg()));
  if (mode === 'grade') {
    const g = h('button', { class: 'react', onclick: () => {
      if (!store.isTeacher()) return toast('점수는 선생님만 줄 수 있어요');
      const v = prompt('점수 (0~100)', mine || '');
      if (v !== null) set(v.trim() === '' ? '' : String(Math.max(0, Math.min(100, parseInt(v, 10) || 0))));
    } }, list.length ? avg() + '점' : '점수');
    return h('span', {}, g);
  }
  const addBtn = h('button', { class: 'react', 'aria-label': '이모지 달기', onclick: () => menu(addBtn, [...EMOJIS.map((e) => [e, () => set(mine === e ? '' : e)]),
    ['✏️ 다른 이모지', () => { const e = prompt('이모지 하나를 넣어 주세요'); if (e?.trim()) set([...new Intl.Segmenter().segment(e.trim())][0].segment); }]]) }, '☺+');
  return h('span', {}, [...new Set(list.map((r) => r.value))].map((v) => btn(v, v, count(v))), addBtn);
}

function comments(post, ctx) {
  const { board } = ctx;
  if (board.comments === false) return null;
  const teacher = store.isTeacher();
  const name = h('input', { placeholder: '이름', maxlength: 30, value: myName(), class: 'c-name', 'aria-label': '댓글 이름' });
  const input = h('input', { placeholder: '댓글 추가', maxlength: 1000, 'aria-label': '댓글 내용', 'data-post': post.id });
  const list = (post.comments || []).map((c) => h('div', { class: 'comment' },
    board.commentNames !== false ? h('small', {}, h('b', {}, c.author || '익명'), ' · ' + ago(c.createdAt)) : null,
    h('p', {}, c.body),
    c.approved === false ? (teacher ? h('button', { class: 'mini', onclick: () => ctx.act(() => store.approve(c.id, 'comment')) }, '승인') : h('small', {}, '승인 기다리는 중')) : null,
    teacher || c.mine ? h('button', { class: 'mini', 'aria-label': '댓글 지우기', onclick: () => confirm('댓글을 지울까요?') && ctx.act(() => store.deleteComment(c.id)) }, '✕') : null));
  return h('div', { class: 'comments' }, list,
    ((!board.locked && board.access !== 'read') || teacher) ? h('form', { onsubmit: (e) => {
      e.preventDefault();
      if (!input.value.trim()) return;
      localStorage.setItem('md_name', name.value.trim());
      const body = input.value.trim(); input.value = ''; input.blur();
      ctx.act(() => store.addComment(post.id, name.value.trim(), body));
    } }, name, input, h('button', { class: 'mini' }, '등록')) : null);
}

// 댓글은 접어 두고 💬를 누르면 편다. 화면을 다시 그려도 펼친 상태는 유지한다.
const openComments = new Set();
// 댓글 아이콘: 글자색을 따라가는 선 그림 (이모지는 기기마다 모양이 다르다)
function bubble() {
  const icon = h('span', { class: 'bubble', 'aria-hidden': 'true' });
  icon.innerHTML = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.7A8.4 8.4 0 1 1 21 11.5z"/></svg>';
  return icon;
}
function commentToggle(post, box, full) {
  if (!box) return null;
  box.hidden = !full && !openComments.has(post.id);
  const button = h('button', { type: 'button', class: 'react talk', 'aria-expanded': String(!box.hidden), title: '댓글 펼치기·접기', onclick: () => {
    box.hidden = !box.hidden;
    box.hidden ? openComments.delete(post.id) : openComments.add(post.id);
    button.setAttribute('aria-expanded', String(!box.hidden));
  } }, bubble(), String(post.comments?.length || 0));
  return button;
}

export function card(post, ctx, { draggable = false, full = false } = {}) {
  const { board } = ctx;
  const teacher = store.isTeacher();
  const can = teacher || (post.mine && !board.locked && !['read', 'comment'].includes(board.access));
  const more = can ? h('button', { class: 'icon more', 'aria-label': '게시물 메뉴', onclick: () => menu(more, [
    ['✏️ 고치기', () => composer(ctx, post)],
    ...POST_COLORS.map((c, i) => [['⬜ 흰색', '🟥 빨강', '🟧 주황', '🟨 노랑', '🟩 초록', '🟦 파랑', '🟪 보라'][i], () => ctx.act(() => store.savePost(board.code, { id: post.id, color: c }))]),
    ['🗑️ 지우기', () => confirm('이 게시물을 지울까요? 되돌릴 수 없어요.') && ctx.act(() => store.deletePost(post.id))],
  ]) }, '⋮') : null;
  const meta = board.showAuthor !== false;
  const talk = comments(post, ctx);
  const el = h('article', { class: 'card' + (full ? ' full' : '') + (post.approved === false ? ' pending' : ''), 'data-id': post.id, 'data-color': post.color || '' },
    h('div', { class: 'card-head' + (draggable ? ' drag' : '') },
      meta ? h('span', { class: 'avatar', 'data-hue': String([...(post.author || '익')].reduce((s, c) => s + c.codePointAt(0), 0) % 6) }, [...(post.author || '익')][0]) : null,
      meta ? h('span', { class: 'who' }, h('b', {}, post.author || '익명'), h('small', {}, ago(post.createdAt))) : h('span', { class: 'who' }),
      more),
    post.subject ? h('h3', {}, post.subject) : null,
    attachView(post.attach, board, { full }),
    post.body ? h('p', { class: 'body' }, linkify(post.body)) : null,
    post.approved === false ? h('div', { class: 'approve' }, teacher ? [
      h('button', { onclick: () => ctx.act(() => store.deletePost(post.id)) }, '거절'),
      h('button', { class: 'primary', onclick: () => ctx.act(() => store.approve(post.id, 'post')) }, '승인'),
    ] : h('small', {}, '선생님 승인을 기다리는 중')) : null,
    h('footer', {}, reactionBar(post, ctx), commentToggle(post, talk, full)),
    talk);
  // 줄여서 보이는 글은 누르면 전체를 보여 준다. 잘렸을 때만 '더 보기' 버튼이 나온다
  if (!full) {
    const open = () => ctx.openPost(post.id, { cls: 'wide' });
    const texts = [...el.querySelectorAll(':scope > h3, :scope > .body')];
    const clipped = () => texts.some((n) => n.scrollHeight > n.clientHeight + 1);
    if (texts.length) {
      const more = h('button', { type: 'button', class: 'read-more', hidden: true, onclick: open }, '▼ 더 보기');
      texts.at(-1).after(more);
      const watch = new ResizeObserver(() => { more.hidden = !clipped(); });
      texts.forEach((n) => watch.observe(n));
    }
    el.addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, textarea, select, form, video, audio, iframe, img')) return;
      if (clipped()) open();
    });
  }
  return el;
}

function linkify(text) {
  return text.split(/(https?:\/\/[^\s]+)/g).map((part, i) => i % 2
    ? h('a', { href: part, target: '_blank', rel: 'noopener noreferrer' }, part) : part);
}

// ───────── 글쓰기 창 ─────────
export function composer(ctx, post = null, preset = {}) {
  const { board } = ctx;
  if (board.locked && !store.isTeacher()) return toast('지금은 게시판이 잠겨 있어요');
  const fields = { subject: true, body: true, attach: true, ...board.fields };
  let attach = post?.attach || null;
  let file = null;
  let color = post?.color || '';
  let place = post ? { lat: post.lat, lng: post.lng } : { lat: preset.lat, lng: preset.lng };

  const author = h('input', { placeholder: '이름', maxlength: 30, value: post?.author ?? myName() });
  const subject = h('input', { placeholder: '제목', maxlength: 100, value: post?.subject || '', class: 'subject' });
  const body = h('textarea', { placeholder: '멋진 내용을 적어 보세요…', maxlength: 5000, rows: 5 });
  body.value = post?.body || '';
  const link = h('input', { placeholder: '링크·유튜브 주소 붙여넣기', inputmode: 'url', value: attach?.type === 'link' ? attach.url : '' });
  const preview = h('div', { class: 'preview' });
  const show = () => {
    preview.replaceChildren();
    if (file) preview.append(h('span', {}, `📎 ${file.name} (${kb(file.size)})`));
    else if (attach && attach.type !== 'link') preview.append(h('span', {}, `📎 ${attach.name || '첨부'}`));
    else return;
    preview.append(h('button', { type: 'button', class: 'mini', onclick: () => { file = null; attach = null; show(); } }, '빼기'));
  };
  const take = async (f) => {
    if (!f) return;
    try { file = await prepareFile(f); attach = null; link.value = ''; show(); } catch (e) { toast(e.message); }
  };
  const pick = (accept, capture) => () => {
    const i = h('input', { type: 'file', accept, capture });
    i.addEventListener('change', () => take(i.files[0]));
    i.click();
  };

  // 손그림
  const draw = () => {
    const c = h('canvas', { width: 800, height: 600, class: 'paint' });
    const g = c.getContext('2d');
    g.fillStyle = 'white'; g.fillRect(0, 0, 800, 600);
    g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'black';
    let last = null;
    const at = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * 800 / r.width, (e.clientY - r.top) * 600 / r.height]; };
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); last = at(e); });
    c.addEventListener('pointermove', (e) => { if (!last) return; const p = at(e); g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p; });
    c.addEventListener('pointerup', () => { last = null; });
    const pens = [['검정', 'black', 5], ['빨강', 'red', 5], ['파랑', 'blue', 5], ['초록', 'green', 5], ['노랑', 'gold', 12], ['지우개', 'white', 30]];
    const m = modal('그림 그리기', [h('div', { class: 'chips' }, pens.map(([n, col, w]) => h('button', { type: 'button', onclick: () => { g.strokeStyle = col; g.lineWidth = w; } }, n))), c],
      { cls: 'wide', actions: [h('button', { class: 'primary', onclick: () => c.toBlob((b) => { take(new File([b], '그림.png', { type: 'image/png' })); m.close(); }) }, '넣기')] });
  };

  // 녹음
  let rec = null;
  const recordBtn = h('button', { type: 'button', onclick: async () => {
    if (rec) return rec.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = rec.mimeType.split(';')[0];
        take(new File(chunks, '녹음.' + (type.includes('mp4') ? 'm4a' : 'webm'), { type }));
        rec = null; recordBtn.textContent = '🎤 녹음';
      };
      rec.start(); recordBtn.textContent = '⏹ 녹음 끝';
    } catch { toast('마이크를 쓸 수 없어요'); }
  } }, '🎤 녹음');

  const section = board.sections?.length ? h('select', { 'aria-label': '섹션' },
    board.sections.map((s) => h('option', { value: s.id }, s.title))) : null;
  if (section) section.value = post?.sectionId || preset.sectionId || board.sections[0].id;

  const placeLabel = h('span', {}, place.lat != null ? '📍 위치 선택됨' : '📍 지도에서 위치를 눌러 주세요');
  const mapBox = board.layout === 'map' ? h('div', { class: 'pickmap' }) : null;

  const save = h('button', { class: 'primary' }, post ? '저장' : '게시');
  const form = h('form', { class: 'composer', onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('label', {}, '이름', author),
    section ? h('label', {}, '섹션', section) : null,
    fields.subject ? subject : null,
    fields.attach ? [
      h('div', { class: 'chips' },
        h('button', { type: 'button', onclick: pick('') }, '📁 파일·사진'),
        h('button', { type: 'button', onclick: pick('image/*', 'environment') }, '📷 사진 찍기'),
        h('button', { type: 'button', onclick: draw }, '🎨 그리기'),
        recordBtn),
      link, preview,
    ] : null,
    fields.body ? body : null,
    h('div', { class: 'swatches' }, POST_COLORS.map((c) => h('button', { type: 'button', 'data-color': c, 'aria-label': '카드 색 ' + (c || 'white'), class: c === color ? 'on' : '', onclick: (e) => {
      color = c; e.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.target));
    } }))),
    mapBox ? [placeLabel, mapBox] : null);

  form.addEventListener('paste', (e) => { const f = e.clipboardData?.files[0]; if (f) { e.preventDefault(); take(f); } });
  form.addEventListener('dragover', (e) => e.preventDefault());
  form.addEventListener('drop', (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); });

  save.addEventListener('click', () => form.requestSubmit());
  const m = modal(post ? '게시물 고치기' : '새 게시물', form, { actions: [save] });
  show();
  if (mapBox) ctx.pickMap(mapBox, place, (p) => { place = p; placeLabel.textContent = '📍 위치 선택됨'; });

  async function submit() {
    let next = attach;
    if (link.value.trim() && !file) {
      const url = normalizeLink(link.value);
      if (!url) return toast('링크 주소를 확인해 주세요');
      next = { type: 'link', url };
    } else if (attach?.type === 'link' && !link.value.trim()) next = null;
    if (!subject.value.trim() && !body.value.trim() && !next && !file) return toast('내용을 적어 주세요');
    if (mapBox && place.lat == null) return toast('지도에서 위치를 눌러 주세요');
    save.disabled = true; save.textContent = '올리는 중…';
    try {
      if (file) next = { type: kindOf(file), url: await store.upload(file), name: file.name, size: file.size };
      localStorage.setItem('md_name', author.value.trim());
      const data = { author: author.value.trim(), subject: subject.value.trim(), body: body.value.trim(), attach: next, color };
      if (section) data.sectionId = section.value;
      if (mapBox) Object.assign(data, place);
      if (post) data.id = post.id;
      else {
        const orders = ctx.posts.map((p) => p.pos ?? 0);
        data.pos = board.newPos === 'first' ? Math.min(0, ...orders) - 1 : Math.max(0, ...orders) + 1;
        data.x = preset.x ?? 40 + Math.random() * 500;
        data.y = preset.y ?? 40 + Math.random() * 300;
      }
      await store.savePost(board.code, data);
      m.close();
      if (!post && board.moderation === 'approve' && !store.isTeacher()) toast('선생님이 승인하면 모두에게 보여요');
      await ctx.refresh();
    } catch (e) {
      toast(e.message);
      save.disabled = false; save.textContent = post ? '저장' : '게시';
    }
  }
}
