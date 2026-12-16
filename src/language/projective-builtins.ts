/* Complex/projective overloads. Real ordering and bounded-path choices stay in
 * the ordinary implementation and require a wholly real finite domain. */
import { abs, add, c, cos, div, log, mul, neg, sin, sqrt, sub, sum, type Complex } from '../geometry/complex'
import { affine, circle, circularPoints, cross, distanceSquared, dot, evaluateConic, homogeneous, lift, lineThrough, meet, pointClass, polar, projectiveDistance, projectivePoint, realAffinePoint, realityTolerance, type ComplexCurve, type ComplexPoint } from '../geometry/projective'
import { circleData, circleThrough, conicCenter, conicThrough, direction, dualConic, foot, inverseMatrix, invertPoint, midpoint, parallelThrough, transformCurve, transformPoint } from '../geometry/projective-constructions'
import { projectiveApollonius, type ComplexApolloniusObject } from '../geometry/projective-apollonius'
import { projectiveBrocardPoint, projectiveExcenter, projectiveTriangleCenter } from '../geometry/projective-centers'
import { projectiveIntersections } from '../geometry/projective-intersections'
import type { CallContext } from './builtins'
import { angleClass, angleValue, complexResiduals } from './projective-arithmetic'
import { complexNumber, cpCurve, cpCurveValue, cpPoint, cpPointValue, realScalar, scalar } from './projective-values'
import { projectiveTrigonometry } from './projective-trigonometry'
import type { Value } from './types'
import { numberValue } from './values'

const point = (p: ComplexPoint) => cpPointValue(p)
const curve = (q: ComplexCurve) => cpCurveValue(q)
const number = (z: Complex) => complexNumber(z)
const condition = (values: readonly Complex[], scale = 1): Value => ({ kind:'condition',residuals:complexResiduals(values,scale) })
const minus = (p: readonly Complex[], q: readonly Complex[]) => p.map((z,i) => sub(z,q[i]))

export function complexTriangle(args: readonly Value[]): readonly [ComplexPoint,ComplexPoint,ComplexPoint] {
  const value = args[0]
  const vertices = args.length === 1 && value.kind === 'polygon' ? value.region.points.map(lift) :
    args.length === 1 && value.kind === 'region' ? value.points.map(lift) : args.map(cpPoint)
  if (vertices.length !== 3) throw new Error('Three triangle vertices are required.')
  return vertices as unknown as readonly [ComplexPoint,ComplexPoint,ComplexPoint]
}

function finiteReal(value: Value): boolean {
  switch (value.kind) {
    case 'number': return !value.complex?.im && Number.isFinite(value.value)
    case 'point': return !value.point.cp || !!realAffinePoint(value.point.cp)
    case 'curve': return !value.projective || value.projective.coefficients.every(z => Math.abs(z.im) <= realityTolerance)
    case 'region': return value.points.every(p => !p.cp || pointClass(p.cp) === 'finite')
    case 'polygon': return finiteReal(value.region) && value.edges.every(finiteReal)
    case 'list': return value.items.every(finiteReal)
    case 'angle': return !value.complexClass || Math.abs(abs(value.complexClass) - 1) < 1e-10
    default: return true
  }
}

// These functions depend on order, a bounded real path, or a real geometric
// selection. Their real overload is preserved, including when explicitly cast.
export const realDomainFunctions = new Set([
  'Segment','Ray','Arc','MinorArc','MajorArc','ComplementArc','ArcMidpoint','MinorArcMidpoint','MajorArcMidpoint','ComplementArcMidpoint',
  'ArcLength','SectorArea','IsConvex','IsContained','IsSeparated','LieOnOppositeSidesOf','IsIntersecting','InteriorAngles',
  'ClosestPoint','FermatPoint','IdentifyCenter',
])
export function requireRealDomain(name: string, args: readonly Value[]): void {
  if (!args.every(finiteReal)) throw new Error(`${name} requires real finite geometry; its ordering or path choice has no complex extension.`)
}

