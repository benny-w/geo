<!-- Defines project conventions, architecture boundaries, validation requirements, and deferred work for coding agents. Contains no functions. -->
# Project guidance

This is a 2D dynamic geometry app built with vanilla TypeScript, Vite, and
Canvas 2D. Read `README.md` for the project structure and supported equation
syntax. Inspect the relevant code before making changes; these instructions
describe conventions, not a replacement for the current source.
Read [App flows and shared conventions](docs/app-flows.md) before changing an
interaction or adding an entry point. It records the authoritative implementation
for each flow; extend that implementation instead of adding a parallel path.

## Scope and style

- Refer to the app generically without giving it a name. Tab titles use only
  the current project name; use `Untitled` before a project is loaded.
- Keep implementations small, readable, and organized by responsibility.
- Use focused functions rather than large functions that mix unrelated tasks.
- Implement the requested feature without adding speculative features or abstractions.
- Keep vanilla TypeScript and Canvas 2D unless a task calls for changing the stack.
- Keep the UI functional and minimal. Do not add tutorials, examples, explanatory
  copy, or decorative styling unless requested. Preserve useful labels,
  accessibility attributes, and concise validation errors.
- Use `src/ui/controls.css` for shared controls and `data-tooltip` for descriptions.
  Use the shared action dialog for naming and irreversible confirmations; never
  call browser `prompt`, `confirm`, or `alert`. Settings resets and project, folder,
  or preset deletions use that confirmation flow; document edits with undo can
  apply directly.
- Keep equivalent entry points equivalent: toolbar, menus, shortcuts, native
  clipboard events, and typed expressions must use their shared operation or
  engine. Spatial arrows use CSS pixels with Shift for fine adjustment; value
  controls retain their declared increments. Preserve existing ARIA descriptions.

## Architecture

- Keep pure geometry and world-space data in `src/geometry/`. Geometry must not
  import language parsing, DOM, or Canvas code. Shared types live in `types.ts`;
  lines, conics, and visible path generation have separate modules.
  Conic axis reduction and numerical degeneracy tests are shared in
  `conic-analysis.ts` across drawing, projection, parameterization, and intersections.
- Keep tokenization, parsing, graph-equation conversion, and evaluation in
  `src/language/`. Never execute program or equation text as JavaScript.
  `program.ts` owns document evaluation; `evaluator.ts` owns expression evaluation.
- Preserve top-to-bottom evaluation, single definitions, and errors scoped to
  source rows. Failed definitions invalidate dependent rows without preventing
  independent rows from evaluating or drawing. Display graph values returned
  by standalone expressions or assigned to variables, not nested intermediates.
- Keep each displayed graph's source row with its geometry in the program
  result. Do not reconstruct graph-to-row relationships with parallel arrays.
- Keep viewport lifecycle, coordinate conversion, and pointer interaction in
  `src/canvas/`. Store geometry in world units; use `view.ts` for CSS pixels.
- Keep drawing and hit-testing in `src/canvas/rendering/`. `renderer.ts` only
  prepares frames and coordinates drawing. Drawing and picking must share
  world-space path generation and Canvas path construction.
- Keep static markup in `index.html`. Editor behavior and styles live in
  `src/ui/editor/`; other UI components should have their own modules under
  `src/ui/`. The UI emits source and presents results without evaluating code.
- Keep component coordination, selection, and visibility in `app.ts`. Document
  source edits, prepared programs, stored point inputs, and drag rollback belong
  in `src/document/model.ts`; snapshot history navigation belongs in
  `src/document/history.ts`. Document operations must not import DOM or Canvas code.
  Construction sessions, provisional edits, and construction undo grouping live in
  `src/construction.ts`; tool metadata and input rules live in `src/construction-tools.ts`.
  Keep evaluation in `language/program.ts` and `main.ts` limited to startup and
  hot reload cleanup. Reusable formatting belongs in `src/utils/`.
- Clean up event listeners, observers, pointer capture, and animation frames
  when their owning component or viewport is disposed.

## Git checkpoints

- After each user request that changes project files, create a local Git commit
  with a concise description of the changes, after running the required checks.
  This is authorized by default; do not ask for confirmation each time.
- Review the diff before committing and include only changes belonging to the
  request. Preserve unrelated uncommitted work.
