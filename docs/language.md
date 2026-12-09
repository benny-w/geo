# Language reference

[README](../README.md) · [User guide](user-guide.md) · [Tool catalog](tools.md) · [Interaction reference](interactions.md)

- [Program syntax](#program-syntax)
- [Traces](#traces)
- [Lists and indexing](#lists-and-indexing)
- [Sliders](#sliders)
- [Points](#points)
- [Restrictions and conditions](#restrictions-and-conditions)
- [Point/vector arithmetic](#pointvector-arithmetic)
- [Rotation and translation](#rotation-and-translation)
- [Lines](#lines)
- [Regions and polygons](#regions-and-polygons)
- [Point and line constructions](#point-and-line-constructions)
- [Triangle centers](#triangle-centers)
- [Radii](#radii)
- [Isogonal conjugates](#isogonal-conjugates)
- [Angles](#angles)
- [Segments](#segments)
- [Rays](#rays)
- [Circles and conics](#circles-and-conics)
- [Intersections](#intersections)
- [Tangents](#tangents)
- [Polarity](#polarity)
- [Absolute values](#absolute-values)
- [Trigonometric and hyperbolic functions](#trigonometric-and-hyperbolic-functions)
- [Arithmetic and graph equations](#arithmetic-and-graph-equations)
- [Circle inversion](#circle-inversion)

## Program syntax

Each nonempty line is an assignment or a standalone expression (including function calls):

```text
a = 5
b = 2a^2
Graph("x^2+y^2=10b")
```

Function names, including default and custom aliases, are case-insensitive:
`Circle`, `circle`, and `CiRcLe` call the same function. Alias settings reject
names that differ only by capitalization. Variable names remain case-sensitive.

Names start with a letter or underscore and may contain letters, digits,
underscores, and apostrophes, such as `B'`, `B''`, or `B'1`. Apostrophes also
work beside scripts, as in `B'_{1}` and `B_{1}'`. Strings require double quotation
marks, as in `Graph("y=B'.x")`; apostrophes cannot delimit strings.

Names can include braced subscripts and superscripts, such as `A_{52}^2=(1,2)`
or `B^{2}=(3,4)`. Use the same spelling in references, for example
`Line(A_{52}^2,B^{2})`. Script contents in names use letters, digits, or underscores.
After a braced script, a single-character script can omit braces, as in `A_{52}^2`.
Canvas labels render the scripts beside the base letter. Ordinary `a^2` remains
exponentiation; use `a^{2}` for a superscripted name, and `(a_{1})^2` to square
the value of a scripted name. Custom label text supports scripts independently
of the variable name.

An unknown identifier can denote the line through two existing point names:
`A'B` means `Line(A',B)` if that split is unique. Point aliases and calculated
points also qualify. Spaced names, such as `A' B`, work the same way when ordinary
implicit multiplication is undefined. In numeric contexts, the shorthand falls
back to `Distance(A',B)`, including arithmetic, coordinates, circle radii, graph
equations, and conditions. Thus `g=AB` draws a line, `d=2AB` is twice the distance,
and `Foot(P,AB)` projects onto the line. Aliases of shorthand lines retain the
numeric fallback. Coincident points produce distance zero instead of a line.
Valid numeric/vector multiplication, exact variable names, and failed definitions
retain their ordinary meaning; explicit `A*B` does not become shorthand.
Ambiguous splits require explicit `Line(A,B)` or `Distance(A,B)`. Dependencies,
renames, and copy/paste preserve both interpretations.

Values are finite real numbers, conditions, points, curves, angles, regions, polygons, traces, or immutable lists. `Graph("equation")` constructs a curve
representing a line or conic. A curve is displayed when it is the result of a standalone
expression or assigned to a variable, including a curve alias such as `h=g`. Nested
intermediate curves are not displayed. Strings are only accepted as the quoted argument to
`Graph` or the condition argument to `Restrict`, not as variable values.

Find the full list of constructions, measurements, conditions, and numeric
functions in the [tool catalog](tools.md). The sections below describe language
semantics, argument conventions, and undefined cases.

`RegularPolygon(A,B,n[,direction])` uses consecutive vertices;
`RegularPolygonByCenter(O,A,n[,direction])` uses a center and first vertex.
Both return the ordinary polygon value described below, with fixed generated vertices.
The canvas tools also add named `Vertex(p,i)` definitions for generated vertices.
After entering the side count, hover across the line through the selected inputs
to preview either direction, then click a half-plane to finish. For the center-based
tool, that half-plane contains the next vertex rather than the whole polygon.
`direction` is 1 (counterclockwise, default) or −1 (clockwise); n is an integer from
3 to 1000. `Vertex(p,i)` and `Side(p,i)` use one-based boundary indices, while ordinary
list/polygon subscripts remain zero-based. `InteriorAngles(p)` returns numeric degrees,
including concave angles. `ClosestPoint(P,curve)` respects path bounds and returns a
fixed point; use `Point(curve)` for a draggable constrained point.

## Traces

`Trace(object)` returns a visual trace of one point, curve (including bounded
curves), polygon, region, or angle. Standalone traces, assigned traces, and aliases
draw the current object and retain its earlier displayed positions as dependencies
move. Nested traces inside lists draw only when extracted as a top-level result.
Trace values are visual outputs, not inputs to geometry constructions. They start
solid gray independently of project presets; trace points use solid dots. Traces
have no labels or label attributes, including their current positions. Right-click
a point or curve and choose **Trace** to add the corresponding source definition.

Retained positions follow the world coordinates through panning, zooming,
resizing, and changes in pixel density. Historical ink has no labels or hit targets;
the original object remains draggable. Temporary value errors preserve the trail.
Hiding or deleting a trace clears its ink. Trail ink is not saved in workspace
storage or undo snapshots, so reloads and project changes start fresh trails.

## Lists and indexing

List literals use square brackets, such as `a=[1,2,3]` or `[]`.
Elements may be expressions of any supported value type, including nested lists;
strings remain restricted to `Graph` and restriction conditions. Access elements with zero-based indexing:
`a[0]` returns `1`, `[1,2,3][0]` also returns `1`, and `[[1,2],[3]][0][1]`
returns `2`. Indices may be numeric expressions, such as `a[i+1]`, and must
evaluate to integers within the list's bounds. Negative and out-of-range indices
are errors. Lists have no element assignment, slicing, properties, or list arithmetic.
Aliases share the same immutable list value. Lists show result tags; contained
points and curves draw only when extracted as a standalone or assigned result,
such as `P=[(1,2)][0]`. Extracted points are fixed. Numeric elements can be used
as constants inside graph equations, such as `Graph("y=a[0]*x")`.

## Sliders

`Slider(Min, Max, Increment)` constructs a real number, initially `Min`. The first
two arguments are required; `Increment` is optional. All arguments accept numeric
expressions. Bounds must satisfy `Min < Max` with a finite difference. The increment
must be positive, finite, and large enough to change numbers at both bounds.
When omitted, it targets about 1,000 steps, rounding the increment up to a power
of ten, with a minimum step matching four significant digits at the range's
magnitude. Dragging snaps to `Min + n*Increment`; both endpoints remain reachable
even when the last interval is shorter. Explicit increments can request finer precision.

A top-level call, such as `a=Slider(1,5)` or `Slider(-1,1,0.1)`, displays one
fixed-length control over the canvas. Slider labels use the shared diagram label
renderer, anchored to and moving with the circular selector, with an 8 CSS pixel
default offset above and to the right. Enlarged points and slider selectors increase
the label offset to keep their text clear. Assigned sliders show `name=value`; standalone sliders
show the value alone, using up to 15 significant digits and compact scientific
notation for very small or large values. Hover the selector for its full value;
its current value is also exposed to screen readers. Drag the circular dot to change the
number, or any other part of the control to move it. Focus the dot and use arrow
keys for adjacent steps, or Home/End for the endpoints. New controls fill available
space down the canvas's left side, then fall back to the bottom left when full.
Positions use canvas-relative CSS pixels: panning and zooming do not move or scale
controls. Resizing preserves their left offsets where possible and clamps them
inside the canvas; canvases narrower than a control clip its fixed width.

Slider values are ordinary real numbers in arithmetic, lists, point coordinates,
and graph equations. Aliases share the evaluated number without adding controls;
nested calls evaluate to their minimum without creating a control. Numeric drags
reuse the prepared program, update dependents immediately, leave source unchanged,
and make one undo step. Cancellation, capture loss, or a resize during a drag rolls
it back. Values use name and surviving-line caches like `Point()`, including
temporary invalid source and name reuse. Changed bounds/increments clamp and resnap
the saved number; invalid bounds preserve its last valid state. Snapshots and
undo/redo retain numeric inputs. Control positions are presentation state and are
not part of undo history. Local workspace saving retains both values and control
positions across reloads.

## Points

`Point()` initially constructs a point at the origin, `(0, 0)`. A coordinate pair such as
`a=(1,0)` constructs a point with the given finite real coordinates; each coordinate
may be a numeric expression. `a.x` and `a.y` return real numbers and work in
arithmetic or as coordinates of another point. Points support aliases such as
`b=a`. Standalone points and assigned points are displayed as solid dots;
nested intermediate points are not displayed. Use a coordinate pair for a point
away from the origin. `Point(curve)` constructs a draggable point constrained to a
line, ray, segment, circle, or other conic, for example `w=Circle((0,0),1)` followed by
`P=Point(w)`. Its initial position is the closest point to the origin (ties are
arbitrary). Empty curves report `Point() requires a curve with real points.`
Point coordinates also work directly inside graph equations, such as
`Graph("(x-a.x)^2+(y-a.y)^2=1")`.

## Restrictions and conditions

`Restrict(P, condition)` updates the original definition of a named editable point:
`Point()`, a literal coordinate pair, or `Point(curve)`;
aliases of that point are accepted. It is a standalone function call with no return
value, geometry, or appearance controls. Its result tag shows satisfaction: 0% at
the accepted error boundary, rising to 100% only for zero residuals (or satisfied
inequalities). Multiple clauses use their worst residual; failed or undefined
restrictions show 0%. It cannot be assigned or
used inside an expression; use `Q=P` to make a point alias. Calculated points
and points extracted from lists cannot be restricted.

Conditions accept numeric comparisons `==`, `!=`, `<`, `<=`, `>`, and `>=`, with
arithmetic taking precedence. Equality conditions require `==`; `=` is reserved
for definitions and `Graph` equations. Strict inequalities are treated as inclusive.
Point equality and inequality use `A == B` and `A != B`; ordering comparisons
require numbers. Chained comparisons such as `a == b == c` or `0 <= a <= 1`
enforce every adjacent pair, including point equalities.
Conditions display `true` or `false` and cannot be used as numbers. A condition
can be written directly, stored in a variable, or quoted inside `Restrict`.
Join conditions with `&&`, for example `Restrict(P, P.x >= 0 && P.y >= 0)`.
Arithmetic and comparisons take precedence over `&&`; parentheses can group
conditions. Both operands must be conditions, and every clause is evaluated and
enforced together, just like separate restrictions on the same point.
Negate a condition with `!`, for example `!IsCollinear(A,B,C)` or `!(a == b)`.
It binds before `&&`; use parentheses around comparisons or conjunctions to negate
them together. Its operand must be a condition. Negation in numerical searches
uses a boolean test rather than a continuous residual.
`a != b` is equivalent to `!(a == b)`, including the equality tolerance and
boolean behavior during numerical searches.

```text
A = (2,0)
P = Point(Circle((0,0),1))
Restrict(P, d == 2)
d = Distance(P,A)
```

For a free point, an equality usually leaves a draggable locus; an inequality
leaves a region. For example:

```text
A = (-2,0)
B = (2,0)
P = Point()
Restrict(P, Distance(P,A) == Distance(P,B))
```

Here `P` can move along the perpendicular bisector of `AB`. Multiple conditions
can leave a region, a curve, isolated points, or no valid position.

The condition is reevaluated at trial positions of `P`, including any constructions
that depend on it. Restriction conditions may reference later definitions;
ordinary definitions still require their inputs above them. All displayed geometry
and values use the solved position, including results above the restriction row.

For curve-constrained points, dragging refines solutions near the projected mouse target and compares them with
other discovered valid positions, or moves continuously within valid intervals.
Ties preserve the current solution. Moving other inputs first corrects a nearby
solution around the retained curve parameter, preserving the current branch when
the correction succeeds. If it fails, a broader search chooses the nearest
discovered solution on the updated supporting curve.
Free points instead project the mouse onto the condition's locus or feasible
region, using bounded local corrections and tangent steps. Other input changes
first correct the retained position to follow a nearby solution.
`IsContained(P,region)` supplies a signed boundary distance so outside points can
move into the region. For a region independent of `P`, dragging projects directly
to the nearest edge or vertex when that position satisfies every condition.
Equalities and inequalities solve together; satisfied inequalities leave the
point free to move until their boundaries become active.
If no valid position is found, the restriction row reports an error; the point and
dependent results become unavailable while independent rows keep working. Its last
saved position remains available for recovery. Parameters, aliases, undo, drag
cancellation, and workspace saving use the original point's existing state.
Solved restricted literals display four significant digits in source and retain
their full-precision positions in the point input caches, including through edits,
undo, and workspace refresh. Explicit coordinate edits replace that retained input.
Removing the restriction leaves an ordinary point at the displayed coordinates.
`Point()` keeps its source unchanged and stores its solved position internally.

Multiple restrictions on one point are enforced together. Restrictions on different
points solve in dependency order. Mutually dependent restrictions form a joint
system: all their original editable points move simultaneously to satisfy all
conditions. This includes dependencies through supporting curves and calculated
geometry. Only explicitly restricted points may move to satisfy conditions.
Unmentioned free points and calculated points retain their definitions. If the
explicit targets cannot satisfy a condition, its row reports an error.

```text
P = Point(Line((0,0),(1,0)))
Q = Point(Line((0,0),(0,1)))
Restrict(P, P.x + Q.y == 3)
Restrict(Q, P.x - Q.y == 1)
```

This solves `P=(2,0)` and `Q=(0,1)`. Free points and curve-constrained points can
share a system. Dragging steers the joint solution toward the dragged point's
mouse target, allowing the other restricted points to follow. If the target is
infeasible, a nearby valid configuration is preferred, with the previous valid
configuration retained as a fallback. Changes to other inputs correct the existing
configuration locally. All solved inputs are applied together before updating the
display; cancellation, undo/redo, and workspace saving retain the entire group.

| Condition | Meaning |
| --- | --- |
| `IsCoincident(A,B)` / `A == B` | The two points coincide within local coordinate tolerance, with a magnitude-dependent roundoff allowance. |
| `IsIntersecting(s,t)` | Closed segments intersect, including shared endpoints and collinear overlap. |
| `IsDistinct(A,B,...)` / `IsDistinct(A,B,...,s)` | Two or more points are pairwise separated beyond numerical tolerance, with optional real coincidence sensitivity `s`. |
| `IsCollinear(A,B,C)` | The three points lie on one line; repeated points are allowed. |
| `IsCyclic(A,B,C,D)` | Four distinct points lie on one finite circle. Repeated or wholly collinear points return false. |
| `IsConvex(polygon)` / `IsConvex(A,B,C,...)` | The ordered boundary is convex, with distinct vertices and positive area; collinear boundary vertices are allowed. |
| `IsOn(P,curve)` | The point lies on the curve, respecting segment endpoints and ray bounds. |
| `IsContained(P,object)` | The point lies inside or on a curve, polygon, or region, respecting finite bounds. |
| `IsSeparated(A,B,curve)` | The points lie in different connected components of the curve's complement. |
| `IsConcurrent(g,h,k)` | Three supporting lines have a common finite point; coincident lines are allowed, distinct parallel lines do not concur. |
| `IsParallel(g,h)` | Two supporting lines have parallel directions, including coincident lines and reversed directions. Segments and rays use their supporting lines. |
| `IsPerpendicular(g,h)` | Two supporting lines have perpendicular directions. |
| `IsTangent(a,b)` | Two curves have a finite contact with the same tangent direction, respecting segment, ray, and arc bounds. |

`IsTangent` accepts lines and conics in either order, including internally and
externally tangent circles and general conics. It returns false for coincident or
overlapping curves, asymptotes, empty curves, and singleton points. Real line
components of degenerate conics can be tangent to proper conics. A contact may
coexist with transverse intersections elsewhere. Line–conic and circle–circle
tests retain continuous residuals for solving. General conics also use the
discriminant of their conic pencil to guide searches before real contacts exist;
finite common-tangent contacts still determine acceptance. Complex contacts,
coincidences, and contacts at infinity cannot satisfy the predicate. Searches can
still miss difficult branches within their finite trial budgets.

`IsCyclic` removes repeated-point factors from its circle equation so convergence
to a triangle vertex cannot masquerade as a cyclic quadrilateral. Pair separation
must exceed `2e-8` of the local point scale, and a noncollinear triple must exist.
This relative check also supports very small circles. These exclusions apply to
the four predicate inputs; ordinary points can still coincide elsewhere.

Solving uses floating-point, scale-normalized tests. Corrections aim for residuals
around `1e-12` while accepting residuals up to `2e-8` to avoid rejecting small
floating-point discrepancies. `IsDistinct` and cyclicity exclusions retain a tighter
`1e-10` companion-equation check so search error cannot create separated roots.
Frozen differentiation scales guide the search without tightening the acceptance
threshold. Coupled corrections balance equations by their local sensitivity so
angle and distance equations can share a solve. All geometric predicates retain
numerical feedback: coordinate/angle equations, signed containment and separation
distances, convex supporting half-planes, or contact defects. `IsDistinct`,
`IsConvex`, and nondegenerate cyclicity keep explicit truth checks separate from
their continuous search guides. Negation and `!=` retain guides toward the
complement of a condition, including negated conjunctions. A guide never permits
a point configuration that fails its Boolean check. Singular constructions can
still require alternate starts; a continuous guide does not guarantee convergence.
Satisfaction is `100 * max(0, 1 - worstError / tolerance)`; inequalities
contribute only their positive violations. The percentage measures residual
accuracy, not a probability or a proof of mathematical equality. Bounded, damped Gauss-Newton
corrections track nearby solutions without a full scan. Candidate steps must improve
the condition residuals; undefined constructions cannot be accepted as solutions.
For curve-constrained points, sign-change refinement and local minimum searches provide a broader fallback,
discovering multiple roots, including touching roots, and feasible inequality
intervals. Undefined samples receive extra one-sided sampling so that roots near
them remain discoverable. Conic poles and degenerate components are searched separately.
Searches are bounded: unbounded line parameters initially cover at least
`[-1e12,1e12]` (rays use the nonnegative half), expanding for retained parameters.
Narrow intervals, tightly clustered roots, extreme scales, and distant solutions
can be missed; a no-valid-position error is a numerical search result, not a proof
that no mathematical solution exists.

Free-point solves share a hard budget of 192 condition evaluations, including
finite differences, backtracking, and at most eight fallback seeds. They retain
no plane grid or contour mesh. This favors responsive dragging over exhaustive
search: another component, a singularity, a narrow region, or the globally nearest
solution can be missed. Work per condition trial still depends on the size and
cost of its dependent construction.

Each mutually dependent group supports at most eight editable points and 64
condition residuals (each comparison or predicate can contribute one or more).
Its damped simultaneous correction shares a hard budget of 256 condition trials
across finite differences, mouse-target fitting, backtracking, and up to four
fallback seeds. The solver reuses invariant expressions and retains no grid or
growing trial history. Curve parameters follow their current family and degenerate
component during a solve; components are not exhaustively enumerated. Segment and
ray trials stay within their parameter bounds; fallback starts explore the segment
interior when local correction stalls, sharing the same evaluation budget. Supporting
curves must initially have a valid parameterization. Difficult, singular, or distant
solutions can be missed. An oversized or unsolved group produces row-local errors
and preserves its last saved inputs for recovery; unrelated groups keep working.

After 250 ms without interaction, the app can prepare finite-difference derivatives
at the current solution for up to four coupled groups. Preparation yields between
condition trials and stops when interaction resumes or the tab becomes hidden.
Failed restrictions receive priority: up to 512 additional trials explore
deterministic starts with a yield before every trial. Retries vary only explicitly
restricted inputs.
Rejected damped steps reuse their derivatives until the trial position changes.
A recovered solution is
validated through normal document evaluation and applied atomically only when it
reduces errors without breaking previously working rows. It joins the current undo
step and is saved normally. No intermediate trial updates the document.
Each idle pass is capped at 640 callbacks and 64 ms of active work, checked after
each trial. A browser without idle callbacks uses spaced timer callbacks.
Derivative preparation only fills temporary caches and leaves document state
unchanged. Source edits and restored documents discard these caches. Nearby drags may reuse a cached initial correction, verifying it against
the updated conditions and reverting to fresh derivatives when it fails to improve
them. Large point movements and curve-family changes use fresh derivatives.

## Point/vector arithmetic

Points double as vectors with the existing `(x,y)` syntax and point value type.
Add and subtract two points componentwise with `A+B` and `A-B`. Multiply a point
by a real number in either order (`3A`, `3*A`, or `A*3`), divide it by a nonzero
real number (`A/2`), and apply unary signs (`-A`, `+A`). Ordinary operator precedence
and implicit multiplication apply.

```text
A = (2,3)
B = (3,5)
C = 3A+B
```

This gives `C=(9,14)`. Use the result anywhere a point is accepted, including
construction calls, lists, and coordinate access such as `(B-A).x`. Calculated
points and their aliases are fixed; dragging their free inputs updates the result.
Only top-level results draw. Points still render as dots, with no separate vector
literal or arrow type. Point-point multiplication/division, point powers, and
adding a scalar to a point are unsupported. Nonfinite results and division by zero
produce row-local value errors. Graph polynomials remain numeric; access point
coordinates to use vector calculations as equation constants.

## Rotation and translation

`Rotate(object,angle,center)` rotates an object around a center point. Numeric
angles are in degrees; positive values turn counterclockwise and negative values
turn clockwise. Angles can be numeric expressions, slider values, or angle objects.
`Angle(...)` uses the smaller angle in `[0°,180°]`;
`DirectedAngle(...)` and `MeasuredAngle(...)` use `[0°,180°)`. Canvas display
settings do not change the rotation.

`Translate(object,vector)` shifts an object by a point's coordinates. For example,
`Translate(A,B-A)` has the position of `B`; scaled and calculated vectors are accepted.

Both functions accept points, lines, rays, segments, circles, general conics,
polygons, regions, and angle markers, including aliases and list-extracted objects.
They preserve the input type, segment endpoints, ray direction, polygon edge order,
and angle magnitude. Transformed polygons retain indexing and multiple assignment.
Lists themselves and numeric values are not geometric object arguments.

Transformed points and their aliases are fixed, and transformed shapes cannot be
independently dragged. Results update as their source, vector, angle, or rotation
center changes. Curves carry both the transformed Cartesian equation and the
transformed original parameterization, so `Point(transformedCurve)` remains
draggable and follows its saved source parameter through later transformations.
Empty and degenerate curves retain their curve families. Only top-level returned
geometry draws; nested intermediates stay undisplayed. Invalid arguments and
nonfinite results produce row-local errors without blocking independent rows.

## Lines

`Line(A, B)` returns the infinite line through two points, including horizontal and
vertical lines. Arguments can be point variables or coordinate pairs, such as
`Line((1,2), (3,4))`. Assigned lines and standalone calls are displayed as curves;
aliases also work. Coincident points report `Line() requires two distinct points.`
Lines update when their input points move.

`IsDistinct(A,B,...)` accepts two or more points and returns a condition displayed
as `true` if every pair is separated by more than the numerical distance tolerance,
or `false` if any pair coincides within that tolerance. The default tolerance is `2e-8`
world units plus `32 * Number.EPSILON` times the largest absolute coordinate of
the two points. Independent numerical solves of the same point and positive and
negative zero count as coincident. An optional final finite real number `s`, as in
`IsDistinct(A,B,s)` or `IsDistinct(A,B,C,s)`, changes the distance tolerance to
`2e-8 * 10^s` world units while keeping the roundoff allowance. The default is `0`.
Positive values catch more near-coincident points: `1` widens the tolerance tenfold,
`-1` narrows it tenfold, and `0.5` widens it by about `3.16`. Numeric expressions,
variables, and sliders are accepted. At extreme settings the distance tolerance
saturates to infinity or zero; the roundoff allowance always remains.
The same test applies inside `Restrict` and the
Configuration wizard. Aliases, coordinate pairs, point
expressions, and individual points extracted from lists are accepted. The function
updates when its inputs move and supports `&&`. Invalid arguments or fewer than
two points produce row-local errors.

## Regions and polygons

`Region(A, B, C, ...)` shades the polygon enclosed by at least three point inputs,
connecting them in order and closing the last vertex back to the first. Inputs
may be point variables, coordinate pairs, or expressions returning points. Regions
update when their inputs move. Assigned regions, standalone regions, aliases, and
list-extracted regions are displayed; nested intermediate regions are not.
A region is a filled area, with no additional edge or vertex objects. Its fill
draws beneath curves and points. It has color, opacity (20% by default), visibility,
and label controls. Labels start hidden; enabling one uses the variable name or
custom text, centered at an interior world-space anchor. The area centroid is
used when it lies inside; otherwise an interior span supplies an anchor in a
filled part of a concave or self-intersecting polygon. Empty regions have no label.

Self-intersections use the standard **even-odd** fill rule: crossing an edge
alternates between outside and inside. This fills both lobes of a bow tie and
leaves the central pentagon of a pentagram unfilled, independently of traversal
direction. Picking uses the same rule and closed path. Point hits retain priority;
region and curve hits can select together, and dragging a region pans the view.
Repeated vertices and collinear polygons are allowed; a collapsed or fully retraced
polygon may have no filled area. Regions are distinct from curves and cannot be
passed to `Point(curve)` or `IntersectList`.

`Polygon(A, B, C, ...)` constructs the same filled area as `Region`, together with
the segments joining consecutive vertices and the final vertex back to the first.
It accepts at least three point expressions. Name its outputs with multiple assignment:

```text
A = (-1,0)
B = (1,0)
C = (0,1)
c, a, b, region1 = Polygon(A,B,C)
```

`Triangle(A, B, C)` is a separate function accepting exactly three point expressions.
It produces the same edges and region as `Polygon(A, B, C)`, including single or
multiple assignment, indexing, and translation through its free vertices.

There must be exactly one edge name per vertex followed by one region name.
Here `c=Segment(A,B)`, `a=Segment(B,C)`, `b=Segment(C,A)`, and
`region1=Region(A,B,C)`. Edges are ordinary segment values usable by `Point`,
`IntersectList`, and other curve constructions. All outputs update when the
vertices move. Every name participates in the usual single-definition, reserved-name,
and dependency rules. A syntax or value error fails the entire row and makes all
its outputs unavailable; independent rows still evaluate. Multiple assignment
requires a polygon value and does not unpack ordinary lists.

Polygon result tags show only the numerical area, with the usual tag rounding
and a full-precision tooltip. The area is the absolute value of the shoelace sum:
clockwise and counterclockwise vertex orders give the same nonnegative area,
including for concave polygons. For self-intersecting polygons, signed contributions
can cancel, so this value can differ from the even-odd filled area (a symmetric
bow tie has area zero). Tags update as the vertices move.

The polygon row has one visibility circle and one appearance popup. Color and
visibility apply to its fill and every edge; thickness controls the edges and
opacity controls the fill. Labels start hidden. Enabling labels displays each
output's name; custom label text replaces only the region label. Appearance is
remembered by the region name and surviving row. Separately displayed edge or
region aliases have independent appearance controls. Picking any edge or the
interior selects the polygon's source row; deleting it removes all its definitions.

Standalone `Polygon(...)` and a single assignment such as `p=Polygon(A,B,C)`
display the fill and edges without defining separate edge names. A single assignment
stores a polygon value, which can be aliased, stored in lists, or unpacked later
with `c,a,b,r=p`. Top-level aliases and list extractions display the whole polygon;
nested polygons are not displayed. The final output of multiple assignment is
a region value, so an alias of `region1` displays only the fill.

Polygon outputs also support zero-based indexing in the same order as multiple
assignment: `p[0]` is the first edge and `p[n]` is the region for an n-vertex
polygon. This lets point placement reference edges without assigning extra names.
Indices use the same integer and bounds checks as lists.

Polygon fills use Region's even-odd rule, including self-intersections and empty
collinear areas. Consecutive vertices must differ, including the last and first,
because each edge must be a valid segment. Do not repeat the first vertex at the end.

`Area(region)` and `Area(A,B,C,...)` return an ordinary nonnegative number using
the same absolute shoelace sum as polygon tags, usable in arithmetic and comparisons.
`IsConvex(region)` and `IsConvex(A,B,C,...)` return a condition displayed as `true`
or `false`, checking the closed boundary in the supplied vertex order. Both functions
also accept a whole polygon value or a single list of at least three points,
including aliases and extracted values. Point arguments may be arbitrary point expressions.

Convexity allows collinear vertices progressing along an edge, in either winding.
Concave or self-intersecting boundaries, repeated vertices (including a repeated
closing vertex), backtracking edges, and wholly collinear polygons return `false`.
These remain valid inputs to `Area`; signed lobes of self-intersecting boundaries
may cancel before the absolute value is taken. Inputs with fewer than three points
or non-point elements produce a row-local value error. Both queries update when
their defining points move and do not display intermediate geometry.

`IsContained(P,region)` returns a condition displayed as `true` when point `P` lies
strictly inside or on any edge or vertex of a polygonal region, and `false` outside.
It accepts a `Region` or a whole `Polygon` value as the second argument, including
aliases and values extracted from lists. Self-intersections use the canvas
even-odd fill rule. Collapsed and retraced edges still count as boundary, even
when they enclose no filled area. The result updates when the point or region
vertices move, supports `&&`, and does not draw intermediate geometry. Incorrect
argument counts or types produce row-local errors.

## Point and line constructions

`ParallelLine(P, g)` returns the infinite line through point `P` parallel to a line,
ray, or segment `g`. `Line(P, g)` is the same construction. `PerpendicularLine(P, g)`
returns the infinite line through `P` perpendicular to `g`. Ray and segment inputs use
their containing infinite lines, without endpoint restrictions. These calls accept
line values from `Graph`, aliases, and list indexing; other conics are invalid arguments.

`Foot(P, g)` returns the perpendicular projection of point `P` onto the infinite
line containing line, ray, or segment `g`, even when the foot lies beyond a segment's
endpoints. The resulting point and its aliases are fixed and update with their inputs.

`Distance(P, object)` returns the shortest Euclidean distance to a point or path.
`Dist` is an alias for `Distance`, accepting the same arguments.
Paths include lines, rays, segments, real conics (including degenerate conics), and
the closed boundaries of polygons and regions. Segment endpoints and ray origins
are respected. Points inside a circle or polygon measure to its boundary.
`Distance(g, h)` accepts two infinite lines: intersecting or coincident lines give
zero, while parallel lines give their perpendicular separation. This overload does
not accept segments or rays. Distances are numeric values, update with dependencies,
and can feed other functions. A returned or assigned distance also displays its value
near the midpoint of the nearest gap. Distance aliases and list extractions retain
that label; nested calls and numeric arithmetic do not display intermediate labels.
Empty paths, nonfinite distances, and unsupported
inputs produce row-local errors.

`Midpoint(A, B)` returns the midpoint of two points; coincident inputs return that
same position. Its result and aliases are fixed and update when their inputs move.
`Midpoint(arc)` returns the point halfway along that arc, equivalent to `ArcMidpoint(arc)`.

`Center(A, B)` returns the same midpoint. `Center(segment)` uses the segment's
retained construction endpoints, including through aliases or list extraction.
`Center(conic)` returns the unique finite center of its quadratic equation, including
circles, ellipses, hyperbolas, and central degenerate or empty conics. Parabolas and
conics without a unique center produce a row-local error.
`Center(polygon)` and `Center(region)` return the area centroid of a straight-sided
boundary, including the center of a regular polygon. Zero-area boundaries produce
a row-local error. All center outputs are fixed and update with their inputs.

`Reflect(object, mirror)` reflects a point, curve, polygon, region, or angle about a
point, line, ray, or segment. A point mirror gives central symmetry (`P` maps to `2*mirror-P`); a line
mirror gives perpendicular reflection. A ray or segment mirror uses its containing infinite
line without endpoint restrictions. Curve inputs include lines, rays, segments, circles,
and all other conics, including degenerate and empty curves. Reflected segments keep
their endpoints and length; reflected rays keep their origin and forward direction.
Reflected points and their aliases are fixed; results update when either the object or mirror changes.

Reflected curves carry the transformed equation and the transformed source
parameterization. `Point(reflectedCurve)` is draggable and retains the same source
parameter as the object or mirror moves. Curve anchors/foci are reflected as points,
and directions/axes as vectors; angles, ratios, and component selectors are preserved.
Nested reflection intermediates are not displayed.

`PerpendicularBisector(A, B)` returns the infinite perpendicular bisector of two
distinct points, constructed as `PerpendicularLine(Midpoint(A,B), Line(A,B))`.
Coincident inputs report `Line() requires two distinct points.`
`PerpendicularBisector(segment)` uses a single segment, with the same midpoint
and rotated construction direction.
`AngleBisector(A, B, C)` returns the infinite line through `B` bisecting the internal
angle ABC, using ray directions independently of arm lengths. A straight angle
returns the perpendicular to the arms through `B`; coincident rays return their
containing line. If `A` or `C` equals `B`, it reports
`AngleBisector() requires A and C to differ from B.` All constructions update when
their input points move. Their output lines have explicit construction-relative
parameterizations when used with `Point(curve)`: parallel lines anchor at `P` and
inherit the source line's parameter direction and scale; perpendicular lines rotate
that direction by 90 degrees. Perpendicular bisectors anchor at the midpoint with
direction equal to `B-A` rotated by 90 degrees. Angle bisectors anchor at `B` with
a unit direction along the internal bisector (the perpendicular to the first arm
at a straight angle).

`ExternalAngleBisector(A, B, C)` returns the infinite external angle bisector
through `B`, perpendicular to `AngleBisector(A, B, C)`. Its parameterization
anchors at `B` with the internal bisector's unit direction rotated 90 degrees.
For straight angles it returns the arms' containing line; for coincident rays it
returns their perpendicular through `B`. An arm endpoint equal to `B` reports
`ExternalAngleBisector() requires A and C to differ from B.`

## Triangle centers

`Incircle(A, B, C)` and `Incircle(t)` construct a triangle's inscribed circle,
where `t` is a three-vertex polygon or region. The construction is
`Circle(Incenter(A,B,C), Foot(Incenter(A,B,C), Line(A,B)))`. It updates with the
vertices and supports the ordinary circle operations, including `Point`,
intersections, and tangents. Repeated, collinear, or numerically degenerate
vertices produce a row-local value error.

`Excenter(A, B, C)` returns the A-excenter: the intersection of the internal
angle bisector at A and an external angle bisector at B. `Excircle(A, B, C)`
constructs the circle centered there and tangent to the opposite side BC and
the supporting lines of AB and AC.
`Excenter(t, P)` and `Excircle(t, P)` accept a three-vertex polygon or region
and select the center or circle opposite vertex P. P must have exactly the
coordinates of a vertex; aliases and list-extracted inputs work too.
Nonvertex selectors, invalid argument types, repeated or collinear vertices,
and numerically degenerate triangles produce row-local value errors.
Excenters are fixed points; excircles support ordinary circle operations and
update with the triangle's vertices.

`BrocardPoint(A, B, C[, i])` and `BrocardPoint(t[, i])` construct the first
Brocard point by default; the optional integer `i` must be 1 or 2. The input `t`
can be a `Triangle`, polygon, or region with exactly three vertices. For the first
point P, angles PAB, PBC, and PCA are equal; for the second point Q, angles QAC,
QCB, and QBA are equal. Vertex order determines the choice: cycling vertices
preserves each point, and swapping two vertices exchanges them. Both points are
fixed constructions that update with their inputs. Repeated or collinear vertices
produce a row-local value error. See the
[Brocard point coordinates](https://faculty.evansville.edu/ck6/encyclopedia/BicentricPairs.html).

`TriangleCenter(A, B, C, n)` constructs center X(n) in the
[Encyclopedia of Triangle Centers](https://faculty.evansville.edu/ck6/encyclopedia/ETC.html).
`TriangleCenter(t, n)` accepts a polygon or region with exactly three vertices.
The index must be a positive integer. Unsupported indices report a value error.
All indices from 1 through 200 are implemented except X(30), the Euler infinity
point, which has no finite Cartesian position. The table lists named functions
and selected definitions; every supported index is available through `TriangleCenter`.

| Index | Center / named function | Definition |
| --- | --- | --- |
| 1 | `Incenter` | Intersection of internal angle bisectors |
| 2 | `Centroid` | Intersection of medians through side midpoints |
| 3 | `Circumcenter` | Intersection of perpendicular bisectors |
| 4 | `Orthocenter` | Intersection of altitudes |
| 5 | `NinePointCenter` | Midpoint of circumcenter and orthocenter |
| 6 | `SymmedianPoint` | Reflect median lines in internal angle bisectors, then intersect |
| 7 | `GergonnePoint` | Intersect cevians through incircle contacts, found by projecting the incenter onto side lines |
| 8 | `NagelPoint` | Reflect those contacts in side midpoints to obtain excircle contacts, then intersect cevians |
| 9 | `Mittenpunkt` | Intersect lines from excenters to opposite side midpoints |
| 10 | `SpiekerCenter` | Incenter of the triangle of side midpoints |
| 11 | `FeuerbachPoint` | Contact of the incircle and nine-point circle |
| 12 | X(12) | Harmonic conjugate of X(11) with respect to X(1) and X(5) |
| 13 | `FirstIsogonicCenter` | Intersect lines from vertices to opposite outward equilateral apices |
| 14 | `SecondIsogonicCenter` | Use inward equilateral apices instead |
| 15 | `FirstIsodynamicPoint` | First common point of the triangle's Apollonian circles |
| 16 | `SecondIsodynamicPoint` | Second common point of those circles |
| 17 | `FirstNapoleonPoint` | Intersect lines from vertices to centers of opposite outward equilateral triangles |
| 18 | `SecondNapoleonPoint` | Use inward equilateral triangles instead |
| 19 | `ClawsonPoint` | Trilinears `tan(A) : tan(B) : tan(C)` |
| 20 | `DeLongchampsPoint` | Reflect orthocenter in circumcenter |
| 21 | `SchifflerPoint` | Common point of the Euler lines of ABC, IBC, ICA, IAB, where I is the incenter |
| 22 | `ExeterPoint` | ETC X(22), on the Euler line |
| 23 | Far-out point | Inverse of the centroid in the circumcircle |
| 24 | X(24) | Perspector of ABC and its orthic-of-orthic triangle |
| 25 | X(25) | Homothetic center of the orthic and tangential triangles |
| 39 | `BrocardMidpoint` | Midpoint of the two Brocard points |
| 40 | `BevanPoint` | Reflect incenter in circumcenter; circumcenter of the excentral triangle |
| 54 | `KosnitaPoint` | Perspector of ABC and the triangle of circumcenters of BCO, CAO, ABO, where O is the circumcenter |
| 68 | `PrasolovPoint` | Isogonal conjugate of X(24) |
| 76 | `ThirdBrocardPoint` | Isogonal conjugate of X(32) |
| 98 | `TarryPoint` | Trilinears `sec(A+omega) : sec(B+omega) : sec(C+omega)`, with Brocard angle omega |
| 99 | `SteinerPoint` | Barycentrics `1/(b²-c²) : 1/(c²-a²) : 1/(a²-b²)` |
| 111 | `ParryPoint` | Barycentrics `a²/(2a²-b²-c²) : b²/(2b²-c²-a²) : c²/(2c²-a²-b²)` |
| 115 | `KiepertHyperbolaCenter` | Center of the Kiepert hyperbola |
| 125 | `JerabekHyperbolaCenter` | Center of the Jerabek hyperbola |
| 175 | `IsoperimetricPoint` | ETC isoperimetric center |
| 176 | `EqualDetourPoint` | Equal-detour center |
| 181 | `ApolloniusPoint` | Perspector of ABC and the contact triangle of its encompassing Apollonius circle with the three excircles |
| 182 | `BrocardCircleCenter` | Midpoint of circumcenter and symmedian point |
| 187 | `SchouteCenter` | Inverse of the symmedian point in the circumcircle |

Each named function accepts either `(A, B, C)` or `(t)`. For example,
`Incenter(A,B,C)` and `Incenter(Polygon(A,B,C))` both equal
`TriangleCenter(A,B,C,1)`. Polygon and region aliases and values extracted from
lists work. The last output of a multiple-assignment polygon is a region, so
`c,a,b,t=Polygon(A,B,C)` followed by `Orthocenter(t)` or `Incircle(t)` works too.
Three-vertex `Region(A,B,C)` values are also accepted; point lists and polygons
or regions with other vertex counts are invalid arguments.

The geometric constructions reuse the geometry behind `Line`, `Intersect`, `Midpoint`,
`AngleBisector`, `PerpendicularBisector`, `PerpendicularLine`, `Foot`, and `Reflect`.
Excenters use one internal bisector and another vertex's perpendicular (external)
bisector. X(13)
and X(14) add equilateral-apex coordinate arithmetic: for side endpoints P,Q,
the apex is `Midpoint(P,Q) ± sqrt(3)/2 * (-(Q.y-P.y), Q.x-P.x)`, choosing the
sign according to the triangle's orientation and the inward/outward construction.
Other centers use the ETC's homogeneous barycentric or trilinear coordinates,
converted to world coordinates in a translated, scaled triangle frame.
Reciprocal coordinate formulas are multiplied through their denominators where
needed so a single zero denominator can still give a finite center, including
right-triangle X(19), X(24), and X(25), and a 150° vertex for X(17).

`FermatPoint(A,B,C)` and `FermatPoint(t)` return the point minimizing the sum of
distances to the vertices. If any angle is at least 120°, this is that vertex;
otherwise it is X(13). This configuration check is additional logic beyond the
existing constructions. `TriangleCenter(...,13)` always uses the ETC first
isogonic center, which differs from the minimizing point for angles greater
than 120°.

Results and aliases are fixed points that update with their inputs. Only the
returned point is displayed. Repeated or collinear vertices, numerically degenerate
triangles, and centers without a unique finite position produce row-local errors.
In particular, X(11), X(14), X(16), and X(23) are undefined for equilateral
triangles; X(13) and `FermatPoint` remain defined there. X(18) is undefined when
the angles are 120°, 30°, 30°. Centers at infinity also produce a row-local error.
Other higher centers can also become undefined for symmetric triangles or
numerically singular coordinate formulas.

`IdentifyCenter(P,A,B,C)` and `IdentifyCenter(P,t)` return the ETC integer of a
point construction relative to a triangle. The same polygon/region overloads,
aliases, inline constructions, and list-extracted values are accepted.
The function first finds supported centers matching the current point, then
reevaluates the construction after perturbing its relevant original free points.
Curve-constrained points move on their curves, and existing `Restrict` conditions
are solved in every trial, including conditions written after the call.
Sliders retain their current inputs. Trials share prepared syntax but have isolated
point state, restriction searches, and intersection/tangent branch history; source,
displayed geometry, undo/redo, and saved inputs are unchanged.

Up to six additional distinct valid configurations are tested, with at least
three required and at most 48 attempted motions. If multiple centers survive,
the lowest matching ETC index is returned. No surviving supported center, a
degenerate triangle, or insufficient movable valid configurations produces a
row-local error. Fixed constructions with no relevant free inputs cannot be
tested. Identification is numerical evidence for the construction in its current
constraint family, rather than a symbolic proof or a search of the entire ETC.

## Radii

`Radius(conic)` returns a real circle's radius as a number. Constructed,
three-point, five-point fitted, implicit, and rigidly transformed circles are supported, including
zero-radius circles. An ellipse, hyperbola, parabola, empty conic, or degenerate
line pair has no single circle radius and produces a row-local error.

`Inradius(A,B,C)` and `Circumradius(A,B,C)` return the radii of a triangle's
incircle and circumcircle. Each also accepts one triangle polygon or three-vertex
region, including aliases, list-extracted triangles, and `t` from
`c,a,b,t=Polygon(A,B,C)`. Repeated or collinear vertices produce a local error.
The calculations share triangle-center normalization and degeneracy checks,
preserving small/large scales and vertex permutations. Radii update with their
inputs and can be used in arithmetic and restriction comparisons.

## Isogonal conjugates

`IsogonalConjugate(P, A, B, C, ...)` accepts a point followed by at least three
ordered vertices. `IsogonalConjugate(P, polygon)` accepts a polygon or polygonal
region of any size, including aliases, list-extracted values, and the region
output of multiple-assignment `Polygon`. Ordinary lists of vertices are not accepted.

At each vertex, reflect its line to `P` across the angle bisector of the two
adjacent sides (with the vertex order wrapping around). The result exists only
when all reflected lines concur at a unique finite point. In particular,
quadrilaterals and larger polygons need not have a conjugate for every `P`.
A small tolerance relative to the polygon's size accepts near-concurrency from
numerically solved restrictions without making the conjugate disappear.
For triangles, the centroid and symmedian point are conjugates, and the incenter
is its own conjugate.

The result and its aliases are fixed points that update with all inputs. Only
the returned point is displayed. Fully collinear polygons, zero-length sides,
numerically degenerate constructions, nonconcurrent lines, and conjugates at
infinity produce row-local value errors. A point on a triangle side other than
its endpoints maps to the opposite vertex. When `P` is itself a vertex, the
remaining vertices must still determine a unique conjugate: a triangle vertex
is undefined, while a quadrilateral vertex can map to its opposite vertex.

## Angles

`Angle(A,B,C)` measures the smaller angle between `BA` and `BC` in `[0,180]`
degrees. The middle point is the vertex. A clockwise or counterclockwise quarter
turn has value 90°, a straight angle 180°, and coincident arms 0°. Either outside point
coinciding with the vertex produces a row-local error.

`Angle(g,h)` accepts two lines, rays, or segments. Their supporting lines determine
the vertex, even beyond segment endpoints or behind ray origins. The first arm
points against `g`'s parameter direction; the second follows `h`'s parameter
direction. Consequently, `Angle(Line(A,B),Line(B,C))` and
`Angle(Segment(A,B),Segment(B,C))` match `Angle(A,B,C)`. Reversing either input's
direction supplements the value; reversing both preserves it.
Directions are retained through aliases, lists, and line constructions.
Coincident supporting lines use the second input's parameter origin as the vertex
and give 0° or 180°. Distinct parallel lines produce a row-local value error.

`DirectedAngle(A,B,C)` constructs the counterclockwise angle from supporting line
`BA` to `BC`, as an equivalence class modulo 180°. `MeasuredAngle` is an alias
with both the three-point and two-line overloads. Replacing either arm by its
opposite preserves the class; swapping the outside points negates it modulo
180°. Collinear arms have class 0°; coincident vertex/arm points are errors.
This follows the convention in [Evan Chen's directed-angle handout](https://web.evanchen.cc/handouts/Directed-Angles/Directed-Angles.pdf).

`DirectedAngle(g,h)` accepts lines, rays, and segments and measures from `g` to
`h` counterclockwise modulo 180°, independently of their parameter directions.
Its vertex is the supporting intersection, even outside bounded inputs.
Parallel or coincident supports give 0°, anchored at the second line's origin.

Assigned and standalone angles draw a smooth circular arc, shaded sector, and
nearby plain degree label, updating with their inputs. The **Angle** appearance
control selects **Smaller angle** (the default) or **Counterclockwise angle**. For
`Angle()`, a clockwise quarter turn has value 90° and displays a clockwise 90°
sector in smaller mode, or a counterclockwise reflex 270° sector with an arrowhead in directional mode.
Directed angles display their representative below 180° with an arrowhead in
both modes. Canvas labels follow the displayed sector; editor annotations show
the numeric value. Neither includes modulo notation. Display settings affect
neither arithmetic nor rotation and persist across undo/redo and refresh.

Fill opacity, thickness, color, and label visibility are adjustable in the
appearance popup. Aliases and list-extracted angles display normally; angles
inside lists remain undisplayed until extracted. Angle objects are not
independently draggable. Rotations, translations, and point reflections preserve
their value. Line reflection preserves ordinary angle values and negates directed
angles modulo 180°.

Arithmetic, numeric comparisons, and real-valued arguments automatically use the
degree value: `[0,180]` for `Angle`, `[0,180)` for
`DirectedAngle` and `MeasuredAngle`. Arithmetic results are ordinary real numbers
and do not wrap. For example, `a=Angle((1,0),(0,0),(0,-1))` has value 90°;
`a+20` is 110, `-a` is -90, and `a/2` is 45. With
`d=DirectedAngle((1,0),(0,0),(0,-1))`, `d+20` is 110.
Halving acts on the chosen real representative. Numeric contexts include point
coordinates, `sqrt`, `Graph` coefficients, `Circle` radii, `Slider` bounds, and
rotation angles. Both `Rotate((1,0),a,(0,0))` and
`Rotate((1,0),d,(0,0))` give `(0,1)`.

## Segments

`Segment(A, B)` returns a curve covering the line between two distinct points,
including both endpoints. Arguments may be point variables or coordinate pairs.
Segments support aliases and update when their endpoints move. Coincident endpoints
report `Segment() requires two distinct points.` Internally, segments use a line
with an optional inclusive coordinate inequality (`min <= x <= max` or
`min <= y <= max`); drawing, picking, and intersections retain this restriction.
Segment result tags display the segment length, with full precision on hover.

## Rays

`Ray(A, B)` returns the ray starting at `A` and extending through `B` indefinitely,
including `A`. Both arguments must be distinct points; coincident points report
`Ray() requires two distinct points.` Rays support aliases and lists and update
when their defining points move. Drawing, picking, snapping, and intersections
exclude the backward extension. Collinear overlap with positive length produces
an infinite-intersection error. Opposite rays sharing only their origin have one intersection.

`Point(ray)` projects onto the ray, clamping at its origin, and retains the
nonnegative parameter in `A+t(B-A)` as the ray changes. Rays defined by two free
points translate through those points. Line-based constructions (`Line`,
`ParallelLine`, `PerpendicularLine`, `Foot`, `Tangent`, and `Polar`) use the
entire supporting line, as with segments. Ray result tags show the supporting
line equation and its one-sided coordinate bound.

## Circles and conics

`Arc(A,B,C)` returns the circular arc starting at `A`, ending at `C`, and
passing through `B`, in either orientation. `ComplementArc(A,B,C)` returns
the rest of `Circle(A,B,C)`, retaining the endpoints `A` and `C`.
`MinorArc(A,B,C)` selects the shorter of these arcs; `MajorArc(A,B,C)` selects
the longer. When both are 180°, both selectors choose `ComplementArc(A,B,C)`.
Every arc includes both endpoints. All four functions accept exactly three points,
including inline point expressions, and require distinct noncollinear inputs;
invalid geometry produces a row-local error. They are functions available in tool search and the editor.

`ArcMidpoint`, `ComplementArcMidpoint`, `MinorArcMidpoint`, and `MajorArcMidpoint`
each accept one arc or three points and return a fixed point halfway along the
selected arc. The three-point form uses exactly the corresponding arc constructor's
rules: `ArcMidpoint(A,B,C)` equals `Midpoint(Arc(A,B,C))`, and likewise for the
other three functions. With an arc input, `ArcMidpoint(arc)` uses that arc,
`ComplementArcMidpoint(arc)` uses the rest of its circle, and the minor/major
variants select the shorter/longer arc between its endpoints. For a semicircle,
both minor/major variants choose its complement, matching the constructors.

Arcs are bounded circle curves: `Point(arc)`, `Distance(P,arc)`,
`IsOn(P,arc)`, intersections, and tangent contacts respect their bounds,
including endpoints. Rotation, translation, reflection, aliases, and list extraction
preserve the bounds. Constrained points retain an absolute circle angle as inputs
move, clamping to the nearest endpoint when that angle leaves the arc without
overwriting the saved angle. Coincident arcs with positive-length overlap have
infinitely many intersections; complementary arcs intersect at their two endpoints.

`Circle(P, r)` returns a circle centered at point `P` with nonnegative real radius
`r`. `Circle(P, Q)` returns a circle centered at `P` passing through point `Q`.
A zero radius, including coincident points in the two-point form, draws the center
as a point. Negative radii report `Circle() requires a nonnegative radius.`
`Circle(A, B, C)` returns the circle through three points.
`Circumcircle(A, B, C)` uses the same construction and accepts exactly three points.
Point arguments can be
variables or coordinate pairs; radii can be numeric expressions. Three distinct
collinear points return the infinite line through them. If any two points in the
three-point form coincide, it reports
`Circle() requires three distinct points.` Assigned and standalone results are
displayed as curves, support aliases, and update when their input points move.

`Ellipse(F, G, P)` uses the two foci and a point on the ellipse. Its sum of
focal distances equals `|P-F|+|P-G|`. Coincident foci give the circle centered at
that focus through `P` when the radius is positive; zero radius is rejected.
Otherwise, a point on the segment joining the foci is degenerate and produces a
row-local error.

`Hyperbola(F, G, P)` uses the two foci and a point on either branch. The absolute
difference of focal distances equals `abs(|P-F|-|P-G|)`. Coincident foci, a point
on their perpendicular bisector, or a point on either outward focal ray give a
degenerate construction and produce a row-local error. A third point equal to
either focus is rejected explicitly. Numerically collapsed conics are rejected using
the shared axis-reduction and parameterization tests.

`Parabola(F, g)` constructs the curve equidistant from focus `F` and directrix
`g`. A line, ray, or segment is accepted, always using its supporting infinite
line. A focus on the directrix produces a row-local error. Focal conics carry
explicit angular parameterizations, so points constrained to them retain their
angles during input changes. The supplied point `P` on an ellipse/hyperbola has
proven incidence; the foci are not treated as points on the conic.

`FocusList(c)` returns an immutable list of distinct focus points for a conic,
including implicit, five-point, transformed, aliased, and list-extracted conics.
Ellipses and hyperbolas return two points; parabolas return one. Circles and
circular arcs return their center once, including zero-radius circles. Empty
conics and degenerate line pairs return an empty list. Lines are invalid arguments.
The retained focus-angle frame supplies the first focus and determines the order;
the second focus is its reflection about the conic center. Outputs remain fixed
while updating with their dependencies, and gain no point-on-conic incidence.
`Focus(c)` selects the first focus, and `Focus(c,i)` selects the one-based i-th
focus, equivalent to `FocusList(c)[i-1]`. Noninteger or out-of-range indices
produce row-local errors. Lists are not drawn; extract an item to display it.

`Exsimilicenter(a, b)` and `Insimilicenter(a, b)` accept two real circles and
return their external/internal homothety centers as fixed points. Aliases,
list-extracted circles, graph circles, and transformed circles are accepted.
For centers `A,B` and radii `r,s`, the results are `(s*A-r*B)/(s-r)` and
`(s*A+r*B)/(s+r)` respectively. Equal radii have no unique finite external
center; their internal center is the midpoint. With one zero radius, both
centers are the zero-radius circle's center. Two zero radii have no unique
center. Non-circle inputs, undefined centers, and nonfinite results fail locally.

`RadicalAxis(c1, c2)` returns the infinite line of points with equal power to two
circles: squared distance to a center minus squared radius. It is defined for
distinct centers even when the circles are disjoint, nested, or tangent.
Concentric circles, including coincident circles, have no unique finite radical
axis and produce a row-local value error.

`RadicalCenter(c1, c2, c3)` returns the fixed intersection of the radical axes,
with equal power to all three circles. Parallel or coincident axes and repeated
or concentric input circles produce a row-local error when there is no unique
finite center. Both functions accept real circles from `Circle`, `Incircle`,
`Graph`, three-point constructions, reflections, aliases, or list indexing.
Either function also accepts points in any argument position, treating each as a
zero-radius circle. Points and circles can be freely mixed. `RadicalAxis(A,B)`
is the perpendicular bisector of two distinct points, and `RadicalCenter(A,B,C)`
is their circumcenter when the points are noncollinear. Point aliases, list
elements, and computed points work as inputs. Coincident points and collinear
triples retain the same errors for results without a unique finite value.
Other conics and lines are invalid arguments.
Results update with their inputs. Radical-axis lines have an explicit
parameterization and support ordinary line operations and constrained `Point` calls.

`Conic(A, B, C, D, E)` returns the conic through five points. Arguments may be
point variables or coordinate pairs. Results support aliases and update when
their input points move. Degenerate conics consisting of two lines are supported.
Repeated points or other configurations that do not determine a unique conic
(including four collinear points) report
`Conic() requires five points that determine a unique conic.` Nearly ambiguous
configurations and extreme coordinate scales are subject to numerical precision limits.

## Intersections

The list function is named `IntersectList`; the former name `IntersectionList`
is no longer a built-in function.

`IntersectList(curveA, curveB)` returns an immutable list of all distinct real
intersection points of two lines, rays, line segments, or quadratic curves. It supports tangencies and
degenerate conics, including line pairs, single points, and empty curves. No
intersections returns `[]`; a shared real line or coincident nonempty curve with
infinitely many points reports `Curves intersect at infinitely many points.`
Segment intersections exclude points beyond their endpoints. Collinear segments
return `[]` when disjoint, one point when they touch at an endpoint, and an
infinite-intersection error when they overlap over a positive length.
Results put **trivial intersections** first: earlier top-level point definitions
known by construction to lie on both curves, in definition order. This includes
shared line/segment endpoints, points used by three-point circles or five-point
conics, a circle's circumference point, constrained `Point(curve)` points, and
points extracted from `IntersectList` results. Points selected by `Intersect`,
including their aliases, retain incidence but do not become trivial intersections
for the same curve pair, including curve aliases and reversed arguments. They
can become trivial intersections for other curve pairs when construction proves
they lie on both curves. Circle centers are not circumference
points. Curve and point aliases, list extraction, and polygon edges retain these
relationships. An accidental coordinate coincidence does not establish incidence;
graph equations do not infer construction relationships from point coordinates.
Duplicate positions occur only once. Points inside a list become definitions
when extracted as top-level results. Evaluation remains top to bottom: later
definitions do not retroactively reorder an earlier list value.

Other intersections follow their remembered branches. During dragging, each new
set is matched to the previous set by minimizing total squared movement. Missing
branches retain positions relative to the curve pair, helping them return in the
same order after tangencies, separation, or movement while invisible. Curve aliases
and reversed argument order share branch history. Canvas intersection placement
uses the same ordering as language expressions. This state belongs to the document
and is included in snapshots, undo/redo, drag rollback, and local workspace saves.

The initial order of nontrivial points is arbitrary but deterministic. Tracking
is best effort: collisions, large moves between frames, and singular or changing
curve families can make branch identity ambiguous. Lists contain only currently
visible intersections, so indices can shift when points disappear or become
trivial. Results use floating-point numerical calculations.
Near-tangent circles use the same scale-normalized contact tolerance as
`IsTangent`, returning one contact instead of losing or splitting a double root.
Larger gaps remain disjoint, and secants outside that tolerance retain both points.
Nearly coincident curves, other near-tangent conics, and extreme coordinate scales
remain subject to numerical precision limits. Intersection points are fixed
and update when their input curves change. Extract points to display them, for
example `points=IntersectList(a,b)` followed by `P=points[0]`.

`Intersect(curveA, curveB)` returns the first nontrivial intersection point. If
every intersection is trivial, it returns the first point. An optional integer
index selects the full list, including trivial points, using one-based indexing:
`Intersect(curveA,curveB,i)` returns `IntersectList(curveA,curveB)[i-1]`.
The index may be a numeric expression evaluating to an integer. An empty result,
an index below 1, or an index exceeding the number of intersections reports
`List index is out of range.` The resulting point and its aliases are fixed,
display directly, and update when their input curves or index change.

An optional fourth argument filters intersection candidates before indexing:
`Intersect(curveA,curveB,i,condition)`. The condition can use comparisons or
geometric predicates, joined with `&&`. Inside this argument, the reserved keyword
`self` denotes the candidate point. For a directly assigned call, its assigned name
also denotes that candidate: `P=Intersect(a,b,1,IsContained(P,t))` and
`P=Intersect(a,b,1,IsContained(self,t))` are equivalent. Standalone calls use `self`,
as in `Intersect(a,b,1,IsContained(self,t))`. These local references do not create
self-dependencies; other names resolve through ordinary top-to-bottom evaluation.
The integer index counts only candidates satisfying the condition, retaining their
usual relative order. No matches or too few matches produce the same index error.
Conditions reevaluate as their inputs move, so the selected point can change branches
when a different candidate satisfies the filter. Containment includes the boundary;
numeric comparisons use the same tolerance as other conditions.

## Apollonius circles

`ApolloniusList(a, b, c)` returns an immutable list of every finite, positive-radius
circle tangent to three given objects. Each input may be a point, infinite line,
or real circle; point inputs mean the result passes through that point. Both
internal and external circle tangencies are included. Segments, rays, arcs, and
noncircular conics are rejected. Coincident circles are not tangent to themselves.

`Apollonius(a, b, c)` selects the first solution. `Apollonius(a, b, c, i)` selects
solution `i`, using a one-based integer index. Only the selector appears in the
tool catalog; the list function remains available in the editor. Three points
produce their circumcircle when noncollinear; three triangle side lines produce
the incircle and three excircles. Three circles can have up to eight solutions.

Initial ordering uses increasing radius, so triangle sides select the incircle
first. Subsequent ordering uses minimum total center/radius motion. Input permutations and aliases
share history, including disappearance/recovery, snapshots, drag rollback, and
workspace saving. As with intersections, indices address the currently visible
list; missing solutions retain branch history for best-effort recovery. Empty
solution sets return an empty list; selectors then report an index error.
Infinitely many solutions produce a row-local value error.

## Tangents

`TangentList(point,curve)` returns an immutable list of distinct real lines
through the supplied point tangent to the curve. It accepts lines, rays, segments,
circles, and general conics, including curves from `Graph` or `Conic`.
Results are infinite lines. A circle has two tangents from an exterior point,
one from a circumference point, and none from an interior point.
No tangents returns `[]`.

For a line, ray, or segment, the supporting line is the only tangent, and is returned
only if the supplied point lies on that supporting line (even beyond a segment's
endpoints). Degenerate conics contribute their real line components through the
point, with repeated lines included only once. Empty curves and isolated points,
including zero-radius circles, have no tangent direction and return `[]`.
Only finite contact points contribute tangents; asymptotes are not tangents.

`Tangent(point,curve)` returns the first line. `Tangent(point,curve,i)` selects
`TangentList(point,curve)[i-1]`, using a one-based integer index. All tangencies
are treated as nontrivial; earlier definitions do not change their order.
An empty result or an index outside the list reports `List index is out of range.`
As with other lists, extract a line to display it, for example
`lines=TangentList(P,c)` followed by `g=lines[0]`. `Tangent` displays directly.
Tangent lines and aliases update with their inputs and are not independently
movable by dragging.

`TangentList(conicA,conicB)` returns their common tangent lines, and
`Tangent(conicA,conicB)` or `Tangent(conicA,conicB,i)` selects the first or i-th
line with the same one-based indexing. Both arguments must be conics; circles
and quadratic `Graph` curves qualify. Proper conics have at most four common
tangents. Two disjoint exterior circles have four, externally touching circles
have three, overlapping circles have two, internally touching circles have one,
and strictly nested circles have none. For two circles, the initial list order
places external tangents before internal tangents; subsequent evaluations track
the existing branches. Coincident proper real conics report
`Conics have infinitely many common tangents.` Empty curves and isolated points
have no tangents. Degenerate conics contribute only real line components that
are also tangent to the other conic. Asymptotes and the line at infinity are
excluded; contacts must be finite on both conics.

`ExternalTangentList(circleA,circleB)` returns common tangents with both centers
on the same side of the line. `InternalTangentList(circleA,circleB)` returns
common tangents with the centers on opposite sides. These functions accept real
circles, including circles made with `Graph`, three-point circles, and reflected
circles. Other curves are argument errors. Zero-radius circles have no tangent
direction and give empty lists.

`ExternalTangent(circleA,circleB)` and `InternalTangent(circleA,circleB)` select
the first line of the corresponding subset. An optional integer third argument
selects a one-based index within that subset. Empty subsets and out-of-range
indices report `List index is out of range.` Lists preserve the order of the full
tracked `TangentList`, sharing history through aliases and reversed arguments.
Coincident positive-radius circles have infinitely many external
tangents (the usual infinite-tangent error) and no internal tangents.

For proper conics, contact points are intersections with the point's polar line.
Contacts reuse the intersection branch tracker, minimizing squared motion and
remembering invisible branches in a frame determined by the point and curve.
Common tangents track their contact points on one conic in a frame determined
by the pair. Point/curve aliases share history; reversing the two conic arguments
shares the same list order and history. Snapshots, undo/redo, and cancelled drags
preserve it. Initial order is deterministic; tracking is best effort around
collisions, large jumps, and degenerate or changing curve families. Lists contain
only current results, so indices can shift when tangencies disappear. Calculations
have the same floating-point limitations as intersections.

## Polarity

`Polar(point,conic)` returns the point's polar line. For
`ax²+bxy+cy²+dx+ey+f=0` and point `(u,v)`, its equation is
`(a*u+b*v/2+d/2)*x + (b*u/2+c*v+e/2)*y = -(d*u/2+e*v/2+f)`.
A point on a proper conic has its tangent as its polar. For a circle centered at
the origin with radius `r`, the polar of `(u,v)` is `u*x+v*y=r²`.

`Polar(line,conic)` returns the line's pole, the point whose polar is that line.
Rays and segments use their entire supporting line. Point and line aliases, list elements,
and nested constructions are accepted; the second argument must have a quadratic
conic equation. Results display directly and update with their inputs. Poles and
their aliases are fixed points; polar lines cannot be independently dragged.

Polarity may produce a line or point at infinity, which the app cannot display.
For example, a circle's center has no finite polar line, and a line through its
center has no finite pole. These report `Polar() has no unique finite polar line.`
or `Polar() has no unique finite pole.` Singular conics may have point polars,
but cannot give a unique pole. Polarity is algebraic and also works for
nondegenerate conics with an empty real locus. Calculations have the same
floating-point precision limits as other conic constructions.

## Absolute values

`|expression|` and `abs(expression)` return the absolute value of a numeric
expression, including angle and distance values. Nested bars and implicit
multiplication work, such as `|1-|-3||` and `2|a-b|`. These expressions also work
in restrictions and point coordinates. In `Graph` equations, absolute values
must be independent of `x` and `y`; the graph remains a line or conic.

## Trigonometric and hyperbolic functions

Each function takes one numeric argument (including angle values) and returns a
real number. Function names accept any capitalization. Ordinary trigonometric inputs and inverse
trigonometric outputs use degrees, matching `Angle` and `Rotate`.

| Functions | Convention |
| --- | --- |
| `Sin`, `Cos`, `Tan`, `Sec`, `Csc`, `Cot` | Inputs in degrees; reciprocal functions have their usual poles. |
| `Arcsin`, `Arccsc` | Principal output in [-90°,90°]. |
| `Arccos`, `Arcsec` | Principal output in [0°,180°]. |
| `Arctan` | Principal output in (-90°,90°). |
| `Arccot` | Principal output in (0°,180°), including 90° at zero. |
| `Sinh`, `Cosh`, `Tanh`, `Sech`, `Csch`, `Coth` | Standard unitless hyperbolic functions. |
| `Arcsinh`, `Arccosh`, `Arctanh`, `Arcsech`, `Arccsch`, `Arccoth` | Standard real inverse hyperbolic functions, with unitless outputs. |

`Arcsin` and `Arccos` require [-1,1]; `Arcsec` and `Arccsc` require absolute
values at least 1. `Arccosh` requires values at least 1, `Arctanh` requires
(-1,1), `Arcsech` requires (0,1], `Arccsch` requires nonzero values, and
`Arccoth` requires absolute values greater than 1. Poles, out-of-domain inputs,
and nonfinite results produce row-local errors.

The functions work in arithmetic, coordinates, and construction arguments, and
update when their dependencies move. Trig curves are not supported in `Graph`
strings. A separately evaluated result can serve as a graph coefficient.

## Arithmetic and graph equations

`sqrt(value)` returns the nonnegative square root of one nonnegative real number.
It works in arithmetic, for example `r=sqrt(3^2+4^2)`, and with numeric expressions
inside graph strings, for example `Graph("x^2+y^2=sqrt(16)")`. Arguments containing
coordinates such as `sqrt(x)` are not supported by the line/conic graph model.
Negative arguments, incorrect argument counts, and nonnumeric arguments are errors.

Arithmetic supports `+`, `-`, `*`, `/`, `^`, unary signs, parentheses, decimals,
and scientific notation. Powers associate to the right: `2^3^2` means `2^(3^2)`.
Exponentiation takes precedence over unary minus: `-2^2` means `-(2^2)`.
Implicit multiplication works for `2a`, `2(a+1)`, and `(a+1)(a-1)`. An identifier
followed by `(` is a function call; use `a*(b+1)` for a variable times a group.
Variable names are case-sensitive and may contain letters, digits, and underscores,
with a letter or underscore first. Adjacent letters form one name: `ab` is a
variable, not `a*b`.

Ordinary definitions are evaluated from top to bottom. Variables must be defined before
use. Each name may be defined only once; duplicate definitions are errors on
all conflicting rows. `x`, `y`, `xy`, and every built-in function name listed above
are reserved names.

Inside graph strings, `x` and `y` are coordinate symbols, `xy` means `x*y`, and
other names reference existing numeric variables. Point coordinates such as
`P.x` and `P.y` are numeric constants in the equation. Arithmetic and parentheses
are supported, including `(x-1)^2+(y+2)^2=r^2`. Graph expressions must be
polynomials of degree at most two; coordinate expressions cannot be used as
divisors or raised to powers other than 0, 1, or 2. Constant expressions may
use any power that produces a finite real number.

A failed definition makes dependent rows fail; independent rows continue to evaluate and display.

```text
a = 1/0
Graph("x^2+y^2=1")
b = a+1
```

This reports errors on rows 1 and 3 and still displays the circle from row 2.

## Circle inversion

- `Invert(pointOrCurve, circle)` and `Reflect(pointOrCurve, circle)` perform circle inversion.
- `Invert(pointOrCurve, center, radius)` uses an explicit center and positive radius.
- `NegativeInvert(pointOrCurve, center, radius)` additionally reflects in the center.

The supported curves are lines, circles, segments, rays and circular arcs.
The inversion center has no finite image, and invalid radii or unsupported conics
produce row-local value errors. Bounds are transformed as domains: segments may
become arcs or two rays. The inversion preserves no accidental incidence at its
excluded center. Ordinary `Invert` and `Reflect` results remain fixed.

The Inversion wizard generates independent projects using
`InversionImage(value, center, radius)`. This accepts the same curves plus regions,
polygons, angles, lists, measurements and scalar values. Regions use inverse
membership, and angle markers use the derivative of inversion at their vertices.
Scalar values keep their original definitions' meaning. Generated free points
are native coordinate literals or `Point()` inputs; constrained points are native
`Point(imageCurve)` inputs with independent parameters. Their aliases share the
native input, and no preimage point definition is generated for these points.
Other constructions continue to use hidden helpers for intersections, restrictions,
coordinates and triangle centers. Derived points remain fixed. Implicit point pairs
also accept point expressions, retaining the same line/distance fallback as point
names, so generated constructions can use inline inverse coordinates. The original center is included separately as a
marker, without applying inversion to it.
