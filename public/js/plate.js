// Text layout (script/RTL/grapheme aware), deterministic circle-packing, and canvas rendering.

import { clamp, colorY, rgbStr, simM, simRGB } from './color.js';
import { FONTS } from './state.js';

export const W = 640;
export const H = 480;

export function rng(a) {
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Detect RTL from the first strong directional character (Hebrew, Arabic, Syriac, Thaana, NKo, etc.)
const RTL_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_RE = /[A-Za-z\u00C0-\u024F\u0370-\u052F\u0900-\u1FFF\u2C00-\uD7FF]/;

export function detectDirection(text) {
  for (const ch of text || '') {
    if (RTL_RE.test(ch)) return 'rtl';
    if (LTR_RE.test(ch)) return 'ltr';
  }
  return 'ltr';
}

// Bundled WOFF2 files cover Basic Latin + Latin-1 Supplement + select punctuation.
const NON_LATIN_RE = /[^\u0000-\u00FF\u0131\u0152\u0153\u02BB\u02BC\u02C6\u02DA\u02DC\u2000-\u206F\u2074\u20AC\u2122\u2191\u2193\u2212\u2215\uFEFF]/;

export function hasNonLatin(text) {
  return NON_LATIN_RE.test(text || '');
}

const wordSeg = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'word' })
  : null;

const graphemeSeg = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

function splitGraphemes(str) {
  if (graphemeSeg) return Array.from(graphemeSeg.segment(str), s => s.segment);
  return Array.from(str);
}

function splitTokens(line) {
  if (!line.trim()) return [];
  if (wordSeg) {
    const out = [];
    let buf = '';
    for (const seg of wordSeg.segment(line)) {
      if (/^\s+$/.test(seg.segment)) {
        if (buf) { out.push({ text: buf, join: ' ' }); buf = ''; }
      } else if (seg.isWordLike) {
        if (buf) { out.push({ text: buf, join: '' }); buf = ''; }
        out.push({ text: seg.segment, join: '' });
      } else {
        buf += seg.segment;
      }
    }
    if (buf) out.push({ text: buf, join: '' });
    // Re-attach spaces cleanly when original line had spaces
    if (/\s/.test(line)) {
      return line.trim().split(/\s+/).map((w, idx) => ({ text: w, join: idx ? ' ' : '' }));
    }
    return out;
  }
  return line.trim().split(/\s+/).map((w, idx) => ({ text: w, join: idx ? ' ' : '' }));
}

export function layoutText(mc, text, stack, fontWeight = '400') {
  const maxW = W - 56, maxH = H - 48, MAXL = 5;
  const raw = (text || '').split('\n');
  const truncated = raw.length > MAXL;
  const paras = raw.slice(0, MAXL);
  const measure = (s, fs) => {
    mc.font = fontWeight + ' ' + fs + 'px ' + stack;
    return mc.measureText(s).width;
  };

  const wrap = fs => {
    const out = [];
    for (const p of paras) {
      const tokens = splitTokens(p);
      if (!tokens.length) { out.push(''); continue; }
      let cur = '';
      for (const tok of tokens) {
        const candidate = cur ? cur + tok.join + tok.text : tok.text;
        if (!cur || measure(candidate, fs) <= maxW) {
          cur = candidate;
        } else {
          out.push(cur);
          cur = tok.text;
        }
      }
      out.push(cur);
    }
    return out;
  };

  for (let fs = 220; fs >= 20; fs -= 4) {
    const lines = wrap(fs);
    if (lines.length <= MAXL && lines.length * fs * 1.12 <= maxH && lines.every(l => measure(l, fs) <= maxW)) {
      return { fs, lines, truncated };
    }
  }

  // Fallback at smallest size: break long lines by grapheme cluster
  const fs = 20, out = [];
  let cut = truncated;
  for (const l of wrap(fs)) {
    let cur = '';
    for (const g of splitGraphemes(l)) {
      if (cur && measure(cur + g, fs) > maxW) {
        out.push(cur);
        cur = g;
      } else {
        cur += g;
      }
    }
    out.push(cur);
  }
  if (out.length > MAXL) cut = true;
  return { fs, lines: out.slice(0, MAXL), truncated: cut };
}

