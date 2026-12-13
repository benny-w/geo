/* Asymptote construction routines shared by symbolic definitions and drawing. */
const curve = `
// A curve stores both its equation and its editable parameter frame.
struct GeoCurve {
  real[] q;
  int kind = 6; // line, ellipse, parabola, hyperbola, parallel, crossing, empty
  int bound; // full line, segment, ray
  pair origin, direction, focus, u, v, center, axis, offset;
  real l, eccentricity, rx, ry, arcStart, arcSweep, curvature;
  real oneMinusE = 1;
  GeoCurve imageSource;
  pair inversionCenter;
  real inversionPower;
}

GeoCurve geoLine(pair origin, pair direction, int bound=0) {
  GeoCurve result;
  pair normal = (direction.y, -direction.x);
  result.q = new real[] {0, 0, 0, normal.x, normal.y, -dot(normal, origin)};
  result.kind = 0;
  result.origin = origin;
  result.direction = direction;
  result.bound = bound;
  return result;
}

real geoCross(pair a, pair b) { return a.x*b.y-a.y*b.x; }
pair geoPerp(pair p) { return (-p.y,p.x); }

real geoEval(real[] q, pair p) {
  return (q[0]*p.x + q[1]*p.y + q[3])*p.x + (q[2]*p.y + q[4])*p.y + q[5];
}

pair geoGradient(real[] q, pair p) {
  return (2*q[0]*p.x + q[1]*p.y + q[3], q[1]*p.x + 2*q[2]*p.y + q[4]);
}

GeoCurve geoLineEquation(real a, real b, real c) {
  pair n = (a,b);
  real norm = length(n)*(a < 0 || a == 0 && b < 0 ? -1 : 1);
  return geoLine(-c/norm*(n/norm), geoPerp(n/norm));
}

GeoCurve geoNormalLine(pair origin, pair normal) {
  return geoLine(origin, geoPerp(unit(normal)));
}

pair geoProjection(pair p, GeoCurve line) {
  return projection(line.origin, line.origin+line.direction)*p;
}

GeoCurve geoBisector(pair a, pair vertex, pair b, bool external=false) {
  pair u = unit(a-vertex), v = unit(b-vertex);
  pair bisector = dot(u,v) < 0 ? (geoCross(u,v) < 0 ? -1 : 1)*geoPerp(unit(u-v)) : unit(u+v);
  return geoLine(vertex, external ? geoPerp(bisector) : bisector);
}
`

const conic = `
real[] geoTranslateQuadratic(real a, real b, real c, pair center, real constant, pair linear=(0,0)) {
  pair gradient = geoGradient(new real[] {a,b,c,0,0,0},center);
  return new real[] {a,b,c,linear.x-gradient.x,linear.y-gradient.y,
      constant+dot(gradient/2-linear,center)};
}

void geoCenteredFrame(GeoCurve curve, pair first, pair second, bool hyperbola=false) {
  real a = length(first), b = length(second);
  if (!hyperbola && b>a) {
    pair tmp = first; first = second; second = tmp;
    real size = a; a = b; b = size;
  }
  curve.u = a == 0 ? (1,0) : first/a;
  curve.v = b == 0 ? (0,1) : second/b;
  real ratio = a == 0 ? 1 : b/a;
  curve.eccentricity = hyperbola ? length((1,ratio)) : sqrt(max(0,(1-ratio)*(1+ratio)));
  curve.oneMinusE = (hyperbola ? -1 : 1)*ratio^2/(1+curve.eccentricity);
  curve.focus = curve.center + (hyperbola ? -1 : 1)*a*curve.eccentricity*curve.u;
  curve.l = b*ratio;
}

void geoParabolicFrame(GeoCurve curve, pair vertex, pair tangent, pair quadratic) {
  real k = length(quadratic);
  curve.kind = 2;
  curve.center = vertex;
  curve.axis = tangent;
  curve.curvature = dot(quadratic,geoPerp(tangent));
  curve.u = -quadratic/k;
  curve.v = tangent;
  curve.focus = vertex-curve.u/(4*k);
  curve.l = 1/(2*k);
  curve.eccentricity = 1;
  curve.oneMinusE = 0;
}

GeoCurve geoImplicit(real[] q) {
  if (q[0] == 0 && q[1] == 0 && q[2] == 0 && (q[3] != 0 || q[4] != 0))
    return geoLineEquation(q[3],q[4],q[5]);
  GeoCurve curve;
  curve.q = q;
  real sign = (q[0] != 0 ? q[0] : q[1] != 0 ? q[1] : q[2]) < 0 ? -1 : 1;
  real a = sign*q[0], b = sign*q[1], c = sign*q[2];
  if (a == 0 && b == 0 && c == 0) return curve;
  real spread = length((a-c,b));
  real first = (a+c+spread)/2, second = (a+c-spread)/2;
  real determinant = a*c-b*b/4;
  real angle = atan2(b == 0 ? 0 : b,a-c)/2;
  if (spread!=0) {
    if (abs(first)>abs(second)) second = determinant/first;
    else if (second != 0) first = determinant/second;
  }
  if (abs(first)<abs(second)) {
    angle += pi/2;
    real tmp = first; first = second; second = tmp;
  }
  pair u = expi(angle), v = geoPerp(u);
  real d = sign*dot((q[3],q[4]),u), e = sign*dot((q[3],q[4]),v), f = sign*q[5];
  real x = -d/(2*first);
  if (abs(second)<=32*realEpsilon*abs(first)) {
    real constant = f+d*x/2;
    if (abs(e)>128*realEpsilon*length((d,e))) {
      geoParabolicFrame(curve,x*u-constant/e*v,u,-first/e*v);
      return curve;
    }
    if (abs(constant)<=8*realEpsilon*(abs(f)+abs(d*x/2))) constant = 0;
    if (-constant/first>=0) {
      curve.kind = 4;
      curve.center = x*u;
      curve.offset = sqrt(-constant/first)*u;
      curve.direction = v;
    }
    return curve;
  }
  real y = -e/(2*second);
  real rhs = -(f+d*x/2+e*y/2);
  if (abs(rhs)<=8*realEpsilon*(abs(f)+abs(d*x/2)+abs(e*y/2))) rhs = 0;
  curve.center = x*u+y*v;
  curve.axis = u;
  real rx2 = rhs/first, ry2 = rhs/second;
  if (rhs == 0 && first*second<0) {
    curve.kind = 5;
    real slope = sqrt(-first/second);
    curve.u = u+slope*v;
    curve.v = u-slope*v;
  } else if (rx2>=0 && ry2>=0) {
    curve.kind = 1;
    curve.rx = sqrt(rx2);
    curve.ry = sqrt(ry2);
    geoCenteredFrame(curve,curve.rx*u,curve.ry*v);
    if (curve.l == 0) curve.focus = curve.center;
  } else if (rx2>0 || ry2>0) {
    curve.kind = 3;
    curve.axis = rx2>0 ? u : v;
    curve.rx = sqrt(abs(rx2>0 ? rx2 : ry2));
    curve.ry = sqrt(abs(rx2>0 ? ry2 : rx2));
    geoCenteredFrame(curve,curve.rx*curve.axis,curve.ry*(rx2>0 ? v : u),true);
  }
  return curve;
}

GeoCurve geoCircle(pair center, real radius) {
  GeoCurve curve;
  curve.kind = 1;
  curve.q = geoTranslateQuadratic(1,0,1,center,-radius^2);
  curve.center = curve.focus = center;
  curve.u = curve.axis = (1,0);
  curve.v = (0,1);
  curve.rx = curve.ry = curve.l = radius;
  return curve;
}

GeoCurve geoCircleThrough(pair a, pair b, pair c) {
  pair u = b-a, v = c-a;
  real area = geoCross(u,v);
  if (area == 0) return geoLine(a,u);
  pair offset = (dot(v,v)*geoPerp(u)-dot(u,u)*geoPerp(v))/(2*area);
  return geoCircle(a+offset,length(offset));
}

real geoRadius(GeoCurve curve) { return curve.l; }

pair geoCenter(GeoCurve curve) {
  return curve.kind == 0 ? curve.origin+curve.direction/2 : curve.center;
}
`

