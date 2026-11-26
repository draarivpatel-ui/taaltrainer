// Tihai modular math and microtiming drift lab for TaalTrainer.
// Pure data and pure functions. No DOM, no audio, no network, fully testable.
//
// Three instruments share one lab state: an exact integer tihai solver that
// lands the third palla on sam, a five profile microtiming comparator graded
// by the real scoring engine, and audited export tools that stamp a single
// unkeyed SHA-256 digest into the on page fingerprint, the JSON file, the CSV
// provenance header, and the Markdown footer.

import { BOL_IDS, getBol } from "./bol.js";
import { getTaal, beatDuration } from "./taal.js";
import { gradeAttempt, toleranceMs } from "./scoring.js";

export const LAB_VERSION = 1;
export const LAYKARI_OPTIONS = [1, 2, 3, 4];
export const AVARTAN_OPTIONS = [1, 2];
export const DAM_OPTIONS = [0, 1, 2, 3, 4];
export const BPM_MIN = 40;
export const BPM_MAX = 240;

export const DEFAULT_STATE = Object.freeze({
  taal: "teentaal",
  bpm: 80,
  laykari: 2,
  dam: 3,
  avartans: 1,
  profile: "metronomic-ideal"
});

const STATE_KEYS = ["taal", "bpm", "laykari", "dam", "avartans", "profile"];

// The five deterministic timing profiles the comparator grades. Fractions
// are applied to the tempo scaled tolerance window so verdict mixes stay
// stable from 40 to 240 BPM.
const RUSH_FRACTIONS = [-0.55, -0.45, -0.6, -0.5];
const DRAG_FRACTIONS = [0.5, 0.62, 0.45, 0.55];
const JITTER_FRACTIONS = [-0.9, 0.3, -1.25, 0.8, -0.7, 0.2, 1.15, -0.4];

export const TIMING_PROFILES = [
  { id: "metronomic-ideal", name: "Metronomic ideal", blurb: "every stroke exactly on the grid" },
  { id: "early-rush", name: "Early rush", blurb: "a player pressing ahead of the beat" },
  { id: "laid-back-drag", name: "Laid back drag", blurb: "a relaxed placement behind the beat" },
  { id: "jitter-band", name: "Jitter band", blurb: "unstable hands, offsets scattered both ways" },
  { id: "wrong-bol-mix", name: "Wrong bol mix", blurb: "right timing with some strokes misheard" }
];

const PROFILE_IDS = TIMING_PROFILES.map((p) => p.id);

/* State normalization */

// Fail closed normalization. Unknown keys, including "__proto__" and
// "constructor" smuggled through JSON.parse, reject the whole state. Missing
// keys fall back to defaults; present keys must validate exactly.
export function normalizeState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  for (const key of Object.keys(raw)) {
    if (!STATE_KEYS.includes(key)) return null;
  }
  const has = (k) => Object.prototype.hasOwnProperty.call(raw, k);
  const taal = has("taal") ? raw.taal : DEFAULT_STATE.taal;
  const bpm = has("bpm") ? raw.bpm : DEFAULT_STATE.bpm;
  const laykari = has("laykari") ? raw.laykari : DEFAULT_STATE.laykari;
  const dam = has("dam") ? raw.dam : DEFAULT_STATE.dam;
  const avartans = has("avartans") ? raw.avartans : DEFAULT_STATE.avartans;
  const profile = has("profile") ? raw.profile : DEFAULT_STATE.profile;
  if (typeof taal !== "string" || !getTaal(taal)) return null;
  if (typeof bpm !== "number" || !Number.isFinite(bpm) || bpm < BPM_MIN || bpm > BPM_MAX) return null;
  if (!LAYKARI_OPTIONS.includes(laykari)) return null;
  if (!DAM_OPTIONS.includes(dam)) return null;
  if (!AVARTAN_OPTIONS.includes(avartans)) return null;
  if (typeof profile !== "string" || !PROFILE_IDS.includes(profile)) return null;
  return { taal, bpm: Math.round(bpm), laykari, dam, avartans, profile };
}

function requireState(state) {
  const s = normalizeState(state);
  if (!s) throw new RangeError("Invalid lab state");
  return s;
}

