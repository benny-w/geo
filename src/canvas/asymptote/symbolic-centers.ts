/* Asymptote triangle-center formulas corresponding to geometry/triangle-center-catalog.ts.
 * ETC coordinates: https://faculty.evansville.edu/ck6/encyclopedia/ETC.html
 */
import type { HelperWriter } from './symbolic-construction-helpers'

export const centerHelpers: Readonly<Record<string, HelperWriter>> = {
  geoTriangleWeight: name => `triple ${name}(int index, real[] sides, int i, real area) {
  real[] squares, cosine, sine, cos2, sin2, cos3, sin3, difference;
  real[] cosHalf, sinHalf, tanHalf, plusOmega, euler, orthic, halfDifference, malfatti, doubleDenominators;
  for (real s : sides) squares.push(s*s);
  real tanOmega = 2area/(squares[0]+squares[1]+squares[2]);
  for (int h = 0; h < 3; ++h) {
    int j = (h+1)%3, k = (h+2)%3;
    real x = max(-1,min(1,(squares[j]+squares[k]-squares[h])/(2*sides[j]*sides[k])));
    real y = area/(sides[j]*sides[k]);
    cosine.push(x); sine.push(y);
    cos2.push(2x*x-1); sin2.push(2x*y); cos3.push(x*(4x*x-3)); sin3.push(y*(4x*x-1));
    cosHalf.push(x >= 0 ? sqrt((1+x)/2) : y/sqrt(2*(1-x)));
    sinHalf.push(x <= 0 ? sqrt((1-x)/2) : y/sqrt(2*(1+x)));
    tanHalf.push(sinHalf[h]/cosHalf[h]); plusOmega.push(x-y*tanOmega);
  }
  real sin2Sum = 0, tan2Numerator = 0;
  for (int h = 0; h < 3; ++h) {
    int j = (h+1)%3, k = (h+2)%3;
    real x = cosine[h], y = sine[h];
    difference.push(cosine[j]*cosine[k]+sine[j]*sine[k]);
    euler.push(x-2*cosine[j]*cosine[k]);
    orthic.push(x*(cosine[j]*x+sine[j]*y)*(cosine[k]*x+sine[k]*y));
    halfDifference.push(cosHalf[j]+cosHalf[k]-cosHalf[h]);
    malfatti.push((1+cosHalf[h])/(1+cosHalf[h]+(1+cosHalf[j])*(1+cosHalf[k])));
    doubleDenominators.push(2*sin2[h]^2-sin2[j]^2-sin2[k]^2);
    sin2Sum += sin2[h];
    tan2Numerator += sin2[h]*cos2[j]*cos2[k];
  }
  int j = (i+1)%3, k = (i+2)%3;
  real a = sides[i], b = sides[j], c = sides[k];
  real a2 = squares[i], b2 = squares[j], c2 = squares[k];
  real ca = cosine[i], cb = cosine[j], cc = cosine[k], sa = sine[i];
  real u = sin2[i], v = sin2[j], w = sin2[k];
  triple direct(real x, bool barycentric=false) { return (x,1,barycentric ? 1 : 0); }
  triple ratio(real x, real y, bool barycentric=false) { return (x,y,barycentric ? 1 : 0); }
  real clean(real x) { return abs(x) <= 128realEpsilon ? 0 : x; }
  real da = b2+c2-a2, db = c2+a2-b2, dc = a2+b2-c2;
  if (index == 6) return direct(a2,true);
  if (index == 7) return ratio(1,b+c-a,true);
  if (index == 8) return direct(b+c-a,true);
  if (index == 9) return direct(a*(b+c-a),true);
  if (index == 10) return direct(b+c,true);
  if (index == 11) return direct((b+c-a)*(b-c)^2,true);
  if (index == 12) return direct((b+c)^2*(c+a-b)*(a+b-c),true);
  if (index == 15) return direct(a2*(2area+sqrt(3)*da),true);
  if (index == 16) return direct(a2*(2area-sqrt(3)*da),true);
  if (index == 17) return direct((2sqrt(3)*area+db)*(2sqrt(3)*area+dc),true);
  if (index == 18) return direct((2sqrt(3)*area-db)*(2sqrt(3)*area-dc),true);
  if (index == 19) return direct(a*db*dc,true);
  if (index == 21) return ratio(a*(b+c-a),b+c,true);
  if (index == 22) return direct(a2*(b2*b2+c2*c2-a2*a2),true);
  if (index == 23) return direct(a2*(b2*b2+c2*c2-a2*a2-b2*c2),true);
  if (index == 24) return direct(a2*(da*da-2b2*c2)*db*dc,true);
  if (index == 25) return direct(a2*db*dc,true);
  if (index == 39) return direct(a2*(b2+c2),true);
  if (index == 26) return direct(a2 * (b2 * cos2[j] + c2 * cos2[k] - a2 * cos2[i]), true);
  if (index == 27) return ratio(1, ca * (b + c));
  if (index == 28) return ratio(sa, ca * (b + c));
  if (index == 29) return ratio(1, ca * (cb + cc));
  if (index == 31) return direct(a2);
  if (index == 32) return direct(a * a2);
  if (index == 33) return ratio(1 + ca, ca);
  if (index == 34) return ratio(1 - ca, ca);
  if (index == 35) return direct(1 + 2 * ca);
  if (index == 36) return direct(clean(1 - 2 * ca));
  if (index == 37) return direct(b + c);
  if (index == 38) return direct(b2 + c2);
  if (index == 41) return direct(a2 * (b + c - a));
  if (index == 42) return direct(a * (b + c));
  if (index == 43) return direct(a * (b + c) - b * c);
  if (index == 44) return direct(clean(b + c - 2 * a));
  if (index == 45) return direct(2 * b + 2 * c - a);
  if (index == 46) return direct(cb + cc - ca);
  if (index == 47) return direct(cos2[i]);
  if (index == 48) return direct(sin2[i]);
  if (index == 49) return direct(cos3[i]);
  if (index == 50) return direct(clean(sin3[i]));
  if (index == 51) return direct(a2 * difference[i]);
  if (index == 52) return direct(cos2[i] * difference[i]);
  if (index == 53) return ratio(sa * difference[i], ca);
  if (index == 54) return ratio(1, difference[i]);
  if (index == 55) return direct(a * (b + c - a));
  if (index == 56) return ratio(a, b + c - a);
  if (index == 57) return ratio(1, b + c - a);
  if (index == 58) return ratio(a, b + c);
  if (index == 59) return ratio(1, 1 - difference[i]);
  if (index == 60) return ratio(1, 1 + difference[i]);
  if (index == 61) return direct((sqrt(3) * sa + ca) / 2);
  if (index == 62) return direct((sqrt(3) * sa - ca) / 2);
  if (index == 63) return direct(ca, true);
  if (index == 64) return ratio(1, ca - cb * cc);
  if (index == 65) return direct(cb + cc);
  if (index == 66) return ratio(1, b2 * b2 + c2 * c2 - a2 * a2, true);
  if (index == 67) return ratio(1, b2 * b2 + c2 * c2 - a2 * a2 - b2 * c2, true);
  if (index == 68) return ratio(b2 + c2 - a2, (b2 + c2 - a2)^2 - 2 * b2 * c2, true);
  if (index == 69) return direct(b2 + c2 - a2, true);
  if (index == 70) return ratio(1, b2 * cos2[j] + c2 * cos2[k] - a2 * cos2[i], true);
  if (index == 71) return direct((b + c) * ca);
  if (index == 72) return direct((b + c) * ca, true);
  if (index == 73) return direct((cb + cc) * ca);
  if (index == 74) return ratio(1, ca - 2 * cb * cc);
  if (index == 75) return direct(1 / a, true);
  if (index == 76) return direct(1 / a2, true);
  if (index == 77) return ratio(ca, 1 + ca);
  if (index == 78) return ratio(ca, 1 - ca);
  if (index == 79) return ratio(1, 1 + 2 * ca);
  if (index == 80) return ratio(1, 1 - 2 * ca);
  if (index == 81) return ratio(1, b + c);
  if (index == 82) return ratio(1, b2 + c2);
  if (index == 83) return ratio(1, b2 + c2, true);
  if (index == 84) return ratio(1, cb + cc - ca - 1);
  if (index == 85) return ratio(b * c, b + c - a, true);
  if (index == 86) return ratio(1, b + c, true);
  if (index == 87) return ratio(1, a * (b + c) - b * c);
  if (index == 88) return ratio(1, b + c - 2 * a);
  if (index == 89) return ratio(1, 2 * b + 2 * c - a);
  if (index == 90) return ratio(1, cb + cc - ca);
  if (index == 91) return ratio(1, cos2[i]);
  if (index == 92) return ratio(1, ca, true);
  if (index == 93) return ratio(1, cos3[i]);
  if (index == 94) return ratio(1, sin3[i]);
  if (index == 95) return ratio(b2 * c2, difference[i]);
  if (index == 96) return ratio(1, cos2[i] * difference[i]);
  if (index == 97) return ratio(ca, sa * difference[i]);
  if (index == 98) return ratio(1, b2 * b2 + c2 * c2 - a2 * (b2 + c2), true);
  if (index == 99) return ratio(1, b2 - c2, true);
  if (index == 100) return direct((a - b) * (a - c));
  if (index == 101) return direct(a * (a - b) * (a - c));
  if (index == 102) return ratio(a2, 2 * a2 * a2 - (b + c) * a * a2 - (b - c)^2 * a2 +
      (b - c)^2 * (b + c) * a - (b2 - c2)^2, true);
  if (index == 103) return ratio(a2, 2 * a * a2 - a2 * (b + c) - (b - c)^2 * (b + c), true);
  if (index == 104) return ratio(1, cb + cc - 1);
  if (index == 105) return ratio(1, b2 + c2 - a * (b + c));
  if (index == 106) return ratio(a, 2 * a - b - c);
  if (index == 107) return ratio(1, (b2 - c2) * (b2 + c2 - a2)^2, true);
  if (index == 108) return ratio(1, (b - c) * (b + c - a) * (b2 + c2 - a2));
  if (index == 109) return ratio(a, cb - cc);
  if (index == 110) return ratio(a, b2 - c2);
  if (index == 111) return ratio(a, 2 * a2 - b2 - c2);
  if (index == 112) return ratio(a, (b2 - c2) * (b2 + c2 - a2));
  if (index == 113) return direct(euler[i] * (sine[k] * euler[j] + sine[j] * euler[k]), true);
  if (index == 114) return direct(plusOmega[i] * (b * plusOmega[k] + c * plusOmega[j]), true);
  if (index == 115) return direct((b2 - c2)^2, true);
  if (index == 116) return direct((b - c)^2 * (b2 + b * c + c2 - a * (b + c)), true);
  if (index == 125) return direct((b2 + c2 - a2) * (b2 - c2)^2, true);
  if (index == 128) return ratio((cos2[j] + cos2[k]) * (1 + 2 * cos2[i]) * (cos2[i] + 2 * cos2[j] * cos2[k]), ca);
  if (index == 129) return direct(2 * sa * (v + w) * (v^4 + w^4 - u * u * (v * v + w * w)) *
      (u^4 + u * u * (v * w - v * v - w * w) + v * w * (v - w)^2));
  if (index == 130) return direct(sa * (v + w) * (v - w)^2 * (u * u + v * w));
  if (index == 131) return ratio((2 * tan2Numerator - sin2Sum * cos2[i] * (cos2[j] + cos2[k])) *
      (tan2Numerator - sin2Sum * cos2[j] * cos2[k]), ca);
  if (index == 132) return ratio((u * u + (v - w)^2 + u * (u - v - w)) * (v * v + w * w - u * (v + w)), ca);
  if (index == 133) return ratio(((v - w)^2 + u * (v + w) - 2 * v * w) * (2 * u - v - w), ca);
  if (index == 134) return direct(2 * sa * (v * v - w * w) * (v * v + w * w - u * u)^2 *
      (w * (u * u - v * v) * (u * u + v * v - w * w)^2 -
        v * (u * u - w * w) * (u * u + w * w - v * v)^2));
  if (index == 135) return ratio(cos2[i] * (v * cos2[k] * (cos2[j] - cos2[i]) + w * cos2[j] * (cos2[i] - cos2[k])),
      ca * (cos2[i] - cos2[k]) * (cos2[j] - cos2[i]));
  if (index == 136) return ratio((b2 - c2)^2 * ((b2 + c2 - a2)^2 - 2 * b2 * c2), a2 - b2 - c2, true);
  if (index == 137) return ratio((v + w) * (v - w)^2 * (u * u - v * v - w * w - v * w), ca);
  if (index == 138) return ratio(doubleDenominators[i] * (v * doubleDenominators[k] + w * doubleDenominators[j]), ca);
  if (index == 139) return ratio((v + w) * (v - w)^2 * (v * v + w * w - u * u) *
      (v^4 + w^4 - u^4 + v * w * (v * v + w * w - u * u)), ca);
  if (index == 140) return direct(2 * ca + difference[i]);
  if (index == 141) return direct(b2 + c2, true);
  if (index == 142) return direct(a * (b + c) - (b - c)^2, true);
  if (index == 143) return direct((1 - 2 * cos2[i]) * difference[i]);
  if (index == 144) return direct(tanHalf[j] + tanHalf[k] - tanHalf[i], true);
  if (index == 145) return direct(3 * a - b - c, true);
  if (index == 146) return direct(-a * euler[j] * euler[k] + b * euler[k] * euler[i] + c * euler[i] * euler[j], true);
  if (index == 147) return direct(a * plusOmega[j] * plusOmega[k] - b * plusOmega[k] * plusOmega[i] - c * plusOmega[i] * plusOmega[j], true);
  if (index == 148) return direct(a2 * a2 - (b2 - c2)^2 + b2 * c2 - a2 * (b2 + c2), true);
  if (index == 154) return direct(a2 * (ca - cb * cc));
  if (index == 155) return direct(ca * (cb * cb + cc * cc - ca * ca));
  if (index == 157) return direct(a * (b * b2 * cb + c * c2 * cc - a * a2 * ca));
  if (index == 158) return ratio(1, ca * ca);
  if (index == 159) return direct(a * ((a2 + b2 + c2) * u + (c2 - b2 - a2) * v + (b2 - c2 - a2) * w));
  if (index == 160) return direct(a * ((b2 + c2) * u + (c2 - a2) * v + (b2 - a2) * w));
  if (index == 161) return direct(a * ((a2 + b2 + c2) * u * u + (c2 - b2 - a2) * v * v + (b2 - c2 - a2) * w * w));
  if (index == 162) return ratio(1, (b2 - c2) * (b2 + c2 - a2));
  if (index == 163) return ratio(a2, b2 - c2);
  if (index == 164) return direct(sinHalf[j] + sinHalf[k] - sinHalf[i]);
  if (index == 165) return direct(tanHalf[j] + tanHalf[k] - tanHalf[i]);
  if (index == 166) return direct(tanHalf[i] / halfDifference[i] - tanHalf[j] / halfDifference[j] - tanHalf[k] / halfDifference[k]);
  if (index == 167) return direct(tanHalf[j] * halfDifference[j] + tanHalf[k] * halfDifference[k] - tanHalf[i] * halfDifference[i]);
  if (index == 168) return direct(b / (1 - sinHalf[j]) + c / (1 - sinHalf[k]) - a / (1 - sinHalf[i]));
  if (index == 169) return direct(-sa * cosHalf[i]^2 + sine[j] * cosHalf[j]^2 + sine[k] * cosHalf[k]^2);
  if (index == 170) return direct(-tanHalf[i] / cosHalf[i]^2 + tanHalf[j] / cosHalf[j]^2 + tanHalf[k] / cosHalf[k]^2);
  if (index == 171) return direct(a2 + b * c);
  if (index == 172) return direct(a * a2 + a * b * c);
  if (index == 173) return direct(cosHalf[j] + cosHalf[k] - cosHalf[i]);
  if (index == 174) return direct(sinHalf[i], true);
  if (index == 175) return ratio(cosHalf[j] * cosHalf[k] - cosHalf[i], cosHalf[i]);
  if (index == 176) return ratio(cosHalf[j] * cosHalf[k] + cosHalf[i], cosHalf[i]);
  if (index == 177) return ratio(cosHalf[j] + cosHalf[k], cosHalf[i]);
  if (index == 178) return direct(cosHalf[j] + cosHalf[k], true);
  if (index == 179) return ratio(1, ((1 + cosHalf[i]) / 2)^2);
  if (index == 180) return direct(malfatti[j] + malfatti[k] - malfatti[i]);
  if (index == 181) return direct(a2 * (1 + difference[i]));
  if (index == 182) return direct(ca + sa * tanOmega);
  if (index == 183) return direct(b2 * c2 * (ca + sa * tanOmega));
  if (index == 184) return direct(a2 * ca);
  if (index == 185) return direct(ca * (cb * cb + cc * cc));
  if (index == 186) return ratio(4 * ca * ca - 1, ca);
  if (index == 187) return direct(a * (2 * a2 - b2 - c2));
  if (index == 188) return direct(cosHalf[i], true);
  if (index == 189) return ratio(1, cb + cc - ca - 1, true);
  if (index == 190) return ratio(1, b - c, true);
  if (index == 191) return direct((b + c - a) * (a * b + b * c + c * a) + b * b2 + c * c2 - a * a2);
  if (index == 192) return direct(a * (b + c) - b * c, true);
  if (index == 193) return direct(3 * a2 - b2 - c2, true);
  if (index == 194) return direct(a2 * (b2 + c2) - b2 * c2, true);
  if (index == 195) return direct(ca * (orthic[j] + orthic[k] - orthic[i]));
  if (index == 196) return ratio((cb + cc - ca - 1) * tanHalf[i], ca);
  if (index == 197) return direct(a * (-a2 * tanHalf[i] + b2 * tanHalf[j] + c2 * tanHalf[k]));
  if (index == 198) return direct(a * (cb + cc - ca - 1));
  if (index == 199) return direct(a * (b2 * b2 + c2 * c2 - a2 * a2 + (b2 + c2 - a2) * (a * b + b * c + c * a)));
  if (index == 200) return direct((b + c - a)^2);
  return direct(0);
}`,
  geoIsogonic: name => `pair ${name}(pair a,pair b,pair c,bool inward) {
  pair[] points = {a,b,c};
  pair[] directions;
  pair u = b-a, v = c-a;
  real h = ((u.x*v.y-u.y*v.x > 0) == inward ? 1 : -1)*sqrt(3)/2;
  for (int i = 0; i < 3; ++i) {
    pair p = points[(i+1)%3], q = points[(i+2)%3];
    directions.push((p+q)/2 + (0,h)*(q-p)-points[i]);
  }
  for (int i = 0; i < 3; ++i) for (int j = i+1; j < 3; ++j) {
    pair u = directions[i], v = directions[j], d = points[j]-points[i];
    real determinant = u.x*v.y-u.y*v.x;
    if (abs(determinant) > 128realEpsilon*length(b-a)*length(c-a))
      return points[i]+u*(d.x*v.y-d.y*v.x)/determinant;
  }
  return a;
}`,
  geoTriangleCenter: (name, require) => `pair ${name}(pair a,pair b,pair c,int index) {
  if (index == 1) return ${require('geoIncenter')}(a,b,c);
  if (index == 2) return a+(b-a+c-a)/3;
  if (index == 3 || index == 4 || index == 5 || index == 20 || index == 40) {
    pair o = ${require('geoCircumcenter')}(a,b,c);
    pair h = a+(b-o)+(c-o);
    if (index == 3) return o;
    if (index == 4) return h;
    if (index == 5) return (o+h)/2;
    if (index == 20) return 2o-h;
    return 2o-${require('geoIncenter')}(a,b,c);
  }
  if (index == 13 || index == 14) return ${require('geoIsogonic')}(a,b,c,index==14);
  if ((index >= 117 && index <= 124) || index == 126 || index == 127)
    return ${name}((b+c)/2,(c+a)/2,(a+b)/2,index-15);
  if (index >= 149 && index <= 153) {
    int[] mirrors = {104,103,109,101,100};
    return 2*${name}(a,b,c,mirrors[index-149])-${name}(a,b,c,20);
  }
  if (index == 156) return (${name}(a,b,c,26)+${name}(a,b,c,155))/2;

  pair ab = b-a, ac = c-a;
  real x = length(b-c), y = length(ac), z = length(ab), s = max(x,max(y,z));
  real[] sides = {x/s,y/s,z/s};
  real area = abs(ab.x*ac.y-ab.y*ac.x)/(s*s);
  triple[] coordinates;
  for (int i = 0; i < 3; ++i) coordinates.push(${require('geoTriangleWeight')}(index,sides,i,area));
  real[] weights;
  for (int i = 0; i < 3; ++i) {
    triple w = coordinates[i];
    real v = coordinates[(i+1)%3].y, u = coordinates[(i+2)%3].y;
    weights.push(w.x*(w.z==1 ? 1 : sides[i])*(abs(v)<=128realEpsilon ? 0 : v)*(abs(u)<=128realEpsilon ? 0 : u));
  }
  return a+(weights[1]*ab+weights[2]*ac)/(weights[0]+weights[1]+weights[2]);
}`,
}
