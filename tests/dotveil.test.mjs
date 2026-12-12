import test from 'node:test';
import assert from 'node:assert/strict';

import {
  colorY, cvdLabel, dE, metric, simM, simRGB, tuneColors, verdictNormal, verdictSim
} from '../public/js/color.js';
import {
  MAX_PRESETS, SCHEMA, clampText, cleanPresets, createStore, fromHash, makeFilename, sanitize, toHash
} from '../public/js/state.js';
import { detectDirection, hasNonLatin, packDots, rng } from '../public/js/plate.js';

test('simM returns identity at severity 0 and interpolates Machado steps', () => {
  for (const type of ['deutan', 'protan', 'tritan', 'achrom']) {
    const id = simM(type, 0);
    assert.deepEqual(id, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  }
  // Exact 0.5 table entry for deuteranomaly differs from naive linear blend of identity -> 1.0
  const m05 = simM('deutan', 0.5);
  assert.ok(Math.abs(m05[0][0] - 0.547494) < 1e-6);
  assert.ok(Math.abs(m05[0][1] - 0.607765) < 1e-6);
  // Interpolation between 0.1 and 0.2 at 0.15
  const m015 = simM('protan', 0.15);
  const expected00 = (0.856167 + 0.734766) / 2;
  assert.ok(Math.abs(m015[0][0] - expected00) < 1e-6);
});

test('achromatopsia collapses equal-luminance colours', () => {
  const M = simM('achrom', 1);
  const a = colorY(20, 0.7, 0.3);
  const b = colorY(200, 0.7, 0.3);
  assert.ok(dE(a, b) > 15, 'normal vision sees strong contrast');
  assert.ok(dE(simRGB(a, M), simRGB(b, M)) < 1.0, 'monochrome collapses equal luminance');
});

test('cvdLabel distinguishes anomaly, anopia, and monochrome design check', () => {
  assert.equal(cvdLabel('deutan', 0.5), 'deuteranomaly');
  assert.equal(cvdLabel('deutan', 1.0), 'deuteranopia');
  assert.equal(cvdLabel('protan', 0.95), 'protanopia');
  assert.equal(cvdLabel('achrom', 1.0), 'monochrome design check');
});

test('default parameters pass both Clear to read and Hidden gates on first load', () => {
  const def = sanitize({});
  const m = metric(def);
  assert.equal(verdictNormal(m).label, 'Clear to read', `expected Clear to read, got ${JSON.stringify(m)}`);
  assert.equal(verdictSim(m).label, 'Hidden', `expected Hidden, got ${JSON.stringify(m)}`);
});

test('widening brightness range reduces simulated signal-to-noise (matches help text)', () => {
  const base = sanitize({ hA: 15, sA: 0.55, hB: 95, sB: 0.55 });
  const narrow = metric({ ...base, yMin: 0.3, yMax: 0.4 });
  const medium = metric({ ...base, yMin: 0.12, yMax: 0.45 });
  const wide = metric({ ...base, yMin: 0.08, yMax: 0.55 });
  assert.ok(narrow.d > medium.d && medium.d > wide.d, `expected narrow (${narrow.d}) > medium (${medium.d}) > wide (${wide.d})`);
});

test('tuneColors reliably finds Clear + Hidden pairs for deutan, protan, tritan, and red-green both', () => {
  for (const cvd of ['deutan', 'protan', 'tritan']) {
    const base = sanitize({ cvd, sev: 1 });
    const res = tuneColors(base, { rand: rng(42) });
    assert.ok(res, `expected result for ${cvd}`);
    assert.equal(res.exact, true, `expected exact Clear+Hidden match for ${cvd}`);
    const m = metric({ ...base, ...res });
    assert.equal(verdictNormal(m).label, 'Clear to read');
    assert.equal(verdictSim(m).label, 'Hidden');
  }

  const baseRG = sanitize({ cvd: 'deutan', sev: 1 });
  const resRG = tuneColors(baseRG, { redGreenBoth: true, iterations: 5000, rand: rng(99) });
  assert.ok(resRG && resRG.exact, 'expected red-green combined match');
  assert.equal(verdictSim(metric({ ...baseRG, ...resRG, cvd: 'deutan' })).label, 'Hidden');
  assert.equal(verdictSim(metric({ ...baseRG, ...resRG, cvd: 'protan' })).label, 'Hidden');
});

test('sanitize clamps hostile inputs and enforces ordering invariants', () => {
  const s = sanitize({
    hA: -500, sA: 99, yMin: 0.85, yMax: 0.2, rMin: 15, rMax: 4,
    font: 'evil', cvd: '__proto__', seed: -10, text: 'hi\u0000\u0007there'
  });
  assert.equal(s.hA, SCHEMA.hA[0]);
  assert.equal(s.sA, SCHEMA.sA[1]);
  assert.ok(s.yMin <= s.yMax - 0.02 + 1e-9);
  assert.ok(s.rMin <= s.rMax);
  assert.equal(s.font, 'sans');
  assert.equal(s.cvd, 'deutan');
  assert.equal(s.seed, 0);
  assert.equal(s.text, 'hithere');
});

test('toHash and fromHash round-trip cleanly including viewer mode', () => {
  const s = sanitize({ text: 'नमस्ते', font: 'round', cvd: 'protan', seed: 1234, hA: 42, hB: 125 });
  const h = toHash(s, true);
  const parsed = fromHash('#' + h);
  assert.ok(parsed);
  assert.equal(parsed.view, true);
  assert.equal(parsed.s.text, 'नमस्ते');
  assert.equal(parsed.s.font, 'round');
  assert.equal(parsed.s.cvd, 'protan');
  assert.equal(parsed.s.seed, 1234);
  assert.equal(fromHash('#v=2&t=nope'), null);
});

test('cleanPresets rejects prototype pollution keys, caps at 50, and validates default', () => {
  const raw = { presets: {}, default: 'missing' };
  Object.defineProperty(raw.presets, '__proto__', { value: { hA: 10 }, enumerable: true });
  raw.presets.constructor = { hA: 20 };
  for (let i = 0; i < 60; i++) raw.presets['p' + i] = { hA: i };
  const cleaned = cleanPresets(raw);
  assert.equal(Object.keys(cleaned.presets).length, MAX_PRESETS);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned.presets, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned.presets, 'constructor'), false);
  assert.equal(cleaned.default, null);
});

