# AI Research Reports

Writing links to two distinct collections: Drew's Writing uses the existing
article store, and AI Research Reports serves pre-rendered company reports.
The dashboard's company view links to the AI library filtered by ticker.

The public application routes are `/writing/ai-research` and dated report paths
such as `/writing/ai-research/SITM/2026-09-10/`. They run before app authentication
and serve only published entries and exact file names in
`content/ai-research/index.json`. Other Writing, dashboard and API routes retain
authentication. Cloudflare Access separately protects the current `drewt.uk`
hostname; app-public does not mean publicly accessible through that outer gate.
As deployed on September 10, report visitors still use the existing site login.

## Publish a WPR company report

Follow [WPR's publishing guide](../../WPR/docs/deep-dive-publication.md) and its
shared `scripts/publish_deep_dive.py` helper when Drew requests publication or a
push to the Pi. WPR owns packaging, connection configuration, catalogue backup,
content deployment and live verification. Per-report scripts and the original
SiTime-only `scripts/package-ai-report.py` remain historical references.

The helper publishes new dated destinations; it refuses existing reports until
they have been inspected. Changes to the application's routes or authentication
still follow StockDashboard's own development/deployment workflow. Preserve
unrelated working-tree and runtime-data changes.

Reports and downloadable Markdown carry the AI authorship disclosure. Add
"Reviewed by Drew" only after he explicitly confirms reviewing that version.
Keep AI reports out of the normal article store, whose byline is Drew.
