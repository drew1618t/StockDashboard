const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createProjectRoutes } = require('../server/routes/projectRoutes');

/** Exercise the real project router with family and general users and temporary private content. */
test('home layouts enforce family access and an explicit private-file allowlist', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'home-layouts-'));
  fs.mkdirSync(path.join(root, 'home-layouts'));
  const archive = path.join(root, 'home-layouts', 'archive', '2026-10-22');
  fs.mkdirSync(archive, { recursive: true });
  fs.writeFileSync(path.join(root, 'home-layouts', 'index.html'), '<title>Home concepts</title>');
  fs.writeFileSync(path.join(root, 'home-layouts', 'sol.html'), '<title>Current Sol plan</title>');
  fs.writeFileSync(path.join(archive, 'layout-a.html'), '<title>Archived Plan A</title>');
  fs.writeFileSync(path.join(archive, 'index.html'), '<title>Earlier concepts</title>');
  fs.writeFileSync(path.join(archive, 'authors.json'), '{"A":"Designer"}');
  fs.writeFileSync(path.join(root, 'home-layouts', 'unlisted.html'), 'private unlisted file');
  const app = express();
  // Supply identity only in this isolated test, leaving production authorization in use.
  app.use((req, res, next) => {
    req.user = { role: req.headers['x-test-role'] || 'general', email: 'test@example.org' };
    next();
  });
  app.use(createProjectRoutes({ privatePagesDir: root }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const family = { headers: { 'x-test-role': 'family' }, redirect: 'manual' };
  try {
    for (const suffix of ['', '/', '/sol.html', '/layout-a.html', '/authors.json', '/archive/2026-10-22/', '/archive/2026-10-22/layout-a.html']) {
      const denied = await fetch(`${base}/projects/home-layouts${suffix}`, { headers: { Accept: 'application/json' } });
      assert.equal(denied.status, 403);
    }
    const redirect = await fetch(`${base}/projects/home-layouts`, family);
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get('location'), '/projects/home-layouts/');
    const index = await fetch(`${base}/projects/home-layouts/`, family);
    assert.equal(index.status, 200);
    assert.match(await index.text(), /Home concepts/);
    assert.match(index.headers.get('cache-control'), /no-store/);
    const plan = await fetch(`${base}/projects/home-layouts/sol.html`, family);
    assert.equal(plan.status, 200);
    assert.match(await plan.text(), /Current Sol plan/);
    const oldLink = await fetch(`${base}/projects/home-layouts/layout-a.html`, family);
    assert.equal(oldLink.status, 302);
    assert.equal(oldLink.headers.get('location'), '/projects/home-layouts/archive/2026-10-22/layout-a.html');
    const archiveRedirect = await fetch(`${base}/projects/home-layouts/archive/2026-10-22`, family);
    assert.equal(archiveRedirect.status, 302);
    assert.equal(archiveRedirect.headers.get('location'), '/projects/home-layouts/archive/2026-10-22/');
    const oldPlan = await fetch(`${base}/projects/home-layouts/archive/2026-10-22/layout-a.html`, family);
    assert.match(await oldPlan.text(), /Archived Plan A/);
    const authors = await fetch(`${base}/projects/home-layouts/archive/2026-10-22/authors.json`, family);
    assert.equal(authors.status, 200);
    assert.deepEqual(await authors.json(), { A: 'Designer' });
    for (const file of ['unlisted.html', '..%2Findex.html', 'opus.html', 'archive/2026-10-23/index.html', 'archive/2026-10-22/sol.html', 'archive/2026-10-22/..%2Findex.html']) {
      assert.equal((await fetch(`${base}/projects/home-layouts/${file}`, family)).status, 404);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