const arc = `
real geoPositiveAngle(real angle) { return angle-2*pi*floor(angle/(2*pi)); }

real geoArcSweep(real sweep, int kind) {
  bool semicircle = abs(abs(sweep)-pi)<=64*realEpsilon;
  bool complement = kind == 1 || kind == 2 && (semicircle || abs(sweep)>pi)
    || kind == 3 && (semicircle || abs(sweep)<pi);
  return complement ? sweep-(sweep<0 ? -2*pi : 2*pi) : sweep;
}

GeoCurve geoArc(pair first, pair middle, pair last, int kind=0) {
  GeoCurve curve = geoCircleThrough(first,middle,last);
  pair center = curve.center;
  real start = angle(first-center);
  real end = geoPositiveAngle(angle(last-center)-start);
  real sweep = geoPositiveAngle(angle(middle-center)-start)<end ? end : end-2*pi;
  curve.arcStart = start;
  curve.arcSweep = geoArcSweep(sweep,kind);
  return curve;
}

pair geoArcMidpoint(GeoCurve curve, int kind=0) {
  real t = curve.arcStart+geoArcSweep(curve.arcSweep,kind)/2;
  return curve.center+curve.l*(cos(t)*curve.u+sin(t)*curve.v);
}

bool geoInArc(GeoCurve curve, real t) {
  if (curve.arcSweep == 0) return true;
  real distance = geoPositiveAngle((curve.arcSweep<0 ? -1 : 1)*(t-curve.arcStart));
  return distance<=abs(curve.arcSweep)+64*realEpsilon || distance>=2*pi-64*realEpsilon;
}
`

const focal = `
GeoCurve geoFocalConic(pair first, pair second, pair through, bool hyperbola=false) {
  pair center = (first+second)/2;
  real c = length(second-first)/2;
  real distances = length(through-first)+length(through-second);
  if (c == 0) return geoCircle(center,distances/2);
  pair u = unit(second-first), v = geoPerp(u);
  real a = hyperbola ? abs(dot(through-center,u))*2*c/distances : distances/2;
  real b2 = abs(c-a)*(c+a);
  real sign = hyperbola ? -1 : 1;
  real xx = b2*u.x^2+sign*a^2*u.y^2;
  real xy = 2*u.x*u.y*(b2-sign*a^2);
  real yy = b2*u.y^2+sign*a^2*u.x^2;
  GeoCurve curve;
  curve.q = geoTranslateQuadratic(xx,xy,yy,center,-a^2*b2);
  curve.kind = hyperbola ? 3 : 1;
  curve.center = center;
  curve.axis = u;
  curve.rx = a;
  curve.ry = sqrt(b2);
  geoCenteredFrame(curve,a*u,curve.ry*v,hyperbola);
  return curve;
}

GeoCurve geoParabola(pair focus, GeoCurve directrix) {
  pair foot = geoProjection(focus,directrix);
  pair n = unit(focus-foot), tangent = geoPerp(n);
  real distance = length(focus-foot);
  pair vertex = (focus+foot)/2;
  GeoCurve curve;
  curve.q = geoTranslateQuadratic(n.y^2,-2*n.x*n.y,n.x^2,vertex,0,-2*distance*n);
  geoParabolicFrame(curve,vertex,tangent,n/(2*distance));
  return curve;
}

GeoCurve geoConic(pair a, pair b, pair c, pair d, pair e) {
  bqe equation = bqe(a,b,c,d,e);
  return geoImplicit(equation.a);
}

pair[] geoFoci(GeoCurve curve) {
  if (curve.kind<1 || curve.kind>3) return new pair[] {};
  if (curve.eccentricity == 0 || curve.oneMinusE == 0) return new pair[] {curve.focus};
  real offset = -2*(curve.l/curve.oneMinusE)*(curve.eccentricity/(1+curve.eccentricity));
  return new pair[] {curve.focus,curve.focus+offset*curve.u};
}
`

