// THINGS THAT STAND IN THE WORLD — the bed; the buildings drawn so far (the
// cooking fire, the drying rack, the tanning rack, the charcoal pit); and what
// lies on the ground, by its kind (plants, branches, wood, rock, hide,
// firewood). Each is BUILT FROM ITS MATERIALS and drawn the way the figure is
// — paper, a bold outline, hairlines inside — in the item icons' three tones
// (paper, hatch, ink).
// THE WORLD IS THE HEAD'S CUBE: its two ground ways are the tile lattice's two
// slanted lines, `a` down to the right and `b` up to the right, and height `h`
// goes straight up the screen — one lattice edge long each. A point is
// [a, b, h] in edges.
// A thing is worked out ONCE, into PARTS laid far to near (near is more `a`,
// less `b`). A part is its `ops`, already on the screen and in edges from the
// thing's own ground middle — ["fill", tone, outlines] or ["stroke", tone,
// width, lines, closed], the tone "paper" or "ink" (hatch is ink in stripes) —
// what it `casts`: the corners of its solids (`hulls`), its sticks (`lines`,
// each with its width) and its flat shapes' outlines (`flats`), still in the
// world, for its shadow — and
// its `edge`: its outlines (`rims`) and its sticks (`lines`, each [a, b,
// width]) on the screen, for the light to catch.
// THE LIGHTS a thing stands under are the figure's: each { x, y, colour, k } —
// how far a point's shadow falls on the screen per px of its height, the
// shadow's colour, and how strongly the light shades (0 to 1). A thing casts
// its shadow under each, wears the figure's own HATCHED BAND outside every
// edge of its outline that faces one (figure.js litBand), and its faces take
// their tones from the first of them (the sun by day, the moon by night).
import { stripes, litBand, pxScale, LIT_REACH, LIT_MIN, VIEWS } from "./figure.js"

const S3 = 0.8660254
const TAU = Math.PI * 2
// THE LINES, in edges: the outline, and the hairline inside it
const WT = 1 / 35
const THIN = WT * 0.22
// THE HATCH: stripe to stripe, and a stripe's own width
const HATCH_PITCH = WT * 2.1
const HATCH_WIDE = WT * 0.95
// the way to the eye, and THE SUN a thing is worked out under where none is
// given: where a point's shadow lands on the ground per edge of its height,
// in a and b (low on the left, a little behind the thing)
const EYE = [0.57735, -0.57735, 0.57735]
const SUN = [0.41, 0.17]
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k)
const sub = (a, b) => a.map((v, i) => v - b[i])
const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = a => {
  const l = Math.hypot(...a) || 1
  return a.map(v => v / l)
}
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const rng = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
// a flat point set's hull, in turn
const hull2 = pts => {
  const P = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const run = l => {
    const o = []
    for (const p of l) {
      while (o.length >= 2 && cr(o[o.length - 2], o[o.length - 1], p) <= 1e-9) o.pop()
      o.push(p)
    }
    o.pop()
    return o
  }
  return [...run(P), ...run([...P].reverse())]
}
// a circle on the screen, as an outline
const disc = (x, y, r, n = 14) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r])
// a curve through four points (start, two handles, end), as a line's points after its start
const curve = (p0, p1, p2, p3, n = 10) =>
  Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n
    const u = 1 - t
    return [0, 1].map(k => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k])
  })

// ── THE MATERIALS' TONES ────────────────────────────────────────────
// Each answers a face's tone from how squarely it meets the light.
const WOOD = d => (d > -0.12 ? "paper" : "hatch") // pale, its far side hatched
const STONE = d => (d > 0.5 ? "paper" : d > -0.1 ? "hatch" : "ink") // three-toned, its far side black

// a convex solid's faces: every plane with all its corners on one side
function facesOf(pts) {
  const out = []
  const seen = new Set()
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++)
      for (let k = j + 1; k < pts.length; k++) {
        let n = cross(sub(pts[j], pts[i]), sub(pts[k], pts[i]))
        if (Math.hypot(...n) < 1e-9) continue
        n = unit(n)
        let pos = false
        let neg = false
        for (const p of pts) {
          const d = dot(n, sub(p, pts[i]))
          if (d > 1e-7) pos = true
          else if (d < -1e-7) neg = true
        }
        if (pos && neg) continue
        if (pos) n = n.map(v => -v)
        const off = dot(n, pts[i])
        const key = [...n, off].map(v => Math.round(v * 1e4) || 0).join(",")
        if (seen.has(key)) continue
        seen.add(key)
        const on = pts.map((_, q) => q).filter(q => Math.abs(dot(n, pts[q]) - off) < 1e-7)
        const u = unit(sub(pts[on[1]], pts[on[0]]))
        const v = cross(n, u)
        const mid = on.reduce((m, q) => add(m, pts[q], 1 / on.length), [0, 0, 0])
        const ang = q => Math.atan2(dot(sub(pts[q], mid), v), dot(sub(pts[q], mid), u))
        out.push({ n, idx: on.sort((a, b) => ang(a) - ang(b)) })
      }
  return out
}

