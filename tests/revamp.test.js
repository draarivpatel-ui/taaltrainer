import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expectedEvents, profileAttempt, utf8Decode } from "../js/engine/tihai-lab.js";

test("wrong-bol-mix never emits the expected bol on a designated wrong stroke", () => {
  const state = { taal: "teentaal", bpm: 80, laykari: 4, avartans: 2, dam: 3, profile: "wrong-bol-mix" };
  const { events } = expectedEvents(state);
  assert.ok(events.length > 38, "the regression needs a long enough tihai grid");
  const attempt = profileAttempt("wrong-bol-mix", events, 100);
  for (let i = 2; i < events.length; i += 3) {
    assert.notEqual(attempt[i].bolId, events[i].bolId, `index ${i} silently stayed correct`);
  }
});

test("skip-link target accepts programmatic keyboard focus", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /<main\b[^>]*\bid="main"[^>]*\btabindex="-1"|<main\b[^>]*\btabindex="-1"[^>]*\bid="main"/);
});

test("utf8 fallback rejects overlong and surrogate byte sequences", () => {
  const original = globalThis.TextDecoder;
  globalThis.TextDecoder = undefined;
  try {
    assert.throws(() => utf8Decode(Uint8Array.from([0xc0, 0x80])), /invalid utf8|overlong/);
    assert.throws(() => utf8Decode(Uint8Array.from([0xed, 0xa0, 0x80])), /invalid utf8|surrogate/);
    assert.throws(() => utf8Decode(Uint8Array.from([0xf4, 0x90, 0x80, 0x80])), /invalid utf8|range/);
  } finally {
    globalThis.TextDecoder = original;
  }
});
