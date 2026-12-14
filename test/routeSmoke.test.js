const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createApp } = require('../server/createApp');

function makeAuth(role = 'family') {
  return (req, res, next) => {
    req.user = {
      email: role === 'family' ? 'drew1618t@gmail.com' : 'friend@example.org',
      role,
    };
    next();
  };
}

function makeDeps() {
  return {
    dataLoader: {
      getCompanies() {
        return [{
          ticker: 'TEST',
          price: 10,
          calculated: {},
        }];
      },
      getCompany(ticker) {
        return {
          company: {
            ticker: ticker.toUpperCase(),
            price: 10,
            calculated: {},
          },
          analysis: null,
          rawMarkdown: '',
        };
      },
      getAvailableTickers() {
        return { portfolio: ['TEST'], available: ['MOCK'] };
      },
      getNonPortfolioCompanies() {
        return [{
          ticker: 'MOCK',
          price: 20,
          qualityScore: 71,
          calculated: {},
        }];
      },
      getPortfolioHoldings() {
        return [{ ticker: 'TEST', shares: 1 }];
      },
      getLastLoadTime() {
        return '2026-04-14T00:00:00.000Z';
      },
      refresh() {
        return this.getCompanies();
      },
    },
    sheetsPoller: {
      getLiveData() {
        return { stocks: [] };
      },
      async forceRefresh() {
        return { stocks: [] };
      },
    },
    requestTracker: {
      getRequests() {
        return [];
      },
      addRequest(ticker) {
        return { ticker, count: 1 };
      },
    },
    taxStore: {
      async getTaxes() {
        return {
          taxYear: 2026,
          summary: {},
          planner: {},
          positions: [],
          realizedSales: [],
          attentionItems: [],
        };
      },
      updateCarryoverLoss() {
        return { carryoverLoss: 0 };
      },
      updateSaleConfirmation() {
        return { confirmed: true };
      },
      updatePlanner() {
        return {};
      },
    },
    writingStore: {
      getArticles() {
        return [];
      },
      getArticle() {
        return null;
      },
      createArticle(data) {
        return data.title ? { id: 'article-1', slug: 'article-1', ...data } : null;
      },
      updateArticle() {
        return { id: 'article-1' };
      },
      deleteArticle() {
        return true;
      },
    },
    writingAnalytics: {
      getAnalytics() {
        return { totalViews: 0, articleStats: [] };
      },
      recordView() {},
    },
  };
}

function makeAnimalStoreDeps() {
  const deps = makeDeps();
  deps.getPetStore = () => ({
    getSummary() {
      return {
        total: 1,
        activePets: 1,
        activeMeds: 1,
        overdueDoses: [{
          log_id: 11,
          pet_id: 1,
          pet_name: 'Molly',
          animal_type: 'dog',
          medication_id: 21,
          kind: 'preventative',
          name: 'Flea and tick',
          dosage: '1 chew',
          scheduled_datetime: '2026-04-18 09:00:00',
          overdue: 1,
        }],
        dueTodayDoses: [],
        completedTodayDoses: [],
      };
    },
  });
  deps.getPigeonStore = () => ({
    getSummary() {
      return {
        total: 1,
        activeBirds: 1,
        activeMeds: 1,
        overdueDoses: [],
        dueTodayDoses: [{
          log_id: 12,
          bird_id: 2,
          bird_name: 'Blue',
          case_number: 'PG-1',
          species: 'Feral Pigeon',
          medication_id: 22,
          kind: 'medication',
          name: 'Baytril',
          dosage: '0.1ml',
          scheduled_datetime: '2026-04-18 20:00:00',
          overdue: 0,
        }],
        completedTodayDoses: [{
          log_id: 13,
          bird_id: 2,
          bird_name: 'Blue',
          case_number: 'PG-1',
          species: 'Feral Pigeon',
          medication_id: 23,
          kind: 'supplement',
          name: 'Calcium',
          dosage: 'pinch',
          scheduled_datetime: '2026-04-18 08:00:00',
          completed_datetime: '2026-04-18 08:05:00',
          overdue: 0,
        }],
      };
    },
  });
  return deps;
}