// a line's stretches, each with the line's width: what the light catches of a stick
export const segments = (pts, w) => pts.slice(1).map((q, i) => [pts[i], q, w])
const NO_EDGE = { rims: [], lines: [] }
// THE KIT, for a thing whose ground middle is `c` ([a, b]), under the `sun`
// (see SUN). Every maker answers a PART (see the head of this file).
export function kit(c = [0, 0], sun = SUN) {
  const LIGHT = unit([-sun[0], -sun[1], 1]) // the way to the light
  const P = p => [(p[0] - c[0] + p[1] - c[1]) * S3, (p[0] - c[0] - (p[1] - c[1])) * 0.5 - (p[2] || 0)]
  // a point as its shadow is cast from: the ground under it, and how high it stands
  const C = p => [...P([p[0], p[1], 0]), p[2] || 0]
  // a flat shape in a tone: its fill, and its stripes where it is hatched
  const toned = (poly, tone) => {
    if (tone !== "hatch") return [["fill", tone, [poly]]]
    const marks = []
    stripes(marks, poly, HATCH_WIDE, HATCH_PITCH)
    return [["fill", "paper", [poly]], ["fill", "ink", marks]]
  }
  // A CONVEX SOLID: its seen faces in their tones, the edges between them in
  // hairline, its outline bold. `over` is drawn on it, under the outline.
  function solid(pts, mat = WOOD, over = []) {
    const Q = pts.map(P)
    const seen = facesOf(pts).filter(f => dot(f.n, EYE) > 1e-6)
    const rim = hull2(Q)
    const dark = []
    for (const f of seen) {
      const tone = mat(dot(f.n, LIGHT))
      const poly = f.idx.map(i => Q[i])
      if (tone === "ink") dark.push(poly)
      else if (tone === "hatch") stripes(dark, poly, HATCH_WIDE, HATCH_PITCH)
    }
    const edges = new Map()
    for (const f of seen)
      f.idx.forEach((a, k) => {
        const b = f.idx[(k + 1) % f.idx.length]
        const key = a < b ? a + "," + b : b + "," + a
        edges.set(key, (edges.get(key) || 0) + 1)
      })
    const inner = [...edges].filter(([, n]) => n === 2).map(([k]) => k.split(",").map(i => Q[+i]))
    const ops = [["fill", "paper", [rim]]]
    if (dark.length) ops.push(["fill", "ink", dark])
    ops.push(...over, ["stroke", "ink", THIN, inner, false], ["stroke", "ink", WT, [rim], true])
    return { ops, casts: { hulls: [pts.map(C)], lines: [] }, edge: { rims: [rim], lines: [] } }
  }
  // WOOD — a log from A to B, R thick: six-sided, as the body's own hexes
  // are, and where a cut end faces you it is pale, with its ring and its heart
  function log(A, B, R, rings = true) {
    const ax = unit(sub(B, A))
    let u = cross(ax, [0, 0, 1])
    u = Math.hypot(...u) < 1e-6 ? [1, 0, 0] : unit(u)
    const v = cross(ax, u)
    const ring = (M, k = 1) => Array.from({ length: 6 }, (_, i) => add(add(M, u, R * k * Math.cos(((i + 0.5) / 6) * TAU)), v, R * k * Math.sin(((i + 0.5) / 6) * TAU)))
    const over = []
    for (const [M, n] of [[A, ax.map(x => -x)], [B, ax]])
      if (dot(n, EYE) > 0.05) {
        over.push(["fill", "paper", [ring(M).map(P)]])
        if (rings) over.push(["stroke", "ink", THIN * 1.8, [ring(M, 0.55).map(P)], true], ["fill", "ink", [disc(...P(M), WT * 0.55, 8)]])
      }
    return solid([...ring(A), ...ring(B)], WOOD, over)
  }
  // STONE — a lump on the ground at m, r across and h high: a ring of corners
  // on the ground, a wider one at its shoulder, a few on top
  function rock(m, r, h, seed) {
    const rnd = rng(seed)
    const pts = []
    const ringOf = (n, rad, z, wob, turn) => {
      for (let i = 0; i < n; i++) {
        const a = turn + ((i + (rnd() - 0.5) * 0.5) / n) * TAU
        const k = rad * (1 - wob * rnd())
        pts.push([m[0] + Math.cos(a) * k, m[1] + Math.sin(a) * k, (m[2] || 0) + z])
      }
    }
    ringOf(6, r * 0.88, 0, 0.18, rnd() * TAU)
    ringOf(6, r, h * (0.4 + 0.15 * rnd()), 0.16, rnd() * TAU)
    ringOf(4, r * 0.55, h * (0.86 + 0.14 * rnd()), 0.35, rnd() * TAU)
    return solid(pts, STONE)
  }
  // …and A SHARD: a flake standing on its broad end, leaning to a point
  function shard(m, r, h, turn, seed) {
    const rnd = rng(seed)
    const base = Array.from({ length: 4 }, (_, i) => {
      const a = turn + ((i + (rnd() - 0.5) * 0.4) / 4) * TAU
      return [m[0] + Math.cos(a) * r * (i % 2 ? 0.55 : 1), m[1] + Math.sin(a) * r * (i % 2 ? 0.55 : 1), 0]
    })
    const lean = [Math.cos(turn) * r * 0.5, Math.sin(turn) * r * 0.5]
    return solid([...base, [m[0] + lean[0], m[1] + lean[1], h], [m[0] - lean[0] * 0.9, m[1] - lean[1] * 0.9, h * 0.5]], STONE)
  }
  // A BRANCH — a stick through its points, a little bolder than the outline; `fork` a stub off it
  function branch(pts, w = WT * 1.2, fork = null) {
    const ops = [["stroke", "ink", w, [pts.map(P)], false]]
    const lines = [[pts.map(C), w]]
    const lit = segments(pts.map(P), w)
    if (fork) {
      ops.push(["stroke", "ink", w * 0.85, [fork.map(P)], false])
      lines.push([fork.map(C), w * 0.85])
      lit.push(...segments(fork.map(P), w * 0.85))
    }
    return { ops, casts: { hulls: [], lines }, edge: { rims: [], lines: lit } }
  }
  // CORD — a lashing where sticks meet: a dark knot, its turns cut in paper
  function lash(p, turn = 0.6, k = 1) {
    const [x, y] = P(p)
    const r = WT * 1.6 * k
    const co = Math.cos(turn)
    const sn = Math.sin(turn)
    const cut = o => [[x - co * r * 0.8 - sn * o, y - sn * r * 0.8 + co * o], [x + co * r * 0.8 - sn * o, y + sn * r * 0.8 + co * o]]
    return { ops: [["fill", "ink", [disc(x, y, r)]], ["stroke", "paper", THIN * 1.6, [cut(-r * 0.36), cut(r * 0.36)], false]], casts: { hulls: [], lines: [] }, edge: NO_EDGE }
  }
  // PLANTS — a leaf lying level from its stem B to its tip T, `w` to each side
  // at its widest; `lift` curls its tip up; `slim` a rush's blade.
  // { rim: its outline in the world, rib: its midrib }
  function leaf(B, T, w, lift = 0, slim = false) {
    const d = unit([T[0] - B[0], T[1] - B[1], 0])
    const n = [-d[1], d[0], 0]
    const prof = slim ? t => Math.min(1, t * 9, (1 - t) * 3) ** 0.6 : t => Math.sin(Math.PI * t ** 0.72) ** 0.85
    const N = 10
    const L = []
    const R = []
    const mid = []
    for (let i = 0; i <= N; i++) {
      const t = i / N
      const m = lerp(B, T, t)
      m[2] += lift * t * t
      const k = w * prof(t)
      L.push(add(m, n, k))
      R.push(add(m, n, -k))
      if (t >= 0.08 && t <= 0.86) mid.push(m)
    }
    return { rim: [...L, ...R.reverse()], rib: mid }
  }
  // …and A MASS of flat things lying on one another (leaves, a hide): ONE
  // bold outline round them all, hairlines between. Each is { rim, tone, rib },
  // far to near.
  function mass(shapes, ribW = THIN * 2) {
    const rims = shapes.map(sh => sh.rim.map(P))
    const ops = [["fill", "ink", rims], ["stroke", "ink", WT * 1.7, rims, true]]
    shapes.forEach((sh, i) => {
      ops.push(...toned(rims[i], sh.tone || "paper"), ["stroke", "ink", THIN * 1.3, [rims[i]], true])
      if (sh.rib) ops.push(["stroke", "ink", ribW, [sh.rib.map(P)], false])
    })
    return { ops, casts: { hulls: [], lines: [], flats: shapes.map(sh => sh.rim.map(C)) }, edge: { rims, lines: [] } }
  }
  // FIRE — no body: a mark, as the icons draw it — the flame dark, its heart pale
  function flame(p, h) {
    const [x, y] = P(p)
    const tongue = (x, y, h) => [
      [x, y],
      ...curve([x, y], [x - 0.52 * h, y], [x - 0.5 * h, y - 0.52 * h], [x - 0.16 * h, y - 0.74 * h]),
      ...curve([x - 0.16 * h, y - 0.74 * h], [x - 0.12 * h, y - 0.52 * h], [x + 0.04 * h, y - 0.6 * h], [x + 0.02 * h, y - h]),
      ...curve([x + 0.02 * h, y - h], [x + 0.4 * h, y - 0.74 * h], [x + 0.54 * h, y - 0.1 * h], [x, y]).slice(0, -1)
    ]
    const whole = tongue(x, y, h)
    return { ops: [["fill", "ink", [whole]], ["stroke", "ink", WT * 0.6, [whole], true], ["fill", "paper", [tongue(x + 0.02 * h, y - 0.07 * h, h * 0.5)]]], casts: { hulls: [], lines: [] }, edge: NO_EDGE }
  }
  // marks drawn on what is already there: lines of one width (they cast nothing, and catch no light)
  const marks = (lines, w, tone = "ink") => ({ ops: [["stroke", tone, w, lines, false]], casts: { hulls: [], lines: [] }, edge: NO_EDGE })
  return { P, C, sun, solid, log, rock, shard, branch, lash, leaf, mass, flame, marks, toned }
}

