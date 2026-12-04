# Geometry app

A 2D dynamic geometry app built with vanilla TypeScript, Vite, and Canvas 2D.
Write constructions in the editor or create geometry with the grouped canvas tools.
Geometry and dependent values update as points and sliders move.

## Getting started

[Open the app](https://benny-w.github.io/geo/) in your browser; no installation is needed.

1. Choose **Point** in the top toolbar, then click the canvas to place points.
2. Choose a construction such as **Segment** or **Circle** and follow the steps
   in the bar below the toolbar. Open a tool's arrow menu for related tools,
   or use **Search tools** (Ctrl+K / ⌘K). Hover or focus a result's **?** to
   see its instructions and assigned keyboard shortcuts.
3. Choose **Move** to drag free points and watch dependent objects update.
   Drag empty space to pan and scroll to zoom.
4. You can also type constructions in the editor, one per line. For example:
   `A = (0, 0)`, `B = (3, 0)`, then `s = Segment(A, B)` on separate lines.
5. Name your project in the top bar. Projects save in this browser automatically;
   open **Projects** to switch drawings or export a backup. Use **Settings**
   to customize tools, shortcuts, and appearance.

The **User guide** button beside Settings opens this README in a new tab.
See [Supported features](#supported-features) for canvas tools and interaction,
[Settings and shortcuts](#settings-and-shortcuts) for customization, and
[Reference](#reference) for the construction syntax.

## Development

Use Node.js 20.19+ in the 20.x series, or 22.12+ (the supported Vite ranges).

```sh
npm ci
npm run dev
```

```sh
npm test          # Geometry, language, document, rendering, and interaction tests
npm run build    # Strict TypeScript and browser-independence checks, then build dist/
npm run preview  # Serve the production build locally
```

Tests run one file at a time with a 256 MiB JavaScript heap limit per process.
Their TypeScript loader shares temporary module files instead of embedding copies
of dependency source; temporary files are removed when each process exits.
Architecture tests enforce core dependency directions. The build also checks
geometry, language, document, and presentation modules without DOM types, so
browser dependencies cannot silently spread into these layers.

## Publishing

The app is configured for **https://benny-w.github.io/geo/** using the
[`benny-w/geo`](https://github.com/benny-w/geo) repository. In that repository's
**Settings → Pages**, set **Build and deployment → Source** to **GitHub Actions**.
The workflow in `.github/workflows/deploy.yml` installs dependencies, runs the
tests, builds `dist/`, and publishes it when changes are pushed to `main`.
It can also be run manually from the repository's **Actions** tab.

Vite's base path is `/geo/`; local development and production previews use that
path too. If the repository name or hosting path changes, update `vite.config.ts`.
Icons, fonts, and the bundled demo projects are included in the published files.

## Supported features

- `//` starts a comment in the textbox, either on its own line or after a construction.
  Ctrl+/ or ⌘/ toggles comments on the current line or selected lines.
- **Insert image** adds a local PNG, JPEG, WebP, GIF, AVIF, or BMP (up to 5 MB)
  behind the geometry. The image icon is in the top construction toolbar beside Search and Wizards.
  Images can also be pasted while the canvas is focused or dropped onto the canvas
  to place them at the drop location.
  Click to select, drag to move, drag the bottom-right handle to resize with the
  original proportions, and press Delete/Backspace to remove. Images follow pan
  and zoom and are included in project saving, export/import, and undo/redo.
  Image overlays are not included in Asymptote output.
- Points, lines, rays, segments, circles, circular arcs, focal ellipses/hyperbolas/parabolas,
  general quadratic curves, and labeled angles.
- `Trace(object)` leaves a trail as an object moves, with trails following pan and zoom.
  Right-click a point or curve and choose **Trace** to toggle tracing on or off;
  turning it off deletes the rows tracing that object. Traces
  follow the object's color, with thin solid strokes, small solid point marks, and
  no labels. Other trace attributes stay independent of project style presets;
  traces of inline expressions start dark gray.
- Midpoints, perpendicular/parallel lines, bisectors, projections, reflections,
  intersections, tangents, polar lines/poles, triangle centers, isogonal conjugates,
  regions, polygons, and shortest-distance measurements.
- Circle radii and triangle inradii/circumradii, accepting triangle boundaries or regions.
- `Area` and `IsConvex` queries for polygonal regions, polygons, or ordered points.
- Regular polygons from two consecutive vertices or a center and vertex, with
  clockwise/counterclockwise direction and an integer number of sides (3–1000).
  Both tools are in the default **Polygons** menu and in tool search.
- Cross ratio, affine ratio, harmonic conjugates, vector products/directions,
  polygon boundary queries, arc measurements, and closest-point constructions.
- `IsOn` and `IsContained` queries for points on curves or in polygonal geometry.
- `IsCoincident(A,B)` and `A == B` compare point positions; `!=` also accepts points.
- `IsSeparated(A,B,curve)` (default alias `LieOnOppositeSidesOf`) tests whether
  points lie in different connected regions separated by the curve. Points on
  the curve return false. Segments and rays use their supporting line. Circles
  and ellipses separate inside from outside; parabolas separate their two sides;
  hyperbolas also separate their two outer lobes. Degenerate line pairs separate
  their component regions; empty curves, singletons, and open arcs do not separate.
- `IsIntersecting(s,t)` tests closed segments, including shared endpoints and overlap.
- `IsDistinct(A,B,...)` tests whether two or more points have pairwise distinct coordinates.
- `IsTangent(a,b)` tests whether two curves have a finite tangent contact within their bounds.
- Absolute values with `|expression|` or `abs(expression)`, including nested bars.
- Numeric expressions, degree-based trigonometry, hyperbolic functions, variables,
  point/vector arithmetic, rotations, translations,
  immutable lists, and sliders.
- Renaming a single-name definition in the editor updates its variable references,
  including graph equations and restrictions, together with undo/redo.
- Editor undo/redo groups continuous typing and repeated deletion into chunks.
  A 500 ms pause, cursor movement, or another editing action starts a separate step.
- Function-name suggestions in the editor and Configuration wizard; choose with arrows,
  then Tab or click to insert. Completed function names show a compact list of
  accepted argument signatures, including overloads. These popups appear only
  while typing at the end of a source line; clicking or navigating through existing
  text keeps them hidden. Suggestions never write ghost text into the source.
- Tooltips explain construction input order and show configurable keyboard shortcuts.
- Points support solid dots, hollow dots with white centers, and **Blend into curves**
  markers that disappear on visible incident curves while retaining labels and picking.
- **Settings → Canvas → Coinciding curves** controls shared portions of lines,
  segments, rays, arcs, and conics. **Color bands** (default) shows each distinct
  color in a wider stroke, with adjacent strips on straight and circular paths;
  **Blend colors** averages their colors in one stroke. **Original layering** shows
  the uppermost stroke on shared portions, without lower-layer fringes. Split
  segments keep round caps only at their original endpoints. The preference
  applies immediately across projects and is saved with browser settings.
- Segment and angle attributes include **Ticks**: ticks, slashes, or crosses,
  with one to four marks and adjustable size. Angles also support concentric arcs.
  Marks follow the object's color and thickness, stay readable through zoom, and
  are retained by saving, clipboard actions, undo/redo, and Asymptote export.
- Eleven default tool panels for moving, points, lines, related lines, reflection/feet,
  polygons, circles, conics, measurements, triangle centers, and restrictions at the right.
  Triangle centers
  include Circumcenter, Incenter, Excenter, Orthocenter, and Triangle Center by ETC index.
  New construction outputs use capital letters for points and lowercase letters
  for curves and other values, including overloaded and transformation commands.
  GUI constructions first fill the earliest unfinished assignment such as `A = `,
  keeping its name and row, before generating new names.
  TriangleCenter index entry shows the ETC center name in the construction bar
  and editor tips. IdentifyCenter annotations show the ETC index and center name directly;
  TriangleCenter results show the center name on hover.
- The inline **Search tools** field finds tools by name, including tools hidden
  from the construction panels. Matching tools appear below the field as you type.
  A divider separates search from image insertion. Ctrl+K or ⌘K focuses
  search from the editor or canvas. Click a result or press Enter
  to use it; arrow keys navigate results and Escape closes the popup.
  Hover or focus the question mark beside a result to see its instructions and
  current keyboard shortcuts, including custom bindings.
  Tools chosen through search run once and return to Select, even when also present
  in the construction bar. Construction bar tools stay active for repeated use unless
  **Return to Select after construction** is enabled. Shortcuts follow the bar behavior
  for tools in the bar; hidden tools run once.
- **Settings → Construction menu** customizes section names, count, and order,
  button order within each section, and which commands are included. Move buttons
  between sections or remove them to return them to the searchable available list.
  Tools select objects by clicking
  the canvas and let you enter numeric values or a Graph equation;
  point names and command arguments never need to be typed. A compact, full-width
  bar below the toolbar shows the next numbered step for every construction tool,
  restarting at step 1 after completion. **Back** returns to the previous step.
  Escape from a later step restarts at step 1; Escape at step 1 returns to Select.
  During intermediate steps, Ctrl+Z / ⌘Z restarts its inputs without undoing earlier
  project actions. At step 1 immediately after completion, it undoes that construction
  and keeps the tool active; at a fresh step 1, it exits to Select without undoing.
  Selected construction inputs stay highlighted in step colors until completion
  or cancellation. Restrictions use orange for the adjustable point and teal for
  condition inputs. Switching browser tabs preserves unfinished constructions.
  A brief confirmation appears in the bar
  before the next instruction, including the name when a point is created.
  Input methods are inferred from selections, such as vertices versus a triangle;
  only choices that cannot be inferred, such as a restriction condition, need a chooser.
  Vertex lists finish with **Finish**. Restrict first selects an existing movable
  point to adjust, then asks which restriction type to use. Choose a measurement
  comparison (`=`, `≠`, `<`, `≤`, `>`, `≥`) or a geometric condition, select its
  objects independently, and click **Apply restriction**. The
  adjustable point need not appear directly in the condition; angles use three
  selected points (the second is the vertex) or two lines. Measurements accept numbers
  or expressions; geometric conditions can be required or negated. A custom condition
  supports compound restrictions. Expression inputs share the editor’s font,
  function suggestions, and argument help. Use **Back** to change the restriction
  type while keeping the selected target; failed
  applications leave the inputs editable. Intersect chooses the branch near a clicked crossing.
  GUI intersection points use one-based `Intersect(a,b,index)` calls; selecting
  two curves creates a separate definition for each intersection.
  Tangent tools similarly create separate indexed `Tangent`, `InternalTangent`, or
  `ExternalTangent` calls. The tangent list functions are omitted from tool menus and search.
  All tools have related icons; tools in the same family can share an icon.
  Changes apply immediately, are saved across projects, and travel with settings
  export/import. Empty sections stay editable and do not occupy toolbar space.
  Restore the default layout independently of other settings. Hidden buttons retain
  their keyboard shortcuts.
  Menus, search, command headings, and settings share readable tool names, such as
  **Radical Axis**. Search also accepts source function names. Older saved layouts
  merge duplicate alias buttons automatically. Tool descriptions explain both the result and how
  to select objects and enter values.
  In Construction menu, Shortcuts, and Function aliases settings, hover or focus
  the question mark beside a tool or function to read its description.
- Inline radius/length inputs and construction previews for curves, computed points,
  angles, regions, triangle centers, and transformations. Hover previews appear only
  when every remaining input method requires a point next and enough inputs are known.
  Ambiguous point-or-object steps stay preview-free. Entered numeric values preview
  the result before committing; previews never change source, saved inputs, or history.
- Drag to pan with any construction tool selected, including while entering a value.
  Clicks construct on release; dragging never places an extra point.
- Constrained point dragging, pan/zoom,
  modifier-click selection on the canvas or editor gutter, Shift-click gutter ranges,
  right-drag object selection,
  dragging lines/polygons through free vertices, selected-group dragging,
  shared appearance controls for selected objects, with label text edited individually,
  and undo/redo for edits, object drags, panning, zooming, and axes visibility.
- Ctrl+A / ⌘A selects visible geometry only while the canvas is focused. Text fields
  retain native selection, undo/redo, and editing keys; editor and canvas undo/redo
  use the document history. Menus close when focus leaves them, with Escape returning
  focus to their button.
- With a single movable point selected and the canvas focused, arrow keys move it
  about 10 screen pixels per press; hold Shift for 1-pixel steps. Curve-constrained
  points stay on their curves, and moves support undo/redo.
- Canvas copy, cut, and paste with Ctrl+C/X/V or the standard macOS Command shortcuts.
  Copies include construction dependencies, stored inputs, appearance, and tracked
  intersection/tangent branches. Colliding names receive subscripts such as `A_{1}`.
- A canvas right-click menu with clipboard actions, compact appearance controls,
  and access to the full attribute panel. Right-clicking anywhere in an editor
  row’s left gutter, including its line number, also opens its attributes.
  Right-drag selection remains available.
- Right-click an object and choose **Rename…** to enter a new name in a small popup.
  **Update label** appears checked only when the label differs from the variable name;
  uncheck it to retain that label. Matching labels follow the renamed variable automatically.
  References update with the name, and the whole change is one undo step.
- The last circle in each color palette opens HSB sliders, hex input, a live color
  swatch, and a toolkit of up to twelve saved colors. **Add to toolkit** explicitly
  saves the previewed color; moving sliders, typing hex values, and choosing swatches
  do not add colors automatically. The active project's default point, curve, and
  conic colors are included on opening a project and changing its style. The custom color
  button uses the same selection ring as the standard swatches when a custom color
  is active. Curves support
  solid/dotted/dashed lines,
  and fills support solid, striped, dotted, or crosshatched patterns with independent region colors.
  Region color offers **No fill** and **Use boundary color** alongside the color palette.
  Shapes default to black with no fill and a ready 20% opacity; angle sectors start shaded.
  Conics shade on the side containing the foci,
  and standalone regions retain an outline.
- Size, thickness, opacity, and color controls preview changes as you type or pick.
  Clicking a point's label selects the point, including when geometry lies behind it.
- Drag selected objects' labels independently within 120 CSS pixels of an
  attachment point. Infinite line labels start at the screen edge; dragging switches
  to a fixed line parameter, with unrestricted movement along the line and a
  120 CSS pixel perpendicular limit. The attribute panel switches between
  **Screen edge** and **Fixed on line**, including for multiple lines.
  Label placements support undo/redo and local saving.
- Labels use fixed offsets from their attachment points. Automatic label
  positioning is available as an option in the Asymptote wizard.
- Canvas labels use locally bundled Computer Modern fonts from KaTeX, with
  math-italic letters and upright numerals. Object names and custom label text
  render apostrophes as raised primes and support subscripts and superscripts,
  such as `A_{52}^2`. This is font-based
  rendering, not a full LaTeX parser.
- `Restrict(P, condition)` keeps an existing free or curve-constrained point satisfying
  comparisons or `IsCollinear`, `IsCyclic`, `IsOn`, `IsContained`, `IsConcurrent`, `IsParallel`, and `IsTangent`, updating its dependents.
  Join conditions with `&&` to enforce them together in one call.
  Negate a condition with `!`, as in `!IsCollinear(A,B,C)` or `!(a == b)`.
  Numeric comparisons support `==`, `!=`, `<`, `<=`, `>`, and `>=`.
  Chains such as `a == b == c` enforce each adjacent comparison.
  Each restriction row shows satisfaction from 0% at the acceptance boundary to
  100% for an exact match. Solves target greater precision while accepting small
  floating-point discrepancies. Relevant unmentioned free points may move only
  when the explicit targets cannot satisfy the conditions by themselves.
  Mutually dependent restrictions on several points solve simultaneously.
  Restricted-point drags follow local solutions with a small search budget and
  retry shorter moves before crossing a collapsing configuration. Connected
  restrictions on several inputs retain a small numerical clearance for previously
  distinct inputs and positive-radius circles; existing coincidences remain allowed.
  Failed moves retain the last valid state.
- A Configuration wizard searches for up to twenty configurations satisfying several
  lengths, angles, comparisons, or geometric predicates together. Choose a result
  to display it, with undo/redo and automatic saving. Searches show progress and
  an explicit message when no configurations are found.
  Remaining freedoms, including unmentioned free points, are explored to sample
  different diagrams when the conditions admit a continuous family.
  Checkboxes control whether translations, rotations, and reflections count as
  distinct. Translation-equivalent results are centered near the origin when the
  construction and conditions permit it.
- An Asymptote wizard in the right sidebar exports the current drawing as
  self-contained `.asy` source. Set `unitsize` in centimeters per world unit,
  all label sizes in points, or individual label sizes. The initial unit size
  matches the normal canvas label proportions at `fontsize(10.5)`.
  Choose automatic label placement or retain current placements. The marked
  canvas preview is temporary; closing the sidebar restores normal appearance
  without changing saved attributes. Dragging preview points updates the main
  construction and persists after closing. While open, Ctrl/Command+Z and redo
  use a separate history for point drags and document edits, stopping at the
  opening state. Closing forgets that history and groups its retained document
  changes into one main-editor undo step.
  Choose **Temporary appearance** to immediately override custom object styling
  for this preview and export, retaining dotted and dashed line styles;
  closing restores project styling.
  **Dot sizes (%)** and **Curve widths (%)** scale export-only dimensions.
  Dot diameters and curve widths use fixed physical sizes (0.75pt per CSS pixel),
  independent of canvas zoom and `unitsize`; the preview uses the same conversion.
  Drag any preview label directly to adjust its export position. These label edits
  stay separate from the normal drawing and are remembered for surviving objects
  when the wizard reopens during the session, including with automatic placement on.
  Resize the clipping box by dragging its sides or corners, or set its four world
  coordinates in the sidebar. The dimmed area is excluded from the export.
  Source uses named `pair` variables, native `dot`, `draw`, `circle`, `arc`, and
  compact `dot("$A$", A, …*dir(…), pen)` calls combining point markers and labels.
  Direction and spacing approximate the preview, including dragged labels;
  hollow dots use `Fill(white)` and blended markers retain their labels.
  The most common point fill is set once with `dotfilltype`; exceptions specify it locally.
  Colors are named at the start, coordinates use five significant digits, and
  paths are inline except for angle markers. Adjacent fills and strokes use `filldraw()` when drawing order
  permits. General conics use compact analytic paths, with short
  parametric functions for hyperbola branches. Points retain world coordinates,
  shapes reuse their named vertices, and drawing order is preserved. The exported
  figure clips geometry and labels to the chosen box without exporting its border
  or a background rectangle. Solid fills, colors, line styles, axes, and trace samples are included.
  Solid, hollow, and blended point markers retain their canvas styles and sizes
  in native output, including hollow white centers and retained traces.
  **White label outlines** is on by default and uses the LaTeX `contour` package;
  turn it off for plain TeX labels. **Hide shaded backgrounds** temporarily removes
  all region, conic, angle, and retained-trace fills from the preview and export.
  Striped, dotted, and crosshatched fills are omitted in both the preview and
  export for now. Native TeX typography can differ slightly from canvas labels;
  glyph outlines and pixel masks are not exported.
  Render a downloaded file with `asy -f pdf diagram.asy`.
- Layered picking selects one object: points before curves before filled regions,
  with later definitions winning ties. Extra point selection padding yields to
  angle markers; clicks close to a point still select the point. In Move mode,
  hollow polygon interiors pass clicks through; construction tools can pick those
  interiors when they accept polygons, including **Midpoint or center**.
- Automatic local saving restores the editor, geometry, object appearance, sliders,
  axes visibility, pan/zoom view, and up to 20 recent undo/redo steps after refresh.
- A fixed-size, scrollable Projects browser with simplified drawing thumbnails, nested folders,
  new projects, renaming, independent copies, deletion, and automatic per-project saving. Import/export
  `.geometry` files for local backups or transferring documents between browsers.
  The pencil edits project and folder names inline; Enter or leaving the field
  saves, and Escape cancels.
- Coordinate axes start hidden; an Axes toggle in the bottom-right corner shows or hides them.
- A resizable editor with code fading at its right edge. Angles and distances
  show numeric captions by default, with optional custom prefixes.
  Angle captions show whole degrees by default. **Decimal places** in angle
  and distance attributes sets the digits after the decimal point from 0 to 15.
  Clearing it restores the default. Precision is retained in saving, undo/redo, and Asymptote export.
  Small acute markers grow for readability;
  right and larger angles stay compact, with shaded squares for right angles.
  Click an angle's arc or anywhere inside its marker to select it, including when
  shading is hidden. Angle interiors share the curve picking layer, so later
  angles take priority over earlier supporting lines; points still take priority.
- Compact line extent controls render across the screen, between two chosen points,
  or between the outermost points constructed on the line. Lines through two points
  proven to lie on an existing line share its known points, including intersections
  constructed with inline lines. Multiple selected lines share an extent mode while
  keeping separate endpoint choices.

```text
A = (0,0)
B = (3,4)
g = Line(A,B)
c = Circle(A,2)
P = Point(c)
IntersectList(g,c)
```

Variable names may contain apostrophes after the first character, such as `B'`
or `B''`. Strings require double quotation marks, as in `Graph("y=B'.x")`;
apostrophes cannot delimit strings.

The following commands are also available through **Search** and
**Settings → Construction menu**. Point-valued vectors use their coordinates
relative to the origin. Calculated points remain fixed; dependencies update
when their inputs move.

| Command | Arguments and result |
| --- | --- |
| `RegularPolygon(A,B,n[,direction])` | A and B are consecutive vertices; returns ordinary polygon edges and a region. |
| `RegularPolygonByCenter(O,A,n[,direction])` | O is the center and A is the first vertex; returns a polygon. |
| `CrossRatio(A,B,C,D)` | Collinear points; signed ratio AC·BD/(BC·AD), matching GeoGebra. Zero denominators are errors. |
| `AffineRatio(A,B,C)` | Collinear points; t such that C = A + t(B − A); A and B must differ. |
| `HarmonicConjugate(A,B,C)` | Collinear points; constructs D with cross ratio −1. C must differ from A, B, and their midpoint. |
| `RatioPoint(A,B,t)` | Fixed point A + t(B − A), allowing extrapolation. |
| `Dot(u,v)`, `Cross(u,v)` | Dot product and signed 2D determinant of point-valued vectors. |
| `UnitVector(u)`, `PerpendicularVector(u)` | Unit direction or 90° counterclockwise vector of the same length; also accept a supporting line. A zero vector has no unit direction. |
| `Length(object)` | Vector magnitude, segment length, circle circumference, or circular arc length. Infinite lines and rays have no finite length. |
| `Perimeter(p)`, `Semiperimeter(p)` | Boundary length or half boundary length of a polygon or straight-sided region. |
| `SignedArea(p)` | Oriented shoelace area; positive for counterclockwise order. |
| `Vertex(p,i)`, `Side(p,i)` | Fixed vertex or segment at a **one-based** boundary index; the last side closes to the first vertex. |
| `InteriorAngles(p)` | Immutable list of numeric angles in degrees, in vertex order, including reflex angles of a simple concave polygon. |
| `IsPerpendicular(g,h)` | Condition testing perpendicular supporting lines, including rays and segments; usable in restrictions. |
| `Diameter(c)` | Twice the radius of a real circle. |
| `ArcLength(arc)`, `SectorArea(arc)` | Circular arc length or its swept sector area, including major arcs. |
| `Slope(g)` | Supporting-line rise/run; vertical lines give a row-local error. |
| `ClosestPoint(P,curve)` | Nearest fixed point, respecting segment, ray, and arc bounds. |

For both regular-polygon commands, `direction` is `1` for counterclockwise
(the default) or `-1` for clockwise. For the canvas tools, select the two defining
points and enter the number of sides, then hover and click on either side of the
line through those points. The side-based polygon lies in the chosen half-plane.
For a center-based polygon, the chosen half-plane contains its next vertex;
the preview marks that vertex as the direction switches. A click on the dividing
line leaves the construction pending. Direction picking uses the mouse position
without snapping to nearby points or curves.
The tools create the polygon perimeter and named `Vertex(p,i)` definitions for
every generated vertex, reusing the selected vertex points. These outputs stay
dependent on the polygon and are created in one undo step. Typed regular-polygon
expressions still return the ordinary polygon value. Their defining points stay
editable; generated vertices are fixed. A polygon defined by two free named points can be translated as a whole
through those points. `Vertex`/`Side` accept polygons or straight-sided regions;
polygon queries do not treat inverted curved boundaries as straight edges.

An otherwise unknown name such as `A'B` denotes `Line(A',B)` when it has exactly
one split into two existing point names. Numeric contexts use `Distance(A',B)`
instead, as in `2A'B` or `Circle(A,A'B)`. Whitespace is also accepted, as in `A' B`.
Coincident points give distance zero. Existing variables and valid arithmetic keep
their meaning; ambiguous splits require explicit `Line` or `Distance` arguments.

Open **Configuration wizard** in the toolbar and enter one condition per line,
such as `AB == 6` or `Angle(A,B,C) == 90`. Equality conditions require `==`.
The search moves relevant free points and
curve parameters together, keeping calculated points fixed to their definitions
and sliders at their current values. Results remain separate from the drawing
until selected. The bounded numerical search can miss solutions; an empty result
does not establish impossibility. See the
[wizard reference](docs/interactions.md#configuration-wizard) for details.

Ordinary definitions evaluate from top to bottom. `Restrict(P, condition)` solves
after ordinary evaluation and updates the original editable point definition;
its condition may reference dependent definitions below the restriction row.
It is a standalone command with a satisfaction percentage and no assignable value or appearance controls.
Dragging chooses among valid positions and intervals, with `<` and `>` treated
as inclusive. Changes to other inputs first continue the nearby solution before
falling back to a broader search. Free points use bounded local projection onto
the condition's locus or region, with at most 192 condition trials per solve and
no plane scan. Searches reuse invariant expressions and cached curve solutions.
Containment supplies signed boundary distances; fixed polygonal regions project
directly onto their nearest edges or vertices when all conditions hold there.
Equality and inequality conditions solve together, with inequalities activating
only where needed. Cached straight and circular intervals avoid repeated distance searches.
Mutually dependent restricted points use a bounded joint solve, moving their free
coordinates and curve parameters together. Each coupled group supports up to eight
points and 64 condition residuals, sharing at most 256 condition trials per update.
Independent restriction groups share document evaluation, and repeated joint trials
reuse their results. After interaction pauses, a finite idle job retries failed
restrictions with additional starts, yielding between condition trials. A recovered
solution updates the document atomically and joins the originating undo step.
Otherwise idle work prepares derivatives for up to four coupled groups to reduce
work on the next nearby drag. Interaction and hidden tabs cancel unfinished work.
Cached corrections are checked against the current construction.
Restricted literal coordinates display four significant digits while retaining
full-precision solved positions internally through edits, undo, and refresh. See
[restriction syntax and numerical limits](docs/language.md#restrictions-and-conditions).
Errors stay on their source rows, and
independent constructions keep working. Only top-level geometry results are drawn;
extract a point from an intersection list to display it, or use `Intersect(a,b)`
for the first nontrivial point and `Intersect(a,b,i)` for the i-th point (one-based).
Previously defined points constructed to lie on both curves come first, in
definition order; `Intersect` results and their aliases do not change that ordering.
`Intersect(a,b,i,condition)` filters candidates before counting the one-based index.
In the condition, `self` or the directly assigned point name denotes each candidate,
as in `P=Intersect(a,b,1,IsContained(P,t))` or
`Intersect(a,b,1,IsContained(self,t))`.
Other intersections track their previous branches during
dragging, with remembered branches for recovery after disappearance. If all
intersections are trivial, `Intersect(a,b)` returns the first point.

Missing closing parentheses and square brackets are previewed in gray when appending
them makes a row valid; its result is displayed without changing the source. Press
Enter at the end of that row to insert the closing brackets and a newline together.
Extra or mismatched closing brackets are left untouched.
`Restrict()` requires its closing parenthesis before its condition is enforced by default;
Settings can change this policy or disable bracket previews altogether.

`TangentList(P,c)` returns the lines through point `P` tangent to curve `c`.
`Tangent(P,c)` selects the first line; `Tangent(P,c,i)` selects the i-th line
(one-based). Tangent contacts track their branches during dragging and recover
after disappearance. `TangentList(a,b)` and `Tangent(a,b,i)` also accept two
conics and return their common tangents, with shared history for reversed arguments.
All tangencies are treated as nontrivial.
For two circles, the default `TangentList(a,b)` order puts external tangents
before internal tangents. `ExternalTangentList(a,b)` and `InternalTangentList(a,b)`
return the corresponding subsets. `ExternalTangent(a,b,i)` and
`InternalTangent(a,b,i)` select one, defaulting to the first when the one-based
index is omitted.
The intersection list function is named `IntersectList` (formerly `IntersectionList`).

`Polar(P,c)` returns the polar line of point `P` with respect to conic `c`;
`Polar(g,c)` returns the pole of line `g`. Nonunique results and results at
infinity produce errors on their source rows.

`Center(A,B)` returns the midpoint of two points. `Center(segment)` returns the
segment midpoint, and `Center(conic)` returns a circle, ellipse, or hyperbola's
center. Conics without a unique finite center, including parabolas, produce a
row-local error. `Center(polygon)` and `Center(region)` return the area centroid
of a straight-sided boundary, which is the center for a regular polygon.
Zero-area boundaries produce a row-local error.
`PerpendicularBisector(segment)` also accepts a single segment.

`FocusList(c)` returns a conic's distinct foci as an immutable list of fixed points.
`Focus(c)` selects the first focus; `Focus(c,i)` selects the i-th focus (one-based).
Ellipses and hyperbolas have two foci, parabolas have one, and circles (including
zero-radius circles) return their center once. The retained conic parameterization
determines the order. Empty conics and degenerate line pairs return an empty list;
selecting a missing focus produces a row-local error. Extract list items with
zero-based indexing to display them, as with other lists.

`Ellipse(F,G,P)` and `Hyperbola(F,G,P)` construct the conic with foci `F,G`
through `P`. `Parabola(F,g)` uses focus `F` and the supporting line of directrix
`g` (a line, ray, or segment). These tools share panel 7 with the default five-point
conic tool. Degenerate or numerically collapsed focal constructions produce
row-local errors, including a third point at either focus. Coincident ellipse foci
give a circle only when its radius is positive.

`Exsimilicenter(a,b)` and `Insimilicenter(a,b)` return the fixed external and
internal homothety centers of two real circles. These commands are editor-only.
Equal radii have no finite external center; two zero-radius circles have neither
center. Undefined or nonfinite results produce row-local errors.

`Distance(P,object)` (alias `Dist(P,object)`) returns the shortest distance from a
point to another point, line, ray, segment, conic, or polygon/region boundary.
`Distance(g,h)` measures two infinite lines, returning zero if they intersect.
The Distance tool is in panel 8
alongside Angle. Its numeric result appears in the editor and as a canvas label
near the midpoint of the measured gap, updating as the inputs move.

`RadicalAxis(c1,c2)` returns the equal-power line of two circles.
`RadicalCenter(c1,c2,c3)` returns the fixed point of equal power to three circles.
Either command accepts points in any argument position as zero-radius circles.
Nonunique results and results at infinity produce row-local errors.

`TriangleCenter(A,B,C,n)` and `TriangleCenter(triangle,n)` support ETC centers
X(1)–X(200), except the Euler infinity point X(30). Named commands include `Incenter`, `Centroid`,
`Circumcenter`, `Orthocenter`, `NinePointCenter`, `SymmedianPoint`, `GergonnePoint`,
`NagelPoint`, `Mittenpunkt`, `SpiekerCenter`, `FeuerbachPoint`,
`FirstIsogonicCenter`, `SecondIsogonicCenter`, `FirstIsodynamicPoint`,
`SecondIsodynamicPoint`, `FirstNapoleonPoint`, `SecondNapoleonPoint`,
`ClawsonPoint`, `DeLongchampsPoint`, `SchifflerPoint`, `ExeterPoint`,
`BrocardMidpoint`, `BevanPoint`, and `FermatPoint`, each accepting three points
or a triangle polygon or region, including `t` from `c,a,b,t=Polygon(A,B,C)`.
Additional named commands include `KosnitaPoint`, `PrasolovPoint`,
`ThirdBrocardPoint`, `TarryPoint`, `SteinerPoint`, `ParryPoint`,
`KiepertHyperbolaCenter`, `JerabekHyperbolaCenter`, `IsoperimetricPoint`,
`EqualDetourPoint`, `ApolloniusPoint`, `BrocardCircleCenter`, and `SchouteCenter`.
`FermatPoint` returns the distance-minimizing point, including the vertex at an
angle of at least 120°; ETC X(13) retains its isogonic definition. See the
[triangle-center reference](docs/language.md#triangle-centers) for constructions
and undefined cases.

`IdentifyCenter(P,A,B,C)` or `IdentifyCenter(P,triangle)` identifies a construction
by moving its original free points in isolated trials, respecting curve constraints
and `Restrict` conditions. It returns the lowest ETC index that keeps matching.
No match or insufficient distinct valid trials produces a row-local error.
This is a numerical check, not a proof; the trials do not edit the document or its history.

`Incircle(A,B,C)` or `Incircle(triangle)` constructs the triangle's inscribed circle
using its incenter and a perpendicular projection onto a side. The triangle can be
a polygon or a three-vertex region.

`Excenter(A,B,C)` constructs the A-excenter, and `Excircle(A,B,C)` constructs
the A-excircle. `Excenter(triangle,P)` and `Excircle(triangle,P)` select the
excenter or excircle opposite vertex `P` of a triangular polygon or region.
A point whose coordinates do not match a vertex produces a row-local error.

`Radius(conic)` returns a real circle's radius, including zero-radius and implicit
circles; other conics have no single radius and produce an error. `Inradius` and
`Circumradius` accept three points, a triangle polygon, or a three-vertex region.

`Area(region)` or `Area(A,B,C,...)` returns the nonnegative shoelace area.
`IsConvex(region)` or `IsConvex(A,B,C,...)` returns whether the ordered boundary
is convex and non-self-intersecting. Both also accept polygon values or a list
of at least three points. Straight vertices along an edge are allowed; repeated
vertices, retraced edges, and zero-area polygons are not convex. Self-intersecting
areas use signed contributions before taking the absolute value, matching polygon tags.

`IsDistinct(A,B,...)` returns `true` when all supplied points have different
coordinate pairs, and `false` when any pair coincides. It requires at least two
points. Pairs within `2e-8` world units plus a floating-point roundoff allowance
count as coincident, including independently solved copies of the same point.
An optional final real number controls coincidence sensitivity: `IsDistinct(A,B,s)`
uses `2e-8 * 10^s` world units, keeping the roundoff allowance. The default is `0`;
`1` catches points ten times farther apart as coincident, `-1` narrows the tolerance
tenfold, and fractional values give finer control. It also works with more points.

`IsOn(P,object)` and `IsContained(P,object)` accept curves, polygons, and regions.
`LiesOn(P,object)` is a default alias for `IsOn(P,object)`.
Both test membership on lines, rays, segments, and arcs (respecting their bounds),
and inside or on the boundary of regions. For complete proper conics, `IsOn`
tests the curve, while `IsContained` includes its boundary and the side containing
at least one focus: inside ellipses and circles, inside the opening of parabolas,
and beyond either branch of hyperbolas. Degenerate conics retain curve membership.
For polygons, `IsOn` tests only the perimeter, while `IsContained` includes the
interior and boundary. Self-intersections use the same even-odd fill rule as the
canvas. Results update when either input moves.

Boolean geometry queries use the `Is` prefix: `IsCollinear(A,B,C)`,
`IsCyclic(A,B,C,D)`, `IsOn(P,curve)`, `IsConcurrent(g,h,k)`, `IsParallel(g,h)`,
`IsDistinct`, `IsContained`, and `IsConvex`.
`IsTangent(a,b)` accepts lines and conics, including circles, segments, rays, and
arcs. It requires finite contact within both curves' bounds. Overlapping,
empty, and singleton curves are not tangent; degenerate conics can contribute
real line components. General conics may touch at one point and cross elsewhere.

`IsogonalConjugate(P,A,B,C,...)` or `IsogonalConjugate(P,polygon)` returns the
fixed isogonal conjugate of `P` with respect to three or more ordered vertices.
Polygonal regions are also accepted. The reflected vertex lines must all meet
at one finite point; otherwise the call produces a row-local value error.

`Ray(A,B)` starts at point `A` and extends through `B` indefinitely.
Rays support intersections, constrained points, and dragging through free defining points.

`Arc(A,B,C)` draws the circular arc from `A` to `C` through `B`.
`ComplementArc(A,B,C)` draws the other arc between those endpoints.
`MinorArc(A,B,C)` and `MajorArc(A,B,C)` choose the shorter and longer arc;
both choose the complement when the arcs are semicircles. All arcs include both
endpoints. These editor commands require three distinct noncollinear points and
support constrained points, intersections, distances, and transformations.

`Angle(A,B,C)` measures the smaller angle at `B` from 0° to 180°, usable
in arithmetic and `Rotate`. Its canvas marker defaults to the smaller angle;
the Angle appearance control switches to the directional angle, including reflex
angles. For example, a clockwise quarter turn has value 90° and can display as 90° or 270°.
`Angle(g,h)` accepts lines, rays, or segments and uses their supporting intersection,
the reverse of `g`'s parameter direction, and `h`'s forward direction. Thus
`Angle(Line(A,B),Line(B,C))` matches `Angle(A,B,C)`. Reversing one line supplements
the value. Distinct parallel lines have no finite angle vertex.

`DirectedAngle(A,B,C)` (alias `MeasuredAngle(A,B,C)`) constructs the
counterclockwise angle from `BA` to `BC` modulo 180°. `DirectedAngle(g,h)` and
`MeasuredAngle(g,h)` also accept two lines, rays, or segments; reversing either
line leaves the angle class unchanged. Parallel lines have angle 0°.
The object draws a counterclockwise arrow, optionally shaded sector, and plain degree label.
Arithmetic automatically converts it to its representative in
`[0°,180°)` and returns ordinary numbers: for a 135° directed angle `a`, `a+60`
is 195 and `a/2` is 67.5. `Angle()` converts to `[0°,180°]`.
Both kinds support rotation and retain their type through aliases. Display settings
do not change the value used in arithmetic, editor annotations, or rotation.

`Sin`, `Cos`, `Tan`, `Sec`, `Csc`, and `Cot` take degrees. Their inverses
`Arcsin`, `Arccos`, `Arctan`, `Arcsec`, `Arccsc`, and `Arccot` return degrees.
All have unitless hyperbolic variants: `Sinh`, `Cosh`, `Tanh`, `Sech`, `Csch`,
`Coth`, `Arcsinh`, `Arccosh`, `Arctanh`, `Arcsech`, `Arccsch`, and `Arccoth`.
Each takes one numeric argument; undefined or nonfinite results are row-local errors.
These functions evaluate expressions; graph strings still support only lines and conics.

Points also act as vectors: use `A+B`, `A-B`, `3A`, `A*3`, `A/2`, and unary signs.
For example, `A=(2,3)`, `B=(3,5)`, and `C=3A+B` give `C=(9,14)`.
Calculated points are fixed and update with their inputs.

`Rotate(object,angle,center)` rotates counterclockwise by numeric degrees around
a point. `Translate(object,vector)` shifts an object by a point vector, such as
`Translate(object,B-A)`. Both accept points, curves, polygons, regions, and angle
markers, preserving curve parameterizations and bounds.

`Trace(object)` accepts one point, curve, polygon, region, or angle marker, either
assigned or standalone. For example, `Trace(Midpoint(A,B))` leaves successive
positions behind as `A` or `B` moves. Trails accumulate during point/slider drags
and edits; unrelated redraws do not erase them. Pan, zoom, resize, and display
density changes redraw the retained positions in world coordinates. Traces have no
labels or label attributes; retained ink does not intercept clicks or drags.
Trace points start as solid dots, including in Sketch mode. Explicit color and
line-style changes remain available.
Trails survive temporary undefined positions, but hiding or removing the trace
clears its trail. Trail ink is session-only and is cleared on reload or project
switch; the `Trace` definition is saved normally.

## Settings and shortcuts

The gear in the top-right project bar opens global settings:

- **Default styles:** Sketch is the initial default for new projects. A preset list
  contains Classic, Olympiad, Sketch, Color, and saved
  custom presets. **Clone preset** makes a named copy of the selected style;
  **New preset** also copies the selected style, starting with the name “New preset”.
  Adjust its colors, point styles and sizes, thickness, shading, label visibility, size, and
  outlines. A live Canvas preview includes points, lines, segments, circles, an
  ellipse, a region, an angle, and a distance caption. Built-in presets remain
  available as templates; all labels use Computer Modern.
  Preset colors use the same color picker and project toolkit as object attributes,
  region fills, and the canvas menu.
  Separate selectors choose the default for new projects and the current project,
  whose name appears beside its selector. Choosing a current-project preset updates
  untouched styling, preserves explicit overrides, and is one undo step. All untouched
  attributes follow the current object type and preset, including intermediate values
  while typing. Choosing a value explicitly keeps that override even when it matches
  the current default. Overrides survive type changes, undo, and refresh, and stay
  dormant while a property does not apply to the object. Older saved styling is
  preserved when its origin is unknown; **Apply to all objects** resets it to defaults.
  Each project saves an independent copy of its appearance, including
  in backups and history. Editing a template leaves saved projects unchanged until
  that preset is chosen again. Older projects use Classic defaults while preserving
  saved object attributes. **Apply to all objects in [project name]** replaces individual styling with
  the selected preset in one undo step, retaining custom label text, placement,
  hidden objects, and geometric display choices. All point styles support mixed
  selections and Asymptote export.
- **Editor:** independent function suggestions and argument-signature lists in each
  textbox, missing-bracket previews, waiting for an explicitly closed `Restrict()`,
  and reference updates when renaming point definitions.
- **Point memory:** separately retain deleted point names and surviving-line inputs
  through partial/invalid edits. Disabling a cache discards its dormant entries on
  subsequent source edits or restoration; active point precision remains intact.
  Name memory still takes priority over line history when enabled.
- **Canvas:** tooltips, provisional construction previews, label dragging,
  curve/intersection snapping and snap distance, wheel zoom, and zoom speed.
  Construction bar tools stay active after creating an object by default. Enable
  **Return to Select after construction** to switch to Select automatically after
  each completed construction.
- **Shortcuts:** a searchable list of every function, plus selection/move and
  construction variants. Click a field and press a letter, digit, or F-key, with
  optional modifiers, to assign it; add multiple bindings or remove them individually.
  Ctrl/Command bindings work while the main textbox is focused. Plain keys and
  Shift/Alt-only bindings stay inactive in text fields. Canvas tools activate and focus the canvas;
  other functions start canvas selection and value entry, even when hidden from the toolbar.
  Conflicts name the assigned function or the reserved editing, browser, or system
  action. Other combinations, including Ctrl/Command+Shift+D, can be assigned;
  the app cancels their browser action when it receives the key event. Some browser
  or system shortcuts are intercepted before reaching the page. Settings and command
  dialogs suppress construction shortcuts. Untouched old defaults upgrade to the
  new modifier bindings.
- **Function aliases:** search built-in functions and assign comma-separated aliases.
  Aliases are case sensitive, unique, and reserved against variable definitions.
  They use the same parsing and evaluation as their canonical function, including
  `Point`, `Graph`, `Slider`, and `Restrict`. Default aliases such as `Dist` and
  `MeasuredAngle` appear in the editable fields alongside custom aliases; remove
  or replace them there. Removed names stop working as calls and disappear from
  completion candidates. Disabled defaults and custom aliases persist through
  refresh and settings export/import. Older settings retain the default aliases.

Defaults use **Ctrl/Command+Alt**, with optional Shift: `P` creates points,
`Shift+L` draws lines, `S` draws segments, `Shift+C` draws circles,
`Shift+I` finds intersections, `N` creates perpendiculars, and `R` starts Restrict.
`V` selects/moves. Untouched earlier defaults gain the Restrict shortcut automatically.
Hover over a tool or filter Shortcuts to see its complete binding. Restore shortcuts
resets only bindings; explicit custom bindings remain intact during upgrades.
Tooltips and shortcut fields automatically show ⌘ on macOS and Ctrl on Windows
or Linux. Alt is labeled Option on macOS; saved bindings remain portable between
operating systems.

Settings apply and save automatically in this browser's local storage as you type
or change a control, including function aliases, preset names, and construction
section names. Invalid edits retain the last valid setting until corrected.
Appearance defaults are captured when a new project is created, while other
preferences apply across projects. Export/import
settings as JSON to transfer custom presets, preferences, and aliases to another browser. Project
`.geometry` exports include that project's appearance defaults but not global
preferences or aliases. A source file using custom aliases requires those aliases
in the destination browser. Invalid imports leave active settings intact, and blocked browser storage still permits settings for the current session.

## Project organization

| Location | Responsibility |
| --- | --- |
| `src/geometry/` | Pure world-space geometry and curve paths |
| `src/language/` | Parsing, expressions, built-ins, argument signatures, program evaluation, and isolated center-identification trials |
| `src/idle-preparation.ts` | Bounded scheduling of restriction cache preparation and failed-search recovery |
| `src/document/` | Source edits, stored inputs, clipboard fragments, snapshots, and history |
| `src/presentation/` | Object classification and appearance capabilities, project defaults, point styles, and appearance persistence |
| `src/settings/` | Validated global preferences, named preset library, new-project defaults, and shortcuts |
| `src/canvas/` | Viewport, pointer interaction, drawing, and picking |
| `src/canvas/asymptote/` | Readable Asymptote geometry, identifiers, and TeX labels |
| `src/ui/` | Editor/completion UI, settings dialog, tooltips, sliders, toolbar, clipboard, canvas menu, attributes, and shared viewport-bounded popup placement |
| `src/app.ts` | Component coordination and selection |
| `src/construction.ts` | Tool sessions, step navigation, provisional edits, and construction undo grouping |
| `src/construction-tools.ts` | Tool metadata, input eligibility, counts, and argument ordering |
| `src/restriction-tools.ts` | Restriction choices, comparisons, summaries, and condition source builders |
| `src/workspace-storage.ts` | Versioned local workspace saving and restoration |
| `src/project-storage.ts` | IndexedDB project/folder library, migration, and interrupted-save recovery |
| `src/projects.ts` | Project switching, autosave coordination, and file import/export |
| `tests/` | Regression tests and shared browser fixtures |

## Reference

- [Language reference](docs/language.md): syntax, built-ins, graph equations, and errors.
- [Interaction reference](docs/interactions.md): tools, editor, appearance, dragging, and undo.
- [Architecture](docs/architecture.md): module map, curve representations, evaluation, and validation.
- [Project guidance](AGENTS.md): contribution conventions and deferred work.
- [Icon credits and license](public/icons/CREDITS.txt).
- [Label font credits and license](public/fonts/CREDITS.txt).

Each project saves automatically in this browser's IndexedDB storage, including
full-precision point positions and curve parameters, slider values and control positions,
intersection/tangent branch history, appearance caches, axes visibility, and recent
undo/redo snapshots. A small Projects button opens the thumbnail library; edit the
name beside it to rename the current project. Copies retain the entire document
and undo history and can be edited independently. The last open project restores
after refresh. Existing single-workspace saves migrate to “My project” on first use.
Selection lasts for the app session.

The project library includes three editable demos: **2026 IMO P2**, **2010 ISL G7**,
and **2025 ISL G8**. They are installed once per browser from `public/demos/`,
preserving the supplied diagrams, embedded images, styling, and view positions.
Demos start without the original editing history. Existing projects and the active
project are preserved; editing, renaming, or deleting a demo persists across reloads.
If a demo download fails, saved projects remain usable and installation retries on
the next reload.

Project thumbnails frame the visible diagram with a little surrounding space,
hide labels and axes, draw all curves with solid strokes, and keep strokes and
points readable at preview size.
Previews use 1440×900 lossless images for sharp lines on high-DPI displays.
Existing previews refresh when their projects are opened and saved.
Use **New folder** in Projects to create folders inside the current folder;
the path above the cards navigates back to parent folders. Each project's **Move to**
menu changes its folder. New and imported projects start in the current folder,
and copies stay beside their originals. Folders can be renamed or deleted when empty.
**Search projects** finds project names across all folders as you type, ignoring case.
Clear the search to return to the current folder.

Export creates a `.geometry` file containing the complete versioned workspace;
Import opens it as a new project. Older version 1 workspace files remain readable.
Local storage holds an immediate recovery copy while an IndexedDB save is pending.
Local saves require available browser storage; clearing site data removes them.
Projects do not sync between browsers or devices and are scoped to the site's
origin (including its port). Export files to keep independent backups.

## Inversion

`Invert(object,circle)` and `Reflect(object,circle)` invert a point, line, or
circle in a positive-radius circle. `Invert(object,O,r)` uses a center point and
positive radius; `NegativeInvert(object,O,r)` follows that inversion with central
reflection in `O`. Segments, rays, and circular arcs retain their exact image
domains, including disconnected rays. The center has no finite image. Ordinary
inversion outputs are fixed constructions and update with their inputs.

**Wizards** in the construction toolbar groups the Configuration, Inversion, and Asymptote wizards.
**Inversion wizard** opens a small center-name popup below the Wizards button,
keeping the diagram visible. Enter an existing point name to open two equal live
panes with read-only definitions above their canvases. Construction tools are
disabled until **Close inversion wizard**. Each canvas pans and zooms independently;
free points follow the pointer on either side, and curve-constrained points project
onto the curve in the canvas being dragged. Movable groups can also be dragged. Appearance edits
are shared. The chosen radius stays fixed during the session. The right-hand pane
always includes the original center, with its original name, as a marker.
Noncircular conics and their dependents are omitted from the inverse diagram.
Image overlays remain on the original canvas.

The star checkbox adds superscript stars to point labels without changing identifiers.
**Draw segments/rays as complete circles** shows their full supporting circles in
the inverse view (supporting lines in the degenerate case). This display choice is copied to created projects; constrained
points and polygon interiors keep their true image domains.
**Create inverted project** creates and opens an independent project, preserving
appearance, stored point/slider inputs, restrictions and tracked intersection
branches. Free points have native coordinate or `Point()` definitions, and
constrained points have native `Point(imageCurve)` definitions with their own
stored parameters. Point aliases share those inputs. There are no preimage point
definitions or drag-forwarding handles for these inputs. Both live panes use the
same native inverse document that is saved when creating a project. Changes on
either side synchronize the other pane; changing a curve keeps the point's
parameter on the inverted curve. Undo and cancellation retain both documents.
Other constructions still use hidden `_preimage_…` helpers and
`InversionImage(value,O,r)` definitions to preserve triangle centers, coordinate
expressions, restrictions and other dependencies. Scalar expressions retain their
original meaning through those construction definitions. `InversionImage` also
accepts regions, polygons, angles and lists. In generated helper expressions,
point-pair shorthand accepts point expressions such as `Invert(A,O,r) Invert(B,O,r)`
and keeps its line or numeric-distance meaning.
Polygon membership is pulled back through inversion, so exterior and unbounded
images retain the correct inequalities. Boundaries are analytic; inverse-region
fills are tessellated to subpixel strips for Canvas rendering.
