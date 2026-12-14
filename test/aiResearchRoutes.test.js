const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const { createApp } = require('../server/createApp');

/** Let requests reach the app without assigning an authenticated user. */
function anonymousAuth(req, res, next) { // eslint-disable-line no-unused-vars
  next();
}

/** Start an ephemeral HTTP server and close it after the supplied assertion callback. */
async function withServer(app, callback) {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await callback(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

/** Fetch a route without automatically following redirects. */
async function request(baseUrl, route, options = {}) {
  return fetch(`${baseUrl}${route}`, { redirect: 'manual', ...options });
}

/** Build a temporary catalogue containing published, draft, and nested report files. */
function createResearchFixture() {
  const contentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-research-routes-'));
  const publishedDir = path.join(contentDir, 'SITM', '2026-09-10');
  const olderDir = path.join(contentDir, 'SITM', '2026-08-01');
  const draftDir = path.join(contentDir, 'DRAFT', '2026-09-09');
  fs.mkdirSync(path.join(publishedDir, 'assets'), { recursive: true });
  fs.mkdirSync(olderDir, { recursive: true });
  fs.mkdirSync(draftDir, { recursive: true });

  fs.writeFileSync(path.join(publishedDir, 'report.html'), '<!doctype html><title>SiTime report</title><h1>Published report</h1>');
  fs.writeFileSync(path.join(publishedDir, 'evidence.html'), '<!doctype html><h1>Evidence</h1>');
  fs.writeFileSync(path.join(publishedDir, 'secret.txt'), 'not allowlisted');
  fs.writeFileSync(path.join(publishedDir, 'assets', 'quality-methodology.py'), 'print("quality")');
  fs.writeFileSync(path.join(olderDir, 'report.html'), '<!doctype html><h1>Older report</h1>');
  fs.writeFileSync(path.join(draftDir, 'report.html'), '<!doctype html><h1>Draft report</h1>');

  fs.writeFileSync(path.join(contentDir, 'index.json'), JSON.stringify([
    {
      ticker: 'SITM',
      date: '2026-09-10',
      title: 'SiTime company deep dive',
      summary: 'Products, growth drivers, financial quality and capacity.',
      status: 'published',
      files: ['report.html', 'evidence.html', 'assets/quality-methodology.py'],
    },
    {
      ticker: 'SITM',
      date: '2026-08-01',
      title: 'Older SiTime report',
      summary: 'An older published report.',
      status: 'published',
      files: ['report.html'],
    },
    {
      ticker: 'DRAFT',
      date: '2026-09-09',
      title: 'Unpublished draft',
      summary: 'This must remain private.',
      status: 'draft',
      files: ['report.html'],
    },
  ], null, 2));

  return contentDir;
}

test('anonymous visitors can read the library and filter it by uppercase ticker', async t => {
  const contentDir = createResearchFixture();
  t.after(() => fs.rmSync(contentDir, { recursive: true, force: true }));
  const app = createApp({ accessAuth: anonymousAuth, dependencies: { aiResearchContentDir: contentDir } });

  await withServer(app, async baseUrl => {
    const response = await request(baseUrl, '/writing/ai-research');
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.match(body, /<h1>AI Research Reports<\/h1>/);
    assert.match(body, /AI-generated research directed by Drew\./);
    assert.match(body, /Drew's Writing/);
    assert.match(body, /SiTime company deep dive/);
    assert.match(body, /Older SiTime report/);
    assert.doesNotMatch(body, /Unpublished draft/);
    assert.doesNotMatch(body, /<script/i);

    const filtered = await request(baseUrl, '/writing/ai-research?ticker=SITM');
    assert.equal(filtered.status, 200);
    assert.match(await filtered.text(), /Showing SITM reports/);

    const invalidFilter = await request(baseUrl, '/writing/ai-research?ticker=sitm');
    assert.equal(invalidFilter.status, 400);
    assert.match(await invalidFilter.text(), /must be uppercase/);
  });
});

test('anonymous visitors can read only published report files named by the manifest', async t => {
  const contentDir = createResearchFixture();
  t.after(() => fs.rmSync(contentDir, { recursive: true, force: true }));
  const app = createApp({ accessAuth: anonymousAuth, dependencies: { aiResearchContentDir: contentDir } });

  await withServer(app, async baseUrl => {
    const report = await request(baseUrl, '/writing/ai-research/SITM/2026-09-10/');
    assert.equal(report.status, 200);
    assert.match(await report.text(), /Published report/);

    const evidence = await request(baseUrl, '/writing/ai-research/SITM/2026-09-10/evidence.html');
    assert.equal(evidence.status, 200);
    assert.match(await evidence.text(), /Evidence/);

    const nestedAsset = await request(baseUrl, '/writing/ai-research/SITM/2026-09-10/assets/quality-methodology.py');
    assert.equal(nestedAsset.status, 200);
    assert.equal(await nestedAsset.text(), 'print("quality")');

    const directoryRedirect = await request(baseUrl, '/writing/ai-research/SITM/2026-09-10');
    assert.equal(directoryRedirect.status, 302);
    assert.equal(directoryRedirect.headers.get('location'), '/writing/ai-research/SITM/2026-09-10/');

    const reportRedirect = await request(baseUrl, '/writing/ai-research/SITM/2026-09-10/report.html');
    assert.equal(reportRedirect.status, 302);
    assert.equal(reportRedirect.headers.get('location'), '/writing/ai-research/SITM/2026-09-10/');
  });
});

test('drafts, unknown files, malformed identifiers, and traversal attempts return 404', async t => {
  const contentDir = createResearchFixture();
  t.after(() => fs.rmSync(contentDir, { recursive: true, force: true }));
  const app = createApp({ accessAuth: anonymousAuth, dependencies: { aiResearchContentDir: contentDir } });

  await withServer(app, async baseUrl => {
    const routes = [
      '/writing/ai-research/DRAFT/2026-09-09/',
      '/writing/ai-research/UNKNOWN/2026-09-10/',
      '/writing/ai-research/unknown',
      '/writing/ai-research/sitm/2026-09-10/',
      '/writing/ai-research/SITM/2026-02-30/',
      '/writing/ai-research/SITM/2026-09-10/secret.txt',
      '/writing/ai-research/SITM/2026-09-10/assets/',
      '/writing/ai-research/SITM/2026-09-10/%2e%2e%2fsecret.txt',
    ];

    for (const route of routes) {
      const response = await request(baseUrl, route, { headers: { accept: 'text/html' } });
      assert.equal(response.status, 404, route);
    }
  });
});

test('all existing writing, dashboard, and API routes remain authentication protected', async t => {
  const contentDir = createResearchFixture();
  t.after(() => fs.rmSync(contentDir, { recursive: true, force: true }));
  const app = createApp({ accessAuth: anonymousAuth, dependencies: { aiResearchContentDir: contentDir } });

  await withServer(app, async baseUrl => {
    for (const route of ['/writing', '/dashboard', '/api/me', '/api/writing']) {
      const response = await request(baseUrl, route, { headers: { accept: 'application/json' } });
      assert.equal(response.status, 401, route);
    }
  });
});
