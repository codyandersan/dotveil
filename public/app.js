'use strict';
(() => {
const $ = id => document.getElementById(id);
const W = 640, H = 480;
const DPR = Math.min(3, Math.max(1, window.devicePixelRatio || 1));

/* ---------- parameters: one schema for sliders, links, presets and storage ---------- */
// key: [min, max, step, default]
const SCHEMA = {
  hA: [0, 360, 1, 15], sA: [0, 1, .01, .55], hB: [0, 360, 1, 95], sB: [0, 1, .01, .55], spread: [0, 30, 1, 6],
  yMin: [.02, .88, .01, .12], yMax: [.04, .9, .01, .45],
  rMin: [2, 12, .5, 2.5], rMax: [3, 16, .5, 6],
  weight: [0, 1, .05, .2], sev: [0, 1, .05, 1]
};
const FONTS = { sans: ['Heavy sans', 'PlateSans'], round: ['Rounded', 'PlateRound'], slab: ['Slab serif', 'PlateSlab'] };
// Machado et al. (2009) CVD matrices at severity 1, plus Rec. 709 luminance for achromatopsia
const CVD = {
  deutan: { label: 'deuteranomaly', m: [[.367322, .860646, -.227968], [.280085, .672501, .047413], [-.011820, .042940, .968881]] },
  protan: { label: 'protanomaly', m: [[.152286, 1.052583, -.204868], [.114503, .786281, .099216], [-.003882, -.048116, 1.051998]] },
  tritan: { label: 'tritanomaly', m: [[1.255528, -.076749, -.178779], [-.078411, .930809, .147602], [.004733, .691367, .303900]] },
  achrom: { label: 'achromatopsia', m: [[.2126, .7152, .0722], [.2126, .7152, .0722], [.2126, .7152, .0722]] }
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, d) => { if (v === undefined || v === null || v === '') return d; const n = Number(v); return Number.isFinite(n) ? n : d; };

function sanitize(o) {
  o = o && typeof o === 'object' ? o : {};
  const r = {};
  for (const k in SCHEMA) { const [a, b, , d] = SCHEMA[k]; r[k] = clamp(num(o[k], d), a, b); }
  if (r.yMin > r.yMax - .02) r.yMin = r.yMax - .02;
  if (r.rMin > r.rMax) r.rMin = r.rMax;
  r.font = typeof o.font === 'string' && Object.prototype.hasOwnProperty.call(FONTS, o.font) ? o.font : 'sans';
  r.cvd = typeof o.cvd === 'string' && Object.prototype.hasOwnProperty.call(CVD, o.cvd) ? o.cvd : 'deutan';
  r.seed = Math.floor(clamp(num(o.seed, 7), 0, 2147483647));
  r.text = typeof o.text === 'string' ? o.text.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').slice(0, 80) : 'HELLO';
  return r;
}
const pickParams = s => { const r = { font: s.font, cvd: s.cvd }; for (const k in SCHEMA) r[k] = s[k]; return r; };

/* ---------- storage (falls back to memory when the browser blocks it) ---------- */
const mem = {};
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return mem[k] ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { mem[k] = v; return false; } }
};
const PKEY = 'dotveil.presets.v1', DKEY = 'dotveil.draft.v1';

function cleanPresets(d) {
  const out = { presets: Object.create(null), default: null };
  if (!d || typeof d !== 'object') return out;
  const p = d.presets && typeof d.presets === 'object' ? d.presets : {};
  let n = 0;
  for (const name of Object.keys(p)) {
    if (n >= 50) break;
    const nm = String(name).trim().slice(0, 40);
    if (!nm || nm === '__proto__') continue;
    out.presets[nm] = pickParams(sanitize(p[name]));
    n++;
  }
  const df = typeof d.default === 'string' ? d.default.trim().slice(0, 40) : '';
  if (df && out.presets[df]) out.default = df;
  return out;
}
let PR = (() => { try { return cleanPresets(JSON.parse(store.get(PKEY) ?? store.get('ht.presets.v1'))); } catch (e) { return cleanPresets(null); } })();
let warned = false;
function persistPresets() {
  const ok = store.set(PKEY, JSON.stringify({ v: 1, presets: PR.presets, default: PR.default }));
  if (!ok && !warned) { warned = true; toast('Browser storage is blocked. Presets will be lost when you close this tab.'); }
}

