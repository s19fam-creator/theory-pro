// Theory Pro – קורא PDF מינימלי ללא תלויות: טקסט (עם מיקום), תמונות וקווי טבלה לכל עמוד.
// מותאם ל"לוח התמרורים" של משרד התחבורה: כולל פענוח גופן David שבו הטקסט נשמר כמספרי גליפים.
import fs from 'node:fs';
import zlib from 'node:zlib';

export function readPdf(file) {
  const buf = fs.readFileSync(file);
  const src = buf.toString('latin1');

  // ---------- אובייקטים ----------
  const objs = new Map();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length;
    objs.set(+m[1], { start, end: src.indexOf('endobj', start) });
  }
  const objStreamCache = new Map();
  const rawObj = n => { const o = objs.get(n); return o ? src.slice(o.start, o.end) : (objStreamCache.get(n) ?? null); };
  function streamOf(n) {
    const o = objs.get(n);
    if (!o) return null;
    const body = src.slice(o.start, o.end);
    const si = body.indexOf('stream');
    if (si < 0) return null;
    let ds = o.start + si + 6;
    if (src[ds] === '\r') ds++;
    if (src[ds] === '\n') ds++;
    const dict = body.slice(0, si);
    let len = +((dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/) || [])[1] || 0);
    const lref = dict.match(/\/Length\s+(\d+)\s+0\s+R/);
    if (lref) len = +rawObj(+lref[1]).trim();
    let data = buf.subarray(ds, ds + len);
    if (/FlateDecode/.test(dict)) { try { data = zlib.inflateSync(data); } catch { try { data = zlib.inflateRawSync(data.subarray(2)); } catch { return null; } } }
    return { dict, data };
  }
  for (const [n] of objs) {
    const b = rawObj(n);
    if (b && /\/Type\s*\/ObjStm/.test(b.slice(0, 300))) {
      const s = streamOf(n); if (!s) continue;
      const N = +s.dict.match(/\/N\s+(\d+)/)[1], first = +s.dict.match(/\/First\s+(\d+)/)[1];
      const txt = s.data.toString('latin1');
      const nums = txt.slice(0, first).trim().split(/\s+/).map(Number);
      for (let i = 0; i < N; i++) {
        const on = nums[i * 2], off = nums[i * 2 + 1], next = i + 1 < N ? nums[i * 2 + 3] : txt.length - first;
        objStreamCache.set(on, txt.slice(first + off, first + next));
      }
    }
  }
  const ref = (s, key) => { const r = s.match(new RegExp('/' + key + '\\s+(\\d+)\\s+0\\s+R')); return r ? +r[1] : null; };

  // ---------- מפות גליפים מגופני TrueType מוטמעים (glyphId -> תו) ----------
  const glyphMaps = {};
  for (const n of [...objs.keys(), ...objStreamCache.keys()]) {
    const ob = rawObj(n);
    if (!ob || !/\/Type\s*\/FontDescriptor/.test(ob)) continue;
    const name = (ob.match(/\/FontName\s*\/([^\s/>]+)/) || [])[1];
    const ff = ob.match(/\/FontFile2\s+(\d+)\s+0\s+R/);
    const ttf = ff && streamOf(+ff[1])?.data;
    if (name && ttf) glyphMaps[name] = ttfGlyphToUnicode(ttf);
  }

  // ---------- עמודים ----------
  function collectPages(n, out = []) {
    const b = rawObj(n);
    if (/\/Type\s*\/Pages/.test(b)) b.match(/\/Kids\s*\[([^\]]*)\]/)[1].match(/(\d+)\s+0\s+R/g).forEach(x => collectPages(+x.split(/\s+/)[0], out));
    else out.push(n);
    return out;
  }
  const rootN = +src.match(/\/Root\s+(\d+)\s+0\s+R/)[1];
  const pageObjs = collectPages(ref(rawObj(rootN), 'Pages'));

  function dictBlock(s, key) {
    const i = s.indexOf('/' + key);
    if (i < 0) return null;
    let j = i + key.length + 1;
    while (/\s/.test(s[j])) j++;
    if (s.startsWith('<<', j)) { let d = 0, k = j; for (; k < s.length; k++) { if (s.startsWith('<<', k)) { d++; k++; } else if (s.startsWith('>>', k)) { d--; k++; if (!d) break; } } return s.slice(j, k + 1); }
    const r = s.slice(j).match(/^(\d+)\s+0\s+R/); return r ? rawObj(+r[1]) : null;
  }

  const fontCache = new Map();
  function fontInfo(fontObjText) {
    if (fontCache.has(fontObjText)) return fontCache.get(fontObjText);
    const tu = ref(fontObjText, 'ToUnicode');
    let cmap = null;
    if (tu) { const s = streamOf(tu); if (s) cmap = parseCMap(s.data.toString('latin1')); }
    const base = (fontObjText.match(/\/BaseFont\s*\/([^\s/>]+)/) || [])[1];
    const info = { cmap, two: /Type0/.test(fontObjText), gmap: glyphMaps[base] || null };
    fontCache.set(fontObjText, info);
    return info;
  }
  function decodeStr(bytes, font) {
    let out = '';
    // גופן פשוט שהטקסט בו נכתב כמספרי גליפים בני 2 בתים
    if (font && !font.two && font.gmap && bytes.length >= 2 && bytes.length % 2 === 0 && bytes.every((b, i) => i % 2 || b === 0)) {
      for (let i = 0; i < bytes.length; i += 2) { const g = (bytes[i] << 8) | bytes[i + 1]; out += font.gmap[g] ?? (g === 3 ? ' ' : ''); }
      return out;
    }
    if (font?.two) { for (let i = 0; i + 1 < bytes.length; i += 2) out += font.cmap?.get((bytes[i] << 8) | bytes[i + 1]) ?? ''; }
    else for (const b of bytes) out += font?.cmap?.get(b) ?? String.fromCharCode(b);
    return out;
  }

  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  const r1 = v => +v.toFixed(1);
  const pages = pageObjs.map((pid, idx) => {
    const pobj = rawObj(pid);
    const res = dictBlock(pobj, 'Resources') || '';
    const fonts = {};
    for (const f of (dictBlock(res, 'Font') || '').matchAll(/\/([\w.+-]+)\s+(\d+)\s+0\s+R/g)) fonts[f[1]] = fontInfo(rawObj(+f[2]));
    const mediaBox = (pobj.match(/\/MediaBox\s*\[([^\]]*)\]/) || [, '0 0 595 842'])[1].trim().split(/\s+/).map(Number);
    const carr = pobj.match(/\/Contents\s*\[([^\]]*)\]/);
    const cids = carr ? carr[1].match(/(\d+)\s+0\s+R/g).map(x => +x.split(/\s+/)[0]) : [ref(pobj, 'Contents')];
    const content = cids.map(c => streamOf(c)?.data.toString('latin1') || '').join('\n');

    const runs = [], images = [], paths = [];
    let font = null, tm = [1, 0, 0, 1, 0, 0], lm = tm, ctm = [1, 0, 0, 1, 0, 0], cur = ctm;
    const stack = [];
    const tokRe = /\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]*>|\[|\]|\/[^\s/\[\]()<>]+|[-+]?\d*\.?\d+|[A-Za-z'"*]+/g;
    let t, operands = [];
    const emit = str => { const p = mul(tm, ctm); runs.push({ x: r1(p[4]), y: r1(p[5]), s: str }); };
    const strOf = s => (s.startsWith('(') ? decodeStr(litBytes(s.slice(1, -1)), font) : decodeStr(hexBytes(s), font));
    while ((t = tokRe.exec(content))) {
      const v = t[0];
      if (!(/^[A-Za-z'"*]+$/.test(v) && !['true', 'false', 'null'].includes(v))) { operands.push(v); continue; }
      const a = operands; operands = [];
      switch (v) {
        case 'q': stack.push(ctm); break;
        case 'Q': ctm = stack.pop() || [1, 0, 0, 1, 0, 0]; break;
        case 'cm': ctm = mul(a.slice(-6).map(Number), ctm); break;
        case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break;
        case 'Tf': font = fonts[a[0].slice(1)]; break;
        case 'Tm': tm = lm = a.slice(-6).map(Number); break;
        case 'Td': case 'TD': lm = mul([1, 0, 0, 1, +a[0], +a[1]], lm); tm = lm; break;
        case 'Tj': case "'": case '"': emit(strOf(a[a.length - 1])); break;
        case 'TJ': emit(a.filter(x => x.startsWith('(') || x.startsWith('<')).map(strOf).join('')); break;
        case 're': { const [x, y, w, h] = a.slice(-4).map(Number); const p0 = mul([1, 0, 0, 1, x, y], ctm), p1 = mul([1, 0, 0, 1, x + w, y + h], ctm); paths.push({ x0: r1(Math.min(p0[4], p1[4])), y0: r1(Math.min(p0[5], p1[5])), x1: r1(Math.max(p0[4], p1[4])), y1: r1(Math.max(p0[5], p1[5])) }); break; }
        case 'm': cur = mul([1, 0, 0, 1, +a[0], +a[1]], ctm); break;
        case 'l': { const n2 = mul([1, 0, 0, 1, +a[0], +a[1]], ctm); paths.push({ x0: r1(Math.min(cur[4], n2[4])), y0: r1(Math.min(cur[5], n2[5])), x1: r1(Math.max(cur[4], n2[4])), y1: r1(Math.max(cur[5], n2[5])) }); cur = n2; break; }
        case 'Do': images.push({ x0: r1(Math.min(ctm[4], ctm[4] + ctm[0])), x1: r1(Math.max(ctm[4], ctm[4] + ctm[0])), y0: r1(Math.min(ctm[5], ctm[5] + ctm[3])), y1: r1(Math.max(ctm[5], ctm[5] + ctm[3])) }); break;
      }
    }
    return { page: idx + 1, width: mediaBox[2] - mediaBox[0], height: mediaBox[3] - mediaBox[1], runs, images, paths };
  });
  return { pages };
}

function parseCMap(txt) {
  const map = new Map();
  const uni = h => { let s = ''; for (let i = 0; i < h.length; i += 4) s += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return s; };
  for (const blk of txt.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const p of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(parseInt(p[1], 16), uni(p[2]));
  for (const blk of txt.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const p of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)) {
      const a = parseInt(p[1], 16), b = parseInt(p[2], 16);
      if (p[4]) { const base = parseInt(p[4], 16); for (let c = a; c <= b; c++) map.set(c, String.fromCodePoint(base + c - a)); }
      else { const arr = [...p[5].matchAll(/<([0-9a-fA-F]+)>/g)].map(x => uni(x[1])); for (let c = a; c <= b; c++) map.set(c, arr[c - a] || ''); }
    }
  }
  return map;
}

