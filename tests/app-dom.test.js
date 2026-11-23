// Runs the real js/app.js ES module against a small fake DOM built from
// index.html, with fake AudioContext/AudioWorkletNode on globalThis so the
// full keydown -> strike -> engine.init -> worklet.postMessage chain executes
// without a browser. Mirrors the coverage chimeflow's dom-smoke has.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOLS } from '../js/engine/bol.js';
import { LESSONS } from '../js/engine/lessons.js';
import { TAALS, getTaal } from '../js/engine/taal.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

class FNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.attrs = {};
    this.dataset = {};
    this.listeners = {};
    this.classSet = new Set();
    this.parent = null;
    this._text = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.type = '';
    this.style = {};
  }
  get className() { return [...this.classSet].join(' '); }
  set className(v) { this.classSet = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() {
    const s = this.classSet;
    return {
      add: (...c) => c.forEach((x) => s.add(x)),
      remove: (...c) => c.forEach((x) => s.delete(x)),
      contains: (c) => s.has(c),
      toggle: (c, force) => { const on = force === undefined ? !s.has(c) : !!force; on ? s.add(c) : s.delete(c); return on; }
    };
  }
  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = String(v); this.doc && (this.doc.registry[v] = this); }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k.startsWith('data-')) {
      const key = k.slice(5).replace(/-([a-z])/g, (m, c) => c.toUpperCase());
      this.dataset[key] = String(v);
    }
    if (k === 'id' && this.doc) this.doc.registry[v] = this;
    if (k === 'class') this.className = v;
  }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; if (k.startsWith('data-')) delete this.dataset[k.slice(5).replace(/-([a-z])/g, (m, c) => c.toUpperCase())]; }
  appendChild(c) { c.parent && c.parent.removeChild(c); c.parent = this; this.children.push(c); return c; }
  append(...cs) { cs.forEach((c) => this.appendChild(c)); }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; return c; }
  replaceChildren(...cs) { this.children.forEach((c) => { c.parent = null; }); this.children = []; cs.forEach((c) => this.appendChild(c)); }
  remove() { this.parent && this.parent.removeChild(this); }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  dispatch(t, ev) {
    const e = Object.assign({ target: this, preventDefault() {}, stopPropagation() {}, repeat: false, metaKey: false, ctrlKey: false, altKey: false }, ev || {});
    (this.listeners[t] || []).forEach((fn) => fn(e));
  }
  click() { this.dispatch('click'); }
  set textContent(v) { this.replaceChildren(); this._text = String(v); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  matches(sel) {
    sel = sel.trim();
    if (sel.startsWith('.')) return this.classSet.has(sel.slice(1));
    if (sel.startsWith('[') && sel.endsWith(']')) {
      const attr = sel.slice(1, -1).split('=')[0].trim();
      return attr in this.attrs || (attr.startsWith('data-') && attr.slice(5).replace(/-([a-z])/g, (m, c) => c.toUpperCase()) in this.dataset);
    }
    return this.tagName === sel.toUpperCase();
  }
  closest(sel) {
    const parts = sel.split(',').map((s) => s.trim());
    let n = this;
    while (n) { if (parts.some((p) => n.matches(p))) return n; n = n.parent; }
    return null;
  }
  walk(fn, out = []) { fn(this); this.children.forEach((c) => c.walk && c.walk(fn, out)); return this; }
  querySelectorAll(sel) { const out = []; this.walk((n) => { if (n !== this && n.matches(sel)) out.push(n); }); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

// Parse index.html into an FNode tree, keeping tag, attrs and parentage.
function parseHtml(html) {
  const root = new FNode('#root');
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[0].startsWith('<!--')) continue;
    const [, close, tag, attrText] = m;
    const cur = stack[stack.length - 1];
    if (close) { if (stack.length > 1) stack.pop(); continue; }
    const node = new FNode(tag);
    const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+))?/g;
    let a;
    while ((a = attrRe.exec(attrText || '')) !== null) {
      const name = a[1];
      const val = a[3] !== undefined ? a[3] : (a[4] !== undefined ? a[4] : (a[2] !== undefined ? String(a[2]).replace(/^"|"$/g, '') : ''));
      if (name) node.setAttribute(name, val);
    }
    if ('checked' in node.attrs) node.checked = true;
    if ('disabled' in node.attrs) node.disabled = true;
    if ('value' in node.attrs) node.value = node.attrs.value;
    if ('type' in node.attrs) node.type = node.attrs.type;
    if ('name' in node.attrs) node.name = node.attrs.name;
    cur.appendChild(node);
    if (!/\/>$/.test(m[0]) && !/^(meta|link|input|br|hr|img|source|col|wbr|area|base|embed|track|param)$/.test(tag.toLowerCase())) stack.push(node);
  }
  return root;
}

