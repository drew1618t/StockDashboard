const express = require('express');
const fs = require('fs');
const path = require('path');

const DEFAULT_CONTENT_DIR = path.join(__dirname, '..', '..', 'content', 'ai-research');
const TICKER_PATTERN = /^[A-Z][A-Z0-9.-]{0,14}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Escape catalogue text before inserting it into the public library HTML. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Return whether a ticker is a bounded, uppercase URL segment. */
function isValidTicker(value) {
  return typeof value === 'string' && TICKER_PATTERN.test(value);
}

/** Return whether a date is a real calendar date in YYYY-MM-DD form. */
function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Return whether a manifest file is a safe, normalized relative POSIX path. */
function isSafeManifestPath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 500) return false;
  if (value.includes('\\') || value.startsWith('/') || path.posix.normalize(value) !== value) return false;

  const segments = value.split('/');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') return false;
  }
  return true;
}

/** Validate one catalogue entry and copy only the fields used by the route. */
function normalizePublishedReport(entry) {
  if (!entry || entry.status !== 'published') return null;
  if (!isValidTicker(entry.ticker) || !isValidDate(entry.date)) return null;
  if (typeof entry.title !== 'string' || typeof entry.summary !== 'string') return null;
  if (!Array.isArray(entry.files) || entry.files.length === 0) return null;

  const files = [];
  for (const file of entry.files) {
    if (!isSafeManifestPath(file)) return null;
    if (!files.includes(file)) files.push(file);
  }
  if (!files.includes('report.html')) return null;

  return {
    ticker: entry.ticker,
    date: entry.date,
    title: entry.title,
    summary: entry.summary,
    files,
  };
}

