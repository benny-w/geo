# Project guidance

A 2D dynamic geometry app using vanilla TypeScript, Vite, and Canvas 2D.
Inspect the relevant source before editing; documentation describes contracts,
not a substitute for the implementation.

## Read selectively

Read only the sections relevant to the task; do not load every reference.

| Task | Reference |
| --- | --- |
| Find an operation's owner or add an entry point | [Architecture and flows](docs/architecture.md) |
| Change controls, CSS, commands, or validation | [Development](docs/development.md) |
| Change dragging, selection, undo, caches, or persistence | Relevant section of [Interactions](docs/interactions.md) |
| Change syntax, functions, conditions, or curve semantics | Relevant section of [Language](docs/language.md) |
| Change degree analysis | [Moving points](docs/moving-points.md) |
| Explain usage or discover tools | [User guide](docs/user-guide.md), [tool index](docs/tools.md) |

## Implementation rules

- Keep functions focused and changes within the requested scope. Avoid speculative
  features, abstractions, and duplicated operations. Equivalent toolbar, menu,
  shortcut, clipboard, and typed entry points use the same operation or engine.
- Keep the UI minimal; preserve labels, accessibility, and concise errors. Add no
  unsolicited tutorials or decoration. Refer to the app generically; document
  titles contain only the project name, or `Untitled` before one is loaded.
- Reuse shared controls and helpers listed in [Development](docs/development.md#shared-controls).
  Use the in-app action dialog for naming and destructive confirmations; never
  use browser `prompt`, `confirm`, or `alert`. Undoable document edits apply directly.
- Preserve the applicable language and interaction contracts. In particular,
  aliases share original editable inputs; source, full-precision inputs, branch
  history, and appearance must survive undo and cancelled gestures together.
- Keep geometry pure and in world units; no language, DOM, or Canvas imports.
  Language owns parsing/evaluation; never execute source as JavaScript. Document
  operations remain independent of DOM and Canvas. UI presents and emits edits.
- `app.ts` coordinates components; `main.ts` handles startup and hot-reload cleanup.
  Follow the [ownership map](docs/architecture.md#ownership) for other changes.
  Drawing and picking share path construction; displayed results retain their
  source row.
- Dispose listeners, observers, subscriptions, timers, animation frames, pointer
  capture, and temporary DOM. Prevent async results from publishing after disposal.

## Validation

- Focused code: inspect `npm run test:changed -- --list`, run
  `npm run test:changed`, then `npm run build`. Verify the selection covers the
  behavior; use explicit files or areas when needed. See
  [commands and selection](docs/development.md#validate-changes).
- Run full `npm test` for broad refactors, shared evaluation/geometry/history/storage,
  dependency/build/test infrastructure, uncertain impact, and releases. CI runs it.
- Documentation alone needs link, consistency, and diff checks; no tests/build.
  CSS needs selected style checks, build, and browser inspection. HTML/interactions
  need relevant behavior tests and browser inspection; DOM fixtures cannot verify
  real layout, focus trapping, or native browser UI.
- Add meaningful regressions for geometry, parsing, interaction, or lifecycle
  changes. Avoid tests that restate implementation. Preserve existing geometry,
  panning, pointer-centered zoom, resizing, and high-DPI rendering.
- Update the document that owns changed behavior, rather than repeating it here.
  Update the README index if entry points change. Report changes, checks,
  focused-selection rationale, and unresolved limitations accurately.

## Git checkpoints

After each request that changes project files, review the diff and create a local
commit after required checks. This is authorized; do not ask again. Include only
this request's changes and preserve unrelated work. If unavoidable failures
remain, label the commit as work in progress and report them. Report the commit
ID; do not push unless requested. Do not create empty commits.
