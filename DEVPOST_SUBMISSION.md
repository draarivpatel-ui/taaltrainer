# TaalTrainer Devpost Submission

## Elevator pitch

TaalTrainer is a self-contained browser tabla practice room that synthesizes every stroke locally, teaches cyclic time with call-and-response lessons, and turns practice into precise visual feedback. It uses no samples, no build step, and no network connection.

## Links

- Live Demo: https://aariv.xyz/taaltrainer/
- Repository: https://github.com/draarivpatel-ui/taaltrainer

## 60-second judge demo script

1. **0 to 10 seconds:** Open the live demo. Press `A`, `J`, and `G` on the bol keyboard to hear na, ge, and the two-hand dha. Move `Dayan tune` and `Syahi ring`; the numeric outputs update while the synthesized tone changes.
2. **10 to 20 seconds:** Choose `Teentaal`, press `Play the loop`, and move the `Laya (tempo)` slider. Point to the avartan wheel, the beat lamps, the Devanagari theka strip, and the `Matra` readout moving together.
3. **20 to 32 seconds:** In the riyaz path choose lesson 3, `Na and ge answer each other`. Click `Play the call`, answer with `A J A J`, then click `Grade my answer`. The verdict chips and score readout show timing accuracy, not just note count.
4. **32 to 44 seconds:** Click `Record`, play a short phrase on the home row, press `Stop`, then `Replay`. The bandish recorder quantizes the take into Devanagari notation cells and replays it at the captured tempo.
5. **44 to 60 seconds:** In the tihai lab keep `Teentaal`, choose `2x, dugun`, `3 subdivisions`, and the `Metronomic ideal` timing profile, then switch to `Jitter band`. Point to the landing ring, comparison table, and microtiming strip. Finish with `Run tamper check` and `Run lab self tests`; the audit fingerprint and self-test list demonstrate deterministic verification.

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
