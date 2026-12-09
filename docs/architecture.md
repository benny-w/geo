# Architecture

[README](../README.md) · [Developer guide](development.md) · [Language reference](language.md) · [Interaction reference](interactions.md)

## Project structure

```text
src/
  main.ts                 Startup and hot reload cleanup
  app.ts                  Application state and coordination
  clipboard.ts            Portable selection encoding and clipboard validation
  projects.ts             Project switching, autosaves, and file import/export
  project-storage.ts      IndexedDB project library, legacy migration, and recovery
  workspace-storage.ts    Versioned workspace serialization and debounced saving
  construction.ts         Tool sessions, step navigation, provisional edits, previews, and undo grouping
  construction-tools.ts   Tool identities, metadata, input rules, and argument ordering
  restriction-tools.ts    Restriction choices, comparisons, condition builders, and summaries
  errors.ts               Shared error messages, factories, and fallback formatting
  style.css               Global layout and canvas styles
  geometry/
    types.ts              World-space mathematical data
    points.ts             Midpoints, central conic centers, and point reflections
    reflections.ts        Reflected curves, frames, and angle markers
    transformations.ts    Rigid rotations/translations of points, angles, equations, and frames
    lines.ts              Lines, parallel/perpendicular constructions, bisectors, and clipping
    angles.ts             Point/line angle construction, degree measures, and arc paths
    circles.ts            Circle construction, recognition, and external/internal tangent classification
    arcs.ts               Circular arc construction, inclusive bounds, and projection
    conic-construction.ts  Conics through five points
    focal-conics.ts       Focal ellipse/hyperbola and focus/directrix parabola construction
    similitude-centers.ts  Internal/external homothety centers of real circles
    conic-analysis.ts     Shared principal axes and numerical degeneracy decisions
    conics.ts             Conic paths and stable world-space label anchors
    conic-fill.ts         Focus-side containment and world-space fill closure
    projection.ts         Closest points on lines, rays, segments, and conics
    distance.ts           Shortest distances and their world-space midpoint anchors
    parameterization.ts   Explicit Cartesian parameterizations and stored curve parameters
    conditions.ts         Scale-normalized signed geometric conditions
    restriction-search.ts  Reusable one-dimensional roots and feasible intervals
    idle-projection.ts     Cancellable extra starts for failed restriction solves
    configuration-search.ts  Bounded multi-start damped least-squares feasibility search
    configuration-continuation.ts  Equality tangent spaces and inequality-bounded family steps
    configuration-equivalence.ts  Pairwise point distances for congruence under all isometries
    locus-projection.ts    Bounded two-dimensional constraint projection and tangent steps
    triangle-frame.ts     Shared triangle normalization and degeneracy decisions
    triangle-radii.ts     Stable inradius and circumradius measurements
    polar-conics.ts       Shared focus-angle conics, signed radii, and pole handling
    intersections.ts      Line/conic intersections and degenerate curve handling
    tangents.ts           Conic polar contacts and tangent lines through a point
    common-tangents.ts    Finite common tangents via focus-angle quartics
    polarity.ts           Shared point polars and principal-axis line-pole inversion
    intersection-tracking.ts  Minimum-motion branch matching and missing-branch recovery
    polynomial-roots.ts   Real roots for intersection polynomials up to degree four
    curves.ts             Shared visible paths for drawing and picking
    path-bounds.ts        Shared curve path overlap with selection bounds
    regions.ts            Areas, even-odd polygon selection, and interior label anchors
    regular-polygons.ts   Directed side-based and center-based regular polygons
    polygon-measurements.ts  Signed areas, perimeters, and simple-polygon interior angles
    ratios.ts             Collinear affine/cross ratios and harmonic conjugates
    vectors.ts            Stable unit directions and scalar vector products
  language/
    tokens.ts             Tokenizer
    clipboard-history.ts  Copied intersection/tangent identity remapping
    parser.ts             Expressions, statements, and graph-equation syntax
    completion.ts         Append-only closing bracket suffixes for editor previews
    arithmetic.ts         Finite real arithmetic
    value-arithmetic.ts   Numeric and point/vector operator dispatch
    values.ts             Shared finite point and curve value constructors
    polygon-values.ts     Shared polygon construction and boundary argument validation
    polynomial.ts         Quadratic polynomial operations
    slider.ts             Numeric slider ranges, default increments, and snapping
    graph.ts              Graph equation to geometry conversion
    evaluator.ts          Expression evaluation
    restrictions.ts       Deferred restrictions, dependency slices, and search caching
    configuration.ts      Wizard conditions, relevant inputs, and isolated program trials
    configuration-motion.ts  Safe centering and detection of rigid-motion freedoms
    distance-shorthand.ts  Fallback point-name splitting and distance values
    editable-points.ts    Stored-point and literal-point recognition
    restriction-hints.ts  Invariant anchors and scales for bounded plane projection
    constructions.ts      Construction incidence and intersection/tangent branch ordering
    builtins.ts           Built-in registry, call dispatch, and reserved function names
    builtins/geometry.ts   Geometry families, points, regions, and measurements
    builtins/polygons.ts   Regular polygon constructors and boundary queries
    builtins/ratios.ts     Directed ratio validation and fixed point constructions
    builtins/vectors.ts    Point-vector products and direction functions
    builtins/measurements.ts  Length, slope, circular measurements, and closest points
    builtins/lines.ts      Line constructions and shared supporting-line validation
    builtins/conics.ts     Circle and conic constructions
    builtins/intersections.ts  Intersections, tangents, and polarity
    builtins/triangle-centers.ts  Triangle-center/radius names and overload validation
    builtins/angles.ts     Ordinary/directed angle names and overload validation
    builtins/transformations.ts  Reflect/Rotate/Translate validation and value mapping
    builtins/conditions.ts  Geometric predicate validation
    program.ts            Document evaluation, editable point origins, and row errors
    moving-points.ts      Read-only projective animation degree bounds and restriction exclusions
    dependencies.ts       Source references, dependency graph, and downstream queries
    types.ts              Values, displayed graphs, and program results
  document/
    construction-preview.ts  Temporary world-space tool previews
    model.ts              Source edits, construction definitions, prepared programs, and drag rollback
    clipboard.ts          Dependency-complete source fragments, input copies, and paste naming
    translation-targets.ts  Original free-point rows for movable shapes and groups
    point-placement.ts    Curve references and placement intent
    input-history.ts      Shared per-line history reconciliation across text edits
    history.ts            Snapshot ordering, undo/redo branches, and bounded persistence
    images.ts             Embedded image data and world-space placement validation
    comments.ts           Sticky-note text, minimized state, and world-space anchor validation
  canvas/
    view.ts               World/CSS-pixel coordinate conversion
    interaction.ts        Clicks, dragging, and scroll zoom
    point-placement.ts    Curve/intersection snapping in CSS pixels
    viewport.ts           Sizing, high DPI, redraw scheduling, and lifecycle
    thumbnail.ts          Project previews through the shared Canvas renderer
    rendering/
      renderer.ts         Frame preparation and drawing order
      axes.ts             Axes and ticks
      curves.ts           Equation and angle marker drawing
      conic-fills.ts      Shared focus-side conic paths for shading and picking
      fills.ts            Solid fills and clipped screen-space stripe patterns
      points.ts           Point dots, selection glows, and shared picking paths
      preview.ts          Temporary construction curves using shared drawing paths
      selection.ts        CSS-pixel selection rectangles
      resize-handles.ts   Shared image/export frame handles, picking, and cursors
      regions.ts          Shared closed polygon paths, even-odd fills, and selection outlines
      labels.ts           Shared object/slider labels, placement, and white outlines
      degree-badges.ts    Temporary projective degree annotations
      paths.ts            Shared display paths and Canvas path commands
      hit-test.ts         Click and rectangle graph picking
  presentation/
    attributes.ts         Object appearance defaults, palette, and attribute types
    attribute-store.ts    Appearance name/line caches, applicability, and snapshots
    clipboard.ts          Appearance reference remapping for pasted definitions
    recent-colors.ts      Bounded recent palette shared by appearance controls
    objects.ts            Row classification, appearance capabilities, and attribute targets
  ui/popup.ts             Shared viewport clamping and popup size-change observation
  ui/controls.css         Shared control styles, surfaces, typography, and wizard layouts
  ui/action-dialog.ts    Shared naming/confirmation form and modal lifecycle
  ui/numeric-input.ts    Shared finite numeric-field validation
  ui/menu-navigation.ts   Shared keyboard focus movement for menus
  ui/select-options.ts    Shared named select-option rendering
  ui/attributes/
    index.ts              Object appearance popup, controls, placement, and cleanup
    colors.ts             Preset, native custom, and recent color controls
    dimensions.ts         Shared and per-type dimension and texture controls
    press.ts              Short-click and long-press visibility interactions
    attributes.css        Appearance popup styles
  ui/canvas-menu/
    index.ts              Canvas menu actions, compact appearance, focus, and dismissal
    canvas-menu.css       Canvas menu layout
  ui/canvas-clipboard.ts  Native clipboard events and menu clipboard access
  ui/editor/
    index.ts              Editor input, presentation, and lifecycle
    annotations.ts        Line numbers, results, selection, and scroll alignment
    tooltip.ts            Error tooltip interactions
    position.ts           Cursor row/column calculations
    comments.ts           Line comment toggling and selection preservation
    scrolling.ts          Cursor visibility within the editor scroll viewport
    editor.css            Editor layout and styling
  ui/sliders/
    index.ts              Numeric slider controls, gestures, accessibility, and cleanup
    layout.ts             Canvas-relative placement and resize clamping
    sliders.css           Fixed-size slider styles
  ui/number-input/
    index.ts              Anchored numeric construction input and validation
    number-input.css      Numeric bubble layout
  ui/toolbar/
    tools.ts              Tool identities and panel definitions
    index.ts              Remembered panel choices, split buttons, and keyboard menus
    search.ts             Inline search field, result dropdown, and search shortcut
    command.ts            Numbered construction steps and completion feedback
    restriction.ts        Point-first restriction choices, prompts, and Apply controls
    toolbar.css           Grouped toolbar, dropdown menus, and selected-mode styles
  ui/projects/
    index.ts              Project browser, compact controls, and project naming
    projects.css          Project bar and thumbnail grid styles
  ui/images/index.ts      Uploaded, pasted, and dropped image imports and reader cleanup
  ui/comments/            Sticky-note DOM overlays, editing, dragging, and KaTeX previews
  ui/moving-points/       Degree-analysis sidebar controls and result presentation
  utils/
    format-number.ts      Compact and scientific notation formatting
    rounding.ts           Textbox rounding policies for tags and dragged coordinates
    format-value.ts       Point coordinates and curve equations for result tags
```

