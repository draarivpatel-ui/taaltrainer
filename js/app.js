// TaalTrainer user interface wiring.
// Builds the bol keyboard, the taal player with its cyclic avartan wheel,
// the lesson path with call and response, and the recorder, all on top of
// the pure engine modules and the audio layer. Everything runs locally;
// there is no network code in this file.

import { BOLS, getBol } from "./engine/bol.js";
import { TAALS, getTaal } from "./engine/taal.js";
import { LESSONS, getLesson } from "./engine/lessons.js";
import { scoreResponse } from "./engine/scoring.js";
import { practicePlan } from "./engine/practice.js";
import { TimerGroup } from "./engine/timers.js";
import { buildColumns, notationDevanagari, dedupeEvents } from "./engine/timeline.js";
import { TablaEngine } from "./audio/engine.js";
import { TaalScheduler } from "./audio/scheduler.js";
import { ReplayScheduler } from "./audio/replay.js";

const $ = (id) => document.getElementById(id);
const SVG_NS = "http://www.w3.org/2000/svg";

const engine = new TablaEngine();
const scheduler = new TaalScheduler(engine);
const replayPlayer = new ReplayScheduler(engine);

const state = {
  audioReady: false,
  keysEnabled: true,
  taal: getTaal("teentaal"),
  bpm: 80,
  playing: false,
  loopWanted: false,
  loopGeneration: 0,
  lesson: getLesson("l01"),
  lessonPhase: "idle", // idle | listening | responding | graded
  attempt: [],
  lessonRecStart: 0,
  attemptTimer: null,
  lessonGeneration: 0,
  replayGeneration: 0,
  replayOwnsAudio: false,
  recording: false,
  recStart: 0,
  recBpm: 80,
  recTimer: null,
  events: []
};

const settings = { tune: 0, ring: 1, slap: 1, tonic: 1, bass: 1, transient: 1, master: 0.9 };
const lessonTimers = new TimerGroup();
const replayTimers = new TimerGroup();

function srStatus(text) {
  const el = $("sr-status");
  if (el) el.textContent = text;
}

function audioStatus(text, ready = null) {
  const el = document.querySelector("[data-audio-status]");
  if (!el) return;
  el.textContent = text;
  if (ready !== null) el.dataset.ready = String(ready);
}

async function ensureAudio() {
  if (state.audioReady) {
    try { await engine.resume(); return true; }
    catch { state.audioReady = false; return false; }
  }
  audioStatus("Waking the drums.");
  try {
    await engine.init();
    await engine.resume();
    state.audioReady = true;
    applySettings();
    audioStatus("The drums are awake. Press any bol key.", true);
    return true;
  } catch (err) {
    audioStatus("Sound could not start in this browser. The lessons and notation still work.");
    return false;
  }
}

function applySettings() {
  engine.setVoiceParam("tonic", "tune", settings.tune);
  engine.setVoiceParam("all", "ring", settings.ring);
  engine.setVoiceParam("all", "slap", settings.slap);
  engine.setVoiceParam("tonic", "gain", settings.tonic);
  engine.setVoiceParam("bass", "gain", settings.bass);
  engine.setVoiceParam("transient", "gain", settings.transient);
  engine.setMasterGain(settings.master);
}

/* The bol keyboard */

const keyButtons = new Map();

function buildKeyboard() {
  const host = $("bol-keys");
  for (const bol of BOLS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "key";
    btn.dataset.bol = bol.id;
    btn.dataset.family = bol.family;
    btn.setAttribute("aria-label", `${bol.name}, key ${bol.keyLabel}, ${bol.gloss}`);
    const glyph = document.createElement("span");
    glyph.className = "key-glyph";
    glyph.setAttribute("lang", "hi");
    glyph.textContent = bol.devanagari;
    const name = document.createElement("span");
    name.className = "key-name";
    name.textContent = bol.name;
    const cap = document.createElement("span");
    cap.className = "key-cap";
    cap.textContent = bol.keyLabel;
    btn.append(glyph, name, cap);
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      strike(bol.id, 1);
    });
    // detail is 0 only for keyboard activation, so pointer users never double fire.
    btn.addEventListener("click", (e) => {
      if (e.detail === 0) strike(bol.id, 1);
    });
    host.append(btn);
    keyButtons.set(bol.id, btn);
  }
}

function flashKey(bolId) {
  const btn = keyButtons.get(bolId);
  if (!btn) return;
  btn.classList.add("is-hit");
  window.setTimeout(() => {
    btn.classList.remove("is-hit");
    btn.classList.add("is-decaying");
    window.setTimeout(() => btn.classList.remove("is-decaying"), 480);
  }, 80);
}

async function strike(bolId, velocity = 1) {
  // Record input time before asynchronous audio startup, not after it.
  capture(bolId);
  await ensureAudio();
  if (state.audioReady) engine.trigger(bolId, undefined, velocity);
  flashKey(bolId);
}

const CODE_TO_BOL = new Map(BOLS.map((b) => [b.code, b.id]));

document.addEventListener("keydown", (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (!state.keysEnabled) return;
  const target = e.target;
  if (target instanceof Element) {
    const tag = target.tagName;
    if (tag === "TEXTAREA" || tag === "SELECT") return;
    if (tag === "INPUT" && target.type !== "range") return;
    if ((e.code === "Enter" || e.code === "Space") && target.closest("button, a, summary")) return;
  }
  const bolId = CODE_TO_BOL.get(e.code);
  if (!bolId) return;
  e.preventDefault();
  strike(bolId, 1);
});

function bindKeysToggle() {
  const input = $("ctl-keys");
  if (!input) return;
  input.addEventListener("change", () => {
    state.keysEnabled = input.checked;
    srStatus(state.keysEnabled
      ? "Home row keys fire strokes again."
      : "Home row keys are off. The buttons and pointer still play.");
  });
}

/* The plain sight rack */

function bindControl(id, outId, format, apply) {
  const input = $(id);
  const out = $(outId);
  if (!input || !out) return;
  const update = () => {
    const value = parseFloat(input.value);
    out.textContent = format(value);
    apply(value);
  };
  input.addEventListener("input", update);
  update();
}

