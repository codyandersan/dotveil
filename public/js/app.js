// Dotveil UI controller — editor, viewer mode, accessibility, presets, export, and shortcuts.

import {
  CVD, clamp, colorY, cvdLabel, metric, rgbStr, simM, simRGB, tuneColors,
  verdictNormal, verdictSim
} from './color.js';
import {
  DKEY, FONTS, LEGACY_DKEY, LEGACY_PKEY, MAX_PRESETS, PKEY, SCHEMA,
  clampText, cleanPresets, createStore, fromHash, makeFilename, num, pickParams, sanitize, toHash
} from './state.js';
import { H, W, dotColors, packPlate, paintPlate } from './plate.js';

const $ = id => document.getElementById(id);

let DPR = Math.min(3, Math.max(1, window.devicePixelRatio || 1));

/* ---------- storage & migration ---------- */
let rawStorage = null;
try { rawStorage = window.localStorage; } catch (_) { /* blocked */ }
const store = createStore(rawStorage);

let PR = (() => {
  try {
    const current = store.get(PKEY);
    if (current != null) return cleanPresets(JSON.parse(current));
    const legacy = store.get(LEGACY_PKEY);
    if (legacy != null) {
      const parsed = cleanPresets(JSON.parse(legacy));
      if (store.set(PKEY, JSON.stringify({ v: 1, presets: parsed.presets, default: parsed.default }))) {
        store.remove(LEGACY_PKEY);
      }
      return parsed;
    }
  } catch (_) { /* ignore */ }
  return cleanPresets(null);
})();

let warned = false;
function persistPresets() {
  const ok = store.set(PKEY, JSON.stringify({ v: 1, presets: PR.presets, default: PR.default }));
  if (!ok && !warned) {
    warned = true;
    toast('Browser storage is blocked. Presets will be lost when you close this tab.');
  }
}

/* ---------- state: link > last session > default preset > built-in ---------- */
let S, VIEW = false;
function loadInitialState() {
  const hs = fromHash(location.hash);
  if (hs) { S = hs.s; VIEW = hs.view; return; }
  try {
    const raw = store.get(DKEY);
    if (raw != null) {
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') { S = sanitize(d); VIEW = false; return; }
    } else {
      const leg = store.get(LEGACY_DKEY);
      if (leg != null) {
        const d = JSON.parse(leg);
        if (d && typeof d === 'object') {
          S = sanitize(d);
          VIEW = false;
          if (store.set(DKEY, JSON.stringify(S))) store.remove(LEGACY_DKEY);
          return;
        }
      }
    }
  } catch (_) { /* ignore */ }
  S = sanitize(PR.default ? PR.presets[PR.default] : {});
  VIEW = false;
}
loadInitialState();

/* ---------- rendering & packing ---------- */
let G = null;
let COLS = null;
let packTok = 0;
let revealOn = false;
let editorBound = false;

async function pack() {
  const tok = ++packTok;
  const res = await packPlate(S, () => tok !== packTok);
  if (!res || tok !== packTok) return false;
  G = res;
  return true;
}

function sizeCanvases() {
  DPR = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  for (const id of ['n', 's']) {
    const c = $(id);
    if (!c) continue;
    c.width = Math.round(W * DPR);
    c.height = Math.round(H * DPR);
  }
}

function updateRevealUI() {
  const bRev = $('bReveal');
  if (bRev) {
    bRev.classList.toggle('on', revealOn);
    bRev.setAttribute('aria-pressed', String(revealOn));
    bRev.textContent = revealOn ? 'Hide reveal' : 'Reveal text';
  }
  const vRev = $('vReveal');
  if (vRev) {
    vRev.classList.toggle('on', revealOn);
    vRev.setAttribute('aria-pressed', String(revealOn));
    vRev.textContent = revealOn ? 'Hide text' : 'Reveal text';
  }
  const vText = $('vText');
  if (vText) {
    vText.textContent = revealOn ? ('Hidden message: ' + (S.text || '(empty)')) : '';
  }
}

function setReveal(on) {
  revealOn = !!on;
  updateRevealUI();
  paintMain();
}

const paintMain = () => paintPlate($('n').getContext('2d'), DPR, revealOn ? 'reveal' : 'normal', S, G, COLS);
const paintSim = () => {
  if (!VIEW) {
    paintPlate($('s').getContext('2d'), DPR, 'sim', S, G, COLS);
    drawInfo();
  }
};

function redraw() {
  COLS = G ? dotColors(S, G) : null;
  paintMain();
  paintSim();
}

