/* Drawing, labels, selection, and exports share the same infinity markers. */
import type { Point } from '../../geometry/types'
import { pointClass, realAffinePoint, realCoordinates } from '../../geometry/projective'
import { toScreen, type ScreenPoint, type View } from '../view'

export function pointScreens(point: Point, view: View): ScreenPoint[] {
  if (!point.cp) return [toScreen(point,view)]
  const kind = pointClass(point.cp)
  if (kind === 'nonreal') return []
  if (kind === 'finite') {const real=realAffinePoint(point.cp);return real?[toScreen(real,view)]:[]}
  const [x,y] = realCoordinates(point.cp)!, angle = view.rotation ?? 0
  const dx = Math.cos(angle) * x - Math.sin(angle) * y, dy = -Math.sin(angle) * x - Math.cos(angle) * y
  const w = Math.max(1,view.width / 2 - 12), h = Math.max(1,view.height / 2 - 12)
  const t = Math.min(dx ? w / Math.abs(dx) : Infinity,dy ? h / Math.abs(dy) : Infinity)
  return [-1,1].map(sign => ({x:view.width / 2 + sign * t * dx,y:view.height / 2 + sign * t * dy}))
}

export function infinityMarkerScreens(point:Point,view:View):ScreenPoint[][] {
  if(!point.cp||pointClass(point.cp)!=='infinite')return []
  return pointScreens(point,view).map(p=>{
    const dx=p.x-view.width/2,dy=p.y-view.height/2,n=Math.hypot(dx,dy),ux=dx/n,uy=dy/n
    return [{x:p.x-6*ux-4*uy,y:p.y-6*uy+4*ux},p,{x:p.x-6*ux+4*uy,y:p.y-6*uy-4*ux}]
  })
}