/* ---------- share links ---------- */
function toHash(view) {
  const p = new URLSearchParams();
  p.set('v', '1'); p.set('t', S.text); p.set('f', S.font); p.set('cvd', S.cvd); p.set('seed', S.seed);
  for (const k in SCHEMA) p.set(k, +S[k].toFixed(3));
  if (view) p.set('view', '1');
  return p.toString();
}
function fromHash() {
  const h = location.hash.slice(1);
  if (!h) return null;
  const p = new URLSearchParams(h);
  if (p.get('v') !== '1') return null;
  const o = {};
  for (const k in SCHEMA) o[k] = p.get(k);
  o.text = p.get('t') ?? undefined; o.font = p.get('f'); o.cvd = p.get('cvd'); o.seed = p.get('seed');
  return { s: sanitize(o), view: p.get('view') === '1' };
}

/* ---------- initial state: link > last session > default preset > built-in ---------- */
let S, VIEW = false;
(() => {
  const hs = fromHash();
  if (hs) { S = hs.s; VIEW = hs.view; return; }
  try { const d = JSON.parse(store.get(DKEY) ?? store.get('ht.draft.v1')); if (d && typeof d === 'object') { S = sanitize(d); return; } } catch (e) {}
  S = sanitize(PR.default ? PR.presets[PR.default] : {});
})();

/* ---------- colour maths ---------- */
const lin = c => { c /= 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
const gam = c => { c = clamp(c, 0, 1); return 255 * (c <= .0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - .055); };
function h2(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < .5) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }
function hsl(h, s, l) { h = (((h % 360) + 360) % 360) / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [h2(p, q, h + 1 / 3) * 255, h2(p, q, h) * 255, h2(p, q, h - 1 / 3) * 255]; }
const LUT = new Float32Array(256); for (let i = 0; i < 256; i++) LUT[i] = lin(i);
const linf = c => LUT[c <= 0 ? 0 : c >= 255 ? 255 : (c + .5) | 0];
// colour with the given hue and saturation at a target relative luminance (allocation-free, runs once per dot)
function colorY(h, s, Y) {
  h = (((h % 360) + 360) % 360) / 360;
  let lo = 0, hi = 1, l, q, p;
  for (let i = 0; i < 14; i++) {
    l = (lo + hi) / 2; q = l < .5 ? l * (1 + s) : l + s - l * s; p = 2 * l - q;
    if (.2126 * linf(h2(p, q, h + 1 / 3) * 255) + .7152 * linf(h2(p, q, h) * 255) + .0722 * linf(h2(p, q, h - 1 / 3) * 255) < Y) lo = l; else hi = l;
  }
  l = (lo + hi) / 2; q = l < .5 ? l * (1 + s) : l + s - l * s; p = 2 * l - q;
  return [h2(p, q, h + 1 / 3) * 255, h2(p, q, h) * 255, h2(p, q, h - 1 / 3) * 255];
}
const rgbStr = c => 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
const simM = (type, sev) => (CVD[type] || CVD.deutan).m.map((r, i) => r.map((v, j) => (i === j ? 1 : 0) + sev * (v - (i === j ? 1 : 0))));
function simRGB(c, M) { const l = [linf(c[0]), linf(c[1]), linf(c[2])]; return M.map(r => gam(r[0] * l[0] + r[1] * l[1] + r[2] * l[2])); }
// distance in OKLab, x100
function oklab(c) {
  const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
const dE = (a, b) => { const p = oklab(a), q = oklab(b); return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
function metric(P) {
  const M = simM(P.cvd, P.sev); let n = 1e9, d = 0;
  for (const Y of [P.yMin, (P.yMin + P.yMax) / 2, P.yMax]) {
    const a = colorY(P.hA, P.sA, Y), b = colorY(P.hB, P.sB, Y);
    n = Math.min(n, dE(a, b)); d = Math.max(d, dE(simRGB(a, M), simRGB(b, M)));
  }
  return { n, d };
}
// provisional thresholds, scaled from the old CIE76 values (30 and 5) by the measured ratio of about 0.27
const T = { clear: 8, faint: 5, hidden: 1.5, hiddenFaint: 4 };

/* ---------- text layout ---------- */
function layoutText(mc, text, stack) {
  const maxW = W - 56, maxH = H - 48, MAXL = 5;
  const raw = text.split('\n'), truncated = raw.length > MAXL, paras = raw.slice(0, MAXL);
  const measure = (s, fs) => { mc.font = '400 ' + fs + 'px ' + stack; return mc.measureText(s).width; };
  const wrap = fs => {
    const out = [];
    for (const p of paras) {
      const words = p.split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); continue; }
      let cur = '';
      for (const w of words) { const t = cur ? cur + ' ' + w : w; if (!cur || measure(t, fs) <= maxW) cur = t; else { out.push(cur); cur = w; } }
      out.push(cur);
    }
    return out;
  };
  for (let fs = 220; fs >= 20; fs -= 4) {
    const lines = wrap(fs);
    if (lines.length <= MAXL && lines.length * fs * 1.12 <= maxH && lines.every(l => measure(l, fs) <= maxW)) return { fs, lines, truncated };
  }
  // too long even at the smallest size: break long words by character and cut off the rest
  const fs = 20, out = []; let cut = truncated;
  for (const l of wrap(fs)) {
    let cur = '';
    for (const ch of l) { if (measure(cur + ch, fs) > maxW) { out.push(cur); cur = ch; } else cur += ch; }
    out.push(cur);
  }
  if (out.length > MAXL) cut = true;
  return { fs, lines: out.slice(0, MAXL), truncated: cut };
}