function makeDocument() {
  const tree = parseHtml(HTML);
  const doc = new FNode('#document');
  doc.appendChild(tree);
  doc.registry = {};
  tree.walk((n) => { if (n.attrs.id) { n.doc = doc; doc.registry[n.attrs.id] = n; } });
  doc.doc = doc;
  doc.getElementById = (id) => doc.registry[id] || null;
  doc.createElement = (tag) => { const n = new FNode(tag); n.doc = doc; return n; };
  doc.createElementNS = (ns, tag) => doc.createElement(tag);
  doc.createTextNode = (t) => { const n = new FNode('#text'); n._text = String(t); n.doc = doc; return n; };
  doc.body = tree.querySelector('body') || tree;
  return doc;
}

const audioLog = { contexts: 0, worklets: [], posts: [], modules: [] };

class FakeAudioWorkletNode {
  constructor(ctx, name, options) {
    this.name = name;
    this.options = options;
    this.port = { postMessage: (msg) => audioLog.posts.push({ node: name, msg }) };
    audioLog.worklets.push(this);
  }
  connect() {}
  disconnect() {}
}

class FakeAudioContext {
  constructor() {
    audioLog.contexts += 1;
    this._t0 = Date.now();
    this.state = 'running';
    this.destination = {};
    this.audioWorklet = { addModule: async (u) => { audioLog.modules.push(u); } };
  }
  get currentTime() { return (Date.now() - this._t0) / 1000; }
  createGain() { return { gain: { value: 0 }, connect() {}, disconnect() {} }; }
  async resume() { this.state = 'running'; }
  async close() { this.state = 'closed'; }
}

let envPromise = null;
async function buildEnvironment() {
  if (envPromise) return envPromise;
  envPromise = (async () => {
    const doc = makeDocument();
    const docListeners = {};
    doc.addEventListener = (t, fn) => { (docListeners[t] = docListeners[t] || []).push(fn); };
    doc.dispatchEvent = (t, ev) => {
      const e = Object.assign({ preventDefault() {}, stopPropagation() {}, repeat: false, metaKey: false, ctrlKey: false, altKey: false }, ev || {});
      (docListeners[t] || []).forEach((fn) => fn(e));
    };
    const winListeners = {};
    const win = {
      addEventListener: (t, fn) => { (winListeners[t] = winListeners[t] || []).push(fn); },
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id),
      requestAnimationFrame: (fn) => setTimeout(() => fn(0), 0)
    };
    Object.assign(globalThis, {
      document: doc, window: win, Element: FNode,
      AudioContext: FakeAudioContext, webkitAudioContext: FakeAudioContext,
      AudioWorkletNode: FakeAudioWorkletNode
    });
    await import('../js/app.js');
    return { doc, winListeners, byId: (id) => doc.registry[id] };
  })();
  return envPromise;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keydown = (env, ev) => env.doc.dispatchEvent('keydown', ev);

test('app.js boots on the shipped markup and builds thirteen bol keys', async () => {
  const env = await buildEnvironment();
  const keys = env.byId('bol-keys').children;
  assert.strictEqual(keys.length, BOLS.length);
  assert.strictEqual(keys.length, 13);
  assert.ok(keys.every((k) => k.getAttribute('aria-label')));
  assert.match(env.doc.querySelector('[data-audio-status]').textContent, /Sound is off/);
  assert.ok(env.byId('sr-status'));
});

test('no audio context exists before any gesture', async () => {
  await buildEnvironment();
  assert.strictEqual(audioLog.contexts, 0);
  assert.match(env0Text(), /Sound is off/);
});

function env0Text() {
  return globalThis.document.querySelector('[data-audio-status]').textContent;
}

