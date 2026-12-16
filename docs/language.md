# Language reference

[Documentation map](../README.md#documentation-map) · [Tool index](tools.md) · [Interaction contracts](interactions.md)

This reference owns syntax, signatures, and mathematical semantics. Read sections
selectively; UI workflows and persistent state belong in the linked guides.

- [Program syntax](#program-syntax), [lists](#lists-and-indexing), [traces](#traces)
- [Sliders](#sliders), [points](#points), [restrictions and conditions](#restrictions-and-conditions)
- [Complex projective geometry (CP²)](#complex-projective-geometry)
- [Vectors and ratios](#pointvector-arithmetic), [rotation/translation](#rotation-and-translation)
- [Lines](#lines), [polygons](#regions-and-polygons), [point/line constructions](#point-and-line-constructions)
- [Triangle centers](#triangle-centers), [radii](#radii), [isogonal conjugates](#isogonal-conjugates)
- [Angles](#angles), [segments](#segments), [rays](#rays), [circles/conics](#circles-and-conics)
- [Intersections](#intersections), [Apollonius circles](#apollonius-circles), [tangents](#tangents), [polarity](#polarity)
- [Absolute values](#absolute-values), [trig/hyperbolic functions](#trigonometric-and-hyperbolic-functions)
- [Arithmetic and graph equations](#arithmetic-and-graph-equations), [circle inversion](#circle-inversion)

## Program syntax

Each nonempty line is an assignment or standalone expression. Define each name
once, before ordinary uses; restriction conditions may refer forward. `//` starts
a comment. Duplicate definitions fail on every conflicting row. Failed definitions
invalidate dependent rows; independent rows continue. Names `x`, `y`, `xy`, and
built-in function names are reserved.

```text
a = 5
b = 2a^2
Graph("x^2+y^2=10b")
```

Variables are case-sensitive; functions/default/custom aliases are case-insensitive.
Names begin with a letter or underscore and contain letters, digits, underscores,
apostrophes, and scripts. Examples: `B'`, `B''`, `B'1`, `B'_{1}`, `B_{1}'`.
Strings require double quotes, including `Graph("y=B'.x")`; apostrophes are not
string delimiters. Alias settings reject capitalization-only collisions. Built-in alternatives include
`Dist` (Distance), `LiesOn` (IsOn), `LieOnOppositeSidesOf` (IsSeparated), and
`MeasuredAngle` (DirectedAngle); Settings can disable or override aliases.

Braced scripts are part of a name: `A_{52}^2=(1,2)`, `B^{2}=(3,4)`;
references use the same spelling. Script contents are letters/digits/underscores.
After a braced script, a single-character script may omit braces. Ordinary `a^2`
is exponentiation; `a^{2}` is a name, and `(a_{1})^2` squares a scripted variable.
Custom label formatting is independent of identifier syntax.

### Point-pair shorthand

An unknown identifier with a unique split into existing point names denotes their
distance. For example, `d=AB` stores the distance from `A` to `B`, and `2AB` doubles
it. Spaced names work when ordinary implicit multiplication is undefined. A line
argument can use the supporting line, as in `Foot(P,AB)` or `Point(d)`. If the
distance is undefined and a line exists, the pair denotes the line. Use
`g=Line(A,B)` to draw the line explicitly. Coincident points give distance zero.
Exact identifiers, failed definitions, and valid numeric/vector multiplication
keep their meaning. Shorthand uses juxtaposition. Ambiguous splits require
explicit calls. Dependency tracking, rename, and clipboard operations preserve
both interpretations.

### Shared value rules

Values are finite real or complex numbers, conditions, points, curves, angles, regions,
polygons, traces, and immutable lists. Strings are accepted only by Graph and
quoted Restrict conditions. Only top-level assigned/returned geometry draws;
nested intermediates and list contents do not. Aliases/extractions can display
values independently. Calculated/transformed/extracted points are fixed unless
explicitly documented as editable; outputs update with dependencies.

Invalid argument types/counts, undefined or nonfinite results, and out-of-range
indices produce row-local value errors. The sections below describe additional
limits and degeneracies without repeating these rules for each function.

## Complex projective geometry

Ordinary constructions retain their real behavior. `CP()` creates an editable
complex projective point, initially the origin. `CP(x,y)` uses affine complex
coordinates; `CP(X,Y,Z)` uses homogeneous coordinates `[X:Y:Z]`. All coordinates
must be finite complex scalars and cannot all be zero. Common nonzero complex
scale, including phase, represents the same point. `Complex(re,im)` constructs
a scalar. Unassigned lowercase `i` denotes the imaginary unit; a user definition
of `i` takes precedence, including its dependencies and errors.

```text
A = CP(0,0)
B = CP(1,i)
I = CP(1,i,0)
d = DistanceSquared(A,B) // 0, although A and B are distinct
l = Line(CP(1,0,0),A)
```

`CP(object)` casts a scalar, point, curve, polygon, region, angle, trace, or list.
Casting creates no editable input and does not change the original object's
domain or retained coordinates. A cast alias of an editable point controls that
same original input. Compatible arithmetic and builtin calculations promote
when any operand is complex/projective. Promotion survives a real-valued answer,
coordinate access, aliases, and list extraction; a list containing a promoted
element promotes compatible elements as well. There is no implicit cast back to
ordinary real geometry. Scalar `.re` and `.im` components remain promoted scalars.

Point `.x`, `.y` are affine coordinates and fail at infinity. `.X`, `.Y`, `.Z`
inspect the normalized homogeneous representative; individual homogeneous
components depend on normalization. Result tags distinguish real finite points,
real infinity points, and nonreal points. Undefined expressions have row-local
errors, rather than a drawable placeholder. Only real finite geometry draws
normally. Real infinity points have linked opposite-edge direction markers;
nonreal coordinates remain inspectable in the editor.
Homogeneous points whose affine coordinates exceed floating-point range also
remain inspectable, without a finite canvas proxy.

### Complex metrics, angles, and branches

`DistanceSquared(P,Q)` is `(P.x-Q.x)^2+(P.y-Q.y)^2`, with no conjugates.
Distinct points may have squared distance zero: these are isotropic separations.
`Distance`, `Length`, `UnitVector`, triangle radii, and metric constructions use
square-root sheets. Initial roots use the principal square root; reevaluation
chooses the sign nearest the previous root at the same construction path.
Following a loop around a simple zero can therefore change the sign. Independent
calls have independent sheets. Trial evaluations do not publish their choices.
`abs` returns the complex modulus. Trigonometric functions retain degree units;
hyperbolic functions remain unitless. Inverse functions use complex logarithms
with their principal cuts, so logarithm representatives can jump across a cut.

`DirectedAngle` and its alias `MeasuredAngle` retain `exp(2iθ)`, a complex class
modulo 180°. Equality compares classes; addition/subtraction multiply/divide their
representatives. Integer multiplication and division by two (a continued
bisector sheet) also preserve classes. Thus `a+180==a` and adjacent-angle addition remain algebraic,
including nonreal angles. Zero or isotropic arms have no such angle class.
`AngleBisector` and `ExternalAngleBisector` use the sum/difference of arms divided
by their continued lengths; these are the two choices on the chosen sheets.
Perpendicular feet and unit vectors exclude isotropic supporting directions.
Affine lengths and metric triangle constructions require finite affine points.

### Builtin extension inventory

Default/custom aliases enter the same overloads. Every registered builtin and
every named center is covered by the projective builtin regression audit.

| Functions | CP behavior / domain |
| --- | --- |
| `CP`, `Complex`, `Point`, `Slider`, `Graph`, `Trace`, `Restrict` | Constructors/casts, complex quadratic graph coefficients, retained inputs and shared restrictions. Sliders and their bounds remain real. `Point(curve)` can lie on a nonreal conic or one with an empty real locus. |
| `sqrt`, `abs`, all trig/hyperbolic and inverse functions | Complex scalar algebra, continued explicit square roots, modulus, complex analytic functions with logarithm cuts. |
| `Line`, `ParallelLine`, `PerpendicularLine`, `PerpendicularBisector`, `Foot`, `Midpoint`, `Center`, both angle bisectors | Homogeneous joins/centers and bilinear affine constructions. `Center` may be at infinity. Arc/segment midpoint overloads retain their real path choices. |
| `DistanceSquared`, `Distance`/`Dist`, `Length`, `Radius`, `Diameter`, `Slope`, `Dot`, `Cross`, `UnitVector`, `PerpendicularVector` | Bilinear metric and vector extensions. Circle distance uses a radial length sheet. Bounded-path/polygon distances require real finite inputs; a general complex conic has no ordered nearest-distance choice. |
| `AffineRatio`, `CrossRatio`, `RatioPoint`, `HarmonicConjugate`, `IsogonalConjugate` | Rational affine/projective constructions, including homogeneous infinite results. Affine ratios require finite points; cross ratios allow infinity. |
| `Circle`, `Circumcircle`, `Conic`, `Ellipse`, `Hyperbola`, `Parabola`, `Focus`, `FocusList` | Complex conics. Focal conics use continued focal lengths; an isotropic directrix is excluded. Foci are intersections of isotropic tangents, including nonreal foci (up to four), rather than just real foci. A collinear three-point circle can be reducible with the infinity line as a component. |
| `TriangleCenter`, all ETC named centers, `Excenter`, `BrocardPoint`, `Inradius`, `Circumradius`, `Incircle`, `Excircle` | All X(1)–X(200), including X(30), on the selected sheets. See the center domain below. |
| `Intersect`, `IntersectList`, `ResidualIntersectList`, all tangent selectors/lists, `Polar` | Homogeneous incidence, algebraic multiplicity, dual conics, and complex branches. Common components/indeterminate poles are errors. External/internal circle tangents use the selected radius sheets and require nonzero radii. |
| `Apollonius`, `ApolloniusList`, `RadicalAxis`, `RadicalCenter`, `Exsimilicenter`, `Insimilicenter` | Signed complex cycle equations, radical geometry, and homogeneous similitude centers. Apollonius returns finite-center circles; its projective cycle-chart base locus is excluded, and infinite families report errors. |
| `Translate`, `Rotate`, `Reflect`, `Invert`, `NegativeInvert`, `InversionImage` | Complex isometries and rational inversion of points/lines/circles. Inversion is undefined at its center and circular base points; other infinity points contract to the center. General conic inversion is quartic and is excluded from the complex conic representation. |
| `Polygon`, `Triangle`, `Region`, both regular-polygon constructors, `Vertex`, `Side`, `Area`, `SignedArea`, `Perimeter`, `Semiperimeter` | Affine complex vertices and supporting boundary lines; branched lengths and area. `Area` continues a square root of signed area squared. Nonreal polygons have no real interior fill. |
| `IsCoincident`, `IsCollinear`, `IsCyclic`, `IsConcurrent`, `IsParallel`, `IsPerpendicular`, `IsOn`/`LiesOn`, `IsTangent`, `IsDistinct` | Complex algebraic incidence and real-component residuals. Tangency includes infinity and circular points. Distinctness uses projective distance; sensitivity retains its exponential interpretation. Polygon boundary membership retains real bounded-path semantics. |
| `Segment`, `Ray`, all four arc constructors and their midpoint functions, `ArcLength`, `SectorArea`, `Angle`, `InteriorAngles`, `IsConvex`, `IsContained`, `IsSeparated`/`LieOnOppositeSidesOf`, `IsIntersecting`, `ClosestPoint`, `FermatPoint`, `IdentifyCenter` | Real finite domains: interval order, smaller/interior-angle choices, side/interior tests, nearest/minimizing points, and real neighborhood identification have no chosen complex ordering. Nonreal inputs produce explicit domain errors. |

### Projective intersections

CP line/conic intersections retain all algebraic points, including infinity,
nonreal roots, and repeated tangent roots. Two lines have one intersection,
a line and conic have two, and two conics without a common component have four,
counted with multiplicity. Real conic drawing/classification still uses the real
core; solving over C uses binary quadratics and a singular conic-pencil member.
Numerically singular pencils can report a value error rather than a guessed root.

Every pair of proper circles contains the circular points `[1:i:0]`, `[1:-i:0]`.
`ResidualIntersectList(c,d)` removes **one copy of each** from the complete
intersection list. This keeps residual multiplicities: concentric distinct
circles still have circular residual intersections. It is not a filter for real
or finite points. Select its elements with ordinary zero-based indexing.
CP casts of bounded curves use their supporting projective curves for these
algebraic intersections; ordinary real arc/segment/ray intersections keep bounds.

Branch assignment reuses document intersection history with a homogeneous,
phase-invariant distance. Nonreal branches remain in the algebraic list when
invisible. No default selector silently drops circular or nonreal points; use an
explicit residual list or a condition when the construction requires it.

### Triangle-center domain

Every index X(1)–X(200) and every existing ETC named function has a complex
extension. X(30) is the homogeneous Euler direction `H-O`, with Z=0. It is
indeterminate when that direction vanishes. `FermatPoint` remains a real minimizer;
`FirstIsogonicCenter`/X(13) is its analytic center extension.

The 81 rational centers use cleared squared-side formulas, avoiding unnecessary
length roots and divisions. Other polynomial weights use continued side or area
roots without eager trigonometric divisions. Half-angle indices 164, 166–168,
173–180, and 188 exclude isotropic-side half-angle charts; their selected
half-angle roots otherwise continue with the construction. Metric triangles require affine vertices; zero
homogeneous center triples and singular selected formula denominators are
explicit undefined cases. Symmetric triangles can make a named center
indeterminate even when nearby triangles have well-defined centers. These are
domain exclusions, rather than omissions from the index catalog.

### Restrictions and numerical scope

Complex equalities and incidence equations pack real and imaginary residuals into
the existing real least-squares engine. A free CP² input has four real local
coordinates in a normalized tangent chart; the chart crosses affine infinity
without requiring unbounded affine coordinates. Curve inputs include their
complex incidence equations. Searches and continuation isolate trial inputs and
branch histories. Casting an ordinary input does not add imaginary freedoms to
that original input. `<`, `<=`, `>`, `>=` require real scalar values; they do not
order complex numbers or discard imaginary parts.

Computations use floating-point tolerances, not symbolic identity proofs. A solver
can fail near singularities or on a selected branch; it reports failure rather
than publishing an invalid configuration. See [state and editing behavior](interactions.md#complex-projective-inputs).

## Traces

`Trace(object)` accepts a point, curve, polygon, region, or angle. Top-level traces
and aliases draw the object and retain earlier world-space positions. Nested
traces draw when extracted. Trace values cannot feed geometry constructions.
They start solid gray, with solid trace dots and no labels, independent of presets.
Retained ink has no hit targets; original objects remain draggable. Errors preserve
ink; hide/delete clears it. Ink is excluded from snapshots/storage, so reload and
project changes start fresh. Source trace definitions persist.

## Lists and indexing

Lists use `[a,b,...]`, allow any supported values/nesting, and are immutable.
Subscripts are zero-based integer expressions: `[[1,2],[3]][0][1]` is `2`.
Negative/out-of-range indices fail. Lists have no assignment, slicing, properties,
or arithmetic. Aliases share values. Extract geometry to display it, such as
`P=IntersectList(a,b)[0]`; extracted points remain fixed. Numeric elements can
supply graph constants. Function selectors such as `Intersect(a,b,1)` instead
use one-based indices. Polygon indexing is defined below.

## Sliders

`Slider(min,max[,increment])` is a real number initially equal to min.
Arguments are numeric expressions; min<max with finite difference. Increment
must be positive, finite, and representable at both bounds. When omitted, it
targets about 1000 steps, rounded up to a power of ten, with a minimum matching
four significant digits at the range's magnitude. Values snap to min+n*increment;
both endpoints remain reachable even with a shorter final interval.

Only top-level Slider calls create controls. Aliases share the number without
new controls; nested calls return min. Value drags reuse prepared evaluation and
leave source unchanged. Changed bounds/increments clamp/resnap retained values;
invalid bounds preserve the last valid state. Values use point-style name/line
memory. See [input memory](interactions.md#precision-and-input-memory).

The selector supports arrows for steps and Home/End for bounds. Drag the rest to
reposition the control. Controls use canvas-relative CSS pixels, unaffected by
pan/zoom and clamped on resize. Numeric drags undo/cancel as one operation;
resize during a drag cancels it. Control positions save outside undo history.

## Points

`Point()` starts at `(0,0)` unless retained input exists. Coordinate pairs accept
finite numeric expressions; `A.x`, `A.y` access components, also inside Graph.
Only literal pairs and top-level Point calls create editable inputs; calculations
and extractions remain fixed. Aliases retain the original input's editability.

`Point(curve)` creates an editable point on a line, ray, segment, circle, or conic,
initially nearest the origin (arbitrary ties). Empty paths fail. Parameters,
precision, locks, and recovery follow [dragging contracts](interactions.md#object-dragging).
`ClosestPoint(P,curve)` instead returns a fixed nearest point, respecting bounds.

## Restrictions and conditions

### Calls and operators

`Restrict(P,condition)` adjusts an original named editable point or alias: Point(),
a literal pair, or Point(curve). It must be standalone and returns no assignable
value or geometry. Calculated/list-extracted points cannot be targets. Only explicit
targets move; unmentioned inputs retain definitions. All displayed results use
solved positions, including rows above the call.

Conditions support numeric `==`, `!=`, `<`, `<=`, `>`, `>=`; equality is `==`,
while `=` defines names/Graph equations. Strict inequalities are inclusive.
Point equality/inequality work; ordering requires numbers. Chains enforce adjacent
pairs. Conditions are distinct from numbers, can be stored, and can be quoted in
Restrict. Arithmetic/comparisons bind before `&&`; all clauses evaluate together.
`!` negates a condition and binds before `&&`; parenthesize comparisons/conjunctions.
`!=` means negated equality, including tolerance. Negation uses Boolean acceptance,
with guides toward the complement during numerical search.

```text
A = (2,0)
P = Point(Circle((0,0),1))
Restrict(P, d == 2)
d = Distance(P,A)
```

Conditions may reference later definitions and reevaluate their dependent
constructions at each trial. Ordinary definitions still require earlier inputs.
A free-point equality can leave a locus; inequalities can leave a region:

```text
A = (-2,0)
B = (2,0)
P = Point()
Restrict(P, Distance(P,A) == Distance(P,B))
```

Multiple restrictions on one point solve together. Dependency-ordered groups solve
in order; mutual dependencies form a simultaneous system of explicit original
targets, including dependencies through supporting curves/calculated geometry.
Each joint group supports at most eight editable points and 64 residuals. Oversized
or unsolved groups fail locally, preserving saved inputs; unrelated groups continue.
Locks keep their inputs fixed. Gesture/recovery/precision behavior belongs in
[restricted dragging](interactions.md#restricted-and-locked-points).

### Predicates

| Condition | Meaning |
| --- | --- |
| `IsCoincident(A,B)` / `A == B` | Same position within local coordinate tolerance and magnitude-dependent roundoff allowance |
| `IsDistinct(A,B,...[,s])` | At least two points, pairwise separated beyond tolerance; optional sensitivity s |
| `IsIntersecting(s,t)` | Closed segments intersect, including shared endpoints/collinear overlap |
| `IsCollinear(A,B,C)` | Collinear; repeated points allowed |
| `IsCyclic(A,B,C,D)` | Four distinct points on a finite circle; repeated/wholly collinear inputs are false |
| `IsConvex(boundary)` / `IsConvex(A,B,C,...)` | Ordered convex boundary; see polygon rules |
| `IsOn(P,curve)` | Incidence respecting segment/ray/arc bounds; polygon boundaries, region membership |
| `IsContained(P,object)` | Inside/on a polygon/region or proper conic interior; other curves use incidence |
| `IsSeparated(A,B,curve)` | Different connected components of the curve's complement |
| `IsConcurrent(g,h,k)` | Supporting lines share a finite point; coincident lines allowed, distinct parallels false |
| `IsParallel(g,h)`, `IsPerpendicular(g,h)` | Supporting directions; segments/rays use full lines, coincident lines are parallel |
| `IsTangent(a,b)` | Finite common tangent contact within both curves' bounds |

IsDistinct defaults to `2e-8` world units plus `32*Number.EPSILON` times the largest
absolute input coordinate. Sensitivity s changes the absolute term to `2e-8*10^s`;
roundoff remains. Positive s broadens coincidence tolerance; extremes saturate to
infinity/zero. Numeric expressions/sliders are accepted. Independent solves of the
same point and signed zero count as coincident.

IsCyclic removes repeated-point factors and requires pair separation beyond `2e-8`
of local scale plus a noncollinear triple, supporting small circles without
accepting collapsed quadrilaterals. These exclusions apply to predicate inputs,
not unrelated coincidences.

IsTangent accepts lines/conics in either order. Coincident/overlapping, empty,
singleton, asymptotic, infinite, and complex contacts fail. Real degenerate line
components may contact proper conics; transverse crossings elsewhere do not
invalidate a finite tangent contact. Bounds include endpoints.
Circle contact accuracy also resolves the smaller radius, preventing a shrinking
secant circle from counting as tangent just because it approaches the larger one.

### Numerical semantics

Tests use scale-normalized floating-point residuals, ordinarily accepted up to
`2e-8`, with correction targets around `1e-12`. Distinctness/cyclicity exclusions
also check tighter companion equations. Continuous guides include signed boundary
distances, supporting half-planes, and contact defects, but never override a
predicate's Boolean truth. Satisfied inequalities contribute no violation.
Satisfaction is `100*max(0,1-worstError/tolerance)`: residual accuracy, not probability
or proof. Failed/undefined restrictions show zero.

Local damped correction, curve-root refinement, and bounded fallback starts can
miss narrow intervals, clustered roots, singularities, other components, or distant
solutions. Undefined constructions cannot count as solutions. Curve trials respect
segment/ray bounds and retained families/components. No-solution errors describe a
bounded numerical search. Both live restrictions and Configuration use these truth
rules and shared numerical primitives, with different search policies; see
[engine ownership](architecture.md#restrictions-and-configuration-discovery).

Joint restriction searches use retained unbounded-line directions to scale starts
even when target points initially coincide. A continuous solution rejected by a
Boolean guard can seed separate coordinate retries to find distinct roots.

## Point/vector arithmetic

Points also serve as vectors: `A+B`, `A-B`, scalar multiplication (`3A`, `A*3`),
nonzero scalar division (`A/2`), and unary signs work componentwise. Precedence
and implicit multiplication apply. Point products/division, powers, and scalar
addition are unsupported. Results remain points, with no separate arrow type;
use `.x/.y` for numeric Graph constants.

| Function | Result / constraints |
| --- | --- |
| `Dot(u,v)`, `Cross(u,v)` | `ux*vx+uy*vy`, `ux*vy-uy*vx`; point vectors required |
| `UnitVector(u)` | Unit direction; zero vector undefined |
| `PerpendicularVector(u)` | `(-uy,ux)`, same length, 90° counterclockwise |
| `AffineRatio(A,B,C)` | Signed t in C=A+t(B−A); collinear, A≠B |
| `RatioPoint(A,B,t)` | A+t(B−A), including extrapolation |
| `CrossRatio(A,B,C,D)` | Directed AC·BD/(BC·AD); collinear, denominator nonzero |
| `HarmonicConjugate(A,B,C)` | D with cross ratio −1; C differs from A, B, and their midpoint |

UnitVector/PerpendicularVector also accept a line/ray/segment's retained direction.
Vector/ratio point outputs are fixed and follow inputs.

## Rotation and translation

`Rotate(object,angle,center)` uses degrees, positive counterclockwise.
`Translate(object,vector)` adds point-valued coordinates, such as B−A.
Both accept points, lines/rays/segments, conics, polygons/regions, and angle markers,
including aliases/extractions, but not lists/numbers. They preserve type, bounds,
polygon order/indexing, angle magnitude, and explicit transformed parameterizations.
Thus Point(transformedCurve) follows the original saved parameter through changes.
Empty/degenerate families remain represented. Outputs cannot be dragged independently;
move their inputs. Angle display settings do not change the rotation's numeric value.

## Lines

`Line(A,B)` requires distinct points and returns their infinite line.
`Line(P,g)` is ParallelLine(P,g). Supporting-line operations accept segments/rays
as specified below; display extent is presentation only.

## Regions and polygons

### Constructors and outputs

`Region(A,B,C,...)` fills an ordered closed boundary with at least three point
expressions, without separate edge/vertex objects. Repeated/collinear vertices
are allowed; collapsed/retraced paths may have no fill. The even-odd rule fills
self-intersections, independent of winding. Regions are not curves for Point or
IntersectList.

`Polygon(A,B,C,...)` adds a segment for each consecutive pair and last-to-first.
Adjacent vertices must differ; do not repeat the first at the end.
`Triangle(A,B,C)` accepts exactly three points with the same polygon output rules.

```text
A = (-1,0)
B = (1,0)
C = (0,1)
c,a,b,r = Polygon(A,B,C)
```

Multiple assignment requires one name per edge followed by a region name:
c=Segment(A,B), a=Segment(B,C), b=Segment(C,A), r=Region(A,B,C).
A failed row invalidates all its outputs. Ordinary lists do not unpack this way.
Standalone/single-assigned polygons display fill/edges together and can later
unpack, alias, or enter lists. The final multi-assignment output is only a region.
For n vertices, zero-based polygon subscripts return edges at 0…n−1 and region
at n. Appearance groups outputs by source row; separately displayed aliases have
independent attributes. Translation rules are in [Interactions](interactions.md#free-points-and-groups).

`RegularPolygon(A,B,n[,direction])` uses consecutive vertices;
`RegularPolygonByCenter(O,A,n[,direction])` uses center/first vertex.
Inputs must differ; n is an integer 3…1000, direction is 1 (counterclockwise,
default) or −1. Generated vertices are fixed, following input changes.

### Boundary queries

| Function | Result |
| --- | --- |
| `Vertex(p,i)`, `Side(p,i)` | Vertex or segment at a **one-based** boundary index; final side closes to first vertex |
| `Area(p)` | Absolute shoelace area |
| `SignedArea(p)` | Oriented shoelace area |
| `Perimeter(p)`, `Semiperimeter(p)` | Sum of edge lengths / half that sum |
| `InteriorAngles(p)` | Numeric degree list in boundary order, including reflex angles |
| `IsConvex(p)` | Convex simple ordered boundary |
| `IsContained(P,p)` | Inside/on edges or vertices using even-odd membership |

Here p is a polygon/region. Area and IsConvex additionally accept ordered point
arguments or one point list of length≥3. Vertex results are fixed. InteriorAngles
requires a simple nonzero-area boundary without repeated/backtracking edges;
collinear forward edge vertices have 180° angles. Polygon tags display Area.
Self-intersecting lobes can cancel before absolute area, so area can differ from
even-odd visible fill (e.g. a bow tie can have zero area).

IsConvex permits forward collinear boundary vertices in either winding, but rejects
repeats, backtracking, self-intersections, concavity, and wholly collinear paths.
These still work with Area. Containment includes collapsed/retraced boundary edges
without filled area. Region label anchoring uses an interior fallback if the area
centroid lies outside; `Center(region)` instead returns the actual centroid.

## Point and line constructions

| Function | Result / constraints |
| --- | --- |
| `ParallelLine(P,g)` / `Line(P,g)` | Full parallel through P |
| `PerpendicularLine(P,g)` | Full perpendicular through P |
| `Foot(P,g)` | Fixed perpendicular foot on the **supporting infinite line** |
| `Foot(P,A,B)` | Same as `Foot(P,Line(A,B))`; A and B must differ |
| `Midpoint(A,B)` / `Center(A,B)` | Midpoint, including coincident inputs |
| `Midpoint(arc)` | ArcMidpoint(arc) |
| `Center(segment)` | Midpoint of retained endpoints |
| `Center(conic)` | Unique finite center, including central degenerate/empty conics; parabolas fail |
| `Center(polygonOrRegion)` | Area centroid; zero area fails |
| `PerpendicularBisector(A,B)` / `(segment)` | Perpendicular at midpoint; endpoints must differ |
| `AngleBisector(A,B,C)` | Internal bisector at B, independent of arm lengths |
| `ExternalAngleBisector(A,B,C)` | Perpendicular to internal bisector at B |
| `Slope(g)` | Retained direction's rise/run; vertical undefined |

Here g is a line/ray/segment, including aliases, extractions, and Graph lines.
Bisectors require A,C≠B. For straight arms the internal bisector is perpendicular
to them, external along them; for coincident rays the reverse holds. Explicit
anchors/direction scales used by Point(curve) are specified in
[constrained dragging](interactions.md#constrained-points).

### Distance

`Distance(P,object)` / `Dist(P,object)` measures the shortest distance to another
point, a bounded/unbounded curve (including real degenerate conics), or a closed
polygon/region boundary. Interior points measure to the boundary, not zero.
`Distance(g,h)` accepts two **infinite lines**: intersecting/coincident gives zero,
parallel gives perpendicular separation; rays/segments are not accepted here.
Empty paths fail. Top-level distance values/aliases/extractions retain a caption
near the nearest gap midpoint; nested arithmetic does not add captions.

`Length(object)` measures a vector magnitude, segment length, circle circumference,
or circular arc length. `ArcLength(arc)` and `SectorArea(arc)` use its absolute
sweep in radians, giving r*sweep and r²*sweep/2.

### Reflection

`Reflect(object,mirror)` accepts a point, curve, polygon, region, or angle and a
point or supporting line/ray/segment mirror. Point reflection gives 2*mirror−P;
line reflection uses the full line. Circle mirrors use inversion as described
[below](#circle-inversion). Reflection preserves bounded domains, lengths,
parameter frames, and degenerate/empty curves. Anchors/foci transform as points,
axes/directions as vectors; saved angles/ratios/components persist. Reflected
outputs are fixed, but Point(reflectedCurve) retains its source parameter.

## Triangle centers

### Triangle circles and Brocard points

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

### ETC centers

`TriangleCenter(A, B, C, n)` constructs center X(n) in the
[Encyclopedia of Triangle Centers](https://faculty.evansville.edu/ck6/encyclopedia/ETC.html).
`TriangleCenter(t, n)` accepts a polygon or region with exactly three vertices.
The index must be a positive integer. Unsupported indices report a value error.
All indices from 1 through 200 are implemented in [CP geometry](#complex-projective-geometry).
Ordinary real constructions exclude X(30), the Euler infinity point, which has no
finite Cartesian position. The table lists named functions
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

Calculations use normalized triangle frames and homogeneous coordinates. A zero
coordinate denominator alone need not imply an infinite result; right-triangle
X(19), X(24), X(25), and 150°-vertex X(17) can remain finite.

### Special configurations and identification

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

`Radius(conic)` and `Diameter(conic)` return a real circle's radius and diameter.
Constructed, three-point, five-point fitted, implicit, and rigidly transformed
circles are supported, including zero-radius circles. An ellipse, hyperbola, parabola, empty conic, or degenerate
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

### Ordinary angles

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

### Directed angles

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

### Display and numeric use

Angles display a marker/caption; [appearance settings](interactions.md#labels-and-renaming)
change the sector independently of the canonical numeric value. Rotations,
translations, and point reflections preserve angle values. Line reflection
preserves ordinary angles and negates directed angles modulo 180°.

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
Segments support aliases and update when their endpoints move. A segment keeps
its bounded geometry in constructions and supplies its length to numeric
operations. For `s=Segment(A,B)`, `Point(s)` uses the segment, `2s` doubles its
length, and `Circle(A,s)` uses its length as the radius. Coincident endpoints
report `Segment() requires two distinct points.` Internally, segments use a line
with an optional inclusive coordinate inequality (`min <= x <= max` or
`min <= y <= max`); drawing, picking, and intersections retain this restriction.
Segment result tags display the segment length, with full precision in the
result's context menu.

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

### Circles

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

### Circular arcs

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

### Focal conics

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

### Five-point conics

`Conic(A, B, C, D, E)` returns the conic through five points. Arguments may be
point variables or coordinate pairs. Results support aliases and update when
their input points move. Degenerate conics consisting of two lines are supported.
Repeated points or other configurations that do not determine a unique conic
(including four collinear points) report
`Conic() requires five points that determine a unique conic.` Nearly ambiguous
configurations and extreme coordinate scales are subject to numerical precision limits.

### Foci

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

### Similitude centers

`Exsimilicenter(a, b)` and `Insimilicenter(a, b)` accept two real circles and
return their external/internal homothety centers as fixed points. Aliases,
list-extracted circles, graph circles, and transformed circles are accepted.
For centers `A,B` and radii `r,s`, the results are `(s*A-r*B)/(s-r)` and
`(s*A+r*B)/(s+r)` respectively. Equal radii have no unique finite external
center; their internal center is the midpoint. With one zero radius, both
centers are the zero-radius circle's center. Two zero radii have no unique
center. Non-circle inputs, undefined centers, and nonfinite results fail locally.

### Radical axis and center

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

## Intersections

### Lists and incidence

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

### Branch tracking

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

### Selectors and filters

`Intersect(curveA, curveB)` returns the first nontrivial intersection point. If
every intersection is trivial, it returns the first point. An optional integer
index selects the full list, including trivial points, using one-based indexing:
`Intersect(curveA,curveB,i)` ordinarily returns `IntersectList(curveA,curveB)[i-1]`.
The [Configuration wizard](interactions.md#configuration-wizard) can save a
separate order for nontrivial points used by `Intersect` selectors.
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

### Through a point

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

### Common tangents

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

### Circle subsets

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

### Contact tracking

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

A proven point-on-conic relationship remains incidence when its polar is a tangent;
coordinate overlap alone does not establish that relationship.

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
Adjacent letters form one name: `ab` is a variable, not `a*b`.
Names/definition rules are described in [Program syntax](#program-syntax).

Inside graph strings, `x` and `y` are coordinate symbols, `xy` means `x*y`, and
other names reference existing numeric variables. Point coordinates such as
`P.x` and `P.y` are numeric constants in the equation. Arithmetic and parentheses
are supported, including `(x-1)^2+(y+2)^2=r^2`. Graph expressions must be
polynomials of degree at most two; coordinate expressions cannot be used as
divisors or raised to powers other than 0, 1, or 2. Constant expressions may
use any power that produces a finite real number.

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
also accept point expressions, retaining the same distance/line fallback as point
names, so generated constructions can use inline inverse coordinates. The original center is included separately as a
marker, without applying inversion to it.
