# App flows and shared conventions

[README](../README.md) · [Architecture](architecture.md) · [Development](development.md)

Use this map when adding a feature or changing an interaction. Follow the existing
operation from its entry point to the owner of its state before editing it.

## Construction and evaluation

1. Tool choices, search results, and shortcuts resolve the same tool metadata in
   `construction-tools.ts`, `settings/toolbar.ts`, and the language catalogs.
2. `construction.ts` owns input collection, previews, provisional source, cancel,
   and one completed construction's undo grouping. UI components present these
   inputs; they do not evaluate expressions.
3. `document/model.ts` owns source, prepared programs, stored inputs, construction
   histories, and rollback. Text edits prepare the program; dragging reuses it.
4. `language/program.ts` evaluates top to bottom using `language/evaluator.ts`.
   Errors stay on their source rows. Independent rows continue evaluating.
5. `app.ts` coordinates results, visibility, selection, history, and viewports.
   Canvas drawing and picking share geometry/path construction.

Typing and tools produce the same language constructs. A new tool should call
the existing document operation or emit ordinary source, with parity tests for
typed and graphical entry points. Never add a second evaluator in a UI module.

## Restrictions and configuration discovery

The restriction tool builds `Restrict(target, condition)` through
`restriction-tools.ts`; it reaches the same prepared evaluation and restriction
solver as a typed call. It does not have a separate solving engine.

`language/restriction-plan.ts` identifies movable origins and dependency groups.
`restriction-evaluator.ts` evaluates isolated candidate states; restriction
search/projection modules correct those states without publishing trial history.

The configuration wizard calls the document's configuration search. It explores
all eligible editable inputs and returns candidate snapshots without changing the
live document. It uses `evaluateProgramTrial` and the same condition evaluator,
including existing `Restrict` conditions, without invoking a nested live solve.

Both flows share condition truth tests, correction residuals in
`geometry/projection-metric.ts`, damped steps in `geometry/damped-system.ts`,
curve parameter clamping in `geometry/parameterization.ts`, and continuation
mathematics. Keep their policies distinct: live restrictions move explicit
targets near their current configuration; discovery searches alternatives with
cancellation, restart budgets, and symmetry filtering. Boolean conditions filter
accepted candidates; they must not become artificial derivative walls.

## Projects, settings, and confirmations

Projects UI calls `projects.ts`; that coordinator owns switching and saving through
`project-storage.ts` and the versioned workspace codec. UI code must not write
project storage itself. Project/folder renaming uses the inline name editor;
New folder uses the shared action dialog. Deletion uses the same in-app
confirmation as destructive settings changes. Cancel/Escape leaves data intact.

`ui/action-dialog.ts` owns the modal form, Enter/Escape behavior, validation,
pending requests, and return focus. Its markup comes from one static template in
`index.html`. Do not add browser prompts or another confirmation implementation.
The browser file chooser remains the platform entry point for imports.

Settings UI drafts a copy, validates through `settings/model.ts`, then applies
and persists accepted settings. Invalid drafts must not replace valid state.
Both preset libraries share identity, naming, collision, and collection validation
in `settings/preset-library.ts`; each retains its own style payload validator.
Deleting a preset preserves independent styling already saved in projects.

## Clipboard, images, and editing

`ui/canvas-clipboard.ts` owns canvas clipboard routing for native paste, menu Paste,
and the clipboard shortcut. Portable constructions take priority when available;
otherwise supported image content precedes accompanying plain text. Text fields
retain native clipboard editing. `ui/images/index.ts` supplies the single image
type/size/decode pipeline used by paste, upload, and drop. Async work must stop
publishing results after its owner is disposed.

Editor and note text use `ui/edit-grouping.ts`. Completed drags and operations
record one document history entry; cancellation restores the complete prior
snapshot. Appearance, stored inputs, branch histories, and viewport state follow
the established document/workspace boundaries.

## Controls and interaction rules

- Shared control appearance lives in `ui/controls.css`; component CSS owns layout
  and intentional role differences. Reuse shared classes in generated markup too.
- Use `ui/numeric-input.ts` for finite numeric-field checks. Apply valid drafts
  only; mark invalid input consistently. Live settings/attribute fields restore
  accepted values when a rejected edit is committed. Wizard validation can retain
  an invalid draft while blocking the requested operation.
- Use `ui/select-options.ts` for named dropdown lists and
  `ui/menu-navigation.ts` for menu arrow/Home/End movement. Menus skip unavailable
  items. Escape returns focus to the opener; text fields retain native movement.
- Use `data-tooltip` and `ui/tooltip.ts` for descriptions, including generated
  controls. Preserve existing `aria-describedby` references. Document tab titles
  use the current project name only.
- Spatial keyboard adjustments use `canvas/keyboard.ts`: arrows follow the
  screen, ten CSS pixels normally and one with Shift, independent of zoom and
  rotation. Slider values use their own numeric increments.
- Image and export-frame handles share `canvas/rendering/resize-handles.ts`.
  Images retain their aspect ratio; the export frame retains its clipping rules.
- An owner cleans up listeners, subscriptions, observers, timers, pointer capture,
  pending async publication, and temporary DOM when disposed.

## Reviewing future changes

Trace every equivalent entry point and include parity tests when changing routing
or engines. Check keyboard, pointer, cancellation, failure recovery, and disposal,
not just the successful click. Browser-check affected layouts and modal behavior:
the lightweight DOM fixtures cannot establish visual or native-browser consistency.
Use the validation policy in `AGENTS.md` and the test-selection commands in the
developer guide. Broad shared changes still require the complete suite.
