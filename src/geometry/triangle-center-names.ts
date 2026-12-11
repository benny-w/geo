/* ETC names for the supported index range, including X(30) at infinity.
 * Reference: https://faculty.evansville.edu/ck6/encyclopedia/ETC.html
 */
const names: readonly string[] = [
  "Incenter", // 1
  "Centroid", // 2
  "Circumcenter", // 3
  "Orthocenter", // 4
  "Nine-point center", // 5
  "Symmedian point (Lemoine point, Grebe point)", // 6
  "Gergonne point", // 7
  "Nagel point", // 8
  "Mittenpunkt", // 9
  "Spieker center", // 10
  "Feuerbach point", // 11
  "{X(1),X(5)}-harmonic conjugate of X(11)", // 12
  "1st isogonic center (Fermat point, Torricelli point)", // 13
  "2nd isogonic center", // 14
  "1st isodynamic point", // 15
  "2nd isodynamic point", // 16
  "1st Napoleon point", // 17
  "2nd Napoleon point", // 18
  "Clawson point", // 19
  "De Longchamps point", // 20
  "Schiffler point", // 21
  "Exeter point", // 22
  "Far-out point", // 23
  "Perspector of ABC and orthic-of-orthic triangle", // 24
  "Homothetic center of orthic and tangential triangles", // 25
  "Circumcenter of the tangential triangle", // 26
  "Cevapoint of orthocenter and Clawson center", // 27
  "Cevapoint of X(19) and X(25)", // 28
  "Cevapoint of incenter and orthocenter", // 29
  "Euler infinity point", // 30
  "2nd power point", // 31
  "3rd power point", // 32
  "Perspector of the orthic and intangents triangles", // 33
  "X(4)-Beth conjugate of X(4)", // 34
  "{X(1),X(3)}-harmonic conjugate of X(36)", // 35
  "Inverse-in-circumcircle of incenter", // 36
  "Crosspoint of incenter and centroid", // 37
  "Crosspoint of X(1) and X(75)", // 38
  "Brocard midpoint", // 39
  "Bevan point", // 40
  "X(6)-Ceva conjugate of X(31)", // 41
  "Crosspoint of incenter and symmedian point", // 42
  "X(6)-Ceva conjugate of X(1)", // 43
  "X(6)-line conjugate of X(1)", // 44
  "X(9)-Beth conjugate of X(1)", // 45
  "X(4)-Ceva conjugate of X(1)", // 46
  "X(110)-Beth conjugate of X(34)", // 47
  "Crosspoint of X(1) and X(63)", // 48
  "Center of sine-triple-angle circle", // 49
  "X(74)-Ceva conjugate of X(184)", // 50
  "Centroid of orthic triangle", // 51
  "Orthocenter of orthic triangle", // 52
  "Symmedian point of orthic triangle", // 53
  "Kosnita point", // 54
  "Insimilicenter(circumcircle, incircle)", // 55
  "Exsimilicenter(circumcircle, incircle)", // 56
  "Isogonal conjugate of X(9)", // 57
  "Isogonal conjugate of X(10)", // 58
  "Isogonal conjugate of X(11)", // 59
  "Isogonal conjugate of X(12)", // 60
  "Isogonal conjugate of X(17)", // 61
  "Isogonal conjugate of X(18)", // 62
  "Isogonal conjugate of X(19)", // 63
  "Isogonal conjugate of X(20)", // 64
  "Orthocenter of the intouch triangle", // 65
  "Isogonal conjugate of X(22)", // 66
  "Isogonal conjugate of X(23)", // 67
  "Prasolov point", // 68
  "Symmedian point of the anticomplementary triangle", // 69
  "Isogonal conjugate of X(26)", // 70
  "Isogonal conjugate of X(27)", // 71
  "Isogonal conjugate of X(28)", // 72
  "Crosspoint of incenter and circumcenter", // 73
  "Isogonal conjugate of Euler infinity point", // 74
  "Isotomic conjugate of incenter", // 75
  "3rd Brocard point", // 76
  "Isogonal conjugate of X(33)", // 77
  "Isogonal conjugate of X(34)", // 78
  "Isogonal conjugate of X(35)", // 79
  "Reflection of incenter in Feuerbach point", // 80
  "Cevapoint of incenter and symmedian point", // 81
  "Isogonal conjugate of X(38)", // 82
  "Cevapoint of centroid and symmedian point", // 83
  "Isogonal conjugate of X(40)", // 84
  "Isotomic conjugate of X(9)", // 85
  "Cevapoint of incenter and centroid", // 86
  "X(2)-cross conjugate of X(1)", // 87
  "Isogonal conjugate of X(44)", // 88
  "Isogonal conjugate of X(45)", // 89
  "X(3)-cross conjugate of X(1)", // 90
  "Isogonal conjugate of X(47)", // 91
  "Cevapoint of incenter and Clawson point", // 92
  "Isogonal conjugate of X(49)", // 93
  "Isogonal conjugate of X(50)", // 94
  "Cevapoint of centroid and circumcenter", // 95
  "Isogonal conjugate of X(52)", // 96
  "Isogonal conjugate of X(53)", // 97
  "Tarry point", // 98
  "Steiner point", // 99
  "Anticomplement of Feuerbach point", // 100
  "Ψ(incenter, symmedian point)", // 101
  "Λ(incenter, orthocenter)", // 102
  "Antipode of X(101)", // 103
  "Antipode of X(100)", // 104
  "Λ(incenter, symmedian point)", // 105
  "Λ(incenter, centroid)", // 106
  "Ψ(symmedian point, orthocenter)", // 107
  "Ψ(circumcenter, incenter)", // 108
  "Ψ(incenter, circumcenter)", // 109
  "Focus of Kiepert parabola", // 110
  "Parry point", // 111
  "Ψ(orthocenter, symmedian point)", // 112
  "Jerabek antipode", // 113
  "Kiepert antipode", // 114
  "Center of Kiepert hyperbola", // 115
  "Midpoint of X(4) and X(103)", // 116
  "Midpoint of X(4) and X(109)", // 117
  "Midpoint of X(4) and X(101)", // 118
  "Feuerbach antipode", // 119
  "X(105)-of-medial-triangle", // 120
  "X(106)-of-medial-triangle", // 121
  "X(107)-of-medial-triangle", // 122
  "X(108)-of-medial-triangle", // 123
  "X(109)-of-medial-triangle", // 124
  "Center of Jerabek hyperbola", // 125
  "X(111)-of-medial-triangle", // 126
  "X(112)-of-medial-triangle", // 127
  "X(74)-of-orthic-triangle", // 128
  "X(98)-of-orthic-triangle", // 129
  "X(99)-of-orthic-triangle", // 130
  "Intersection of lines X(3)X(125) and X(4)X(135)", // 131
  "X(2)X(107)∩X(4)X(32)", // 132
  "Intersection of lines X(4)X(74) and X(5)X(122)", // 133
  "X(107)-of-orthic-triangle", // 134
  "Intersection of line X(4)X(131) and X(25)X(114)", // 135
  "Intersection of line X(4)X(110) and X(25)X(132)", // 136
  "X(110)-of-orthic-triangle", // 137
  "X(111)-of-orthic-triangle", // 138
  "X(112)-of-orthic-triangle", // 139
  "Midpoint of X(3) and X(5)", // 140
  "Complement of symmedian point", // 141
  "Complement of X(9)", // 142
  "Nine-point center of orthic triangle", // 143
  "Anticomplement of X(7)", // 144
  "Anticomplement of Nagel point", // 145
  "Reflection of X(20) in X(110)", // 146
  "Tarry point of anticomplementary triangle", // 147
  "Steiner point of anticomplementary triangle", // 148
  "Reflection of X(20) in X(104)", // 149
  "Reflection of X(20) in X(103)", // 150
  "Reflection of X(20) in X(109)", // 151
  "Reflection of X(20) in X(101)", // 152
  "Reflection of X(20) in X(100)", // 153
  "X(3)-Ceva conjugate of X(6)", // 154
  "Eigencenter of orthic triangle", // 155
  "X(5)-of-tangential-triangle", // 156
  "X(6)-of-tangential-triangle", // 157
  "X(19)-cross conjugate of X(92)", // 158
  "X(9)-of-tangential-triangle", // 159
  "X(37)-of-tangential-triangle", // 160
  "X(63)-of-tangential-triangle", // 161
  "Cevapoint of X(108) and X(109)", // 162
  "Trilinear product X(6)*X(110)", // 163
  "Incenter of excentral triangle", // 164
  "Centroid of the excentral triangle", // 165
  "Gergonne point of excentral triangle", // 166
  "Nagel point of excentral triangle", // 167
  "Mittenpunkt of excentral triangle", // 168
  "X(85)-Ceva conjugate of X(1)", // 169
  "X(9)-Aleph conjugate of X(9)", // 170
  "{X(2), X(31)}-harmonic conjugate of X(238)", // 171
  "Trilinear product X(6)*X(171)", // 172
  "Congruent isoscelizers point", // 173
  "Yff center of congruence", // 174
  "Isoperimetric point", // 175
  "Equal detour point", // 176
  "1st mid-arc point", // 177
  "2nd mid-arc point", // 178
  "1st Ajima-Malfatti point", // 179
  "2nd Ajima-Malfatti point", // 180
  "Apollonius point", // 181
  "Midpoint of Brocard diameter", // 182
  "Trilinear product X(75)X(182)", // 183
  "Inverse of X(125) in the Brocard circle", // 184
  "Nagel point of the orthic triangle", // 185
  "Inverse-in-circumcircle of X(4)", // 186
  "Inverse-in-circumcircle of X(6) (Schoute center)", // 187
  "2nd mid-arc point of anticomplementary triangle", // 188
  "Cyclocevian conjugate of X(8)", // 189
  "Yff parabolic point", // 190
  "X(10)-Ceva conjugate of X(1)", // 191
  "X(1)-Ceva conjugate of X(2) (congruent parallelians point)", // 192
  "X(4)-Ceva conjugate of X(2)", // 193
  "X(6)-Ceva conjugate of X(2)", // 194
  "X(5)-Ceva conjugate of X(3)", // 195
  "X(7)-Ceva conjugate of X(4)", // 196
  "X(8)-Ceva conjugate of X(6)", // 197
  "X(9)-Ceva conjugate of X(6)", // 198
  "X(10)-Ceva conjugate of X(6)", // 199
  "X(8)-Ceva conjugate of X(9)", // 200
]

export function triangleCenterName(index: number): string | undefined {
  return Number.isInteger(index) && index >= 1 && index <= names.length ? names[index - 1] : undefined
}

export function triangleCenterLabel(index: number): string | undefined {
  const name = triangleCenterName(index)
  return name ? `X(${index}): ${name}${index === 30 ? ' (at infinity; use CP vertices)' : ''}` : undefined
}
