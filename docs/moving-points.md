# Method of Moving Points

[Documentation map](../README.md#documentation-map) · [Wizard overview](user-guide.md#use-restrictions-and-wizards)

Choose an existing `Point(curve)` in **Wizards → Method of Moving Points** and
click **Compute**. **Use selected point** picks an eligible selection. The analysis
holds other independent inputs fixed without changing source, positions, solver
state, branch history, or undo history.

Driver degree defaults to 1 on a line/segment and 2 on a nondegenerate conic.
Higher degrees are positive integer multiples of that base, at most 10000.
Segments use the supporting projective line. A fixed conic has object degree 0,
regardless of its quadratic spatial equation.

Results are fixed degree 0, upper bounds **≤ d**, or **Unknown** with a reason.
Click a result to select it; fixed results start hidden, and canvas badges toggle
independently. Editing, dragging, or history navigation clears stale results.

## Mathematical basis and feasibility

Write homogeneous point coordinates `(X(t):Y(t):Z(t))`, cancel common polynomial
factors, and take the largest coordinate degree; lines use dual coordinates.
Joins/intersections have degree at most the sum of input degrees, with possible
cancellations. Degree measures algebraic dependence, not speed or the stored
angular parameter. See Chroman, Goel, and Mudgal,
[The Method of Animation (2019)](https://services.artofproblemsolving.com/download.php?id=YXR0YWNobWVudHMvOS80L2MxYTVkYmU5MGRlZWRjNGExYzhkYmQxOTU3NWNhYTU4OGYxMDhhLnBkZg==&rn=QW5pbWF0aW9uLnBkZg==).

The implementation propagates conservative construction bounds, using proven
incidence for supported cancellations, never sampled polynomial fits or current
coordinate coincidence. For example, joining two perpendicular feet on fixed
lines meeting on a driver's path recovers **≤ 3** for its Simson line at driver
degree 2. Unrecognized common factors may leave a loose bound. Results do not
prove a theorem or count verification cases; cancelled special cases need separate
treatment in a proof.

Moving-conic degree uses the homogeneous coefficient vector, following
Molnár-Szabó's [Moving conics in the Method of Moving Points](https://www.researchgate.net/publication/398054957_Moving_conics_in_the_Method_of_Moving_Points).
Supported constructors propagate bounds for those coefficients.

## Supported scope

Rules cover joins, line intersections, feet, parallel/perpendicular lines,
affine midpoints/centroids, perpendicular bisectors, circumcenters/orthocenters,
circles/five-point conics, polarity, fixed transformations, and rational numeric
coordinate expressions. Aliases/fixed indexing preserve analysis. An unsupported
construction can still be fixed if independent of the driver.

CP casts preserve structural degree bounds, and CP homogeneous constructors,
`Complex`, and `DistanceSquared` propagate rational bounds. A `Point` on a fixed
complex projective line or nondegenerate conic can be a driver even when its real
locus is empty. General branched centers and intersections still require a
supported rational rule; a complex result alone is not a degree proof.

General conic intersections/tangents, variable square roots, angle bisectors,
and operations without a rational rule are **Unknown**. Collections have no single
degree; extract an object. A stored point on a moving path/frame is unsupported
because its Cartesian parameterization need not be rational in the driver.
Degenerate/empty conics cannot be driver paths.

Half-degrees for square-root conjugate pairs require tracking their algebraic
structure, as in Molnár-Szabó's
[Polynomial moving points and lines on the plane and an olympiad geometry problem solving method](https://doi.org/10.13140/RG.2.2.19001.63844).
Assigning a half-degree to an arbitrary intersection branch would not implement
that theory; such branches remain unknown.

## Restrict policy

Every explicit `Restrict` target, alias, and downstream object is **Unknown**.
Paths depending on such targets are ineligible drivers, even when the restriction
currently fails. Unaffected constructions still receive results.

Numerical solving may change branches or preserve freedoms independently of
source dependency order. Freezing solved coordinates would analyze a different
construction. Support would require a proven parameter-domain restriction or
explicit rational replacement, not an inference from sampled motion.