const parameters = `
pair geoPointAt(GeoCurve curve, real t, real branch=1) {
  if (curve.kind == 0) {
    if (curve.bound>0) t = max(0,t);
    if (curve.bound == 1) t = min(1,t);
    return curve.origin+t*curve.direction;
  }
  if (curve.kind == 4) return curve.center+branch*curve.offset+t*curve.direction;
  if (curve.kind == 5) return curve.center+t*(branch>0 ? curve.u : curve.v);
  if (curve.l == 0) return curve.focus;
  if (!geoInArc(curve,t)) {
    real end = curve.arcStart+curve.arcSweep;
    t = abs(angle(expi(t-curve.arcStart)))<=abs(angle(expi(t-end))) ? curve.arcStart : end;
  }
  real halfCos = cos(t/2);
  real radius = curve.l/(curve.oneMinusE+2*curve.eccentricity*halfCos^2);
  return curve.focus+radius*(cos(t)*curve.u+sin(t)*curve.v);
}

pair geoInvertPoint(pair p, pair center, real power) {
  pair delta = p-center;
  return center+power/dot(delta,delta)*delta;
}

bool geoInDomain(GeoCurve curve, pair p) {
  if (curve.imageSource != null) {
    if (length(p-curve.inversionCenter)<=64*realEpsilon*max(1,length(p))) return false;
    return geoInDomain(curve.imageSource,geoInvertPoint(p,curve.inversionCenter,curve.inversionPower));
  }
  if (curve.kind == 0 && curve.bound>0) {
    real t = dot(p-curve.origin,curve.direction)/dot(curve.direction,curve.direction);
    return t>=-1e-9 && (curve.bound == 2 || t<=1+1e-9);
  }
  pair radial = p-curve.center;
  return curve.arcSweep == 0 || geoInArc(curve,atan2(dot(radial,curve.v),dot(radial,curve.u)));
}
`