async function withServer(app, fn) {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

async function request(baseUrl, path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    redirect: 'manual',
    ...options,
  });
  const contentType = res.headers.get('content-type') || '';
  const body = contentType.includes('application/json')
    ? await res.json()
    : await res.text();
  return { res, body };
}

test('/api/me returns authenticated user metadata', async () => {
  const app = createApp({ accessAuth: makeAuth('family'), dependencies: makeDeps() });
  await withServer(app, async baseUrl => {
    const { res, body } = await request(baseUrl, '/api/me');
    assert.equal(res.status, 200);
    assert.equal(body.authenticated, true);
    assert.equal(body.email, 'drew1618t@gmail.com');
    assert.equal(body.role, 'family');
  });
});

test('/api/portfolio returns portfolio shape', async () => {
  const app = createApp({ accessAuth: makeAuth('family'), dependencies: makeDeps() });
  await withServer(app, async baseUrl => {
    const { res, body } = await request(baseUrl, '/api/portfolio');
    assert.equal(res.status, 200);
    assert.equal(body.count, 1);
    assert.equal(body.companies[0].ticker, 'TEST');
    assert.deepEqual(body.holdings, [{ ticker: 'TEST', shares: 1 }]);
  });
});

test('/api/non-portfolio-companies returns watchlist candidates', async () => {
  const app = createApp({ accessAuth: makeAuth('family'), dependencies: makeDeps() });
  await withServer(app, async baseUrl => {
    const { res, body } = await request(baseUrl, '/api/non-portfolio-companies');
    assert.equal(res.status, 200);
    assert.equal(body.count, 1);
    assert.equal(body.companies[0].ticker, 'MOCK');
    assert.equal(body.companies[0].qualityScore, 71);
  });
});

test('/api refresh endpoints are family-only', async () => {
  const generalApp = createApp({ accessAuth: makeAuth('general'), dependencies: makeDeps() });
  await withServer(generalApp, async baseUrl => {
    const refresh = await request(baseUrl, '/api/refresh', {
      headers: { accept: 'application/json' },
    });
    assert.equal(refresh.res.status, 403);
    assert.match(refresh.body.error, /family tier/);

    const liveRefresh = await request(baseUrl, '/api/live-portfolio/refresh', {
      headers: { accept: 'application/json' },
    });
    assert.equal(liveRefresh.res.status, 403);
    assert.match(liveRefresh.body.error, /family tier/);
  });

  const familyApp = createApp({ accessAuth: makeAuth('family'), dependencies: makeDeps() });
  await withServer(familyApp, async baseUrl => {
    const refresh = await request(baseUrl, '/api/refresh');
    assert.equal(refresh.res.status, 200);
    assert.equal(refresh.body.message, 'Data refreshed');

    const liveRefresh = await request(baseUrl, '/api/live-portfolio/refresh');
    assert.equal(liveRefresh.res.status, 200);
    assert.deepEqual(liveRefresh.body.stocks, []);
  });
});

test('/api/family/taxes is blocked for non-family users and allowed for family users', async () => {
  const generalApp = createApp({ accessAuth: makeAuth('general'), dependencies: makeDeps() });
  await withServer(generalApp, async baseUrl => {
    const { res, body } = await request(baseUrl, '/api/family/taxes', {
      headers: { accept: 'application/json' },
    });
    assert.equal(res.status, 403);
    assert.match(body.error, /family tier/);
  });

  const familyApp = createApp({ accessAuth: makeAuth('family'), dependencies: makeDeps() });
  await withServer(familyApp, async baseUrl => {
    const { res, body } = await request(baseUrl, '/api/family/taxes');
    assert.equal(res.status, 200);
    assert.equal(body.taxYear, 2026);
  });
});

