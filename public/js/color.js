// Colour maths, Machado et al. (2009) 11-step CVD simulation, and population-based readability metrics.

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const ID = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1]
];

// Machado, Oliveira & Fernandes (2009), Table 1: pre-computed simulation matrices
// for severities 0.0 to 1.0 in 0.1 steps (applied in linear sRGB).
const MACHADO = {
  protan: [
    ID,
    [[0.856167, 0.182038, -0.038205], [0.029342, 0.955115, 0.015544], [-0.002880, -0.001563, 1.004443]],
    [[0.734766, 0.334872, -0.069637], [0.051840, 0.919198, 0.028963], [-0.004928, -0.004209, 1.009137]],
    [[0.630323, 0.465641, -0.095964], [0.069181, 0.890046, 0.040773], [-0.006308, -0.007724, 1.014032]],
    [[0.539009, 0.579343, -0.118352], [0.082546, 0.866121, 0.051332], [-0.007136, -0.011959, 1.019095]],
    [[0.458064, 0.679578, -0.137642], [0.092785, 0.846313, 0.060902], [-0.007494, -0.016807, 1.024301]],
    [[0.385450, 0.769005, -0.154455], [0.100526, 0.829802, 0.069673], [-0.007442, -0.022190, 1.029632]],
    [[0.319627, 0.849633, -0.169261], [0.106241, 0.815969, 0.077790], [-0.007025, -0.028051, 1.035076]],
    [[0.259411, 0.923008, -0.182420], [0.110296, 0.804340, 0.085364], [-0.006276, -0.034346, 1.040622]],
    [[0.203876, 0.990338, -0.194214], [0.112975, 0.794542, 0.092483], [-0.005222, -0.041043, 1.046265]],
    [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]]
  ],
  deutan: [
    ID,
    [[0.866435, 0.177704, -0.044139], [0.049567, 0.939063, 0.011370], [-0.003453, 0.007233, 0.996220]],
    [[0.760729, 0.319078, -0.079807], [0.090568, 0.889315, 0.020117], [-0.006027, 0.013325, 0.992702]],
    [[0.675425, 0.433850, -0.109275], [0.125303, 0.847755, 0.026942], [-0.007950, 0.018572, 0.989378]],
    [[0.605511, 0.528560, -0.134071], [0.155318, 0.812366, 0.032316], [-0.009376, 0.023176, 0.986200]],
    [[0.547494, 0.607765, -0.155259], [0.181692, 0.781742, 0.036566], [-0.010410, 0.027275, 0.983136]],
    [[0.498864, 0.674741, -0.173604], [0.205199, 0.754872, 0.039929], [-0.011131, 0.030969, 0.980162]],
    [[0.457771, 0.731899, -0.189670], [0.226409, 0.731012, 0.042579], [-0.011595, 0.034333, 0.977261]],
    [[0.422823, 0.781057, -0.203881], [0.245752, 0.709602, 0.044646], [-0.011843, 0.037423, 0.974421]],
    [[0.392952, 0.823610, -0.216562], [0.263559, 0.690210, 0.046232], [-0.011910, 0.040281, 0.971630]],
    [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]]
  ],
  tritan: [
    ID,
    [[0.926670, 0.092514, -0.019184], [0.021191, 0.964503, 0.014306], [0.008437, 0.054813, 0.936750]],
    [[0.895720, 0.133330, -0.029050], [0.029997, 0.945400, 0.024603], [0.013027, 0.104707, 0.882266]],
    [[0.905871, 0.127791, -0.033662], [0.026856, 0.941251, 0.031893], [0.013410, 0.148296, 0.838294]],
    [[0.948035, 0.089490, -0.037526], [0.014364, 0.946792, 0.038844], [0.010853, 0.193991, 0.795156]],
    [[1.017277, 0.027029, -0.044306], [-0.006113, 0.958479, 0.047634], [0.006379, 0.248708, 0.744913]],
    [[1.104996, -0.046633, -0.058363], [-0.032137, 0.971635, 0.060503], [0.001336, 0.317922, 0.680742]],
    [[1.193214, -0.109812, -0.083402], [-0.058496, 0.979410, 0.079086], [-0.002346, 0.403492, 0.598854]],
    [[1.257728, -0.139648, -0.118081], [-0.078003, 0.975409, 0.102594], [-0.003316, 0.501214, 0.502102]],
    [[1.278864, -0.125333, -0.153531], [-0.084748, 0.957674, 0.127074], [-0.000989, 0.601151, 0.399838]],
    [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]]
  ]
};