Distance calls return numeric values with optional world-space measurement metadata.
`program.ts` collects only top-level measurements with their source rows, names, and
anchors. `app.ts` supplies styled measurement labels alongside slider labels; the
viewport converts world anchors to CSS pixels before the shared label renderer draws
them. Arithmetic produces ordinary numbers, so nested distance intermediates do not
create labels. Measurement appearance uses the existing name/line caches and snapshots.

`index.html` contains the static page markup. Tests live in `tests/`, with
shared fixtures and the TypeScript loader in `tests/helpers/`.

`projects.ts` opens the browser-local IndexedDB library before starting an app
session. Each project has separate metadata and a versioned workspace; switching
flushes the current session and starts a fresh one with its own document and undo
history. `workspace-storage.ts` shares validation and serialization between project
saves, legacy recovery, and exported `.geometry` files. `project-storage.ts` stores
projects and applies an immediate local-storage recovery copy after an interrupted
save. The project UI only emits actions and presents metadata.

The editor emits source text to `app.ts`. The application coordinates a document
model, snapshot history, the editor, and the viewport. `document/model.ts` owns source
edits, prepared program state, stored point inputs, intersection/tangent branch history, and reversible point/group moves;
`language/program.ts` evaluates the prepared document. `document/history.ts` owns
snapshot ordering and undo/redo branches. Selection and object appearance coordination stay in `app.ts`;
`presentation/attribute-store.ts` owns appearance caches and their snapshots. The app
supplies values and errors to the editor and displayed graphs to the viewport. Each displayed graph carries its source row,
so selection does not rely on separate arrays of geometry and row numbers.

