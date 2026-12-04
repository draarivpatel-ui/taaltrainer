# TaalTrainer Devpost Submission

## Elevator pitch

TaalTrainer is a self-contained browser tabla practice room that synthesizes every stroke locally, teaches cyclic time with call-and-response lessons, and turns practice into precise visual feedback. It uses no samples, no build step, and no network connection.

## Links

- Live Demo: https://aariv.xyz/taaltrainer/
- Repository: https://github.com/draarivpatel-ui/taaltrainer

## 30-second judge demo script

1. **0 to 5 seconds:** Open the live demo, read the one-sentence problem statement above the fold, and click the 1-click `Run 30s Judge Demo` button once. No audio permission is needed for this proof.
2. **5 to 12 seconds:** Point to the live proof card. It is not static copy: the button sets a Teentaal dugun stress case at 120 BPM, solves the exact damdar tihai, grades deterministic timing profiles through the real millisecond scorer, compares jitter against the ideal control, and verifies the SHA-256 audit payload.
3. **12 to 19 seconds:** Scroll to the tihai lab. The same click has synchronized the lab controls, landing ring, palla list, comparison table, microtiming strip, and audit fingerprint, so judges can inspect every computed intermediate.
4. **19 to 25 seconds:** Return to the avartan player. The demo also set Teentaal and 120 BPM there; press `Play the loop` if sound is desired, and point to the wheel, beat lamps, and theka strip moving from the real scheduler.
5. **25 to 30 seconds:** In the lab click `Run tamper check` or `Run lab self tests`. The tamper check recomputes the digest and the deterministic self-tests confirm the pure engine behavior offline.

## Inspiration

Tabla practice depends on hearing small timing differences inside a repeating cycle, but most digital tools either play static samples or act as simple metronomes. We wanted a practice room that respects bol language, shows sam and vibhag structure visually, and gives concrete feedback while remaining private and offline.

## What it does

TaalTrainer synthesizes thirteen tabla strokes in real time, including compound strokes and a four-hit tirakita roll. It plays Teentaal, Keherwa, Dadra, and an explicitly labeled Ektaal-inspired practice loop at 40 to 240 BPM. Twelve graded lessons move from isolated strokes to full theka call-and-response. A recorder captures freehand phrases into notation, and the tihai lab solves exact landing arithmetic, compares five deterministic timing profiles, exports audit files, verifies tampering, copies share links, and runs in-page self-tests.

## How we built it

The audio layer uses three AudioWorklet families: modal dayan resonance, pitch-gliding bayan bass, and shaped-noise transients. Pure JavaScript engine modules define bols, taals, clocks, scoring, lessons, notation timelines, timers, and tihai arithmetic. The browser shell renders the keyboard, SVG avartan wheel, lesson feedback, recorder ledger, and lab visualizations. A restrictive content security policy, local-only assets, and the absence of sample fetching keep the instrument self-contained.

## Challenges

The hardest problem was making synthesized strokes feel musical while keeping their timing exact. Small envelope and modal-decay changes alter both perceived stroke identity and the scorer's milliseconds. The tihai solver also had to remain mathematically honest: `3P + 2D = N + 1` only solves for certain dam gaps, so the interface recomputes valid choices instead of pretending every combination lands on sam. Finally, the recorder needed bounce deduplication and tempo-aware quantization without hiding the player's original timing.

## Accomplishments

- Thirteen playable bol voices synthesized locally with no audio samples.
- Four cyclic practice loops with taali, khali, vibhag, sam, and theka visualization.
- Twelve call-and-response lessons graded by stroke identity and millisecond timing.
- A notation recorder that turns freehand playing into a replayable matra ledger.
- An exact modular tihai solver, deterministic microtiming comparator, SHA-256 audit exports, tamper check, bookmark hash restore, and in-page self-tests.
- A broad offline `node:test` suite covering pure engine logic, audio wiring, DOM structure, static integrity, security boundaries, and regression behavior.

## What we learned

Separating pure rhythm math from browser audio made the project much easier to verify. We also learned that educational feedback must be strict about timing but forgiving in presentation: a student needs to see whether a stroke was perfect, close, wrong, or missed without breaking the flow of practice. Small details such as key layout, visible sam, and deterministic exports make the instrument feel trustworthy.

## What's next

Next steps are additional taals and lesson packs, more nuanced bayan pressure control, notation export formats, configurable practice goals, and a review mode that compares multiple recorded takes over time. We would also like to add more instrument calibration controls while preserving the offline, zero-sample constraint.

## Assistance disclosure

Artificial intelligence pair-programming support helped draft and revise implementation text under human direction. The author retained final control and reviewed the resulting code, tests, and documentation before submission.

## Local verification

Use Node 22 or newer. The exact local test command verified in the repository is:

```sh
npm test
```

For a local browser run, serve the repository with `python3 -m http.server 8080` and open `http://localhost:8080` so ES modules and AudioWorklet processors load under a standard origin.
