import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TAALS, TAAL_IDS, getTaal, beatDuration, cycleDuration,
  isSam, isTaali, isKhali, vibhagOf, thekaBolAt, validateTaal
} from "../js/engine/taal.js";
import { getBol } from "../js/engine/bol.js";

test("four taals ship and each has a unique id", () => {
  assert.equal(TAALS.length, 4);
  assert.deepEqual(TAAL_IDS, ["teentaal", "keherwa", "dadra", "ektaal"]);
  assert.equal(new Set(TAAL_IDS).size, 4);
});

test("beat duration math at the tempo slider extremes", () => {
  assert.equal(beatDuration(60), 1);
  assert.equal(beatDuration(120), 0.5);
  assert.equal(beatDuration(240), 0.25);
  assert.equal(beatDuration(40), 1.5);
});

test("cycle duration spans the full beat count", () => {
  assert.equal(cycleDuration(getTaal("teentaal"), 60), 16);
  assert.equal(cycleDuration(getTaal("teentaal"), 120), 8);
  assert.equal(cycleDuration(getTaal("keherwa"), 120), 4);
  assert.equal(cycleDuration(getTaal("dadra"), 60), 6);
  assert.equal(cycleDuration(getTaal("ektaal"), 60), 12);
});

test("sam is beat zero of every cycle", () => {
  for (const taal of TAALS) {
    assert.ok(isSam(taal, 0), `${taal.id} sam at 0`);
    assert.ok(isSam(taal, taal.beats), `${taal.id} sam wraps at ${taal.beats}`);
    assert.ok(!isSam(taal, 1));
  }
});

test("teentaal clap and khali positions", () => {
  const t = getTaal("teentaal");
  assert.ok(isTaali(t, 0));
  assert.ok(isTaali(t, 4));
  assert.ok(isTaali(t, 12));
  assert.ok(isKhali(t, 8));
  assert.ok(!isKhali(t, 4));
  assert.ok(!isTaali(t, 8));
});

test("keherwa and dadra have one clap and one khali", () => {
  const k = getTaal("keherwa");
  assert.deepEqual(k.taali, [0]);
  assert.deepEqual(k.khali, [4]);
  const d = getTaal("dadra");
  assert.deepEqual(d.taali, [0]);
  assert.deepEqual(d.khali, [3]);
});

test("ektaal claps on 1, 5, 7 and 11", () => {
  const e = getTaal("ektaal");
  assert.deepEqual(e.taali, [0, 4, 6, 10]);
  assert.equal(e.vibhags.length, 6);
});

test("every taal passes structural validation", () => {
  for (const taal of TAALS) {
    const v = validateTaal(taal);
    assert.deepEqual(v.errors, [], `${taal.id} errors`);
    assert.ok(v.ok, `${taal.id} ok`);
  }
});

test("every theka step names a real bol", () => {
  for (const taal of TAALS) {
    for (const bolId of taal.theka) {
      assert.ok(getBol(bolId), `${taal.id} step ${bolId} exists in the bol set`);
    }
  }
});

test("vibhag boundaries land where the structure says", () => {
  const t = getTaal("teentaal");
  assert.equal(vibhagOf(t, 0), 0);
  assert.equal(vibhagOf(t, 3), 0);
  assert.equal(vibhagOf(t, 4), 1);
  assert.equal(vibhagOf(t, 15), 3);
  const e = getTaal("ektaal");
  assert.equal(vibhagOf(e, 0), 0);
  assert.equal(vibhagOf(e, 2), 1);
  assert.equal(vibhagOf(e, 11), 5);
});

test("vibhagOf wraps beats beyond one cycle", () => {
  const t = getTaal("teentaal");
  assert.equal(vibhagOf(t, 16), 0);
  assert.equal(vibhagOf(t, 20), 1);
});