`workspace-storage.ts` serializes a versioned workspace to browser local storage.
It includes the document and appearance snapshots, viewport center/scale, and slider
control positions. Writes are debounced and flushed on page exit and app disposal.
Startup validates saved data before restoring it; unavailable storage or invalid data
does not prevent editing. Restoration reevaluates source with its saved inputs and
branch history. Up to 20 recent undo/redo steps are restored with the current
snapshot; selection remains session-only.

Canvas notes store immutable note text, minimization state, and world-space
anchors in `src/document/comments.ts` and document snapshots. The comments UI
owns its DOM layer above the canvas, editing, drag capture, and KaTeX previews;
viewport render callbacks keep anchors aligned with pan, zoom, and resizing.
KaTeX and its fonts are bundled locally.

Keep geometry independent of language parsing, the DOM, and Canvas. Rendering
and picking consume the same world-space paths from `geometry/curves.ts` for
curves, and share Canvas circle construction in `canvas/rendering/points.ts` for points.
Angle markers use `geometry/angles.ts` for their world-space arc paths;
`canvas/rendering/paths.ts` supplies a radius in world units matching 24 CSS pixels
and shares the resulting native circular arcs between drawing, sector filling,
and picking. Rectangle selection intersects arc bounds analytically. Angle values retain
their vertex, starting arm angle, and smaller signed sweep. `Angle()` numeric
values use the absolute sweep in [0°,180°]; directed values use a half turn.
Directed angle values additionally carry `directed: true`, normalize their sweep
modulo pi, and share arrowhead paths between rendering and picking. Numeric
contexts request their canonical degree representative through `numberValue()`;
ordinary arithmetic results contain no angle geometry. The saved `angleDisplay`
appearance setting selects the smaller or directional sweep for shared drawing,
labels, click picking, and rectangle selection. Display copies may have reflex
sweeps; document values and rotation inputs remain independent of appearance.
Angle labels reserve a fixed degree field along the bisector with a small gap
beyond the arc. The baseline, name, and right-aligned degree symbol stay independent
of changing digits; canvas values use whole degrees. The reserved bounds also
keep the complete label inside the viewport near edges.
Conic drawing, projection, parameterization, and intersection decomposition share
axis reduction and numerical degeneracy tests in `geometry/conic-analysis.ts`.
Circular arcs retain a supporting conic equation with inclusive world-space angular
bounds, plus matching angular bounds on the explicit circle frame. Shared native
arc paths drive drawing and picking; only angle markers receive sector fills.
Projection, conditions, intersections, and tangent contacts respect arc bounds.
Transformations rebuild world-space bounds from the transformed frame, preserving
orientation through reflections and saved constrained-point angles through changes.
Line/conic intersections solve in coordinates centered near the conic to preserve
small intersections after translation away from the origin. Intersection deduplication
uses the size of the intersection set with an allowance for coordinate roundoff,
so translating a set does not impose a large clustering radius.
`intersection-tracking.ts` matches up to four real points by exhaustive minimum
squared-distance assignment (at most 24 assignments). Missing branches retain
coordinates in a moving curve-pair frame. Track records are immutable; document
snapshots share them and evaluation replaces changed records. No global history
or animation timing is needed.

