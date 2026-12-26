const test = require('node:test');
const assert = require('node:assert/strict');
const { dueToday, dueSlot, localDay, localWeekday, parseTime, motivationFor } = require('../lib/studyos-reminders');

test('validates reminder times in 24-hour HH:mm format', () => {
  assert.equal(parseTime('00:00'), '00:00');
  assert.equal(parseTime('23:59'), '23:59');
  assert.equal(parseTime('24:00'), null);
  assert.equal(parseTime('8:30'), null);
  assert.equal(parseTime('noon'), null);
});

test('daily reminder fires once during the configured local-time grace window', () => {
  const now = new Date(2026, 11, 26, 18, 3);
  const day = localDay(now);
  assert.equal(dueToday(now, '18:00', null), day);
  assert.equal(dueToday(now, '18:00', day), null);
  assert.equal(dueToday(new Date(2026, 11, 26, 18, 6), '18:00', null), null);
  assert.equal(dueToday(new Date(2026, 11, 26, 17, 59), '18:00', null), null);
  assert.equal(dueToday(now, 'bad', null), null);
});

test('weekly slot reminder uses the app week starting on Saturday and fires once', () => {
  const now = new Date(2026, 11, 26, 18, 2); // Saturday
  assert.equal(localWeekday(now), 0);
  assert.equal(dueSlot(now, { day: 0, time: '18:00' }, null), localDay(now));
  assert.equal(dueSlot(now, { day: 0, time: '18:00' }, localDay(now)), null);
  assert.equal(dueSlot(now, { day: 1, time: '18:00' }, null), null);
});

test('motivational copy is stable for the day and localized', () => {
  assert.equal(motivationFor('2026-12-26', 'ar'), motivationFor('2026-12-26', 'ar'));
  assert.match(motivationFor('2026-12-26', 'ar'), /[\u0600-\u06FF]/);
  assert.match(motivationFor('2026-12-26', 'en'), /[A-Za-z]/);
});
