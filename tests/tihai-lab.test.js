import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { BOL_IDS, getBol } from "../js/engine/bol.js";
import { TAALS, getTaal } from "../js/engine/taal.js";
import { toleranceMs } from "../js/engine/scoring.js";
import {
  LAB_VERSION, DEFAULT_STATE, TIMING_PROFILES, LAYKARI_OPTIONS, AVARTAN_OPTIONS, DAM_OPTIONS,
  normalizeState, solveTihai, solvableDams, composePalla, expectedEvents, profileAttempt,
  compareProfiles, sha256Hex, sha256Bytes, utf8Encode, utf8Decode, b64urlEncode, b64urlDecode,
  encodeHash, decodeHash, canon, auditBrief, verifyBrief, csvCell, runSelfTests
} from "../js/engine/tihai-lab.js";

const ref = (s) => createHash("sha256").update(s, "utf8").digest("hex");

/* SHA-256 known answer tests and node:crypto parity */

test("sha256 matches FIPS 180-4 known answer vectors", () => {
  assert.equal(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(
    sha256Hex("The quick brown fox jumps over the lazy dog"),
    "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592"
  );
  assert.equal(
    sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
    "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
  );
});

test("sha256 handles Devanagari UTF-8 input", () => {
  assert.equal(sha256Hex("ताल"), ref("ताल"));
  assert.equal(sha256Hex("तीनताल धा धिन धिन धा"), ref("तीनताल धा धिन धिन धा"));
});

for (const len of [1, 55, 56, 63, 64, 65, 119, 128, 129, 1000]) {
  test(`sha256 padding boundary at ${len} bytes matches node:crypto`, () => {
    const input = "x".repeat(len);
    assert.equal(sha256Hex(input), ref(input));
  });
}

test("sha256 parity across varied deterministic payloads", () => {
  const inputs = [
    JSON.stringify({ a: 1, b: [2, 3], c: "धा" }),
    "tihai".repeat(700),
    "कहरवा",
    "\u0000\u0001\u0002 binary-ish",
    "9".repeat(4096)
  ];
  for (const input of inputs) assert.equal(sha256Hex(input), ref(input));
});

test("sha256Bytes accepts only byte arrays", () => {
  assert.throws(() => sha256Bytes("abc"), RangeError);
  assert.throws(() => sha256Bytes([1, 2, 3]), RangeError);
  assert.equal(sha256Bytes(new Uint8Array(0)).length, 32);
});

/* Exact modular tihai solver, the full 160 combination grid */

const INDEPENDENT_VALID_DAMS = (taal, L, A) =>
  DAM_OPTIONS.filter((d) => {
    const n = taal.beats * L * A + 1 - 2 * d;
    return n > 0 && n % 3 === 0;
  });

for (const taal of TAALS) {
  for (const L of LAYKARI_OPTIONS) {
    for (const A of AVARTAN_OPTIONS) {
      for (const D of DAM_OPTIONS) {
        test(`tihai ${taal.id} laykari ${L}x span ${A} dam ${D}`, () => {
          const t = solveTihai(taal.id, L, A, D);
          const total = taal.beats * L * A;
          const solvable = (total + 1 - 2 * D) > 0 && (total + 1 - 2 * D) % 3 === 0;
          assert.deepEqual(t.validDams, INDEPENDENT_VALID_DAMS(taal, L, A));
          if (!solvable) {
            assert.equal(t.ok, false);
            assert.match(t.reason, /no integer pala/);
            assert.equal(t.totalSubdivisions, total);
            return;
          }
          assert.equal(t.ok, true);
          assert.equal(t.kind, D === 0 ? "bedam" : "damdar");
          const P = (total + 1 - 2 * D) / 3;
          assert.equal(t.palaLength, P);
          assert.equal(3 * P + 2 * D, total + 1, "the congruence must hold exactly");
          assert.equal(t.samLanding, total);
          assert.equal(t.strokes.length, 3 * P);
          // stroke placement: palla starts at 0, P+D, 2P+2D
          t.strokes.forEach((st, i) => {
            const palla = Math.floor(i / P);
            const idx = i % P;
            assert.equal(st.subdivision, palla * (P + D) + idx);
            assert.equal(st.palla, palla + 1);
            assert.ok(getBol(st.bolId), `unknown bol ${st.bolId}`);
            assert.equal(st.matraIndex, Math.floor(st.subdivision / L));
            assert.equal(st.sub, st.subdivision % L);
          });
          const last = t.strokes[t.strokes.length - 1];
          assert.equal(last.subdivision, total, "last stroke lands on the span closing sam");
          assert.equal(last.landsSam, true);
          assert.equal(last.sam, true);
          assert.equal(t.strokes[0].subdivision, 0, "first stroke starts on sam");
          // rests sit strictly between pallas and overlap no stroke
          if (D === 0) assert.deepEqual(t.rests, []);
          else {
            assert.equal(t.rests.length, 2);
            assert.deepEqual(t.rests[0], { after: 1, start: P, length: D });
            assert.deepEqual(t.rests[1], { after: 2, start: 2 * P + D, length: D });
            const used = new Set(t.strokes.map((s) => s.subdivision));
            for (const r of t.rests) {
              for (let s = r.start; s < r.start + r.length; s += 1) {
                assert.equal(used.has(s), false, `rest subdivision ${s} overlaps a stroke`);
              }
            }
          }
        });
      }
    }
  }
}

test("every taal laykari span combination has at least one exact sam landing", () => {
  for (const taal of TAALS) {
    for (const L of LAYKARI_OPTIONS) {
      for (const A of AVARTAN_OPTIONS) {
        const dams = solvableDams(taal.id, L, A);
        assert.ok(dams.length >= 1, `${taal.id} ${L}x ${A}av has no valid dam`);
        for (const d of dams) assert.equal(solveTihai(taal.id, L, A, d).ok, true);
      }
    }
  }
});

test("solver output is deterministic for identical inputs", () => {
  const a = solveTihai("teentaal", 2, 1, 3);
  const b = solveTihai("teentaal", 2, 1, 3);
  assert.deepEqual(a, b);
  const c = solveTihai("keherwa", 2, 1, 1);
  assert.equal(c.ok, true);
  assert.notEqual(a.palla.join(" "), c.palla.join(" "), "different states compose different pallas");
});

test("every palla ends on dha and draws only from the bol registry", () => {
  for (const taal of TAALS) {
    for (const d of DAM_OPTIONS) {
      const t = solveTihai(taal.id, 3, 2, d);
      if (!t.ok) continue;
      assert.equal(t.palla[t.palla.length - 1], "dha");
      for (const b of t.palla) assert.ok(BOL_IDS.includes(b));
      assert.deepEqual(t.pallas, [t.palla, t.palla, t.palla]);
    }
  }
});

test("composePalla rejects hostile lengths and seeds", () => {
  assert.throws(() => composePalla("x", 0), RangeError);
  assert.throws(() => composePalla("x", -3), RangeError);
  assert.throws(() => composePalla("x", 1.5), RangeError);
  assert.throws(() => composePalla("x", 5000), RangeError);
  assert.throws(() => composePalla(42, 3), RangeError);
  assert.equal(composePalla("seed", 1)[0], "dha");
});

test("solveTihai rejects hostile and malformed inputs", () => {
  assert.throws(() => solveTihai("nope", 1, 1, 1), RangeError);
  assert.throws(() => solveTihai("__proto__", 1, 1, 1), RangeError);
  assert.throws(() => solveTihai("teentaal", NaN, 1, 1), RangeError);
  assert.throws(() => solveTihai("teentaal", 2.5, 1, 1), RangeError);
  assert.throws(() => solveTihai("teentaal", 0, 1, 1), RangeError);
  assert.throws(() => solveTihai("teentaal", 5, 1, 1), RangeError);
  assert.throws(() => solveTihai("teentaal", 1, 0, 1), RangeError);
  assert.throws(() => solveTihai("teentaal", 1, 3, 1), RangeError);
  assert.throws(() => solveTihai("teentaal", 1, 1, -1), RangeError);
  assert.throws(() => solveTihai("teentaal", 1, 1, 5), RangeError);
  assert.throws(() => solveTihai("teentaal", 1, 1, Infinity), RangeError);
  assert.throws(() => solveTihai(null, 1, 1, 1), RangeError);
  assert.throws(() => solvableDams("nope", 1, 1), RangeError);
});

test("matra coordinates wrap within each avartan and the landing names beat one", () => {
  const t = solveTihai("dadra", 1, 1, 2);
  assert.equal(t.ok, true);
  const last = t.strokes[t.strokes.length - 1];
  assert.equal(last.matra, 1, "the landing is matra 1 of the next avartan");
  assert.equal(last.avartan, 2);
});

/* Timing profiles and the scoring engine comparator */

const SOLVABLE = { teentaal: 3, keherwa: 0, dadra: 2, ektaal: 2 };

for (const prof of TIMING_PROFILES) {
  for (const taal of TAALS) {
    test(`profile ${prof.id} on ${taal.id} grades deterministically`, () => {
      const state = { taal: taal.id, bpm: 96, laykari: 1, dam: SOLVABLE[taal.id], avartans: 1, profile: prof.id };
      const cmp = compareProfiles(state);
      const row = cmp.profiles.find((p) => p.profile === prof.id);
      const again = compareProfiles(state).profiles.find((p) => p.profile === prof.id);
      assert.deepEqual(
        { mean: row.meanOffsetMs, rms: row.rmsMs, acc: row.accuracy },
        { mean: again.meanOffsetMs, rms: again.rmsMs, acc: again.accuracy },
        "same state must grade identically"
      );
      const n = row.results.length;
      assert.equal(row.perfect + row.good + row.wrongStroke + row.miss, n);
      assert.ok(row.accuracy >= 0 && row.accuracy <= 100);
      assert.ok(row.toleranceMs >= 55 && row.toleranceMs <= 140);
      if (prof.id === "metronomic-ideal") {
        assert.equal(row.accuracy, 100);
        assert.equal(row.meanOffsetMs, 0);
        assert.equal(row.rmsMs, 0);
        assert.equal(row.perfect, n);
      }
      if (prof.id === "early-rush") {
        assert.ok(row.meanOffsetMs < 0);
        for (const r of row.results) assert.ok(r.offsetMs <= 0, "rush never lands late");
      }
      if (prof.id === "laid-back-drag") {
        assert.ok(row.meanOffsetMs > 0);
        for (const r of row.results) assert.ok(r.offsetMs >= 0, "drag never lands early");
      }
      if (prof.id === "jitter-band") {
        assert.ok(row.rmsMs > 0);
        assert.ok(row.results.some((r) => r.offsetMs < 0) && row.results.some((r) => r.offsetMs > 0));
      }
      if (prof.id === "wrong-bol-mix") {
        assert.ok(row.wrongStroke > 0);
        for (const r of row.results) {
          if (r.verdict === "wrongStroke") assert.notEqual(r.played, r.bolId);
        }
      }
    });
  }
}

test("comparator basis is tihai when solvable and theka when not", () => {
  const tihaiBasis = compareProfiles({ taal: "teentaal", bpm: 80, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" });
  assert.equal(tihaiBasis.basis, "tihai");
  const thekaBasis = compareProfiles({ taal: "teentaal", bpm: 80, laykari: 2, dam: 1, avartans: 1, profile: "metronomic-ideal" });
  assert.equal(thekaBasis.basis, "theka");
  assert.equal(thekaBasis.profiles[0].results.length, 16);
});

test("comparator scales with tempo and stays inside the 55 to 140 window", () => {
  for (const bpm of [40, 60, 96, 140, 200, 240]) {
    const cmp = compareProfiles({ taal: "dadra", bpm, laykari: 1, dam: 2, avartans: 1, profile: "metronomic-ideal" });
    assert.equal(cmp.toleranceMs, toleranceMs(bpm));
    for (const p of cmp.profiles) assert.equal(p.toleranceMs, toleranceMs(bpm));
  }
});

test("jitter band misses some strokes through the real scorer", () => {
  const cmp = compareProfiles({ taal: "teentaal", bpm: 120, laykari: 2, dam: 3, avartans: 1, profile: "jitter-band" });
  const jitter = cmp.profiles.find((p) => p.profile === "jitter-band");
  assert.ok(jitter.miss > 0, "an unstable profile should drop some strokes");
  assert.ok(jitter.accuracy < 100);
});

test("comparator and expected events reject hostile inputs", () => {
  assert.throws(() => compareProfiles({ taal: "nope", bpm: 80, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" }), RangeError);
  for (const bpm of [0, -10, 999, NaN, Infinity, "80"]) {
    assert.throws(
      () => compareProfiles({ taal: "teentaal", bpm, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" }),
      RangeError,
      `bpm ${String(bpm)} must be rejected`
    );
  }
  assert.throws(() => profileAttempt("nope", [{ bolId: "na", timeMs: 0 }], 100), RangeError);
  assert.throws(() => profileAttempt("metronomic-ideal", "nope", 100), RangeError);
  assert.throws(() => profileAttempt("metronomic-ideal", [{ bolId: "na", timeMs: NaN }], 100), RangeError);
  assert.throws(() => profileAttempt("metronomic-ideal", [], 0), RangeError);
  assert.throws(() => expectedEvents({ taal: "teentaal", bpm: -4, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" }), RangeError);
});

test("expected tihai events land on the subdivision time grid", () => {
  const { basis, events } = expectedEvents({ taal: "keherwa", bpm: 120, laykari: 1, dam: 0, avartans: 1, profile: "metronomic-ideal" });
  assert.equal(basis, "tihai");
  const beatMs = 500;
  events.forEach((e) => assert.equal(e.timeMs, Math.round(e.subdivision * beatMs)));
  assert.equal(events[events.length - 1].landsSam, true);
});

/* normalizeState fail closed semantics */

test("normalizeState accepts the shipped default and partial states", () => {
  assert.deepEqual(normalizeState(DEFAULT_STATE), { taal: "teentaal", bpm: 80, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" });
  assert.deepEqual(normalizeState({}), DEFAULT_STATE);
  assert.equal(normalizeState({ bpm: 120 }).bpm, 120);
  assert.equal(normalizeState({ bpm: 80.6 }).bpm, 81, "bpm normalizes to integer matras per minute");
});

test("normalizeState fails closed on every malformed shape", () => {
  const bad = [
    null, undefined, 42, "x", [], true,
    { taal: "nope" }, { taal: 42 }, { taal: "__proto__" },
    { bpm: 0 }, { bpm: 999 }, { bpm: NaN }, { bpm: Infinity }, { bpm: "80" },
    { laykari: 0 }, { laykari: 5 }, { laykari: 2.5 }, { laykari: "2" },
    { dam: -1 }, { dam: 5 }, { dam: 1.5 },
    { avartans: 0 }, { avartans: 3 }, { avartans: "2" },
    { profile: "nope" }, { profile: 0 },
    { taal: "teentaal", extra: 1 }, { constructor: "x" }, { hasOwnProperty: "x" }
  ];
  for (const b of bad) assert.equal(normalizeState(b), null, `accepted ${JSON.stringify(b)}`);
});

test("normalizeState never lets __proto__ smuggle through", () => {
  const smuggled = JSON.parse('{"__proto__":{"polluted":true},"taal":"teentaal"}');
  assert.equal(normalizeState(smuggled), null);
  const norm = normalizeState({ taal: "keherwa" });
  assert.equal(Object.getPrototypeOf(norm), Object.prototype);
  assert.equal({}.polluted, undefined);
});

/* UTF-8 and base64url codecs */

test("utf8 round trips ASCII, Devanagari and supplementary planes", () => {
  for (const s of ["", "abc", "तीनताल", "धा १२३", "a\u{1f600}b", "edge é ñ"]) {
    assert.equal(utf8Decode(utf8Encode(s)), s);
  }
});

test("utf8Decode rejects truncated and malformed sequences", () => {
  assert.throws(() => utf8Decode(Uint8Array.from([0xe0])), /utf8|RangeError|encoded/i);
  assert.throws(() => utf8Decode(Uint8Array.from([0xff, 0xff])), /utf8|RangeError|encoded/i);
  assert.throws(() => utf8Decode(Uint8Array.from([0xe0, 0x20, 0x80])), /utf8|RangeError|encoded/i);
  assert.throws(() => utf8Decode("not bytes"), RangeError);
});

test("base64url round trips arbitrary byte lengths without padding", () => {
  for (const len of [1, 2, 3, 4, 5, 7, 8, 16, 33, 64]) {
    const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + len) & 0xff);
    const enc = b64urlEncode(bytes);
    assert.equal(enc.includes("="), false);
    assert.match(enc, /^[A-Za-z0-9_-]+$/);
    assert.deepEqual([...b64urlDecode(enc)], [...bytes]);
  }
});

test("b64urlDecode rejects malformed strings strictly", () => {
  assert.throws(() => b64urlDecode(""), RangeError);
  assert.throws(() => b64urlDecode("a!b"), RangeError);
  assert.throws(() => b64urlDecode("AAAAA"), RangeError, "length mod 4 of 1 cannot decode");
  assert.throws(() => b64urlDecode("AB"), RangeError, "non canonical tail bits");
  assert.throws(() => b64urlDecode(42), RangeError);
  assert.throws(() => b64urlEncode("nope"), RangeError);
});

/* #tt= bookmark codec */

const CODEC_STATES = [
  { taal: "teentaal", bpm: 80, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" },
  { taal: "keherwa", bpm: 160, laykari: 4, dam: 4, avartans: 2, profile: "jitter-band" },
  { taal: "dadra", bpm: 40, laykari: 1, dam: 2, avartans: 1, profile: "early-rush" },
  { taal: "ektaal", bpm: 240, laykari: 3, dam: 2, avartans: 2, profile: "wrong-bol-mix" },
  { taal: "teentaal", bpm: 41, laykari: 1, dam: 1, avartans: 1, profile: "laid-back-drag" },
  { taal: "keherwa", bpm: 239, laykari: 2, dam: 1, avartans: 2, profile: "metronomic-ideal" }
];

for (const s of CODEC_STATES) {
  test(`hash round trip ${s.taal} ${s.bpm}bpm L${s.laykari} D${s.dam} A${s.avartans}`, () => {
    const enc = encodeHash(s);
    assert.ok(enc.startsWith("#tt="));
    const dec = decodeHash(enc);
    assert.deepEqual(dec, normalizeState(s));
    assert.equal(encodeHash(dec), enc, "encode is stable after a round trip");
  });
}

test("decodeHash restores state from a full URL too", () => {
  const enc = encodeHash({ taal: "dadra", bpm: 90, laykari: 2, dam: 2, avartans: 1, profile: "jitter-band" });
  const dec = decodeHash(`https://example.invalid/page${enc}`);
  assert.equal(dec.taal, "dadra");
  assert.equal(dec.bpm, 90);
});

test("decodeHash fails closed on malformed and hostile hashes", () => {
  const enc = (o) => `#tt=${b64urlEncode(utf8Encode(JSON.stringify(o)))}`;
  const hostile = [
    "#tt=", "#tt=!!!", "#tt=AAAAA", "#tt=", "#other=abc", "plain", "#", "",
    "#tt=not-base64!!",
    enc({ taal: "nope" }),
    enc({ bpm: 0 }),
    enc({ bpm: 999 }),
    enc({ dam: -1 }),
    enc({ laykari: 9 }),
    enc({ profile: "bogus" }),
    enc({ taal: "teentaal", extra: 1 }),
    JSON.parse('{"x":1}') && enc(JSON.parse('{"__proto__":{"p":1},"taal":"teentaal"}')),
    enc({ constructor: "x" }),
    `#tt=${b64urlEncode(utf8Encode("[1,2,3]"))}`,
    `#tt=${b64urlEncode(utf8Encode('"string"'))}`,
    `#tt=${b64urlEncode(utf8Encode("{"))}`,
    `#tt=${"A".repeat(600)}`
  ];
  for (const h of hostile) {
    assert.equal(decodeHash(h), null, `accepted hostile hash ${String(h).slice(0, 48)}`);
  }
  assert.equal(decodeHash(null), null);
  assert.equal(decodeHash(42), null);
  assert.equal(decodeHash({}), null);
  assert.equal(decodeHash(undefined), null);
});

test("encodeHash rejects invalid state objects", () => {
  assert.throws(() => encodeHash({ taal: "nope" }), RangeError);
  assert.throws(() => encodeHash({ bpm: 0 }), RangeError);
  assert.throws(() => encodeHash(null), RangeError);
});

/* Canonical JSON, audit brief, verify and tamper */

test("canon is key order independent and total", () => {
  assert.equal(canon({ b: 2, a: 1 }), canon({ a: 1, b: 2 }));
  assert.equal(canon({ a: [3, { z: 1, y: [true, null] }] }), canon({ a: [3, { y: [true, null], z: 1 }] }));
  assert.equal(canon("x"), '"x"');
  assert.equal(canon(12.5), "12.5");
  assert.equal(canon({ skip: undefined, keep: 1 }), '{"keep":1}');
});

test("auditBrief caches one stamped payload per state key", () => {
  const state = { taal: "teentaal", bpm: 80, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" };
  const a = auditBrief(state);
  const b = auditBrief({ ...state });
  assert.equal(a, b, "the same state key must return the same cached brief");
  assert.match(a.digest, /^[0-9a-f]{64}$/);
  assert.equal(a.payload.sha256, a.digest);
  assert.equal(a.payload.version, LAB_VERSION);
});

test("one digest stamps the page fingerprint, JSON, CSV header and Markdown footer", () => {
  const brief = auditBrief({ taal: "ektaal", bpm: 132, laykari: 3, dam: 2, avartans: 2, profile: "jitter-band" });
  assert.ok(brief.json.includes(`"sha256": "${brief.digest}"`));
  assert.ok(brief.csv.includes(`# sha256 ${brief.digest}`));
  assert.ok(brief.markdown.trim().endsWith(`SHA-256 ${brief.digest}`));
  assert.equal(sha256Hex(canon(brief.payload.state)), sha256Hex(canon(normalizeState(brief.payload.state))));
});

test("different states produce different digests", () => {
  const a = auditBrief({ taal: "teentaal", bpm: 80, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" });
  const b = auditBrief({ taal: "teentaal", bpm: 81, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" });
  assert.notEqual(a.digest, b.digest);
});

test("verifyBrief passes an untouched brief and catches any tamper", () => {
  const brief = auditBrief({ taal: "keherwa", bpm: 100, laykari: 2, dam: 1, avartans: 1, profile: "early-rush" });
  assert.equal(verifyBrief(brief.payload).ok, true);
  assert.equal(verifyBrief(brief.json).ok, true, "serialized JSON verifies too");
  for (const mutate of [
    (o) => { o.state.bpm = 81; },
    (o) => { o.profiles[0].accuracy = 99; },
    (o) => { o.tihai.palaLength = 4; },
    (o) => { o.injected = true; },
    (o) => { delete o.toleranceMs; }
  ]) {
    const tampered = JSON.parse(brief.json);
    mutate(tampered);
    const check = verifyBrief(tampered);
    assert.equal(check.ok, false, `tamper passed: ${mutate}`);
    assert.notEqual(check.actual, check.expected);
  }
});

test("verifyBrief fails closed on malformed input", () => {
  assert.equal(verifyBrief("not json").ok, false);
  assert.equal(verifyBrief("[1,2]").ok, false);
  assert.equal(verifyBrief(42).ok, false);
  assert.equal(verifyBrief({ sha256: "xyz" }).ok, false);
  assert.equal(verifyBrief({ sha256: "F".repeat(64) }).ok, false, "uppercase hex recomputes honestly");
  assert.equal(verifyBrief({ a: 1, sha256: "0".repeat(64) }).ok, false);
});

test("csvCell escapes formula injection and quoting correctly", () => {
  assert.equal(csvCell("=CMD()"), "'=CMD()");
  assert.equal(csvCell("+SUM(1)"), "'+SUM(1)");
  assert.equal(csvCell("-2"), "'-2");
  assert.equal(csvCell("@x"), "'@x");
  assert.equal(csvCell("  =x"), `'  =x`);
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell("line\nbreak"), '"line\nbreak"');
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell(42), "42");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(undefined), "");
});

test("csv export carries provenance and escaped profile rows", () => {
  const brief = auditBrief({ taal: "dadra", bpm: 60, laykari: 2, dam: 2, avartans: 1, profile: "metronomic-ideal" });
  const lines = brief.csv.trim().split("\n");
  assert.equal(lines[0], "# taaltrainer tihai lab audit");
  assert.match(lines[1], /^# sha256 [0-9a-f]{64}$/);
  assert.ok(lines[2].startsWith("# state {"));
  assert.equal(lines[3].split(",")[0], "profile");
  for (const line of lines) {
    assert.equal(/^[=+@]/.test(line), false, "a formula leading line escaped");
  }
});

test("markdown export renders the comparator table and digest footer", () => {
  const brief = auditBrief({ taal: "teentaal", bpm: 96, laykari: 2, dam: 3, avartans: 1, profile: "metronomic-ideal" });
  assert.match(brief.markdown, /\| Profile \| Mean offset/);
  assert.match(brief.markdown, /metronomic-ideal \| 0 \| 0 \|/);
  assert.ok(brief.markdown.includes("Tihai (damdar): 3 x 9 subdivisions"));
});

test("auditBrief rejects hostile states", () => {
  assert.throws(() => auditBrief({ taal: "x" }), RangeError);
  assert.throws(() => auditBrief({ bpm: 1 }), RangeError);
  assert.throws(() => auditBrief("x"), RangeError);
});

/* In page deterministic self tests */

test("runSelfTests reports at least 14 checks, all passing", () => {
  const { total, passed, results } = runSelfTests();
  assert.ok(total >= 14, `expected at least 14 in page checks, got ${total}`);
  assert.equal(passed, total, results.filter((r) => !r.ok).map((r) => `${r.id}: ${r.detail}`).join("; "));
  for (const r of results) {
    assert.ok(r.id && r.name && typeof r.detail === "string" && r.detail.length > 0);
  }
});

test("self tests are deterministic across runs", () => {
  const a = runSelfTests();
  const b = runSelfTests();
  assert.deepEqual(a.results.map((r) => [r.id, r.ok]), b.results.map((r) => [r.id, r.ok]));
});
