# Dotveil

### Text veiled in colour.

> Live at [dotveil.prakhartri.me](https://dotveil.prakhartri.me)

Dotveil turns a message into a field of coloured dots — a pseudoisochromatic plate like the Ishihara test, except you pick the text. People with typical colour vision can read it, while some people with colour vision deficiency (CVD) see only random dots.

## Why this exists

Ever since I found out I have mild deuteranomaly, I couldn't stop thinking about the fact that there are things in front of me that I can't see. So I made a tool that hides text from me while showing it clearly to friends.

## How it works

1. **Mask & circle packing (`public/js/plate.js`):** Your message is rasterised into an offscreen mask (with RTL and grapheme-aware wrapping) and filled with deterministic, seeded circle-packed dots (`rMin..rMax`).
2. **Luminance-matched dot colours (`public/js/color.js`):** Every dot — message or background — receives a random relative luminance in `[yMin, yMax]` plus hue spread and saturation jitter, so luminance alone cannot reveal the message.
3. **CVD simulation (`public/js/color.js`):** Uses the full 11-step pre-computed matrices (0.0–1.0 in 0.1 steps, interpolated in linear sRGB) from Machado, Oliveira & Fernandes (2009) for protanomaly, deuteranomaly, and tritanomaly, plus a Rec. 709 monochrome design check.
4. **Population contrast score (`d′`):** Readability and hiddenness are estimated from the signal-to-noise ratio between the foreground and background dot populations in OKLab, so wider brightness ranges increase masking noise and hide weak leaks better.
5. **Constrained colour suggestions:** "Suggest colours" enforces both readability (normal vision) and hiddenness (selected CVD type, or both red-green types simultaneously).

## Features

- Custom message with Heavy sans, Rounded, or Slab serif styles (plus bold system fallback for non-Latin scripts and RTL support).
- Calibrated default palette that passes both normal-vision readability and simulated deuteranopia hiddenness out of the box.
- Side-by-side live preview with severity slider (`0` to `1`).
- **Reveal text** (`R`), **New dots** (`N`), and **Suggest colours** (`S`) keyboard shortcuts.
- Shareable viewer links (`#...&view=1`) with discreet accessible **Reveal text** (hold or toggle) and **Open in editor** controls.
- Presets saved in `localStorage` (with safe in-memory fallback and JSON export/import).
- PNG export at `1×`, `2×`, or `3×` resolution.

## Privacy & display caveats

- **URL fragments:** Shareable viewer links store the plaintext message and plate settings in the URL hash (`#...`). Fragments are not sent to web servers, so the app stays 100% client-side with zero backend or analytics — however, fragments still appear in browser history, the address bar, screenshots, and chat previews.
- **Display calibration:** The CVD simulation is a mathematical model. Screen gamut, brightness, True Tone / Night Shift filters, and ambient lighting all affect whether a plate is hidden or readable. Always trust real eyes and test on another device.

## Run locally

Zero dependencies, zero build step, ES modules served directly from `public/`:

```bash
cd public
python3 -m http.server 8000
```

Open `http://localhost:8000`. Note that `public/_headers` (CSP, `Referrer-Policy`, `X-Content-Type-Options`) is Cloudflare-specific and is not applied by `python3 -m http.server`.

## Tests

Requires Node.js 18+ (uses built-in `node:test`, zero dependencies):

```bash
node --test
```

## Browser support

Modern evergreen browsers (Chrome, Firefox, Safari, Edge) supporting ES modules, `<dialog>`, Canvas 2D, and `Intl.Segmenter` (with graceful fallback).

## Deploy on Cloudflare

- **Workers (static assets):** `npx wrangler deploy` (`wrangler.jsonc` points at `public/`).
- **Pages:** no build command, output directory `public`.

## Reference

- Gustavo M. Machado, Manuel M. Oliveira, and Leandro A. F. Fernandes, *"A Physiologically-based Model for Simulation of Color Vision Deficiency"*, IEEE Transactions on Visualization and Computer Graphics, Vol. 15, No. 6, pp. 1291–1298, 2009.

## Licence

- Project code is licensed under the [MIT License](LICENSE).
- Bundled fonts (Archivo Black, Nunito, Bitter) in `public/fonts/` are separately licensed under the SIL Open Font License 1.1.