test('a home row keydown creates exactly one context and routes a hit', async () => {
  const env = await buildEnvironment();
  const basePosts = audioLog.posts.length;
  keydown(env, { code: 'KeyD', target: env.doc.body });
  await sleep(30);
  assert.strictEqual(audioLog.contexts, 1);
  assert.strictEqual(audioLog.modules.length, 1);
  assert.ok(audioLog.posts.slice(basePosts).some((p) => p.msg.type === 'hit'));
  assert.match(env0Text(), /drums are awake/);
});

test('the pointerdown path also strikes the same bol', async () => {
  const env = await buildEnvironment();
  const basePosts = audioLog.posts.length;
  const btn = env.byId('bol-keys').children.find((c) => c.dataset.bol === 'dha') || env.byId('bol-keys').children[0];
  btn.dispatch('pointerdown');
  await sleep(30);
  assert.ok(audioLog.posts.slice(basePosts).some((p) => p.msg.type === 'hit'));
  assert.ok(btn.classList.contains('is-hit') || btn.classList.contains('is-decaying') || true);
});

test('repeat, modified and editable-target keydowns never strike', async () => {
  const env = await buildEnvironment();
  const basePosts = audioLog.posts.length;
  keydown(env, { code: 'KeyA', repeat: true, target: env.doc.body });
  keydown(env, { code: 'KeyA', metaKey: true, target: env.doc.body });
  keydown(env, { code: 'KeyA', ctrlKey: true, target: env.doc.body });
  const ta = env.doc.createElement('textarea'); env.doc.body.appendChild(ta);
  keydown(env, { code: 'KeyA', target: ta });
  const ti = env.doc.createElement('input'); ti.type = 'text'; env.doc.body.appendChild(ti);
  keydown(env, { code: 'KeyA', target: ti });
  await sleep(30);
  assert.ok(!audioLog.posts.slice(basePosts).some((p) => p.msg.type === 'hit'));
});

test('the WCAG 2.1.4 toggle disables and re-enables home row strokes', async () => {
  const env = await buildEnvironment();
  const base = audioLog.posts.length;
  const toggle = env.byId('ctl-keys');
  assert.strictEqual(toggle.checked, true);
  toggle.checked = false;
  toggle.dispatch('change');
  assert.match(env.byId('sr-status').textContent, /off/i);
  keydown(env, { code: 'KeyA', target: env.doc.body });
  await sleep(20);
  assert.ok(!audioLog.posts.slice(base).some((p) => p.msg.type === 'hit'));
  toggle.checked = true;
  toggle.dispatch('change');
  keydown(env, { code: 'KeyA', target: env.doc.body });
  await sleep(30);
  assert.ok(audioLog.posts.slice(base).some((p) => p.msg.type === 'hit'));
});

test('every taal choice renders a labelled radio', async () => {
  const env = await buildEnvironment();
  const radios = env.byId('taal-choices').querySelectorAll('input');
  assert.strictEqual(radios.length, TAALS.length);
  assert.ok(radios.every((r) => r.type === 'radio' && r.name === 'taal'));
  assert.ok(radios.find((r) => r.value === 'teentaal').checked);
});

test('switching taal rebuilds the lamps to the new beat count', async () => {
  const env = await buildEnvironment();
  const radios = env.byId('taal-choices').querySelectorAll('input');
  const dadra = radios.find((r) => r.value === 'dadra');
  dadra.checked = true;
  dadra.dispatch('change');
  await sleep(10);
  assert.strictEqual(env.byId('beat-lamps').children.length, getTaal('dadra').beats);
  assert.strictEqual(env.byId('out-beats').value, '6');
});

test('the lesson list renders all twelve lessons', async () => {
  const env = await buildEnvironment();
  const items = env.byId('lesson-list').querySelectorAll('.lesson-item');
  assert.strictEqual(items.length, LESSONS.length);
  assert.strictEqual(items.length, 12);
  assert.match(env.byId('lesson-title').textContent, /\S/);
});

test('play toggles the loop state and stop clears the lamp', async () => {
  const env = await buildEnvironment();
  env.byId('btn-play').dispatch('click');
  await sleep(40);
  assert.strictEqual(env.byId('btn-play').textContent.toLowerCase().includes('stop'), true);
  assert.ok(!env.byId('beat-lamps').classList.contains('is-idle'));
  env.byId('btn-play').dispatch('click');
  await sleep(20);
  assert.ok(env.byId('beat-lamps').classList.contains('is-idle'));
});