/* ---------- dot layout (slow, cached) ---------- */
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let G = null, packTok = 0;
async function pack() {
  const tok = ++packTok, fam = FONTS[S.font][1];
  try { await document.fonts.load('400 64px "' + fam + '"', S.text || ' '); } catch (e) {}
  if (tok !== packTok) return false;
  const stack = '"' + fam + '","Arial Black",Arial,sans-serif';
  const mk = document.createElement('canvas'); mk.width = W; mk.height = H;
  const mc = mk.getContext('2d', { willReadFrequently: true });
  const L = layoutText(mc, S.text, stack);
  mc.fillStyle = '#000'; mc.fillRect(0, 0, W, H);
  mc.fillStyle = '#fff'; mc.strokeStyle = '#fff'; mc.textAlign = 'center'; mc.textBaseline = 'middle'; mc.lineJoin = 'round';
  mc.font = '400 ' + L.fs + 'px ' + stack;
  const lw = S.weight * L.fs * .07; if (lw > 0) mc.lineWidth = lw;
  const lh = L.fs * 1.12, y0 = H / 2 - (L.lines.length - 1) * lh / 2;
  L.lines.forEach((l, i) => { if (lw > 0) mc.strokeText(l, W / 2, y0 + i * lh); mc.fillText(l, W / 2, y0 + i * lh); });
  const md = mc.getImageData(0, 0, W, H).data;
  const on = new Uint8Array(W * H); let area = 0;
  for (let i = 0; i < W * H; i++) if (md[i * 4] > 127) { on[i] = 1; area++; }
  let edge = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (on[i] && (!on[i - 1] || !on[i + 1] || !on[i - W] || !on[i + W])) edge++; }
  const strokeW = edge ? 2 * area / edge : 0;
  const inside = (x, y, r) => {
    const k = r * .6; let c = 0;
    for (const [p, q] of [[0, 0], [k, 0], [-k, 0], [0, k], [0, -k]]) { const xx = clamp((x + p) | 0, 0, W - 1), yy = clamp((y + q) | 0, 0, H - 1); if (on[yy * W + xx]) c++; }
    return c >= 3;
  };
  const rMin = S.rMin, rMax = S.rMax, R = rng(S.seed);
  const cs = 2 * rMax + 2, gw = Math.ceil(W / cs), gh = Math.ceil(H / cs), grid = Array.from({ length: gw * gh }, () => []);
  const xs = [], ys = [], rs = [], N = 80000;
  for (let i = 0; i < N; i++) {
    const t = i / N; let r = (rMax * (1 - t) + rMin * t) * (.85 + .3 * R()); r = clamp(r, rMin, rMax);
    const x = r + R() * (W - 2 * r), y = r + R() * (H - 2 * r), gx = (x / cs) | 0, gy = (y / cs) | 0; let ok = true;
    for (let a = Math.max(0, gx - 1); a <= Math.min(gw - 1, gx + 1) && ok; a++) for (let b = Math.max(0, gy - 1); b <= Math.min(gh - 1, gy + 1); b++) {
      for (const j of grid[b * gw + a]) { const dx = xs[j] - x, dy = ys[j] - y, rr = rs[j] + r + 1; if (dx * dx + dy * dy < rr * rr) { ok = false; break; } }
      if (!ok) break;
    }
    if (!ok) continue;
    grid[gy * gw + gx].push(xs.length); xs.push(x); ys.push(y); rs.push(r);
  }
  const n = xs.length, ins = new Uint8Array(n), u = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { ins[i] = inside(xs[i], ys[i], rs[i]) ? 1 : 0; u[3 * i] = R(); u[3 * i + 1] = R(); u[3 * i + 2] = R(); }
  G = { xs, ys, rs, ins, u, strokeW, truncated: L.truncated };
  return true;
}

