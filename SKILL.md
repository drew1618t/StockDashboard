---
name: drew-design-preferences
description: Explore frontend designs with Drew through early, distinct visual mockups, then approve a winner before editing real components. Use for non-trivial requests to design, redesign, or style a website, page, component, UI, layout, or frontend copy. Do not use for disposable utility HTML created only to inspect or compare information.
---

# Drew's Collaborative Design Exploration

Make the designs visible early. Once Drew supplies or agrees to a concept count,
build that many mockups in the same work pass. Use known constraints and sensible
design judgment; written briefs and style questionnaires are not prerequisites.
Keep real application components unchanged until Drew approves a winning
direction and authorizes implementation.

## Out of scope: disposable utility HTML

For a throwaway HTML page used only to inspect or compare information, apply the
standing visual defaults and build it directly. If Drew later asks to develop
it into a real UI, use the exploration workflow below.

## 1. Establish enough context to build

Read the current global visual defaults and project design rules. Apply explicit
overrides from the conversation, preserve known bans, and reuse decisions already
made. Defaults apply without requiring Drew to accept them again.

Inspect only enough of the current interface to understand its content,
structure, constraints, and reusable assets. Briefly state the working direction
and any material assumptions, then proceed.

Additional style bans and inspiration are optional input. When absent, assume no
additional bans and choose directions consistent with the known constraints.
Ask only when missing information or a conflict prevents a useful mockup; do not
turn routine aesthetic choices into approval gates.

Use Drew's requested concept count immediately. If no count is given, recommend
one and ask once: typically 3 for a defined direction, 5 for broad exploration,
or 2 for focused iteration. Honor an explicit count without reconfirming it.

This step is complete when the count is known and there is enough context to
make useful visual alternatives. For example, after "three concepts," proceed
directly to building three mockups even if an earlier optional question about
banned styles went unanswered.

## 2. Build and inspect the mockups

Build one realistic static HTML demo per concept. Work out the design rationale
while building; do not stop for written-brief approval or sequential concept
review unless Drew explicitly requests that process.

- Make concepts structurally different, not merely palette swaps.
- Cover the requested design scope with comparable, relevant content.
- Use one clearly named HTML file per concept, with inline CSS and JavaScript.
- Avoid build and runtime dependencies. Reuse relevant assets and provide local
  fallbacks for fonts loaded from a remote CDN.
- Keep project-specific preferences local unless Drew asks to make them permanent.
- Keep demos separate from real application components.
- Render and inspect each demo at desktop and narrow viewport sizes, respecting
  any testing scope Drew explicitly deferred.
- Fix visible layout errors and conflicts with the active constraints before
  presenting the demos. If rendering is unavailable, state what is unverified.

This step is complete when the requested number of distinct mockups is ready
and each has been visually checked within the agreed scope, or any verification
limitation has been disclosed.

## 3. Present the visuals together

Present all mockups with viewable links or previews. Give each a name, a short
explanation of its structural difference, and its main tradeoff. Recommend a
direction. Keep typography and palette detail in the demo unless it helps Drew
choose.

Ask Drew to choose, combine, or revise the visible designs. This is the normal
design approval point; do not require approval of every alternative.

## 4. Refine and implement the chosen direction

Apply clear revision feedback directly to the mockup and show the result.
If Drew requests another set of alternatives, reuse the established constraints
and obtain a new count only when it is unresolved.

Honor approval and implementation authorization already given in the
conversation. "Use Concept 2 and implement it" satisfies both; do not ask again.
If Drew only chooses a favorite, ask for implementation authorization using the
concrete demo, without adding a separate "keep it or iterate" checkpoint.

Once the direction is approved and implementation is authorized, update the real
components, run the project's relevant tests, and inspect the real interface
within the agreed testing scope. The workflow is complete when the implementation
materially matches the approved mockup and proportional validation passes.