const intersection = `
real[] geoRoots(real[] p) {
  real size = 0;
  for (real x : p) size = max(size,abs(x));
  real[] q;
  for (real x : p) q.push(size == 0 ? 0 : x/size);
  while (q.length>1 && abs(q[q.length-1])<32*realEpsilon) q.pop();
  if (q.length == 5) return realquarticroots(q[4],q[3],q[2],q[1],q[0]);
  if (q.length == 4) return cubicroots(q[3],q[2],q[1],q[0]);
  if (q.length == 3) {
    real discriminant = q[1]^2-4*q[2]*q[0];
    if (abs(discriminant)<=64*realEpsilon*(q[1]^2+abs(4*q[2]*q[0])))
      return new real[] {-q[1]/(2*q[2])};
    return quadraticroots(q[2],q[1],q[0]);
  }
  if (q.length == 2) return new real[] {-q[0]/q[1]};
  return new real[] {};
}

real[] geoRotateQ(real[] q, pair u) {
  pair v = geoPerp(u);
  return new real[] {
    geoEval(new real[] {q[0],q[1],q[2],0,0,0},u),
    2*(q[2]-q[0])*u.x*u.y+q[1]*(u.x^2-u.y^2),
    geoEval(new real[] {q[0],q[1],q[2],0,0,0},v),
    dot((q[3],q[4]),u),dot((q[3],q[4]),v),q[5]
  };
}

real[] geoPolynomialProduct(real[] a, real[] b) {
  real[] result = new real[a.length+b.length-1];
  for (int i=0; i<result.length; ++i) result[i] = 0;
  for (int i=0; i<a.length; ++i)
    for (int j=0; j<b.length; ++j)
      result[i+j] += a[i]*b[j];
  return result;
}

pair[] geoLineIntersections(GeoCurve a, GeoCurve b) {
  if (b.kind == 0) {
    real det = geoCross(a.direction,b.direction);
    if (abs(det)<=64*realEpsilon*length(a.direction)*length(b.direction)) {
      pair[] endpoints;
      if (abs(geoCross(b.origin-a.origin,a.direction))<=64*realEpsilon*length(a.direction)*max(1,length(b.origin-a.origin))) {
        if (a.bound>0) endpoints.push(a.origin);
        if (a.bound == 1) endpoints.push(a.origin+a.direction);
        if (b.bound>0) endpoints.push(b.origin);
        if (b.bound == 1) endpoints.push(b.origin+b.direction);
      }
      return endpoints;
    }
    return new pair[] {a.origin+geoCross(b.origin-a.origin,b.direction)/det*a.direction};
  }
  real[] q = b.q;
  pair origin = a.origin, direction = unit(a.direction);
  if (b.kind == 1 && b.eccentricity == 0) {
    pair foot = geoProjection(b.center,a), delta = foot-b.center;
    real distance = length(delta);
    real gap = (b.l-distance)*(b.l+distance);
    if (abs(gap)<=128*realEpsilon*max(b.l^2,distance^2)) return new pair[] {foot};
    if (gap<0) return new pair[] {};
    real offset = sqrt(gap);
    return new pair[] {foot-offset*direction,foot+offset*direction};
  }
  real A = q[0]*direction.x^2+q[1]*direction.x*direction.y+q[2]*direction.y^2;
  real B = dot(geoGradient(q,origin),direction);
  pair[] results;
  for (real t : geoRoots(new real[] {geoEval(q,origin),B,A})) results.push(origin+t*direction);
  return results;
}

pair[] geoConicIntersections(GeoCurve a, GeoCurve b) {
  if (a.kind == 1 && a.eccentricity == 0 && b.kind == 1 && b.eccentricity == 0) {
    pair d = b.center-a.center;
    real distance = length(d);
    if (distance == 0) {
      if (a.l != b.l) return new pair[] {};
      return new pair[] {geoPointAt(a,a.arcStart),geoPointAt(a,a.arcStart+a.arcSweep),
        geoPointAt(b,b.arcStart),geoPointAt(b,b.arcStart+b.arcSweep)};
    }
    pair u = d/distance;
    real t = (distance+(a.l-b.l)*(a.l+b.l)/distance)/2;
    real gap = (a.l-abs(t))*(a.l+abs(t));
    pair foot = a.center+t*u;
    real contactScale = max(distance,a.l,b.l);
    if (abs(gap)<=1e-11*contactScale^2) return new pair[] {foot};
    if (gap<0) return new pair[] {};
    pair offset = sqrt(gap)*geoPerp(u);
    return new pair[] {foot-offset,foot+offset};
  }
  // Eliminate y after selecting axes for which both y-squared coefficients are substantial.
  real[] p = a.q, q = b.q;
  pair u = (1,0);
  real score = -1;
  for (int i=0; i<4; ++i) {
    pair candidate = expi(i*pi/8);
    real[] pa = geoRotateQ(a.q,candidate), pb = geoRotateQ(b.q,candidate);
    real sizeA = max(abs(pa[0]),abs(pa[1]),abs(pa[2]));
    real sizeB = max(abs(pb[0]),abs(pb[1]),abs(pb[2]));
    real measure = min(abs(pa[2])/sizeA,abs(pb[2])/sizeB);
    if (measure>score) {
      p = pa; q = pb; u = candidate; score = measure;
    }
  }
  real[] afcd = new real[] {p[2]*q[5]-q[2]*p[5],p[2]*q[3]-q[2]*p[3],p[2]*q[0]-q[2]*p[0]};
  real[] aebd = new real[] {p[2]*q[4]-q[2]*p[4],p[2]*q[1]-q[2]*p[1]};
  real[] bf = geoPolynomialProduct(new real[] {p[4],p[1]}, new real[] {q[5],q[3],q[0]});
  real[] ce = geoPolynomialProduct(new real[] {q[4],q[1]}, new real[] {p[5],p[3],p[0]});
  for (int i=0; i<bf.length; ++i) bf[i] -= ce[i];
  real[] poly = geoPolynomialProduct(afcd,afcd), sub = geoPolynomialProduct(aebd,bf);
  for (int i=0; i<poly.length; ++i) poly[i] -= sub[i];
  pair[] results;
  for (real x : geoRoots(poly)) {
    real d = p[1]*x+p[4], c = (p[0]*x+p[3])*x+p[5];
    real[] ys = geoRoots(new real[] {c,d,p[2]});
    for (real y : ys) {
      pair r = (x,y), world = u*r;
      real size = abs(q[0]*x^2)+abs(q[1]*x*y)+abs(q[2]*y^2)+abs(q[3]*x)+abs(q[4]*y)+abs(q[5]);
      if (abs(geoEval(q,r))<=1e-6*size) results.push(world);
    }
  }
  return results;
}

pair[] geoIntersections(GeoCurve a, GeoCurve b) {
  if (a.kind == 6 || b.kind == 6) return new pair[] {};
  pair[] candidates = a.kind == 0 ? geoLineIntersections(a,b)
      : b.kind == 0 ? geoLineIntersections(b,a) : geoConicIntersections(a,b);
  pair[] results;
  for (pair p : candidates) {
    bool unique = geoInDomain(a,p) && geoInDomain(b,p);
    for (pair q : results) if (length(p-q)<=1e-9*max(1,length(p),length(q))) unique = false;
    if (unique) results.push(p);
  }
  return results;
}

pair geoSelectPoint(pair[] points, pair seed) {
  if (points.length == 0) return seed;
  pair best = points[0];
  for (pair p : points) if (length(p-seed)<length(best-seed)) best = p;
  return best;
}
`

const polarity = `
GeoCurve geoPolar(pair point, GeoCurve conic) {
  real[] q = conic.q;
  pair n = geoGradient(q,point);
  real f = q[3]*point.x+q[4]*point.y+2*q[5];
  return geoLineEquation(n.x,n.y,f);
}

pair geoPole(GeoCurve line, GeoCurve conic) {
  real[] q = conic.q, l = line.q;
  triple u = (2*q[0],q[1],q[3]), v = (q[1],2*q[2],q[4]), w = (q[3],q[4],2*q[5]);
  triple point = l[3]*cross(v,w)+l[4]*cross(w,u)+l[5]*cross(u,v);
  return (point.x,point.y)/point.z;
}

GeoCurve geoRadicalAxis(GeoCurve first, GeoCurve second) {
  pair delta = second.center-first.center;
  real distance = length(delta);
  pair u = delta/distance;
  real t = (first.l-second.l)*(first.l+second.l)/(2*distance);
  return geoLine((first.center+second.center)/2+t*u,geoPerp(u));
}
`