/* ---------- painting (fast, runs on every colour change) ---------- */
let COLS = null, revealOn = false;
function dotColors() {
  const { xs, ins, u } = G, out = new Array(xs.length);
  for (let i = 0; i < xs.length; i++) {
    const a = ins[i], Y = S.yMin + (S.yMax - S.yMin) * u[3 * i];
    const h = (a ? S.hA : S.hB) + (u[3 * i + 1] * 2 - 1) * S.spread;
    const s = Math.min(1, (a ? S.sA : S.sB) * (.85 + .15 * u[3 * i + 2]));
    out[i] = colorY(h, s, Y);
  }
  return out;
}
function paint(ctx, scale, mode, cols) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const M = mode === 'sim' ? simM(S.cvd, S.sev) : null, gap = colorY(0, 0, (S.yMin + S.yMax) / 2);
  ctx.fillStyle = mode === 'reveal' ? '#141416' : rgbStr(M ? simRGB(gap, M) : gap);
  ctx.fillRect(0, 0, W, H);
  if (!G || !cols) return;
  const { xs, ys, rs, ins } = G;
  for (let i = 0; i < xs.length; i++) {
    ctx.fillStyle = mode === 'reveal' ? (ins[i] ? '#7E9CD8' : '#2a2a2e') : rgbStr(M ? simRGB(cols[i], M) : cols[i]);
    ctx.beginPath(); ctx.arc(xs[i], ys[i], rs[i], 0, 6.2832); ctx.fill();
  }
}
const paintMain = () => paint($('n').getContext('2d'), DPR, revealOn ? 'reveal' : 'normal', COLS);
const paintSim = () => { if (!VIEW) { paint($('s').getContext('2d'), DPR, 'sim', COLS); drawInfo(); } };
function redraw() { COLS = G ? dotColors() : null; paintMain(); paintSim(); }
let rq = 0;
const queuePaint = () => { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; redraw(); }); };
let pt = 0;
const queuePack = () => { clearTimeout(pt); pt = setTimeout(async () => { if (await pack()) { redraw(); drawFit(); } }, 120); };