export function projectiveBuiltin(name: string, args: readonly Value[], context: CallContext, centerIndex?: number): Value | undefined {
  const root = (z: Complex, key = 'length') => context.constructions?.squareRoot(z,`${context.key ?? 'expression'}/${key}`) ?? sqrt(z)
  const [a,b,d] = args
  if (centerIndex !== undefined || name === 'TriangleCenter') {
    const index = centerIndex ?? realScalar(args[args.length - 1])
    if (!Number.isInteger(index) || index < 1 || index > 200) throw new Error('Triangle-center index must be in 1…200.')
    return point(projectiveTriangleCenter(complexTriangle(centerIndex === undefined ? args.slice(0,-1) : args),index,root))
  }
  const trig = args.length === 1 && projectiveTrigonometry(name,a,root)
  if (trig) return trig
  switch (name) {
    case 'IntersectList': return undefined
    case 'sqrt': return number(root(scalar(a),'sqrt'))
    case 'abs': return number(c(abs(scalar(a))))
    case 'Midpoint': case 'Center': {
      if (b) return point(midpoint(cpPoint(a),cpPoint(b)))
      if(name==='Midpoint'){requireRealDomain(name,args);return undefined}
      if (a.kind === 'curve' && cpCurve(a).kind === 'conic') return point(conicCenter(cpCurve(a)))
      if (a.kind === 'region' || a.kind === 'polygon') {
        const p = (a.kind === 'region' ? a.points : a.region.points).map(v => affine(lift(v)))
        let area = c(0), x = c(0), y = c(0)
        p.forEach((v,i) => { const w = p[(i + 1) % p.length], t = sub(mul(v[0],w[1]),mul(v[1],w[0])); area = add(area,t); x = add(x,mul(add(v[0],w[0]),t)); y = add(y,mul(add(v[1],w[1]),t)) })
        return point(homogeneous(x,y,mul(3,area)))
      }
      requireRealDomain(name,args); return undefined
    }
    case 'Line': return curve(b.kind === 'point' ? lineThrough(cpPoint(a),cpPoint(b)) : parallelThrough(cpPoint(a),cpCurve(b)))
    case 'ParallelLine': case 'PerpendicularLine': return curve(parallelThrough(cpPoint(a),cpCurve(b),name === 'PerpendicularLine'))
    case 'Foot': return point(foot(cpPoint(a),d ? lineThrough(cpPoint(b),cpPoint(d)) : cpCurve(b)))
    case 'PerpendicularBisector': {
      if (!b) { requireRealDomain(name,args); return undefined }
      return curve(parallelThrough(midpoint(cpPoint(a),cpPoint(b)),lineThrough(cpPoint(a),cpPoint(b)),true))
    }
    case 'AngleBisector': case 'ExternalAngleBisector': {
      const vertex = cpPoint(b), u = minus(affine(cpPoint(a)),affine(vertex)), v = minus(affine(cpPoint(d)),affine(vertex))
      const nu = root(dot(u,u),'arm0'), nv = root(dot(v,v),'arm1'), sign = name === 'AngleBisector' ? 1 : -1
      const vector = u.map((z,i) => add(div(z,nu),mul(sign,div(v[i],nv))))
      return curve(lineThrough(vertex,homogeneous(vector[0],vector[1],0)))
    }
    case 'Circle': case 'Circumcircle': {
      if (d) return curve(circleThrough(args.map(cpPoint)))
      const r2 = b.kind === 'point' ? distanceSquared(cpPoint(a),cpPoint(b)) : mul(scalar(b),scalar(b))
      return curve(circle(cpPoint(a),r2))
    }
    case 'Conic': return curve(conicThrough(args.map(cpPoint)))
    case 'Ellipse': case 'Hyperbola': {
      const first = cpPoint(a), second = cpPoint(b), through = cpPoint(d), [x,y] = affine(first), [u,v] = affine(second)
      const r = root(distanceSquared(first,through),'focus0'), s = root(distanceSquared(second,through),'focus1')
      const diameter = name === 'Ellipse' ? add(r,s) : sub(r,s), a2 = div(mul(diameter,diameter),4), dx = sub(u,x),dy = sub(v,y)
      const b2 = sub(a2,div(add(mul(dx,dx),mul(dy,dy)),4)), center = affine(midpoint(first,second))
      const local: ComplexCurve = { kind:'conic',coefficients:[sub(a2,div(mul(dx,dx),4)),div(neg(mul(dx,dy)),2),sub(a2,div(mul(dy,dy),4)),c(0),c(0),neg(mul(a2,b2))] }
      return curve(transformCurve(local,[[c(1),c(0),neg(center[0])],[c(0),c(1),neg(center[1])],[c(0),c(0),c(1)]]))
    }
    case 'Parabola': {
      const [x,y] = affine(cpPoint(a)), line = cpCurve(b)
      if (line.kind !== 'line') throw new Error('A directrix line is required.')
      const [u,v,w] = line.coefficients, n = add(mul(u,u),mul(v,v))
      if (!abs(n)) throw new Error('An isotropic line cannot be a directrix.')
      return curve({kind:'conic',coefficients:[sub(n,mul(u,u)),mul(-2,mul(u,v)),sub(n,mul(v,v)),mul(-2,add(mul(n,x),mul(u,w))),mul(-2,add(mul(n,y),mul(v,w))),sub(mul(n,add(mul(x,x),mul(y,y))),mul(w,w))]})
    }
    case 'Focus': case 'FocusList': {
      const q = cpCurve(a)
      if (q.kind !== 'conic') throw new Error('A conic is required.')
      const tangents = circularPoints.map(p => {
        const contacts = projectiveIntersections({kind:'line',coefficients:polar(q.coefficients,p)},q)
        if (!contacts) throw new Error('Conic foci are indeterminate.')
        return contacts.map(p => polar(q.coefficients,p))
      })
      const foci: ComplexPoint[] = []
      for (const u of tangents[0]) for (const v of tangents[1]) {
        try { const p = meet(u,v); if (!foci.some(q => projectiveDistance(p,q) < 1e-8)) foci.push(p) } catch { /* A common infinity tangent has no unique meet. */ }
      }
      const items = foci.map(point)
      if (name === 'FocusList') return {kind:'list',items}
      const index = b ? realScalar(b) - 1 : 0
      if (!Number.isInteger(index) || !items[index]) throw new Error('Focus index is out of bounds.')
      return items[index]
    }
    case 'DistanceSquared': case 'Distance': case 'Dist': {
      if(b.kind==='region'||b.kind==='polygon'||b.kind==='curve'&&(b.equation.kind==='line'&&b.equation.inequality||b.equation.kind==='conic'&&b.equation.arc)) {
        requireRealDomain(name,args);return undefined
      }
      let r2: Complex
      if (a.kind === 'point' && b.kind === 'point') r2 = distanceSquared(cpPoint(a),cpPoint(b))
      else if (a.kind === 'point') {
        const q=cpCurve(b)
        if(q.kind==='line') r2=distanceSquared(cpPoint(a),foot(cpPoint(a),q))
        else {const data=circleData(q),delta=sub(root(distanceSquared(cpPoint(a),data.center),'radial'),root(data.radiusSquared,'radius'));r2=mul(delta,delta)}
      }
      else {
        const first = cpCurve(a), second = cpCurve(b)
        if (first.kind !== 'line' || second.kind !== 'line') throw new Error('Distance requires points or supporting lines.')
        const p = projectiveIntersections(first,second)
        if (p && pointClass(p[0]) !== 'infinite') r2 = c(0)
        else { const [u,v,w] = first.coefficients, [x,y,z] = second.coefficients, scale = abs(u) > abs(v) ? div(x,u) : div(y,v); r2 = div(mul(sub(w,div(z,scale)),sub(w,div(z,scale))),add(mul(u,u),mul(v,v))) }
      }
      return number(name === 'DistanceSquared' ? r2 : root(r2))
    }
    case 'Length': case 'UnitVector': case 'PerpendicularVector': case 'Dot': case 'Cross': {
      const vector = (value: Value):readonly [Complex,Complex] => value.kind === 'point' ? affine(cpPoint(value)) :
        value.kind==='curve'&&value.parameterization.kind==='line'?[c(value.parameterization.direction.x),c(value.parameterization.direction.y)]:direction(cpCurve(value))
      if(name==='Length'&&a.kind==='curve'&&a.equation.kind==='conic'&&a.equation.arc){requireRealDomain(name,args);return undefined}
      if (name === 'Length' && a.kind === 'curve' && cpCurve(a).kind === 'conic') return number(mul(2 * Math.PI,root(circleData(cpCurve(a)).radiusSquared)))
      const u = vector(a)
      if (name === 'Length') {
        if (a.kind === 'curve' && cpCurve(a).kind === 'conic') return number(mul(2 * Math.PI,root(circleData(cpCurve(a)).radiusSquared)))
        return number(root(dot(u,u)))
      }
      if (name === 'PerpendicularVector') return point(homogeneous(neg(u[1]),u[0]))
      if (name === 'UnitVector') { const n = root(dot(u,u)); return point(homogeneous(div(u[0],n),div(u[1],n))) }
      const v = vector(b)
      return number(name === 'Dot' ? dot(u,v) : sub(mul(u[0],v[1]),mul(u[1],v[0])))
    }
    case 'Slope': { const [x,y] = direction(cpCurve(a)); return number(div(y,x)) }
    case 'Radius': case 'Diameter': { const r = root(circleData(cpCurve(a)).radiusSquared); return number(name === 'Diameter' ? mul(2,r) : r) }
    case 'Inradius': case 'Circumradius': case 'Incircle': case 'Excircle': case 'Excenter': {
      let vertices = complexTriangle((name === 'Excenter' || name === 'Excircle') && args.length === 2 ? [a] : args)
      if ((name === 'Excenter' || name === 'Excircle') && args.length === 2) {
        vertices = complexTriangle([a]); const index = vertices.findIndex(p => projectiveDistance(p,cpPoint(b)) < 1e-10)
        if (index < 0) throw new Error('The selected point must be a triangle vertex.')
        vertices = [vertices[index],vertices[(index + 1) % 3],vertices[(index + 2) % 3]]
      }
      const center = name === 'Excenter' || name === 'Excircle' ? projectiveExcenter(vertices,root) : projectiveTriangleCenter(vertices,name === 'Circumradius' ? 3 : 1,root)
      if (name === 'Excenter') return point(center)
      const r2 = name === 'Circumradius' ? distanceSquared(center,vertices[0]) : distanceSquared(center,foot(center,lineThrough(vertices[1],vertices[2])))
      return name.endsWith('circle') ? curve(circle(center,r2)) : number(root(r2))
    }
    case 'BrocardPoint': {
      const index = args.length % 2 === 0 ? realScalar(args.at(-1)!) : 1
      if (index !== 1 && index !== 2) throw new Error('Brocard point index must be 1 or 2.')
      return point(projectiveBrocardPoint(complexTriangle(args.length % 2 === 0 ? args.slice(0,-1) : args),index))
    }
    case 'DirectedAngle': case 'MeasuredAngle': case 'Angle': {
      if (name === 'Angle') { requireRealDomain(name,args); return undefined }
      const u = d ? minus(affine(cpPoint(a)),affine(cpPoint(b))) : direction(cpCurve(a))
      const v = d ? minus(affine(cpPoint(d)),affine(cpPoint(b))) : direction(cpCurve(b))
      const plus = (v: readonly Complex[]) => add(v[0],mul(c(0,1),v[1])), minusI = (v: readonly Complex[]) => sub(v[0],mul(c(0,1),v[1]))
      if (!abs(plus(u)) || !abs(minusI(u)) || !abs(plus(v)) || !abs(minusI(v))) throw new Error('Directed angles exclude isotropic arms.')
      const result = angleValue(div(mul(plus(v),minusI(u)),mul(minusI(v),plus(u))))
      if (d && b.kind === 'point' && pointClass(cpPoint(b)) === 'finite' && args.every(finiteReal)) {
        result.vertex = b.point; result.start = Math.atan2(u[1].re,u[0].re)
      } else if (!d && args.every(finiteReal)) {
        const first=cpCurve(a),second=cpCurve(b)
        if(first.kind==='line'&&second.kind==='line') {
          try {const p=meet(first.coefficients,second.coefficients);if(pointClass(p)==='finite'){result.vertex=projectivePoint(p);result.start=Math.atan2(u[1].re,u[0].re)}} catch { /* Parallel lines have no finite angle marker. */ }
        }
      }
      return result
    }
    case 'IsCoincident': return condition(cross(cpPoint(a),cpPoint(b)))
    case 'IsOn': case 'LiesOn': {
      if (b.kind === 'polygon' || b.kind === 'region') { requireRealDomain(name,args); return undefined }
      const q = cpCurve(b), p = cpPoint(a)
      return condition([q.kind === 'line' ? dot(q.coefficients,p) : evaluateConic(q.coefficients,p)])
    }
    case 'IsCollinear': return condition([dot(cpPoint(a),cross(cpPoint(b),cpPoint(d)))])
    case 'IsConcurrent': {
      const lines = args.map(cpCurve)
      if (lines.some(q => q.kind !== 'line')) throw new Error('Supporting lines are required.')
      return condition([dot(lines[0].coefficients,cross(lines[1].coefficients as ComplexPoint,lines[2].coefficients as ComplexPoint))])
    }
    case 'IsParallel': case 'IsPerpendicular': {
      const u = direction(cpCurve(a)), v = direction(cpCurve(b))
      return condition([name === 'IsParallel' ? sub(mul(u[0],v[1]),mul(u[1],v[0])) : dot(u,v)])
    }
    case 'IsTangent': {
      const intersections = projectiveIntersections(cpCurve(a),cpCurve(b))
      if (!intersections) throw new Error('Tangency is indeterminate for a common component.')
      let closest = 1
      intersections.forEach((p,i) => intersections.slice(i + 1).forEach(q => { closest = Math.min(closest,projectiveDistance(p,q)) }))
      return condition([c(closest)])
    }
    case 'IsCyclic': {
      const rows = args.map(v => { const [x,y,z] = cpPoint(v); return [add(mul(x,x),mul(y,y)),mul(x,z),mul(y,z),mul(z,z)] })
      const determinant = (rows: Complex[][]): Complex => rows.length === 1 ? rows[0][0] : sum(rows[0].map((z,i) => mul(i % 2 ? neg(z) : z,determinant(rows.slice(1).map(row => row.filter((_,j) => j !== i))))))
      return condition([determinant(rows)])
    }
    case 'IsDistinct': {
      const points = args.filter(v => v.kind === 'point').map(cpPoint)
      const last = args[args.length - 1]
      const numeric = (last.kind === 'number' || last.kind === 'curve') && numberValue(last)
      const sensitivity = numeric ? realScalar(numeric) : 0
      if (points.length < 2) throw new Error('Two points are required.')
      const margin=2*10**(sensitivity-8)
      return { kind: 'condition', residuals: points.flatMap((p,i) => points.slice(i + 1).map(q => {
        const distance=projectiveDistance(p,q)
        return {value:2*margin-distance,complement:distance-0.5*margin,relation:'lessEqual' as const,discrete:true as const,satisfied:distance>margin}
      })) }
    }
    case 'Polar': {
      const q = cpCurve(b)
      if (q.kind !== 'conic') throw new Error('A conic is required.')
      if (a.kind === 'point') return curve({ kind:'line',coefficients:polar(q.coefficients,cpPoint(a)) })
      const line = cpCurve(a)
      if (line.kind !== 'line') throw new Error('A point or line is required.')
      const [u,v,w,x,y,z] = q.coefficients
      const inverse = inverseMatrix([[mul(2,u),v,x],[v,mul(2,w),y],[x,y,mul(2,z)]])
      return point(transformPoint(line.coefficients,inverse))
    }
    case 'TangentList': case 'Tangent': case 'ExternalTangent': case 'ExternalTangentList': case 'InternalTangent': case 'InternalTangentList': {
      const q = cpCurve(b)
      if (q.kind !== 'conic') throw new Error('A conic is required.')
      let coefficients:ComplexPoint[]
      if (a.kind==='curve') {
        coefficients=projectiveIntersections(dualConic(cpCurve(a)),dualConic(q)) ?? []
        if(name.startsWith('External') || name.startsWith('Internal')) {
          const first=circleData(cpCurve(a)),second=circleData(q),r=root(first.radiusSquared,'radius0'),s=root(second.radiusSquared,'radius1')
          if(!abs(r) || !abs(s)) throw new Error('Signed tangent families require nonzero circle radii.')
          coefficients=coefficients.filter(line => {
            const same=abs(sub(mul(div(dot(line,first.center),first.center[2]),s),mul(div(dot(line,second.center),second.center[2]),r)))<1e-7
            return name.startsWith('External') ? same : !same
          })
        }
      } else {
        const p=cpPoint(a),contacts=projectiveIntersections({kind:'line',coefficients:polar(q.coefficients,p)},q)
        if(!contacts) throw new Error('Infinitely many tangents.')
        coefficients=contacts.map(p=>polar(q.coefficients,p))
      }
      coefficients=context.constructions?.projectiveBranches('tangent',args.slice(0,2),coefficients) ?? coefficients
      const lines = coefficients.map(p => curve({ kind:'line',coefficients:p }))
      if (name.endsWith('List')) return { kind:'list',items:lines }
      const index = d ? realScalar(d) - 1 : 0
      if (!Number.isInteger(index) || !lines[index]) throw new Error('Tangent index is out of bounds.')
      return lines[index]
    }
    case 'Apollonius': case 'ApolloniusList': {
      const objects:ComplexApolloniusObject[]=args.slice(0,3).map((v,i)=>{
        if(v.kind==='point') return {kind:'circle',center:cpPoint(v),radius:c(0)}
        const q=cpCurve(v)
        if(q.kind==='line') return {kind:'line',line:q.coefficients}
        const data=circleData(q)
        return {kind:'circle',center:data.center,radius:root(data.radiusSquared,`radius${i}`)}
      })
      const found=projectiveApollonius(objects,root)
      if(!found) throw new Error('Infinitely many Apollonius circles.')
      const centers=found.map(q=>circleData(q).center),ordered=context.constructions?.projectiveBranches('apollonius',args.slice(0,3),centers,8,found.map(q=>circleData(q).radiusSquared)) ?? centers
      const items=ordered.map(p=>curve(found[centers.findIndex(q=>q===p)]))
      if(name.endsWith('List')) return {kind:'list',items}
      const index=args[3] ? realScalar(args[3])-1 : 0
      if(!Number.isInteger(index) || !items[index]) throw new Error('Apollonius index is out of bounds.')
      return items[index]
    }
    case 'RatioPoint': {
      const p = affine(cpPoint(a)), q = affine(cpPoint(b)), t = scalar(d)
      return point(homogeneous(add(p[0],mul(t,sub(q[0],p[0]))),add(p[1],mul(t,sub(q[1],p[1])))))
    }
    case 'AffineRatio': case 'CrossRatio': case 'HarmonicConjugate': {
      const points = args.map(cpPoint), u = points[0], v = points[1]
      const plucker = cross(u,v), pivot = [0,1,2].reduce((i,j) => abs(plucker[j]) > abs(plucker[i]) ? j : i,0)
      const i = (pivot + 1) % 3, j = (pivot + 2) % 3
      const bracket = (p: ComplexPoint,q: ComplexPoint) => sub(mul(p[i],q[j]),mul(p[j],q[i]))
      if (points.slice(2).some(p => abs(dot(plucker,p)) > 1e-8)) throw new Error('Collinear points are required.')
      if (name === 'HarmonicConjugate') {
        const w = points[2], alpha = bracket(w,v), beta = bracket(u,w)
        return point(homogeneous(...u.map((z,k) => sub(mul(alpha,z),mul(beta,v[k]))) as unknown as ComplexPoint))
      }
      if (name === 'CrossRatio') return number(div(mul(bracket(u,points[2]),bracket(v,points[3])),mul(bracket(v,points[2]),bracket(u,points[3]))))
      const p = affine(u), q = affine(v), r = affine(points[2]), axis = abs(sub(q[0],p[0])) > abs(sub(q[1],p[1])) ? 0 : 1
      return number(div(sub(r[axis],p[axis]),sub(q[axis],p[axis])))
    }
    case 'Polygon': case 'Triangle': case 'Region': {
      const points = args.map(v => projectivePoint(cpPoint(v)))
      points.forEach(p => affine(lift(p)))
      const region = { kind:'region' as const,points }
      if (name === 'Region') return region
      const edges = points.map((p,i) => curve(lineThrough(lift(p),lift(points[(i + 1) % points.length]))))
      return { kind:'polygon',edges,region }
    }
    case 'Vertex': case 'Side': {
      const index = realScalar(b) - 1
      const points=a.kind==='polygon'?a.region.points:a.kind==='region'?a.points:undefined
      if (!points || !Number.isInteger(index) || !points[index]) throw new Error('Polygon index is out of bounds.')
      return name === 'Vertex' ? point(lift(points[index])) : a.kind==='polygon'?a.edges[index]:curve(lineThrough(lift(points[index]),lift(points[(index+1)%points.length])))
    }
    case 'Area': case 'SignedArea': case 'Perimeter': case 'Semiperimeter': {
      const points = args.length > 1 ? args.map(cpPoint) : a.kind === 'polygon' ? a.region.points.map(lift) : a.kind === 'region' ? a.points.map(lift) : a.kind === 'list' ? a.items.map(cpPoint) : undefined
      if (!points) throw new Error('A polygon boundary is required.')
      const vertices = points.map(affine)
      if (name === 'Perimeter' || name === 'Semiperimeter') return number(div(sum(points.map((p,i) => root(distanceSquared(p,points[(i + 1) % points.length]),`side${i}`))),name === 'Perimeter' ? 1 : 2))
      const area = div(sum(vertices.map(([x,y],i) => { const [u,v] = vertices[(i + 1) % vertices.length]; return sub(mul(x,v),mul(y,u)) })),2)
      return number(name==='Area'?root(mul(area,area),'area'):area)
    }
    case 'Translate': case 'Rotate': case 'Reflect':
      if(name==='Reflect'&&b.kind==='curve'&&cpCurve(b).kind==='conic')return projectiveBuiltin('Invert',args,context)
      return projectiveTransform(name,args)
    case 'Invert': case 'NegativeInvert': case 'InversionImage': {
      const data = b.kind === 'curve' ? circleData(cpCurve(b)) : { center:cpPoint(b),radiusSquared:mul(scalar(d),scalar(d)) }
      const power = name === 'NegativeInvert' ? neg(data.radiusSquared) : data.radiusSquared
      if (a.kind === 'curve') {
        const q = cpCurve(a), [u,v] = affine(data.center)
        if(q.kind==='line'&&!abs(q.coefficients[0])&&!abs(q.coefficients[1]))return point(data.center)
        const translated = transformCurve(q,[[c(1),c(0),u],[c(0),c(1),v],[c(0),c(0),c(1)]])
        let k:Complex,dx:Complex,dy:Complex,f:Complex
        if (translated.kind === 'line') { k=c(0); [dx,dy,f]=translated.coefficients }
        else { const [a0,b0,c0,d0,e0,f0]=translated.coefficients; if (abs(b0)>1e-10 || abs(sub(a0,c0))>1e-10) throw new Error('Inversion of a general conic is a quartic, outside the conic value domain.'); k=a0;dx=d0;dy=e0;f=f0 }
        const image:ComplexCurve = abs(f) < 1e-12 ? {kind:'line',coefficients:homogeneous(dx,dy,mul(k,power))} :
          {kind:'conic',coefficients:[f,c(0),f,mul(power,dx),mul(power,dy),mul(k,mul(power,power))]}
        return curve(transformCurve(image,[[c(1),c(0),neg(u)],[c(0),c(1),neg(v)],[c(0),c(0),c(1)]]))
      }
      if (a.kind !== 'point') throw new Error('Inversion requires a point, line, or circle.')
      return point(invertPoint(cpPoint(a),data.center,power))
    }
    case 'Exsimilicenter': case 'Insimilicenter': {
      const first = circleData(cpCurve(a)), second = circleData(cpCurve(b)), r = root(first.radiusSquared,'radius0'), s0 = root(second.radiusSquared,'radius1'),s = name === 'Exsimilicenter' ? neg(s0) : s0
      const p = affine(first.center),q = affine(second.center)
      return point(homogeneous(add(mul(s,p[0]),mul(r,q[0])),add(mul(s,p[1]),mul(r,q[1])),add(s,r)))
    }
    case 'RegularPolygon': case 'RegularPolygonByCenter': {
      const n = realScalar(d), sign = args[3] ? realScalar(args[3]) : 1
      if (!Number.isInteger(n) || n < 3 || n > 1000 || sign !== 1 && sign !== -1) throw new Error('Expected 3…1000 sides and direction 1 or -1.')
      const p = affine(cpPoint(a)),q = affine(cpPoint(b)), angle = sign * 2 * Math.PI / n
      let center: readonly Complex[], start: readonly Complex[]
      if (name === 'RegularPolygonByCenter') { center=p;start=q }
      else { const dx=sub(q[0],p[0]),dy=sub(q[1],p[1]),t=1 / Math.tan(angle / 2); center=[div(sub(add(p[0],q[0]),mul(t,dy)),2),div(add(add(p[1],q[1]),mul(t,dx)),2)];start=p }
      const points = Array.from({length:n},(_,i) => {const co=Math.cos(i*angle),si=Math.sin(i*angle),dx=sub(start[0],center[0]),dy=sub(start[1],center[1]);return point(homogeneous(add(center[0],sub(mul(co,dx),mul(si,dy))),add(center[1],add(mul(si,dx),mul(co,dy)))))})
      return projectiveBuiltin('Polygon',points,context)
    }
    case 'RadicalAxis': case 'RadicalCenter': {
      const equations = args.map(v => { const data = v.kind === 'point' ? circle(cpPoint(v),c(0)) : cpCurve(v); circleData(data); if (data.kind !== 'conic') throw new Error('A circle is required.'); return data.coefficients.map(z => div(z,data.coefficients[0])) })
      const axes = equations.slice(1).map(q => homogeneous(sub(equations[0][3],q[3]),sub(equations[0][4],q[4]),sub(equations[0][5],q[5])))
      return name === 'RadicalAxis' ? curve({ kind:'line',coefficients:axes[0] }) : point(meet(axes[0],axes[1]))
    }
    case 'IsogonalConjugate': {
      const affinePoint=(p:ComplexPoint):ComplexPoint=>{const [x,y]=affine(p);return [x,y,c(1)]}
      const p = affinePoint(cpPoint(a)), vertices = (args.length === 2 ? complexTriangle([b]) : complexTriangle(args.slice(1))).map(affinePoint), [u,v,w] = vertices
      const det = dot(u,cross(v,w)), bary = [dot(p,cross(v,w)),dot(u,cross(p,w)),dot(u,cross(v,p))].map(z => div(z,det))
      const sides = vertices.map((_,i) => distanceSquared(vertices[(i + 1) % 3],vertices[(i + 2) % 3]))
      const weights = sides.map((z,i) => mul(z,mul(bary[(i + 1) % 3],bary[(i + 2) % 3])))
      return point(homogeneous(...[0,1,2].map(j => sum(vertices.map((v,i) => mul(weights[i],v[j])))) as unknown as ComplexPoint))
    }
    default:
      if (realDomainFunctions.has(name)) { requireRealDomain(name,args); return undefined }
      throw new Error(`${name} has no implemented complex/projective overload.`)
  }
}