/* Exact modular tihai solver */

// A palla bank in a chakradar flavored voice, drawn only from the thirteen
// verified strokes. The closing stroke of every palla is dha, the classical
// tihai cadence note. Rotation is seeded deterministically by the state so
// different settings compose different pallas with zero randomness.
const PALA_BANK = ["dha", "tirakita", "dhin", "na", "tun", "kat", "ta", "tin", "ge", "te"];

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i) & 0xffff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function composePalla(seedKey, palaLength) {
  if (typeof seedKey !== "string" || !Number.isInteger(palaLength) || palaLength < 1 || palaLength > 1024) {
    throw new RangeError("Invalid palla seed or length");
  }
  const seed = fnv1a(seedKey) % PALA_BANK.length;
  const palla = [];
  for (let i = 0; i < palaLength; i += 1) palla.push(PALA_BANK[(seed + i) % PALA_BANK.length]);
  palla[palla.length - 1] = "dha";
  return palla;
}

// Solve 3P + 2D = N + 1 for integer P where N is the span in subdivisions.
// The first palla begins on sam (subdivision 0) and the last stroke of the
// third palla lands exactly on the sam that closes the span. Dam D is the
// rest gap in subdivisions between pallas: 0 is a bedam tihai.
export function solveTihai(taalId, laykari, avartans, dam) {
  const taal = typeof taalId === "object" && taalId !== null ? getTaal(taalId.id) : getTaal(taalId);
  if (!taal) throw new RangeError("Unknown taal");
  if (!LAYKARI_OPTIONS.includes(laykari)) throw new RangeError("Laykari must be 1, 2, 3 or 4");
  if (!AVARTAN_OPTIONS.includes(avartans)) throw new RangeError("Avartan span must be 1 or 2");
  if (!DAM_OPTIONS.includes(dam)) throw new RangeError("Dam gap must be 0 to 4 subdivisions");

  const totalSubdivisions = taal.beats * laykari * avartans;
  const validDams = DAM_OPTIONS.filter((d) => {
    const n = totalSubdivisions + 1 - 2 * d;
    return n > 0 && n % 3 === 0;
  });
  const numerator = totalSubdivisions + 1 - 2 * dam;
  if (!(numerator > 0 && numerator % 3 === 0)) {
    return {
      ok: false,
      reason: `no integer pala solves 3P + 2*${dam} = ${totalSubdivisions + 1}`,
      taal: taal.id, laykari, avartans, dam,
      totalSubdivisions,
      validDams
    };
  }

  const palaLength = numerator / 3;
  const palla = composePalla(`${taal.id}|${laykari}|${avartans}|${dam}`, palaLength);
  const strokes = [];
  for (let p = 0; p < 3; p += 1) {
    const start = p * (palaLength + dam);
    for (let i = 0; i < palaLength; i += 1) {
      const subdivision = start + i;
      const matraIndex = Math.floor(subdivision / laykari);
      strokes.push({
        subdivision,
        matraIndex,
        matra: (matraIndex % taal.beats) + 1,
        sub: subdivision % laykari,
        avartan: Math.floor(matraIndex / taal.beats) + 1,
        palla: p + 1,
        bolId: palla[i],
        sam: subdivision === 0 || subdivision === totalSubdivisions,
        landsSam: subdivision === totalSubdivisions
      });
    }
  }
  const rests = dam > 0
    ? [
        { after: 1, start: palaLength, length: dam },
        { after: 2, start: 2 * palaLength + dam, length: dam }
      ]
    : [];
  return {
    ok: true,
    kind: dam === 0 ? "bedam" : "damdar",
    taal: taal.id,
    laykari,
    avartans,
    dam,
    palaLength,
    totalSubdivisions,
    samLanding: totalSubdivisions,
    validDams,
    palla,
    pallas: [palla, palla, palla],
    strokes,
    rests
  };
}