function bindRack() {
  bindControl("ctl-tune", "out-tune", (v) => `${v > 0 ? "+" : ""}${v} st`, (v) => { settings.tune = v; engine.setVoiceParam("tonic", "tune", v); });
  bindControl("ctl-ring", "out-ring", (v) => `${v.toFixed(2)} x`, (v) => { settings.ring = v; engine.setVoiceParam("all", "ring", v); });
  bindControl("ctl-slap", "out-slap", (v) => `${v.toFixed(2)} x`, (v) => { settings.slap = v; engine.setVoiceParam("all", "slap", v); });
  bindControl("ctl-tonic", "out-tonic", (v) => `${v.toFixed(2)} x`, (v) => { settings.tonic = v; engine.setVoiceParam("tonic", "gain", v); });
  bindControl("ctl-bass", "out-bass", (v) => `${v.toFixed(2)} x`, (v) => { settings.bass = v; engine.setVoiceParam("bass", "gain", v); });
  bindControl("ctl-transient", "out-transient", (v) => `${v.toFixed(2)} x`, (v) => { settings.transient = v; engine.setVoiceParam("transient", "gain", v); });
  bindControl("ctl-master", "out-master", (v) => `${v.toFixed(2)} x`, (v) => { settings.master = v; engine.setMasterGain(v); });
}

/* The taal player and cyclic avartan wheel */

const lampEls = [];
const thekaEls = [];
const wheelNodes = [];

function svgNode(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function buildAvartanWheel(taal) {
  const svg = $("avartan-wheel");
  if (!svg) return;
  svg.replaceChildren();
  wheelNodes.length = 0;

  const cx = 130;
  const cy = 130;
  const rOuter = 104;
  const rMid = 78;
  const rInner = 46;

  svg.append(
    svgNode("circle", { cx, cy, r: rOuter, fill: "none", stroke: "var(--color-line)", "stroke-width": 1.5 }),
    svgNode("circle", { cx, cy, r: rMid, fill: "none", stroke: "var(--color-line-soft)", "stroke-width": 1 }),
    svgNode("circle", { cx, cy, r: rInner, fill: "none", stroke: "var(--color-line-soft)", "stroke-width": 1 })
  );

  let acc = 0;
  for (const vLen of taal.vibhags) {
    const theta = (acc / taal.beats) * Math.PI * 2 - Math.PI / 2;
    const x1 = cx + Math.cos(theta) * rInner;
    const y1 = cy + Math.sin(theta) * rInner;
    const x2 = cx + Math.cos(theta) * (rOuter + 6);
    const y2 = cy + Math.sin(theta) * (rOuter + 6);
    svg.append(svgNode("line", {
      x1: x1.toFixed(2),
      y1: y1.toFixed(2),
      x2: x2.toFixed(2),
      y2: y2.toFixed(2),
      stroke: acc === 0 ? "var(--color-vermilion)" : "var(--color-brass-deep)",
      "stroke-width": acc === 0 ? 2 : 1.25
    }));
    acc += vLen;
  }

  for (let beat = 0; beat < taal.beats; beat += 1) {
    const theta = (beat / taal.beats) * Math.PI * 2 - Math.PI / 2;
    const px = cx + Math.cos(theta) * rOuter;
    const py = cy + Math.sin(theta) * rOuter;
    const isSamBeat = beat === 0;
    const isTaaliBeat = taal.taali.includes(beat);
    const isKhaliBeat = taal.khali.includes(beat);

    const fill = isSamBeat
      ? "var(--color-vermilion)"
      : isTaaliBeat
        ? "var(--color-brass)"
        : isKhaliBeat
          ? "var(--color-curtain)"
          : "var(--color-line)";
    const stroke = isSamBeat
      ? "var(--color-brass-bright)"
      : isKhaliBeat
        ? "var(--color-muted)"
        : "var(--color-curtain)";

    const dot = svgNode("circle", {
      cx: px.toFixed(2),
      cy: py.toFixed(2),
      r: isSamBeat ? 6.2 : isTaaliBeat ? 4.8 : 3.6,
      fill,
      stroke,
      "stroke-width": 1.5
    });
    svg.append(dot);
    wheelNodes.push(dot);
  }

  svg.append(
    svgNode("text", {
      x: cx,
      y: cy - 4,
      "text-anchor": "middle",
      fill: "var(--color-brass-bright)",
      "font-family": "var(--font-deva)",
      "font-size": 19
    }, taal.devanagari),
    svgNode("text", {
      x: cx,
      y: cy + 16,
      "text-anchor": "middle",
      fill: "var(--color-muted)",
      "font-family": "var(--font-num)",
      "font-size": 11
    }, `${taal.beats} matras`)
  );
}

function buildTaalChoices() {
  const host = $("taal-choices");
  for (const taal of TAALS) {
    const label = document.createElement("label");
    label.className = "taal-choice";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "taal";
    input.value = taal.id;
    input.checked = taal.id === state.taal.id;
    input.addEventListener("change", () => selectTaal(taal.id));
    const box = document.createElement("span");
    const deva = document.createElement("span");
    deva.className = "taal-deva";
    deva.setAttribute("lang", "hi");
    deva.textContent = taal.devanagari;
    const name = document.createElement("span");
    name.className = "taal-name";
    name.textContent = `${taal.name} (${taal.beats})`;
    box.append(deva, name);
    label.append(input, box);
    host.append(label);
  }
}

function selectTaal(id) {
  state.taal = getTaal(id);
  buildLamps();
  updateTaalMeta();
  if (state.playing) {
    scheduler.stop();
    scheduler.start(state.taal, state.bpm, onBeatVisual);
  }
}

function buildLamps() {
  const host = $("beat-lamps");
  host.replaceChildren();
  lampEls.length = 0;
  for (let beat = 0; beat < state.taal.beats; beat += 1) {
    const lamp = document.createElement("li");
    lamp.className = "lamp";
    if (state.taal.taali.includes(beat)) lamp.dataset.mark = "taali";
    if (state.taal.khali.includes(beat)) lamp.dataset.mark = "khali";
    if (beat === 0) lamp.dataset.sam = "true";
    host.append(lamp);
    lampEls.push(lamp);
  }

  const vibhagStarts = new Set();
  let acc = 0;
  for (const vLen of state.taal.vibhags) {
    vibhagStarts.add(acc);
    acc += vLen;
  }

  const theka = $("theka-line");
  theka.replaceChildren();
  thekaEls.length = 0;
  for (let beat = 0; beat < state.taal.beats; beat += 1) {
    const bol = getBol(state.taal.theka[beat]);
    const span = document.createElement("span");
    span.className = "beat";
    if (state.taal.khali.includes(beat)) span.dataset.khali = "true";
    if (vibhagStarts.has(beat)) span.dataset.vibhagStart = "true";
    if (beat === 0) span.dataset.sam = "true";

    const deva = document.createElement("span");
    deva.textContent = bol ? bol.devanagari : "?";
    const roman = document.createElement("span");
    roman.className = "beat-roman";
    roman.textContent = `${beat + 1} ${bol ? bol.name : ""}`;
    span.append(deva, roman);
    theka.append(span);
    thekaEls.push(span);
  }

  buildAvartanWheel(state.taal);
  $("out-beats").value = String(state.taal.beats);
  $("out-beat").value = "1";
}

function updateTaalMeta() {
  const taal = state.taal;
  const claps = taal.taali.map((b) => b + 1).join(", ");
  const khali = taal.khali.map((b) => b + 1).join(", ");
  const vibhagStr = taal.vibhags.join(" + ");
  const khaliText = khali ? ` Khali falls on matra ${khali}.` : "";
  $("taal-meta").textContent = `${taal.name} (${taal.devanagari}), ${taal.beats} matras (${vibhagStr}). Taali claps on ${claps}.${khaliText} ${taal.note}`;
}

function highlightWheelBeat(activeBeat) {
  const taal = state.taal;
  for (const [i, dot] of wheelNodes.entries()) {
    const isNow = i === activeBeat;
    const isSamBeat = i === 0;
    const isTaaliBeat = taal.taali.includes(i);
    if (isNow) {
      dot.setAttribute("r", "7.5");
      dot.setAttribute("fill", "var(--color-lamp)");
      dot.setAttribute("stroke", "var(--color-brass-bright)");
    } else {
      const isKhaliBeat = taal.khali.includes(i);
      dot.setAttribute("r", isSamBeat ? "6.2" : isTaaliBeat ? "4.8" : "3.6");
      dot.setAttribute(
        "fill",
        isSamBeat
          ? "var(--color-vermilion)"
          : isTaaliBeat
            ? "var(--color-brass)"
            : isKhaliBeat
              ? "var(--color-curtain)"
              : "var(--color-line)"
      );
      dot.setAttribute(
        "stroke",
        isSamBeat
          ? "var(--color-brass-bright)"
          : isKhaliBeat
            ? "var(--color-muted)"
            : "var(--color-curtain)"
      );
    }
  }
}

function onBeatVisual(visual) {
  const generation = state.loopGeneration;
  const taal = state.taal;
  window.requestAnimationFrame(() => {
    if (!state.playing || generation !== state.loopGeneration || taal !== state.taal) return;
    for (const [i, lamp] of lampEls.entries()) lamp.classList.toggle("is-now", i === visual.beat);
    for (const [i, span] of thekaEls.entries()) span.classList.toggle("is-now", i === visual.beat);
    highlightWheelBeat(visual.beat);
    $("out-beat").value = String(visual.beat + 1);
  });
}

function startLoop() {
  if (state.recording) toggleRecording();
  cancelResponse();
  stopReplay();
  state.loopWanted = true;
  state.playing = true;
  scheduler.start(state.taal, state.bpm, onBeatVisual);
  $("btn-play").setAttribute("aria-pressed", "true");
  $("btn-play").textContent = "Stop the loop";
  $("beat-lamps").classList.remove("is-idle");
  srStatus(`Playing ${state.taal.name} at ${state.bpm} beats per minute.`);
}

function stopLoop() {
  state.loopWanted = false;
  state.loopGeneration += 1;
  state.playing = false;
  scheduler.stop();
  engine.panic();
  $("btn-play").setAttribute("aria-pressed", "false");
  $("btn-play").textContent = "Play the loop";
  $("beat-lamps").classList.add("is-idle");
  for (const lamp of lampEls) lamp.classList.remove("is-now");
  for (const span of thekaEls) span.classList.remove("is-now");
  highlightWheelBeat(-1);
  $("out-beat").value = "1";
  srStatus("The loop is stopped.");
}

async function toggleLoop() {
  state.loopWanted = !state.loopWanted;
  if (!state.loopWanted) {
    stopLoop();
    return;
  }
  const generation = ++state.loopGeneration;
  const ok = await ensureAudio();
  if (ok && state.loopWanted && generation === state.loopGeneration) startLoop();
  else if (!ok) state.loopWanted = false;
}

function bindTaalPlayer() {
  $("btn-play").addEventListener("click", toggleLoop);
  $("ctl-bpm").addEventListener("input", () => {
    state.bpm = parseFloat($("ctl-bpm").value);
    $("out-bpm").value = `${state.bpm} bpm`;
    if (state.playing) scheduler.setTempo(state.bpm);
  });
  $("out-bpm").value = `${state.bpm} bpm`;
}

/* The learner path */

const chips = [];
const lessonDone = new Set();

function buildLessonList() {
  const host = $("lesson-list");
  for (const lesson of LESSONS) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lesson-item";
    btn.dataset.lesson = lesson.id;
    btn.addEventListener("click", () => selectLesson(lesson.id));
    const no = document.createElement("span");
    no.className = "lesson-no num";
    no.textContent = String(lesson.number).padStart(2, "0");
    const title = document.createElement("span");
    title.className = "lesson-item-title";
    title.textContent = lesson.title;
    const mark = document.createElement("span");
    mark.className = "lesson-state";
    btn.append(no, title, mark);
    li.append(btn);
    host.append(li);
  }
}

