// ZIP 읽기·쓰기 (패들렛 내보내기 읽기, 모든 파일 내려받기, 엑셀 만들기)
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const header = (sig, fields) => {
  const out = new Uint8Array(4 + fields.reduce((s, [n]) => s + n, 0));
  const view = new DataView(out.buffer);
  view.setUint32(0, sig, true);
  let at = 4;
  for (const [n, v] of fields) { n === 2 ? view.setUint16(at, v, true) : view.setUint32(at, v, true); at += n; }
  return out;
};

// files: [{ name, data: Uint8Array | string }] — 압축 없이 담는다
export function makeZip(files, type = 'application/zip') {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const common = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
    const local = header(0x04034b50, common);
    parts.push(local, name, data);
    central.push(header(0x02014b50, [[2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), name);
    offset += local.length + name.length + data.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  return new Blob([...parts, ...central, header(0x06054b50, [[2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0]])], { type });
}

// 패들렛 ZIP 은 뒤쪽 목록이 깨져 있어, 앞에서부터 파일 머리표를 따라 읽는다.
export async function readZip(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(b.buffer);
  const marks = [];
  for (let i = 0; i + 4 <= b.length; i++) {
    if (b[i] === 0x50 && b[i + 1] === 0x4b && ((b[i + 2] === 3 && b[i + 3] === 4) || (b[i + 2] === 1 && b[i + 3] === 2))) marks.push(i);
  }
  const out = [];
  for (let k = 0; k < marks.length; k++) {
    const i = marks[k];
    if (b[i + 2] !== 3) continue;
    const method = view.getUint16(i + 8, true);
    const start = i + 30 + view.getUint16(i + 26, true) + view.getUint16(i + 28, true);
    const size = view.getUint32(i + 18, true);
    const body = b.subarray(start, size ? start + size : marks[k + 1] ?? b.length);
    const data = method === 8
      ? new Uint8Array(await new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
      : body;
    out.push(new TextDecoder().decode(data));
  }
  return out;
}