const tangent = `
GeoCurve[] geoTangentLines(pair point, GeoCurve source) {
  GeoCurve[] results;
  if (source.kind == 0) {
    if (length(geoProjection(point,source)-point)<=128*realEpsilon*max(1,length(point)))
      results.push(geoLine(point,unit(source.direction)));
    return results;
  }
  if (source.kind == 4 || source.kind == 5) {
    for (int branch : new int[] {-1,1}) {
      pair origin = source.kind == 4 ? source.center+branch*source.offset : source.center;
      pair direction = source.kind == 4 ? source.direction : branch>0 ? source.u : source.v;
      results.append(geoTangentLines(point,geoLine(origin,direction)));
    }
    return results;
  }
  if (source.kind == 6 || source.l == 0) return results;
  real[] q = source.q;
  pair normal = geoGradient(q,point);
  if (length(normal) == 0) return results;
  real size = abs(q[0]*point.x^2)+abs(q[1]*point.x*point.y)+abs(q[2]*point.y^2)
    +abs(q[3]*point.x)+abs(q[4]*point.y)+abs(q[5]);
  if (abs(geoEval(q,point))<=128*realEpsilon*size && geoInDomain(source,point)) {
    results.push(geoNormalLine(point,normal));
    return results;
  }
  for (pair contact : geoIntersections(geoPolar(point,source),source))
    if (length(contact-point)>0) results.push(geoLine(point,unit(contact-point)));
  return results;
}

GeoCurve geoSelectLine(GeoCurve[] lines, pair origin, pair direction) {
  if (lines.length == 0) return geoLine(origin,direction);
  GeoCurve best = lines[0];
  real distance = infinity;
  for (GeoCurve line : lines) {
    real score = length(geoProjection(origin,line)-origin) + abs(geoCross(unit(direction),unit(line.direction)));
    if (score<distance) { best = line; distance = score; }
  }
  return dot(best.direction,direction)<0 ? geoLine(best.origin,-best.direction,best.bound) : best;
}

GeoCurve[] geoCommonTangents(GeoCurve first, GeoCurve second, int kind=0) {
  GeoCurve[] results;
  if (first.kind == 0 || second.kind == 0) {
    GeoCurve line = first.kind == 0 ? first : second;
    GeoCurve conic = first.kind == 0 ? second : first;
    for (pair contact : geoIntersections(line,conic))
      if (abs(geoCross(unit(geoGradient(conic.q,contact)),unit(geoPerp(line.direction))))<=1e-8)
        results.push(geoLine(contact,unit(line.direction)));
    return results;
  }
  if (first.kind<1 || first.kind>3 || second.kind<1 || second.kind>3 || first.l == 0 || second.l == 0)
    return results;
  pair delta = first.focus-second.focus;
  real[] x = new real[] {(1+first.eccentricity)*first.u.x,2*first.v.x,(first.eccentricity-1)*first.u.x};
  real[] y = new real[] {(1+first.eccentricity)*first.u.y,2*first.v.y,(first.eccentricity-1)*first.u.y};
  real[] ax, ay, height;
  for (int i=0; i<3; ++i) {
    pair n = (x[i],y[i]);
    real h = dot(n,delta)+(i == 1 ? 0 : first.l);
    ax.push(second.l*dot(n,second.u)-second.eccentricity*h);
    ay.push(second.l*dot(n,second.v));
    height.push(h);
  }
  real[] polynomial = geoPolynomialProduct(ax,ax), yy = geoPolynomialProduct(ay,ay), hh = geoPolynomialProduct(height,height);
  for (int i=0; i<5; ++i) polynomial[i] += yy[i]-hh[i];
  real[] angles;
  for (real t : geoRoots(polynomial)) angles.push(2*atan(t));
  angles.push(pi);
  for (real t : angles) {
    pair n = (first.eccentricity+cos(t))*first.u+sin(t)*first.v;
    real h = dot(n,delta)+first.l;
    if (h == 0 || length(n) == 0 || !geoInArc(first,t)) continue;
    real u = second.l*dot(n,second.u)/h-second.eccentricity;
    real v = second.l*dot(n,second.v)/h;
    if (abs(u^2+v^2-1)>1e-7) continue;
    real s = atan2(v,u);
    if (!geoInArc(second,s) || abs(1+first.eccentricity*cos(t))<=64*realEpsilon ||
      abs(1+second.eccentricity*cos(s))<=64*realEpsilon) continue;
    pair a = geoPointAt(first,t), b = geoPointAt(second,s);
    if (!geoInDomain(first,a) || !geoInDomain(second,b)) continue;
    bool external = dot(n,first.center-a)*dot(n,second.center-a)>=0;
    if (kind == 1 && !external || kind == 2 && external) continue;
    GeoCurve line = geoNormalLine(a,n);
    bool unique = true;
    for (GeoCurve old : results)
      if (abs(geoCross(line.direction,old.direction))<1e-7 &&
        length(geoProjection(old.origin,line)-old.origin)<1e-7*max(1,length(a))) unique = false;
    if (unique) results.push(line);
  }
  return results;
}
`