function selectLesson(id) {
  const lesson = getLesson(id);
  if (!lesson) return;
  cancelResponse();
  state.lesson = lesson;
  state.lessonPhase = "idle";
  state.attempt = [];
  for (const btn of document.querySelectorAll(".lesson-item")) {
    btn.setAttribute("aria-current", String(btn.dataset.lesson === id));
  }
  $("lesson-title").textContent = `${lesson.number}. ${lesson.title}`;
  $("lesson-blurb").textContent = lesson.blurb;
  const host = $("phrase-line");
  host.replaceChildren();
  chips.length = 0;
  lesson.phrase.forEach((bolId) => {
    const bol = getBol(bolId);
    const chip = document.createElement("span");
    chip.className = "chip";
    const deva = document.createElement("span");
    deva.className = "chip-deva";
    deva.setAttribute("lang", "hi");
    deva.textContent = bol ? bol.devanagari : "?";
    const name = document.createElement("span");
    name.className = "chip-name";
    name.textContent = bol ? bol.name : bolId;
    chip.append(deva, name);
    host.append(chip);
    chips.push(chip);
  });
  $("lesson-status").textContent = "Press \u201CPlay the call\u201D, listen, then answer on the keyboard.";
  $("verdict-row").replaceChildren();
  $("score-readout").hidden = true;
  $("btn-grade").disabled = true;
}