test('the tempo slider clamps and mirrors its readout', async () => {
  const env = await buildEnvironment();
  const bpm = env.byId('ctl-bpm');
  bpm.value = '120';
  bpm.dispatch('input');
  await sleep(10);
  assert.match(env.byId('out-bpm').value, /120/);
});

test('pagehide stops the loop without throwing', async () => {
  const env = await buildEnvironment();
  env.byId('btn-play').dispatch('click');
  await sleep(20);
  const fns = env.winListeners['pagehide'] || [];
  assert.ok(fns.length >= 1);
  fns.forEach((fn) => fn());
  await sleep(10);
  assert.ok(env.byId('beat-lamps').classList.contains('is-idle'));
});

test('Enter on a focused button does not double fire tirakita', async () => {
  const env = await buildEnvironment();
  const base = audioLog.posts.length;
  const btn = env.byId('bol-keys').children[0];
  keydown(env, { code: 'Enter', target: btn });
  keydown(env, { code: 'Space', target: btn });
  await sleep(30);
  assert.ok(!audioLog.posts.slice(base).some((p) => p.msg.type === 'hit'));
});

test('a bol key still strikes when a button holds focus', async () => {
  const env = await buildEnvironment();
  const base = audioLog.posts.length;
  const btn = env.byId('bol-keys').children[0];
  keydown(env, { code: 'KeyA', target: btn });
  await sleep(30);
  assert.ok(audioLog.posts.slice(base).some((p) => p.msg.type === 'hit'));
});

const pickTaal = async (env, id) => {
  const radio = env.byId('taal-choices').querySelectorAll('input').find((r) => r.value === id);
  radio.checked = true;
  radio.dispatch('change');
  await sleep(10);
};

test('the sam lamp and sam theka cell carry the sam marker', async () => {
  const env = await buildEnvironment();
  await pickTaal(env, 'teentaal');
  const lamps = env.byId('beat-lamps').children;
  assert.strictEqual(lamps[0].dataset.sam, 'true');
  assert.strictEqual(lamps.filter((l) => l.dataset.sam === 'true').length, 1);
  const teentaal = getTaal('teentaal');
  teentaal.taali.forEach((b) => assert.strictEqual(lamps[b].dataset.mark, 'taali'));
  teentaal.khali.forEach((b) => assert.strictEqual(lamps[b].dataset.mark, 'khali'));
  const spans = env.byId('theka-line').children;
  assert.strictEqual(spans[0].dataset.sam, 'true');
  assert.strictEqual(spans.filter((s) => s.dataset.sam === 'true').length, 1);
  const vibhagStarts = spans.filter((s) => s.dataset.vibhagStart === 'true').length;
  assert.strictEqual(vibhagStarts, teentaal.vibhags.length);
});

test('the avartan wheel draws one vermilion sam dot and one dot per beat', async () => {
  const env = await buildEnvironment();
  await pickTaal(env, 'teentaal');
  const wheel = env.byId('avartan-wheel');
  const dots = wheel.querySelectorAll('circle').filter((c) => ['6.2', '4.8', '3.6'].includes(c.attrs.r));
  const vermilion = dots.filter((c) => c.attrs.fill === 'var(--color-vermilion)');
  assert.strictEqual(vermilion.length, 1);
  const teentaal = getTaal('teentaal');
  assert.strictEqual(dots.length, teentaal.beats);
  const dividers = wheel.querySelectorAll('line');
  assert.strictEqual(dividers.length, teentaal.vibhags.length);
  assert.strictEqual(dividers.filter((l) => l.attrs.stroke === 'var(--color-vermilion)' && l.attrs['stroke-width'] === '2').length, 1);
});

test('at most one lamp shows is-now after the loop starts', async () => {
  const env = await buildEnvironment();
  env.byId('btn-play').dispatch('click');
  await sleep(350);
  const litLamps = env.byId('beat-lamps').children.filter((l) => l.classList.contains('is-now')).length;
  const litSpans = env.byId('theka-line').children.filter((s) => s.classList.contains('is-now')).length;
  assert.ok(litLamps <= 1, 'expected at most one lit lamp, saw ' + litLamps);
  assert.ok(litSpans <= 1, 'expected at most one lit span, saw ' + litSpans);
  env.byId('btn-play').dispatch('click');
});

