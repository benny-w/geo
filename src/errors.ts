/*
 * Centralizes diagnostic wording and Error construction.
 * createError() carries diagnostic kinds; errorDiagnostic() retains kind and message;
 * errorMessage() extracts wording with a fallback; diagnosticLabel() names the kind.
 * The errors factories report these conditions:
 * finiteNumber(), nonnegativeSquareRoot(), divisionByZero(): undefined arithmetic.
 * unknownOperator(): unsupported operator; nonfiniteFormat(): invalid display value.
 * invalidGraphEquation(): unusable equation; undefinedVariable(): missing name.
 * canvasUnavailable(): missing Canvas context.
 * unterminatedString(), invalidStringEscape(), unexpectedCharacter(): token errors.
 * failedDefinition(), reservedName(), duplicateDefinition(): invalid definitions.
 * pointRequired(), unknownCoordinate(): invalid coordinate access.
 * listRequired(), listIndexInteger(), listIndexBounds(): invalid list indexing.
 * intersectionArguments(), intersectArguments(), infiniteIntersections(): invalid or infinite intersections.
 * tangentListArguments(), tangentArguments(): invalid tangent inputs or index type.
 * infiniteTangents(): coincident proper conics with infinitely many tangents.
 * circleTangentArguments(): invalid circle tangent inputs or index type.
 * polarArguments(), polarLineUndefined(), poleUndefined(): invalid or nonfinite polarity.
 * stringOutsideGraph(): misplaced string; pointArguments(): invalid Point arguments.
 * sliderArguments(), sliderBounds(), sliderIncrement(): invalid Slider arguments.
 * emptyPointCurve(): a point constraint has no real positions.
 * pointParameterUndefined(): a saved curve parameter has no finite position.
 * lineArguments(): invalid Line arguments; coincidentLinePoints(): identical points.
 * segmentArguments(), coincidentSegmentPoints(): invalid segment arguments/endpoints.
 * regionArguments(), polygonArguments(): fewer than three points or invalid inputs.
 * polygonEndpoints(), polygonAssignment(), polygonNames(): invalid polygon edges or bindings.
 * midpointArguments(): invalid Midpoint arguments.
 * triangleCenterArguments(), unsupportedTriangleCenter(), triangleCenterUndefined():
 * invalid triangle-center inputs, unsupported ETC index, or undefined center.
 * excenterArguments(), excenterVertex(): invalid excenter/excircle inputs or nonvertex selector.
 * excircleTriangle(): degenerate triangle for an excircle.
 * isogonalArguments(), isogonalUndefined(): invalid inputs or no unique finite conjugate.
 * reflectionArguments(): unsupported reflected object or mirror.
 * pointLineArguments(), bisectorArguments(), angleArms():
 * invalid line constructions and degenerate bisectors.
 * circumcircleArguments(): invalid three-point circumcircle arguments.
 * circleArguments(): invalid Circle arguments; coincidentCirclePoints(): repeated points.
 * circleRadius(): negative circle radius.
 * radicalAxisArguments(), radicalCenterArguments(): invalid circle or point inputs.
 * radicalAxisUndefined(), radicalCenterUndefined(): nonunique or nonfinite radical outputs.
 * incircleArguments(), incircleTriangle(): invalid incircle inputs or degenerate triangle.
 * conicArguments(), ambiguousConicPoints(): invalid or ambiguous five-point conics.
 * squareRootArguments(): invalid sqrt arguments; unknownFunction(): unknown call.
 * graphArguments(): invalid Graph arguments; numericValueRequired(): wrong value type.
 * coordinateEnvironmentRequired(): missing point-coordinate resolver.
 * unknownNumericFunction(): unsupported equation function.
 * coordinateSquareRoot(), graphArithmeticRequired(): unsupported equation expressions.
 * coordinateDivisor(), coordinatePower(), graphDegree(): polynomial restrictions.
 * expectedExpression(), expectedToken(), unexpectedToken(), expectedCoordinateName():
 * parser diagnostics with source columns.
 */
// Keep error wording and construction here; callers own validation and row handling.
export type ErrorKind = 'syntax' | 'value'
export interface Diagnostic { kind: ErrorKind; message: string }

class DiagnosticError extends Error {
  readonly kind: ErrorKind

  constructor(message: string, kind: ErrorKind) {
    super(message)
    this.kind = kind
    this.name = kind === 'syntax' ? 'SyntaxError' : 'ValueError'
  }
}

export function createError(message: string, kind: ErrorKind = 'value'): Error {
  return new DiagnosticError(message, kind)
}

export class UndefinedVariableError extends DiagnosticError {
  readonly variable: string
  constructor(variable: string) {
    super(`Undefined variable '${variable}'.`, 'value')
    this.variable = variable
  }
}