`construction.ts` owns the active tool session, provisional points, preview dispatch,
and construction undo grouping. `app.ts` connects it to selection, numeric input,
and rendering callbacks. Tool labels, commands, numeric-input settings, and input
rules live in `construction-tools.ts`; `ui/toolbar/tools.ts` only arranges the panels.
Temporary geometry remains in `document/construction-preview.ts`, and source and
stored-input changes go through the document model.

The editor presents results; it does not evaluate source. Future UI components,
including dialogs, should have their own modules under `src/ui/` and connect to
shared state through `app.ts`.

`presentation/objects.ts` classifies displayed rows and supplies appearance
capabilities, default labels, proven line endpoint choices, and persistence
targets. It handles aliases, traces, and polygon rows with multiple outputs
without browser dependencies. Extend this module when a new object type needs
appearance controls; `app.ts` coordinates those controls with selection and history.

The document enables bracket completion when preparing rows. Parsing may append
a properly nested suffix of `)` and `]` while retaining the original source; normal
language entry points remain strict. Successfully evaluated rows expose their
suffixes through `ProgramResult.completions`. The editor displays these suffixes
in a separate overlay and commits a suffix plus newline on end-of-line Enter.

## Built-ins and curve representations

Built-ins are registered in `language/builtins.ts`. The geometry registry combines
line, conic, intersection/tangency, and triangle-center modules under `language/builtins/`;
point, region, and measurement calls remain in `geometry.ts`. Reflections, rotations,
and translations live together in `transformations.ts`. Degree-based trigonometry
and unitless hyperbolic functions live in `trigonometry.ts`.
Each entry declares accepted argument counts or a minimum count,
an argument diagnostic, and an implementation. Ordinary functions receive evaluated
values; `Graph`, `Point`, and `Slider` use call context for prepared equation syntax and stored
constructor inputs. Reserved function names are derived from the registry. Add geometry
calculations in `geometry/` and language argument validation in the built-in module.
Graph strings have a separate polynomial evaluator; their supported numeric calls
remain limited to `sqrt`.

`value-arithmetic.ts` dispatches ordinary expression operators on numbers and
points, which also represent vectors. It reuses finite numeric arithmetic for
each coordinate; graph polynomial arithmetic stays numeric. `values.ts` validates
point coordinates and curve coefficients/frames for both built-ins and operators.

`geometry/transformations.ts` maps points by `target + R(point-origin)`, using the
center for both anchors when rotating and a vector target when translating.
Directions and conic axes receive only the rotation. Curve equations use the inverse
map, and segment/ray bounds are rebuilt from the transformed construction frame.
The language layer maps polygon edges, regions, and angle markers without making
transformed inputs editable or treating transformation arguments as incident vertices.