let rq = 0;
const queuePaint = () => {
  if (rq) return;
  rq = requestAnimationFrame(() => { rq = 0; redraw(); });
};

let pt = 0;
const queuePack = () => {
  clearTimeout(pt);
  pt = setTimeout(async () => {
    if (await pack()) {
      redraw();
      if (!VIEW) drawFit();
    }
  }, 120);
};

/* ---------- readouts ---------- */
function updateSimCaption() {
  const lbl = cvdLabel(S.cvd, S.sev);
  const info = CVD[S.cvd] || CVD.deutan;
  const cap = info.isDesignCheck ? 'Monochrome design check' : 'Simulated ' + lbl;
  $('simCap').textContent = cap;
  $('s').setAttribute('aria-label', 'Plate as seen with ' + cap.toLowerCase());
  const rgWrap = $('rgWrap');
  if (rgWrap) rgWrap.hidden = !(S.cvd === 'deutan' || S.cvd === 'protan');
}

function drawInfo() {
  const m = metric(S, G && COLS ? { cols: COLS, ins: G.ins } : null);
  const mid = (S.yMin + S.yMax) / 2;
  const M = simM(S.cvd, S.sev);
  const a = colorY(S.hA, S.sA, mid), b = colorY(S.hB, S.sB, mid);
  const st = (el, ws, cls) => { el.textContent = ws; el.className = 'w ' + cls; };
  $('vN').textContent = m.n.toFixed(1);
  $('vS').textContent = m.d.toFixed(1);
  const vn = verdictNormal(m), vs = verdictSim(m);
  st($('wN'), vn.label, vn.cls);
  st($('wS'), vs.label, vs.cls);
  $('n1').style.background = rgbStr(a);
  $('n2').style.background = rgbStr(b);
  $('s1').style.background = rgbStr(simRGB(a, M));
  $('s2').style.background = rgbStr(simRGB(b, M));
}

function drawFit() {
  const el = $('fit');
  if (!el) return;
  if (!G) { el.textContent = ''; return; }
  const parts = [];
  if (G.strokeW) {
    const d = G.strokeW / (S.rMin + S.rMax);
    parts.push(
      'Letters are about ' + d.toFixed(1) + ' dots thick. ' +
      (d >= 3.5 ? 'Easy to read.' : d >= 2.5 ? 'A little thin. Try Auto-size dots or more letter weight.' : 'Too thin to read. Lower the dot size, add letter weight or shorten the message.')
    );
  }
  if (G.nonLatin) {
    parts.push('Non-Latin scripts use a system fallback font, so letter styles may look similar.');
  }
  if (G.truncated) {
    parts.push('The message is too long, so the end is cut off.');
  }
  el.textContent = parts.join(' ');
}

/* ---------- dialogs and toasts ---------- */
const dlg = $('dlg');
function ask(o) {
  return new Promise(res => {
    $('dt').textContent = o.title;
    const dp = $('dp');
    dp.replaceChildren();
    if (o.text) {
      for (const para of o.text.split('\n\n')) {
        const p = document.createElement('p');
        p.textContent = para;
        dp.append(p);
      }
    }
    dp.hidden = !o.text;
    const di = $('di'), ok = $('dok'), cn = $('dcancel');
    di.hidden = o.input == null;
    if (o.input != null) {
      di.value = o.input;
      di.readOnly = !!o.readOnly;
    }
    ok.textContent = o.ok || 'OK';
    ok.classList.toggle('danger', !!o.danger);
    ok.classList.toggle('pri', !o.danger);
    cn.hidden = !o.cancel;
    cn.textContent = o.cancel || '';
    dlg.addEventListener('close', () => {
      di.readOnly = false;
      res(dlg.returnValue === 'ok' ? (o.input != null ? di.value : true) : (o.input != null ? null : false));
    }, { once: true });
    dlg.returnValue = '';
    dlg.showModal();
    if (o.input != null) {
      di.focus();
      di.select();
    }
  });
}
$('dok').onclick = () => dlg.close('ok');
$('dcancel').onclick = () => dlg.close('cancel');
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close('cancel'); });
$('di').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('dok').click(); } });