/* ---------- readouts ---------- */
function updateSimCaption() {
  const lbl = (CVD[S.cvd] || CVD.deutan).label;
  $('simCap').textContent = 'Simulated ' + lbl;
  $('s').setAttribute('aria-label', 'Plate as seen with simulated ' + lbl);
}
function drawInfo() {
  const m = metric(S), mid = (S.yMin + S.yMax) / 2, M = simM(S.cvd, S.sev);
  const a = colorY(S.hA, S.sA, mid), b = colorY(S.hB, S.sB, mid);
  const st = (v, el, ws, cls) => { el.textContent = ws; el.className = 'w ' + cls; };
  $('vN').textContent = m.n.toFixed(0); $('vS').textContent = m.d.toFixed(0);
  m.n >= T.clear ? st(0, $('wN'), 'Clear to read', 'ok') : m.n >= T.faint ? st(0, $('wN'), 'Faint', 'mid') : st(0, $('wN'), 'Too weak', 'bad');
  m.d <= T.hidden ? st(0, $('wS'), 'Hidden', 'ok') : m.d <= T.hiddenFaint ? st(0, $('wS'), 'Faint', 'mid') : st(0, $('wS'), 'Visible', 'bad');
  $('n1').style.background = rgbStr(a); $('n2').style.background = rgbStr(b);
  $('s1').style.background = rgbStr(simRGB(a, M)); $('s2').style.background = rgbStr(simRGB(b, M));
}
function drawFit() {
  const el = $('fit');
  if (!G) { el.textContent = ''; return; }
  let t = '';
  if (G.strokeW) {
    const d = G.strokeW / (S.rMin + S.rMax);
    t = 'Letters are about ' + d.toFixed(1) + ' dots thick. ' + (d >= 3.5 ? 'Easy to read.' : d >= 2.5 ? 'A little thin. Try Auto-size dots or more letter weight.' : 'Too thin to read. Lower the dot size, add letter weight or shorten the message.');
  }
  if (G.truncated) t += ' The message is too long, so the end is cut off.';
  el.textContent = t.trim();
}

/* ---------- dialogs and toasts ---------- */
const dlg = $('dlg');
function ask(o) {
  return new Promise(res => {
    $('dt').textContent = o.title;
    const dp = $('dp'); dp.replaceChildren();
    if (o.text) {
      for (const para of o.text.split('\n\n')) { const p = document.createElement('p'); p.textContent = para; dp.append(p); }
    }
    dp.hidden = !o.text;
    const di = $('di'), ok = $('dok'), cn = $('dcancel');
    di.hidden = o.input == null; if (o.input != null) di.value = o.input;
    ok.textContent = o.ok || 'OK'; ok.classList.toggle('danger', !!o.danger); ok.classList.toggle('pri', !o.danger);
    cn.hidden = !o.cancel; cn.textContent = o.cancel || '';
    dlg.addEventListener('close', () => res(dlg.returnValue === 'ok' ? (o.input != null ? di.value : true) : (o.input != null ? null : false)), { once: true });
    dlg.returnValue = ''; dlg.showModal();
  });
}
$('dok').onclick = () => dlg.close('ok');
$('dcancel').onclick = () => dlg.close('cancel');
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close('cancel'); });
$('di').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('dok').click(); } });
let tt = 0;
function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2400); }

/* ---------- help text ---------- */
const HELP = {
  about: ['About Dotveil', 'Dotveil is a pseudoisochromatic hidden-text plate generator. It turns a message into a field of coloured dots. People with typical colour vision can read it, but some people with colourblindness see only random dots.\n\nType a message, adjust the colours until it disappears for you, then ask someone else if they can read it.\n\nColour vision differs from person to person, so a plate that is hidden for you may still be visible to someone else.'],
  hA: ['Text hue', 'The colour of the dots that form your message. Slide to change it: 0 is red, around 120 is green, around 240 is blue, then it wraps back to red.'],
  sA: ['Text saturation', 'How rich the message colour is. Low looks greyish, high looks vivid. The bigger the colour difference between the message and the background, the easier it is for other people to read.'],
  hB: ['Background hue', 'The colour of the dots around your message, on the same colour wheel. Try pairs that look clearly different to most people but similar to you, like a red-orange against a green. Your own eyes are the real test.'],
  sB: ['Background saturation', 'How rich the background colour is. If it differs a lot from the message colour’s richness, that difference can give the message away, even to you. Similar values hide it better.'],
  spread: ['Hue spread', 'Adds a little random variation to each dot’s colour so the dots look natural and the letter edges are less obvious. Too low looks flat. Too high makes the two colours blur together for everyone.'],
  yMin: ['Darkest', 'How dark the darkest dots can be. Every dot, message or background, gets a random brightness between the darkest and lightest. That stops brightness from revealing the message, so only colour can.'],
  yMax: ['Lightest', 'How light the lightest dots can be. A wider gap between darkest and lightest hides the message better, but makes the picture busier.'],
  rMin: ['Smallest dots', 'The smallest dots in the picture. Smaller dots draw sharper letters, larger ones look blobby. If your message is hard to read, lower this.'],
  rMax: ['Largest dots', 'The biggest dots in the picture. Big dots don’t fit inside thin letter strokes, so letters look broken. Around 5 to 7 works well for short messages.'],
  weight: ['Letter weight', 'Thickens the strokes of the letters. Thicker letters hold more dots, so the message is easier to read. Too thick and the letters start to blob together.'],
  sev: ['Severity', 'Only changes the simulated picture, not the plate itself. At 1 it mimics complete colour blindness of the selected type, and lower values mimic milder colour weakness. It’s a rough guide, so trust your own eyes first.']
};
document.addEventListener('click', e => { const b = e.target.closest('.hlp'); if (b && HELP[b.dataset.k]) ask({ title: HELP[b.dataset.k][0], text: HELP[b.dataset.k][1], ok: 'Got it' }); });

