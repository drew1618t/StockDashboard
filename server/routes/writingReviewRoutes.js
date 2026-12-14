const express = require('express');
const fs = require('fs');
const path = require('path');
const { renderArticleExport } = require('../writingPage');
const { escapeHtml } = require('../utils/html');
const { createRequireAuthor } = require('../middleware/requireAuthor');

/** Reuse the article reader with the agreed dark colors and review navigation. */
function renderReview(article, isIndex = false) {
  const theme = '<meta name="robots" content="noindex, nofollow">'
    + '<style>html{color-scheme:dark}body{background:#000;color:#fff;overflow-wrap:break-word;font-size:18px}'
    + 'h1,h2,h3,.byline strong,a{color:#fff}.header,.tag,.subtitle,.byline,.footer{color:#aaa}'
    + '.header,.rule,.footer{border-color:#333}nav{margin-bottom:28px;font-size:16px}</style>';
  const nav = '<nav><a href="/writing">Writing</a>'
    + (isIndex ? '' : ' &middot; <a href="/writing/review">Private reviews</a>') + '</nav>';
  return renderArticleExport(article)
    .replaceAll("Drew's Stock Journal", 'The Founder&#39;s Paradox')
    .replace('</head>', theme + '</head>')
    .replace('<body>', '<body>' + nav);
}

/** Serve explicit review snapshots only to Andrew, outside the article store and public assets. */
function createWritingReviewRoutes(options = {}) {
  const router = express.Router();
  const reviewDir = options.writingReviewDir || path.join(__dirname, '../../data/writing-reviews');
  router.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });
  router.use(options.requireAuthor || createRequireAuthor(options.authorEmail));

  // Only a fixed chapter filename can be resolved, never a supplied filesystem path.
  function readReview(slug) {
    if (!/^chapter-[1-9][0-9]*$/.test(slug)) return null;
    try {
      return JSON.parse(fs.readFileSync(path.join(reviewDir, slug + '.json'), 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }

  router.get('/', (req, res) => {
    const files = fs.existsSync(reviewDir) ? fs.readdirSync(reviewDir) : [];
    const reviews = files.filter(name => /^chapter-[1-9][0-9]*\.json$/.test(name))
      .map(name => readReview(name.slice(0, -5))).sort((a, b) => a.chapter - b.chapter);
    const body = reviews.length ? '<ul>' + reviews.map(review =>
      '<li><a href="/writing/review/chapter-' + Number(review.chapter) + '">'
      + escapeHtml(review.title) + '</a></li>').join('') + '</ul>' : '<p>No chapters ready for review.</p>';
    res.type('html').send(renderReview({ title: 'Private reviews', subtitle: 'Ready for your review',
      body, wordCount: reviews.reduce((sum, review) => sum + review.wordCount, 0),
      readMinutes: reviews.reduce((sum, review) => sum + review.readMinutes, 0) }, true));
  });

  router.get('/:slug', (req, res) => {
    const review = readReview(req.params.slug);
    if (!review) return res.status(404).type('text').send('Review not found.');
    return res.type('html').send(renderReview(review));
  });

  // Keep unknown nested paths behind the same author check and out of generic article routes.
  router.use((req, res) => res.status(404).type('text').send('Review not found.'));
  return router;
}

module.exports = { createWritingReviewRoutes };