let tt = 0;
function toast(m) {
  const t = $('toast');
  t.textContent = m;
  t.classList.add('show');
  clearTimeout(tt);
  tt = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- help text ---------- */
const HELP = {
  about: [
    'About Dotveil',
    'Dotveil is a pseudoisochromatic hidden-text plate generator. It turns a message into a field of coloured dots. People with typical colour vision can read it, while some people with colour vision deficiency see only random dots.\n\nType a message, adjust the colours until it disappears in the simulation, then test on another device and with real eyes. Display calibration, night-shift filters, and ambient light all affect readability.\n\nKeyboard shortcuts: R toggles reveal, N rolls new dots, S suggests colours.'
  ],
  hA: ['Text hue', 'The colour of the dots that form your message. Slide to change it: 0 is red, around 120 is green, around 240 is blue, then it wraps back to red.'],
  sA: ['Text saturation', 'How rich the message colour is. Low looks greyish, high looks vivid. The bigger the colour difference between the message and the background, the easier it is for other people to read.'],
  hB: ['Background hue', 'The colour of the dots around your message, on the same colour wheel. Try pairs that look clearly different to most people but similar under simulation. Your own eyes are the real test.'],
  sB: ['Background saturation', 'How rich the background colour is. If it differs a lot from the message colour’s richness, that difference can give the message away. Similar values hide it better.'],
  spread: ['Hue spread', 'Adds a little random variation to each dot’s colour so the dots look natural and the letter edges are less obvious. Too low looks flat. Too high makes the two colours blur together for everyone.'],
  yMin: ['Darkest', 'How dark the darkest dots can be. Every dot, message or background, gets a random brightness between the darkest and lightest. That stops brightness from revealing the message, so only colour can.'],
  yMax: ['Lightest', 'How light the lightest dots can be. A wider gap between darkest and lightest adds luminance noise that hides weak colour leaks better, at the cost of making the plate busier.'],
  rMin: ['Smallest dots', 'The smallest dots in the picture. Smaller dots draw sharper letters, larger ones look blobby. If your message is hard to read, lower this.'],
  rMax: ['Largest dots', 'The biggest dots in the picture. Big dots don’t fit inside thin letter strokes, so letters look broken. Around 5 to 7 works well for short messages.'],
  weight: ['Letter weight', 'Thickens the strokes of the letters. Thicker letters hold more dots, so the message is easier to read. Too thick and the letters start to blob together.'],
  sev: ['Severity', 'Only changes the simulated preview, not the plate itself. Uses the Machado et al. (2009) 11-step model interpolated across 0 (typical vision) to 1 (dichromacy). Monochrome is a luminance-only design check rather than a clinical simulation of achromatopsia.']
};

document.addEventListener('click', e => {
  const b = e.target.closest('.hlp');
  if (b && HELP[b.dataset.k]) ask({ title: HELP[b.dataset.k][0], text: HELP[b.dataset.k][1], ok: 'Got it' });
});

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
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const fmt = v => String(Math.round(v * 100) / 100);

function buildControls() {
  for (const [host, k, name, hue] of CTRL) {
    const [lo, hi, st] = SCHEMA[k];
    const rangeId = 'ctl-' + k;
    const row = el('div', 'row');
    const lbl = el('div', 'lbl');
    const nmWrap = el('span', 'nm');
    const nmLabel = el('label', '', name);
    nmLabel.htmlFor = rangeId;
    const hb = el('button', 'hlp');
    hb.type = 'button';
    hb.dataset.k = k;
    hb.setAttribute('aria-label', 'About ' + name.toLowerCase());
    hb.append(el('span', '', '?'));
    nmWrap.append(nmLabel, hb);

    const rt = el('span', 'rt');
    if (hue) {
      const sw = el('i', 'sw');
      sw.setAttribute('aria-hidden', 'true');
      rt.append(sw);
      swatch[k] = sw;
    }
    const n = el('input', 'num');
    n.type = 'number';
    n.min = lo;
    n.max = hi;
    n.step = st;
    n.inputMode = 'decimal';
    n.setAttribute('aria-label', name + ' value');
    rt.append(n);
    lbl.append(nmWrap, rt);

    const r = el('input', hue ? 'hue' : '');
    r.id = rangeId;
    r.type = 'range';
    r.min = lo;
    r.max = hi;
    r.step = st;
    row.append(lbl, r);
    $(host).append(row);

    ctl[k] = { r, n };
    r.addEventListener('input', () => setParam(k, +r.value));
    n.addEventListener('change', () => setParam(k, num(n.value, S[k])));
  }
}

function syncControls() {
  for (const k in ctl) {
    const { r, n } = ctl[k];
    r.value = S[k];
    n.value = fmt(S[k]);
    r.style.setProperty('--p', (((S[k] - r.min) / (r.max - r.min)) * 100) + '%');
  }
  const midY = (S.yMin + S.yMax) / 2;
  if (swatch.hA) swatch.hA.style.background = rgbStr(colorY(S.hA, S.sA, midY));
  if (swatch.hB) swatch.hB.style.background = rgbStr(colorY(S.hB, S.sB, midY));
}

function syncAll() {
  syncControls();
  $('text').value = S.text;
  $('font').value = S.font;
  $('cvd').value = S.cvd;
  updateSimCaption();
  updateRevealUI();
}

function setParam(k, v) {
  const [lo, hi] = SCHEMA[k];
  S[k] = clamp(v, lo, hi);
  if (k === 'yMin' && S.yMin > S.yMax - 0.02) S.yMax = Math.min(SCHEMA.yMax[1], S.yMin + 0.02);
  if (k === 'yMax' && S.yMax < S.yMin + 0.02) S.yMin = Math.max(SCHEMA.yMin[0], S.yMax - 0.02);
  if (k === 'rMin' && S.rMin > S.rMax) S.rMax = S.rMin;
  if (k === 'rMax' && S.rMax < S.rMin) S.rMin = S.rMax;
  syncControls();
  if (k === 'sev') {
    updateSimCaption();
    paintSim();
  } else if (GEO.has(k)) {
    queuePack();
  } else {
    queuePaint();
  }
  saveDraft();
}

let dt = 0;
const flushDraft = () => { clearTimeout(dt); if (!VIEW) store.set(DKEY, JSON.stringify(S)); };
function saveDraft() { if (VIEW) return; clearTimeout(dt); dt = setTimeout(flushDraft, 400); }
addEventListener('pagehide', flushDraft);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushDraft(); });