const transformation = `
GeoCurve geoTransform(transform map, GeoCurve source) {
  pair origin = map*(0,0), u = map*(1,0)-origin, v = map*(0,1)-origin;
  GeoCurve result;
  if (source.kind == 0) {
    result = geoLine(map*source.origin,u*source.direction.x+v*source.direction.y,source.bound);
  } else {
    pair x = (u.x,v.x), y = (u.y,v.y), t = -origin.x*x-origin.y*y;
    real[] q = source.q;
    real[] quadratic = new real[] {q[0],q[1],q[2],0,0,0};
    pair g = geoGradient(q,t);
    result.q = new real[] {geoEval(quadratic,x),dot(geoGradient(quadratic,x),y),
      geoEval(quadratic,y),dot(g,x),dot(g,y),geoEval(q,t)};
    result.kind = source.kind;
    result.center = map*source.center;
    result.focus = map*source.focus;
    result.rx = source.rx;
    result.ry = source.ry;
    result.axis = u*source.axis.x+v*source.axis.y;
    result.offset = u*source.offset.x+v*source.offset.y;
    result.direction = u*source.direction.x+v*source.direction.y;
    result.u = u*source.u.x+v*source.u.y;
    result.v = u*source.v.x+v*source.v.y;
    result.l = source.l;
    result.eccentricity = source.eccentricity;
    result.oneMinusE = source.oneMinusE;
    result.curvature = geoCross(u,v)*source.curvature;
    result.arcStart = source.arcStart;
    result.arcSweep = source.arcSweep;
  }
  if (source.imageSource != null) {
    result.imageSource = geoTransform(map,source.imageSource);
    result.inversionCenter = map*source.inversionCenter;
    result.inversionPower = source.inversionPower;
  }
  return result;
}

GeoCurve geoInvertCurve(GeoCurve source, pair center, real power) {
  if (source.imageSource != null && source.inversionCenter == center && source.inversionPower == power)
    return source.imageSource;
  real[] q = source.q;
  real f = geoEval(q,center), a = q[0];
  real error = abs((q[0]*center.x+q[3])*center.x)+abs((q[2]*center.y+q[4])*center.y)+abs(q[5]);
  if (abs(f)<=32*realEpsilon*error) f = 0;
  pair d = power*geoGradient(q,center);
  real c = a*power^2;
  GeoCurve result = f == 0 ? geoLineEquation(d.x,d.y,c-dot(d,center)) :
    geoImplicit(geoTranslateQuadratic(f,0,f,center,c,d));
  result.imageSource = source;
  result.inversionCenter = center;
  result.inversionPower = power;
  return result;
}

pair[] geoDomainEnds(GeoCurve curve) {
  pair[] results;
  if (curve.imageSource != null) {
    for (pair end : geoDomainEnds(curve.imageSource))
      if (length(end-curve.inversionCenter)>64*realEpsilon*max(1,length(end)))
        results.push(geoInvertPoint(end,curve.inversionCenter,curve.inversionPower));
    if (curve.imageSource.kind == 0 && curve.imageSource.bound != 1) results.push(curve.inversionCenter);
  } else if (curve.kind == 0) {
    if (curve.bound>0) results.push(curve.origin);
    if (curve.bound == 1) results.push(curve.origin+curve.direction);
  } else if (curve.arcSweep != 0) {
    results.push(geoPointAt(curve,curve.arcStart));
    results.push(geoPointAt(curve,curve.arcStart+curve.arcSweep));
  }
  return results;
}
`

const projection = `
pair geoClosest(pair target, GeoCurve curve) {
  if (curve.kind == 0 && curve.imageSource == null) {
    real t = dot(target-curve.origin,curve.direction)/dot(curve.direction,curve.direction);
    return geoPointAt(curve,t);
  }
  pair[] candidates = geoDomainEnds(curve);
  if (curve.kind == 0) {
    pair foot = geoProjection(target,curve);
    if (geoInDomain(curve,foot)) candidates.push(foot);
  } else if (curve.kind == 1 && curve.eccentricity == 0) {
    pair p = curve.center+curve.l*(target == curve.center ? (1,0) : unit(target-curve.center));
    if (geoInDomain(curve,p)) candidates.push(p);
  } else if (curve.kind == 4 || curve.kind == 5) {
    for (int branch : new int[] {-1,1}) {
      pair origin = curve.kind == 4 ? curve.center+branch*curve.offset : curve.center;
      pair direction = curve.kind == 4 ? curve.direction : branch>0 ? curve.u : curve.v;
      candidates.push(geoProjection(target,geoLine(origin,direction)));
    }
  } else if (curve.kind != 6) {
    // At a stationary distance, the displacement is parallel to the normal.
    real[] q = curve.q;
    real a = q[0], b = q[1], c = q[2], d = q[3], e = q[4];
    GeoCurve normals = geoImplicit(new real[] {b,2*(c-a),-b,
        e-b*target.x+2*a*target.y,-d-2*c*target.x+b*target.y,d*target.y-e*target.x});
    candidates.append(geoIntersections(curve,normals));
  }
  return geoSelectPoint(candidates,target);
}
`