/* ---------- controls ---------- */
const CTRL = [
  ['cLet', 'weight', 'Letter weight'],
  ['cCol', 'hA', 'Text hue', 1], ['cCol', 'sA', 'Text saturation'], ['cCol', 'hB', 'Background hue', 1], ['cCol', 'sB', 'Background saturation'], ['cCol', 'spread', 'Hue spread'],
  ['cBri', 'yMin', 'Darkest'], ['cBri', 'yMax', 'Lightest'],
  ['cDot', 'rMin', 'Smallest dots'], ['cDot', 'rMax', 'Largest dots'],
  ['cSim', 'sev', 'Severity']
];
const GEO = new Set(['weight', 'rMin', 'rMax']);
const ctl = {}, swatch = {};
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const fmt = v => String(Math.round(v * 100) / 100);

function buildControls() {
  for (const [host, k, name, hue] of CTRL) {
    const [lo, hi, st] = SCHEMA[k];
    const row = el('div', 'row'), lbl = el('div', 'lbl'), nm = el('span', 'nm', name), rt = el('span', 'rt');
    const hb = el('button', 'hlp'); hb.type = 'button'; hb.dataset.k = k; hb.setAttribute('aria-label', 'About ' + name.toLowerCase()); hb.append(el('span', '', '?'));
    nm.append(hb);
    if (hue) { const sw = el('i', 'sw'); rt.append(sw); swatch[k] = sw; }
    const n = el('input', 'num'); n.type = 'number'; n.min = lo; n.max = hi; n.step = st; n.inputMode = 'decimal'; n.setAttribute('aria-label', name);
    rt.append(n); lbl.append(nm, rt);
    const r = el('input', hue ? 'hue' : ''); r.type = 'range'; r.min = lo; r.max = hi; r.step = st; r.setAttribute('aria-label', name);
    row.append(lbl, r); $(host).append(row);
    ctl[k] = { r, n };
    r.addEventListener('input', () => setParam(k, +r.value));
    n.addEventListener('change', () => setParam(k, num(n.value, S[k])));
  }
}
function syncControls() {
  for (const k in ctl) {
    const { r, n } = ctl[k]; r.value = S[k]; n.value = fmt(S[k]);
    r.style.setProperty('--p', ((S[k] - r.min) / (r.max - r.min) * 100) + '%');
  }
  swatch.hA.style.background = rgbStr(hsl(S.hA, S.sA, .5)); swatch.hB.style.background = rgbStr(hsl(S.hB, S.sB, .5));
}
function syncAll() { syncControls(); $('text').value = S.text; $('font').value = S.font; $('cvd').value = S.cvd; updateSimCaption(); }
function setParam(k, v) {
  const [lo, hi] = SCHEMA[k]; S[k] = clamp(v, lo, hi);
  if (k === 'yMin' && S.yMin > S.yMax - .02) S.yMax = Math.min(SCHEMA.yMax[1], S.yMin + .02);
  if (k === 'yMax' && S.yMax < S.yMin + .02) S.yMin = Math.max(SCHEMA.yMin[0], S.yMax - .02);
  if (k === 'rMin' && S.rMin > S.rMax) S.rMax = S.rMin;
  if (k === 'rMax' && S.rMax < S.rMin) S.rMin = S.rMax;
  syncControls();
  if (k === 'sev') { paintSim(); } else if (GEO.has(k)) { queuePack(); } else { queuePaint(); }
  saveDraft();
}
let dt = 0;
const flushDraft = () => { clearTimeout(dt); if (!VIEW) store.set(DKEY, JSON.stringify(S)); };
function saveDraft() { if (VIEW) return; clearTimeout(dt); dt = setTimeout(flushDraft, 400); }
addEventListener('pagehide', flushDraft);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushDraft(); });
function applyParams(p) { S = sanitize(Object.assign({}, S, p)); syncAll(); queuePack(); saveDraft(); }