const ACHROM_M = [
  [0.2126, 0.7152, 0.0722],
  [0.2126, 0.7152, 0.0722],
  [0.2126, 0.7152, 0.0722]
];

export const CVD = {
  deutan: { anomaly: 'deuteranomaly', anopia: 'deuteranopia', isDesignCheck: false },
  protan: { anomaly: 'protanomaly', anopia: 'protanopia', isDesignCheck: false },
  tritan: { anomaly: 'tritanomaly', anopia: 'tritanopia', isDesignCheck: false },
  achrom: { anomaly: 'monochrome design check', anopia: 'monochrome design check', isDesignCheck: true }
};

export function cvdLabel(type, sev = 1) {
  const info = CVD[type] || CVD.deutan;
  if (info.isDesignCheck) return info.anopia;
  return sev >= 0.95 ? info.anopia : info.anomaly;
}

export function simM(type, sev) {
  const s = clamp(Number.isFinite(sev) ? sev : 1, 0, 1);
  if (type === 'achrom') {
    return ACHROM_M.map((r, i) => r.map((v, j) => (i === j ? 1 : 0) + s * (v - (i === j ? 1 : 0))));
  }
  const table = MACHADO[type] || MACHADO.deutan;
  const scaled = s * 10;
  const lo = Math.floor(scaled);
  const hi = Math.min(10, lo + 1);
  const t = scaled - lo;
  if (t === 0 || lo === hi) return table[lo].map(r => r.slice());
  const A = table[lo], B = table[hi];
  return [0, 1, 2].map(i => [0, 1, 2].map(j => A[i][j] + t * (B[i][j] - A[i][j])));
}

export const lin = c => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

export const gam = c => {
  c = clamp(c, 0, 1);
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
};

const LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) LUT[i] = lin(i);
export const linf = c => LUT[c <= 0 ? 0 : c >= 255 ? 255 : (c + 0.5) | 0];

function h2(p, q, t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 0.5) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

export function hsl(h, s, l) {
  h = (((h % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [h2(p, q, h + 1 / 3) * 255, h2(p, q, h) * 255, h2(p, q, h - 1 / 3) * 255];
}

// Colour with given hue and saturation at a target relative luminance Y
export function colorY(h, s, Y) {
  h = (((h % 360) + 360) % 360) / 360;
  let lo = 0, hi = 1, l, q, p;
  for (let i = 0; i < 14; i++) {
    l = (lo + hi) / 2;
    q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    p = 2 * l - q;
    const lum =
      0.2126 * linf(h2(p, q, h + 1 / 3) * 255) +
      0.7152 * linf(h2(p, q, h) * 255) +
      0.0722 * linf(h2(p, q, h - 1 / 3) * 255);
    if (lum < Y) lo = l;
    else hi = l;
  }
  l = (lo + hi) / 2;
  q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  p = 2 * l - q;
  return [h2(p, q, h + 1 / 3) * 255, h2(p, q, h) * 255, h2(p, q, h - 1 / 3) * 255];
}

export const rgbStr = c => 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';

export function simRGB(c, M) {
  const r = linf(c[0]), g = linf(c[1]), b = linf(c[2]);
  return [
    gam(M[0][0] * r + M[0][1] * g + M[0][2] * b),
    gam(M[1][0] * r + M[1][1] * g + M[1][2] * b),
    gam(M[2][0] * r + M[2][1] * g + M[2][2] * b)
  ];
}

// OKLab coordinates scaled by 100
export function oklab(c) {
  const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    100 * (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s),
    100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s),
    100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s)
  ];
}