test('/writing and /family render without crashing', async () => {
  const app = createApp({ accessAuth: makeAuth('family'), dependencies: makeDeps() });
  await withServer(app, async baseUrl => {
    const writing = await request(baseUrl, '/writing');
    assert.equal(writing.res.status, 200);
    assert.match(writing.body, /Drew's Stock Journal/);
    assert.match(writing.body, /\/css\/writing\.css/);
    assert.match(writing.body, /\/js\/writing\.js/);

    const family = await request(baseUrl, '/family');
    assert.equal(family.res.status, 200);
    assert.match(family.body, /Taylor Family Hub/);
    assert.match(family.body, /\/css\/familyHub\.css/);
    assert.match(family.body, /\/js\/familyHub\.js/);
    assert.match(family.body, /href="\/projects"/);
    assert.match(family.body, /href="\/dashboard#private"/);
  });
});

test('/dashboard separates private investing from the Family Hub and keeps taxes in Private', async () => {
  const app = createApp({ accessAuth: makeAuth('family'), dependencies: makeDeps() });
  await withServer(app, async baseUrl => {
    const dashboard = await request(baseUrl, '/dashboard');
    assert.equal(dashboard.res.status, 200);
    assert.match(dashboard.body, /href="#private"[^>]+data-dashboard="private"/);
    assert.match(dashboard.body, /href="\/family"[^>]+id="family-hub-nav-link"/);
    assert.match(dashboard.body, /\/js\/dashboards\/familyInvesting\.js/);
    assert.match(dashboard.body, /\/js\/components\/privateNav\.js/);
    assert.match(dashboard.body, /\/js\/components\/workbookViewer\.js/);
    assert.match(dashboard.body, /\/js\/dashboards\/privateTracker\.js/);
    assert.match(dashboard.body, /\/js\/dashboards\/privateStudy\.js/);
    assert.doesNotMatch(dashboard.body, /id="taxes-nav-link"/);
  });
});

test('/api/family/investments exposes protected private workbook summaries', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'private-investment-data-'));
  fs.writeFileSync(path.join(dataDir, 'tracker.json'), JSON.stringify({
    asOf: '2026-07-28',
    summary: { totalPortfolio: 123 },
  }));
  const dependencies = { ...makeDeps(), privateInvestmentDataDir: dataDir };

  const generalApp = createApp({ accessAuth: makeAuth('general'), dependencies });
  await withServer(generalApp, async baseUrl => {
    const result = await request(baseUrl, '/api/family/investments/tracker', {
      headers: { accept: 'application/json' },
    });
    assert.equal(result.res.status, 403);
    assert.match(result.body.error, /family tier/);
  });

  const familyApp = createApp({ accessAuth: makeAuth('family'), dependencies });
  await withServer(familyApp, async baseUrl => {
    const tracker = await request(baseUrl, '/api/family/investments/tracker');
    assert.equal(tracker.res.status, 200);
    assert.equal(tracker.body.summary.totalPortfolio, 123);
    assert.equal(tracker.res.headers.get('cache-control'), 'private, no-store');

    const unknown = await request(baseUrl, '/api/family/investments/unknown');
    assert.equal(unknown.res.status, 404);

    const missing = await request(baseUrl, '/api/family/investments/study');
    assert.equal(missing.res.status, 503);
  });
});