function scheduleVisual(delayMs, fn) {
  lessonTimers.schedule(delayMs, fn);
}

function cancelResponse() {
  state.lessonGeneration += 1;
  lessonTimers.cancelAll();
  if (state.attemptTimer) window.clearTimeout(state.attemptTimer);
  state.attemptTimer = null;
  if (state.lessonPhase === "listening" || state.lessonPhase === "responding") engine.panic();
  state.lessonPhase = "idle";
  $("btn-grade").disabled = true;
}

async function playCall() {
  if (state.recording) toggleRecording();
  stopLoop();
  stopReplay();
  cancelResponse();
  const generation = state.lessonGeneration;
  const lesson = state.lesson;
  const ok = await ensureAudio();
  if (!ok || !state.audioReady || generation !== state.lessonGeneration || lesson !== state.lesson) return;
  state.lessonPhase = "listening";
  state.attempt = [];
  $("btn-grade").disabled = true;
  $("lesson-status").textContent = "Listen.";
  srStatus(`${lesson.title}. Listen to the call.`);
  for (const chip of chips) {
    chip.removeAttribute("data-verdict");
    const old = chip.querySelector(".chip-verdict");
    if (old) old.remove();
  }
  const plan = practicePlan(lesson);
  const base = engine.now();
  for (const click of plan.countIn) {
    engine.trigger(click.index === 0 ? "kat" : "te", base + click.timeMs / 1000, 0.55);
  }
  scheduleVisual(250, () => $("lesson-status").textContent = "Listen. The count in starts now.");
  plan.call.forEach(({ bolId, timeMs }) => {
    engine.trigger(bolId, base + timeMs / 1000, 0.9);
    scheduleVisual(timeMs, () => {
      $("lesson-status").textContent = `The call plays ${getBol(bolId)?.name ?? bolId}.`;
    });
  });
  scheduleVisual(plan.responseStartMs, () => {
    state.lessonPhase = "responding";
    state.lessonRecStart = performance.now();
    $("lesson-status").textContent = `Your turn. Tap the phrase back on the keyboard.`;
    $("btn-grade").disabled = false;
    srStatus("Your turn. Tap the phrase back.");
    state.attemptTimer = window.setTimeout(() => {
      if (state.lessonPhase === "responding") gradeNow();
    }, plan.responseDurationMs);
  });
}

function capture(bolId) {
  if (state.lessonPhase === "responding") {
    if (state.attempt.length >= 2048) { gradeNow(); return; }
    state.attempt.push({ bolId, timeMs: Math.round(performance.now() - state.lessonRecStart) });
    $("lesson-status").textContent = `${state.attempt.length} of ${state.lesson.phrase.length} tapped.`;
  }
  if (state.recording) {
    const timeMs = Math.round(performance.now() - state.recStart);
    if (timeMs >= 300000 || state.events.length >= 2048) toggleRecording();
    else state.events.push({ bolId, timeMs });
  }
}

function gradeNow() {
  if (state.lessonPhase !== "responding") return;
  cancelResponse();
  state.lessonPhase = "graded";
  $("btn-grade").disabled = true;
  const lesson = state.lesson;
  const result = scoreResponse(lesson, state.attempt);
  result.results.forEach((r) => {
    const chip = chips[r.index];
    if (!chip) return;
    chip.dataset.verdict = r.verdict;
    const tag = document.createElement("span");
    tag.className = "chip-verdict";
    const words = { perfect: "perfect", good: "good", wrongStroke: "wrong stroke", miss: "missed" };
    tag.textContent = words[r.verdict] ?? r.verdict;
    chip.append(tag);
  });
  $("out-score").value = String(result.score);
  $("score-readout").hidden = false;
  const parts = [];
  if (result.perfect) parts.push(`${result.perfect} perfect`);
  if (result.good) parts.push(`${result.good} close`);
  if (result.wrong) parts.push(`${result.wrong} wrong stroke`);
  if (result.missed) parts.push(`${result.missed} missed`);
  $("lesson-status").textContent = `${parts.join(", ") || "Nothing tapped"}. Tolerance was ${result.toleranceMs} ms.`;
  srStatus(`Score ${result.score} of 100. ${parts.join(", ")}.`);
  if (result.score >= 80) {
    lessonDone.add(lesson.id);
    const btn = document.querySelector(`.lesson-item[data-lesson="${lesson.id}"] .lesson-state`);
    if (btn) btn.textContent = "done";
  }
}

function bindLessons() {
  $("btn-call").addEventListener("click", playCall);
  $("btn-again").addEventListener("click", playCall);
  $("btn-grade").addEventListener("click", gradeNow);
}

/* The recorder */

function recorderBpm() {
  return state.recBpm;
}

function toggleRecording() {
  if (!state.recording) {
    const lessonWasActive = state.lessonPhase === "listening" || state.lessonPhase === "responding";
    cancelResponse();
    stopLoop();
    stopReplay();
    if (lessonWasActive) $("lesson-status").textContent = "Lesson stopped for recording. Play the call to begin again.";
    state.recording = true;
    state.recStart = performance.now();
    state.recBpm = state.bpm;
    state.recTimer = window.setTimeout(() => { if (state.recording) toggleRecording(); }, 300000);
    state.events = [];
    $("btn-record").setAttribute("aria-pressed", "true");
    $("btn-record").textContent = "Stop";
    $("btn-recplay").disabled = true;
    $("btn-recclear").disabled = true;
    $("notation-empty").hidden = false;
    $("notation-empty").textContent = "Recording. Play strokes on the keyboard, then press Stop.";
    $("notation-cells").hidden = true;
    srStatus("Recording.");
  } else {
    state.recording = false;
    window.clearTimeout(state.recTimer);
    state.recTimer = null;
    $("btn-record").setAttribute("aria-pressed", "false");
    $("btn-record").textContent = "Record";
    state.events = dedupeEvents(state.events);
    if (state.events.length === 0) {
      $("notation-empty").hidden = false;
      $("notation-empty").textContent = "Nothing was captured. Record and play a few strokes.";
    } else {
      $("notation-empty").hidden = true;
      renderNotation();
      $("btn-recplay").disabled = false;
      $("btn-recclear").disabled = false;
      srStatus(`Stopped. ${state.events.length} strokes captured.`);
    }
  }
}