function projectiveTransform(name: string, args: readonly Value[]): Value {
  const [object,b,d] = args
  let M: ComplexPoint[]
  if (name === 'Translate') { const [x,y] = affine(cpPoint(b)); M = [[c(1),c(0),x],[c(0),c(1),y],[c(0),c(0),c(1)]] }
  else if (name === 'Rotate') {
    const [x,y] = affine(cpPoint(d)), angle = b.kind === 'angle' ? div(log(angleClass(b)),c(0,2)) : mul(scalar(b),Math.PI / 180), co = cos(angle), si = sin(angle)
    M = [[co,neg(si),sub(x,sub(mul(co,x),mul(si,y)))],[si,co,sub(y,add(mul(si,x),mul(co,y)))],[c(0),c(0),c(1)]]
  } else if (b.kind === 'point') { const [x,y] = affine(cpPoint(b)); M = [[c(-1),c(0),mul(2,x)],[c(0),c(-1),mul(2,y)],[c(0),c(0),c(1)]] }
  else {
    const line = cpCurve(b)
    if (line.kind !== 'line') throw new Error('Reflection requires a point or a nonisotropic line.')
    const [a,b0,d0] = line.coefficients, n = add(mul(a,a),mul(b0,b0)), t = div(2,n)
    M = [[sub(1,mul(t,mul(a,a))),neg(mul(t,mul(a,b0))),neg(mul(t,mul(a,d0)))],
      [neg(mul(t,mul(a,b0))),sub(1,mul(t,mul(b0,b0))),neg(mul(t,mul(b0,d0)))],[c(0),c(0),c(1)]]
  }
  const inverse = inverseMatrix(M)
  const map = (v: Value): Value => {
    switch (v.kind) {
      case 'point': return point(transformPoint(cpPoint(v),M))
      case 'curve': return curve(transformCurve(cpCurve(v),inverse))
      case 'list': return { kind:'list',items:v.items.map(map) }
      case 'region': return { ...v,points:v.points.map(p => projectivePoint(transformPoint(lift(p),M))) }
      case 'polygon': return { ...v,region:map(v.region) as typeof v.region,edges:v.edges.map(e => map(e) as typeof e) }
      case 'angle': { const result = angleValue(name === 'Reflect' ? div(1,angleClass(v)) : angleClass(v)); result.vertex = projectivePoint(transformPoint(lift(v.vertex),M)); return result }
      default: throw new Error('A geometric object is required.')
    }
  }
  return map(object)
}
