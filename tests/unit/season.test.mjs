import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSeasonEvent, toEventKey } from '../../src/lib/eventKey.ts';
import { getSeason } from '../../src/lib/season.ts';
import { generateSerial } from '../../src/lib/serial.ts';

test('season follows the calendar and can be pinned', () => {
  assert.equal(getSeason(new Date('2026-09-30T23:59:59Z'), ''), 2026);
  assert.equal(getSeason(new Date('2026-10-01T00:00:00Z'), ''), 2027);
  assert.equal(getSeason(new Date('2027-04-01T00:00:00Z'), ''), 2027);
  assert.equal(getSeason(new Date('2027-04-01T00:00:00Z'), '2026'), 2026);
  assert.equal(getSeason(new Date('2027-04-01T00:00:00Z'), 'next'), 2027);
});

test('event keys are safe as Firestore field paths and collection names', () => {
  assert.equal(toEventKey(2027, ' Central  Illinois Regional '), '2027_Central_Illinois_Regional');
  assert.equal(toEventKey(2027, 'St. Louis/East [A]*'), '2027_St_Louis_East_A');
  assert.equal(toEventKey(2027, ' ./ '), '');
  assert.equal(isSeasonEvent('2027_X', 2027), true);
  assert.equal(isSeasonEvent('2026_X', 2027), false);
  assert.equal(isSeasonEvent('event', 2027), false);
});

test('serials are four clear letters followed by the team number', () => {
  const serials = Array.from({ length: 500 }, () => generateSerial(8020));
  for (const serial of serials) assert.match(serial, /^[A-HJKMNPR-Z]{4}8020$/);
  assert.ok(new Set(serials).size > 450);
});