/**
 * Pure deterministic circle-packing + mask classification.
 * Uses an acceptance-collapse early exit so low-end devices don't waste tens of
 * thousands of futile collision checks once the plate is saturated.
 */
export function packDots(S, on, width = W, height = H) {
  const inside = (x, y, r) => {
    const k = r * 0.6;
    let c = 0;
    const pts = [[0, 0], [k, 0], [-k, 0], [0, k], [0, -k]];
    for (let i = 0; i < 5; i++) {
      const xx = clamp((x + pts[i][0]) | 0, 0, width - 1);
      const yy = clamp((y + pts[i][1]) | 0, 0, height - 1);
      if (on[yy * width + xx]) c++;
    }
    return c >= 3;
  };

  const rMin = S.rMin, rMax = S.rMax;
  const R = rng(S.seed);
  const cs = 2 * rMax + 2;
  const gw = Math.ceil(width / cs);
  const gh = Math.ceil(height / cs);
  const grid = Array.from({ length: gw * gh }, () => []);
  const xs = [], ys = [], rs = [];
  const N = 80000;
  // Once we're past the large-dot phase and hit 3500 misses in a row, the plate is packed.
  let misses = 0;
  const maxMisses = 3500;

  for (let i = 0; i < N; i++) {
    const t = i / N;
    let r = (rMax * (1 - t) + rMin * t) * (0.85 + 0.3 * R());
    r = clamp(r, rMin, rMax);
    const x = r + R() * (width - 2 * r);
    const y = r + R() * (height - 2 * r);
    const gx = (x / cs) | 0;
    const gy = (y / cs) | 0;
    let ok = true;

    const ax0 = Math.max(0, gx - 1), ax1 = Math.min(gw - 1, gx + 1);
    const by0 = Math.max(0, gy - 1), by1 = Math.min(gh - 1, gy + 1);
    for (let a = ax0; a <= ax1 && ok; a++) {
      for (let b = by0; b <= by1; b++) {
        const cell = grid[b * gw + a];
        for (let k = 0; k < cell.length; k++) {
          const j = cell[k];
          const dx = xs[j] - x, dy = ys[j] - y, rr = rs[j] + r + 1;
          if (dx * dx + dy * dy < rr * rr) { ok = false; break; }
        }
        if (!ok) break;
      }
    }

    if (!ok) {
      misses++;
      if (t > 0.72 && misses >= maxMisses) break;
      continue;
    }
    misses = 0;
    grid[gy * gw + gx].push(xs.length);
    xs.push(x);
    ys.push(y);
    rs.push(r);
  }

  const n = xs.length;
  const ins = new Uint8Array(n);
  const u = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    ins[i] = inside(xs[i], ys[i], rs[i]) ? 1 : 0;
    u[3 * i] = R();
    u[3 * i + 1] = R();
    u[3 * i + 2] = R();
  }
  return { xs, ys, rs, ins, u };
}

