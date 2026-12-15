# Architecture and flows

[Documentation map](../README.md#documentation-map) · [Development](development.md)

This guide owns module boundaries and operation flow. Exact expression semantics
belong in [Language](language.md); stateful behavior belongs in [Interactions](interactions.md).
Paths below are relative to `src/`.

## Ownership

| Layer / entry point | Responsibility |
| --- | --- |
| `geometry/` | Pure world-space types, constructions, conditions, numerical methods, and paths; no language, DOM, or Canvas dependencies |
| `language/` | Tokenization, parsing, graph conversion, dependencies, and evaluation; `program.ts` owns documents, `evaluator.ts` expressions |
| `document/model.ts` | Source edits, prepared programs, stored inputs, snapshots, operations, and drag rollback |
| `document/history.ts` | Snapshot history navigation |
| `construction.ts`, `construction-tools.ts` | Construction sessions/provisional edits/undo grouping, and tool metadata/input rules respectively |
| `presentation/` | Appearance, line extents, object presentation, and export models |
| `canvas/view.ts`, `canvas/interaction.ts` | Coordinate conversion, viewport/pointer lifecycle, and gestures |
| `canvas/rendering/` | Shared drawing/picking paths, labels, highlights, and resize handles; `renderer.ts` prepares/coordinates frames |
| `ui/`, `index.html` | Component behavior/styles and static markup; presents results and emits operations without evaluating programs |
| `app.ts` | Coordinates components, selection, visibility, history, and viewports |
| `projects.ts`, `project-storage.ts` | Project switching/saving and project/folder records |
| `workspace-storage.ts` | Versioned workspace validation, encoding, and recovery |
| `settings/`, `utils/` | Validated preferences/catalogs and reusable formatting |
| `main.ts` | Startup and hot-reload cleanup |

## Construction and evaluation

1. Toolbar, search, and shortcuts resolve shared metadata in `construction-tools.ts`,
   `settings/toolbar.ts`, and the language catalogs.
2. `construction.ts` collects inputs and owns previews, provisional definitions,
   cancellation, and completion. Tools emit ordinary language constructs or call
   existing document operations.
3. `document/model.ts` prepares source edits, then evaluates through
   `language/program.ts`. Dragging reuses the retained AST/dependency structures
   and updates stored inputs; it does not reparse source each frame.
4. Evaluation runs top to bottom with single definitions and row-local errors.
   Failed definitions invalidate dependents while independent rows continue.
   Only top-level returned/assigned geometry draws, and each result retains its
   source row rather than relying on parallel arrays.
5. `app.ts` distributes results and selection. Rendering and picking share
   world-space paths and Canvas path construction; CSS-pixel conversions stay
   in the canvas/view layer.

`language/dependencies.ts` tracks dependencies, including graph strings and
restriction conditions. Static polynomial subtrees are cached. Trial evaluation
for previews and searches isolates stored inputs and branch histories from the
live document. Do not publish candidate history during a trial.

## Geometry representations

Complex scalars and homogeneous points/conics live in `geometry/complex.ts` and
the `geometry/projective*.ts` modules. Language values retain optional complex
data alongside the ordinary real representations. Promotion is owned by
`language/projective-values.ts`; builtin overloads and algebra delegate to the
pure geometry core. Ordinary input ownership is never changed by a cast.
Real finite CP results enter the existing real drawing/classification path;
infinity markers share canvas drawing, picking, labels, and export helpers.
Complex restrictions pack chart coordinates and residuals into the shared real
least-squares solver. Root sheets use the same immutable document history as
intersection branches, including trial isolation and clipboard identity remaps.

Curves carry a Cartesian equation **and** an explicit Cartesian parameterization
at construction time, including Graph, transformed, degenerate, and empty curves.
Point placement must not infer a missing frame from normalized equations. Preserve
construction frames through aliases and lists. Parameter behavior is specified in
[constrained dragging](interactions.md#constrained-points).

Use `geometry/conic-analysis.ts` for shared axis reduction and degeneracy tests
across drawing, projection, intersections, and parameterization. Proper conics
share the focus-angle form
`F + l*(U*cos(t)+V*sin(t))/(1+e*cos(t))`; signed radii cover both hyperbola branches.
Only degenerate line pairs require a component selector.

Intersections use `geometry/intersections.ts` and `intersection-tracking.ts`.
Tangents reuse contact intersections and polarity; common tangents have their own
geometric construction with shared tracked identity. Proven incidence follows
constructions, aliases, and lists; coordinate overlap alone is never proof.
Ordering/selection contracts live in [Intersections](language.md#intersections),
[Tangents](language.md#tangents), and [Apollonius circles](language.md#apollonius-circles).
Their histories belong to document snapshots and drag rollback.

## Restrictions and configuration discovery

The graphical restriction builder (`restriction-tools.ts`) emits the same
`Restrict(target, condition)` evaluated by typed programs. It has no separate solver.

| Stage | Owner |
| --- | --- |
| Identify editable origins and dependency groups | `language/restriction-plan.ts` |
| Evaluate isolated condition trials | `language/restriction-evaluator.ts` |
| Solve live restrictions and recover failed groups | `language/restrictions.ts`, `restriction-system.ts` |
| Coordinate document search trials | `language/configuration.ts`, using `evaluateProgramTrial` |
| Track selector orders and schedule alternative intersection choices | `language/constructions.ts`, `intersection-selection.ts` |
| Search/correct candidates and explore feasible families | `geometry/configuration-search.ts`, `configuration-continuation.ts` |
| Shared truth/residual semantics and damped numerical steps | `geometry/conditions.ts`, `projection-metric.ts`, `damped-system.ts` |
| Shared curve bounds and parameters | `geometry/parameterization.ts` |
| Gesture continuation/retry policy | `document/restriction-continuation.ts` |

Live restrictions adjust explicit targets near the current configuration.
Configuration discovery explores eligible editable inputs and includes existing
restrictions in the same condition evaluation, without a nested live solve.
These flows share mathematics while retaining different search, cancellation,
and symmetry policies. Boolean guards filter accepted states; do not turn them
into artificial derivative walls. Tuning budgets belong in their owning source,
not copied constants across guides.

## Projects, settings, and confirmations

Projects UI calls `projects.ts`, which owns switching/saving through
`project-storage.ts` and the workspace codec. UI modules do not write project
storage directly. Settings components draft a copy, validate through
`settings/model.ts`, then apply/persist accepted state. Invalid drafts preserve
valid state. Both preset libraries share naming, identity, collision, and collection
validation in `settings/preset-library.ts`, with separate payload validators.

`ui/action-dialog.ts` and its static template own naming/confirmation modal
behavior, validation, pending requests, and return focus. New folder uses it;
project/folder rename uses the existing inline editor. Settings resets and
project/folder/preset deletion use in-app confirmation. Cancel/Escape preserves
data. The browser file chooser remains the import entry point.

## Clipboard and auxiliary content

`ui/canvas-clipboard.ts` routes native paste, menu Paste, and clipboard shortcuts.
Portable constructions take priority, then supported images, then plain source.
Text fields retain native editing. `ui/images/index.ts` shares type/size/decode
validation across paste, upload, and drop; document image/comment modules own
stored content. `ui/edit-grouping.ts` shares text undo grouping with notes.

Shared controls, menus, fields, tooltips, keyboard increments, and resize handles
are mapped in [Development](development.md#shared-controls). Extend those owners
for equivalent entry points. Dispose subscriptions and prevent async publication
after their owning component closes.

## Deferred work

Published-document reevaluation currently visits the full prepared program.
Selective downstream reevaluation and broader symbolic simplification remain
deferred. Local trial optimizations do not change that model.