// Every dam gap that yields an exact sam landing for one (taal, laykari,
// avartan) combination, so the interface can mark unsolvable choices.
export function solvableDams(taalId, laykari, avartans) {
  const taal = getTaal(taalId);
  if (!taal) throw new RangeError("Unknown taal");
  if (!LAYKARI_OPTIONS.includes(laykari)) throw new RangeError("Laykari must be 1, 2, 3 or 4");
  if (!AVARTAN_OPTIONS.includes(avartans)) throw new RangeError("Avartan span must be 1 or 2");
  return solveTihai(taal.id, laykari, avartans, 0).validDams;
}

/* Expected events and the five profile comparator */

// The comparator grades a simulated player against the tihai stroke grid
// when the current settings land on sam exactly, and against the plain theka
// matra grid when they do not. Every event is in milliseconds from zero.
export function expectedEvents(state) {
  const s = requireState(state);
  const taal = getTaal(s.taal);
  const beatMs = beatDuration(s.bpm) * 1000;
  const tihai = solveTihai(s.taal, s.laykari, s.avartans, s.dam);
  if (tihai.ok) {
    return {
      basis: "tihai",
      events: tihai.strokes.map((st, index) => ({
        index,
        bolId: st.bolId,
        timeMs: Math.round((st.subdivision * beatMs) / s.laykari),
        subdivision: st.subdivision,
        matra: st.matra,
        landsSam: st.landsSam
      }))
    };
  }
  return {
    basis: "theka",
    events: taal.theka.map((bolId, index) => ({
      index,
      bolId,
      timeMs: Math.round(index * beatMs),
      subdivision: index,
      matra: index + 1,
      landsSam: index === 0
    }))
  };
}

function wrongBolFor(expectedBol, i) {
  const idx = BOL_IDS.indexOf(expectedBol);
  const base = idx === -1 ? 0 : idx;
  const step = (i % (BOL_IDS.length - 1)) + 1;
  return BOL_IDS[(base + step) % BOL_IDS.length];
}

// Build the deterministic attempt one profile produces against an expected
// grid. Offsets are integer milliseconds derived from the tolerance window.
export function profileAttempt(profileId, expected, tolMs) {
  if (!PROFILE_IDS.includes(profileId)) throw new RangeError("Unknown timing profile");
  if (!Array.isArray(expected) || expected.some((e) => !e || !Number.isFinite(e.timeMs))) {
    throw new RangeError("Invalid expected events");
  }
  if (!Number.isFinite(tolMs) || tolMs <= 0) throw new RangeError("Invalid tolerance");
  return expected.map((exp, i) => {
    let offset = 0;
    let bolId = exp.bolId;
    if (profileId === "early-rush") offset = Math.round(tolMs * RUSH_FRACTIONS[i % RUSH_FRACTIONS.length]);
    else if (profileId === "laid-back-drag") offset = Math.round(tolMs * DRAG_FRACTIONS[i % DRAG_FRACTIONS.length]);
    else if (profileId === "jitter-band") offset = Math.round(tolMs * JITTER_FRACTIONS[i % JITTER_FRACTIONS.length]);
    else if (profileId === "wrong-bol-mix" && i % 3 === 2) bolId = wrongBolFor(exp.bolId, i);
    return { bolId, timeMs: exp.timeMs + offset };
  });
}

// Grade all five profiles through the real scoring engine. Signed mean
// offset and RMS jitter are computed over matched events only; a miss has no
// offset to average. Accuracy is the engine's own score in percent.
export function compareProfiles(state) {
  const s = requireState(state);
  const tol = toleranceMs(s.bpm);
  const { basis, events } = expectedEvents(s);
  const profiles = TIMING_PROFILES.map((prof) => {
    const attempt = profileAttempt(prof.id, events, tol);
    const graded = gradeAttempt(events, attempt, { toleranceMs: tol });
    const matched = graded.results.filter((r) => r.offsetMs !== null);
    const meanOffsetMs = matched.length
      ? matched.reduce((a, r) => a + r.offsetMs, 0) / matched.length
      : 0;
    const rmsMs = matched.length
      ? Math.sqrt(matched.reduce((a, r) => a + r.offsetMs * r.offsetMs, 0) / matched.length)
      : 0;
    return {
      profile: prof.id,
      name: prof.name,
      blurb: prof.blurb,
      meanOffsetMs,
      rmsMs,
      perfect: graded.perfect,
      good: graded.good,
      wrongStroke: graded.wrong,
      miss: graded.missed,
      extras: graded.extras,
      accuracy: graded.score,
      toleranceMs: tol,
      results: graded.results.map((r, i) => ({
        index: i,
        matra: events[i].matra,
        subdivision: events[i].subdivision,
        landsSam: events[i].landsSam === true,
        bolId: r.bolId,
        played: r.played,
        verdict: r.verdict,
        offsetMs: r.offsetMs
      }))
    };
  });
  return { basis, bpm: s.bpm, toleranceMs: tol, profiles };
}