function applyParams(p) {
  S = sanitize(Object.assign({}, S, p));
  syncAll();
  queuePack();
  saveDraft();
}

/* ---------- colour suggestions ---------- */
function tune() {
  const rgOpt = $('optRG');
  const redGreenBoth = !!(rgOpt && rgOpt.checked && (S.cvd === 'deutan' || S.cvd === 'protan'));
  const res = tuneColors(S, { redGreenBoth });
  if (!res) {
    toast('No usable pair found. Try a wider brightness range.');
    return;
  }
  S.hA = res.hA;
  S.hB = res.hB;
  S.sA = res.sA;
  S.sB = res.sB;
  syncControls();
  queuePaint();
  saveDraft();
  if (!res.exact) {
    toast('Best available pair is faint at this severity or brightness range.');
  }
}

/* ---------- presets ---------- */
function renderPresets(sel) {
  const s = $('pSel');
  s.replaceChildren(new Option('Choose a preset', ''));
  for (const n of Object.keys(PR.presets).sort()) {
    s.append(new Option(n + (PR.default === n ? ' (default)' : ''), n));
  }
  s.value = sel && PR.presets[sel] ? sel : '';
}

const download = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

function bindPresets() {
  $('pSel').onchange = e => { const p = PR.presets[e.target.value]; if (p) applyParams(p); };
  $('pSave').onclick = async () => {
    const cur = $('pSel').value;
    const name = await ask({
      title: 'Save preset',
      text: 'Name this setup. It saves the colours, brightness, dots, simulation and letter style, not the message.',
      input: cur,
      ok: 'Save',
      cancel: 'Cancel'
    });
    if (name === null) return;
    const nm = name.trim().slice(0, 40);
    if (!nm) return;
    if (!PR.presets[nm] && Object.keys(PR.presets).length >= MAX_PRESETS) {
      toast('Preset limit reached. Delete one first.');
      return;
    }
    if (PR.presets[nm] && nm !== cur && !await ask({
      title: 'Replace "' + nm + '"?',
      text: 'A preset with this name already exists.',
      ok: 'Replace',
      cancel: 'Cancel',
      danger: true
    })) return;
    PR.presets[nm] = pickParams(S);
    persistPresets();
    renderPresets(nm);
    toast('Saved');
  };
  $('pDef').onclick = () => {
    const n = $('pSel').value;
    if (!n) { toast('Pick a preset first'); return; }
    PR.default = n;
    persistPresets();
    renderPresets(n);
    toast('Default set');
  };
  $('pDel').onclick = async () => {
    const n = $('pSel').value;
    if (!n) { toast('Pick a preset first'); return; }
    if (!await ask({ title: 'Delete "' + n + '"?', text: 'This can’t be undone.', ok: 'Delete', cancel: 'Cancel', danger: true })) return;
    delete PR.presets[n];
    if (PR.default === n) PR.default = null;
    persistPresets();
    renderPresets('');
  };
  $('pExp').onclick = () => {
    if (!Object.keys(PR.presets).length) { toast('No presets to export'); return; }
    download(
      new Blob([JSON.stringify({ v: 1, presets: PR.presets, default: PR.default }, null, 1)], { type: 'application/json' }),
      'dotveil-presets.json'
    );
  };
  $('pImp').onclick = () => $('pFile').click();
  $('pFile').onchange = async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 262144) { toast('That file is too large'); return; }
    try {
      const d = cleanPresets(JSON.parse(await f.text()));
      const names = Object.keys(d.presets);
      if (!names.length) { toast('No presets found in that file'); return; }

      const collisions = names.filter(n => Object.prototype.hasOwnProperty.call(PR.presets, n));
      let overwrite = true;
      if (collisions.length) {
        overwrite = await ask({
          title: 'Overwrite existing presets?',
          text: collisions.length + (collisions.length === 1 ? ' preset already exists' : ' presets already exist') + ' with the same name. Replace existing ones?',
          ok: 'Replace',
          cancel: 'Skip existing',
          danger: true
        });
      }

      let imported = 0;
      let skippedCap = 0;
      for (const n of names) {
        const exists = Object.prototype.hasOwnProperty.call(PR.presets, n);
        if (exists && !overwrite) continue;
        if (!exists && Object.keys(PR.presets).length >= MAX_PRESETS) {
          skippedCap++;
          continue;
        }
        PR.presets[n] = d.presets[n];
        imported++;
      }

      if (d.default && !PR.default && Object.prototype.hasOwnProperty.call(PR.presets, d.default)) {
        PR.default = d.default;
      }
      persistPresets();
      renderPresets($('pSel').value);
      if (!imported) {
        toast(skippedCap ? 'Preset limit reached (50 max).' : 'No new presets imported.');
      } else {
        const msg = 'Imported ' + imported + (imported === 1 ? ' preset' : ' presets') +
          (skippedCap ? ' (' + skippedCap + ' skipped: 50 max)' : '');
        toast(msg);
      }
    } catch (_) {
      toast('Could not read that file');
    }
  };
  $('bReset').onclick = () => {
    const base = { text: S.text, seed: S.seed };
    S = sanitize(Object.assign(base, PR.default ? PR.presets[PR.default] : {}));
    syncAll();
    queuePack();
    saveDraft();
  };
}