/* ---------- colour suggestions ---------- */
function tune() {
  const list = [];
  for (let i = 0; i < 2500; i++) {
    const c = { hA: Math.random() * 360, hB: Math.random() * 360, sA: .35 + .6 * Math.random(), sB: .35 + .6 * Math.random() };
    const m = metric(Object.assign({}, S, c));
    if (m.n >= T.clear) list.push({ c, sc: m.n / (m.d + 1) });
  }
  if (!list.length) { toast('No usable pair found. Try a wider brightness range.'); return; }
  list.sort((a, b) => b.sc - a.sc);
  const c = list[Math.floor(Math.random() * Math.min(8, list.length))].c;
  S.hA = Math.round(c.hA); S.hB = Math.round(c.hB); S.sA = Math.round(c.sA * 100) / 100; S.sB = Math.round(c.sB * 100) / 100;
  syncControls(); queuePaint(); saveDraft();
}

/* ---------- presets ---------- */
function renderPresets(sel) {
  const s = $('pSel'); s.replaceChildren(new Option('Choose a preset', ''));
  for (const n of Object.keys(PR.presets).sort()) s.append(new Option(n + (PR.default === n ? ' (default)' : ''), n));
  s.value = sel && PR.presets[sel] ? sel : '';
}
const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
function bindPresets() {
  $('pSel').onchange = e => { const p = PR.presets[e.target.value]; if (p) applyParams(p); };
  $('pSave').onclick = async () => {
    const cur = $('pSel').value;
    const name = await ask({ title: 'Save preset', text: 'Name this setup. It saves the colours, brightness, dots, simulation and letter style, not the message.', input: cur, ok: 'Save', cancel: 'Cancel' });
    if (name === null) return;
    const nm = name.trim().slice(0, 40); if (!nm) return;
    if (!PR.presets[nm] && Object.keys(PR.presets).length >= 50) { toast('Preset limit reached. Delete one first.'); return; }
    if (PR.presets[nm] && nm !== cur && !await ask({ title: 'Replace "' + nm + '"?', text: 'A preset with this name already exists.', ok: 'Replace', cancel: 'Cancel', danger: true })) return;
    PR.presets[nm] = pickParams(S); persistPresets(); renderPresets(nm); toast('Saved');
  };
  $('pDef').onclick = () => { const n = $('pSel').value; if (!n) { toast('Pick a preset first'); return; } PR.default = n; persistPresets(); renderPresets(n); toast('Default set'); };
  $('pDel').onclick = async () => {
    const n = $('pSel').value; if (!n) { toast('Pick a preset first'); return; }
    if (!await ask({ title: 'Delete "' + n + '"?', text: 'This can’t be undone.', ok: 'Delete', cancel: 'Cancel', danger: true })) return;
    delete PR.presets[n]; if (PR.default === n) PR.default = null; persistPresets(); renderPresets('');
  };
  $('pExp').onclick = () => {
    if (!Object.keys(PR.presets).length) { toast('No presets to export'); return; }
    download(new Blob([JSON.stringify({ v: 1, presets: PR.presets, default: PR.default }, null, 1)], { type: 'application/json' }), 'dotveil-presets.json');
  };
  $('pImp').onclick = () => $('pFile').click();
  $('pFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 262144) { toast('That file is too large'); return; }
    try {
      const d = cleanPresets(JSON.parse(await f.text())), names = Object.keys(d.presets);
      if (!names.length) { toast('No presets found in that file'); return; }
      for (const n of names) { if (Object.keys(PR.presets).length >= 50 && !PR.presets[n]) break; PR.presets[n] = d.presets[n]; }
      if (d.default && !PR.default) PR.default = d.default;
      persistPresets(); renderPresets($('pSel').value); toast('Imported ' + names.length + (names.length === 1 ? ' preset' : ' presets'));
    } catch (err) { toast('Could not read that file'); }
  };
  $('bReset').onclick = () => {
    const base = { text: S.text, seed: S.seed };
    S = sanitize(Object.assign(base, PR.default ? PR.presets[PR.default] : {}));
    syncAll(); queuePack(); saveDraft();
  };
}