const drawing = `
real[] geoLineRange(GeoCurve curve, pair clipMin, pair clipMax, real low=-infinity, real high=infinity) {
  pair o = curve.origin, d = curve.direction;
  if (d == (0,0)) return new real[];
  if (curve.bound>0) low = max(low,0);
  if (curve.bound == 1) high = min(high,1);
  if (d.x == 0) {
    if (o.x<clipMin.x || o.x>clipMax.x) return new real[] {};
  } else {
    real a = (clipMin.x-o.x)/d.x, b = (clipMax.x-o.x)/d.x;
    low = max(low,min(a,b)); high = min(high,max(a,b));
  }
  if (d.y == 0) {
    if (o.y<clipMin.y || o.y>clipMax.y) return new real[] {};
  } else {
    real a = (clipMin.y-o.y)/d.y, b = (clipMax.y-o.y)/d.y;
    low = max(low,min(a,b)); high = min(high,max(a,b));
  }
  return low<=high ? new real[] {low,high} : new real[] {};
}

path geoLinePath(GeoCurve curve, pair clipMin, pair clipMax, real low=-infinity, real high=infinity) {
  real[] range = geoLineRange(curve,clipMin,clipMax,low,high);
  if (range.length == 0) return nullpath;
  return (curve.origin+range[0]*curve.direction)--(curve.origin+range[1]*curve.direction);
}

path geoCircularArc(pair center, real radius, real start, real sweep) {
  return arc(center,radius,degrees(start),degrees(start+sweep),sweep>=0 ? CCW : CW);
}

real[] geoAxisRange(pair lo, pair hi, pair center, pair axis) {
  real a = dot(lo-center,axis), b = dot(hi-center,axis);
  real c = dot((lo.x,hi.y)-center,axis), d = dot((hi.x,lo.y)-center,axis);
  return new real[] {min(a,b,c,d),max(a,b,c,d)};
}

path[] geoImagePaths(GeoCurve curve, pair clipMin, pair clipMax) {
  pair[] ends = geoDomainEnds(curve);
  path[] paths;
  if (curve.kind == 0) {
    real[] ts = geoLineRange(curve,clipMin,clipMax);
    if (ts.length == 0) return paths;
    real low = ts[0], high = ts[1];
    for (pair end : ends) {
      real t = dot(end-curve.origin,curve.direction)/dot(curve.direction,curve.direction);
      if (t>low && t<high) ts.push(t);
    }
    ts = sort(ts);
    for (int i=1; i<ts.length; ++i) if (ts[i]>ts[i-1] &&
      geoInDomain(curve,curve.origin+(ts[i]+ts[i-1])/2*curve.direction))
      paths.push((curve.origin+ts[i-1]*curve.direction)--(curve.origin+ts[i]*curve.direction));
  } else if (curve.l>0) {
    real[] angles = new real[] {0,2*pi};
    for (pair end : ends) angles.push(geoPositiveAngle(angle(end-curve.center)));
    angles = sort(angles);
    if (ends.length == 0 && geoInDomain(curve,curve.center+curve.l*(1,0)))
      return new path[] {circle(curve.center,curve.l)};
    for (int i=1; i<angles.length; ++i) {
      real t = angles[i-1], s = angles[i];
      if (s>t && geoInDomain(curve,curve.center+curve.l*expi((s+t)/2)))
        paths.push(s-t>=2*pi-1e-12 ? circle(curve.center,curve.l) : geoCircularArc(curve.center,curve.l,t,s-t));
    }
  }
  return paths;
}

path[] geoCurvePaths(GeoCurve curve, pair clipMin, pair clipMax, real pointRadius=0, bool fullImage=false) {
  if (curve.imageSource != null && !fullImage) return geoImagePaths(curve,clipMin,clipMax);
  if (curve.kind == 0) {
    path line = geoLinePath(curve,clipMin,clipMax);
    return line == nullpath ? new path[] {} : new path[] {line};
  }
  if (curve.kind == 1) {
    if (curve.arcSweep != 0) {
      real t = curve.arcStart;
      pair p = cos(t)*curve.u+sin(t)*curve.v;
      return new path[] {geoCircularArc(curve.center,curve.l,angle(p),geoCross(curve.u,curve.v)<0 ? -curve.arcSweep : curve.arcSweep)};
    }
    if (curve.rx == 0) return new path[] {circle(curve.center,pointRadius)};
    if (curve.rx == curve.ry) return new path[] {circle(curve.center,curve.rx)};
    path ellipsePath = ellipse(curve.center,curve.rx,curve.ry);
    return new path[] {rotate(degrees(angle(curve.axis)),curve.center)*ellipsePath};
  }
  if (curve.kind == 2) {
    pair u = curve.axis, v = geoPerp(u), o = curve.center;
    real[] range = geoAxisRange(clipMin,clipMax,o,u);
    real first = range[0], last = range[1], k = curve.curvature;
    pair start = o+first*u+k*first^2*v, end = o+last*u+k*last^2*v;
    pair control = o+(first+last)/2*u+k*first*last*v;
    pair firstControl = (start+2*control)/3, secondControl = (end+2*control)/3;
    return new path[] {start..controls firstControl and secondControl..end};
  }
  if (curve.kind == 3) {
    pair u = curve.axis, v = geoPerp(u), o = curve.center;
    real[] range = geoAxisRange(clipMin,clipMax,o,v);
    real low = asinh(range[0]/curve.ry), high = asinh(range[1]/curve.ry);
    pair negative(real t) { return o-curve.rx*cosh(t)*u+curve.ry*sinh(t)*v; }
    pair positive(real t) { return o+curve.rx*cosh(t)*u+curve.ry*sinh(t)*v; }
    return new path[] {graph(negative,low,high,n=200),graph(positive,low,high,n=200)};
  }
  if (curve.kind == 4 || curve.kind == 5) {
    path[] lines;
    for (int branch : new int[] {-1,1}) {
      pair o = curve.kind == 4 ? curve.center+branch*curve.offset : curve.center;
      pair d = curve.kind == 4 ? curve.direction : branch<0 ? curve.u : curve.v;
      path line = geoLinePath(geoLine(o,d),clipMin,clipMax);
      if (line != nullpath) lines.push(line);
      if (curve.kind == 4 && curve.offset == (0,0)) break;
    }
    return lines;
  }
  return new path[] {};
}

path[] geoCurveFills(GeoCurve curve, pair clipMin, pair clipMax) {
  if (curve.kind == 1 && curve.arcSweep == 0 && curve.rx>0)
    return geoCurvePaths(curve,clipMin,clipMax,fullImage=true);
  if (curve.kind != 2 && curve.kind != 3) return new path[] {};
  path[] paths = geoCurvePaths(curve,clipMin,clipMax);
  pair axis = curve.kind == 2 ? geoPerp(curve.axis) : curve.axis;
  real[] span = geoAxisRange(clipMin,clipMax,curve.center,axis);
  for (int i=0; i<paths.length; ++i) {
    pair start = point(paths[i],0), end = point(paths[i],length(paths[i]));
    real a = dot(start-curve.center,axis), b = dot(end-curve.center,axis);
    bool positive = curve.kind == 2 ? curve.curvature>0 : i == 1;
    real outside = positive ? max(span[1],a,b)+span[1]-span[0] : min(span[0],a,b)-span[1]+span[0];
    paths[i] = paths[i]--(end+(outside-b)*axis)--(start+(outside-a)*axis)--cycle;
  }
  return paths;
}
`