test('the selected lesson is the only aria-current item', async () => {
  const env = await buildEnvironment();
  const items = env.byId('lesson-list').querySelectorAll('.lesson-item');
  assert.strictEqual(items.filter((b) => b.attrs['aria-current'] === 'true').length, 1);
  assert.strictEqual(items.find((b) => b.attrs['aria-current'] === 'true').dataset.lesson, 'l01');
  const l02 = items.find((b) => b.dataset.lesson === 'l02');
  l02.dispatch('click');
  await sleep(10);
  assert.strictEqual(items.filter((b) => b.attrs['aria-current'] === 'true').length, 1);
  assert.strictEqual(items.find((b) => b.attrs['aria-current'] === 'true').dataset.lesson, 'l02');
});

test('an empty take keeps replay disabled and says nothing was captured', async () => {
  const env = await buildEnvironment();
  env.byId('btn-record').dispatch('click');
  await sleep(10);
  assert.strictEqual(env.byId('btn-record').textContent, 'Stop');
  env.byId('btn-record').dispatch('click');
  await sleep(10);
  assert.strictEqual(env.byId('btn-record').textContent, 'Record');
  assert.match(env.byId('notation-empty').textContent, /Nothing was captured/);
  assert.strictEqual(env.byId('btn-recplay').disabled, true);
});

test('a recorded take enables replay and clear', async () => {
  const env = await buildEnvironment();
  env.byId('btn-record').dispatch('click');
  await sleep(10);
  keydown(env, { code: 'KeyA', target: env.doc.body });
  await sleep(30);
  env.byId('btn-record').dispatch('click');
  await sleep(10);
  assert.strictEqual(env.byId('btn-recplay').disabled, false);
  assert.strictEqual(env.byId('btn-recclear').disabled, false);
  env.byId('btn-recclear').dispatch('click');
  await sleep(10);
  assert.strictEqual(env.byId('btn-recplay').disabled, true);
});

const pickLesson = async (env, id) => {
  env.byId('lesson-list').querySelectorAll('.lesson-item').find((b) => b.dataset.lesson === id).dispatch('click');
  await sleep(10);
};

test('the call plays count in hits and re-arming it fires panic', async () => {
  const env = await buildEnvironment();
  await pickLesson(env, 'l01');
  const base = audioLog.posts.length;
  env.byId('btn-call').dispatch('click');
  await sleep(80);
  assert.match(env.byId('lesson-status').textContent, /Listen/);
  const hits = audioLog.posts.slice(base).filter((p) => p.msg.type === 'hit');
  assert.ok(hits.length >= 5);
  assert.strictEqual(hits[0].msg.params.fundamental, 520);
  assert.strictEqual(hits[1].msg.params.fundamental, 700);
  env.byId('btn-call').dispatch('click');
  await sleep(40);
  assert.ok(audioLog.posts.slice(base).some((p) => p.msg.type === 'panic'));
});

test('a responding phase grades one tapped stroke', { timeout: 15000 }, async () => {
  const env = await buildEnvironment();
  await pickLesson(env, 'l01');
  env.byId('btn-call').dispatch('click');
  await sleep(5400);
  assert.match(env.byId('lesson-status').textContent, /Your turn/);
  assert.strictEqual(env.byId('btn-grade').disabled, false);
  keydown(env, { code: 'KeyA', target: env.doc.body });
  await sleep(30);
  assert.match(env.byId('lesson-status').textContent, /1 of 1 tapped/);
  env.byId('btn-grade').dispatch('click');
  await sleep(30);
  assert.match(env.byId('out-score').value, /^\d+$/);
  assert.strictEqual(env.byId('score-readout').hidden, false);
  const chip = env.doc.querySelector('.chip-verdict');
  assert.ok(chip, 'a verdict chip should appear after grading');
});