function renderNotation() {
  const bpm = recorderBpm();
  const cols = buildColumns(state.events, bpm, 0);
  const lines = notationDevanagari(cols);
  const host = $("notation-cells");
  host.replaceChildren();
  cols.forEach((col, i) => {
    const cell = document.createElement("li");
    cell.className = "notation-cell";
    cell.dataset.column = String(i);
    const label = document.createElement("span");
    label.className = "cell-beats";
    label.textContent = String(i + 1);
    const body = document.createElement("span");
    if (col.hits.length === 0) {
      body.className = "cell-rest";
      body.textContent = "\u00B7";
      body.setAttribute("aria-label", "rest");
    } else {
      body.className = "cell-deva";
      body.setAttribute("lang", "hi");
      body.textContent = lines[i];
    }
    cell.append(label, body);
    host.append(cell);
  });
  host.hidden = false;
}

async function replayTake() {
  stopLoop();
  cancelResponse();
  stopReplay();
  const generation = state.replayGeneration;
  const captured = [...state.events];
  const ok = await ensureAudio();
  if (!ok || captured.length === 0 || generation !== state.replayGeneration) return;
  const beat = 60000 / recorderBpm();
  const cells = $("notation-cells").children;
  state.replayOwnsAudio = true;
  replayPlayer.start(captured, (ev) => {
    // Light the notation cell the hit landed in, not its order in the take.
    const column = Math.max(0, Math.floor(ev.timeMs / beat));
    const cell = cells[Math.min(column, cells.length - 1)];
    if (cell) {
      cell.classList.add("is-playing");
      replayTimers.schedule(220, () => cell.classList.remove("is-playing"));
    }
  });
  srStatus("Replaying your take.");
}

function stopReplay() {
  state.replayGeneration += 1;
  replayTimers.cancelAll();
  replayPlayer.stop();
  if (state.replayOwnsAudio) engine.panic();
  state.replayOwnsAudio = false;
  for (const cell of $("notation-cells").children) cell.classList.remove("is-playing");
}

function clearTake() {
  stopReplay();
  state.events = [];
  $("notation-cells").hidden = true;
  $("notation-cells").replaceChildren();
  $("notation-empty").hidden = false;
  $("notation-empty").textContent = "Nothing captured yet. Record, play a few strokes, then stop.";
  $("btn-recplay").disabled = true;
  $("btn-recclear").disabled = true;
}

function bindRecorder() {
  $("btn-record").addEventListener("click", toggleRecording);
  $("btn-recplay").addEventListener("click", replayTake);
  $("btn-recclear").addEventListener("click", clearTake);
}

/* The tihai and microtiming lab */

const labRuntime = { state: null, mod: null };
const labRadios = [];
const JUDGE_SCENARIO = Object.freeze({
  taal: "teentaal",
  bpm: 120,
  laykari: 2,
  dam: 3,
  avartans: 1,
  profile: "jitter-band"
});
let judgeDemoPending = false;

const PALLA_COLORS = ["var(--color-brass)", "var(--color-brass-bright)", "var(--color-lamp)"];
const VERDICT_COLORS = {
  perfect: "var(--color-brass-bright)",
  good: "var(--color-good)",
  wrongStroke: "var(--color-wrong)",
  miss: "var(--color-miss)"
};

function labSyncControls(mod) {
  const s = labRuntime.state;
  for (const input of labRadios) input.checked = input.value === s.taal;
  $("tt-laykari").value = String(s.laykari);
  const dams = mod.solvableDams(s.taal, s.laykari, s.avartans);
  const damSelect = $("tt-dam");
  for (const opt of damSelect.querySelectorAll("option")) {
    const d = parseInt(opt.value, 10);
    const base = d === 0 ? "0, bedam" : `${d} subdivision${d > 1 ? "s" : ""}`;
    opt.textContent = dams.includes(d) ? base : `${base} (no sam landing)`;
  }
  damSelect.value = String(s.dam);
  $("tt-avartan").value = String(s.avartans);
  $("tt-bpm").value = String(s.bpm);
  $("tt-bpm-out").value = `${s.bpm} bpm`;
  $("tt-profile").value = s.profile;
}

function labBuildTaalChoices(mod) {
  const host = $("tt-taal-choices");
  labRadios.length = 0;
  for (const taal of TAALS) {
    const label = document.createElement("label");
    label.className = "taal-choice";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "tt-taal";
    input.value = taal.id;
    input.addEventListener("change", () => {
      labRuntime.state.taal = input.value;
      labRender(mod);
    });
    const box = document.createElement("span");
    const deva = document.createElement("span");
    deva.className = "taal-deva";
    deva.setAttribute("lang", "hi");
    deva.textContent = taal.devanagari;
    const name = document.createElement("span");
    name.className = "taal-name";
    name.textContent = `${taal.name} (${taal.beats})`;
    box.append(deva, name);
    label.append(input, box);
    host.append(label);
    labRadios.push(input);
  }
}

function labMetaText(mod, tihai, s) {
  const taal = getTaal(s.taal);
  if (!tihai.ok) {
    return {
      fail: true,
      text: `No exact sam landing at dam gap ${s.dam} in ${taal.name} at ${s.laykari}x: ` +
        `3P + 2*${s.dam} = ${tihai.totalSubdivisions + 1} has no integer pala. ` +
        `Solvable gaps here: ${tihai.validDams.join(", ") || "none"}.`
    };
  }
  const kindName = tihai.kind === "bedam" ? "Bedam" : "Damdar";
  return {
    fail: false,
    text: `${kindName} tihai in ${taal.name}: 3 pallas of ${tihai.palaLength} subdivisions ` +
      (tihai.dam > 0 ? `with ${tihai.dam} subdivision dam rests` : "with no rests") +
      ` across ${tihai.totalSubdivisions} subdivisions (${taal.beats} matras x ${s.laykari} laykari x ${s.avartans} avartan${s.avartans > 1 ? "s" : ""}). The third palla lands on sam.`
  };
}

function labRenderReadout(mod, tihai, s) {
  const meta = $("tt-tihai-meta");
  meta.replaceChildren();
  const info = labMetaText(mod, tihai, s);
  if (info.fail) {
    const warn = document.createElement("span");
    warn.className = "tt-fail";
    warn.textContent = info.text;
    meta.append(warn);
  } else {
    meta.textContent = info.text;
  }
  const host = $("tt-pallas");
  host.replaceChildren();
  if (!tihai.ok) return;
  tihai.pallas.forEach((palla, i) => {
    const li = document.createElement("li");
    const no = document.createElement("span");
    no.className = "palla-no";
    no.textContent = `palla ${i + 1}`;
    const deva = document.createElement("span");
    deva.className = "palla-deva";
    deva.setAttribute("lang", "hi");
    deva.textContent = palla.map((b) => getBol(b)?.devanagari ?? "?").join(" ");
    const roman = document.createElement("span");
    roman.className = "palla-roman";
    roman.textContent = palla.join(" ");
    li.append(no, deva, roman);
    host.append(li);
    if (tihai.dam > 0 && i < 2) {
      const rest = document.createElement("li");
      rest.className = "tt-rest";
      const restText = document.createElement("span");
      restText.className = "palla-roman";
      restText.textContent = `dam rest, ${tihai.dam} subdivision${tihai.dam > 1 ? "s" : ""} of silence`;
      rest.append(restText);
      host.append(rest);
    }
  });
}