`constructions.ts` maintains evaluation-local point identities and proven
point/curve incidence in evaluation-local maps, leaving language values' public shapes intact.
Curve identities use their definition name and nested expression path (source row
for unnamed definitions); aliases and list extraction preserve identity by sharing
values/equations. Geometry constructors record points known to lie on their outputs.
Earlier top-level point definitions establish the trivial-intersection prefix.
Unextracted intersection lists do not define their contained points. Each unordered
curve pair is solved and tracked once per evaluation; trivial prefixes are computed
at each call according to the definitions available at that row. The program returns
the next branch history and a read-only intersection query for canvas snapping.

Tangents intersect a proper conic with the supplied point's polar and construct
lines through the resulting contacts, using the gradient when a contact coincides
with the point. Degenerate curves reuse the intersection solver's real-component
decomposition. Tangent contacts reuse the branch tracker in a point/curve frame.
Their histories share the document's immutable intersection-history map under
separate keys, so snapshots and rollback retain both. Tangent queries are cached
per point/curve pair, using top-level point identities preserved by aliases;
inline points use their expression path. Tangent output curves retain stable
branch identities and record incidence with the supplied point. All tangencies
are nontrivial.

Common tangents substitute one conic's focus-angle tangent family into the
other's dual equation and solve a polynomial of degree at most four in
`tan(t/2)`. The omitted angle `pi` is checked explicitly, and contacts at infinity
are excluded. Degenerate curves reuse real-component decomposition. Unordered
conic pairs share a cached result and track contacts on the canonical first
conic through the same immutable history as point/curve tangents. Coincident
proper conics report infinitely many tangents and retain invisible history.
Circle-only external/internal built-ins filter that cached, tracked list by the
signs of the centers' distances from each line. They preserve the common-tangent
branch identities and ordering without introducing separate histories. Circle
recognition uses the retained zero-eccentricity parameterization, including
reflected circles whose implicit coefficients may have rotation roundoff.
`polarity.ts` supplies the point polar used by both `Polar` and point tangency;
line poles use shared conic axis reduction near the center or vertex, avoiding
a world-coordinate inverse determinant. Polar outputs carry ordinary line
parameterizations or fixed points.

Every evaluated curve has both an implicit Cartesian `equation` and a required
Cartesian `parameterization`, defined when the curve is constructed. Geometry's
`Curve` type requires both representations; aliases and lists preserve the pair.
`Graph` computes a deterministic parameterization from its equation during
construction. Three-point circles compute both forms directly from their inputs.
Point placement consumes the supplied parameterization without inferring one.
`pointAt()` evaluates the Cartesian formulas stored by each parameterization:

| Curve | World-space point at parameter `t` |
| --- | --- |
| Line, ray, or segment | `O + t D` (rays restrict `t >= 0`; segments restrict `t` to `[0,1]`) |
| Circle, ellipse, parabola, or hyperbola | `F + l (U cos(t) + V sin(t)) / (1 + e cos(t))` |
| Parallel line pair | `C + s U + t D` |
| Crossing line pair | `C + t U` or `C + t V` |

The vectors specify both Cartesian coordinates. Proper conics use a focus `F`,
orthonormal axes `U/V`, semi-latus rectum `l`, and eccentricity `e`. Both Cartesian
coordinates use the same denominator. Circles have `e=0`, ellipses `0<e<1`,
parabolas `e=1`, and hyperbolas `e>1`. Signed radii cover both hyperbola branches
with one angle; no branch variable is stored for proper conics. Only degenerate
line pairs need a component selector. A singleton uses a constant parameterization;
an empty curve has an empty parameter domain.

The angle domain excludes zeros of `1+e cos(t)`: `t=pi` modulo `2pi` for parabolas,
and `cos(t)=-1/e` for hyperbolas. These poles represent points at infinity.
They produce `Point() has no finite position at its saved parameter.` on the
point's row, without changing its cached angle. Moving the curve back to a finite
configuration recovers the point. Near poles, positions are sensitive to angle
roundoff; numerically unresolved poles and nonfinite coordinates are rejected.
The denominator retains `1-e` separately and uses a half-angle identity near
`t=pi` to avoid cancellation for very eccentric ellipses.

`function-catalog.ts` shares command names and overload metadata between parsing,
editor hints, and tool plans. Parsing normalizes command and alias capitalization
while preserving variable names and source text; built-ins retain argument validation.

User-defined functions are not implemented yet. Calls already retain a function
name and argument expressions in the AST. Future support will need definition
syntax, scoped parameter bindings, function-name resolution alongside built-ins,
and dependency tracking for function bodies. Function bodies should be interpreted
as language ASTs using the existing evaluator.

## Configuration search

