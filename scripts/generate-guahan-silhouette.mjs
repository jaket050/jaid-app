// Generate a flat silhouette of the whole island, every municipality merged
// into one outline, for use as a static decorative element:
//   npm run build:silhouette   (or: node scripts/generate-guahan-silhouette.mjs)
//
// Reads src/data/guamMunicipalities.generated.js (never edited) and writes
// src/assets/guahan-silhouette.svg: one path, fill="currentColor", so CSS
// sets the color. Run it again if the GeoJSON ever changes.
//
// Steps:
//   1. Build a TopoJSON topology from the 19 municipalities. Its
//      quantization snaps points to a grid, which joins the shared borders
//      that no longer match point for point (the GeoJSON was rounded to 4
//      decimals and deduplicated side by side).
//   2. Merge every municipality into one MultiPolygon. Islets, such as Cocos
//      Island off Malesso', stay as their own polygons.
//   3. Project with the I Tåno' map's projection: Mercator fitted to a 440 by
//      720 box (src/components/GuahanMap.jsx), so the silhouette uses that
//      map's coordinates. The fit centers the island in the box, leaving
//      empty bands above and below, so the SVG's viewBox is cropped to the
//      island itself: it scales with no built-in padding, and its numbers
//      are still the map's.
//   4. Simplify each ring (Douglas-Peucker) with the smallest tolerance that
//      keeps the file under the size budget, so it keeps as much of the
//      coastline as fits.
import { writeFileSync } from 'node:fs'
import { geoMercator } from 'd3-geo'
import { topology } from 'topojson-server'
import { merge } from 'topojson-client'
import { guamMunicipalities } from '../src/data/guamMunicipalities.generated.js'

const OUT = new URL('../src/assets/guahan-silhouette.svg', import.meta.url)
const BOX = [440, 720]
// Bytes. Kept a little under 10KB.
const BUDGET = 9.5 * 1024
// Topology grid: 2,000 steps across the island's extent, about 25m. Fine
// enough to keep the coastline, coarse enough that the near matching shared
// borders snap together.
const QUANTIZATION = 2000

// ── 1 and 2: topology, then merge ──────────────────────────────────────
const topo = topology({ municipalities: guamMunicipalities }, QUANTIZATION)
const merged = merge(topo, topo.objects.municipalities.geometries)

// A merged municipality map has no real holes (none of the 19 surrounds
// water), so any hole is a sliver where two borders did not quite meet.
// They are dropped and counted.
let holesDropped = 0
const projection = geoMercator().fitSize(BOX, guamMunicipalities)
const outerRings = merged.coordinates.map((polygon) => {
  holesDropped += polygon.length - 1
  return polygon[0].map((lngLat) => projection(lngLat))
})

// ── 4: simplify ────────────────────────────────────────────────────────
function distToSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

// Douglas-Peucker on an open polyline; keeps both ends.
function simplifyLine(points, tolerance) {
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()
    let maxDist = 0
    let index = -1
    for (let i = first + 1; i < last; i++) {
      const d = distToSegment(points[i], points[first], points[last])
      if (d > maxDist) { maxDist = d; index = i }
    }
    if (maxDist > tolerance) {
      keep[index] = 1
      stack.push([first, index], [index, last])
    }
  }
  return points.filter((_, i) => keep[i])
}

// A closed ring is split at its two farthest apart points so each half
// simplifies as a line. At least a triangle is kept, so no islet vanishes.
function simplifyRing(ring, tolerance) {
  const pts = ring.slice(0, -1)
  if (pts.length <= 3) return pts
  let far = 0
  let best = 0
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1])
    if (d > best) { best = d; far = i }
  }
  const a = simplifyLine(pts.slice(0, far + 1), tolerance)
  const b = simplifyLine([...pts.slice(far), pts[0]], tolerance)
  const out = [...a.slice(0, -1), ...b.slice(0, -1)]
  if (out.length >= 3) return out
  // Too small to survive the tolerance: keep three spread points.
  const step = pts.length / 3
  return [pts[0], pts[Math.floor(step)], pts[Math.floor(2 * step)]]
}

// ── Path and file ──────────────────────────────────────────────────────
const round = (v) => Math.round(v * 10) / 10
const num = (v) => {
  const s = String(round(v))
  return s.startsWith('0.') ? s.slice(1) : s.startsWith('-0.') ? `-${s.slice(2)}` : s
}

// Relative commands, one decimal place: each move is taken from the rounded
// previous point, so rounding never drifts.
function pathData(rings) {
  let d = ''
  let points = 0
  let cx = 0
  let cy = 0
  for (const ring of rings) {
    const pts = ring.map(([x, y]) => [round(x), round(y)])
    d += `${d ? 'm' : 'M'}${num(pts[0][0] - cx)} ${num(pts[0][1] - cy)}`
    ;[cx, cy] = pts[0]
    let first = true
    for (const [x, y] of pts.slice(1)) {
      const dx = num(x - cx)
      const dy = num(y - cy)
      d += `${first ? 'l' : ' '}${dx}${dy.startsWith('-') ? '' : ' '}${dy}`
      first = false
      cx = x
      cy = y
    }
    d += 'z'
    // After z the pen returns to the ring's first point.
    ;[cx, cy] = pts[0]
    points += pts.length
  }
  return { d, points }
}

// The island's bounds, rounded outward to the path's 0.1 precision.
function viewBoxFor(rings) {
  const xs = rings.flat().map(([x]) => x)
  const ys = rings.flat().map(([, y]) => y)
  const x0 = Math.floor(Math.min(...xs) * 10) / 10
  const y0 = Math.floor(Math.min(...ys) * 10) / 10
  const x1 = Math.ceil(Math.max(...xs) * 10) / 10
  const y1 = Math.ceil(Math.max(...ys) * 10) / 10
  return [x0, y0, round(x1 - x0), round(y1 - y0)].join(' ')
}

const svgFor = (d, viewBox) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><path fill="currentColor" d="${d}"/></svg>\n`

function build(tolerance) {
  const rings = outerRings.map((ring) => simplifyRing(ring, tolerance))
  const { d, points } = pathData(rings)
  return { svg: svgFor(d, viewBoxFor(rings)), points, rings: rings.length }
}

// The smallest tolerance (most detail) whose file fits the budget.
let lo = 0.01
let hi = 20
if (Buffer.byteLength(build(hi).svg) > BUDGET) {
  console.error('generate-guahan-silhouette: cannot fit the budget even at the coarsest tolerance')
  process.exit(1)
}
for (let i = 0; i < 40; i++) {
  const mid = (lo + hi) / 2
  if (Buffer.byteLength(build(mid).svg) > BUDGET) lo = mid
  else hi = mid
}
const result = build(hi)
writeFileSync(OUT, result.svg)

const sourcePoints = outerRings.reduce((n, r) => n + r.length - 1, 0)
console.log(`Wrote src/assets/guahan-silhouette.svg`)
console.log(`  size:       ${(Buffer.byteLength(result.svg) / 1024).toFixed(1)} KB`)
console.log(`  points:     ${result.points} (from ${sourcePoints} on the merged outline)`)
console.log(`  polygons:   ${result.rings} (the island and its islets)`)
console.log(`  tolerance:  ${hi.toFixed(2)} map units (the island is 440 by 720)`)
console.log(`  holes:      ${holesDropped} sliver${holesDropped === 1 ? '' : 's'} dropped where borders did not quite meet`)