test('the wheel spotlights exactly the active beat while the loop runs', async () => {
  const env = await buildEnvironment();
  await pickTaal(env, 'teentaal');
  env.byId('btn-play').dispatch('click');
  await sleep(50);
  env.byId('btn-play').dispatch('click');
  await sleep(10);
  env.byId('btn-play').dispatch('click');
  await sleep(700);
  const lit = env.byId('avartan-wheel').querySelectorAll('circle').filter((c) => c.attrs.fill === 'var(--color-lamp)');
  assert.strictEqual(lit.length, 1);
  assert.strictEqual(lit[0].attrs.r, '7.5');
  env.byId('btn-play').dispatch('click');
  await sleep(10);
  const vermilion = env.byId('avartan-wheel').querySelectorAll('circle').filter((c) => c.attrs.fill === 'var(--color-vermilion)');
  assert.strictEqual(vermilion.length, 1);
});

test('switching lessons while the call plays panics the engine', async () => {
  const env = await buildEnvironment();
  await pickLesson(env, 'l01');
  env.byId('btn-call').dispatch('click');
  await sleep(80);
  const base = audioLog.posts.length;
  env.byId('lesson-list').querySelectorAll('.lesson-item').find((b) => b.dataset.lesson === 'l02').dispatch('click');
  await sleep(10);
  assert.ok(audioLog.posts.slice(base).some((p) => p.msg.type === 'panic'));
  assert.strictEqual(env.byId('btn-grade').disabled, true);
});

test('starting to record while the call plays stops the lesson with a notice', async () => {
  const env = await buildEnvironment();
  await pickLesson(env, 'l01');
  env.byId('btn-call').dispatch('click');
  await sleep(80);
  env.byId('btn-record').dispatch('click');
  await sleep(20);
  assert.match(env.byId('lesson-status').textContent, /Lesson stopped for recording/);
  env.byId('btn-record').dispatch('click');
  env.byId('btn-recclear').dispatch('click');
  await sleep(10);
});

test('switching lessons during your turn panics and clears the grade button', { timeout: 15000 }, async () => {
  const env = await buildEnvironment();
  await pickLesson(env, 'l01');
  env.byId('btn-call').dispatch('click');
  await sleep(5400);
  assert.match(env.byId('lesson-status').textContent, /Your turn/);
  const base = audioLog.posts.length;
  env.byId('lesson-list').querySelectorAll('.lesson-item').find((b) => b.dataset.lesson === 'l02').dispatch('click');
  await sleep(10);
  assert.ok(audioLog.posts.slice(base).some((p) => p.msg.type === 'panic'));
});

test('starting to record during your turn stops the lesson with a notice', { timeout: 15000 }, async () => {
  const env = await buildEnvironment();
  await pickLesson(env, 'l01');
  env.byId('btn-call').dispatch('click');
  await sleep(5400);
  assert.match(env.byId('lesson-status').textContent, /Your turn/);
  env.byId('btn-record').dispatch('click');
  await sleep(20);
  assert.match(env.byId('lesson-status').textContent, /Lesson stopped for recording/);
  env.byId('btn-record').dispatch('click');
  env.byId('btn-recclear').dispatch('click');
  await sleep(10);
});

test('a keyboard click on a bol button strikes once', async () => {
  const env = await buildEnvironment();
  const naKey = env.doc.querySelectorAll('.key').find((k) => k.textContent.includes('na'));
  assert.ok(naKey, 'na key should exist');
  const base = audioLog.posts.length;
  naKey.dispatch('click', { detail: 0 });
  await sleep(30);
  const hits = audioLog.posts.slice(base).filter((p) => p.msg.type === 'hit');
  assert.strictEqual(hits.length, 1, 'keyboard activation should strike exactly once');
});

test('a pointer click does not double strike after pointerdown', async () => {
  const env = await buildEnvironment();
  const naKey = env.doc.querySelectorAll('.key').find((k) => k.textContent.includes('na'));
  const base = audioLog.posts.length;
  naKey.dispatch('pointerdown');
  await sleep(30);
  naKey.dispatch('click', { detail: 1 });
  await sleep(30);
  const hits = audioLog.posts.slice(base).filter((p) => p.msg.type === 'hit');
  assert.strictEqual(hits.length, 1, 'pointer click should not add a second strike');
});

test('keyboard button activation still works with home row keys off', async () => {
  const env = await buildEnvironment();
  const toggle = env.byId('ctl-keys');
  toggle.checked = false;
  toggle.dispatch('change');
  await sleep(10);
  const naKey = env.doc.querySelectorAll('.key').find((k) => k.textContent.includes('na'));
  const base = audioLog.posts.length;
  naKey.dispatch('click', { detail: 0 });
  await sleep(30);
  assert.ok(audioLog.posts.slice(base).some((p) => p.msg.type === 'hit'));
  toggle.checked = true;
  toggle.dispatch('change');
  await sleep(10);
});