`ui/configuration/` owns sidebar events, cancellation, progress, and result buttons. `app.ts`
coordinates searches and candidate selection, history, and viewport fitting.
`document/model.ts` captures isolated searches and returns verified document
snapshots; trial evaluations never modify the live source, inputs, or branch history.
`language/configuration.ts` parses condition expressions without assignment syntax,
includes editable points and displayed geometry alongside condition dependencies,
and allocates up to two inputs per free point or
one parameter per constrained point. It evaluates candidates with a separate
prepared program and fixed slider inputs. Existing `Restrict` conditions join the
same residual system through `evaluateProgramTrial`; numerical trials never launch
nested restriction searches. Accepted snapshots still pass normal document evaluation,
including all restrictions and checks that previously valid rows remain valid. Inline condition
constructions use incidence-aware program forks. Degenerate line-pair components
are sampled across restarts; proper conics use their stored focus-angle frames.

`geometry/configuration-search.ts` is independent of the language and UI. It uses
Halton restarts at several scales, finite-difference Jacobians, capped steps, and
Levenberg–Marquardt damping. Inequalities contribute only violated residuals;
comparison normalizations are frozen during each local solve. Underdetermined
systems solve the smaller residual-space normal system. Rejected steps reuse their
Jacobian while adjusting damping. Up to twenty distinct candidates are retained.
After finding a feasible seed, `configuration-continuation.ts` uses reorthogonalized
equality gradients to find tangent directions. Inequality slack bounds each step;
varied deterministic strides avoid cycles, and backtracking handles undefined
domains. Nearby seeds are corrected by the same solver and interleaved with global
starts for disconnected solutions. Constrained-curve component choices stay with
their original seed. All derivative, continuation, and correction evaluations share
the existing work budget. Monotonic progress callbacks track the evaluation
and restart budgets, capped below completion until the search ends. The sidebar
waits for snapshot verification before displaying 100% and discards callbacks from
cancelled or superseded searches. Search budgets and
injected cancellation/yield callbacks bound work. Accepted configurations are
deduplicated using ordered pairwise distances among participating points, including
fixed, calculated, and list-contained points. Optional centroid, directed-baseline,
and handedness descriptors implement the three symmetry checkboxes while preserving
point identity and scale. Candidates are rechecked
after becoming snapshots. Solver-generated literals use an optional
validated `retainPrecision` point-input flag so compact source coordinates preserve
exact feasible positions across edits and persistence. Ordinary dragging clears
that flag and uses its existing rounding rules.

`configuration-motion.ts` conservatively detects constructions without world-coordinate
anchors. When translations and rotations are ignored, the solver can fix one free
point and one baseline direction, removing three redundant search dimensions.
Coordinate access, implicit equations, fixed inline points, and point arithmetic
disable this reduction. Translation-equivalent candidates are centered by moving
their original free inputs and reevaluating dependencies. Every condition and the
Cartesian geometry of points, curves, lists, and angles must still match the common
translation; pinned coordinates and fixed geometry are never rewritten to force it.

Unknown-variable errors carry the unresolved name so distance shorthand only runs
for missing names. The evaluator checks unique splits into point values; implicit
point-name adjacency also falls back after ordinary multiplication is unavailable.
Dependency collection and restriction caches include potential component names,
and renaming expands resolved shorthand when necessary to avoid name capture.

## Prepared evaluation and dependencies

`restriction-plan.ts` owns target resolution, dependency slices, and ordered strongly
connected groups. `restriction-evaluator.ts` owns isolated candidate evaluation,
invariant expression caches, and construction-history forks. `restrictions.ts`
coordinates projection, corrected document passes, and idle recovery. Geometry
modules own the numerical algorithms without language or document dependencies.

Documents with `Restrict` use an initial ordinary evaluation, restriction solving,
then corrected ordinary evaluations. Restrictions are grouped by original editable
point and ordered by dependencies between restricted points. Strongly connected
components solve simultaneously in `restriction-system.ts` using `joint-projection.ts`. Restriction rows are standalone commands with no values or
displayed objects; assignments and nested calls are errors. Per-row satisfaction
is stored separately from language values and shown by editor annotations. Ordinary expressions preserve source ordering, while deferred
conditions can resolve definitions anywhere in the document. Unsolvable restrictions
hide their original point and invalidate downstream definitions without publishing
an invalid trial position.