/* ---------- export and share ---------- */
function getExportScale() {
  const sel = $('pngScale');
  return sel ? clamp(num(sel.value, 2), 1, 3) : 2;
}

function toBlob(scale) {
  if (!G || !COLS) return Promise.resolve(null);
  return new Promise(res => {
    const c = document.createElement('canvas');
    c.width = W * scale;
    c.height = H * scale;
    paintPlate(c.getContext('2d'), scale, 'normal', S, G, COLS);
    c.toBlob(res, 'image/png');
  });
}

function bindShare() {
  $('bPng').onclick = async () => {
    if (!G || !COLS) { toast('Plate is still rendering…'); return; }
    const b = await toBlob(getExportScale());
    if (b) download(b, makeFilename(S.text, S.seed));
  };
  try {
    if (navigator.canShare && navigator.canShare({ files: [new File([], 'a.png', { type: 'image/png' })] })) {
      $('bShare').hidden = false;
    }
  } catch (_) { /* ignore */ }
  $('bShare').onclick = async () => {
    if (!G || !COLS) { toast('Plate is still rendering…'); return; }
    const b = await toBlob(getExportScale());
    if (!b) return;
    try { await navigator.share({ files: [new File([b], makeFilename(S.text, S.seed), { type: 'image/png' })] }); }
    catch (_) { /* cancelled */ }
  };
  $('bLink').onclick = async () => {
    const url = location.origin + location.pathname + '#' + toHash(S, true);
    const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/.test(location.hostname);
    try {
      await navigator.clipboard.writeText(url);
      toast(local ? 'Link copied. It only opens on this network.' : 'Link copied');
    } catch (_) {
      await ask({ title: 'Viewer link', text: 'Copy this link.', input: url, ok: 'Close', readOnly: true });
    }
  };
}