export const dE = (a, b) => {
  const p = oklab(a), q = oklab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

// Stratified 9-point sample of (uY, uHue, uSat) matching dotColors() distribution
const STRATA = [
  [0.1, -0.7, 0.88], [0.1, 0.0, 0.94], [0.1, 0.7, 0.98],
  [0.5, -0.7, 0.94], [0.5, 0.0, 0.98], [0.5, 0.7, 0.88],
  [0.9, -0.7, 0.98], [0.9, 0.0, 0.88], [0.9, 0.7, 0.94]
];

// Calibrated thresholds for population signal-to-noise (d') and mean OKLab separation (dE)
export const THRESHOLDS = {
  clearSnr: 1.1,
  clearDE: 8,
  faintSnr: 0.65,
  faintDE: 5,
  hiddenSnr: 0.35,
  hiddenDE: 3.5,
  hiddenFaintSnr: 0.65,
  hiddenFaintDE: 6.5
};

function statsFromLabs(labA, labB) {
  const nA = labA.length, nB = labB.length;
  if (!nA || !nB) return { d: 0, snr: 0 };
  let mA0 = 0, mA1 = 0, mA2 = 0, mB0 = 0, mB1 = 0, mB2 = 0;
  for (let i = 0; i < nA; i++) { mA0 += labA[i][0]; mA1 += labA[i][1]; mA2 += labA[i][2]; }
  for (let i = 0; i < nB; i++) { mB0 += labB[i][0]; mB1 += labB[i][1]; mB2 += labB[i][2]; }
  mA0 /= nA; mA1 /= nA; mA2 /= nA;
  mB0 /= nB; mB1 /= nB; mB2 /= nB;
  const dist = Math.hypot(mA0 - mB0, mA1 - mB1, mA2 - mB2);
  let varA = 0, varB = 0;
  for (let i = 0; i < nA; i++) {
    const p = labA[i];
    varA += (p[0] - mA0) ** 2 + (p[1] - mA1) ** 2 + (p[2] - mA2) ** 2;
  }
  for (let i = 0; i < nB; i++) {
    const p = labB[i];
    varB += (p[0] - mB0) ** 2 + (p[1] - mB1) ** 2 + (p[2] - mB2) ** 2;
  }
  const sigma = Math.sqrt(0.5 * (varA / nA + varB / nB)) + 0.5;
  return { d: dist, snr: dist / sigma };
}

/**
 * Population-based signal-to-noise metric (d') and mean OKLab contrast (dE).
 * When `dots` ({ cols, ins }) is supplied, measures the actual rendered dot populations;
 * otherwise uses a fast stratified sample of the dot distribution.
 */
export function metric(P, dots = null) {
  const M = simM(P.cvd, P.sev);
  if (dots && dots.cols && dots.ins && dots.cols.length === dots.ins.length) {
    const { cols, ins } = dots;
    const step = Math.max(1, Math.floor(cols.length / 400));
    const nA = [], nB = [], sA = [], sB = [];
    for (let i = 0; i < cols.length; i += step) {
      const c = cols[i];
      const lN = oklab(c);
      const lS = oklab(simRGB(c, M));
      if (ins[i]) { nA.push(lN); sA.push(lS); }
      else { nB.push(lN); sB.push(lS); }
    }
    if (nA.length >= 4 && nB.length >= 4) {
      const norm = statsFromLabs(nA, nB);
      const sim = statsFromLabs(sA, sB);
      return { n: norm.snr, d: sim.snr, dN: norm.d, dS: sim.d };
    }
  }
  const nA = [], nB = [], sA = [], sB = [];
  for (let i = 0; i < STRATA.length; i++) {
    const [uY, uH, uS] = STRATA[i];
    const Y = P.yMin + (P.yMax - P.yMin) * uY;
    const cA = colorY(P.hA + uH * P.spread, Math.min(1, P.sA * uS), Y);
    const cB = colorY(P.hB + uH * P.spread, Math.min(1, P.sB * uS), Y);
    nA.push(oklab(cA));
    nB.push(oklab(cB));
    sA.push(oklab(simRGB(cA, M)));
    sB.push(oklab(simRGB(cB, M)));
  }
  const norm = statsFromLabs(nA, nB);
  const sim = statsFromLabs(sA, sB);
  return { n: norm.snr, d: sim.snr, dN: norm.d, dS: sim.d };
}

export function verdictNormal(m) {
  if (m.n >= THRESHOLDS.clearSnr && m.dN >= THRESHOLDS.clearDE) return { label: 'Clear to read', cls: 'ok' };
  if (m.n >= THRESHOLDS.faintSnr && m.dN >= THRESHOLDS.faintDE) return { label: 'Faint', cls: 'mid' };
  return { label: 'Too weak', cls: 'bad' };
}

export function verdictSim(m) {
  if (m.d <= THRESHOLDS.hiddenSnr && m.dS <= THRESHOLDS.hiddenDE) return { label: 'Hidden', cls: 'ok' };
  if (m.d <= THRESHOLDS.hiddenFaintSnr && m.dS <= THRESHOLDS.hiddenFaintDE) return { label: 'Faint', cls: 'mid' };
  return { label: 'Visible', cls: 'bad' };
}

/**
 * Constrained colour optimiser: enforces hiddenness under the target CVD type(s)
 * while maximising normal-vision readability.
 */
export function tuneColors(S, { redGreenBoth = false, iterations = 3000, rand = Math.random } = {}) {
  const targetTypes = redGreenBoth && (S.cvd === 'deutan' || S.cvd === 'protan')
    ? ['deutan', 'protan']
    : [S.cvd];

  const passing = [];
  let bestFallback = null;

  for (let i = 0; i < iterations; i++) {
    const c = {
      hA: Math.floor(rand() * 360),
      hB: Math.floor(rand() * 360),
      sA: Math.round((0.3 + 0.65 * rand()) * 100) / 100,
      sB: Math.round((0.3 + 0.65 * rand()) * 100) / 100
    };
    const p0 = { ...S, ...c, cvd: targetTypes[0] };
    const m0 = metric(p0);
    if (m0.n < THRESHOLDS.clearSnr || m0.dN < THRESHOLDS.clearDE) continue;

    let worstSnr = m0.d;
    let worstDE = m0.dS;
    for (let t = 1; t < targetTypes.length; t++) {
      const mt = metric({ ...S, ...c, cvd: targetTypes[t] });
      if (mt.d > worstSnr) worstSnr = mt.d;
      if (mt.dS > worstDE) worstDE = mt.dS;
    }

    if (worstSnr <= THRESHOLDS.hiddenSnr && worstDE <= THRESHOLDS.hiddenDE) {
      const score = m0.n - 3 * worstSnr;
      passing.push({ c, score, m0, worstSnr, worstDE });
    } else if (!bestFallback || worstSnr < bestFallback.worstSnr || (worstSnr === bestFallback.worstSnr && m0.n > bestFallback.m0.n)) {
      bestFallback = { c, m0, worstSnr, worstDE };
    }
  }

  let pick = null;
  let exact = false;
  if (passing.length) {
    passing.sort((a, b) => b.score - a.score);
    pick = passing[Math.floor(rand() * Math.min(5, passing.length))].c;
    exact = true;
  } else if (bestFallback) {
    pick = bestFallback.c;
  }
  if (!pick) return null;

  return {
    hA: Math.round(pick.hA) % 360,
    hB: Math.round(pick.hB) % 360,
    sA: Math.round(pick.sA * 100) / 100,
    sB: Math.round(pick.sB * 100) / 100,
    exact
  };
}