// ── THE THINGS ──────────────────────────────────────────────────────
// Each is { mid, make }: `mid` the point of its own ground that stands on the
// middle of its triangles, `make` its parts from a kit.

// THE BED (home's): A HEAP OF LEAVES — the broad leaves `plants` are, three
// deep — on an oval of its diamond (a and b from 0 to 1, its long way across
// the screen): tips out all round the rim, then two more layers any way
// round. Those on the far side from the sun lie in shade.
const bed = {
  mid: [0.5, 0.5],
  make: K => {
    const rnd = rng(11)
    const [long, wide, w] = [0.66, 0.5, 0.1]
    const E = Math.SQRT1_2
    const on = (u, v, z) => [0.5 + (u * long + v * wide) * E, 0.5 + (u * long - v * wide) * E, z]
    // (a rim leaf lies in shade on the side the shadows fall to — none under a sun overhead)
    const low = Math.hypot(...K.sun)
    const far = (u, v) => low > 0.08 && ((u * long + v * wide) * K.sun[0] + (u * long - v * wide) * K.sun[1]) / low > 0.45
    const one = (B, T, k, shade) => ({ ...K.leaf(B, T, w * k, 0.03), tone: shade ? "hatch" : "paper", ...(shade ? { rib: null } : {}) })
    const shapes = []
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5 * rnd()) / 16) * TAU
      const t = a + (rnd() - 0.5) * 0.9
      const r0 = 0.3 + 0.14 * rnd()
      const r1 = 0.86 + 0.2 * rnd()
      const B = on(Math.cos(a) * r0, Math.sin(a) * r0, 0)
      const T = add(on(Math.cos(a) * r1, Math.sin(a) * r1, 0), [Math.cos(t) * 0.07, Math.sin(t) * 0.07, 0])
      shapes.push(one(B, T, 0.9 + 0.3 * rnd(), far(Math.cos(a), Math.sin(a))))
    }
    for (const [count, reach, z, len] of [[7, 0.42, 0.05, 0.2], [3, 0.2, 0.1, 0.2]])
      for (let i = 0; i < count; i++) {
        const a = ((i + 0.6 * rnd()) / count) * TAU
        const r = reach * (0.5 + 0.5 * rnd())
        const m = on(Math.cos(a) * r, Math.sin(a) * r, z)
        const t = a + (rnd() - 0.5) * 2.4
        const d = [Math.cos(t) * len, Math.sin(t) * len, 0]
        shapes.push(one(sub(m, d), add(m, d), 1.05 + 0.25 * rnd(), false))
      }
    return [K.mass(shapes)]
  }
}

