# Developer guide

[README](../README.md) · [User guide](user-guide.md) · [Architecture](architecture.md)

The app uses vanilla TypeScript, Vite, and Canvas 2D. For using the hosted app,
start with the [user guide](user-guide.md).

## Run locally

Use Node.js 20.19+ in the 20.x series, or 22.12+.

```sh
npm ci
npm run dev
```

Open the address printed by Vite, including the `/geo/` path.

## Validate changes

```sh
npm test
npm run build
```

Tests cover geometry, the language, documents, rendering, and interactions. They
run sequentially with a 256 MiB JavaScript heap limit per process. Browser fixtures
check behavior; they do not verify real browser layout.

For a focused change, preview the affected test files, run them, and build:

```sh
npm run test:changed -- --list
npm run test:changed
npm run build
```

The selector includes staged, unstaged, and untracked files. It follows imports,
test fixtures, and source references, so callers and integration tests follow a
changed dependency. Shared configuration, test tooling, and unclassified runtime
changes fall back to the full suite. Documentation alone selects no tests.
CSS changes include style-pipeline checks; inspect the result in a browser too.

Use an explicit source path or Git revision when the working tree is clean:

```sh
npm run test:changed -- --files src/ui/projects/index.ts --list
npm run test:changed -- --base HEAD~1
npm run test:area -- ui
npm run test:area -- restrictions --list
```

Areas are `geometry`, `language`, `document`, `canvas`, `ui`, `settings`, `storage`,
`restrictions`, and `styles`. They are derived from dependencies and can overlap;
integration tests intentionally belong to several areas. A shared geometry change
may still select most tests. Review the plan rather than assuming a small file
diff has a small behavioral impact.

Keep `npm test` for broad refactors, shared evaluation/geometry/history/storage
changes, test infrastructure changes, uncertain impact, and release validation.
CI always runs it. Do not delete coverage to make focused work faster. The selector
is implemented in `scripts/test-selection.mjs` and tested independently; new tests
join dependency-based selections without a manually maintained filename list.

The build checks the core modules without DOM types, checks the full TypeScript
app, then builds `dist/`. To serve that production build locally:

```sh
npm run preview
```

Read [AGENTS.md](../AGENTS.md) for project conventions and required checks, and
[Architecture](architecture.md) for the module map and evaluation model. Keep
user-facing documentation organized by task: the README introduces the app, the
user guide explains workflows, and the tool and language references hold details.
Read [App flows and shared conventions](app-flows.md) before extending an operation.

## Feature names

Use **tool** for a canvas action and **function** for a callable expression in the
editor. The **toolbar** contains tool buttons; the **construction bar** below it
shows the current inputs. **Move** selects and moves objects and pans the view;
it has no editor function. **Insert note** adds a canvas note; **comment** refers
to `//` text in the editor.

Use sentence case for interface labels, retaining mathematical proper names.
Function labels come from `src/settings/command-names.ts`; specialized canvas
variants have labels in `src/construction-tools.ts`. Reuse those names in search,
settings, shortcuts, and construction headings, and keep the default markup and
documentation in agreement. Function spellings, saved tool IDs, and storage keys
are independent of visible labels and remain compatible when labels change.

## Edit layout and styles by hand

Run `npm run dev` and keep the `/geo/` page open while editing. Vite applies CSS
edits immediately and reloads the page when `index.html` changes. Browser developer
tools are useful for trying styles and inspecting elements; copy changes back
into the source files to keep them.

| What to change | Source |
| --- | --- |
| Static HTML structure, wrappers, and control placement | [`index.html`](../index.html) |
| Global typography and the overall app/workspace layout | [`src/style.css`](../src/style.css) |
| Shared colors, buttons, fields, focus states, popup surfaces, and wizard layouts | [`src/ui/controls.css`](../src/ui/controls.css) |
| Drawing toolbar, menus, search, and construction bar styles | [`src/ui/toolbar/toolbar.css`](../src/ui/toolbar/toolbar.css) |
| Editor panel styles | [`src/ui/editor/editor.css`](../src/ui/editor/editor.css) |
| Project header and project browser styles | [`src/ui/projects/projects.css`](../src/ui/projects/projects.css) |
| Other component styles | The corresponding `src/ui/<component>/*.css` file |
| Toolbar panels generated after a layout change | `makePanel()` and `render()` in [`src/ui/toolbar/index.ts`](../src/ui/toolbar/index.ts) |
| Default drawing tools, labels, icons, and sections | [`src/settings/toolbar.ts`](../src/settings/toolbar.ts) |

App-owned CSS uses two-space indentation, one declaration per line, a separate
line for each comma-separated selector, and blank lines between rules. Keep rule
and property order when formatting: later declarations can override earlier ones.
`src/style.css` imports most component styles; comment styles and KaTeX's bundled
stylesheet are imported separately in `src/main.ts`. Leave dependency files in
`node_modules/` and generated files in `dist/` alone.