test('/family investments page and workbook downloads are family-only', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'family-investments-'));
  const trackerPath = path.join(tempRoot, 'tracker.xlsx');
  const studyPath = path.join(tempRoot, 'study.xlsx');
  fs.writeFileSync(trackerPath, 'tracker');
  fs.writeFileSync(studyPath, 'study');

  const investmentDocuments = {
    tracker: {
      fileName: 'tracker.xlsx',
      label: 'Portfolio Tracker',
      description: 'Private account data.',
      relativePath: 'tracker.xlsx',
    },
    study: {
      fileName: 'study.xlsx',
      label: 'Success Study',
      description: 'Private account research.',
      relativePath: 'study.xlsx',
    },
  };
  const dependencies = { ...makeDeps(), rootDir: tempRoot, investmentDocuments };

  const generalApp = createApp({ accessAuth: makeAuth('general'), dependencies });
  await withServer(generalApp, async baseUrl => {
    const page = await request(baseUrl, '/family/investments', {
      headers: { accept: 'application/json' },
    });
    assert.equal(page.res.status, 403);
    assert.match(page.body.error, /family tier/);

    const file = await request(baseUrl, '/family/investments/files/tracker', {
      headers: { accept: 'application/json' },
    });
    assert.equal(file.res.status, 403);
    assert.match(file.body.error, /family tier/);
  });

  const familyApp = createApp({ accessAuth: makeAuth('family'), dependencies });
  await withServer(familyApp, async baseUrl => {
    const page = await request(baseUrl, '/family/investments');
    assert.equal(page.res.status, 200);
    assert.match(page.body, /Family Portfolio/);
    assert.match(page.body, /id="tracker"/);
    assert.equal(page.res.headers.get('cache-control'), 'private, no-store');

    const file = await request(baseUrl, '/family/investments/files/tracker');
    assert.equal(file.res.status, 200);
    assert.equal(file.body, 'tracker');
    assert.match(file.res.headers.get('content-disposition'), /tracker\.xlsx/);
    assert.equal(file.res.headers.get('cache-control'), 'private, no-store');
  });
});

test('/family animals pages render and old pigeons route redirects', async () => {
  const app = createApp({ accessAuth: makeAuth('family'), dependencies: makeAnimalStoreDeps() });
  await withServer(app, async baseUrl => {
    const animals = await request(baseUrl, '/family/animals');
    assert.equal(animals.res.status, 200);
    assert.match(animals.body, /<title>Animals<\/title>/);
    assert.match(animals.body, /\/js\/animals\.js/);

    const pets = await request(baseUrl, '/family/animals/pets');
    assert.equal(pets.res.status, 200);
    assert.match(pets.body, /<title>Pets<\/title>/);
    assert.match(pets.body, /\/js\/pets\.js/);

    const pigeons = await request(baseUrl, '/family/animals/pigeons');
    assert.equal(pigeons.res.status, 200);
    assert.match(pigeons.body, /<title>Pigeons<\/title>/);
    assert.match(pigeons.body, /href="\/family\/animals"/);

    const oldPigeons = await request(baseUrl, '/family/pigeons');
    assert.equal(oldPigeons.res.status, 302);
    assert.equal(oldPigeons.res.headers.get('location'), '/family/animals/pigeons');
  });
});

