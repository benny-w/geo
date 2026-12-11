# Tool index

[Documentation map](../README.md#documentation-map) · [User guide](user-guide.md) · [Language](language.md)

**Search tools** (Ctrl+K / ⌘K) accepts readable labels and function names,
including tools hidden from the toolbar. Choose a result and follow the
construction bar; its **?** explains inputs. **Select** has no editor function.
Readable labels can identify an overload, such as **Circle: center and radius**.

This index helps discover families. The linked language sections own signatures,
limits, and undefined cases; the source catalogs in `src/construction-tools.ts`
and `src/language/function-catalog.ts` own the current tool/function inventory.

## Points and basic drawing

| Find | Functions / reference |
| --- | --- |
| Free or sliding point | [`Point`](language.md#points) |
| Complex scalar, homogeneous point, or projective cast | [`Complex`, `CP`](language.md#complex-projective-geometry) |
| Line, ray, segment, fixed-length segment | [`Line`](language.md#lines), [`Ray`](language.md#rays), [`Segment`](language.md#segments) |
| Midpoint, arc midpoint, center, nearest point | [`Midpoint`, `Center`, `ClosestPoint`](language.md#point-and-line-constructions) |

The Point tool snaps to curves/intersections. Fixed-length Segment adds a
curve-constrained endpoint, allowing rotation at constant length. Reuse existing
objects or create positions when the construction bar allows them.

## Related lines, intersections, and tangents

| Find | Functions / reference |
| --- | --- |
| Parallel/perpendicular, foot, bisectors | [`ParallelLine`, `PerpendicularLine`, `Foot`, `PerpendicularBisector`, `AngleBisector`, `ExternalAngleBisector`](language.md#point-and-line-constructions) |
| Curve crossings | [`Intersect`, `IntersectList`](language.md#intersections), [`ResidualIntersectList`](language.md#projective-intersections) |
| Tangents through a point or between conics | [`Tangent`, `ExternalTangent`, `InternalTangent`](language.md#tangents) |
| Polar line / pole point | [`Polar`](language.md#polarity) |
| Equal-power line / point | [`RadicalAxis`, `RadicalCenter`](language.md#circles-and-conics) |
| Circle tangent to three objects | [`Apollonius`, `ApolloniusList`](language.md#apollonius-circles) |

Intersect can select a crossing directly or construct results from two curves.
Tangent tools create each line separately using indexed selectors; tangent-list
variants are language-only. Typed selectors default to one result, with optional
one-based indices. Ordinary list extraction uses zero-based indices.

## Circles, arcs, and conics

| Find | Functions / reference |
| --- | --- |
| Center/point, center/radius, three-point circle | [`Circle`, `Circumcircle`](language.md#circles-and-conics) |
| Inscribed/exscribed triangle circles | [`Incircle`, `Excircle`](language.md#triangle-centers) |
| Through-point, complementary, minor/major arcs and midpoints | [`Arc`, `ComplementArc`, `MinorArc`, `MajorArc`](language.md#circles-and-conics) |
| Focus-based ellipse/hyperbola/parabola, five-point conic, foci | [`Ellipse`, `Hyperbola`, `Parabola`, `Conic`, `Focus`, `FocusList`](language.md#circles-and-conics) |
| Cartesian equation | [`Graph`](language.md#arithmetic-and-graph-equations) |

## Polygons and boundary queries

[`Polygon`, `Triangle`, `Region`, `RegularPolygon`, `RegularPolygonByCenter`,
`Vertex`, `Side`, `InteriorAngles`](language.md#regions-and-polygons) cover ordered
boundaries. Finish Polygon by returning to its first vertex or using Finish.
Regular-polygon tools choose inputs/side count, then a half-plane for orientation;
typed calls use an optional direction argument.

## Triangle centers

Search common or specialized names from the
[center table](language.md#triangle-centers), including Circumcenter, Incenter,
Excenter, Centroid, Orthocenter, Nine-point center, Symmedian point, Fermat point,
Brocard point, and the contact/isodynamic/Napoleon/hyperbola centers.
`TriangleCenter` selects a supported ETC index; `IdentifyCenter` tests a
construction numerically. Center tools accept three vertices or an existing
triangle where the function supports it.

## Measurements

| Find | Reference |
| --- | --- |
| Distance, slope | [Point and line constructions](language.md#point-and-line-constructions) |
| Bilinear squared distance | [`DistanceSquared`](language.md#complex-metrics-angles-and-branches) |
| Ordinary or directed angle | [Angles](language.md#angles) |
| Radius, diameter, inradius, circumradius | [Radii](language.md#radii) |
| Area, signed area, perimeter, semiperimeter, interior angles | [Polygons](language.md#regions-and-polygons) |
| Length, arc length, sector area | [Circles and conics](language.md#circles-and-conics) |

Distance and angle tools add canvas captions. Angles and trig calculations use degrees.

## Transformations, vectors, and ratios

[Vector arithmetic and queries](language.md#pointvector-arithmetic) include `Dot`,
`Cross`, `UnitVector`, `PerpendicularVector`, `AffineRatio`, `RatioPoint`,
`CrossRatio`, and `HarmonicConjugate`. Transformations include
[`Rotate`, `Translate`](language.md#rotation-and-translation),
[`Reflect`](language.md#point-and-line-constructions),
[`IsogonalConjugate`](language.md#isogonal-conjugates), similitude centers in
[conics](language.md#circles-and-conics), and [circle inversion](language.md#circle-inversion).
Calculated/transformed outputs follow inputs and cannot be dragged independently.

## Conditions and restrictions

[Conditions](language.md#restrictions-and-conditions) test coincidence/distinctness,
collinearity, cyclicity, incidence/containment/separation, segment intersection,
concurrency, parallelism, perpendicularity, tangency, and convexity.
**Restrict** selects an adjustable target separately from the condition's objects.
The Configuration wizard uses the same condition language.

## Numbers, equations, and traces

- [Sliders](language.md#sliders) provide adjustable numeric inputs.
- [Graph and arithmetic](language.md#arithmetic-and-graph-equations) draw lines/conics and calculate numbers.
- [Absolute value](language.md#absolute-values) and [trig/hyperbolic functions](language.md#trigonometric-and-hyperbolic-functions) supply numeric calculations.
- [Traces](language.md#traces) retain earlier displayed positions while moving.

Project, image, note, and wizard workflows are in the [user guide](user-guide.md).
Toolbar icons are bundled under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/);
see [source and credits](../public/icons/CREDITS.txt).
