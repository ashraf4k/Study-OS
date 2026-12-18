const test = require('node:test');
const assert = require('node:assert/strict');
const { formatStudyTime, timerState } = require('../lib/studyos-time');

test('formats minutes below one hour', () => {
  assert.equal(formatStudyTime(45, 'ar'), '45د');
  assert.equal(formatStudyTime(45, 'en'), '45 min');
});

test('formats hours with one decimal', () => {
  assert.equal(formatStudyTime(90, 'ar'), '1.5س');
  assert.equal(formatStudyTime(150, 'en'), '2.5h');
  assert.equal(formatStudyTime(120, 'ar'), '2س');
});

test('clamps invalid and negative minutes', () => {
  assert.equal(formatStudyTime(-5, 'ar'), '0د');
  assert.equal(formatStudyTime('not-a-number', 'ar'), '0د');
});

test('calculates remaining timer seconds and expiry', () => {
  const start = 1_000_000;
  assert.deepEqual(timerState(start, 60, start + 12_345), { endAt: 1_060_000, remaining: 48, expired: false });
  assert.equal(timerState(start, 60, start + 60_000).expired, true);
  assert.equal(timerState(start, 60, start + 70_000).remaining, 0);
});

test('supports pause and resume by using the resumed end timestamp', () => {
  const start = 2_000_000;
  const pausedAt = start + 20_000;
  const remaining = timerState(start, 60, pausedAt).remaining;
  const resumedEnd = pausedAt + remaining * 1000;
  assert.equal(timerState(pausedAt, remaining, pausedAt + 10_000).remaining, remaining - 10);
  assert.equal(resumedEnd, start + 60_000);
});

test('late room members are credited only for their remaining time', () => {
  const roomEnd = 3_000_000;
  const joinedAt = roomEnd - 25 * 60 * 1000;
  const state = timerState(joinedAt, 25 * 60, joinedAt);
  assert.equal(state.remaining, 25 * 60);
  assert.equal(Math.round((roomEnd - joinedAt) / 60_000), 25);
});
