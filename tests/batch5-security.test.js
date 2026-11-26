import test from "node:test";
import assert from "node:assert/strict";
import { csvCell, sha256Hex, canon, verifyBrief } from "../js/engine/tihai-lab.js";

test("batch5 csv and digest boundary hardening", () => {
  const csv = csvCell;

const payloads = ["\u200b=cmd", "\u061c+cmd", " \u200b@cmd", "\ufeff=cmd"];
for (const payload of payloads) {
  const cell = csv(payload);
  assert.ok(cell.startsWith("'") || cell.startsWith("\"'"), payload + " stayed live");
}
assert.equal(csv(-12.5), "-12.5");
assert.equal(csv("plain"), "plain");

  const base = { format: "taaltrainer-tihai-audit", x: 1 };
  const digest = sha256Hex(canon(base));
  const evil = JSON.parse(JSON.stringify(Object.assign({}, base, { sha256: digest })).slice(0, -1) + ",\"__proto__\":{\"polluted\":true}}");
  assert.equal(verifyBrief(evil).ok, false);
});
