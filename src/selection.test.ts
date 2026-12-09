import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangeAfterEdit, validRange, clampRange, formatTime } from './selection';
import { editSamples } from './audio';

test('beep and mute retain the user selection instead of resetting to the full recording', () => {
  const range = { start: 15.25, end: 16.5 };
  assert.deepEqual(rangeAfterEdit(range, 'beep', 46.08), range);
  assert.deepEqual(rangeAfterEdit(range, 'mute', 46.08), range);
});

test('consecutive edits use the same section and preserve audio outside it', () => {
  const input = new Float32Array(4608).fill(.5);
  const range = { start: 15.25, end: 16.5 };
  const beeped = editSamples(input, 100, range.start, range.end, 'beep');
  const retained = rangeAfterEdit(range, 'beep', 46.08);
  const muted = editSamples(beeped, 100, retained.start, retained.end, 'mute');
  assert.deepEqual(muted.slice(0, 1525), input.slice(0, 1525));
  assert.deepEqual(muted.slice(1650), input.slice(1650));
  assert.ok(muted.slice(1525, 1650).every(sample => sample === 0));
});

test('delete collapses selection at splice and disables a repeat edit until a new range is chosen', () => {
  const range = rangeAfterEdit({start:15,end:16}, 'delete', 45.08);
  assert.deepEqual(range,{start:15,end:15});
  assert.equal(validRange(range,45.08),false);
});

test('empty, reversed, nonnumeric and out-of-bounds ranges cannot edit audio', () => {
  for (const range of [{start:0,end:0},{start:5,end:4},{start:NaN,end:10},{start:0,end:47},{start:-1,end:3}]) assert.equal(validRange(range,46.08),false);
  assert.equal(validRange({start:315,end:316},400),true);
  assert.deepEqual(clampRange({start:45,end:46},44),{start:44,end:44});
});

test('minute timestamps identify the selected word accurately', () => {
  assert.equal(formatTime(315.25),'05:15.25');
  assert.equal(formatTime(59.999),'01:00.00');
});