/* Pure JS FIPS 180-4 SHA-256 */

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Bytes(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new RangeError("sha256 input must be bytes");
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const msg = new Uint8Array(paddedLength);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const view = new DataView(msg.buffer);
  const bitLength = bytes.length * 8;
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(paddedLength - 4, bitLength >>> 0);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let block = 0; block < paddedLength; block += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + SHA256_K[i] + w[i]) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  const out = new Uint8Array(32);
  const hv = [h0, h1, h2, h3, h4, h5, h6, h7];
  const dv = new DataView(out.buffer);
  hv.forEach((word, i) => dv.setUint32(i * 4, word >>> 0));
  return out;
}

export function sha256Hex(data) {
  const bytes = typeof data === "string" ? utf8Encode(data) : data;
  return [...sha256Bytes(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* UTF-8 and base64url codecs, dependency free */

export function utf8Encode(str) {
  if (typeof str !== "string") throw new RangeError("utf8 input must be a string");
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i += 1) {
    const cp = str.codePointAt(i);
    if (cp > 0xffff) i += 1;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return Uint8Array.from(out);
}

export function utf8Decode(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new RangeError("utf8 input must be bytes");
  if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  let out = "";
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i];
    let cp;
    let len;
    if (b < 0x80) { cp = b; len = 1; }
    else if ((b & 0xe0) === 0xc0) { cp = b & 0x1f; len = 2; }
    else if ((b & 0xf0) === 0xe0) { cp = b & 0x0f; len = 3; }
    else if ((b & 0xf8) === 0xf0) { cp = b & 0x07; len = 4; }
    else throw new RangeError("invalid utf8 lead byte");
    if (i + len > bytes.length) throw new RangeError("truncated utf8");
    for (let j = 1; j < len; j += 1) {
      if ((bytes[i + j] & 0xc0) !== 0x80) throw new RangeError("invalid utf8 continuation");
      cp = (cp << 6) | (bytes[i + j] & 0x3f);
    }
    if (
      (len === 2 && cp < 0x80) ||
      (len === 3 && (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff))) ||
      (len === 4 && (cp < 0x10000 || cp > 0x10ffff))
    ) throw new RangeError("invalid utf8 scalar value");
    out += String.fromCodePoint(cp);
    i += len;
  }
  return out;
}

const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function b64urlEncode(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new RangeError("base64url input must be bytes");
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : null;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : null;
    out += B64URL[b0 >> 2];
    out += B64URL[((b0 & 3) << 4) | (b1 === null ? 0 : b1 >> 4)];
    if (b1 !== null) out += B64URL[((b1 & 15) << 2) | (b2 === null ? 0 : b2 >> 6)];
    if (b2 !== null) out += B64URL[b2 & 63];
  }
  return out;
}

export function b64urlDecode(str) {
  if (typeof str !== "string" || str.length === 0 || !/^[A-Za-z0-9_-]+$/.test(str) || str.length % 4 === 1) {
    throw new RangeError("invalid base64url");
  }
  const bytes = [];
  let acc = 0;
  let bits = 0;
  for (const ch of str) {
    acc = (acc << 6) | B64URL.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((acc >> bits) & 0xff);
    }
  }
  if (bits > 0 && (acc & ((1 << bits) - 1)) !== 0) throw new RangeError("non canonical base64url");
  return Uint8Array.from(bytes);
}

/* Strict #tt= bookmark codec */

export const HASH_PREFIX = "#tt=";

export function encodeHash(state) {
  const s = requireState(state);
  return HASH_PREFIX + b64urlEncode(utf8Encode(JSON.stringify(s)));
}