// COOKING FIRE (three shards): crossed sticks and the flame, behind three flakes
const cookingFire = {
  mid: [0.5, 0.5],
  make: K => {
    const m = [0.5, 0.5]
    return [
      K.branch([[m[0] - 0.2, m[1] + 0.12, 0.02], [m[0] + 0.14, m[1] - 0.2, 0.06]], WT * 1.2),
      K.branch([[m[0] - 0.16, m[1] - 0.16, 0.06], [m[0] + 0.2, m[1] + 0.12, 0.02]], WT * 1.2),
      K.flame([m[0], m[1], 0.03], 0.5),
      K.shard([m[0] - 0.19, m[1] - 0.17, 0], 0.13, 0.25, 3.9, 3),
      K.shard([m[0] + 0.19, m[1] + 0.17, 0], 0.13, 0.23, 0.8, 5),
      K.shard([m[0] + 0.16, m[1] - 0.16, 0], 0.14, 0.2, -0.8, 8)
    ]
  }
}
// DRYING RACK (four branches, two cords): two pairs of crossed branches, each
// lashed where they cross, the line between them, and what hangs from it
const dryingRack = {
  mid: [0.5, 0.5],
  make: K => {
    const hh = 0.7
    // a pair of legs: the back one, its foot beyond the line, and the front one, its foot this side of it
    const back = a => K.branch([[a, 0.86, 0], [a + 0.01, 0.62, hh * 0.55], [a, 0.38, hh + 0.14]], WT * 1.25, [[a + 0.01, 0.62, hh * 0.55], [a + 0.1, 0.6, hh * 0.72]])
    const front = a => K.branch([[a, 0.14, 0], [a - 0.01, 0.38, hh * 0.55], [a, 0.62, hh + 0.14]], WT * 1.25)
    // a fish and a haunch, hung flat along the line, each on its cord
    const on = (a, k) => (x, y) => [a + x * k, 0.5, hh - 0.05 - y * k]
    const fish = [[-0.28, -0.02], [0, 0.12], [0.28, -0.02], [0.07, 0.36], [0.3, 0.8], [0.34, 1.2], [0.24, 1.6], [0, 1.9], [-0.24, 1.6], [-0.34, 1.2], [-0.3, 0.8], [-0.07, 0.36]]
    const haunch = [[-0.06, 0], [0.06, 0], [0.08, 0.45], [0.36, 0.9], [0.4, 1.3], [0.18, 1.62], [-0.14, 1.64], [-0.38, 1.32], [-0.34, 0.92], [-0.09, 0.48]]
    const cords = K.marks([0.34, 0.68].map(a => [K.P([a, 0.5, hh]), K.P([a, 0.5, hh - 0.06])]), THIN * 2.2)
    const hung = K.mass([{ rim: fish.map(p => on(0.34, 0.3)(...p)), tone: "paper" }, { rim: haunch.map(p => on(0.68, 0.3)(...p)), tone: "hatch" }])
    // …the fish's gill and its eye
    const f = (x, y) => K.P(on(0.34, 0.3)(x, y))
    hung.ops.push(["stroke", "ink", THIN * 2, [[f(-0.25, 1.42), f(0, 1.34), f(0.25, 1.42)]], false], ["fill", "ink", [[...Array(8)].map((_, i) => [f(0.1, 1.62)[0] + Math.cos((i / 8) * TAU) * WT * 0.42, f(0.1, 1.62)[1] + Math.sin((i / 8) * TAU) * WT * 0.42])]])
    // far to near: both back legs, what hangs and the line it hangs from, both front legs, the lashings
    return [back(0.04), back(0.96), cords, hung, K.branch([[-0.1, 0.5, hh - 0.008], [0.5, 0.5, hh + 0.012], [1.1, 0.5, hh - 0.008]], WT * 1.25), front(0.04), front(0.96), K.lash([0.04, 0.5, hh], 1.0), K.lash([0.96, 0.5, hh], 1.0)]
  }
}
// TANNING RACK (four branches, one rope): a frame of four branches stood on
// edge, roped at its corners, and a hide laced into it all round
const tanningRack = {
  mid: [0.5, 0.5],
  make: (K, hide) => {
    const b = 0.5 // the frame's own plane
    const [a0, a1, h0, h1] = [0.1, 0.9, 0.16, 1.0]
    const w = WT * 1.25
    const post = (a, fork) => K.branch([[a, b, 0], [a + 0.012, b, 0.55], [a, b, h1 + 0.12]], w, fork)
    const bar = h => K.branch([[a0 - 0.13, b, h], [0.5, b, h + 0.014], [a1 + 0.13, b, h]], w)
    const m = [0.5, 0.585]
    const k = 0.37
    const pelt = hide.map(([px, py]) => [m[0] + px * k, b, m[1] - py * k])
    // the lacing: from the hide's rim straight out from its middle to the frame
    const laces = []
    for (let i = 0; i < pelt.length; i += Math.round(pelt.length / 12)) {
      const p = pelt[i]
      const d = [p[0] - m[0], p[2] - m[1]]
      const t = Math.min(...[(a0 - m[0]) / d[0], (a1 - m[0]) / d[0], (h0 - m[1]) / d[1], (h1 - m[1]) / d[1]].filter(v => v > 0))
      laces.push([K.P(p), K.P([m[0] + d[0] * t, b, m[1] + d[1] * t])])
    }
    const knots = [[a0, h0], [a0, h1], [a1, h0], [a1, h1]].map(([a, h]) => K.lash([a, b, h], 0.9, 1.15))
    return [post(a0), bar(h1), bar(h0), K.marks(laces, THIN * 1.9), K.mass([{ rim: pelt, tone: "hatch", rib: null }]), post(a1, [[a1 + 0.012, b, 0.55], [a1 + 0.1, b - 0.02, 0.7]]), ...knots]
  }
}
// CHARCOAL PIT (three rocks, two branches): a hole in the ground, black, the
// earth dug out of it pale round its rim; three stones on the rim, two branches
// lying across it, and a wisp of smoke
const charcoalPit = {
  mid: [0.8, 0.45],
  make: K => {
    const m = [0.8, 0.45]
    const round = r => Array.from({ length: 30 }, (_, i) => [m[0] + Math.cos((i / 30) * TAU) * r, m[1] + Math.sin((i / 30) * TAU) * r, 0])
    const at = (t, r = 0.47) => [m[0] + Math.cos(t) * r, m[1] + Math.sin(t) * r, 0]
    const [x, y] = K.P([m[0] - 0.05, m[1] + 0.05, 0.02])
    const wisp = [[x, y], ...curve([x, y], [x - 0.12, y - 0.14], [x + 0.14, y - 0.22], [x + 0.02, y - 0.38]), ...curve([x + 0.02, y - 0.38], [x - 0.09, y - 0.52], [x + 0.12, y - 0.58], [x + 0.05, y - 0.72])]
    const smoke = K.marks([wisp], WT * 0.75, "paper")
    smoke.ops.push(["stroke", "ink", THIN * 2.2, [wisp], false])
    return [
      K.mass([{ rim: round(0.47), tone: "paper", rib: null }, { rim: round(0.34), tone: "ink", rib: null }]),
      K.rock(at(2.75), 0.15, 0.2, 9), // far, to the left
      K.rock(at(1.45), 0.16, 0.22, 21), // far, to the right
      K.branch([[m[0] - 0.62, m[1] - 0.2, 0.02], [m[0], m[1] + 0.03, 0.05], [m[0] + 0.62, m[1] + 0.16, 0.02]], WT * 1.3, [[m[0] + 0.3, m[1] + 0.1, 0.04], [m[0] + 0.5, m[1] - 0.12, 0.03]]),
      K.branch([[m[0] - 0.16, m[1] + 0.62, 0.03], [m[0] + 0.05, m[1], 0.06], [m[0] + 0.3, m[1] - 0.6, 0.02]], WT * 1.3),
      smoke,
      K.rock(at(-0.35), 0.16, 0.21, 14) // near, to the right
    ]
  }
}
// ── WHAT LIES ON THE GROUND, each as its own material, about [0.5, 0.5] of
// its own ground ────────────────────────────────────────────────────
// PLANTS: three broad leaves from one stem, one of them in shade
const plants = {
  mid: [0.5, 0.5],
  make: K => {
    const stem = [0.62, 0.38, 0]
    return [K.mass([[2.0, 0.44, "hatch"], [0.35, 0.44, "paper"], [1.18, 0.5, "paper"]].map(([a, l, tone]) => ({ ...K.leaf(stem, [stem[0] + Math.cos(a + 0.95) * l, stem[1] + Math.sin(a + 0.95) * l, 0], 0.12, 0.04), tone })))]
  }
}
// BRANCHES: three sticks lying across one another, each with a fork
const branches = {
  mid: [0.5, 0.5],
  make: K => [
    K.branch([[0.05, 0.62, 0], [0.5, 0.66, 0], [0.98, 0.5, 0]], WT * 1.35, [[0.5, 0.66, 0], [0.74, 0.9, 0]]),
    K.branch([[0.18, 0.2, 0], [0.56, 0.36, 0], [0.9, 0.8, 0]], WT * 1.35, [[0.56, 0.36, 0], [0.84, 0.3, 0]]),
    K.branch([[0.3, 0.0, 0.04], [0.47, 0.5, 0.06], [0.6, 1.0, 0.04]], WT * 1.35, [[0.47, 0.5, 0.06], [0.24, 0.74, 0.05]])
  ]
}
// WOOD: three logs, two side by side and one on them, their cut ends to you
const wood = {
  mid: [0.5, 0.5],
  make: K => {
    const R = 0.14
    const lg = (a, h) => K.log([a, 0.86, h], [a, 0.14, h], R)
    return [lg(0.3, R * S3), lg(0.58, R * S3), lg(0.44, R * S3 + R * 1.5)]
  }
}
// ROCK: three lumps
const rock = { mid: [0.5, 0.5], make: K => [K.rock([0.3, 0.7, 0], 0.2, 0.26, 7), K.rock([0.5, 0.26, 0], 0.17, 0.2, 31), K.rock([0.72, 0.6, 0], 0.22, 0.3, 4)] }
// HIDES: two hares' pelts spread on the ground — one skin side up, pale, and
// over it one fur up, a hind corner of it turned back
const hide = {
  mid: [0.5, 0.5],
  make: (K, pelt) => {
    const E = Math.SQRT1_2
    // the pelt's outline laid on the ground about c: its length along `turn` (0 across the screen), `k` to the edge
    const spread = (c, k, turn, z) =>
      pelt.map(([px, py]) => {
        const u = -py * Math.cos(turn) - px * Math.sin(turn) // along the screen
        const v = -py * Math.sin(turn) + px * Math.cos(turn) // toward you
        return [c[0] + (u + v) * k * E, c[1] + (u - v) * k * E, z]
      })
    const top = spread([0.6, 0.42], 0.36, 0.3, 0.03)
    const flap = [top[24], top[26], top[28], top[30], top[32], [top[28][0] - 0.1, top[28][1] + 0.02, 0.05], [top[25][0] - 0.07, top[25][1] + 0.05, 0.05]]
    return [K.mass([{ rim: spread([0.38, 0.62], 0.36, -1.0, 0), tone: "paper", rib: null }, { rim: top, tone: "hatch", rib: null }, { rim: flap, tone: "paper", rib: null }])]
  }
}
// FIREWOOD: a log split four ways — short billets, each a wedge with its two
// split sides pale, three laid side by side and one on top, their ends to you
const firewood = {
  mid: [0.5, 0.5],
  make: K => {
    // a billet along b at `a`, from b0 to b1, its cut end's corners given across it and up —
    // and on the end toward you two of the log's rings, round the corner that was its heart
    const billet = (a, b0, b1, h, section) => {
      const top = section.reduce((m, p) => (p[1] > m[1] ? p : m))
      const end = ([side, up]) => K.P([a + side, b1, h + up])
      const ring = r =>
        [0, 0.25, 0.5, 0.75, 1].map(t => {
          const side = -0.1 + 0.2 * t
          const d = Math.hypot(side - top[0], -top[1]) || 1
          return end([top[0] + ((side - top[0]) / d) * r, top[1] + (-top[1] / d) * r])
        })
      return K.solid([b0, b1].flatMap(b => section.map(([side, up]) => [a + side, b, h + up])), undefined, [["stroke", "ink", WT * 0.36, [ring(0.07), ring(0.12)], false]])
    }
    return [
      billet(0.26, 0.78, 0.34, 0, [[-0.12, 0], [0.11, 0], [0.05, 0.17], [-0.07, 0.14]]),
      billet(0.5, 0.74, 0.28, 0, [[-0.11, 0], [0.12, 0], [-0.01, 0.19]]),
      billet(0.74, 0.8, 0.36, 0, [[-0.12, 0], [0.12, 0], [0.08, 0.13], [-0.05, 0.17]]),
      billet(0.4, 0.72, 0.26, 0.15, [[-0.13, 0.02], [0.1, 0], [0.12, 0.1], [-0.02, 0.2]])
    ]
  }
}
// THE HIDE's outline, for the tanning rack: the item icons' own pelt, about
// its middle and 0.8 to each side — its right half, top to tail (the left
// mirrors it)
const HIDE = [[0, -0.8], [0.076, -0.787], [0.131, -0.747], [0.165, -0.68], [0.201, -0.621], [0.263, -0.604], [0.35, -0.63], [0.45, -0.662], [0.55, -0.666], [0.65, -0.64], [0.728, -0.594], [0.761, -0.538], [0.75, -0.47], [0.706, -0.406], [0.639, -0.359], [0.55, -0.33], [0.461, -0.299], [0.394, -0.246], [0.35, -0.17], [0.329, -0.084], [0.332, -0.001], [0.36, 0.08], [0.411, 0.154], [0.484, 0.218], [0.58, 0.27], [0.672, 0.323], [0.736, 0.39], [0.77, 0.47], [0.773, 0.548], [0.743, 0.608], [0.68, 0.65], [0.6, 0.667], [0.52, 0.65], [0.44, 0.6], [0.363, 0.549], [0.293, 0.529], [0.23, 0.54], [0.164, 0.562], [0.088, 0.576], [0, 0.58]]
// …the whole of it, round
export const HIDE_RIM = [...HIDE, ...HIDE.slice(1, -1).reverse().map(([x, y]) => [-x, y])]
const THINGS = { bed, "cooking fire": cookingFire, "drying rack": dryingRack, "tanning rack": tanningRack, "charcoal pit": charcoalPit, plants, branches, wood, rock, hide, firewood }
export const hasThing = what => !!THINGS[what]
// a thing's parts under a sun (its shadows' fall on the ground, in a and b, to
// the nearest tenth), worked out the first time they are asked for and kept
// (null: it has no drawing here)
const made = new Map()
export function partsOf(what, sun = SUN) {
  if (!THINGS[what]) return null
  const at = sun.map(v => Math.round(v * 10) / 10 || 0)
  const key = what + "," + at
  if (!made.has(key)) {
    if (made.size >= 160) made.delete(made.keys().next().value)
    made.set(key, THINGS[what].make(kit(THINGS[what].mid, at), HIDE_RIM))
  }
  return made.get(key)
}
// A THING'S OWN EXTENT on the screen, in edges from its ground middle: the
// middle of its drawing and its longer side — for fitting it into a place
const boxes = new Map()
export function boxOf(what) {
  if (!boxes.has(what)) {
    const box = [Infinity, Infinity, -Infinity, -Infinity]
    for (const part of partsOf(what) || [])
      for (const op of part.ops)
        for (const line of op[0] === "fill" ? op[2] : op[3])
          for (const [x, y] of line) {
            box[0] = Math.min(box[0], x)
            box[1] = Math.min(box[1], y)
            box[2] = Math.max(box[2], x)
            box[3] = Math.max(box[3], y)
          }
    boxes.set(what, { mid: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], span: Math.max(box[2] - box[0], box[3] - box[1]) })
  }
  return boxes.get(what)
}
// a light's sun: its shadows' fall on the ground from their fall on the screen
export const sunOf = l => (l ? [l.x / (2 * S3) + l.y, l.x / (2 * S3) - l.y] : SUN)

