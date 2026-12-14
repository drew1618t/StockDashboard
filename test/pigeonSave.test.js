const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');
const { createPigeonStore } = require('../server/pigeonStore');
const { createPigeonRoutes } = require('../server/routes/family/pigeonRoutes');

function client() {
  const status = { textContent: '', dataset: {} };
  const button = { disabled: false, textContent: 'Save Changes' };
  const context = vm.createContext({
    document: { addEventListener() {}, querySelector: () => status },
    fetch,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/pigeons.js'), 'utf8') + '\nthis.app = PigeonApp;', context);
  const app = context.app;
  app.state.currentBird = { id: 1 };
  app.formToObject = () => ({ left_band_color: 'Blue', left_band_number: '012' });
  app.showToast = () => {};
  app.loadAll = async () => {};
  const event = { preventDefault() {}, target: { querySelector: () => button } };
  return { app, status, button, event };
}

test('bird save persists three-digit bands through the API and leaves a visible confirmation', async () => {
  const store = createPigeonStore({ dbPath: ':memory:' });
  const serverApp = express();
  serverApp.use(express.json());
  serverApp.use('/api/family', createPigeonRoutes({ getPigeonStore: () => store }));
  const server = await new Promise(resolve => {
    const listening = serverApp.listen(0, '127.0.0.1', () => resolve(listening));
  });
  try {
    const bird = store.createBird({ name: 'Test resident', status: 'permanent_resident' });
    const { app, status, button, event } = client();
    app.state.currentBird = bird;
    const originalApi = app.api.bind(app);
    app.api = (url, options) => originalApi(`http://127.0.0.1:${server.address().port}${url}`, options);
    await app.updateBird(event);
    const saved = await app.api(`/api/family/pigeons/birds/${bird.id}`);
    assert.equal(saved.left_band_color, 'Blue');
    assert.equal(saved.left_band_number, '012');
    assert.equal(status.textContent, 'Changes saved.');
    assert.equal(status.dataset.state, 'success');
    assert.equal(button.disabled, false);
    assert.equal(button.textContent, 'Save Changes');
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.close();
  }
});

test('bird save reports pending and failed requests and allows retry', async () => {
  const { app, status, button, event } = client();
  let rejectRequest;
  app.api = () => new Promise((resolve, reject) => { rejectRequest = reject; });
  const saving = app.updateBird(event);
  assert.equal(status.textContent, 'Saving…');
  assert.equal(button.disabled, true);
  rejectRequest(new Error('Connection lost'));
  await saving;
  assert.match(status.textContent, /Not saved.*Connection lost/);
  assert.equal(status.dataset.state, 'error');
  assert.equal(button.disabled, false);
});

test('a refresh failure after saving does not report that the save failed', async () => {
  const { app, status, event } = client();
  app.api = async () => ({ id: 1, left_band_number: '012' });
  app.loadAll = async () => { throw new Error('Refresh failed'); };
  await app.updateBird(event);
  assert.match(status.textContent, /^Changes saved\./);
  assert.equal(status.dataset.state, 'success');
});

test('invalid band numbers show a persistent field-specific correction', () => {
  const { app, status } = client();
  app.birdFormInvalid({ target: {
    name: 'left_band_number',
    validity: { patternMismatch: true },
    closest: () => ({ textContent: 'Left leg numbers' }),
  } });
  assert.match(status.textContent, /Not saved.*Left leg numbers.*three-digit/);
  assert.equal(status.dataset.state, 'error');
});
