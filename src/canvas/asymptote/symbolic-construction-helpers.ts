/* Asymptote helpers for polygon, angle, and triangle constructions. */
type Require = (helper: string) => string
export type HelperWriter = (name: string, require: Require) => string

export const constructionHelpers: Readonly<Record<string, HelperWriter>> = {
  GeoAngle: name => `struct ${name} {
  pair vertex;
  real start, sweep;
  bool directed;
}`,
  geoAngle: (name, require) => `${require('GeoAngle')} ${name}(pair vertex, pair first, pair second, bool directed) {
  ${require('GeoAngle')} a = new ${require('GeoAngle')};
  a.vertex = vertex;
  a.start = atan2(first.y, first.x);
  real determinant = first.x*second.y-first.y*second.x;
  a.sweep = atan2(determinant == 0 ? 0 : determinant, dot(first,second));
  a.directed = directed;
  if (directed) a.sweep -= pi*floor(a.sweep/pi);
  return a;
}`,
  geoLineAngle: (name, require) => `${require('GeoAngle')} ${name}(${require('GeoCurve')} a, ${require('GeoCurve')} b, bool directed) {
  pair u = a.direction, v = b.direction, d = b.origin-a.origin;
  real determinant = u.x*v.y-u.y*v.x;
  pair vertex = determinant == 0 ? b.origin : a.origin+u*(d.x*v.y-d.y*v.x)/determinant;
  return ${require('geoAngle')}(vertex, -u, v, directed);
}`,
  geoTransformAngle: (name, require) => `${require('GeoAngle')} ${name}(transform t, ${require('GeoAngle')} a) {
  pair vertex = t*a.vertex;
  return ${require('geoAngle')}(vertex, t*(a.vertex+expi(a.start))-vertex,
    t*(a.vertex+expi(a.start+a.sweep))-vertex, a.directed);
}`,
  geoTransformRegion: name => `pair[] ${name}(transform t, pair[] vertices) {
  pair[] result;
  for (pair p : vertices) result.push(t*p);
  return result;
}`,
  geoRegularPolygon: name => `pair[] ${name}(pair a, pair b, int sides, real orientation, bool byCenter) {
  real step = orientation*2pi/sides;
  pair delta = b-a;
  pair offset = byCenter ? delta : (0.5, 0.5/tan(step/2))*delta;
  pair[] result;
  for (int i = 0; i < sides; ++i) {
    if (byCenter) result.push(i == 0 ? b : a+offset*expi(i*step));
    else result.push(i == 0 ? a : i == 1 ? b : a+offset*(1-expi(i*step)));
  }
  return result;
}`,
  geoSide: (name, require) => `${require('GeoCurve')} ${name}(pair[] vertices, int i) {
  pair a = vertices[i], b = vertices[(i+1)%vertices.length];
  return ${require('geoLine')}(a,b-a,1);
}`,
  geoSignedArea: name => `real ${name}(pair[] vertices) {
  real twiceArea = 0;
  for (int i = 1; i+1 < vertices.length; ++i) {
    pair u = vertices[i]-vertices[0], v = vertices[i+1]-vertices[0];
    twiceArea += u.x*v.y-u.y*v.x;
  }
  return twiceArea/2;
}`,
  geoPerimeter: name => `real ${name}(pair[] vertices) {
  real total = 0;
  for (int i = 0; i < vertices.length; ++i)
    total += length(vertices[i]-vertices[(i+1)%vertices.length]);
  return total;
}`,
  geoRegionCenter: name => `pair ${name}(pair[] vertices) {
  pair center = (0,0);
  real weight = 0;
  for (int i = 1; i+1 < vertices.length; ++i) {
    pair u = vertices[i]-vertices[0], v = vertices[i+1]-vertices[0];
    real area = u.x*v.y-u.y*v.x;
    center += area*(u+v);
    weight += area;
  }
  return vertices[0]+center/(3*weight);
}`,
  geoInteriorAngles: (name, require) => `real[] ${name}(pair[] vertices) {
  real[] angles;
  bool ccw = ${require('geoSignedArea')}(vertices) > 0;
  int n = vertices.length;
  for (int i = 0; i < n; ++i) {
    pair u = vertices[(i+1)%n]-vertices[i], v = vertices[(i+n-1)%n]-vertices[i];
    real theta = atan2(u.x*v.y-u.y*v.x,dot(u,v))*(ccw ? 1 : -1);
    angles.push((theta < 0 ? theta+2pi : theta)*180/pi);
  }
  return angles;
}`,
  geoDistanceToBoundary: name => `real ${name}(pair p, pair[] vertices) {
  real distance = inf;
  for (int i = 0; i < vertices.length; ++i) {
    pair a = vertices[i], v = vertices[(i+1)%vertices.length]-a;
    real d = dot(v,v);
    real t = d == 0 ? 0 : min(1,max(0,dot(p-a,v)/d));
    distance = min(distance,length(p-a-t*v));
  }
  return distance;
}`,
  geoAffineRatio: name => `real ${name}(pair a,pair b,pair c) {
  return dot(c-a,b-a)/dot(b-a,b-a);
}`,
  geoCrossRatio: (name, require) => `real ${name}(pair a,pair b,pair c,pair d) {
  real u = ${require('geoAffineRatio')}(a,b,c), v = ${require('geoAffineRatio')}(a,b,d);
  return u*(v-1)/((u-1)*v);
}`,
  geoHarmonic: (name, require) => `pair ${name}(pair a,pair b,pair c) {
  real t = ${require('geoAffineRatio')}(a,b,c);
  return a+t/(2t-1)*(b-a);
}`,
  geoIncenter: name => `pair ${name}(pair a,pair b,pair c, bool external=false) {
  real x = length(b-c)*(external ? -1 : 1), y = length(c-a), z = length(a-b);
  return a+(y*(b-a)+z*(c-a))/(x+y+z);
}`,
  geoCircumcenter: name => `pair ${name}(pair a,pair b,pair c) {
  pair u = b-a, v = c-a;
  real determinant = u.x*v.y-u.y*v.x;
  return a+(dot(v,v)*(0,1)*u-dot(u,u)*(0,1)*v)/(2determinant);
}`,
  geoBrocard: name => `pair ${name}(pair a,pair b,pair c,int index) {
  real x = dot(b-c,b-c), y = dot(c-a,c-a), z = dot(a-b,a-b);
  real wa = index == 1 ? x*z : x*y;
  real wb = index == 1 ? x*y : y*z;
  real wc = index == 1 ? y*z : x*z;
  return (wa*a+wb*b+wc*c)/(wa+wb+wc);
}`,
  geoInradius: name => `real ${name}(pair a,pair b,pair c) {
  pair u = b-a, v = c-a;
  return abs(u.x*v.y-u.y*v.x)/(length(u)+length(v)+length(c-b));
}`,
  geoExradius: name => `real ${name}(pair a,pair b,pair c) {
  pair u = b-a, v = c-a;
  return abs(u.x*v.y-u.y*v.x)/(length(u)+length(v)-length(c-b));
}`,
  geoFermat: (name, require) => `pair ${name}(pair a,pair b,pair c) {
  pair[] vertices = {a,b,c};
  for (int i = 0; i < 3; ++i) {
    pair u = vertices[(i+1)%3]-vertices[i], v = vertices[(i+2)%3]-vertices[i];
    if (dot(u,v) <= (-0.5+128realEpsilon)*length(u)*length(v)) return vertices[i];
  }
  return ${require('geoTriangleCenter')}(a,b,c,13);
}`,
  geoArcLength: (name, require) => `real ${name}(${require('GeoCurve')} a) { return abs(a.arcSweep)*a.l; }`,
  geoCentroid: name => `pair ${name}(pair a,pair b,pair c) { return a+((b-a)+(c-a))/3; }`,
  geoCircumradius: (name, require) => `real ${name}(pair a,pair b,pair c) {
  return length(a-${require('geoCircumcenter')}(a,b,c));
}`,
  geoLineDistance: (name, require) => `real ${name}(${require('GeoCurve')} a, ${require('GeoCurve')} b) {
  if (abs(${require('geoCross')}(unit(a.direction),unit(b.direction))) > 128realEpsilon) return 0;
  return length(b.origin-${require('geoProjection')}(b.origin,a));
}`,
  geoConcurrent: (name, require) => `bool ${name}(${require('GeoCurve')} a, ${require('GeoCurve')} b, ${require('GeoCurve')} c) {
  pair[] intersections = ${require('geoIntersections')}(a,b);
  return intersections.length > 0 && length(intersections[0]-${require('geoProjection')}(intersections[0],c)) <= 1e-9;
}`,
  geoIsTangent: (name, require) => `bool ${name}(${require('GeoCurve')} a, ${require('GeoCurve')} b) {
  for (pair contact : ${require('geoIntersections')}(a,b)) {
    pair u = ${require('geoGradient')}(a.q,contact), v = ${require('geoGradient')}(b.q,contact);
    if (abs(${require('geoCross')}(unit(u),unit(v))) <= 1e-8) return true;
  }
  return false;
}`,
  geoDistinct: name => `bool ${name}(pair[] points, real tolerance) {
  for (int i = 0; i < points.length; ++i)
    for (int j = i+1; j < points.length; ++j)
      if (length(points[i]-points[j]) <= tolerance) return false;
  return true;
}`,
  geoConvex: (name, require) => `bool ${name}(pair[] p) {
  int n = p.length;
  real orientation = 0;
  for (int i = 0; i < n; ++i) {
    real z = ${require('geoCross')}(p[(i+1)%n]-p[i], p[(i+2)%n]-p[(i+1)%n]);
    if (z == 0) continue;
    if (z*orientation < 0) return false;
    orientation = z;
  }
  return orientation != 0;
}`,
  geoContainsRegion: (name, require) => `bool ${name}(pair p, pair[] vertices) {
  if (${require('geoDistanceToBoundary')}(p,vertices) <= 1e-9) return true;
  bool inside = false;
  for (int i = 0; i < vertices.length; ++i) {
    pair a = vertices[i], b = vertices[(i+1)%vertices.length];
    if ((a.y > p.y) != (b.y > p.y) && p.x < a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y)) inside = !inside;
  }
  return inside;
}`,
  geoIsogonal: (name, require) => `pair ${name}(pair p,pair[] vertices) {
  pair[] origins, directions;
  int n = vertices.length;
  for (int i = 0; i < n; ++i) {
    pair o = vertices[i];
    if (p == o) continue;
    pair u = ${require('geoBisector')}(vertices[(i+n-1)%n],o,vertices[(i+1)%n]).direction;
    origins.push(o); directions.push(unit(reflect(o,o+u)*p-o));
  }
  pair a = origins[0], u = directions[0];
  real maximum = 0, coordinate = 0;
  for (int i = 1; i < origins.length; ++i) {
    real determinant = ${require('geoCross')}(u,directions[i]);
    if (abs(determinant) > maximum) {
      maximum = abs(determinant);
      coordinate = ${require('geoCross')}(origins[i]-a,directions[i])/determinant;
    }
  }
  return a+coordinate*u;
}`,
  geoSimilitude: (name, require) => `pair ${name}(${require('GeoCurve')} a,${require('GeoCurve')} b,bool internal) {
  real x = ${require('geoRadius')}(a), y = ${require('geoRadius')}(b)*(internal ? -1 : 1);
  return (${require('geoCenter')}(b)*x-${require('geoCenter')}(a)*y)/(x-y);
}`,
}
