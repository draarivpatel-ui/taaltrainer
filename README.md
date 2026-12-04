# TaalTrainer

A self-contained Hindustani classical tabla practice room and microtiming analyzer in the browser. It synthesizes thirteen bol strokes in real time across three AudioWorklet processor families, drives four cyclic taal loops with a live SVG avartan wheel, guides learners through twelve call-and-response lessons with millisecond timing feedback, and transcribes free-hand phrases into Devanagari bol notation. Zero audio samples, zero external runtime dependencies, and zero network requests.

Live demo: <https://aariv.xyz/taaltrainer/>
Devpost submission: [DEVPOST_SUBMISSION.md](DEVPOST_SUBMISSION.md)

## Run

Use Node 22 or newer for the automated test suite. Serve the repository over HTTP so ES modules and AudioWorklet processors load under a standard origin:

```sh
python3 -m http.server 8080
npm test
npm run test:coverage
```

Open `http://localhost:8080`. Sound begins only after an explicit user gesture.

The hero includes a 1-click `Run 30s Judge Demo` control. It synchronizes a Teentaal dugun stress case at 120 BPM across the avartan player and tihai lab, then fills an `aria-live` proof card with live computed sam-landing, timing-profile, control-comparison, and SHA-256 verification results rather than hardcoded numbers.

## What ships

- **Thirteen synthesized bol strokes** across three AudioWorklet families (`tonic` dayan five-mode harmonic resonator, `bass` bayan membrane with pitch-glide envelope, and `transient` shaped-noise finger taps), including compound two-hand strokes (`dha`, `dhin`) and the four-hit `tirakita` roll (`55 ms` sub-hit spacing).
- **Four cyclic taal practice loops**: Teentaal (`16` matras, `4+4+4+4`), Keherwa (`8` matras, `4+4`), Dadra (`6` matras, `3+3`), and an explicitly labeled `12`-matra Ektaal-inspired practice adaptation (`2+2+2+2+2+2`), with continuous laya control from `40` to `240` BPM.
- **Concentric SVG avartan wheel and dual Devanagari/Roman theka strip**: marks every matra, vibhag boundary, taali clap, khali wave, and the vermilion beat-one `sam` anchor.
- **Twelve graded call-and-response lessons**: four-beat count-in, full call playback, and a phrase-scaled response window scored against a tempo-derived `55` to `140` ms tolerance window (`perfect`, `good`, `wrongStroke`, and `miss` verdicts).
- **Bandish notation recorder**: captures free-hand strokes with `18 ms` mechanical bounce deduplication, quantizes hits onto a matra ledger in Devanagari notation, and replays takes at the captured BPM.
- **Tihai and microtiming lab**: solves damdar and bedam tihais with exact modular arithmetic (`3P + 2D = N + 1`, landing strictly on `sam`) for every taal, laykari `1x` to `4x`, one or two avartans, and dam gaps `0` to `4`; composes three pallas from the thirteen verified strokes; grades five deterministic timing profiles (`metronomic-ideal`, `early-rush`, `laid-back-drag`, `jitter-band`, `wrong-bol-mix`) through the same scoring engine as the lessons; draws an SVG avartan-landing ring and a per-subdivision microtiming error strip; stamps one cached FIPS 180-4 SHA-256 audit digest across the on-page fingerprint, JSON export, formula-safe CSV header, and Markdown footer; verifies tamper edits in page; restores lab state from `#tt=` bookmark hashes; and runs `16` deterministic in-page self-tests.

## Architecture and verification

- `js/engine/` contains pure data and pure functions: bol definitions and compound hit resolution (`bol.js`), taal cycle math and structural validators (`taal.js`), sample-accurate clock helpers (`clock.js`), nearest-window response grading (`scoring.js`), practice timelines (`practice.js`), notation column quantization (`timeline.js`), twelve graded lessons (`lessons.js`), owned timer groups (`timers.js`), and the tihai solver, microtiming comparator, SHA-256 audit exporter, and `#tt=` bookmark codec (`tihai-lab.js`).
- `js/audio/` contains the three AudioWorklet modal synthesis processors (`tabla-worklets.js`), the main-thread Web Audio graph (`engine.js`), the lookahead taal scheduler (`scheduler.js`), and the take replay scheduler (`replay.js`).
- `js/app.js`, `css/tokens.css`, `css/style.css`, and `index.html` implement the Hindustani classical studio interface.
- `scripts/og-preview.mjs` renders the 1200 by 630 social preview card ([docs/og-preview.png](docs/og-preview.png)) with headless Chrome; re-running it reproduces the same bytes. The Open Graph and Twitter tags in `index.html` name that card by its absolute URL.

`npm test` runs `462` automated `node:test` cases across `18` test files, verifying native-worklet-shaped global clock behavior, modal DSP output, voice lifetime caps, 64+ cycle scheduling, phase-preserving tempo changes, timer ownership and cancellation, all twelve practice timelines, scoring tolerances, exact modular tihai solving across every taal and laykari, deterministic microtiming profile grading, SHA-256 audit digest parity and tamper detection, formula-safe CSV export, `#tt=` bookmark round-trips, hostile-input rejection, and DOM/CSS hygiene.

MIT license. Copyright (c) 2026 Aariv Patel.