const apollonius = `
real geoLorentz(triple u, triple v) { return u.x*v.x+u.y*v.y-u.z*v.z; }

GeoCurve[] geoApollonius(GeoCurve a, GeoCurve b, GeoCurve c) {
  GeoCurve[] objects = new GeoCurve[] {a,b,c};
  GeoCurve[] results;
  int[] signs = new int[] {1,1,1};
  for (int mask=0; mask<8; ++mask) {
    signs[0] = mask%2 == 0 ? 1 : -1;
    signs[1] = (mask/2)%2 == 0 ? 1 : -1;
    signs[2] = mask<4 ? 1 : -1;
    bool duplicate = false;
    int first = -1;
    for (int i=0; i<objects.length; ++i) if (objects[i].kind != 0) {
      if (first<0) first = i;
      if (objects[i].l == 0 && signs[i]<0) duplicate = true;
    }
    if (duplicate) continue;
    pair anchor = first<0 ? a.origin : objects[first].center;
    real radius = first<0 ? 0 : signs[first]*objects[first].l;
    triple[] rows;
    real[] constants;
    for (int i=0; i<objects.length; ++i) {
      GeoCurve object = objects[i];
      if (object.kind == 0) {
        pair n = unit(geoPerp(object.direction));
        rows.push((n.x,n.y,-signs[i]));
        constants.push(dot(n,object.origin-anchor));
      } else if (i != first) {
        pair delta = object.center-anchor;
        real r = signs[i]*object.l;
        rows.push((2*delta.x,2*delta.y,2*(r-radius)));
        constants.push(dot(delta,delta)+(radius-r)*(radius+r));
      }
    }
    triple[] candidates;
    if (first<0) {
      triple u = cross(rows[1],rows[2]), v = cross(rows[2],rows[0]), w = cross(rows[0],rows[1]);
      real det = dot(rows[0],u);
      if (abs(det)>128*realEpsilon)
        candidates.push((constants[0]*u+constants[1]*v+constants[2]*w)/det);
    } else {
      triple u = rows[0], v = rows[1], w = cross(u,v);
      real norm = length(w);
      if (norm<=128*realEpsilon*length(u)*length(v)) continue;
      w /= norm;
      triple origin = (constants[0]*cross(v,w)+constants[1]*cross(w,u))/norm;
      triple shifted = origin+(0,0,radius);
      for (real t : geoRoots(new real[] {geoLorentz(shifted,shifted),2*geoLorentz(shifted,w),geoLorentz(w,w)}))
        candidates.push(origin+t*w);
    }
    for (triple p : candidates) {
      if (p.z<=0) continue;
      pair center = anchor+(p.x,p.y);
      bool unique = true;
      for (GeoCurve old : results) {
        real tolerance = 1e-8*max(1,old.l,p.z);
        if (length(old.center-center)<=tolerance && abs(old.l-p.z)<=tolerance) unique = false;
      }
      for (GeoCurve other : objects)
        if (other.kind != 0 && other.l>0 && center == other.center &&
          abs(p.z-other.l)<=128*realEpsilon*max(p.z,other.l)) unique = false;
      if (unique) results.push(geoCircle(center,p.z));
    }
  }
  return results;
}

GeoCurve geoSelectCircle(GeoCurve[] circles, pair center, real radius) {
  GeoCurve best = geoCircle(center,radius);
  real distance = infinity;
  for (GeoCurve circle : circles) {
    real score = length(center-circle.center)+abs(radius-circle.l);
    if (score<distance) { best = circle; distance = score; }
  }
  return best;
}
`

const groups = [curve, conic, arc, focal, parameters, intersection, polarity, tangent, transformation, projection, drawing, apollonius]
const helperNames = /\b(?:GeoCurve|geo[A-Z][A-Za-z]*)\b/g
const sources = new Map<string, string>()
for (const source of groups) {
  const declarations = [...source.matchAll(/^(?:struct|[a-zA-Z]+(?:\[\])?) (GeoCurve|geo[A-Z][A-Za-z]*)[ {(]/gm)]
  declarations.forEach((declaration, i) => {
    const start = i === 0 ? 0 : declaration.index
    sources.set(declaration[1], source.slice(start, declarations[i + 1]?.index).trim())
  })
}

// Allocate names with the same namespace as the construction and drawing code.
export function createSymbolicHelpers(unique: (name: string) => string) {
  const names = new Map<string, string>()
  const nameFor = (name: string) => {
    if (!names.has(name)) names.set(name, unique(name))
    return names.get(name)!
  }
  function require(name: string): string {
    if (names.has(name)) return names.get(name)!
    const source = sources.get(name)
    if (!source) throw new Error(`Unknown Asymptote helper ${name}`)
    const resolved = nameFor(name)
    for (const dependency of source.match(helperNames) ?? []) require(dependency)
    return resolved
  }
  return {
    require,
    definitions: () => [...sources].filter(([name]) => names.has(name))
      .flatMap(([, source]) => source.replace(helperNames, nameFor).split('\n').concat('')),
  }
}