export function errorDiagnostic(error: unknown): Diagnostic {
  return { kind: error instanceof DiagnosticError ? error.kind : 'value', message: errorMessage(error) }
}

export function diagnosticLabel(diagnostic: Diagnostic): string {
  return `${diagnostic.kind === 'syntax' ? 'Syntax' : 'Value'} error: ${diagnostic.message}`
}

export const errors = {
  geometryArguments: (name: string, expected: string) => createError(`${name}() expects ${expected}.`),
  geometryUndefined: (name: string) => createError(`${name}() has no finite value for these objects.`),
  regularPolygonInputs: (name: string) => createError(`${name}() requires distinct points, an integer side count from 3 to 1000, and direction 1 (counterclockwise) or -1 (clockwise).`),
  polygonIndex: (name: string) => createError(`${name}() requires a one-based vertex or side index within the boundary.`),
  straightBoundary: (name: string) => createError(`${name}() requires a polygonal boundary with straight sides.`),
  radiusArguments: () => createError('Radius() expects one conic.'),
  radiusUndefined: () => createError('Radius() requires a real circle.'),
  triangleRadiusArguments: (name: string) => createError(`${name}() expects three points or a triangle polygon or region.`),
  triangleRadiusUndefined: (name: string) => createError(`${name}() requires a nondegenerate triangle and a finite radius.`),
  restrictArguments: () => createError('Restrict() expects a named editable point and a condition.'),
  restrictionLocusUndefined: () => createError('Restrict() could not find a valid point.'),
  restrictTopLevel: () => createError('Restrict() must be a standalone command.'),
  restrictAssignment: () => createError('Restrict() does not return a value and cannot be assigned.', 'syntax'),
  restrictionCondition: () => createError('Restrict() requires a comparison or geometric condition.'),
  conditionConjunction: () => createError("Operator '&&' expects two conditions."),
  conditionNegation: () => createError("Operator '!' expects a condition."),
  restrictionUndefined: () => createError('Restrict() has no valid position on the curve.'),
  restrictionSystemUndefined: () => createError('Restrict() could not find a joint solution.'),
  restrictionSystemLimit: () => createError('Interacting restrictions support at most 8 editable points and 64 conditions.'),
  conditionArguments: (name: string, arguments_: string) => createError(`${name}() expects ${arguments_}.`),
  conditionUndefined: (name: string) => createError(`${name}() is undefined for these objects.`),
  finiteNumber: () => createError('Undefined.'),
  nonnegativeSquareRoot: () => createError('Undefined.'),
  divisionByZero: () => createError('Undefined.'),
  unknownOperator: (operator: string) => createError(`Unknown operator '${operator}'.`),
  nonfiniteFormat: () => createError('Cannot format a nonfinite number.'),
  invalidGraphEquation: () => createError('Unable to graph.'),
  undefinedVariable: (name: string) => new UndefinedVariableError(name),
  canvasUnavailable: () => createError('Canvas 2D is unavailable'),
  unterminatedString: (column: number) => createError(`Unterminated string at column ${column}.`, 'syntax'),
  invalidStringEscape: (column: number) => createError(`Invalid string escape at column ${column}.`, 'syntax'),
  unexpectedCharacter: (character: string, column: number) => createError(`Unexpected character '${character}' at column ${column}.`, 'syntax'),
  failedDefinition: (name: string) => createError(`Variable '${name}' is unavailable because its definition failed.`),
  reservedName: (name: string) => createError(`'${name}' is reserved.`, 'syntax'),
  duplicateDefinition: (name: string) => createError(`Variable '${name}' is defined more than once.`, 'syntax'),
  pointRequired: () => createError('Coordinate access requires a point.'),
  listRequired: () => createError('Indexing requires a list or polygon.'),
  listIndexInteger: () => createError('List indices must be integers.'),
  listIndexBounds: () => createError('List index is out of range.'),
  apolloniusArguments: (list: boolean) => createError(`${list ? 'ApolloniusList' : 'Apollonius'}() expects three points, infinite lines, or circles${list ? '.' : ', and an optional integer index.'}`),
  infiniteApollonius: () => createError('Infinitely many Apollonius circles.'),
  intersectionArguments: () => createError('IntersectList() expects two curve arguments.'),
  intersectArguments: () => createError('Intersect() expects two curves, an optional integer index, and an optional fourth condition.'),
  intersectCondition: () => createError('Intersect() requires a comparison or geometric condition as its fourth argument.'),
  tangentListArguments: () => createError('TangentList() expects a point and a curve, or two conics.'),
  tangentArguments: () => createError('Tangent() expects a point and a curve, or two conics, and an optional integer index.'),
  infiniteTangents: () => createError('Conics have infinitely many common tangents.'),
  circleTangentArguments: (name: string, indexed: boolean) => createError(
    `${name}() expects two circles${indexed ? ' and an optional integer index' : ''}.`),
  polarArguments: () => createError('Polar() expects a point or line and a conic.'),
  polarLineUndefined: () => createError('Polar() has no unique finite polar line.'),
  poleUndefined: () => createError('Polar() has no unique finite pole.'),
  infiniteIntersections: () => createError('Curves intersect at infinitely many points.'),
  unknownCoordinate: (name: string) => createError(`Unknown point coordinate '${name}'.`),
  stringOutsideGraph: () => createError('Strings are allowed only as the argument to Graph().'),
  pointArguments: () => createError('Point() expects no arguments or one curve argument.'),
  traceArguments: () => createError('Trace() expects one geometric object.'),
  sliderArguments: () => createError('Slider() expects two or three numeric arguments.'),
  sliderBounds: () => createError('Slider() requires Min < Max with a finite range.'),
  sliderIncrement: () => createError('Slider() requires a positive finite increment large enough to change its values.'),
  emptyPointCurve: () => createError('Point() requires a curve with real points.'),
  pointParameterUndefined: () => createError('Point() has no finite position at its saved parameter.'),
  lineArguments: () => createError('Line() expects two points or a point and a line, ray, or segment.'),
  coincidentLinePoints: () => createError('Line() requires two distinct points.'),
  segmentArguments: () => createError('Segment() expects two point arguments.'),
  rayArguments: () => createError('Ray() expects two point arguments.'),
  regionArguments: () => createError('Region() expects at least three point arguments.'),
  polygonQueryArguments: (name: string) => createError(`${name}() expects a polygon or region, at least three points, or a list of at least three points.`),
  polygonArguments: () => createError('Polygon() expects at least three point arguments.'),
  triangleArguments: () => createError('Triangle() expects exactly three point arguments.'),
  brocardPointArguments: () => createError('BrocardPoint() expects three points or a triangle polygon or region, optionally followed by index 1 or 2.'),
  polygonEndpoints: (name = 'Polygon') => createError(`${name}() requires distinct consecutive vertices, including the closing edge.`),
  polygonAssignment: () => createError('Multiple assignment requires a Polygon value.'),
  polygonNames: (count: number) => createError(`Polygon assignment expects ${count} edge names followed by one region name.`),
  coincidentSegmentPoints: () => createError('Segment() requires two distinct points.'),
  coincidentRayPoints: () => createError('Ray() requires two distinct points.'),
  focalConicArguments: (name: string) => createError(`${name}() expects two focus points and a point on the conic.`),
  focusListArguments: () => createError('FocusList() expects one conic argument.'),
  focusArguments: () => createError('Focus() expects a conic and an optional integer index.'),
  focalConicUndefined: (name: string) => createError(`${name}() inputs do not determine a nondegenerate conic.`),
  parabolaArguments: () => createError('Parabola() expects a focus point and a directrix line, ray, or segment.'),
  parabolaUndefined: () => createError('Parabola() requires a focus outside its directrix.'),
  similitudeCenterArguments: (name: string) => createError(`${name}() expects two real circle arguments.`),
  similitudeCenterUndefined: (name: string) => createError(`${name}() has no unique finite center.`),
  distanceArguments: () => createError('Distance() expects a point and a geometric path, or two infinite lines.'),
  distanceUndefined: () => createError('Distance() has no finite distance for these objects.'),
  centerArguments: () => createError('Center() expects two points, one segment, one conic, or one polygon or region.'),
  centerUndefined: () => createError('Center() has no unique finite center.'),
  midpointArguments: () => createError('Midpoint() expects two points or one arc.'),
  arcMidpointArguments: (name: string) => createError(`${name}() expects one arc or three point arguments.`),
  triangleCenterArguments: (name: string, numbered: boolean) => createError(
    `${name}() expects three points or a triangle polygon or region${numbered ? ', followed by a positive integer' : ''}.`),
  unsupportedTriangleCenter: (index: number) => createError(`Triangle center X(${index}) is not supported.`),
  triangleCenterUndefined: (name: string) => createError(`${name}() requires a nondegenerate triangle and a unique finite center.`),
  identifyCenterArguments: () => createError('IdentifyCenter() expects a point followed by three points or a triangle polygon or region.'),
  identifyCenterNoMatch: () => createError('IdentifyCenter() found no supported center that survives the trials.'),
  identifyCenterTrials: () => createError('IdentifyCenter() could not obtain enough distinct valid trials within the constraints.'),
  identifyCenterContext: () => createError('IdentifyCenter() requires an independent document construction to test.'),
  excenterArguments: (name: string) => createError(`${name}() expects three points or a triangle polygon or region followed by a vertex point.`),
  excenterVertex: (name: string) => createError(`${name}() requires the point to be a vertex of the triangle.`),
  isogonalArguments: () => createError('IsogonalConjugate() expects a point followed by at least three vertices, or a polygon or region.'),
  isogonalUndefined: () => createError('IsogonalConjugate() has no unique finite conjugate for this polygon.'),
  reflectionArguments: () => createError('Reflect() expects a point or curve and a point, line, ray, or segment.'),
  pointLineArguments: (name: string) => createError(`${name}() expects a point and a line, ray, or segment.`),
  footArguments: () => createError('Foot() expects a point and a line, ray, or segment, or three points.'),
  bisectorArguments: (name: string, count: string) => createError(`${name}() expects ${count} point arguments.`),
  angleArms: (name = 'AngleBisector') => createError(`${name}() requires A and C to differ from B.`),
  angleArguments: (name = 'Angle') => createError(`${name}() expects two lines, rays, or segments, or three points.`),
  anglePoints: (name = 'Angle') => createError(`${name}() requires A and C to differ from B and finite arms.`),
  angleVertex: (name = 'Angle') => createError(`${name}() requires supporting lines with a finite common vertex.`),
  circumcircleArguments: () => createError('Circumcircle() expects three points.'),
  circleArguments: () => createError('Circle() expects a point and a radius, two points, or three points.'),
  circleRadius: () => createError('Circle() requires a nonnegative radius.'),
  arcArguments: (name: string) => createError(`${name}() expects three point arguments.`),
  arcPoints: (name: string) => createError(`${name}() requires three distinct noncollinear points.`),
  radicalAxisArguments: () => createError('RadicalAxis() expects two circle or point arguments.'),
  radicalCenterArguments: () => createError('RadicalCenter() expects three circle or point arguments.'),
  radicalAxisUndefined: () => createError('RadicalAxis() has no unique finite radical axis.'),
  radicalCenterUndefined: () => createError('RadicalCenter() has no unique finite radical center.'),
  incircleArguments: () => createError('Incircle() expects three points or a triangle polygon or region.'),
  incircleTriangle: () => createError('Incircle() requires a nondegenerate triangle.'),
  excircleTriangle: () => createError('Excircle() requires a nondegenerate triangle and a unique finite excenter.'),
  coincidentCirclePoints: () => createError('Circle() requires three distinct points.'),
  conicArguments: () => createError('Conic() expects five point arguments.'),
  ambiguousConicPoints: () => createError('Conic() requires five points that determine a unique conic.'),
  squareRootArguments: () => createError('sqrt() expects one numeric argument.'),
  numericFunctionArguments: (name: string) => createError(`${name}() expects one numeric argument.`),
  numericFunctionUndefined: (name: string) => createError(`${name}() has no finite real value for this argument.`),
  unknownFunction: (name: string) => createError(`Unknown function '${name}'.`),
  graphArguments: () => createError('Graph() expects one quoted equation.'),
  numericValueRequired: (kind: string) => createError(`Arithmetic requires real numbers; received a ${kind}.`),
  pointArithmeticArguments: (operator: string) => createError(`Operator '${operator}' expects two points for addition/subtraction, or a point and a real scalar for scaling.`),
  rotateArguments: () => createError('Rotate() expects a geometric object, an angle in degrees, and a center point.'),
  translateArguments: () => createError('Translate() expects a geometric object and a point vector.'),
  coordinateEnvironmentRequired: () => createError('Point coordinates require a program environment.'),
  unknownNumericFunction: (name: string) => createError(`Unknown numeric function '${name}'.`),
  coordinateSquareRoot: () => createError('sqrt() in graph equations requires an argument independent of x and y.'),
  graphArithmeticRequired: () => createError('Graph equations may contain only arithmetic and numeric variables.'),
  coordinateDivisor: () => createError('Cannot divide by an expression containing x or y.'),
  coordinatePower: () => createError('Powers of coordinate expressions must be 0, 1, or 2.'),
  graphDegree: () => createError('Graph supports only lines and quadratic curves.'),
  expectedExpression: (column: number) => createError(`Expected an expression at column ${column}.`, 'syntax'),
  expectedToken: (token: string, column: number) => createError(`Expected '${token}' at column ${column}.`, 'syntax'),
  unexpectedToken: (token: string, column: number) => createError(`Unexpected token '${token}' at column ${column}.`, 'syntax'),
  expectedCoordinateName: (column: number) => createError(`Expected a coordinate name at column ${column}.`, 'syntax'),
  expectedAssignmentName: (column: number) => createError(`Expected a variable name at column ${column}.`, 'syntax'),
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not evaluate this line.'
}