- If checks fail and cannot be fixed within the request, clearly label the commit
  as a work-in-progress checkpoint and report the failures.
- Do not create empty commits for requests that make no project changes. Report
  the commit ID when a checkpoint is created. Do not push unless requested.

## Validation

- Match checks to the change. For a focused code change, inspect
  `npm run test:changed -- --list`, run `npm run test:changed`, and run
  `npm run build`. The selector follows source and fixture dependencies; verify
  that the selection covers the behavior and add explicit tests if needed.
- Use `npm run test:area -- <area>` for a known feature area, or
  `npm run test:changed -- --files <paths...>` for an explicit source/test selection.
  See `docs/development.md` for areas and examples. Do not select tests merely by
  matching filenames to implementation filenames.
- Run the full `npm test` for broad refactors, shared evaluation/geometry or
  history/storage changes, dependency/build/test infrastructure changes, uncertain
  impact, and before releases. CI always runs the full suite. This consistency
  refactor qualifies for full validation.
- Documentation-only changes need no tests or build. CSS-only changes need the
  selected style checks, build, and browser inspection; HTML/interaction changes
  need relevant behavior tests and browser inspection. DOM fixtures do not verify
  layout, focus trapping, or native browser UI.
- Add or update meaningful regression tests when changing geometry, parsing,
  interactions, or lifecycle behavior. Avoid tests that merely mirror implementation.
- Preserve existing line and conic support, panning, pointer-centered zoom,
  resizing, and high-DPI rendering unless the task explicitly changes them.
- Report what changed, which checks ran, and any unresolved limitations.
- Report the selection and reason when using focused checks; never describe them
  as a full-suite pass. The test selector is conservative assistance, not proof of
  complete runtime coverage.
- Update `README.md` when the architecture, commands, or supported syntax changes.

## Point dragging and deferred work

- Free points are top-level `Point()` calls or coordinate pairs containing only
  numeric literals and unary signs (parentheses are allowed), assigned or standalone.
  Coordinate calculations and variable references produce fixed points. Aliases
  inherit the original point's editability and drag that original definition.
- Dragging literal points updates source and the retained AST without reparsing.
  Generated coordinates use four significant digits in both source and evaluation;
  unrelated edits and undo/redo must not change their positions. Manually entered
  literal precision is preserved until dragging. `Point()` positions retain full
  precision internally, including in snapshots.
  Dragging `Point()` updates application-owned coordinates without changing source.
  Named positions are cached by name in the locally saved workspace, including after
  deletion and reuse of the name. Each line also remembers its last `Point()`
  position through partial edits, renaming, and temporary invalid/non-point text.
  Resolve positions by name first, then surviving line history, then the origin.
  Dragging and resolving `Point()` refresh both applicable caches. Deleting all
  non-whitespace content or fully replacing a line clears its line history, while
  preserving the name cache. Editor replacement ranges distinguish full replacement
  from a rename with shared text. Line histories follow surviving text across row
  insertions/deletions; identical rows remain ambiguous without an edit range.
- Text edits parse statements and graph strings and rebuild dependencies. Dragging
  reuses those structures and reevaluates values, coefficients, and value errors.
  Static polynomial subtrees are cached. Preserve row-local error recovery.
- Picking selects one visible object: points before curves before polygonal regions,
  with draggable points before fixed points, then later definitions first within each
  priority group, including aliases. Clicks and drag
  starts share this priority; modifier clicks toggle only the winning object.
  Dragging fixed points does not pan; empty-space/immovable-curve dragging does.
- Lines/segments defined by two free points and polygons/regions defined entirely
  by free points translate through those original definitions. Shape aliases and
  polygon outputs preserve translation targets. A selection translates the union
  of its movable objects' original free points, moving shared vertices and aliases
  once. Selected shapes' free vertices can act as group handles even when unselected.
  Fixed and constrained points are not independently translated in a group; their
  dependencies still update. Apply all group inputs before one prepared evaluation.
- A completed point or group drag is one undo step, including internal `Point()` state.
  Pointer cancellation/capture loss rolls it back. Wheel zoom is suppressed while
  a pointer is held on a point or movable object; normal pointer-centered zoom remains available.