/** Load the public catalogue and discard drafts or malformed entries. */
function loadPublishedReports(contentDir) {
  const cataloguePath = path.join(contentDir, 'index.json');
  let raw;
  try {
    raw = fs.readFileSync(cataloguePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const catalogue = JSON.parse(raw);
  if (!Array.isArray(catalogue)) return [];

  const reports = [];
  for (const entry of catalogue) {
    const report = normalizePublishedReport(entry);
    if (report) reports.push(report);
  }
  return reports;
}

/** Sort newest reports first, then make ticker and title ordering stable. */
function compareReports(left, right) {
  return right.date.localeCompare(left.date)
    || left.ticker.localeCompare(right.ticker)
    || left.title.localeCompare(right.title);
}

/** Render the standalone public report library with no external assets. */
function renderAiResearchLibrary(reports, tickerFilter) {
  const visibleReports = [];
  for (const report of reports) {
    if (!tickerFilter || report.ticker === tickerFilter) visibleReports.push(report);
  }
  visibleReports.sort(compareReports);

  let rows = '';
  for (const report of visibleReports) {
    const reportUrl = `/writing/ai-research/${encodeURIComponent(report.ticker)}/${encodeURIComponent(report.date)}/`;
    rows += `
      <li>
        <div class="report-heading"><a href="${reportUrl}">${escapeHtml(report.title)}</a><span>${escapeHtml(report.ticker)} · ${escapeHtml(report.date)}</span></div>
        <p>${escapeHtml(report.summary)}</p>
      </li>`;
  }

  if (!rows) {
    rows = '<li class="empty">No published reports found.</li>';
  }

  const filterLabel = tickerFilter
    ? `<p class="filter">Showing ${escapeHtml(tickerFilter)} reports. <a href="/writing/ai-research">View all</a></p>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AI Research Reports</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body { margin: 0; background: #000; color: #fff; font: 16px/1.55 Arial, sans-serif; }
    main { width: min(920px, calc(100% - 32px)); margin: 0 auto; padding: 48px 0 72px; }
    nav { margin-bottom: 44px; }
    a { color: #fff; text-underline-offset: 3px; }
    h1 { margin: 0 0 8px; font-size: clamp(2rem, 6vw, 4rem); line-height: 1; letter-spacing: -0.04em; }
    .intro, .filter, li p { color: #b8b8b8; }
    .intro { margin: 0 0 40px; }
    .filter { margin: -20px 0 32px; }
    ol { margin: 0; padding: 0; list-style: none; border-top: 1px solid #444; }
    li { padding: 22px 0; border-bottom: 1px solid #444; }
    .report-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 24px; }
    .report-heading a { font-size: 1.18rem; font-weight: 700; }
    .report-heading span { flex: 0 0 auto; color: #ddd; font: 0.82rem/1.4 ui-monospace, monospace; }
    li p { max-width: 720px; margin: 7px 0 0; }
    .empty { color: #b8b8b8; }
    @media (max-width: 620px) { .report-heading { display: block; } .report-heading span { display: block; margin-top: 5px; } }
  </style>
</head>
<body>
  <main>
    <nav><a href="/writing">Drew's Writing</a></nav>
    <h1>AI Research Reports</h1>
    <p class="intro">AI-generated research directed by Drew.</p>
    ${filterLabel}
    <ol>${rows}
    </ol>
  </main>
</body>
</html>`;
}

/** Find a published report by its validated route identifiers. */
function findPublishedReport(contentDir, ticker, date) {
  if (!isValidTicker(ticker) || !isValidDate(date)) return null;
  const reports = loadPublishedReports(contentDir);
  for (const report of reports) {
    if (report.ticker === ticker && report.date === date) return report;
  }
  return null;
}

/** Return whether a resolved file remains strictly inside its intended directory. */
function isPathInside(parentDir, childPath) {
  const relative = path.relative(parentDir, childPath);
  return relative !== '' && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

/** Resolve an allowlisted file and reject missing files, directories, and symlink escapes. */
function resolveAllowedFile(contentDir, report, requestedFile) {
  if (!isSafeManifestPath(requestedFile) || !report.files.includes(requestedFile)) return null;

  const reportDir = path.resolve(contentDir, report.ticker, report.date);
  const candidate = path.resolve(reportDir, ...requestedFile.split('/'));
  if (!isPathInside(reportDir, candidate)) return null;

  try {
    const realContentDir = fs.realpathSync(contentDir);
    const realReportDir = fs.realpathSync(reportDir);
    const realCandidate = fs.realpathSync(candidate);
    if (!isPathInside(realContentDir, realReportDir)) return null;
    if (!isPathInside(realReportDir, realCandidate)) return null;
    if (!fs.statSync(realCandidate).isFile()) return null;
    return realCandidate;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

/** Send a small public 404 response without falling through to protected routes. */
function sendNotFound(res) {
  return res.status(404).type('text').send('AI research report not found.');
}

/** Create the narrowly scoped public AI research routes. */
function createAiResearchRoutes(options = {}) {
  const contentDir = path.resolve(options.aiResearchContentDir || DEFAULT_CONTENT_DIR);
  const router = express.Router({ caseSensitive: true, strict: true });

  /** Render the full library or an exact uppercase ticker subset. */
  function showLibrary(req, res) {
    const hasTickerFilter = req.query.ticker !== undefined;
    if (hasTickerFilter && !isValidTicker(req.query.ticker)) {
      return res.status(400).type('text').send('Ticker filter must be uppercase.');
    }

    const tickerFilter = hasTickerFilter ? req.query.ticker : null;
    const reports = loadPublishedReports(contentDir);
    return res.type('html').send(renderAiResearchLibrary(reports, tickerFilter));
  }

  /** Redirect the optional library trailing slash to one canonical URL. */
  function redirectLibrary(req, res) {
    return res.redirect(302, '/writing/ai-research');
  }

  /** Redirect a valid report directory to its canonical trailing-slash URL. */
  function redirectReportDirectory(req, res) {
    const report = findPublishedReport(contentDir, req.params.ticker, req.params.date);
    if (!report) return sendNotFound(res);
    return res.redirect(302, `/writing/ai-research/${report.ticker}/${report.date}/`);
  }

  /** Serve the allowlisted report.html file at the canonical directory URL. */
  function showReport(req, res) {
    const report = findPublishedReport(contentDir, req.params.ticker, req.params.date);
    if (!report) return sendNotFound(res);
    const reportPath = resolveAllowedFile(contentDir, report, 'report.html');
    if (!reportPath) return sendNotFound(res);
    return res.sendFile(reportPath);
  }

  /** Serve one exact manifest file or canonicalize a direct report.html request. */
  function showReportFile(req, res) {
    const report = findPublishedReport(contentDir, req.params.ticker, req.params.date);
    if (!report) return sendNotFound(res);

    const requestedFile = req.params[0];
    if (requestedFile === 'report.html') {
      return res.redirect(302, `/writing/ai-research/${report.ticker}/${report.date}/`);
    }

    const filePath = resolveAllowedFile(contentDir, report, requestedFile);
    if (!filePath) return sendNotFound(res);
    return res.sendFile(filePath);
  }

  /** Keep every other GET below the public prefix from falling into authenticated routes. */
  function showUnknownAiResearchRoute(req, res) { // eslint-disable-line no-unused-vars
    return sendNotFound(res);
  }

  router.get('/writing/ai-research', showLibrary);
  router.get('/writing/ai-research/', redirectLibrary);
  router.get('/writing/ai-research/:ticker/:date', redirectReportDirectory);
  router.get('/writing/ai-research/:ticker/:date/', showReport);
  router.get('/writing/ai-research/:ticker/:date/*', showReportFile);
  router.get('/writing/ai-research/*', showUnknownAiResearchRoute);

  return router;
}

module.exports = {
  createAiResearchRoutes,
};