function labPolar(cx, cy, r, theta) {
  return [cx + r * Math.cos(theta), cy + r * Math.sin(theta)];
}

function labSubAngle(subdivision, total) {
  return (subdivision / total) * Math.PI * 2 - Math.PI / 2;
}

function labArc(cx, cy, r, a0, a1) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = labPolar(cx, cy, r, a0);
  const [x1, y1] = labPolar(cx, cy, r, a1);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function labRenderRing(mod, tihai, s) {
  const svg = $("tt-ring");
  svg.replaceChildren();
  const cx = 130;
  const cy = 130;
  const rArc = 92;
  const rTick = 108;
  const total = tihai.totalSubdivisions;
  const laykari = s.laykari;
  const taal = getTaal(s.taal);

  svg.append(svgNode("circle", {
    cx, cy, r: rTick + 6, fill: "none", stroke: "var(--color-line-soft)", "stroke-width": 1
  }));

  for (let sub = 0; sub <= total; sub += 1) {
    const theta = labSubAngle(sub, total);
    const isMatra = sub % laykari === 0;
    const [x, y] = labPolar(cx, cy, rTick, theta);
    svg.append(svgNode("circle", {
      cx: x.toFixed(2), cy: y.toFixed(2),
      r: isMatra ? 2.6 : 1.4,
      fill: sub === 0 || sub === total ? "var(--color-vermilion)" : isMatra ? "var(--color-muted)" : "var(--color-line)"
    }));
  }

  if (tihai.ok) {
    for (const rest of tihai.rests) {
      const a0 = labSubAngle(rest.start, total);
      const a1 = labSubAngle(rest.start + rest.length - 1, total);
      svg.append(svgNode("path", {
        d: labArc(cx, cy, rArc, a0, a1),
        fill: "none", stroke: "var(--color-line-soft)", "stroke-width": 9, "stroke-linecap": "round"
      }));
    }
    for (let p = 0; p < 3; p += 1) {
      const start = p * (tihai.palaLength + tihai.dam);
      const end = start + tihai.palaLength - 1;
      svg.append(svgNode("path", {
        d: labArc(cx, cy, rArc, labSubAngle(start, total), labSubAngle(end, total)),
        fill: "none", stroke: PALLA_COLORS[p], "stroke-width": 9, "stroke-linecap": "round"
      }));
    }
    const [sx, sy] = labPolar(cx, cy, rTick, -Math.PI / 2);
    svg.append(svgNode("circle", {
      cx: sx.toFixed(2), cy: sy.toFixed(2), r: 7,
      fill: "var(--color-vermilion)", stroke: "var(--color-brass-bright)", "stroke-width": 1.5
    }));
    svg.append(svgNode("text", {
      x: cx, y: 14, "text-anchor": "middle", fill: "var(--color-vermilion)",
      "font-family": "var(--font-num)", "font-size": 10
    }, "sam"));
    svg.append(
      svgNode("text", {
        x: cx, y: cy - 4, "text-anchor": "middle", fill: "var(--color-brass-bright)",
        "font-family": "var(--font-deva)", "font-size": 19
      }, taal.devanagari),
      svgNode("text", {
        x: cx, y: cy + 16, "text-anchor": "middle", fill: "var(--color-muted)",
        "font-family": "var(--font-num)", "font-size": 11
      }, `3 x ${tihai.palaLength} + dam ${tihai.dam}`)
    );
  } else {
    svg.append(
      svgNode("text", {
        x: cx, y: cy - 4, "text-anchor": "middle", fill: "var(--color-wrong)",
        "font-family": "var(--font-num)", "font-size": 12
      }, "no exact landing"),
      svgNode("text", {
        x: cx, y: cy + 14, "text-anchor": "middle", fill: "var(--color-muted)",
        "font-family": "var(--font-num)", "font-size": 10
      }, `gaps ${tihai.validDams.join(" ")}`)
    );
  }
}

function labRenderCompare(mod, cmp) {
  const tbody = $("tt-compare");
  tbody.replaceChildren();
  const fmt = (v) => String(Number(v.toFixed(2)));
  for (const p of cmp.profiles) {
    const tr = document.createElement("tr");
    tr.dataset.active = String(p.profile === labRuntime.state.profile);
    const cells = [
      p.name, fmt(p.meanOffsetMs), fmt(p.rmsMs),
      String(p.perfect), String(p.good), String(p.wrongStroke), String(p.miss), `${p.accuracy}%`
    ];
    cells.forEach((text, i) => {
      const td = document.createElement(i === 0 ? "th" : "td");
      if (i === 0) td.scope = "row";
      td.textContent = text;
      tr.append(td);
    });
    tbody.append(tr);
  }
}