/* ---------- export and share ---------- */
function toBlob(scale) {
  return new Promise(res => {
    const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
    paint(c.getContext('2d'), scale, 'normal', COLS); c.toBlob(res, 'image/png');
  });
}
const fname = () => 'dotveil-' + (S.text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'text') + '-' + S.seed + '.png';
function bindShare() {
  $('bPng').onclick = async () => { const b = await toBlob(2); if (b) download(b, fname()); };
  try { if (navigator.canShare && navigator.canShare({ files: [new File([], 'a.png', { type: 'image/png' })] })) $('bShare').hidden = false; } catch (e) {}
  $('bShare').onclick = async () => {
    const b = await toBlob(2); if (!b) return;
    try { await navigator.share({ files: [new File([b], fname(), { type: 'image/png' })] }); } catch (e) {}
  };
  $('bLink').onclick = async () => {
    const url = location.origin + location.pathname + '#' + toHash(true);
    const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/.test(location.hostname);
    try { await navigator.clipboard.writeText(url); toast(local ? 'Link copied. It only opens on this network.' : 'Link copied'); }
    catch (e) { await ask({ title: 'Viewer link', text: 'Copy this link.', input: url, ok: 'Close' }); }
  };
}

/* ---------- wiring ---------- */
function bindMain() {
  $('text').addEventListener('input', e => { S.text = e.target.value.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ''); queuePack(); saveDraft(); });
  $('font').addEventListener('change', e => { S.font = e.target.value in FONTS ? e.target.value : 'sans'; queuePack(); saveDraft(); });
  $('cvd').addEventListener('change', e => { S.cvd = e.target.value in CVD ? e.target.value : 'deutan'; updateSimCaption(); paintSim(); saveDraft(); });
  $('bTune').onclick = tune;
  $('bRoll').onclick = () => { S.seed = Math.floor(Math.random() * 2147483647); queuePack(); saveDraft(); };
  $('bReveal').onclick = e => { revealOn = !revealOn; e.target.classList.toggle('on', revealOn); e.target.textContent = revealOn ? 'Hide reveal' : 'Reveal text'; paintMain(); };
  $('bPin').onclick = e => { const p = $('stage').classList.toggle('pin'); e.target.classList.toggle('on', p); e.target.textContent = p ? 'Unpin preview' : 'Pin preview'; };
  $('bAuto').onclick = () => {
    if (!G || !G.strokeW) { toast('Type a message first'); return; }
    S.rMax = clamp(Math.round(G.strokeW / 5.1 * 2) / 2, 3, 16);
    S.rMin = Math.min(S.rMax, clamp(Math.round(S.rMax * .45 * 2) / 2, 2, 12));
    syncControls(); queuePack(); saveDraft();
  };
}

function init() {
  for (const id of ['n', 's']) { const c = $(id); c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); }
  document.body.classList.toggle('view', VIEW);
  if (!VIEW) { buildControls(); bindMain(); bindPresets(); bindShare(); renderPresets(''); syncAll(); }
  addEventListener('hashchange', () => location.reload());
  pack().then(ok => { if (ok) { redraw(); if (!VIEW) drawFit(); } });
}
init();
})();
