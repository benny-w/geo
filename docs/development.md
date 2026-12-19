# Development

[Documentation map](../README.md#documentation-map) · [Architecture](architecture.md) · [Agent rules](../AGENTS.md)

## Run locally

Use Node.js 20.19+ (20.x) or 22.12+:

```sh
npm ci
npm run dev
```

Open the printed `/geo/` address. `npm run build` checks core modules without DOM
types, checks the full TypeScript app, then builds `dist/`. `npm run preview`
serves that production build locally.

## Validate changes

For focused code changes:

```sh
npm run test:changed -- --list
npm run test:changed
npm run build
```

The selector includes staged, unstaged, and untracked paths, following imports,
fixtures, and source references to callers/integration tests. Shared configuration,
test tooling, and unclassified runtime changes select the full suite; docs alone
select no tests. Inspect the plan and add explicit tests when dependency analysis
does not cover the affected behavior.

For explicit paths, a revision, or a feature area:

```sh
npm run test:changed -- --files src/ui/projects/index.ts --list
npm run test:changed -- --base HEAD~1
npm run test:area -- ui
npm run test:area -- restrictions --list
```

Areas: `geometry`, `language`, `document`, `canvas`, `ui`, `settings`, `storage`,
`restrictions`, `styles`. They can overlap because integration coverage spans
layers. `scripts/test-selection.mjs` derives membership from dependencies; adding
a test does not require maintaining a second filename list.

Use `npm test` for full validation under [AGENTS.md](../AGENTS.md#validation).
CI always runs it. Tests run sequentially with a 256 MiB heap limit per process.
Keep coverage; focused selection reduces routine work without shrinking the suite.
DOM fixtures test behavior, not real browser layout/focus/native UI. Inspect
changed UI in a browser. Docs-only changes require checking links, factual
consistency, and `git diff --check`.

## Shared controls

Use `src/ui/controls.css` for common colors, borders, radii, shadows, typography,
and control states. Component CSS owns layout and intentional role differences
(toolbar buttons, inline names, swatches, notes). Apply the same classes to
static and generated markup; avoid copying shared declarations.

| Class | Use |
| --- | --- |
| `ui-controls` | Ordinary buttons, fields, selects, focus, validation within a panel |
| `ui-button`, `ui-field` | Individual controls outside that container |
| `icon-close`, `ui-icon-button` | Close and compact icon actions |
| `ui-popup`, `ui-menu`, `ui-menu-item` | Floating surfaces and menu choices |
| `ui-dialog`, `ui-dialog-header` | Modal surface/backdrop and heading |
| `ui-sidebar`, `ui-panel-header`, `ui-stack` | Wizard panels and stacked forms |
| `ui-code`, `code-input` | Shared source/expression typography |

Defaults use `:where()` so simple component selectors can override them. Adjust
`--ui-button-padding`, `--ui-field-padding`, or `--ui-sidebar-width` for local sizing.

| Shared behavior | Owner under `src/` |
| --- | --- |
| Naming/confirmation dialogs | `ui/action-dialog.ts` |
| Finite numeric validation | `ui/numeric-input.ts` |
| Named dropdown options | `ui/select-options.ts` |
| Menu arrows/Home/End, skipping unavailable items | `ui/menu-navigation.ts` |
| Popup placement | `ui/popup.ts` |
| Descriptions via `data-tooltip` | `ui/tooltip.ts`; preserve existing ARIA descriptions |
| Spatial keyboard steps | `canvas/keyboard.ts`: screen-relative 10 CSS px, Shift 1 px; numeric controls use their own increments |
| Image/export-frame handles and hit areas/cursors | `canvas/rendering/resize-handles.ts`; images preserve aspect ratio, export keeps clipping semantics |
| Text undo grouping | `ui/edit-grouping.ts` |

Apply valid numeric drafts only. Live attribute/settings fields restore accepted
values on committing a rejected edit; wizard fields may retain invalid drafts
while blocking the operation. Menus return focus to their opener on Escape;
text fields keep native editing keys.

## Edit layout and styles by hand

Vite applies CSS edits immediately and reloads for `index.html`. Try changes in
browser developer tools, then copy them into source.

| Change | Source |
| --- | --- |
| Static structure and control placement | [`index.html`](../index.html) |
| Typography/workspace layout | [`src/style.css`](../src/style.css) |
| Shared controls | [`src/ui/controls.css`](../src/ui/controls.css) |
| Component layout | `src/ui/<component>/*.css` |
| Generated toolbar panels | `makePanel()` / `render()` in [`src/ui/toolbar/index.ts`](../src/ui/toolbar/index.ts) |
| Default tool panels | [`src/settings/toolbar.ts`](../src/settings/toolbar.ts) |
| Canvas objects/labels | `src/canvas/rendering/` TypeScript, not HTML/CSS |

Use two-space indentation, one CSS declaration per line, each comma-separated
selector on its own line, and blank lines between rules. Preserve cascade order.
`src/style.css` imports most component styles. `src/main.ts` imports the notes and
renaming wizard styles alongside bundled KaTeX CSS. Do not edit `node_modules/`
or generated `dist/`.

Preserve IDs, classes, data bindings, and accessibility attributes when moving
markup. Parent/child selectors and runtime placement may need adjustment.
Toolbar panels can be regenerated from saved layouts: structural changes must
cover both `index.html` and the generator, including its insertion parent/anchor.
Editing default HTML alone does not replace saved toolbar layouts.

On wide screens the top and bottom toolbar is a continuous strip. Select sits
after the move grip, three times the width of a tool button, and stays visible during horizontal scrolling.
It has no dropdown and is excluded from toolbar layouts, tool search, and available
tools in settings. Its editable shortcut is listed under Modes. Saved/imported
layouts discard old selection entries and selection-only sections, preserving
other tools, intentional empty sections, and preferences. Buttons, dropdown arrows,
and search fill the strip's height, with a right border on every tool panel and a
left border on each tool dropdown button. Tool and Wizards arrow glyphs share
the same style and sit near the bottom of their buttons. Search has a fixed
width and fades only text edges with hidden overflow, leaving its placeholder
and native clear button visible. It stays
unoutlined when focused. Space after search keeps Insert image, Insert note,
and Wizards at the right. Overflow in the wide strip scrolls horizontally.
The toolbar frame owns the grip outside the scroll area, so rebuilding the
tool sections preserves it. Side docks stack tool families above a group of
utility buttons. Floating and narrow toolbars use a grid. In these compact
layouts the magnifier opens the same search field above its results.

Construction tool icon filenames live in `src/construction-tools.ts`; the shared
`src/settings/toolbar.ts` catalog supplies them to toolbar menus, search, and
settings. Keep the startup icons in `index.html` consistent with that catalog.
Command icons, including triangle centers and Restrict, are assigned in
`src/settings/command-icons.ts`. Search, Insert image, Insert note, and Wizards
icon paths live in `index.html`.
Custom SVG assets live alongside the existing GIFs in `public/icons/`. Edit or
replace icons there: the development server serves that directory, while
`dist/icons/` is generated output that the next build overwrites.
Revised SVGs replace their corresponding icons across the catalog and startup
markup; tools without a revised icon retain their existing assets. SVG icons
display their original colors. Wizards uses an icon-only button with an
accessible label and tooltip; search text uses a compact 13px font.

## Feature names

A **tool** constructs or measures objects; **Select** is the fixed mode for
selection, dragging, and panning. A **function** is callable editor syntax. The
**toolbar** holds tools, the **construction bar** asks for inputs, **Insert note**
adds a canvas note, and a **comment** is `//` source text.

Use sentence case, retaining mathematical proper names. Reuse labels from
`src/settings/command-names.ts` and specialized variants in
`src/construction-tools.ts` across search, settings, shortcuts, and headings.
Visible labels are independent of function spellings, saved tool IDs, and storage
keys; label changes must preserve compatibility.

## Documentation maintenance

Use the [README map](../README.md#documentation-map) to choose the owning reference.
Keep global agent instructions short, architecture about ownership, language about
semantics, interactions about state contracts, and the user guide about tasks.
Link between them instead of copying detailed rules. Add headings for selective
reading. Avoid exhaustive file trees, tuning constants, release notes, and
per-task instructions that go stale. Preserve meaningful limits and edge cases.

## Publish to GitHub Pages

The app is configured for [benny-w.github.io/geo](https://benny-w.github.io/geo/)
from [benny-w/geo](https://github.com/benny-w/geo). In **Settings → Pages**, choose
**GitHub Actions** as the source. The [workflow](../.github/workflows/deploy.yml)
tests/builds on pushes to `main`, uploads `dist/`, and deploys in a separate job.
It also supports manual runs and retrying deployment without rebuilding.

The `/geo/` base path applies to dev and preview too. Update
[`vite.config.ts`](../vite.config.ts) if the hosting path changes. Assets and demo
projects are bundled.
