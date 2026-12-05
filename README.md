# Dotveil

### Text veiled in colour.

>Live at [dotveil.prakhartri.me](https://dotveil.prakhartri.me)


Dotveil turns a message into a field of coloured dots. It's a pseudoisochromatic plate like the Ishihara test, except you pick the text. People with typical colour vision can read it, but some people with colour blindness just see random dots.

## Why this exists

Ever since I found out I have mild deuteranomaly, and I can't stop thinking about the fact that there are things in front of me that I can't see! So I made a tool that hides text from me but shows it properly to other people.

It's a novelty project. The idea is to write a message I can't read but my friends can.

## What it does

- Type a message and pick a letter style (heavy sans, rounded or slab serif).
- Set the colours of the text dots and the background dots, plus how much they vary.
- Dot brightness is randomised, so only the colour gives the message away, not the brightness.
- A second preview shows roughly what someone with protan, deutan or tritan colour vision, or no colour vision, would see. A severity slider goes from mild to complete.
- "Suggest colours" finds pairs that should be clear to most people but hidden in the simulation.
- "Reveal text" shows where the message is, so you can check the layout.
- Save presets, and move them between devices with export and import.
- Download the plate as a PNG, or copy a viewer link that opens just the plate.

## Please read this

The simulation is a model, so it may be inaccurate. Colour vision differs from person to person. If a plate is hidden for you, it may still be visible to someone else. Trust your own eyes first, then ask a real person.

## Run it

It's a static site with no build step and no backend. Everything runs in the browser.

    cd public
    python -m http.server 8000

Then open http://localhost:8000. Presets and your last settings are saved in the browser.

## Deploy on Cloudflare

Connect the repo in the Cloudflare dashboard.

- **Workers (static assets):** deploy command `npx wrangler deploy`. `wrangler.jsonc` points at `public/`.
- **Pages:** no build command, output directory `public`.

## Notes

- Fonts (Archivo Black, Nunito, Bitter) are SIL OFL. Licences are in `public/fonts/`.
- The "clear / faint / hidden" thresholds are my own rough guesses and still need proper testing.


>AI assisted development