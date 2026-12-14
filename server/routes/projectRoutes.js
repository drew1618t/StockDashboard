const express = require('express');
const path = require('path');

const {
  findAgentWorkReport,
  listAgentWorkReports,
} = require('../agentWorkReports');
const {
  renderAgentWorkArchivePage,
  renderAgentWorkReportViewerPage,
  renderProjectsPage,
  renderSecuritySystemPage,
} = require('../agentWorkPages');
const { requireRole } = require('../auth/authorize');
const { renderFamilySectionPage } = require('../familyPages');
const { isPathUnder } = require('../utils/pathSafety');

function createProjectRoutes(options = {}) {
  const router = express.Router();
  const requireFamily = options.requireFamily || requireRole('family');

  router.get('/projects', (req, res) => {
    res.type('html').send(renderProjectsPage());
  });

  router.get('/projects/security-system', (req, res) => {
    res.type('html').send(renderSecuritySystemPage());
  });

  router.get('/projects/mosquito-trap', (req, res) => {
    res.sendFile(path.join(__dirname, '..', '..', 'public', 'project-assets', 'mosquito-trap.html'));
  });

  // Keep prior concepts addressable while limiting private content to known rounds and files.
  router.get(['/projects/home-layouts/archive/:round', '/projects/home-layouts/archive/:round/:fileName', '/projects/home-layouts', '/projects/home-layouts/:fileName'], requireFamily, (req, res) => {
    const archivedFiles = new Set(['index.html', 'layout-a.html', 'layout-b.html', 'layout-c.html', 'layout-d.html', 'authors.json', 'ranking.json']);
    const archiveBase = '/projects/home-layouts/archive/2026-10-22/';
    const round = req.params.round;
    if (round && round !== '2026-10-22') return res.sendStatus(404);
    if (!req.params.fileName && !req.path.endsWith('/')) {
      return res.redirect(302, round ? archiveBase : '/projects/home-layouts/');
    }
    const fileName = req.params.fileName || 'index.html';
    if (!round && fileName !== 'index.html' && archivedFiles.has(fileName)) {
      return res.redirect(302, archiveBase + fileName);
    }
    const allowedFiles = round ? archivedFiles : new Set(['index.html', 'sol.html', 'opus.html']);
    if (!allowedFiles.has(fileName)) return res.sendStatus(404);
    const privatePagesDir = options.privatePagesDir || path.join(__dirname, '..', '..', 'data', 'private-pages');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const contentDir = round ? path.join('home-layouts', 'archive', round) : 'home-layouts';
    return res.sendFile(path.join(privatePagesDir, contentDir, fileName), err => {
      if (err && !res.headersSent) res.status(404).type('text').send('Home layout file not found.');
    });
  });

  router.get('/projects/agent-work', requireFamily, (req, res) => {
    res.type('html').send(renderAgentWorkArchivePage(listAgentWorkReports(options)));
  });

  router.get('/projects/agent-work/view/:fileName', requireFamily, (req, res) => {
    const report = findAgentWorkReport(req.params.fileName, options);
    if (!report) {
      return res.status(404).type('html').send(
        renderFamilySectionPage('Report Not Found', 'The requested agent work report was not found.')
      );
    }
    res.type('html').send(renderAgentWorkReportViewerPage(report));
  });

  router.get('/projects/agent-work/report/:fileName', requireFamily, (req, res) => {
    const reportsDir = options.agentActivityReportsDir || process.env.AGENT_ACTIVITY_REPORTS_DIR || '/home/andrew/.openclaw/workspace/agent-activity/reports';
    const report = findAgentWorkReport(req.params.fileName, options);
    if (!report || !isPathUnder(reportsDir, report.fullPath)) {
      return res.status(404).type('html').send(
        renderFamilySectionPage('Report Not Found', 'The requested agent work report was not found.')
      );
    }
    return res.sendFile(report.fullPath);
  });

  // Family-only WoW Forever pages, built in the WoW Forever project (tools/build_wow_site.py)
  // and copied onto the server. They live outside public/ so the open static handler never
  // serves them. The hub holds the price check and vendor break-even; the guide is its own page.
  const wowPages = {
    '/projects/wow-forever': 'wow-forever.html',
    '/projects/wow-forever/leveling': 'wow-forever-leveling.html',
  };
  Object.entries(wowPages).forEach(([route, fileName]) => {
    router.get(route, requireFamily, (req, res) => {
      const privatePagesDir = options.privatePagesDir || path.join(__dirname, '..', '..', 'data', 'private-pages');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.sendFile(path.join(privatePagesDir, fileName), err => {
        if (err && !res.headersSent) {
          res.status(404).type('html').send(
            renderFamilySectionPage('Page Not Found', 'This WoW Forever page has not been copied to this server.')
          );
        }
      });
    });
  });

  return router;
}

function redirectLegacyFamilyProjectRoutes(req, res) {
  const suffix = req.originalUrl.slice('/family/projects'.length);
  res.redirect(302, `/projects${suffix}`);
}

module.exports = {
  createProjectRoutes,
  redirectLegacyFamilyProjectRoutes,
};
