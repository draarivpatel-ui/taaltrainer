// The shared audio and visual practice timeline: count in, call, response window.
import test from 'node:test';
import assert from 'node:assert/strict';
import { practicePlan } from '../js/engine/practice.js';
import { getLesson, LESSONS } from '../js/engine/lessons.js';
import { toleranceMs } from '../js/engine/scoring.js';

test('four count in clicks sit one beat apart before the call', () => {
  const plan = practicePlan(getLesson('l03'));
  assert.equal(plan.countIn.length, 4);
  const beatMs = 60000 / 60;
  plan.countIn.forEach((click, i) => {
    assert.equal(click.index, i);
    assert.ok(Math.abs(click.timeMs - (250 + i * beatMs)) < 1e-9);
  });
});

test('the call begins right after the fourth count in', () => {
  const plan = practicePlan(getLesson('l03'));
  const lastClick = plan.countIn.at(-1).timeMs;
  const beatMs = 60000 / 60;
  assert.ok(Math.abs(plan.call[0].timeMs - (lastClick + beatMs)) < 1e-9);
});

test('call bols land one per beat on the shared grid', () => {
  const lesson = getLesson('l05');
  const plan = practicePlan(lesson);
  const beatMs = 60000 / lesson.bpm;
  plan.call.forEach((ev, i) => {
    assert.equal(ev.bolId, lesson.phrase[i]);
    assert.ok(Math.abs(ev.timeMs - (plan.call[0].timeMs + i * beatMs)) < 1e-9);
  });
});

test('the response window starts when the call ends and covers the phrase plus tolerance', () => {
  const lesson = getLesson('l03');
  const plan = practicePlan(lesson);
  const beatMs = 60000 / lesson.bpm;
  assert.ok(Math.abs(plan.responseStartMs - (plan.call.at(-1).timeMs + beatMs)) < 1e-9);
  const expected = lesson.phrase.length * beatMs + toleranceMs(lesson.bpm);
  assert.ok(Math.abs(plan.responseDurationMs - expected) < 1e-9);
});

test('a custom lead in shifts the whole plan', () => {
  const a = practicePlan(getLesson('l01'), 250);
  const b = practicePlan(getLesson('l01'), 900);
  assert.ok(Math.abs(b.countIn[0].timeMs - a.countIn[0].timeMs - 650) < 1e-9);
  assert.ok(Math.abs(b.responseStartMs - a.responseStartMs - 650) < 1e-9);
});

test('every shipped lesson produces a strictly ordered plan', () => {
  for (const lesson of LESSONS) {
    const plan = practicePlan(lesson);
    assert.ok(plan.countIn[0].timeMs < plan.call[0].timeMs, lesson.id);
    assert.ok(plan.call.at(-1).timeMs < plan.responseStartMs, lesson.id);
    assert.ok(plan.responseDurationMs > 0, lesson.id);
  }
});

test('an empty or oversized phrase is rejected', () => {
  assert.throws(() => practicePlan({ bpm: 60, phrase: [] }), RangeError);
  assert.throws(() => practicePlan({ bpm: 60, phrase: 'na' }), RangeError);
  assert.throws(() => practicePlan({ bpm: 60, phrase: Array(1025).fill('na') }), RangeError);
});

test('a negative or non numeric lead in is rejected', () => {
  assert.throws(() => practicePlan(getLesson('l01'), -1), RangeError);
  assert.throws(() => practicePlan(getLesson('l01'), NaN), RangeError);
});

test('a non positive tempo is rejected', () => {
  assert.throws(() => practicePlan({ bpm: 0, phrase: ['na'] }), RangeError);
  assert.throws(() => practicePlan({ bpm: -60, phrase: ['na'] }), RangeError);
});
