import { SUPABASE_URL, SUPABASE_KEY, MAX_FILE_MB } from './config.js';
import { uid } from './util.js';

export const online = Boolean(SUPABASE_URL && SUPABASE_KEY);

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const token = read('md_token', null) || (() => { const t = uid(); localStorage.setItem('md_token', JSON.stringify(t)); return t; })();
let pw = sessionStorage.getItem('md_pw') || '';

export const boardPass = (code) => sessionStorage.getItem('md_pass_' + code) || '';

// ───────── 인터넷 저장 (Supabase) ─────────
async function rpc(fn, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(JSON.parse(text || '{}').message || '저장하지 못했어요');
  return text ? JSON.parse(text) : null;
}

const remote = {
  isTeacher: () => Boolean(pw),
  async login(p) {
    if (!(await rpc('md_check', { p_pw: p }))) return false;
    pw = p; sessionStorage.setItem('md_pw', p); return true;
  },
  logout() { pw = ''; sessionStorage.removeItem('md_pw'); },
  boards: () => rpc('md_boards_list', { p_pw: pw }),
  saveBoard: (b) => rpc('md_board_save', { p_pw: pw, p_board: b }),
  deleteBoard: (id) => rpc('md_board_delete', { p_pw: pw, p_id: id }),
  // 게시판 비밀번호는 쓰는 경우에만 보낸다 (추가 SQL 실행 전에도 동작하도록)
  get: (code) => rpc('md_get', { p_code: code, p_token: token, p_pw: pw || null, ...(boardPass(code) ? { p_pass: boardPass(code) } : {}) }),
  savePost: (code, post) => rpc('md_post_save', { p_code: code, p_token: token, p_pw: pw || null, p_post: boardPass(code) ? { ...post, _pass: boardPass(code) } : post }),
  deletePost: (id) => rpc('md_post_delete', { p_token: token, p_pw: pw || null, p_id: id }),
  approve: (id, kind) => rpc('md_approve', { p_pw: pw, p_id: id, p_kind: kind }),
  addComment: (id, author, body) => rpc('md_comment_add', { p_token: token, p_pw: pw || null, p_post: id, p_author: author, p_body: body }),
  deleteComment: (id) => rpc('md_comment_delete', { p_token: token, p_pw: pw || null, p_id: id }),
  react: (id, value) => rpc('md_react', { p_token: token, p_pw: pw || null, p_post: id, p_value: value }),
  async upload(file) {
    const ext = (file.name.match(/\.[a-z0-9]{1,8}$/i) || [''])[0].toLowerCase();
    const path = `${uid()}${ext}`;
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/md-files/${path}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    if (!res.ok) throw new Error('파일을 올리지 못했어요');
    return `${SUPABASE_URL}/storage/v1/object/public/md-files/${path}`;
  },
  resolve: async (url) => url,
};

// ───────── 연습 모드 (이 컴퓨터에만 저장) ─────────
const db = () => read('md_db', { boards: [], posts: [] });
function change(fn) {
  const d = db(); const out = fn(d);
  localStorage.setItem('md_db', JSON.stringify(d));
  return out;
}
const idb = () => new Promise((ok, no) => {
  const r = indexedDB.open('md_files', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('f');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const idbDo = async (mode, fn) => {
  const s = (await idb()).transaction('f', mode).objectStore('f');
  return new Promise((ok, no) => { const r = fn(s); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
};
const urls = new Map();

const local = {
  isTeacher: () => true,
  async login() { return true; },
  logout() {},
  async boards() {
    const d = db();
    return d.boards.map((b) => ({ ...b, count: d.posts.filter((p) => p.boardId === b.id).length,
      pending: d.posts.filter((p) => p.boardId === b.id && !p.approved).length }));
  },
  async saveBoard(b) {
    return change((d) => {
      const { count, pending, ...data } = b;
      if (!data.id) {
        const n = { ...data, id: uid(), code: uid().replace(/-/g, '').slice(0, 8), createdAt: new Date().toISOString() };
        d.boards.unshift(n); return n;
      }
      if (data.code && !/^[a-z0-9_-]{4,40}$/.test(data.code)) throw new Error('주소는 영어 소문자·숫자·-_ 4~40자예요');
      if (d.boards.some((x) => x.code === data.code && x.id !== data.id)) throw new Error('이미 쓰고 있는 주소예요');
      const i = d.boards.findIndex((x) => x.id === data.id);
      return (d.boards[i] = { ...d.boards[i], ...data });
    });
  },
  async deleteBoard(id) {
    change((d) => { d.boards = d.boards.filter((b) => b.id !== id); d.posts = d.posts.filter((p) => p.boardId !== id); });
  },
  async get(code) {
    const d = db(); const board = d.boards.find((b) => b.code === code);
    if (!board) return null;
    return { teacher: true, board, posts: d.posts.filter((p) => p.boardId === board.id) };
  },
  async savePost(code, post) {
    return change((d) => {
      const board = d.boards.find((b) => b.code === code);
      const now = new Date().toISOString();
      if (!post.id) {
        const n = { createdAt: now, ...post, id: uid(), boardId: board.id, updatedAt: now, approved: true, mine: true, comments: [], reactions: [] };
        d.posts.push(n); return n.id;
      }
      Object.assign(d.posts.find((p) => p.id === post.id), post, { updatedAt: now });
      return post.id;
    });
  },
  async deletePost(id) { change((d) => { d.posts = d.posts.filter((p) => p.id !== id); }); },
  async approve() {},
  async addComment(id, author, body) {
    change((d) => d.posts.find((p) => p.id === id).comments.push({ id: uid(), author, body, createdAt: new Date().toISOString(), approved: true, mine: true }));
  },
  async deleteComment(id) { change((d) => d.posts.forEach((p) => { p.comments = p.comments.filter((c) => c.id !== id); })); },
  async react(id, value) {
    change((d) => {
      const p = d.posts.find((x) => x.id === id);
      p.reactions = p.reactions.filter((r) => !r.mine);
      if (value) p.reactions.push({ value, mine: true });
    });
  },
  async upload(file) {
    const id = uid();
    await idbDo('readwrite', (s) => s.put(file, id));
    return 'idb:' + id;
  },
  async resolve(url) {
    if (!url?.startsWith('idb:')) return url;
    if (!urls.has(url)) {
      const blob = await idbDo('readonly', (s) => s.get(url.slice(4)));
      urls.set(url, blob ? URL.createObjectURL(blob) : '');
    }
    return urls.get(url);
  },
};

export const store = online ? remote : local;

// 큰 사진은 긴 변 1600px 로 줄여서 올린다 (저장 공간 아끼기, 위치 정보도 함께 지워짐).
export async function prepareFile(file) {
  if (/^image\/(jpeg|png|webp)$/.test(file.type)) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.85));
    if (blob) file = new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: blob.type });
  }
  if (file.size > MAX_FILE_MB * 1048576) throw new Error(`파일은 ${MAX_FILE_MB}MB까지 올릴 수 있어요. 더 크면 구글 드라이브 링크를 붙여 주세요.`);
  return file;
}