`restrictions.ts` prepares moving dependency slices once per parsed document.
Independent groups share a corrected document pass unless a later group depends
on a correction. Solvers and idle retries vary only explicitly restricted inputs;
unmentioned free inputs never become recovery targets.
Candidate evaluations reuse unaffected values and memoize invariant expression
subtrees. Searches use signed geometric residuals from `geometry/conditions.ts`;
`restriction-search.ts` handles crossings, touching minima, curve components/poles,
and valid intervals. Nearby solutions are corrected with bounded, damped
Gauss-Newton steps, using finite differences and backtracking; other-input moves
prefer this continuation before global fallback. Point dragging also refines near
the mouse and compares those candidates with discovered roots. Undefined samples
receive one-sided subdivision in the fallback scan. Searches are lazy and cached by curve and external-input
values when branch-sensitive constructions are absent. Pointer movement reuses
those solutions. Contiguous straight intervals are merged and clamped analytically;
circle intervals use their retained boundary candidates when the global projection
is disallowed. Other conic interval distance refinement needs only curve positions.
Intersection/tangent-dependent conditions use isolated construction forks and
rebuild incidence in source order. Trial branches never modify persistent history.
Only the final ordinary evaluation publishes geometry and branch history. Chosen
parameters live in the existing point inputs, snapshots, and workspace format;
numeric-search caches are ephemeral and cannot affect undo or restoration.

Joint projections memoize duplicate candidates and scale their damped normal
matrices to avoid absolute pivot cutoffs on small residuals. Acceptance tolerates
small numerical errors while corrections target higher precision.
Coupled projections use a bounded 256-trial search, including deterministic starts
at several scales for initialization and recovery after other input changes.
During restricted-point dragging, coupled components instead use at most 80 trials,
with no global restarts; dependent free-point loci use at most 64. Single-point
curve dragging retains its cached global roots so users can select discrete roots.
`document/restriction-continuation.ts` finds the connected set of restrictions
containing the dragged input, including one-way dependencies. For sets involving
several restricted inputs, it captures relevant original inputs and dependent
positive-radius circles and rejects their collapse across solver groups, using
a small clearance relative to the input span; initial coincidences are exempt.
Single-point restriction snaps to vertices remain available. The baseline does
not shrink with each pointer event.
`document/model.ts` tries at most four pointer positions, reducing the step according
to the current input spacing after a rejected full move. Failed trials restore source
literals, inputs, and branch history without reparsing. No secondary separation solve
or distant restart runs inside these live corrections.

Free `Point()` and literal points use `locus-projection.ts` instead of the curve
search. Each projection has a shared 192-evaluation budget. Finite differences
linearize equalities and inequality half-planes together; active boundaries clip
the correction or mouse-directed tangent step, releasing unnecessary inequalities.
Inconsistent linearizations fall back to a 2x2 least-squares correction, with
backtracking and at most eight fallback seeds. Duplicate trials and derivatives
are reused within one projection. There is no plane mesh or persistent trial collection.
`restriction-hints.ts` collects invariant regions, anchors, and characteristic scales,
following named conditions and point aliases. A fixed region's nearest boundary
point can satisfy the whole system directly, after verification. Candidate-dependent
regions always stay in the numerical solve. `regions.ts` shares nearest-boundary
projection with distance measurements and supplies continuous signed containment
residuals; separate predicate truth preserves exact displayed containment at edges.
Residual normalization metadata permits fixed scales during differentiation.
This is a local, best-effort solve, without exhaustive component enumeration or
a guarantee of the globally nearest point. The same deferred evaluation and
dependency slices serve both kinds of point.

Failed restriction recovery runs through `idle-projection.ts`, yielding before each
trial. `restrictions.ts` retains an unblocked baseline for the failed result;
`document/model.ts` validates and adopts a completed solution only for the current
result. `app.ts` presents the correction and updates the current history snapshot.
`idle-preparation.ts` cancels on interaction and bounds both callbacks and total work.

Solved literal coordinates are published through corrected evaluations at full
precision. Source and the retained literal AST use four significant digits;
matching cached inputs restore the exact solved position before subsequent solves.
Explicit coordinate edits invalidate that match. Document gestures
retain original literal expressions for rollback, including literals changed
indirectly by moving another input. Stored `Point()` positions keep their existing
full-precision caches, also used by restricted literals. No workspace format change is needed.

Error messages and factories live in `src/errors.ts`; each module decides when
to throw them. `language/program.ts` collects parsing and evaluation errors by source row. A failed definition
makes dependent rows fail; independent rows continue to evaluate and display.
Each text edit reevaluates the document from a fresh environment so obsolete
values and graphs are removed. Parsing is separate from evaluation to allow
point inputs to change without reparsing the source. The app retains parsed statements,
parsed graph strings (including their syntax diagnostics), and the dependency graph
until the next text edit. Dragging reevaluates the prepared document, updating
values, graph coefficients, and value errors. Polynomial subtrees independent of
program inputs are cached, so `x+x+x-(5+4)` is evaluated once as `3x-9`. Variable
and point-dependent coefficients are recomputed. Ordinary published evaluation
still visits all rows; only restriction trials use selective dependency slices.