export async function packPlate(S, isCancelled) {
  const fam = FONTS[S.font][1];
  const nonLatin = hasNonLatin(S.text);
  const fontWeight = nonLatin ? '700' : '400';
  try {
    await document.fonts.load('400 64px "' + fam + '"', S.text || ' ');
  } catch (_) { /* ignore */ }
  if (isCancelled && isCancelled()) return null;

  const stack = '"' + fam + '","Noto Sans Devanagari","Noto Sans Arabic","Noto Sans SC","Arial Black","Segoe UI",Arial,sans-serif';
  const mk = document.createElement('canvas');
  mk.width = W;
  mk.height = H;
  const mc = mk.getContext('2d', { willReadFrequently: true });
  mc.direction = detectDirection(S.text);

  const L = layoutText(mc, S.text, stack, fontWeight);
  mc.fillStyle = '#000';
  mc.fillRect(0, 0, W, H);
  mc.fillStyle = '#fff';
  mc.strokeStyle = '#fff';
  mc.textAlign = 'center';
  mc.textBaseline = 'middle';
  mc.lineJoin = 'round';
  mc.font = fontWeight + ' ' + L.fs + 'px ' + stack;

  // Give non-Latin fallback glyphs a small extra stroke floor so thin system fonts stay readable
  const effWeight = nonLatin ? Math.max(S.weight, 0.25) : S.weight;
  const lw = effWeight * L.fs * 0.07;
  if (lw > 0) mc.lineWidth = lw;
  const lh = L.fs * 1.12;
  const y0 = H / 2 - ((L.lines.length - 1) * lh) / 2;
  L.lines.forEach((l, i) => {
    if (lw > 0) mc.strokeText(l, W / 2, y0 + i * lh);
    mc.fillText(l, W / 2, y0 + i * lh);
  });

  const md = mc.getImageData(0, 0, W, H).data;
  const on = new Uint8Array(W * H);
  let area = 0;
  for (let i = 0; i < W * H; i++) {
    if (md[i * 4] > 127) { on[i] = 1; area++; }
  }
  let edge = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (on[i] && (!on[i - 1] || !on[i + 1] || !on[i - W] || !on[i + W])) edge++;
    }
  }
  const strokeW = edge ? (2 * area) / edge : 0;
  const packed = packDots(S, on, W, H);
  return { ...packed, strokeW, truncated: L.truncated, nonLatin };
}

export function dotColors(S, G) {
  const { xs, ins, u } = G;
  const out = new Array(xs.length);
  for (let i = 0; i < xs.length; i++) {
    const a = ins[i];
    const Y = S.yMin + (S.yMax - S.yMin) * u[3 * i];
    const h = (a ? S.hA : S.hB) + (u[3 * i + 1] * 2 - 1) * S.spread;
    const s = Math.min(1, (a ? S.sA : S.sB) * (0.85 + 0.15 * u[3 * i + 2]));
    out[i] = colorY(h, s, Y);
  }
  return out;
}

export function paintPlate(ctx, scale, mode, S, G, cols) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const M = mode === 'sim' ? simM(S.cvd, S.sev) : null;
  const gap = colorY(0, 0, (S.yMin + S.yMax) / 2);
  ctx.fillStyle = mode === 'reveal' ? '#141416' : rgbStr(M ? simRGB(gap, M) : gap);
  ctx.fillRect(0, 0, W, H);
  if (!G || !cols) return;

  const { xs, ys, rs, ins } = G;
  const TAU = Math.PI * 2;

  if (mode === 'reveal') {
    // Fast batched path: only 2 fill() calls total
    ctx.fillStyle = '#2a2a2e';
    ctx.beginPath();
    for (let i = 0; i < xs.length; i++) {
      if (!ins[i]) {
        ctx.moveTo(xs[i] + rs[i], ys[i]);
        ctx.arc(xs[i], ys[i], rs[i], 0, TAU);
      }
    }
    ctx.fill();

    ctx.fillStyle = '#7E9CD8';
    ctx.beginPath();
    for (let i = 0; i < xs.length; i++) {
      if (ins[i]) {
        ctx.moveTo(xs[i] + rs[i], ys[i]);
        ctx.arc(xs[i], ys[i], rs[i], 0, TAU);
      }
    }
    ctx.fill();
    return;
  }

  // Group identical rgb strings so each unique colour uses a single fillStyle + fill()
  const buckets = new Map();
  for (let i = 0; i < xs.length; i++) {
    const col = M ? simRGB(cols[i], M) : cols[i];
    const key = rgbStr(col);
    let list = buckets.get(key);
    if (!list) { list = []; buckets.set(key, list); }
    list.push(i);
  }
  for (const [style, idxs] of buckets) {
    ctx.fillStyle = style;
    ctx.beginPath();
    for (let k = 0; k < idxs.length; k++) {
      const i = idxs[k];
      ctx.moveTo(xs[i] + rs[i], ys[i]);
      ctx.arc(xs[i], ys[i], rs[i], 0, TAU);
    }
    ctx.fill();
  }
}