test('/projects pages are visible to authenticated users while agent work logs are family-only', async () => {
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-work-reports-'));
  fs.writeFileSync(path.join(reportsDir, 'daily-agent-work-log-2026-05-26.html'), '<!doctype html><title>Daily</title><h1>May 26</h1>');
  fs.writeFileSync(path.join(reportsDir, 'weekly-agent-work-log-2026-05-25-to-2026-05-31.html'), '<!doctype html><title>Weekly</title><h1>Week</h1>');
  fs.writeFileSync(path.join(reportsDir, 'monthly-agent-work-log-2026-05.html'), '<!doctype html><title>Monthly</title><h1>May</h1>');
  fs.writeFileSync(path.join(reportsDir, 'yearly-agent-work-log-2026.html'), '<!doctype html><title>Yearly</title><h1>2026</h1>');
  fs.writeFileSync(path.join(reportsDir, 'not-a-report.html'), '<h1>Ignore</h1>');

  try {
    const generalApp = createApp({ accessAuth: makeAuth('general'), dependencies: { ...makeDeps(), agentActivityReportsDir: reportsDir } });
    await withServer(generalApp, async baseUrl => {
      const hub = await request(baseUrl, '/projects');
      assert.equal(hub.res.status, 200);
      assert.match(hub.body, /Agent Work Logs/);
      assert.match(hub.body, /Security System/);
      assert.match(hub.body, /DIY CO2 Mosquito Trap/);
      assert.match(hub.body, /5 entries/);
      assert.match(hub.body, /Home Layouts/);
      assert.match(hub.body, /WoW Forever/);

      const security = await request(baseUrl, '/projects/security-system');
      assert.equal(security.res.status, 200);
      assert.match(security.body, /Security System/);

      const mosquitoTrap = await request(baseUrl, '/projects/mosquito-trap');
      assert.equal(mosquitoTrap.res.status, 200);
      assert.match(mosquitoTrap.body, /Mosquito Trap/);

      const legacyHub = await request(baseUrl, '/family/projects');
      assert.equal(legacyHub.res.status, 302);
      assert.equal(legacyHub.res.headers.get('location'), '/projects');

      const legacySecurity = await request(baseUrl, '/family/projects/security-system');
      assert.equal(legacySecurity.res.status, 302);
      assert.equal(legacySecurity.res.headers.get('location'), '/projects/security-system');

      const blocked = await request(baseUrl, '/projects/agent-work', {
        headers: { accept: 'application/json' },
      });
      assert.equal(blocked.res.status, 403);

      const reportBlocked = await request(baseUrl, '/projects/agent-work/report/daily-agent-work-log-2026-05-26.html', {
        headers: { accept: 'application/json' },
      });
      assert.equal(reportBlocked.res.status, 403);
    });

    const familyApp = createApp({ accessAuth: makeAuth('family'), dependencies: { ...makeDeps(), agentActivityReportsDir: reportsDir } });
    await withServer(familyApp, async baseUrl => {
      const home = await request(baseUrl, '/');
      assert.equal(home.res.status, 200);
      assert.match(home.body, /href="\/projects"/);

      const hub = await request(baseUrl, '/projects');
      assert.equal(hub.res.status, 200);
      assert.match(hub.body, /Agent Work Logs/);
      assert.match(hub.body, /Security System/);
      assert.match(hub.body, /DIY CO2 Mosquito Trap/);
      assert.match(hub.body, /5 entries/);
      assert.match(hub.body, /Home Layouts/);
      assert.match(hub.body, /WoW Forever/);

      const security = await request(baseUrl, '/projects/security-system');
      assert.equal(security.res.status, 200);
      assert.match(security.body, /Security System/);
      assert.match(security.body, /Frigate/);
      assert.match(security.body, /8 cameras/);
      assert.match(security.body, /10\.0\.10\.0\/24/);
      assert.match(security.body, /Lot 23A Map/);

      const archive = await request(baseUrl, '/projects/agent-work');
      assert.equal(archive.res.status, 200);
      assert.match(archive.body, /Daily 2026-05-26/);
      assert.match(archive.body, /Weekly 2026-05-25 to 2026-05-31/);
      assert.match(archive.body, /Monthly 2026-05/);
      assert.match(archive.body, /Yearly 2026/);
      assert.doesNotMatch(archive.body, /not-a-report/);

      const viewer = await request(baseUrl, '/projects/agent-work/view/daily-agent-work-log-2026-05-26.html');
      assert.equal(viewer.res.status, 200);
      assert.match(viewer.body, /viewer-frame/);

      const raw = await request(baseUrl, '/projects/agent-work/report/daily-agent-work-log-2026-05-26.html');
      assert.equal(raw.res.status, 200);
      assert.match(raw.body, /May 26/);

      const weeklyRaw = await request(baseUrl, '/projects/agent-work/report/weekly-agent-work-log-2026-05-25-to-2026-05-31.html');
      assert.equal(weeklyRaw.res.status, 200);
      assert.match(weeklyRaw.body, /Week/);

      const legacyArchive = await request(baseUrl, '/family/projects/agent-work');
      assert.equal(legacyArchive.res.status, 302);
      assert.equal(legacyArchive.res.headers.get('location'), '/projects/agent-work');

      const invalid = await request(baseUrl, '/projects/agent-work/report/..%2Fsecret.html');
      assert.equal(invalid.res.status, 404);
    });
  } finally {
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});

test('/api/family/animals/summary returns combined pets and pigeons shape', async () => {
  const app = createApp({ accessAuth: makeAuth('family'), dependencies: makeAnimalStoreDeps() });
  await withServer(app, async baseUrl => {
    const { res, body } = await request(baseUrl, '/api/family/animals/summary');
    assert.equal(res.status, 200);
    assert.equal(body.pets.total, 1);
    assert.equal(body.pigeons.total, 1);
    assert.equal(body.dueItems.length, 2);
    assert.equal(body.overdueCount, 1);
    assert.equal(body.completedItems.length, 1);
    assert.deepEqual(body.dueItems.map(item => item.source).sort(), ['pet', 'pigeon']);
  });
});

test('/family/animals and animals API are blocked for non-family users', async () => {
  const app = createApp({ accessAuth: makeAuth('general'), dependencies: makeAnimalStoreDeps() });
  await withServer(app, async baseUrl => {
    const page = await request(baseUrl, '/family/animals', {
      headers: { accept: 'application/json' },
    });
    assert.equal(page.res.status, 403);

    const api = await request(baseUrl, '/api/family/animals/summary', {
      headers: { accept: 'application/json' },
    });
    assert.equal(api.res.status, 403);
  });
});

test('unknown app routes fall back to dashboard html', async () => {
  const app = createApp({ accessAuth: makeAuth('family'), dependencies: makeDeps() });
  await withServer(app, async baseUrl => {
    const { res, body } = await request(baseUrl, '/unknown-dashboard-route');
    assert.equal(res.status, 200);
    assert.match(body, /Portfolio Dashboard/);
  });
});

test('home page renders authenticated family links instead of static public index', async () => {
  const app = createApp({ accessAuth: makeAuth('family'), dependencies: makeDeps() });
  await withServer(app, async baseUrl => {
    const { res, body } = await request(baseUrl, '/');
    assert.equal(res.status, 200);
    assert.match(body, /Access Tier <strong>Family<\/strong>/);
    assert.match(body, /1 company tracked/);
    assert.doesNotMatch(body, /Eleven companies tracked/);
    assert.match(body, /href="\/writing"/);
    assert.doesNotMatch(body, /id="access-role">General/);
  });
});

test('/projects/wow-forever hub and leveling guide are family-only and served outside public/', async () => {
  const privatePagesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'private-pages-'));
  fs.writeFileSync(path.join(privatePagesDir, 'wow-forever.html'), '<!DOCTYPE html><title>WoW hub</title>');
  fs.writeFileSync(path.join(privatePagesDir, 'wow-forever-leveling.html'), '<!DOCTYPE html><title>WoW guide</title>');
  const dependencies = { ...makeDeps(), privatePagesDir };

  const generalApp = createApp({ accessAuth: makeAuth('general'), dependencies });
  await withServer(generalApp, async baseUrl => {
    for (const url of ['/projects/wow-forever', '/projects/wow-forever/leveling']) {
      const result = await request(baseUrl, url, { headers: { Accept: 'application/json' } });
      assert.equal(result.res.status, 403);
    }
  });

  const familyApp = createApp({ accessAuth: makeAuth('family'), dependencies });
  await withServer(familyApp, async baseUrl => {
    const hub = await request(baseUrl, '/projects/wow-forever');
    assert.equal(hub.res.status, 200);
    assert.match(hub.body, /WoW hub/);
    const guide = await request(baseUrl, '/projects/wow-forever/leveling');
    assert.equal(guide.res.status, 200);
    assert.match(guide.body, /WoW guide/);
  });

  // A page that was never copied to the server gets the friendly 404, not a stack trace.
  fs.rmSync(path.join(privatePagesDir, 'wow-forever-leveling.html'));
  await withServer(createApp({ accessAuth: makeAuth('family'), dependencies }), async baseUrl => {
    const missing = await request(baseUrl, '/projects/wow-forever/leveling');
    assert.equal(missing.res.status, 404);
    assert.match(missing.body, /not been copied/);
  });
});