Each program result includes a `dependencyGraph`, retained in application state.
Its `references` map records variable names used by each nonempty source row;
`definitions` maps each name to its defining rows. `dependencies` maps a row to
the definition rows it references, and `dependents` records the reverse links.
References include point coordinates, aliases, standalone expressions, and
parameters inside `Graph` strings and quoted restriction conditions; graph symbols
`x`, `y`, and `xy` are excluded.
`getDependentRows(graph, rows)` returns all directly and indirectly dependent
rows, excluding the supplied starting rows.

The graph describes source references even when evaluation fails. Undefined
names remain in `references` without a definition link; duplicate names link to
all conflicting definitions. Forward and cyclic references are recorded, while
ordinary evaluation still requires earlier definitions. Rows with invalid syntax have
no expression references; malformed graph strings have no equation references.
Every edit rebuilds the graph and reevaluates the whole document. General selective
reevaluation and dependency highlighting are not currently implemented.

`ProgramResult.editablePoints` maps displayed point rows to their original editable
definition rows, including aliases. This includes literal free points, `Point()`,
and constrained `Point(curve)` points. Stored position and parameter inputs are
returned separately from displayed values; the document updates its caches only
from successfully resolved inputs.

`document/translation-targets.ts` resolves free points and supported shape constructors
to their original unconstrained point rows, preserving aliases and polygon outputs.
Group gestures union these rows and apply all source/input changes before one prepared
evaluation. Positions are calculated from the gesture's initial coordinates rather
than accumulated frame deltas. Cancellation restores the source, retained expressions,
input caches, and intersection history together.

## Validation

`npm test` runs the Node test suite. Tests cover geometry, language semantics,
document snapshots, rendering commands, and interactions/lifecycle using DOM and
Canvas fixtures in `tests/helpers/`. These fixtures do not verify real browser layout.
Test files run sequentially with a 256 MiB JavaScript heap limit per process to
bound parallel resource use. The source loader transpiles each dependency once
per process into shared temporary module files, uses compact file URLs, and
removes its temporary directory on exit. It does not recursively embed source
in data URLs, which would duplicate dependencies across the import graph.
Application integration tests are grouped into `app.test.mjs` (startup, viewport,
selection, and editor), `app-construction.test.mjs`, `app-polygon-tool.test.mjs`,
`app-selection.test.mjs`, `app-batch-attributes.test.mjs`, `app-document.test.mjs`
(dragging and stored inputs), `app-attributes.test.mjs`, and `app-regions.test.mjs`.
They share the browser and application fixtures in `tests/helpers/app-fixture.mjs`.
`tests/architecture.test.mjs` enforces imports between the geometry, language,
document, and presentation layers, including type-only imports. Geometry imports
only geometry; language adds shared errors and utilities; document adds language;
presentation may consume document and language data. These layers cannot import
Canvas or UI modules.
It also prevents native browser prompts/confirmations and native UI title
tooltips from bypassing the shared interaction components.

`npm run test:changed` selects affected tests through source/fixture dependencies;
`npm run test:area -- <area>` selects a feature area and its integration tests.
Shared infrastructure and unclassified runtime changes select the full suite.
See [the developer guide](development.md#validate-changes) for commands and
[AGENTS.md](../AGENTS.md) for when a full run is required. CI retains the full suite.

`npm run build` first checks these core modules with `tsconfig.core.json`, which
inherits the strict compiler settings but excludes DOM types and automatic
package types. This catches browser globals as well as browser-specific type
dependencies. It then checks the full browser app and produces the Vite build.

When changing geometry, parsing, interactions, or lifecycle behavior, add meaningful
regression coverage and use the required focused or full checks plus the build.
The operation and engine map is in [App flows](app-flows.md).

Viewport history stores center/scale and axes visibility in application snapshots.
The canvas interaction layer brackets pan gestures and groups wheel zoom bursts;
restoring a view does not emit another gesture. Provisional construction snapshots
are suspended/rebased around view steps and excluded from saved workspaces.
Version 2 workspace storage validates up to 21 snapshots with the current index,
retains version 1 compatibility, and retries with less history on quota failures.

Apollonius circles use signed-distance linear elimination and a quadratic in
`geometry/apollonius.ts`, reusing circle construction, polynomial roots, and shared
conic reduction. `Constructions` shares identities and saved branch history with
intersections/tangents. Matching uses bounded bitmask assignment for up to eight
circles and includes radius as well as center motion.

`canvas/rendering/latex-label.ts` measures KaTeX in temporary hidden DOM nodes,
then copies glyphs, rules, and SVG paths into the shared Canvas label runs.
Drawing, picking, thumbnails, and export previews consume the same measured
layouts. Measurement caches are bounded; temporary DOM nodes are always removed.