- `Point(curve)` creates an editable point constrained to a line, segment, or conic.
  Dragging projects the mouse position directly onto the entire curve, including
  segment endpoints. Aliases drag the original definition. World positions and
  curve parameters share the `Point()` name/line caches, full precision, snapshots,
  and rollback. Curve changes evaluate the stored parameter without changing it:
  circles keep an absolute angle, constructed lines/segments keep `A+t(B-A)`, and
  implicit conics use deterministic canonical frames. Curve values retain needed
  construction frames through aliases and lists; do not recover endpoints from
  normalized equations. Every evaluated curve must carry both its Cartesian
  equation and an explicit Cartesian parameterization at construction time, including
  Graph curves, three-point circles, and degenerate/empty curves. Point placement
  must not infer a missing parameterization. Parallel/perpendicular lines preserve
  the source direction and scale at the supplied point; bisectors anchor at their
  midpoint or vertex. Proper conics share the focus-angle parameterization
  `F+l*(U*cos(t)+V*sin(t))/(1+e*cos(t))`. Signed radii cover both hyperbola
  branches without a stored branch variable. Only degenerate line pairs keep a
  component selector. Poles and nonfinite positions produce a row-local value error
  without changing the saved angle, permitting recovery after further curve changes.
  Invalid or empty curves retain saved state; zero-radius
  circles retain their angle. Parameters for prior curve families survive family
  changes until the point is dragged again. Initial positions project the origin,
  with arbitrary ties. Nested and list-extracted points stay fixed.
- `IntersectList(curveA, curveB)` returns fixed points in an immutable list,
  with earlier points proven by construction to lie on both curves first, in
  definition order. Remaining points follow minimum-motion branch matching;
  missing branches retain history for best-effort recovery. Incidence follows
  aliases and lists, without treating accidental coordinate overlap as a proof.
  Branch history belongs to the document and its snapshots/drag rollback;
  canvas snapping and language calls share ordering. `Intersect(a,b)` selects
  the first nontrivial point, or the first point if all are trivial. Explicit
  indices select the full list, one-based. Empty intersections return an empty
  list; infinitely many intersections are a row-local value error. Extracted
  points and aliases stay fixed.
- `TangentList(point,curve)` returns infinite tangent lines; `Tangent(point,curve)`
  selects the first, or an optional one-based integer index selects the full list.
  All tangencies are nontrivial. Proper conics use polar-line intersections for
  contact points and reuse intersection branch tracking. Point/curve aliases share
  history, retained in document snapshots and drag rollback. Real line components
  through the point contribute their supporting lines; empty and singleton curves
  have no tangents. Tangent outputs record incidence with the supplied point and
  remain independently immovable.
  `TangentList(conicA,conicB)` and `Tangent(conicA,conicB,i)` also accept two
  conics, producing common tangents with finite contacts on both. Proper conics
  use a quartic in the focus-angle half-angle parameter. Reversed arguments and
  aliases share tracked ordering; coincident proper real conics are a row-local
  infinite-tangent error. Common-tangent history shares snapshots and rollback.
  `ExternalTangentList`/`InternalTangentList` filter real-circle common tangents
  by same/opposite center sides. Their selectors use one-based subset indices.
  Reuse common tangent identities and history. Coincident positive-radius circles have
  infinitely many external tangents and no internal tangents; zero-radius
  circles have neither.
- `Polar(point,conic)` produces the point's polar line; `Polar(line,conic)`
  produces its fixed pole. Segments use the supporting line. Share point-polar
  calculations with tangency and use shared axis reduction for pole inversion.
  Undefined, nonunique, and infinite outputs are row-local errors. Singular conics
  can have point polars but no unique poles. Preserve proven point-on-conic
  incidence when its polar is a tangent; do not infer incidence from coordinates.
- Transformation outputs are fixed, with aliases preserving that behavior;
  do not solve definitions backward.
- Workspace saving belongs in `src/workspace-storage.ts`. Preserve source, stored
  point/slider inputs, intersection/tangent branch history, appearance caches,
  viewport center/scale, and slider control positions across refreshes. Validate
  versioned storage before restoring it, and keep the app usable if storage fails.
  Preserve a bounded recent undo/redo history, including viewport and axes state;
  selection remains session-only.
- Deferred: selective downstream reevaluation and broader symbolic simplification.
  Current reevaluation visits the full prepared document.
