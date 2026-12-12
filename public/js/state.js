// Single-source-of-truth parameter schema, sanitisation, URL hash codecs, presets, and resilient storage.

import { CVD, clamp } from './color.js';

// key: [min, max, step, default]
// Default colours (warm ochre vs sage green) pass both Clear to read (normal) and Hidden (deutan).
export const SCHEMA = {
  hA: [0, 360, 1, 40],
  sA: [0, 1, 0.01, 0.5],
  hB: [0, 360, 1, 121],
  sB: [0, 1, 0.01, 0.55],
  spread: [0, 30, 1, 6],
  yMin: [0.02, 0.88, 0.01, 0.12],
  yMax: [0.04, 0.9, 0.01, 0.45],
  rMin: [2, 12, 0.5, 2.5],
  rMax: [3, 16, 0.5, 6],
  weight: [0, 1, 0.05, 0.2],
  sev: [0, 1, 0.05, 1]
};

export const FONTS = {
  sans: ['Heavy sans', 'PlateSans'],
  round: ['Rounded', 'PlateRound'],
  slab: ['Slab serif', 'PlateSlab']
};

export const PKEY = 'dotveil.presets.v1';
export const DKEY = 'dotveil.draft.v1';
export const LEGACY_PKEY = 'ht.presets.v1';
export const LEGACY_DKEY = 'ht.draft.v1';
export const MAX_PRESETS = 50;

export const num = (v, d) => {
  if (v === undefined || v === null || v === '') return d;
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

// Limit text by grapheme clusters (falling back to code points) rather than raw UTF-16 code units
export function clampText(str, maxGraphemes = 80) {
  const clean = str.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '');
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    let out = '', count = 0;
    for (const s of seg.segment(clean)) {
      if (count >= maxGraphemes) break;
      out += s.segment;
      count++;
    }
    return out;
  }
  return Array.from(clean).slice(0, maxGraphemes).join('');
}

export function sanitize(o) {
  o = o && typeof o === 'object' ? o : {};
  const r = {};
  for (const k in SCHEMA) {
    const [a, b, , d] = SCHEMA[k];
    r[k] = clamp(num(o[k], d), a, b);
  }
  if (r.yMin > r.yMax - 0.02) r.yMin = r.yMax - 0.02;
  if (r.rMin > r.rMax) r.rMin = r.rMax;
  r.font = typeof o.font === 'string' && Object.prototype.hasOwnProperty.call(FONTS, o.font) ? o.font : 'sans';
  r.cvd = typeof o.cvd === 'string' && Object.prototype.hasOwnProperty.call(CVD, o.cvd) ? o.cvd : 'deutan';
  r.seed = Math.floor(clamp(num(o.seed, 7), 0, 2147483647));
  r.text = typeof o.text === 'string' ? clampText(o.text, 80) : 'HELLO';
  return r;
}

export const pickParams = s => {
  const r = { font: s.font, cvd: s.cvd };
  for (const k in SCHEMA) r[k] = s[k];
  return r;
};

export function cleanPresets(d) {
  const out = { presets: Object.create(null), default: null };
  if (!d || typeof d !== 'object') return out;
  const p = d.presets && typeof d.presets === 'object' ? d.presets : {};
  let n = 0;
  for (const name of Object.keys(p)) {
    if (n >= MAX_PRESETS) break;
    const nm = String(name).trim().slice(0, 40);
    if (!nm || nm === '__proto__' || nm === 'constructor' || nm === 'prototype') continue;
    out.presets[nm] = pickParams(sanitize(p[name]));
    n++;
  }
  const df = typeof d.default === 'string' ? d.default.trim().slice(0, 40) : '';
  if (df && Object.prototype.hasOwnProperty.call(out.presets, df)) out.default = df;
  return out;
}

export function toHash(S, view = false) {
  const p = new URLSearchParams();
  p.set('v', '1');
  p.set('t', S.text);
  p.set('f', S.font);
  p.set('cvd', S.cvd);
  p.set('seed', String(S.seed));
  for (const k in SCHEMA) p.set(k, String(+S[k].toFixed(3)));
  if (view) p.set('view', '1');
  return p.toString();
}

export function fromHash(hashStr) {
  const h = (hashStr || '').replace(/^#/, '');
  if (!h) return null;
  const p = new URLSearchParams(h);
  if (p.get('v') !== '1') return null;
  const o = {};
  for (const k in SCHEMA) o[k] = p.get(k);
  o.text = p.get('t') ?? undefined;
  o.font = p.get('f');
  o.cvd = p.get('cvd');
  o.seed = p.get('seed');
  return { s: sanitize(o), view: p.get('view') === '1' };
}

/**
 * Storage wrapper that switches BOTH reads and writes to an in-memory fallback
 * if localStorage throws (e.g. quota exceeded or privacy mode), preventing
 * newly written values from vanishing behind stale localStorage reads.
 */
export function createStore(storage) {
  const mem = Object.create(null);
  let blocked = !storage;

  function fallbackToMem() {
    if (blocked) return;
    blocked = true;
    try {
      for (const k of [PKEY, DKEY, LEGACY_PKEY, LEGACY_DKEY]) {
        const v = storage.getItem(k);
        if (v !== null && !(k in mem)) mem[k] = v;
      }
    } catch (_) { /* ignore */ }
  }

  return {
    get isBlocked() { return blocked; },
    get(k) {
      if (blocked) return k in mem ? mem[k] : null;
      try { return storage.getItem(k); }
      catch (_) { fallbackToMem(); return k in mem ? mem[k] : null; }
    },
    set(k, v) {
      mem[k] = v;
      if (blocked) return false;
      try { storage.setItem(k, v); return true; }
      catch (_) { fallbackToMem(); mem[k] = v; return false; }
    },
    remove(k) {
      delete mem[k];
      if (blocked) return;
      try { storage.removeItem(k); } catch (_) { /* ignore */ }
    }
  };
}

export function makeFilename(text, seed) {
  let slug = '';
  try {
    slug = (text || '')
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
  } catch (_) {
    slug = (text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
  }
  return 'dotveil-' + (slug || 'text') + '-' + seed + '.png';
}
