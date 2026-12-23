// 링크의 제목과 미리보기 그림 주소를 알려 준다 (브라우저는 다른 사이트를 직접 읽을 수 없어서)
const dns = require('node:dns').promises;
const net = require('node:net');

const isPrivate = (ip) => net.isIPv4(ip)
  ? /^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)
  : !/^[23]/i.test(ip); // IPv6 는 공인 주소(2000::/3)만

// 내부망 주소로 가는 요청은 막는다
async function safe(url) {
  if (!/^https?:$/.test(url.protocol) || (url.port && !['80', '443'].includes(url.port))) return false;
  const found = await dns.lookup(url.hostname, { all: true });
  return found.length > 0 && found.every((a) => !isPrivate(a.address));
}

async function read(start) {
  let url = new URL(start);
  for (let hop = 0; hop < 5; hop++) {
    if (!(await safe(url))) throw new Error('blocked');
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)', accept: 'text/html' } });
    const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (next) { url = new URL(next, url); continue; }
    if (!res.ok || !/text\/html/i.test(res.headers.get('content-type') || '')) return { url, html: '' };
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      chunks.push(chunk);
      size += chunk.length;
      if (size > 600000) break;
    }
    return { url, html: Buffer.concat(chunks).toString('utf8') };
  }
  throw new Error('too many redirects');
}

const decode = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, 16)))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n)))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

function meta(html, key) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const name = tag.match(/(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (name?.toLowerCase() === key) return decode(tag.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find((v) => v !== undefined) || '');
  }
  return '';
}

module.exports = async (req, res) => {
  const out = { title: '', image: '' };
  try {
    const { url, html } = await read(String(req.query.url || '').slice(0, 2000));
    out.title = (meta(html, 'og:title') || decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '')).trim().slice(0, 120);
    const image = meta(html, 'og:image') || meta(html, 'twitter:image');
    if (image) {
      const full = new URL(image, url);
      if (/^https?:$/.test(full.protocol)) out.image = full.href.replace(/^http:/, 'https:');
    }
  } catch { /* 못 읽으면 빈 값 */ }
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
  res.status(200).json(out);
};