function litBytes(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') {
      const n = s[++i];
      if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(s[i + 1])) o += s[++i]; out.push(parseInt(o, 8)); }
      else out.push({ n: 10, r: 13, t: 9, b: 8, f: 12 }[n] ?? n.charCodeAt(0));
    } else out.push(c.charCodeAt(0));
  }
  return out;
}
function hexBytes(s) { const h = s.slice(1, -1).replace(/\s/g, ''); const out = []; for (let i = 0; i < h.length; i += 2) out.push(parseInt(h.slice(i, i + 2).padEnd(2, '0'), 16)); return out; }

function ttfGlyphToUnicode(ttf) {
  const g2u = {};
  try {
    const numTables = ttf.readUInt16BE(4);
    let cmapOff = null;
    for (let i = 0; i < numTables; i++) { const r = 12 + i * 16; if (ttf.toString('latin1', r, r + 4) === 'cmap') cmapOff = ttf.readUInt32BE(r + 8); }
    if (cmapOff == null) return g2u;
    const n = ttf.readUInt16BE(cmapOff + 2);
    for (let i = 0; i < n; i++) {
      const pid = ttf.readUInt16BE(cmapOff + 4 + i * 8), eid = ttf.readUInt16BE(cmapOff + 6 + i * 8), t = cmapOff + ttf.readUInt32BE(cmapOff + 8 + i * 8);
      if (ttf.readUInt16BE(t) !== 4) continue;
      const segX2 = ttf.readUInt16BE(t + 6), ends = t + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ros = deltas + segX2;
      for (let s = 0; s < segX2 / 2; s++) {
        const end = ttf.readUInt16BE(ends + s * 2), start = ttf.readUInt16BE(starts + s * 2), delta = ttf.readInt16BE(deltas + s * 2), ro = ttf.readUInt16BE(ros + s * 2);
        for (let c = start; c <= end && c !== 0xFFFF; c++) {
          let g = ro === 0 ? (c + delta) & 0xFFFF : ttf.readUInt16BE(ros + s * 2 + ro + (c - start) * 2);
          if (ro !== 0 && g) g = (g + delta) & 0xFFFF;
          if (g && !(g in g2u)) g2u[g] = String.fromCharCode(pid === 3 && eid === 0 && c >= 0xF000 ? c - 0xF000 : c);
        }
      }
    }
  } catch { /* גופן פגום – מתעלמים */ }
  return g2u;
}