/* ---------- viewer mode bar ---------- */
function bindViewer() {
  const vRev = $('vReveal');
  if (vRev) {
    let holdTimer = 0;
    let held = false;
    vRev.addEventListener('pointerdown', e => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      held = false;
      holdTimer = setTimeout(() => {
        held = true;
        setReveal(true);
      }, 180);
    });
    const endHold = () => {
      clearTimeout(holdTimer);
      if (held) {
        held = false;
        setReveal(false);
      }
    };
    vRev.addEventListener('pointerup', endHold);
    vRev.addEventListener('pointercancel', endHold);
    vRev.addEventListener('pointerleave', endHold);
    vRev.addEventListener('click', () => {
      // Standard click or keyboard activation toggles reveal cleanly
      setReveal(!revealOn);
    });
  }
  const vEdit = $('vEdit');
  if (vEdit) {
    vEdit.onclick = () => {
      const nextHash = '#' + toHash(S, false);
      if (location.hash !== nextHash) {
        history.pushState(null, '', nextHash);
      }
      enterMode(false);
    };
  }
}

/* ---------- editor wiring & keyboard shortcuts ---------- */
function bindMain() {
  $('text').addEventListener('input', e => {
    S.text = clampText(e.target.value, 80);
    if (e.target.value !== S.text) e.target.value = S.text;
    queuePack();
    saveDraft();
  });
  $('font').addEventListener('change', e => {
    S.font = Object.prototype.hasOwnProperty.call(FONTS, e.target.value) ? e.target.value : 'sans';
    queuePack();
    saveDraft();
  });
  $('cvd').addEventListener('change', e => {
    S.cvd = Object.prototype.hasOwnProperty.call(CVD, e.target.value) ? e.target.value : 'deutan';
    updateSimCaption();
    paintSim();
    saveDraft();
  });
  $('bTune').onclick = tune;
  $('bRoll').onclick = () => { S.seed = Math.floor(Math.random() * 2147483647); queuePack(); saveDraft(); };
  $('bReveal').onclick = () => setReveal(!revealOn);
  $('bPin').onclick = e => {
    const p = $('stage').classList.toggle('pin');
    e.target.classList.toggle('on', p);
    e.target.setAttribute('aria-pressed', String(p));
    e.target.textContent = p ? 'Unpin preview' : 'Pin preview';
  };
  $('bAuto').onclick = () => {
    if (!G || !G.strokeW) { toast('Type a message first'); return; }
    S.rMax = clamp(Math.round((G.strokeW / 5.1) * 2) / 2, 3, 16);
    S.rMin = Math.min(S.rMax, clamp(Math.round(S.rMax * 0.45 * 2) / 2, 2, 12));
    syncControls();
    queuePack();
    saveDraft();
  };
}

function ensureEditorBound() {
  if (editorBound) return;
  editorBound = true;
  buildControls();
  bindMain();
  bindPresets();
  bindShare();
  renderPresets('');
}

function enterMode(isView) {
  VIEW = !!isView;
  document.body.classList.toggle('view', VIEW);
  if (!VIEW) {
    ensureEditorBound();
    syncAll();
  } else {
    updateRevealUI();
  }
  sizeCanvases();
  redraw();
  if (!VIEW) drawFit();
}

function bindShortcuts() {
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (dlg.open) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
    const k = e.key.toLowerCase();
    if (k === 'r') { e.preventDefault(); setReveal(!revealOn); }
    else if (!VIEW && k === 'n') { e.preventDefault(); $('bRoll').click(); }
    else if (!VIEW && k === 's') { e.preventDefault(); tune(); }
  });
}

function watchDPR() {
  if (!window.matchMedia) return;
  let mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  const onChange = () => {
    sizeCanvases();
    redraw();
    mq.removeEventListener?.('change', onChange);
    mq = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    mq.addEventListener?.('change', onChange);
  };
  mq.addEventListener?.('change', onChange);
}

/* ---------- init ---------- */
function init() {
  sizeCanvases();
  bindViewer();
  bindShortcuts();
  watchDPR();
  document.body.classList.toggle('view', VIEW);
  if (!VIEW) {
    ensureEditorBound();
    syncAll();
  } else {
    updateRevealUI();
  }

  addEventListener('hashchange', () => {
    const hs = fromHash(location.hash);
    if (!hs) {
      if (VIEW) enterMode(false);
      return;
    }
    S = hs.s;
    setReveal(false);
    enterMode(hs.view);
    pack().then(ok => {
      if (ok) {
        redraw();
        if (!VIEW) drawFit();
      }
    });
  });

  pack().then(ok => {
    if (ok) {
      redraw();
      if (!VIEW) drawFit();
    }
  });
}

init();