test('createStore switches both reads and writes to memory when setItem throws', () => {
  const backing = new Map([['dotveil.presets.v1', '{"v":1,"presets":{},"default":null}']]);
  const flakyStorage = {
    getItem: k => backing.has(k) ? backing.get(k) : null,
    setItem: () => { throw new Error('QuotaExceededError'); },
    removeItem: k => backing.delete(k)
  };
  const st = createStore(flakyStorage);
  const ok = st.set('dotveil.presets.v1', '{"v":1,"presets":{"a":{}},"default":"a"}');
  assert.equal(ok, false);
  assert.equal(st.isBlocked, true);
  assert.equal(st.get('dotveil.presets.v1'), '{"v":1,"presets":{"a":{}},"default":"a"}');
});

test('detectDirection, hasNonLatin, clampText, and makeFilename handle non-Latin scripts', () => {
  assert.equal(detectDirection('HELLO'), 'ltr');
  assert.equal(detectDirection('مرحبا'), 'rtl');
  assert.equal(detectDirection('שלום'), 'rtl');
  assert.equal(hasNonLatin('HELLO 123'), false);
  assert.equal(hasNonLatin('नमस्ते'), true);
  assert.equal(clampText('a'.repeat(100), 80).length, 80);
  assert.equal(makeFilename('नमस्ते दुनिया', 7), 'dotveil-नमस्ते-दुनिया-7.png');
  assert.ok(makeFilename('नमस्ते', 7).startsWith('dotveil-'));
  assert.ok(!makeFilename('नमस्ते', 7).startsWith('dotveil-text-'));
});

test('rng and packDots are deterministic for a fixed seed', () => {
  const s = sanitize({ seed: 123, rMin: 4, rMax: 8 });
  const mask = new Uint8Array(640 * 480);
  for (let y = 160; y < 320; y++) for (let x = 200; x < 440; x++) mask[y * 640 + x] = 1;
  const a = packDots(s, mask, 640, 480);
  const b = packDots(s, mask, 640, 480);
  assert.equal(a.xs.length, b.xs.length);
  assert.ok(a.xs.length > 500);
  assert.deepEqual(a.xs.slice(0, 20), b.xs.slice(0, 20));
  assert.deepEqual(Array.from(a.ins.slice(0, 20)), Array.from(b.ins.slice(0, 20)));
});