function labRenderStrip(mod, cmp) {
  const svg = $("tt-strip");
  svg.replaceChildren();
  const row = cmp.profiles.find((p) => p.profile === labRuntime.state.profile) ?? cmp.profiles[0];
  const tol = cmp.toleranceMs;
  const x0 = 48;
  const x1 = 706;
  const w = x1 - x0;
  const yc = 78;
  const band = 52;

  svg.append(
    svgNode("rect", { x: x0, y: yc - band, width: w, height: band * 2, fill: "var(--color-board)", stroke: "var(--color-line-soft)", "stroke-width": 1 }),
    svgNode("rect", { x: x0, y: yc - band * 0.35, width: w, height: band * 0.7, fill: "var(--color-board-lit)", stroke: "none" }),
    svgNode("line", { x1: x0, y1: yc, x2: x1, y2: yc, stroke: "var(--color-line)", "stroke-width": 1 }),
    svgNode("line", { x1: x0, y1: yc - band, x2: x1, y2: yc - band, stroke: "var(--color-line)", "stroke-width": 1, "stroke-dasharray": "3 3" }),
    svgNode("line", { x1: x0, y1: yc + band, x2: x1, y2: yc + band, stroke: "var(--color-line)", "stroke-width": 1, "stroke-dasharray": "3 3" }),
    svgNode("text", { x: 4, y: yc - band + 12, fill: "var(--color-faint)", "font-family": "var(--font-num)", "font-size": 10 }, `+${tol}`),
    svgNode("text", { x: 4, y: yc + 4, fill: "var(--color-faint)", "font-family": "var(--font-num)", "font-size": 10 }, "0 ms"),
    svgNode("text", { x: 4, y: yc + band + 12, fill: "var(--color-faint)", "font-family": "var(--font-num)", "font-size": 10 }, `-${tol}`)
  );

  const results = row.results;
  const n = results.length;
  results.forEach((r, i) => {
    const x = n === 1 ? x0 + w / 2 : x0 + (i / (n - 1)) * w;
    let y = yc + band + 14;
    let r0 = 3.6;
    if (r.offsetMs !== null) {
      const clamped = Math.max(-tol, Math.min(tol, r.offsetMs));
      y = yc - (clamped / tol) * band;
    }
    if (r.landsSam) r0 = 6;
    const pt = svgNode("circle", {
      cx: x.toFixed(2), cy: y.toFixed(2), r: r0,
      fill: r.verdict === "miss" ? "var(--color-curtain)" : VERDICT_COLORS[r.verdict] || "var(--color-line)",
      stroke: VERDICT_COLORS[r.verdict] || "var(--color-line)",
      "stroke-width": r.verdict === "miss" ? 1.5 : 0.5,
      class: "tt-matra-point",
      tabindex: "0",
      role: "img"
    });
    const label = `stroke ${i + 1}, matra ${r.matra}, ${r.bolId}: ${r.offsetMs === null ? "missed" : `${r.offsetMs} ms, ${r.verdict}`}`;
    pt.setAttribute("aria-label", label);
    pt.append(svgNode("title", {}, label));
    svg.append(pt);
  });

  $("tt-strip-note").textContent =
    `Per stroke offsets for ${row.name.toLowerCase()} against the ${cmp.basis} grid. ` +
    `Dashed lines mark the +- ${tol} ms tolerance, the lit band the +- ${Math.floor(tol * 0.35)} ms perfect zone. ` +
    `Missed strokes sit hollow below the band.`;
}

function labPushHash(mod) {
  try {
    const enc = mod.encodeHash(labRuntime.state);
    if (globalThis.history && typeof globalThis.history.replaceState === "function") {
      globalThis.history.replaceState(null, "", enc);
    }
  } catch {
    // A stale share link never breaks the lab itself.
  }
}

function labRender(mod) {
  labSyncControls(mod);
  const s = labRuntime.state;
  const tihai = mod.solveTihai(s.taal, s.laykari, s.avartans, s.dam);
  labRenderReadout(mod, tihai, s);
  labRenderRing(mod, tihai, s);
  const cmp = mod.compareProfiles(s);
  labRenderCompare(mod, cmp);
  labRenderStrip(mod, cmp);
  const brief = mod.auditBrief(s);
  $("tt-digest").value = brief.digest;
  labPushHash(mod);
}

function labDownload(name, text, type) {
  try {
    if (typeof Blob === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
      $("tt-verify-out").textContent = "This browser cannot create download files.";
      return;
    }
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    $("tt-verify-out").textContent = `Saved ${name} with the audit fingerprint inside.`;
  } catch {
    $("tt-verify-out").textContent = "The export could not be saved in this browser.";
  }
}

function labVerifyDemo(mod) {
  const brief = mod.auditBrief(labRuntime.state);
  const tampered = JSON.parse(brief.json);
  tampered.profiles[0].accuracy = (tampered.profiles[0].accuracy + 37) % 101;
  const good = mod.verifyBrief(brief.payload);
  const bad = mod.verifyBrief(tampered);
  $("tt-verify-out").textContent = good.ok && !bad.ok
    ? `Intact audit verifies. Flipping one accuracy field recomputes ${bad.actual.slice(0, 12)}..., so the edit is caught.`
    : `Verification reported intact=${good.ok}, tampered=${bad.ok}.`;
  srStatus("Tamper check done. The edited copy fails verification.");
}

async function labShareLink(mod) {
  const enc = mod.encodeHash(labRuntime.state);
  const link = `${globalThis.location ? `${globalThis.location.origin}${globalThis.location.pathname}` : "."}${enc}`;
  try {
    if (globalThis.navigator && globalThis.navigator.clipboard && typeof globalThis.navigator.clipboard.writeText === "function") {
      await globalThis.navigator.clipboard.writeText(link);
      $("tt-verify-out").textContent = "Share link copied to the clipboard.";
    } else {
      $("tt-verify-out").textContent = link;
    }
    srStatus("Share link ready.");
  } catch {
    $("tt-verify-out").textContent = link;
  }
}

function labRunSelfTests(mod) {
  const { total, passed, results } = mod.runSelfTests();
  const host = $("tt-tests");
  host.replaceChildren();
  for (const r of results) {
    const li = document.createElement("li");
    li.dataset.ok = String(r.ok);
    const mark = document.createElement("span");
    mark.className = "tt-test-mark";
    mark.textContent = r.ok ? "pass" : "FAIL";
    const name = document.createElement("span");
    name.className = "tt-test-name";
    name.textContent = r.name;
    const detail = document.createElement("span");
    detail.className = "tt-test-detail";
    detail.textContent = r.detail;
    li.append(mark, name, detail);
    host.append(li);
  }
  $("tt-tests-out").textContent = `${passed} of ${total} passing`;
  srStatus(`${passed} of ${total} lab self tests passing.`);
}

function judgeWrite(id, text) {
  const el = $(id);
  if (el) el.textContent = text;
}

function judgeFmt(value) {
  return String(Number(Number(value).toFixed(2)));
}

function syncMainTaalForDemo(scenario) {
  state.bpm = scenario.bpm;
  const ctl = $("ctl-bpm");
  const out = $("out-bpm");
  if (ctl) ctl.value = String(scenario.bpm);
  if (out) out.value = `${scenario.bpm} bpm`;
  const choices = $("taal-choices");
  if (choices) for (const input of choices.querySelectorAll("input")) input.checked = input.value === scenario.taal;
  selectTaal(scenario.taal);
}