// (a thing's band under a light is kept, by the thing and the light's way to
//  the nearest twentieth: it is not worked out anew every frame, nor at every
//  minute the sun moves)
const bands = new Map()
const bandOf = (parts, way, reach, name) => {
  const from = way.map(v => Math.round(v * 20) / 20 || 0)
  const make = () => litBand(parts.flatMap(p => p.edge.lines), parts.flatMap(p => p.edge.rims), VIEWS.front, [from[0], from[1], 0], WT, reach, HATCH_PITCH)
  if (!name) return make()
  const key = [name, from, reach.toFixed(4)].join()
  if (!bands.has(key)) {
    if (bands.size >= 96) bands.delete(bands.keys().next().value)
    bands.set(key, make())
  }
  return bands.get(key)
}
// PARTS DRAWN with their ground middle at (x, y), a lattice edge `e` px long,
// under `lights` (see the head of this file): their shadows first, each
// light's in one fill so where two parts' cross they darken once; then the
// band, outside the edges that face each light, under the parts so it never
// shows on the thing itself; then the parts. `name`, a thing's, keeps its band.
export function drawParts(ctx, parts, x, y, e, ink, paper, alpha = 1, lights = null, name = null) {
  const trace = (pts, close) => {
    pts.forEach((p, i) => (i ? ctx.lineTo(x + p[0] * e, y + p[1] * e) : ctx.moveTo(x + p[0] * e, y + p[1] * e)))
    if (close) ctx.closePath()
  }
  const fill = (polys, colour) => {
    ctx.beginPath()
    for (const poly of polys) trace(poly, true)
    ctx.fillStyle = colour
    ctx.fill()
  }
  ctx.globalAlpha = alpha
  for (const l of lights || []) {
    const fall = p => [p[0] + p[2] * l.x, p[1] + p[2] * l.y]
    const shade = []
    for (const part of parts) {
      for (const pts of part.casts.hulls) shade.push(hull2(pts.map(fall)))
      // (a flat shape's shadow is its own outline, fallen — turned the way the hulls turn, so the one fill joins them)
      for (const pts of part.casts.flats || []) {
        const poly = pts.map(fall)
        let area = 0
        poly.forEach((q, i) => {
          const r = poly[(i + 1) % poly.length]
          area += q[0] * r[1] - r[0] * q[1]
        })
        shade.push(area < 0 ? poly.reverse() : poly)
      }
      for (const [line, w] of part.casts.lines)
        for (let i = 1; i < line.length; i++) {
          const p = fall(line[i - 1])
          const q = fall(line[i])
          const len = Math.hypot(q[0] - p[0], q[1] - p[1])
          if (len < 1e-9) continue
          const n = [(-(q[1] - p[1]) / len) * w * 0.5, ((q[0] - p[0]) / len) * w * 0.5]
          shade.push([sub(p, n), sub(q, n), add(q, n), add(p, n)])
        }
    }
    fill(shade, l.colour)
  }
  for (const l of lights || []) {
    if (l.k <= 0.004) continue
    const len = Math.hypot(l.x, 1, l.y)
    const [lit, dashes] = bandOf(parts, [-l.x / len, -1 / len], Math.max(LIT_REACH * WT, LIT_MIN / (pxScale(ctx) * e)), name)
    ctx.globalAlpha = alpha * l.k
    fill(lit, paper)
    fill(dashes, ink)
  }
  ctx.globalAlpha = alpha
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  for (const part of parts)
    for (const [kind, tone, a, b, closed] of part.ops) {
      if (kind === "fill") fill(a, tone === "ink" ? ink : paper)
      else {
        ctx.beginPath()
        for (const line of b) trace(line, closed)
        ctx.strokeStyle = tone === "ink" ? ink : paper
        ctx.lineWidth = a * e
        ctx.stroke()
      }
    }
  ctx.globalAlpha = 1
}
// …and A THING by its name: false where it has no drawing here
export function drawThing(ctx, what, x, y, e, ink, paper, alpha = 1, lights = null) {
  const parts = partsOf(what, sunOf(lights && lights[0]))
  if (parts) drawParts(ctx, parts, x, y, e, ink, paper, alpha, lights, what)
  return !!parts
}