// Fail closed on every malformed or hostile hash. Returns a normalized
// state or null, never throws.
export function decodeHash(hash) {
  if (typeof hash !== "string") return null;
  let h = hash;
  const cut = h.indexOf("#");
  if (cut !== -1) h = h.slice(cut + 1);
  if (!h.startsWith("tt=")) return null;
  const body = h.slice(3);
  if (body.length === 0 || body.length > 512) return null;
  try {
    const parsed = JSON.parse(utf8Decode(b64urlDecode(body)));
    return normalizeState(parsed);
  } catch {
    return null;
  }
}

/* Canonical JSON and the audited export brief */

// Deterministic stringify: object keys sorted, arrays in order, no
// whitespace. Numbers and strings follow JSON.stringify semantics, so the
// same state always hashes to the same bytes.
export function canon(value) {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canon(v) ?? "null").join(",")}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canon(value[k])}`).join(",")}}`;
}

function tihaiSummary(tihai) {
  if (!tihai.ok) {
    return { ok: false, reason: tihai.reason, validDams: tihai.validDams, totalSubdivisions: tihai.totalSubdivisions };
  }
  return {
    ok: true,
    kind: tihai.kind,
    palaLength: tihai.palaLength,
    dam: tihai.dam,
    totalSubdivisions: tihai.totalSubdivisions,
    samLanding: tihai.samLanding,
    palla: tihai.palla,
    strokes: tihai.strokes.map((s) => ({ subdivision: s.subdivision, matra: s.matra, palla: s.palla, bolId: s.bolId, landsSam: s.landsSam })),
    rests: tihai.rests
  };
}

const briefCache = new Map();
const BRIEF_CACHE_MAX = 64;

// One cached, digest stamped brief per state key. The on page fingerprint,
// the JSON export, the CSV provenance header, and the Markdown footer all
// read from this same object, so their SHA-256 values can never drift apart.
export function auditBrief(state) {
  const s = requireState(state);
  const key = canon(s);
  const cached = briefCache.get(key);
  if (cached) return cached;
  const tihai = solveTihai(s.taal, s.laykari, s.avartans, s.dam);
  const comparison = compareProfiles(s);
  const payload = {
    format: "taaltrainer-tihai-audit",
    version: LAB_VERSION,
    state: s,
    tihai: tihaiSummary(tihai),
    comparatorBasis: comparison.basis,
    toleranceMs: comparison.toleranceMs,
    profiles: comparison.profiles.map((p) => ({
      profile: p.profile,
      meanOffsetMs: p.meanOffsetMs,
      rmsMs: p.rmsMs,
      perfect: p.perfect,
      good: p.good,
      wrongStroke: p.wrongStroke,
      miss: p.miss,
      extras: p.extras,
      accuracy: p.accuracy
    }))
  };
  const digest = sha256Hex(canon(payload));
  const stamped = { ...payload, sha256: digest };
  const brief = {
    key,
    digest,
    payload: stamped,
    json: `${JSON.stringify(stamped, null, 2)}\n`,
    csv: toCsv(stamped),
    markdown: toMarkdown(stamped)
  };
  if (briefCache.size >= BRIEF_CACHE_MAX) briefCache.delete(briefCache.keys().next().value);
  briefCache.set(key, brief);
  return brief;
}