function runJudgeDemo() {
  const mod = labRuntime.mod;
  const proof = $("judge-proof");
  if (!mod) {
    judgeDemoPending = true;
    judgeWrite("judge-proof-summary", "The tihai engine is loading. The demo will recompute as soon as the local module is ready.");
    return;
  }
  const scenario = mod.normalizeState(JUDGE_SCENARIO);
  if (!scenario) {
    judgeWrite("judge-verdict", "REVIEW: the built-in showcase state failed validation");
    if (proof) proof.dataset.verdict = "review";
    return;
  }
  judgeDemoPending = false;
  labRuntime.state = { ...scenario };
  labRender(mod);
  syncMainTaalForDemo(scenario);

  const taal = getTaal(scenario.taal);
  const tihai = mod.solveTihai(scenario.taal, scenario.laykari, scenario.avartans, scenario.dam);
  const cmp = mod.compareProfiles(scenario);
  const brief = mod.auditBrief(scenario);
  const verification = mod.verifyBrief(brief.payload);
  const active = cmp.profiles.find((p) => p.profile === scenario.profile) || cmp.profiles[0];
  const ideal = cmp.profiles.find((p) => p.profile === "metronomic-ideal") || null;
  const last = tihai.strokes.length ? tihai.strokes[tihai.strokes.length - 1] : null;
  const exactSam = !!(tihai.ok && last && last.landsSam === true);
  const idealControl = !!(ideal && ideal.accuracy === 100 && ideal.meanOffsetMs === 0 && ideal.rmsMs === 0);
  const timingContrast = !!(active && ideal && active.accuracy < ideal.accuracy);
  const pass = exactSam && idealControl && timingContrast && verification.ok;

  judgeWrite("judge-tihai", exactSam
    ? `3 x ${tihai.palaLength} subdivisions, dam ${tihai.dam}; final stroke lands on sam`
    : "No exact sam landing for this state");
  judgeWrite("judge-grid", `${taal.name}: ${taal.beats} matras x ${scenario.laykari} laykari x ${scenario.avartans} avartan, ${tihai.totalSubdivisions} subdivisions at ${scenario.bpm} bpm`);
  judgeWrite("judge-timing", active
    ? `${active.name}: ${active.accuracy}% accuracy, mean ${judgeFmt(active.meanOffsetMs)} ms, RMS ${judgeFmt(active.rmsMs)} ms; ${active.perfect} perfect, ${active.good} good, ${active.wrongStroke} wrong, ${active.miss} miss; ideal control ${ideal ? ideal.accuracy : 0}%`
    : "No timing profile row computed");
  judgeWrite("judge-integrity", `SHA-256 ${brief.digest.slice(0, 16)}...; verification ${verification.ok ? "passed" : "failed"}`);
  judgeWrite("judge-verdict", pass
    ? "PASS: exact sam landing, perfect control, jitter detection, and verified audit"
    : "REVIEW: at least one computed proof check needs attention");
  judgeWrite("judge-proof-summary", `${taal.name} dugun stress case computed ${tihai.totalSubdivisions} subdivisions. The solver lands the third palla on sam, the ideal control scores ${ideal ? ideal.accuracy : 0}%, and ${active.name} scores ${active.accuracy}% through the same millisecond scorer.`);
  if (proof) proof.dataset.verdict = pass ? "pass" : "review";
  srStatus(`Judge demo complete. ${pass ? "Proof checks pass" : "Proof checks need review"}.`);
}

function bindJudgeDemo() {
  const btn = $("btn-judge-demo");
  if (btn) btn.addEventListener("click", runJudgeDemo);
}

function bootLab(mod) {
  labRuntime.mod = mod;
  const fromHash = mod.decodeHash(globalThis.location ? globalThis.location.hash : "");
  labRuntime.state = fromHash || { ...mod.DEFAULT_STATE };
  labBuildTaalChoices(mod);

  $("tt-laykari").addEventListener("change", () => {
    labRuntime.state.laykari = parseInt($("tt-laykari").value, 10);
    labRender(mod);
  });
  $("tt-dam").addEventListener("change", () => {
    labRuntime.state.dam = parseInt($("tt-dam").value, 10);
    labRender(mod);
  });
  $("tt-avartan").addEventListener("change", () => {
    labRuntime.state.avartans = parseInt($("tt-avartan").value, 10);
    labRender(mod);
  });
  $("tt-profile").addEventListener("change", () => {
    labRuntime.state.profile = $("tt-profile").value;
    labRender(mod);
  });
  $("tt-bpm").addEventListener("input", () => {
    labRuntime.state.bpm = parseInt($("tt-bpm").value, 10);
    labRender(mod);
  });
  $("tt-exp-json").addEventListener("click", () => {
    const brief = mod.auditBrief(labRuntime.state);
    labDownload("taaltrainer-tihai-audit.json", brief.json, "application/json");
  });
  $("tt-exp-csv").addEventListener("click", () => {
    const brief = mod.auditBrief(labRuntime.state);
    labDownload("taaltrainer-tihai-audit.csv", brief.csv, "text/csv");
  });
  $("tt-exp-md").addEventListener("click", () => {
    const brief = mod.auditBrief(labRuntime.state);
    labDownload("taaltrainer-tihai-audit.md", brief.markdown, "text/markdown");
  });
  $("tt-share").addEventListener("click", () => { labShareLink(mod); });
  $("tt-verify").addEventListener("click", () => labVerifyDemo(mod));
  $("tt-selftest").addEventListener("click", () => labRunSelfTests(mod));

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("hashchange", () => {
      const next = mod.decodeHash(globalThis.location ? globalThis.location.hash : "");
      if (next) {
        labRuntime.state = next;
        labRender(mod);
      }
    });
  }

  labRender(mod);
  if (judgeDemoPending) runJudgeDemo();
}

async function initTihaiLab() {
  const section = $("lab");
  if (!section) return;
  let mod;
  try {
    mod = await import("./engine/tihai-lab.js");
  } catch {
    section.hidden = true;
    return;
  }
  try {
    bootLab(mod);
    section.hidden = false;
  } catch {
    section.hidden = true;
  }
}

/* Boot */

buildKeyboard();
bindKeysToggle();
bindRack();
buildTaalChoices();
buildLamps();
updateTaalMeta();
bindTaalPlayer();
buildLessonList();
bindLessons();
bindRecorder();
bindJudgeDemo();
selectLesson("l01");
selectTaal("teentaal");
initTihaiLab();
$("beat-lamps").classList.add("is-idle");
audioStatus("Sound is off until your first key press.");

window.addEventListener("pagehide", () => {
  if (state.recording) toggleRecording();
  stopLoop();
  cancelResponse();
  stopReplay();
});
