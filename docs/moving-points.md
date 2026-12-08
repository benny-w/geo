# Method of Moving Points

[README](../README.md) · [User guide](user-guide.md) · [Architecture](architecture.md)

Open **Wizards → Method of Moving Points**, choose an existing `Point(curve)`,
and click **Compute**. **Use selected point** chooses an eligible selected point.
The analysis holds other independent inputs fixed and assigns the chosen point
a projective animation parameter. It does not move the drawing, run the solver,
or change source, stored point parameters, branch history, or undo history.

The default animation degree is 1 on a line or segment and 2 on a nondegenerate
conic. Higher degrees must be positive integer multiples of that base, up to
10000. Segments use their supporting projective line. A conic is fixed with
degree 0 as an object even though its spatial equation is quadratic.

Results show the driver degree, fixed degree 0, construction bounds **≤ d**, or
**Unknown** with a reason. Click a result to select its object. Fixed objects are
hidden initially; canvas badges can be toggled independently. Editing, dragging,
or undoing a construction clears results. Recompute after such changes.

## Mathematical basis and feasibility

For a moving point, write homogeneous coordinates as
`(X(t) : Y(t) : Z(t))`, remove common polynomial factors, then take the largest
coordinate degree. Lines use the same definition in dual coordinates. Joining
points and intersecting lines gives degree at most the sum of input degrees;
coincidences can cancel factors. Degree measures algebraic dependence, rather
than speed or the app's stored angular parameter. These definitions and the
proof method are in Chroman, Goel, and Mudgal's
[The Method of Animation (2019)](https://services.artofproblemsolving.com/download.php?id=YXR0YWNobWVudHMvOS80L2MxYTVkYmU5MGRlZWRjNGExYzhkYmQxOTU3NWNhYTU4OGYxMDhhLnBkZg==&rn=QW5pbWF0aW9uLnBkZg==).

The implementation follows construction rules with conservative upper bounds.
It uses the evaluator's proven incidence for supported cancellations, including
a driver joined to a fixed point on its path and the join of two perpendicular
feet whose fixed lines meet at a known point of the driver's path. The latter
recovers **≤ 3** for a Simson line when its driver has degree 2. Coordinate
coincidences in the current drawing alone cannot justify a cancellation.

This makes useful analysis feasible without a computer algebra system. It does
not compute every common factor, so a bound may be larger than the actual
degree. The analyzer never estimates degrees from sampled positions or a
floating-point polynomial fit. The wizard does not prove a theorem or count
special cases. Cases used to cancel factors need separate treatment in a proof;
the handout cautions against counting them again as ordinary verification cases.

For moving conics, degree refers to their homogeneous coefficient vector, as
developed in Molnár-Szabó's
[Moving conics in the Method of Moving Points](https://www.researchgate.net/publication/398054957_Moving_conics_in_the_Method_of_Moving_Points).
The implementation bounds these coefficients for supported circle and conic
constructors. A fixed conic therefore receives degree 0.

## Supported scope

Supported rules include point joins, line intersections, perpendicular feet,
parallel/perpendicular lines, affine midpoints and centroids, perpendicular
bisectors, circumcenters and orthocenters, circles and five-point conics, polarity,
fixed transformations, and rational numeric coordinate expressions. Aliases and
fixed list indexing preserve supported analysis. Independent objects can be
fixed even when their construction would be unsupported if it moved.

General conic intersections, general tangent branches, variable square roots,
angle bisectors, and other operations without a supported rational rule receive
**Unknown**. Collections have no single projective degree; extract their points
or curves to inspect them. A stored point on a moving curve or moving construction
frame is also unsupported:
its Cartesian parameterization need not be rational in the chosen driver.
Degenerate or empty conics cannot be chosen as driver paths.

The screenshot's half-degree option is deliberately absent. Molnár-Szabó's
[Polynomial moving points and lines on the plane and an olympiad geometry problem solving method](https://doi.org/10.13140/RG.2.2.19001.63844)
extends the theory to square-root conjugate pairs. That requires tracking the
pair's algebraic structure; assigning a half-degree to an arbitrary selected
intersection branch would not implement that theory. Such branches remain
unknown here.

## Restrict policy

Every explicit `Restrict()` target, its aliases, and its downstream objects are
**Unknown**. A point whose path depends on any such target is ineligible as a
driver. Unaffected constructions still receive results. This policy also uses
declared targets when a restriction currently fails, so temporary solver failures
cannot make a controlled point appear fixed.

The numerical solver can move targets against source dependency order, switch
solution branches, or preserve several degrees of freedom. Holding their current
coordinates fixed would analyze a different construction. This version therefore
excludes them rather than inferring a polynomial motion from a successful solve.
Potential future support would require proving that a restriction only trims a
known parameter domain, or replacing a target's numerical solve with an explicit
supported rational construction. Neither is inferred from sampled motion.