test("theka bol at wraps across cycles", () => {
  const t = getTaal("teentaal");
  assert.equal(thekaBolAt(t, 0), "dha");
  assert.equal(thekaBolAt(t, 15), "dha");
  assert.equal(thekaBolAt(t, 16), "dha");
  assert.equal(thekaBolAt(t, 9), "tin");
});

test("negative bpm is rejected", () => {
  assert.throws(() => beatDuration(0), RangeError);
  assert.throws(() => beatDuration(-10), RangeError);
});

test("validateTaal catches broken structures", () => {
  const broken = { ...getTaal("teentaal"), theka: getTaal("teentaal").theka.slice(0, 15) };
  const v = validateTaal(broken);
  assert.ok(!v.ok);
  assert.ok(v.errors[0].includes("theka has 15"));
});

test("a taali and khali cannot share one beat", () => {
  const broken = { ...getTaal("keherwa"), khali: [0] };
  const v = validateTaal(broken);
  assert.ok(!v.ok);
});

test("first taali must be the sam", () => {
  const broken = { ...getTaal("keherwa"), taali: [1] };
  const v = validateTaal(broken);
  assert.ok(!v.ok);
});

test("non integer beat counts and vibhag lengths are caught", () => {
  const badBeats = validateTaal({ id: "x", beats: 8.5, vibhags: [4, 4], taali: [0], khali: [], theka: Array(9).fill("na") });
  assert.ok(!badBeats.ok);
  const badVibhag = validateTaal({ id: "x", beats: 8, vibhags: [4.5, 3.5], taali: [0], khali: [], theka: Array(8).fill("na") });
  assert.ok(!badVibhag.ok);
});

test("duplicate taali or khali beats are caught", () => {
  const dupTaali = validateTaal({ id: "x", beats: 8, vibhags: [4, 4], taali: [0, 0], khali: [4], theka: Array(8).fill("na") });
  assert.ok(!dupTaali.ok);
  const dupKhali = validateTaal({ id: "x", beats: 8, vibhags: [4, 4], taali: [0], khali: [4, 4], theka: Array(8).fill("na") });
  assert.ok(!dupKhali.ok);
});

test("a taal with no taali is caught", () => {
  const noClap = validateTaal({ id: "x", beats: 8, vibhags: [4, 4], taali: [], khali: [4], theka: Array(8).fill("na") });
  assert.ok(!noClap.ok);
});

test("non array fields are reported, not thrown", () => {
  for (const bad of [null, undefined, 42, "keherwa"]) {
    const r = validateTaal(bad);
    assert.equal(r.ok, false);
    assert.ok(r.errors.length > 0);
  }
  const sparse = validateTaal({ id: "x", beats: 8 });
  assert.equal(sparse.ok, false);
  assert.ok(sparse.errors.some((e) => e.includes("vibhags is not an array")));
  const wrongTypes = validateTaal({ id: "x", beats: 8, vibhags: "4,4", theka: null, taali: 0, khali: {} });
  assert.equal(wrongTypes.ok, false);
  assert.equal(wrongTypes.errors.length, 4);
});

test("a non integer taali position is caught", () => {
  const frac = validateTaal({ id: "x", beats: 8, vibhags: [4, 4], taali: [0, 2.5], khali: [4], theka: Array(8).fill("na") });
  assert.ok(!frac.ok);
});

test("theka steps must be known bols", () => {
  const base = getTaal("teentaal");
  const clone = (theka) => ({ ...base, theka });
  assert.equal(validateTaal(clone(base.theka)).ok, true);
  for (const bad of [new Array(16), base.theka.map(() => 42), base.theka.map(() => "bogus")]) {
    const r = validateTaal(clone(bad));
    assert.equal(r.ok, false, "invalid theka should fail");
    assert.ok(r.errors.some((e) => /not a known bol/.test(e)), r.errors.join(","));
  }
  const one = base.theka.slice();
  one[7] = "nonsense";
  assert.equal(validateTaal(clone(one)).ok, false);
});