// Recompute the digest of a parsed or serialized brief. Any edit to any
// covered field flips the verdict to a mismatch.
export function verifyBrief(input) {
  let obj = input;
  if (typeof input === "string") {
    try {
      obj = JSON.parse(input);
    } catch {
      return { ok: false, reason: "not valid JSON" };
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, reason: "not an audit object" };
  const stamp = Object.prototype.hasOwnProperty.call(obj, "sha256") ? obj.sha256 : null;
  if (typeof stamp !== "string" || !/^[0-9a-fA-F]{64}$/.test(stamp)) {
    return { ok: false, reason: "missing or malformed sha256 stamp" };
  }
  const rest = Object.create(null);
  for (const k of Object.keys(obj)) {
    if (k !== "sha256") rest[k] = obj[k];
  }
  const actual = sha256Hex(canon(rest));
  const expected = stamp.toLowerCase();
  return { ok: actual === expected, expected, actual };
}

/* CSV and Markdown renderers */

// Formula safe CSV cell: a leading = + - @ after optional whitespace gets an
// apostrophe prefix inside the quotes, so spreadsheet apps never execute it.
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let s = String(value);
  const lead = (s.match(/^[\s\p{Cc}\p{Cf}\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufe00-\ufe0f\ufeff]*/u) || [""])[0];
  const rest = s.slice(lead.length);
  if (lead.length > 0 || /^[=+\-@]/.test(rest)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(stamped) {
  const s = stamped.state;
  const lines = [
    `# taaltrainer tihai lab audit`,
    `# sha256 ${stamped.sha256}`,
    `# state ${canon(s)}`,
    [
      "profile", "mean_offset_ms", "rms_jitter_ms", "perfect", "good",
      "wrong_stroke", "miss", "extras", "accuracy_pct", "tolerance_ms"
    ].map(csvCell).join(",")
  ];
  for (const p of stamped.profiles) {
    lines.push([
      p.profile, p.meanOffsetMs, p.rmsMs, p.perfect, p.good,
      p.wrongStroke, p.miss, p.extras, p.accuracy, stamped.toleranceMs
    ].map(csvCell).join(","));
  }
  if (stamped.tihai.ok) {
    lines.push("", ["# tihai strokes", "subdivision", "matra", "palla", "bol", "lands_sam"].map(csvCell).join(","));
    for (const st of stamped.tihai.strokes) {
      lines.push(["", st.subdivision, st.matra, st.palla, st.bolId, st.landsSam].map(csvCell).join(","));
    }
  } else {
    lines.push(`# tihai ${csvCell(stamped.tihai.reason)}`);
  }
  return `${lines.join("\n")}\n`;
}

function toMarkdown(stamped) {
  const s = stamped.state;
  const lines = [
    "# TaalTrainer tihai lab audit",
    "",
    `- Taal: ${s.taal}, laya ${s.bpm} BPM, laykari ${s.laykari}x, dam gap ${s.dam}, span ${s.avartans} avartan${s.avartans > 1 ? "s" : ""}`,
    `- Comparator basis: ${stamped.comparatorBasis}, tolerance window ${stamped.toleranceMs} ms`,
    ""
  ];
  if (stamped.tihai.ok) {
    lines.push(
      `Tihai (${stamped.tihai.kind}): 3 x ${stamped.tihai.palaLength} subdivisions with ${stamped.tihai.dam} subdivision rests, landing on sam at subdivision ${stamped.tihai.samLanding} of ${stamped.tihai.totalSubdivisions}.`,
      "",
      `Palla (all three repeats): ${stamped.tihai.palla.join(" ")}`,
      ""
    );
  } else {
    lines.push(`Tihai: ${stamped.tihai.reason}. Valid dam gaps: ${stamped.tihai.validDams.join(", ") || "none"}.`, "");
  }
  lines.push(
    "| Profile | Mean offset (ms) | RMS jitter (ms) | Perfect | Good | Wrong stroke | Miss | Extras | Accuracy % |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"
  );
  for (const p of stamped.profiles) {
    lines.push(`| ${p.profile} | ${p.meanOffsetMs} | ${p.rmsMs} | ${p.perfect} | ${p.good} | ${p.wrongStroke} | ${p.miss} | ${p.extras} | ${p.accuracy} |`);
  }
  lines.push("", `SHA-256 ${stamped.sha256}`, "");
  return lines.join("\n");
}

/* In page deterministic self tests */

const SELF_TESTS = [
  ["sha256-kat-empty", "SHA-256 FIPS KAT, empty string", () => {
    const got = sha256Hex("");
    if (got !== "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855") throw new Error(`got ${got.slice(0, 16)}`);
    return got.slice(0, 16);
  }],
  ["sha256-kat-abc", "SHA-256 FIPS KAT, abc", () => {
    const got = sha256Hex("abc");
    if (got !== "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad") throw new Error(`got ${got.slice(0, 16)}`);
    return got.slice(0, 16);
  }],
  ["sha256-kat-fox", "SHA-256 FIPS KAT, quick brown fox", () => {
    const got = sha256Hex("The quick brown fox jumps over the lazy dog");
    if (got !== "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592") throw new Error(`got ${got.slice(0, 16)}`);
    return got.slice(0, 16);
  }],
  ["sha256-kat-deva", "SHA-256 UTF-8 KAT, Devanagari input", () => {
    const got = sha256Hex("\u0924\u093e\u0932");
    if (got !== "1c2b7cb7dc4e68c2ab5e4ca905e9d5ee2179728626c952e39c9d3e56c7aee965") throw new Error(`got ${got.slice(0, 16)}`);
    return got.slice(0, 16);
  }],
  ["sam-landing-congruence", "3P + 2D lands on sam across all taals and laykaris", () => {
    let solved = 0;
    for (const taalId of ["teentaal", "keherwa", "dadra", "ektaal"]) {
      for (const laykari of LAYKARI_OPTIONS) {
        for (const avartans of AVARTAN_OPTIONS) {
          const dams = solvableDams(taalId, laykari, avartans);
          if (dams.length === 0) throw new Error(`no valid dam for ${taalId} ${laykari}x ${avartans}av`);
          for (const dam of dams) {
            const t = solveTihai(taalId, laykari, avartans, dam);
            const total = t.totalSubdivisions;
            if (3 * t.palaLength + 2 * dam !== total + 1) throw new Error(`congruence broken ${taalId}`);
            const last = t.strokes[t.strokes.length - 1];
            if (!(last.landsSam && last.subdivision === total)) throw new Error(`sam landing missed ${taalId}`);
            solved += 1;
          }
        }
      }
    }
    return `${solved} exact landings`;
  }],
  ["bol-registry", "every generated tihai bol exists in the registry", () => {
    let checked = 0;
    for (const taalId of ["teentaal", "keherwa", "dadra", "ektaal"]) {
      for (const dam of DAM_OPTIONS) {
        const t = solveTihai(taalId, 2, 1, dam);
        if (!t.ok) continue;
        for (const st of t.strokes) {
          if (!getBol(st.bolId)) throw new Error(`unknown bol ${st.bolId}`);
          checked += 1;
        }
      }
    }
    return `${checked} strokes verified`;
  }],
  ["rest-coordinates", "dam rests never overlap palla strokes", () => {
    for (const taalId of ["teentaal", "keherwa", "dadra", "ektaal"]) {
      for (const dam of DAM_OPTIONS) {
        const t = solveTihai(taalId, 1, 1, dam);
        if (!t.ok) continue;
        const used = new Set(t.strokes.map((s) => s.subdivision));
        for (const rest of t.rests) {
          for (let s = rest.start; s < rest.start + rest.length; s += 1) {
            if (used.has(s)) throw new Error(`rest overlaps stroke at ${s}`);
          }
        }
      }
    }
    return "no overlaps";
  }],
  ["tolerance-monotonic", "scoring tolerance is monotonic and within 55 to 140 ms", () => {
    let prev = Infinity;
    for (let bpm = BPM_MIN; bpm <= BPM_MAX; bpm += 5) {
      const tol = toleranceMs(bpm);
      if (tol < 55 || tol > 140 || tol > prev) throw new Error(`non monotonic at ${bpm}`);
      prev = tol;
    }
    return "55 to 140 ms, monotonic";
  }],
  ["ideal-zero-drift", "metronomic ideal scores 100 with zero drift", () => {
    const row = compareProfiles({ taal: "teentaal", bpm: 120, laykari: 2, dam: 1, avartans: 1, profile: "metronomic-ideal" }).profiles[0];
    if (row.accuracy !== 100 || row.meanOffsetMs !== 0 || row.rmsMs !== 0) throw new Error(`drifted to ${row.accuracy}`);
    return "100, 0 ms, 0 ms";
  }],
  ["rush-drag-signs", "early rush mean is negative, laid back drag is positive", () => {
    const cmp = compareProfiles({ taal: "keherwa", bpm: 100, laykari: 1, dam: 0, avartans: 1, profile: "metronomic-ideal" });
    const rush = cmp.profiles.find((p) => p.profile === "early-rush");
    const drag = cmp.profiles.find((p) => p.profile === "laid-back-drag");
    if (!(rush.meanOffsetMs < 0 && drag.meanOffsetMs > 0)) throw new Error("signs flipped");
    return `${rush.meanOffsetMs.toFixed(1)} / ${drag.meanOffsetMs.toFixed(1)} ms`;
  }],
  ["csv-formula-escaping", "CSV cells escape spreadsheet formulas", () => {
    if (!csvCell("=CMD()").startsWith("'")) throw new Error("= not escaped");
    if (csvCell("plain") !== "plain") throw new Error("plain cell mangled");
    return "escaped";
  }],
  ["digest-parity", "one digest stamps JSON, CSV, Markdown and the page", () => {
    const brief = auditBrief({ taal: "teentaal", bpm: 80, laykari: 2, dam: 1, avartans: 1, profile: "metronomic-ideal" });
    const inJson = brief.json.includes(brief.digest);
    const inCsv = brief.csv.includes(`# sha256 ${brief.digest}`);
    const inMd = brief.markdown.includes(`SHA-256 ${brief.digest}`);
    if (!(inJson && inCsv && inMd)) throw new Error("digests drifted");
    return brief.digest.slice(0, 16);
  }],
  ["tamper-detection", "edited payloads fail verification", () => {
    const brief = auditBrief({ taal: "dadra", bpm: 96, laykari: 1, dam: 0, avartans: 1, profile: "metronomic-ideal" });
    const tampered = JSON.parse(brief.json);
    tampered.profiles[0].accuracy = 99;
    if (verifyBrief(tampered).ok) throw new Error("tamper passed");
    if (!verifyBrief(brief.payload).ok) throw new Error("original failed");
    return "tamper caught";
  }],
  ["hash-roundtrip", "#tt= bookmarks round trip every field", () => {
    const states = [
      { taal: "teentaal", bpm: 80, laykari: 2, dam: 1, avartans: 1, profile: "jitter-band" },
      { taal: "ektaal", bpm: 240, laykari: 4, dam: 4, avartans: 2, profile: "wrong-bol-mix" },
      { taal: "dadra", bpm: 40, laykari: 1, dam: 0, avartans: 1, profile: "early-rush" }
    ];
    for (const s of states) {
      const back = decodeHash(encodeHash(s));
      if (!back || canon(back) !== canon(normalizeState(s))) throw new Error(`round trip broke for ${s.taal}`);
    }
    return `${states.length} states stable`;
  }],
  ["hash-hostile", "malformed and hostile hashes fail closed", () => {
    const hostile = [
      "#tt=", "#tt=!!!", "#tt=AAAA", "#tt=eyJmb28iOjF9",
      `#tt=${b64urlEncode(utf8Encode('{"__proto__":{"x":1},"taal":"teentaal"}'))}`,
      `#tt=${b64urlEncode(utf8Encode('{"taal":"nope"}'))}`,
      `#tt=${b64urlEncode(utf8Encode('{"bpm":999}'))}`,
      "not-a-hash", "", "#other=abc"
    ];
    for (const h of hostile) {
      if (decodeHash(h) !== null) throw new Error(`accepted ${h.slice(0, 24)}`);
    }
    return `${hostile.length} rejected`;
  }],
  ["unsolvable-graceful", "unsolvable dam gaps report valid alternatives", () => {
    const bad = solveTihai("teentaal", 1, 1, 0);
    if (bad.ok) throw new Error("bedam teentaal 1x solved unexpectedly");
    if (!Array.isArray(bad.validDams) || !bad.validDams.includes(1)) throw new Error("valid dams wrong");
    return `suggests dam ${bad.validDams.join("/")}`;
  }]
];

export function runSelfTests() {
  const results = SELF_TESTS.map(([id, name, run]) => {
    try {
      return { id, name, ok: true, detail: run() };
    } catch (err) {
      return { id, name, ok: false, detail: err && err.message ? err.message : "failed" };
    }
  });
  return { total: results.length, passed: results.filter((r) => r.ok).length, results };
}
