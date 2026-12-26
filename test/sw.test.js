const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function worker() {
  const handlers = {}, scheduled = new Map(), notices = [];
  let next = 0, now = 1000;
  const clients = { matchAll: async () => [], openWindow: async url => { clients.opened = url; return url; } };
  const self = {
    registration: { scope: 'https://example.test/Study-OS/', showNotification: async (title, opts) => notices.push({ title, ...opts }) },
    location: { origin: 'https://example.test' }, clients,
    addEventListener: (type, fn) => { handlers[type] = fn; }
  };
  const sandbox = {
    self, clients, location: self.location, URL,
    Date: { now: () => now },
    importScripts: () => { throw new Error('Firebase disabled in test'); },
    setTimeout: (fn, delay) => { const id = ++next; scheduled.set(id, { fn, delay }); return id; },
    clearTimeout: id => scheduled.delete(id),
    caches: {}, console
  };
  vm.runInNewContext(fs.readFileSync('sw.js', 'utf8'), sandbox);
  return { handlers, scheduled, notices, clients };
}

test('independent tabs can schedule and cancel their own timer alerts', async () => {
  const w = worker();
  w.handlers.message({ source: { id: 'one' }, data: { type: 'SCHEDULE_TIMER', endAt: 2000, title: 'First' } });
  w.handlers.message({ source: { id: 'two' }, data: { type: 'SCHEDULE_TIMER', endAt: 3000, title: 'Second' } });
  assert.equal(w.scheduled.size, 2);
  w.handlers.message({ source: { id: 'one' }, data: { type: 'CANCEL_TIMER' } });
  assert.equal(w.scheduled.size, 1);
  await [...w.scheduled.values()][0].fn();
  assert.equal(w.notices.length, 1);
  assert.equal(w.notices[0].title, 'Second');
  assert.equal(w.notices[0].icon, 'https://example.test/Study-OS/icon-192.png');
});

test('notification clicks preserve the app subdirectory and navigate the chosen tab', async () => {
  const w = worker();
  let navigated = null, focused = false;
  w.clients.matchAll = async () => [{ url: 'https://example.test/Study-OS/#home', navigate: async url => { navigated = url; return { focus: () => { focused = true; } }; } }];
  let finished;
  w.handlers.notificationclick({ notification: { close() {}, data: { url: '/index.html#review' } }, waitUntil: p => { finished = p; } });
  await finished;
  assert.equal(navigated, 'https://example.test/Study-OS/index.html#review');
  assert.equal(focused, true);
});