Start with `src/ui/controls.css` when changing controls used in several places.
Its `:root` variables define shared colors, borders, corner radii, shadows, and
code typography. Component CSS keeps widths, placement, and special appearances.
The reusable classes are:

| Class | Use |
| --- | --- |
| `ui-controls` | A panel's ordinary buttons, text fields, selects, focus, and validation states |
| `ui-button`, `ui-field` | An individual control outside a `ui-controls` container |
| `icon-close`, `ui-icon-button` | Close buttons and compact icon actions |
| `ui-popup`, `ui-menu`, `ui-menu-item` | Floating surfaces, menu lists, and individual menu choices |
| `ui-dialog`, `ui-dialog-header` | Modal surface, backdrop, and heading layout |
| `ui-sidebar`, `ui-panel-header`, `ui-stack` | Wizard panel, header, and stacked form layout |
| `ui-code`, `code-input` | Source and expression typography, shared with the main editor |

Keep existing component classes beside these shared classes. The shared control
defaults use `:where()` so a simple component selector can override them. For a
compact container, set `--ui-button-padding` or `--ui-field-padding`; set
`--ui-sidebar-width` to change a wizard's width. Avoid copying entire shared rules
into component CSS. Toolbar buttons, inline project names, color swatches, and
sticky notes keep their purpose-specific styling. Dynamic controls should use
the same shared classes as their static counterparts.

Keyboard menu movement lives in `src/ui/menu-navigation.ts`; popup placement
lives in `src/ui/popup.ts`. Canvas image and Asymptote resize handles share
`src/canvas/rendering/resize-handles.ts`, including their size, color, hit area,
and directional cursors. The image keeps its aspect ratio; the export frame
keeps its own clipping behavior.

For example, to group the **Insert image** and **Insert note** buttons:

1. Find `.image-insert` and `.comment-insert` inside `.toolbar` in `index.html`.
2. Move those two complete button elements, including their image/SVG children,
   into a new wrapper at the same position:

   ```html
   <div class="toolbar-insert-actions">
     <!-- Place the existing .image-insert button here, unchanged. -->
     <!-- Place the existing .comment-insert button here, unchanged. -->
   </div>
   ```

3. Add the wrapper's styles to `src/ui/toolbar/toolbar.css`:

   ```css
   .toolbar-insert-actions {
     display: flex;
     align-items: center;
     gap: 6px;
     flex-shrink: 0;
   }
   ```

The toolbar is a flex container, so the wrapper becomes one flex item. Giving the
wrapper its own `display: flex` and `gap` keeps the buttons arranged side by side.
These buttons' behavior is bound by their existing classes, so this example needs
only HTML and CSS edits. Keep existing IDs, classes, `data-*`, and accessibility
attributes unless you also update the code that uses them. A CSS selector with
`>` depends on a direct parent/child relationship and may need adjusting after
adding a wrapper.

The drawing-tool panels (`.tool-panel`) need extra care. Their default markup is
in `index.html`, but `createToolbar()` rebuilds them when the saved toolbar
layout differs from the default or changes in Settings. Edit `makePanel()` too when
changing an individual panel's structure. To put all drawing-tool panels inside
a shared wrapper, add that wrapper in `index.html` and update `render()` to insert
new panels into it: its insertion anchor must come from the wrapper, and
`insertBefore()` must run on that wrapper. Otherwise regenerated panels appear
outside it. Use Settings → Toolbar for changes to the displayed tool
list; editing default HTML alone does not change saved layouts.

HTML controls the interface around the drawing. Points, curves, axes, and labels
inside the canvas are drawn by TypeScript in `src/canvas/rendering/`; they are not
HTML elements. Some UI positions and sizes are also set at runtime, such as popup
placement and the editor's `--editor-width` variable.

## Publish to GitHub Pages

The hosted app is configured for [benny-w.github.io/geo](https://benny-w.github.io/geo/)
from the [benny-w/geo](https://github.com/benny-w/geo) repository.

In the repository's **Settings → Pages**, set **Build and deployment → Source** to
**GitHub Actions**. The [deployment workflow](../.github/workflows/deploy.yml)
installs dependencies, tests, builds, and publishes `dist/` when changes are pushed
to `main`. Publishing runs in a separate job after the build artifact is uploaded;
a failed deployment can be retried without rerunning tests and the build.
The workflow can also run manually from the **Actions** tab.

Vite's base path is `/geo/`, including during development and production previews.
If the repository name or hosting path changes, update
[vite.config.ts](../vite.config.ts). Icons, fonts, and demo projects are bundled
with the published app.
