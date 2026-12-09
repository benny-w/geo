# Tool catalog

[README](../README.md) · [User guide](user-guide.md) · [Language reference](language.md)

Use **Search tools** (Ctrl+K / ⌘K) to find any tool below, including those hidden
from your toolbar. Search accepts both readable names and the function names
shown in code. The construction bar asks for inputs in order; you can select
objects on the canvas without typing their names. Hover or focus **?** beside a
search result for instructions.

Tools act on the canvas; functions are typed in the editor. **Move** is a tool
without a corresponding function. Readable tool labels can describe a particular
overload, such as **Circle: center and radius** for `Circle(O,r)`.

This catalog covers the canvas tools and their functions, grouped by purpose.
The linked language sections describe full signatures, overloads, and undefined
cases. `A`, `B`, `C`, `P`, `O`, `F`, and `G` denote points; `g` and `h` denote
lines; `c` denotes a circle or conic; `p` denotes a polygon or region.

- [Points and basic drawing](#points-and-basic-drawing)
- [Related lines, intersections, and tangents](#related-lines-intersections-and-tangents)
- [Circles, arcs, and conics](#circles-arcs-and-conics)
- [Polygons and boundary queries](#polygons-and-boundary-queries)
- [Triangle centers](#triangle-centers)
- [Measurements](#measurements)
- [Transformations, vectors, and ratios](#transformations-vectors-and-ratios)
- [Conditions and restrictions](#conditions-and-restrictions)
- [Numbers, equations, and traces](#numbers-equations-and-traces)

## Points and basic drawing

| Tool / function | Inputs and result |
| --- | --- |
| **Move** | Select objects, drag movable geometry, or pan empty space. |
| **Point** / `Point()` | Click empty space for a free point, a curve for a sliding point, or an intersection for a fixed dependent point. Typed `Point(curve)` creates a sliding point. |
| **Midpoint or center** / `Center` | Two points or a segment → midpoint; a centered conic → center; a polygon → area centroid. |
| `Midpoint(A,B)`, `Midpoint(arc)` | The point halfway between two points or along an arc. |
| `ArcMidpoint`, `ComplementArcMidpoint`, `MinorArcMidpoint`, `MajorArcMidpoint` | Accept an arc or three points; return the midpoint along the selected arc using the corresponding arc constructor's rules. |
| `Line(A,B)` | Infinite line through two points. `Line(P,g)` also gives a parallel through P. |
| `Segment(A,B)` | Segment joining two endpoints. |
| **Segment with given length** | Starting point, then length; the second endpoint can move while keeping that length. |
| `Ray(A,B)` | Ray starting at A and extending through B. |
| `ClosestPoint(P,curve)` | Fixed nearest point on a curve, respecting endpoints. |

Details: [Points](language.md#points), [Lines](language.md#lines),
[Segments](language.md#segments), [Rays](language.md#rays).

## Related lines, intersections, and tangents

| Tool / function | Inputs and result |
| --- | --- |
| `PerpendicularLine(P,g)` | Line through P perpendicular to g. |
| `ParallelLine(P,g)` | Line through P parallel to g. |
| `PerpendicularBisector(A,B)` | Perpendicular through the midpoint; also accepts one segment. |
| `AngleBisector(A,B,C)` | Bisects the internal angle with vertex B. |
| `ExternalAngleBisector(A,B,C)` | Bisects the external angle with vertex B. |
| `Foot(P,g)` | Perpendicular projection onto the supporting line. |
| **Intersect** / `Intersect` | Click a crossing for one intersection, or select two curves for all intersections. Typed `Intersect(a,b)` chooses the first nontrivial point; an optional one-based index selects a branch. |
| **Tangent** / `Tangent` | Point and conic → tangents through the point; two conics → common tangents. The tool creates all results; a typed call selects one, optionally by one-based index. |
| `ExternalTangent(a,b)` | Common tangents of two circles with both centers on the same side. |
| `InternalTangent(a,b)` | Common tangents of two circles with centers on opposite sides. |
| **Polar or pole** / `Polar` | Point and conic → polar line; line and conic → pole point. |
| `RadicalAxis(a,b)` | Equal-power line of two circles; points can stand for zero-radius circles. |
| `RadicalCenter(a,b,c)` | Equal-power point of three circles; also accepts points. |

List functions return values whose individual items can be extracted in the editor:
`IntersectList`, `TangentList`, `ExternalTangentList`, and `InternalTangentList`.
The tangent list variants are available in the language; the canvas uses the
corresponding selectors to create separate lines.

Details: [Point and line constructions](language.md#point-and-line-constructions),
[Intersections](language.md#intersections), [Tangents](language.md#tangents),
[Polarity](language.md#polarity).

## Circles, arcs, and conics

| Tool / function | Inputs and result |
| --- | --- |
| **Circle: center and point** / `Circle(O,A)` | Center, then a point on the circumference. |
| **Circle: center and radius** / `Circle(O,r)` | Center, then a nonnegative numeric radius. |
| **Circle through three points** / `Circle(A,B,C)` or `Circumcircle(A,B,C)` | Three circumference points; collinear inputs can produce their supporting line. |
| `Incircle` | Three vertices or a triangle → inscribed circle. |
| `Excircle` | Three vertices → excircle opposite the first; triangle and vertex → that vertex's excircle. |
| `Arc(A,B,C)` | Circular arc from A to C through B. |
| `ComplementArc(A,B,C)` | The other arc from A to C, avoiding B. |
| `MinorArc(A,B,C)`, `MajorArc(A,B,C)` | Shorter or longer A-to-C arc on the circle through all three points. |
| `Ellipse(F,G,P)`, `Hyperbola(F,G,P)` | Two foci, then a point on the curve. |
| `Parabola(F,g)` | Focus, then directrix line. |
| **Conic through five points** / `Conic` | Five points on a general quadratic curve. |
| `Focus(c)`, `FocusList(c)` | One focus, optionally by one-based index, or a list of the conic's distinct foci. |
| `Graph("equation")` | A line or conic from a Cartesian equation. |

Details: [Circles and conics](language.md#circles-and-conics),
[Graph equations](language.md#arithmetic-and-graph-equations).

## Polygons and boundary queries

| Tool / function | Inputs and result |
| --- | --- |
| `Polygon(A,B,C,…)` | Ordered vertices → perimeter edges and a region. With the Polygon tool, click the first vertex again to finish. |
| `Triangle(A,B,C)` | Exactly three points → triangle perimeter edges and a region. |
| `Region(A,B,C,…)` | Ordered vertices → one polygonal region without separate edge objects. |
| `RegularPolygon(A,B,n[,direction])` | Two consecutive vertices and side count → regular polygon. |
| `RegularPolygonByCenter(O,A,n[,direction])` | Center, first vertex, and side count → regular polygon. |
| `Vertex(p,i)`, `Side(p,i)` | Fixed vertex or edge at a one-based boundary index. |
| `InteriorAngles(p)` | List of interior angles in vertex order, including reflex angles. |
| `IsConvex(p)` | Whether the boundary is convex and non-self-intersecting. |

Regular polygons accept 3–1000 sides. In the canvas tools, enter the side count,
then click a side of the line through the two inputs to choose orientation. Typed
`direction` is `1` for counterclockwise (default), or `-1` for clockwise.

Details: [Regions and polygons](language.md#regions-and-polygons).

## Triangle centers

Most center functions accept either three vertices or an existing triangular
polygon/region. `Excenter` uses the first of three vertices as its opposite
vertex, or accepts a triangle and the desired opposite vertex.

The tools name circumcenters `O`, `P`, `Q`, …; incenters `I`, `J`, `K`, …;
and orthocenters `H`, `H_1`, `H_2`, …. Excenters use `I_a`, `J_a`, `K_a`, …,
with the opposite vertex's lowercase name as the subscript. Occupied names are
skipped; unfinished assignments keep the names you entered.

| Function | Result |
| --- | --- |
| `Circumcenter` | Center of the circle through the vertices. |
| `Incenter` | Intersection of the internal angle bisectors. |
| `Excenter` | Center of an excircle. |
| `Centroid` | Intersection of the medians. |
| `Orthocenter` | Intersection of the altitudes. |
| `NinePointCenter` | Center of the nine-point circle. |
| `SymmedianPoint` | Intersection of the symmedians. |
| `FermatPoint` | Point minimizing the sum of distances to the vertices. |
| `BrocardPoint(A,B,C[,i])` or `BrocardPoint(triangle[,i])` | First Brocard point by default; index 1 or 2 selects either point using vertex order. |
| `TriangleCenter(A,B,C,n)` or `TriangleCenter(triangle,n)` | ETC center X(n); indices 1–200 are supported except X(30). |
| `IdentifyCenter(P,A,B,C)` or `IdentifyCenter(P,triangle)` | Numerically test which supported ETC center a point's construction matches. This is not a proof. |

Additional named center tools are all searchable:

| Family | Functions |
| --- | --- |
| Triangle circle contacts | `GergonnePoint`, `NagelPoint`, `Mittenpunkt`, `SpiekerCenter`, `FeuerbachPoint` |
| Isogonic, isodynamic, and Napoleon | `FirstIsogonicCenter`, `SecondIsogonicCenter`, `FirstIsodynamicPoint`, `SecondIsodynamicPoint`, `FirstNapoleonPoint`, `SecondNapoleonPoint` |
| Other named centers | `ClawsonPoint`, `DeLongchampsPoint`, `SchifflerPoint`, `ExeterPoint`, `BrocardMidpoint`, `BevanPoint`, `KosnitaPoint`, `PrasolovPoint`, `ThirdBrocardPoint`, `TarryPoint`, `SteinerPoint`, `ParryPoint`, `KiepertHyperbolaCenter`, `JerabekHyperbolaCenter`, `IsoperimetricPoint`, `EqualDetourPoint`, `ApolloniusPoint`, `BrocardCircleCenter`, `SchouteCenter` |

Details and definitions: [Triangle centers](language.md#triangle-centers).

## Measurements

| Function | Measures |
| --- | --- |
| `Distance` | Shortest distance from a point to another point, curve, or polygon boundary; also distance between infinite lines. |
| `Angle(A,B,C)` or `Angle(g,h)` | Smaller angle, with B as the point-input vertex, or between two supporting lines. |
| `DirectedAngle(A,B,C)` or `DirectedAngle(g,h)` | Counterclockwise angle modulo 180°. |
| `Length` | Vector magnitude, segment length, circle circumference, or circular arc length. |
| `Radius(c)`, `Diameter(c)` | Radius or diameter of a real circle. |
| `Inradius`, `Circumradius` | Triangle's incircle or circumcircle radius; accepts three points or a triangle. |
| `Area(p)`, `SignedArea(p)` | Nonnegative or oriented area of a straight-sided boundary. `Area` also accepts ordered points or a list. |
| `Perimeter(p)`, `Semiperimeter(p)` | Boundary length or half of it. |
| `ArcLength(arc)`, `SectorArea(arc)` | Arc length or the area of its swept sector. |
| `Slope(g)` | Supporting-line rise divided by run; undefined for a vertical line. |

Angles and trigonometric calculations use degrees. Angle and Distance create
canvas captions as well as editor results. Default aliases include `Dist` for
`Distance` and `MeasuredAngle` for `DirectedAngle`.

Details: [Angles](language.md#angles), [Radii](language.md#radii),
[Polygon measurements](language.md#regions-and-polygons),
[Distance](language.md#point-and-line-constructions).

## Transformations, vectors, and ratios

| Function | Inputs and result |
| --- | --- |
| `Reflect(object,mirror)` | Reflection in a point or supporting line; a circular mirror performs inversion for supported objects. |
| `Rotate(object,angle,O)` | Counterclockwise rotation by degrees about O. |
| `Translate(object,v)` | Translation by point-valued vector v, for example `B-A`. |
| `Invert(object,circle)` or `Invert(object,O,r)` | Circle inversion of a point, line, or circle, preserving supported bounded curve domains. |
| `NegativeInvert(object,O,r)` | Inversion followed by reflection in O. |
| `InversionImage(object,O,r)` | Inversion mapping that also accepts regions, polygons, angles, and lists. |
| `IsogonalConjugate(P,boundary)` | Isogonal conjugate with respect to a polygon/region; also accepts P followed by ordered vertices. |
| `Exsimilicenter(a,b)`, `Insimilicenter(a,b)` | External or internal homothety center of two real circles. |
| `Dot(u,v)`, `Cross(u,v)` | Scalar dot product or signed two-dimensional cross product. |
| `UnitVector(u)`, `PerpendicularVector(u)` | Unit direction or 90° counterclockwise vector of the same length; also accepts a supporting line. Zero vectors have no unit direction. |
| `AffineRatio(A,B,C)` | Signed t for which C = A + t(B−A), for collinear points with A ≠ B. |
| `RatioPoint(A,B,t)` | Point A + t(B−A), including extrapolation. |
| `CrossRatio(A,B,C,D)` | Signed cross ratio AC·BD/(BC·AD) of collinear points. Zero denominators are errors. |
| `HarmonicConjugate(A,B,C)` | Point D making the cross ratio −1; C must differ from A, B, and their midpoint. |

Transformation outputs and calculated vector/ratio points follow their inputs;
they cannot be dragged independently.

Details: [Point/vector arithmetic](language.md#pointvector-arithmetic),
[Rotation and translation](language.md#rotation-and-translation),
[Point constructions and ratios](language.md#point-and-line-constructions),
[Isogonal conjugates](language.md#isogonal-conjugates),
[Circle inversion](language.md#circle-inversion).

## Conditions and restrictions

These queries return conditions that can be displayed, combined, or used in
restrictions and the Configuration wizard.

| Function | Tests |
| --- | --- |
| `IsCoincident(A,B)` | Same point position. |
| `IsDistinct(A,B,…)` | Pairwise distinct point positions; optional final sensitivity number. |
| `IsCollinear(A,B,C)` | Three points on one line. |
| `IsCyclic(A,B,C,D)` | Four points on one circle. |
| `IsOn(P,object)` | Point on a curve or polygon boundary; regions test membership. |
| `IsContained(P,object)` | Point inside or on the boundary of a region, polygon, or supported conic interior. |
| `IsSeparated(A,B,curve)` | Points in different regions separated by the curve. |
| `IsIntersecting(s,t)` | Closed segments intersect, including shared endpoints and overlap. |
| `IsConcurrent(g,h,k)` | Three supporting lines concurrent. |
| `IsParallel(g,h)`, `IsPerpendicular(g,h)` | Supporting lines parallel or perpendicular. |
| `IsTangent(a,b)` | Two curves have a finite tangent contact within their bounds. |
| `IsConvex(p)` | Convex, non-self-intersecting polygonal boundary. |
| `Restrict(P,condition)` | Adjust a movable point to keep a condition satisfied. The canvas tool offers measurements, geometric predicates, and custom conditions. |

Use `==`, `!=`, `<`, `<=`, `>`, and `>=` for comparisons; `&&` combines conditions
and `!` negates one. `LiesOn` and `LieOnOppositeSidesOf` are default aliases for
`IsOn` and `IsSeparated`. Restriction solving is numerical and can miss solutions.

Details: [Restrictions and conditions](language.md#restrictions-and-conditions).

## Numbers, equations, and traces

| Function | Use |
| --- | --- |
| `Slider(min,max[,increment])` | Adjustable number, initially min, with an optional step size. |
| `Graph("equation")` | Line or conic from a polynomial equation of degree at most two. |
| `Trace(object)` | Retain earlier positions while an object moves. Right-click a point or curve to toggle tracing. Trail ink clears on reload or project switch. |
| `sqrt(n)`, `abs(n)` | Square root or absolute value; `|expression|` also gives absolute value in the editor. |
| `Sin`, `Cos`, `Tan`, `Sec`, `Csc`, `Cot` | Trigonometric functions of degrees. `Tan` appears as **Tangent** in search; use **Tangent** for geometric tangent lines. |
| `Arcsin`, `Arccos`, `Arctan`, `Arcsec`, `Arccsc`, `Arccot` | Inverse trigonometric functions, returning degrees. |
| `Sinh`, `Cosh`, `Tanh`, `Sech`, `Csch`, `Coth` | Hyperbolic functions. |
| `Arcsinh`, `Arccosh`, `Arctanh`, `Arcsech`, `Arccsch`, `Arccoth` | Inverse hyperbolic functions. |

Details: [Sliders](language.md#sliders), [Traces](language.md#traces),
[Trigonometry](language.md#trigonometric-and-hyperbolic-functions),
[Arithmetic and graph equations](language.md#arithmetic-and-graph-equations).

Project management, image insertion, and the wizards are covered in the
[user guide](user-guide.md).
