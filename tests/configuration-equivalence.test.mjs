/* Congruence ignores rigid motions and reflection while retaining scale and labels. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moduleUrl } from './helpers/load-source.mjs'
const { configurationDistances, configurationSignature, configurationCenter, sameConfiguration } = await import(moduleUrl('src/geometry/configuration-equivalence.ts'))

test('ordered pairwise distances identify translations, rotations, reflections and collapsed figures', () => {
  for (const points of [[], [{ x: 2, y: 3 }], [{ x: 1, y: 1 }, { x: 1, y: 1 }],
    [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 4 }, { x: 2, y: 2 }]]) {
    const signature = configurationDistances(points)
    for (const reflect of [1, -1]) {
      const angle = 0.7, c = Math.cos(angle), s = Math.sin(angle)
      const transformed = points.map(({ x, y }) => ({ x: 12 + c * x - s * reflect * y, y: -8 + s * x + c * reflect * y }))
      assert.ok(sameConfiguration(signature, configurationDistances(transformed)))
    }
  }
})

test('all eight checkbox combinations independently preserve position, orientation and handedness', () => {
  const points = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 4 }]
  const center = configurationCenter(points)
  const translated = points.map(p => ({ x: p.x + 8, y: p.y - 5 }))
  const rotated = points.map(p => ({ x: center.x - (p.y - center.y), y: center.y + (p.x - center.x) }))
  const mirrored = points.map(p => ({ x: p.x, y: 2 * center.y - p.y }))
  for (let mask = 0; mask < 8; mask++) {
    const options = { countTranslations: !!(mask & 1), countRotations: !!(mask & 2), countReflections: !!(mask & 4) }
    const signature = configurationSignature(points, options)
    assert.equal(sameConfiguration(signature, configurationSignature(translated, options)), !options.countTranslations)
    assert.equal(sameConfiguration(signature, configurationSignature(rotated, options)), !options.countRotations)
    assert.equal(sameConfiguration(signature, configurationSignature(mirrored, options)), !options.countReflections)
  }
})

test('differently sized, differently shaped and differently labeled figures remain distinct', () => {
  const points = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 4 }]
  const signature = configurationDistances(points)
  assert.equal(sameConfiguration(signature, configurationDistances(points.map(p => ({ x: 2 * p.x, y: 2 * p.y })))), false)
  assert.equal(sameConfiguration(signature, configurationDistances([points[0], points[2], points[1]])), false)
  assert.equal(sameConfiguration(signature, configurationDistances([...points, { x: 1, y: 1 }])), false)
  assert.equal(sameConfiguration(signature, configurationDistances([points[0], points[1], { x: 1, y: 4 }])), false)
})