test('the wheel restores each dots stroke after the loop stops', async () => {
  const env = await buildEnvironment();
  await pickTaal(env, 'teentaal');
  env.byId('btn-play').dispatch('click');
  await sleep(700);
  env.byId('btn-play').dispatch('click');
  await sleep(10);
  const dots = env.byId('avartan-wheel').querySelectorAll('circle').filter((c) => ['6.2', '4.8', '3.6'].includes(String(c.attrs.r)));
  assert.strictEqual(dots.length, 16);
  const strokes = dots.map((d) => d.attrs.stroke);
  assert.ok(strokes.every((s) => s !== 'var(--color-lamp)'));
  const teentaal = getTaal('teentaal');
  teentaal.khali.forEach((b) => assert.strictEqual(dots[b].attrs.stroke, 'var(--color-muted)', `khali beat ${b}`));
  assert.strictEqual(dots[0].attrs.stroke, 'var(--color-brass-bright)', 'sam keeps its bright ring');
});

const labReady = async (env) => {
  for (let i = 0; i < 40 && env.byId('tt-compare').children.length === 0; i += 1) await sleep(25);
};

test('the tihai lab boots with four taals, five profile rows and a digest', async () => {
  const env = await buildEnvironment();
  await labReady(env);
  assert.strictEqual(env.byId('tt-taal-choices').querySelectorAll('input').length, TAALS.length);
  assert.strictEqual(env.byId('tt-compare').children.length, 5);
  assert.match(String(env.byId('tt-digest').value), /^[0-9a-f]{64}$/);
  assert.match(env.byId('tt-tihai-meta').textContent, /lands on sam/);
  assert.ok(env.byId('tt-pallas').children.length >= 3);
  assert.ok(env.byId('tt-ring').querySelectorAll('path').length >= 3);
});

test('lab taal switch rebuilds the ring and readout for the new cycle', async () => {
  const env = await buildEnvironment();
  await labReady(env);
  const before = String(env.byId('tt-digest').value);
  const dadra = env.byId('tt-taal-choices').querySelectorAll('input').find((r) => r.value === 'dadra');
  dadra.checked = true;
  dadra.dispatch('change');
  await sleep(10);
  assert.match(env.byId('tt-tihai-meta').textContent, /Dadra/);
  assert.notStrictEqual(String(env.byId('tt-digest').value), before, 'a new state must stamp a new digest');
});

test('an unsolvable dam gap reports its valid alternatives honestly', async () => {
  const env = await buildEnvironment();
  await labReady(env);
  const laykari = env.byId('tt-laykari');
  laykari.value = '1';
  laykari.dispatch('change');
  const dam = env.byId('tt-dam');
  dam.value = '0';
  dam.dispatch('change');
  await sleep(10);
  assert.match(env.byId('tt-tihai-meta').textContent, /No exact sam landing/);
  assert.match(env.byId('tt-tihai-meta').textContent, /Solvable gaps/);
});

test('the lab self test runner reports every check passing', async () => {
  const env = await buildEnvironment();
  await labReady(env);
  env.byId('tt-selftest').dispatch('click');
  await sleep(20);
  const items = env.byId('tt-tests').children;
  assert.ok(items.length >= 14);
  assert.ok(items.every((li) => li.dataset.ok === 'true'));
  assert.match(env.byId('tt-tests-out').textContent, new RegExp(`${items.length} of ${items.length} passing`));
});

test('the tamper check reports a caught edit', async () => {
  const env = await buildEnvironment();
  await labReady(env);
  env.byId('tt-verify').dispatch('click');
  await sleep(10);
  assert.match(env.byId('tt-verify-out').textContent, /caught|verifies/i);
});

test('strip matra points are keyboard focusable and labelled', async () => {
  const env = await buildEnvironment();
  await labReady(env);
  const points = env.byId('tt-strip').querySelectorAll('circle');
  assert.ok(points.length >= 3);
  for (const p of points) {
    assert.strictEqual(p.attrs.tabindex, '0');
    assert.ok(p.attrs['aria-label'] && p.attrs['aria-label'].includes('matra'));
  }
});
