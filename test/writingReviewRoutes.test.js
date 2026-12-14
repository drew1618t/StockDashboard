const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createWritingRoutes } = require('../server/routes/writingRoutes');

/** Exercise real writing-route ordering and privacy boundaries with isolated review data. */
test('chapter reviews are author-only and absent from normal writing and APIs', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-review-'));
  const secret = 'The secret chapter sentence.';
  fs.writeFileSync(path.join(dir, 'chapter-13.json'), JSON.stringify({ chapter: 13,
    title: 'Chapter 13: The Gap', body: secret, wordCount: 5, readMinutes: 1 }));
  const app = express();
  app.use((req, res, next) => {
    if (req.headers['x-test-email']) req.user = { email: req.headers['x-test-email'] };
    next();
  });
  app.use(createWritingRoutes({ writingReviewDir: dir,
    writingStore: { getArticles: () => [], getArticle: () => null } }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    for (const email of ['', 'friend@example.org', 'family@example.org']) {
      for (const url of ['/writing/review', '/writing/review/chapter-13', '/writing/review/chapter-13/export']) {
        const response = await fetch(base + url, { headers: { 'x-test-email': email } });
        assert.equal(response.status, 403);
        assert.equal((await response.text()).includes(secret), false);
        assert.match(response.headers.get('cache-control'), /no-store/);
      }
    }
    const headers = { 'x-test-email': 'drew1618t@gmail.com' };
    const response = await fetch(base + '/writing/review/chapter-13', { headers });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes('<p>' + secret + '</p>'));
    assert.ok(html.includes('background:#000'));
    assert.ok(html.includes('name="viewport"'));
    assert.ok(html.includes('Private reviews'));
    const listing = await fetch(base + '/writing/review', { headers });
    assert.ok((await listing.text()).includes('/writing/review/chapter-13'));
    const missing = await fetch(base + '/writing/review/chapter-99', { headers });
    assert.equal(missing.status, 404);
    for (const url of ['/writing', '/api/writing', '/api/writing?status=draft']) {
      const ordinary = await fetch(base + url, { headers });
      assert.equal((await ordinary.text()).includes(secret), false);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
