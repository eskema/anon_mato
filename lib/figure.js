// THE ARTICULATED FIGURE — the player's body on a skeleton. Head, two chest
// hexes, hip and base sit as tiles do, centre to centre, in head radii; the
// arms and legs hang from the chest's and the base's corners as CHAINS of joints
// in three dimensions, so a limb can point anywhere on a sphere: a figure can
// sit, rest a hand on a knee, reach toward you, or move. The drawing is the
// plain front view — a segment turned toward or away from you foreshortened.
// The head is drawn like the cube: its outline at the body's weight, the Y
// inside as hairlines only.
//
// A POSE is, per limb, its joints' values in degrees — an arm's shoulder,
// elbow and wrist, a leg's hip, knee and ankle (AXES):
//   · a BALL joint (shoulder, hip, wrist, ankle) is `[x, y, twist]`: `x`
//     turns the segment in the picture's plane, positive toward the limb's
//     outer side; `y` tilts it toward the viewer; `twist` turns everything
//     below about the segment's own line, positive outward (the limb's front
//     turning to its side) — so a twist at the hip turns the plane the knee
//     folds in, and the foot with it.
//   · a HINGE (elbow, knee) is `[bend]`: it folds in depth, as the body's do
//     — the elbow brings the forearm toward the viewer, the knee takes the
//     shin away (FOLD). Seen straight on, a bend only shortens the limb; a
//     twist above it lays the fold into the picture.
// Each joint turns in the frame the joint before it left. An arm also says
// how OPEN its hand is — the angle between fingers and thumb, 0 closed to 180
// flat, HAND_OPEN when left out — and a pose may say `under` to draw its
// limbs beneath the body's paper. RANGE is each value's human reach; a pose
// past a limit is held at it.
//
// The SKELETON is the segment lengths, in head radii: the four limb
// segments, and the HANDS and FEET. A hand is a clamp from the wrist: the
// THUMB on the inside, the FINGERS, longer, outside, open by the pose's say.
// A foot is the player's own Y stood on its head: the stem from the ankle
// down to the ground, the toe forward toward the viewer and the heel back,
// 60° off the stem each — so from the front a straight leg's foot lies on
// the leg's own line, and shows only as the leg or the ankle turns. All plain data — the lab (lab/figure.html) tunes them
// and hands back JSON; the game draws what it is given.
const S3 = 0.8660254 // √3/2 — the pointy hex's horizontal reach

export const SKELETON = { upperArm: 2, lowerArm: 2, upperLeg: 2.6, lowerLeg: 3.6, finger: 1.2, thumb: 0.6, foot: 0, toe: 1.2, heel: 0.2 } // tuned in the lab (2026-11-29): no stem to the foot — the toe and the heel leave the ankle

export const LIMBS = ["larm", "rarm", "lleg", "rleg"]
// a limb's joints, root first
export const JOINTS = { arm: ["shoulder", "elbow", "wrist"], leg: ["hip", "knee", "ankle"] }
export const kindOf = limb => (limb.endsWith("arm") ? "arm" : "leg")
// each joint's values, and their reach in degrees, [min, max] per value
export const AXES = { shoulder: ["x", "y", "twist"], elbow: ["bend"], wrist: ["x", "y", "twist"], hip: ["x", "y", "twist"], knee: ["bend"], ankle: ["x", "y", "twist"] }
export const RANGE = {
  shoulder: [[-60, 180], [-60, 180], [-90, 90]],
  elbow: [[0, 165]],
  wrist: [[-60, 60], [-70, 70], [-90, 90]],
  hip: [[-45, 150], [-30, 120], [-45, 90]],
  knee: [[0, 165]],
  ankle: [[-50, 50], [-60, 60], [-90, 90]]
}
// which way a hinge folds: +1 toward the viewer, −1 away
export const FOLD = { elbow: 1, knee: -1 }
export const HAND_OPEN = 120 // a hand's opening when the pose says nothing
const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v))
const rad = deg => (deg * Math.PI) / 180

const arm = (shoulder, elbow, wrist, open = HAND_OPEN) => ({ shoulder, elbow: [elbow], wrist, open })
const leg = (hip, knee, ankle) => ({ hip, knee: [knee], ankle })
// both tuned in the lab (2026-11-29), the hands closed in each
export const POSES = {
  // the standing figure: every limb straight down, the feet tipped toward you
  // so their toes show
  stand: { larm: arm([0, 0, 0], 0, [0, 0, 0], 0), rarm: arm([0, 0, 0], 0, [0, 0, 0], 0), lleg: leg([0, 0, 0], 0, [0, 22, 0]), rleg: leg([0, 0, 0], 0, [0, 22, 0]) },
  // sitting cross-legged: the thighs wide and turned out, the shins folded
  // sharply back in across each other, the feet tipped away; the upper arms
  // down by the chest and turned in, the forearms folded up and in, the hands
  // tipped toward you
  sit: { larm: arm([0, 0, -90], 120, [0, 60, 0], 0), rarm: arm([0, 0, -90], 120, [0, 60, 0], 0), lleg: leg([60, 0, 90], 164, [0, -60, 0]), rleg: leg([60, 0, 90], 164, [0, -60, 0]) }
}

// a pose part-way between two, by `t`
export function mixPose(a, b, t) {
  const out = { under: t < 0.5 ? !!a.under : !!b.under }
  for (const k of LIMBS) {
    const o = {}
    for (const jn of JOINTS[kindOf(k)]) {
      const A = a[k][jn] ?? []
      const B = b[k][jn] ?? []
      o[jn] = RANGE[jn].map((_, i) => (A[i] ?? 0) + ((B[i] ?? 0) - (A[i] ?? 0)) * t)
    }
    if (kindOf(k) === "arm") {
      const oa = a[k].open ?? HAND_OPEN
      const ob = b[k].open ?? HAND_OPEN
      o.open = oa + (ob - oa) * t
    }
    out[k] = o
  }
  return out
}

// A FRAME is three world vectors — `out` to the limb's side, `along` down the
// segment, `toward` the viewer. `carry` takes a vector given in a frame's own
// terms into the world; `turn` is the frame past a ball joint, turned `x` in
// the plane, tilted `y` toward the viewer and twisted `t` about its new line;
// `jointTurn` is the frame past a named joint, its values held to their reach.
export const carry = (F, [a, b, c]) => [0, 1, 2].map(i => F.out[i] * a + F.along[i] * b + F.toward[i] * c)
export function turn(F, x, y, t = 0) {
  const cx = Math.cos(rad(x))
  const sx = Math.sin(rad(x))
  const cy = Math.cos(rad(y))
  const sy = Math.sin(rad(y))
  const ct = Math.cos(rad(t))
  const st = Math.sin(rad(t))
  const along = carry(F, [sx * cy, cx * cy, sy])
  const out = carry(F, [cx, -sx, 0])
  const toward = carry(F, [-sx * sy, -cx * sy, cy])
  return { along, out: out.map((v, i) => v * ct - toward[i] * st), toward: toward.map((v, i) => v * ct + out[i] * st) }
}
export function jointTurn(F, jn, vals = []) {
  const v = RANGE[jn].map((r, i) => clamp(vals[i] ?? 0, r))
  return FOLD[jn] ? turn(F, 0, FOLD[jn] * v[0]) : turn(F, v[0], v[1], v[2])
}

// THE VIEWS: where the eye looks from, as three directions in the figure's
// own terms — the screen's `right`, the screen's `down`, and `depth`, the
// way to the eye. FRONT is the game's; SIDE sees the figure from its left
// side (its front to the right); TOP looks down on it (its front toward the
// screen's foot). `onView` lays a figure point on the screen.
export const VIEWS = {
  front: { right: [1, 0, 0], down: [0, 1, 0], depth: [0, 0, 1] },
  side: { right: [0, 0, 1], down: [0, 1, 0], depth: [-1, 0, 0] },
  top: { right: [1, 0, 0], down: [0, 0, 1], depth: [0, -1, 0] }
}
// THE EYE over the map's figure, in head radii from its head (the game's,
// and the lab's when it looks in perspective)
export const FIG_EYE = 24
// …and the front turned toward the top by `deg` (0 the front, 90 the top),
// the way the map's camera will turn as it pulls out — seen from `eye` head
// radii away (onView), or flat
export const tiltView = (deg, eye = 0) => {
  const a = rad(deg)
  return { right: [1, 0, 0], down: [0, Math.cos(a), Math.sin(a)], depth: [0, -Math.sin(a), Math.cos(a)], eye }
}
const dot3 = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
// …and IN PERSPECTIVE when the view has an `eye`: that many head radii from
// the head toward the viewer, so a part nearer it draws bigger and one
// farther smaller, the head itself at its own size. `r` is the head's radius
// in the point's units.
export const onView = (V, p, r = 1) => {
  const k = V.eye ? V.eye / (V.eye - dot3(p, V.depth) / r) : 1
  return [dot3(p, V.right) * k, dot3(p, V.down) * k]
}

// THE BODY IN THE ROUND (the lab's, for now): the head is the cube itself,
// seen corner-on from the front — its outline the hex, its three near edges
// the Y — and the chest, hip and base are 3D HEXES: the hull of three hexes
// crossed at right angles, one in each of the figure's planes, so each reads
// as a hex from the front and the side and, a little wider, from the top.
// Each is its corners at a radius of 1, its faces (each its corners'
// indices, its outward normal and its plane's offset) and its LINES, the
// edges it shows in hairline where they face you: the cube's own edges, the
// 3D hex's three crossed rims.
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
// a flat point set's hull, in turn (counter-clockwise in its own axes)
function hull2(pts) {
  const idx = pts.map((_, i) => i).sort((a, b) => pts[a][0] - pts[b][0] || pts[a][1] - pts[b][1])
  const side = (o, a, b) => (pts[a][0] - pts[o][0]) * (pts[b][1] - pts[o][1]) - (pts[a][1] - pts[o][1]) * (pts[b][0] - pts[o][0])
  const run = list => {
    const out = []
    for (const i of list) {
      while (out.length >= 2 && side(out[out.length - 2], out[out.length - 1], i) <= 1e-9) out.pop()
      out.push(i)
    }
    out.pop()
    return out
  }
  return [...run(idx), ...run([...idx].reverse())]
}
// a convex solid from its corners: every plane that has all of them on one side is a face
function solidOf(raw, lines) {
  const pts = []
  for (const p of raw) if (!pts.some(q => Math.hypot(...sub3(p, q)) < 1e-9)) pts.push(p)
  const faces = []
  const seen = new Set()
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++)
      for (let k = j + 1; k < pts.length; k++) {
        let n = cross3(sub3(pts[j], pts[i]), sub3(pts[k], pts[i]))
        const len = Math.hypot(...n)
        if (len < 1e-9) continue
        n = n.map(v => v / len)
        let pos = false
        let neg = false
        for (const p of pts) {
          const d = dot3(n, sub3(p, pts[i]))
          if (d > 1e-7) pos = true
          else if (d < -1e-7) neg = true
        }
        if (pos && neg) continue
        if (pos) n = n.map(v => -v)
        const off = dot3(n, pts[i])
        const key = [...n, off].map(v => Math.round(v * 1e5) || 0).join(",")
        if (seen.has(key)) continue
        seen.add(key)
        // its corners, in turn about the normal
        const on = pts.map((_, q) => q).filter(q => Math.abs(dot3(n, pts[q]) - off) < 1e-7)
        const u0 = sub3(pts[on[1]], pts[on[0]])
        const ul = Math.hypot(...u0)
        const u = u0.map(v => v / ul)
        const v = cross3(n, u)
        const flat = on.map(q => [dot3(pts[q], u), dot3(pts[q], v)])
        faces.push({ n, off, idx: hull2(flat).map(q => on[q]) })
      }
  return { pts, faces, lines }
}
const CUBE = (() => {
  const k = 3 / (2 * Math.SQRT2) // the half-diagonal of a cube whose corner-on outline has a radius of 1
  const N = [0, 0, k]
  const F = [0, 0, -k]
  // the hex's corners from the top round: the far corner's neighbours and the near one's, by turns
  const rim = [[0, -1], [S3, -0.5], [S3, 0.5], [0, 1], [-S3, 0.5], [-S3, -0.5]].map(([x, y], i) => [x, y, i % 2 ? k / 3 : -k / 3])
  const lines = rim.flatMap((p, i) => [[p, rim[(i + 1) % 6]], [p, i % 2 ? N : F]])
  return solidOf([N, F, ...rim], lines)
})()
const HEX3 = (() => {
  const ring = f => Array.from({ length: 6 }, (_, i) => f(((90 + 60 * i) * Math.PI) / 180))
  const rims = [
    ring(a => [Math.cos(a), -Math.sin(a), 0]), // the front's own hex
    ring(a => [0, -Math.sin(a), Math.cos(a)]), // the side's: as tall, as deep as the front is wide
    ring(a => [Math.cos(a), 0, Math.sin(a) * S3]) // the floor's: as wide as the front, as deep as the side
  ]
  return solidOf(rims.flat(), rims.flatMap(rim => rim.map((p, i) => [p, rim[(i + 1) % 6]])))
})()
// …and a 3D hex `front` of the full depth in front and `back` of it behind
const hexDeep = (() => {
  const memo = new Map()
  return (front, back) => {
    const key = front + ":" + back
    if (!memo.has(key)) {
      const deep = p => [p[0], p[1], p[2] * (p[2] > 0 ? front : back)]
      memo.set(key, solidOf(HEX3.pts.map(deep), HEX3.lines.map(([a, b]) => [deep(a), deep(b)])))
    }
    return memo.get(key)
  }
})()
// THE ROUND BODY'S DEPTHS as the game takes them (the lab's starting ones):
// see drawFigure's `solid`
export const BODY_ROUND = { belly: 0.5, butt: 1 }
// THE ROUND BODY'S SHADOW: its parts — the cube head, the 3D hexes at the
// solid's depths — and the given limbs laid through `V`, any projection,
// the ground's included, added to the current path as outlines all turning
// the same way, so ONE fill darkens their union once. (x, y) is the head's
// centre on screen; `limbs` are [a, b] segments in the figure's own px, as
// thick as `weight` every way; `body` off: the head alone.
export function traceBody(ctx, x, y, r, V, solid = BODY_ROUND, limbs = [], weight = 0, body = true) {
  const d = 2 * S3 * r
  const chestY = d * S3
  const hipY = chestY + d * S3
  const belly = solid.belly ?? 1
  const parts = [[[0, 0, 0], CUBE]]
  if (body)
    parts.push([[-d / 2, chestY, 0], HEX3], [[d / 2, chestY, 0], HEX3], [[0, hipY, 0], hexDeep(belly, belly)], [[0, hipY + r, 0], hexDeep(belly, solid.butt ?? 1)])
  // each piece's outline from its own points relative to the head, snapped
  // (see drawSolid) before the hull, then laid on the screen
  const snap = v => Math.round(v * 1e6) / 1e6
  const piece = pts => {
    const rel = pts.map(p => onView(V, p).map(snap))
    hull2(rel).forEach((i, n) => (n ? ctx.lineTo : ctx.moveTo).call(ctx, x + rel[i][0], y + rel[i][1]))
    ctx.closePath()
  }
  for (const [c, S] of parts) piece(S.pts.map(p => [c[0] + p[0] * r, c[1] + p[1] * r, c[2] + p[2] * r]))
  if (!body) return
  const t = weight / 2
  for (const [a, b] of limbs) piece([a, b].flatMap(p => [[-t, -t], [t, -t], [t, t], [-t, t]].map(([dx, dz]) => [p[0] + dx, p[1], p[2] + dz])))
}
// THE FIGURE SHADES ITSELF, in the round. A LIGHT is `to` — the way to it in
// the figure's own terms (x right, y down, z toward you) — and `k`, how
// strong it is, 0 to 1. A face is in shade by how far it turns from the
// light: none where it meets it, whole where it is turned well away (dark).
// And where a face is lit, ANOTHER PART'S SHADOW falls on it: that part's
// corners carried along the light onto the face's own plane, and what of
// their outline lies inside the face — as dark as a face turned away, easing
// into the face's own shade as the light comes to graze it. Shade is HATCHED,
// as the far side of the leaf bed is: ink in stripes running down to the
// right, one through the head's centre, a stripe thinner the lighter its
// shade. The stripes stand HATCH_PITCH line weights apart — never nearer than
// HATCH_MIN of the canvas's own pixels, so a small figure's hatch is still
// stripes — and a whole shade inks HATCH_INK of the way between two.
const HATCH_WAY = (52 * Math.PI) / 180
const HX = Math.cos(HATCH_WAY)
const HY = Math.sin(HATCH_WAY)
const HATCH_PITCH = 0.6
const HATCH_INK = 0.45
const HATCH_MIN = 2.4
const GRAZE = 0.06 // a face meeting the light less squarely than this starts to shade…
const AWAY = -0.1 // …and one turned this far from it is in whole shade
const dark = d => (d >= GRAZE ? 0 : d <= AWAY ? 1 : (GRAZE - d) / (GRAZE - AWAY))
const unit3 = a => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
// how many of the canvas's own pixels one px of its drawing covers
export const pxScale = ctx => {
  const m = ctx.getTransform ? ctx.getTransform() : null
  return (m && Math.hypot(m.a, m.b)) || 1
}
// stripe to stripe on this canvas, in its drawing's own px
const hatchPitch = (ctx, weight) => Math.max(HATCH_PITCH * weight, HATCH_MIN / pxScale(ctx))
// THE FIGURE CATCHES THE LIGHT on the side it comes from (litBand): a
// HATCHED BAND — paper, crossed by the shade's own ink stripes — outside
// every edge of its outline that faces the light, its parts' and its limbs'.
// It stands LIT_REACH line weights off the edge (never less than LIT_MIN of
// the canvas's own pixels). An edge's band is whole once the light meets it
// this squarely (LIT_SIDE, of 1) and thins to nothing as it swings round to
// shine along the edge, or straight at you or from behind.
export const LIT_REACH = 0.9
export const LIT_MIN = 2
const LIT_SIDE = 0.3
// the map's head token's outline, in head radii about its centre
export const TOKEN_OUTLINE = [[0, -1], [S3, -0.5], [S3, 0.5], [0, 1], [-S3, 0.5], [-S3, -0.5]]
// a convex outline kept to where `f` is not negative
const keep = (poly, f) => {
  const out = []
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const a = f(p)
    const b = f(q)
    if (a >= 0) out.push(p)
    if (a >= 0 !== b >= 0) out.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)])
  }
  return out
}
// the stripes of an outline (screen points), each `wide`, added to `out` as
// outlines all turning the same way, so one fill inks their union once. (The
// things that stand in the world hatch with them too: lib/things.js.)
export function stripes(out, poly, wide, pitch) {
  const P = poly.map(([x, y]) => [x * HY - y * HX, x * HX + y * HY]) // across the stripes, and along them
  let area = 0
  let lo = Infinity
  let hi = -Infinity
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length]
    area += p[0] * q[1] - q[0] * p[1]
    lo = Math.min(lo, p[0])
    hi = Math.max(hi, p[0])
  })
  if (Math.abs(area) < 1e-9) return
  if (area < 0) P.reverse()
  const half = wide / 2
  for (let k = Math.ceil((lo - half) / pitch); k * pitch - half < hi; k++) {
    const band = keep(keep(P, p => p[0] - (k * pitch - half)), p => k * pitch + half - p[0])
    if (band.length > 2) out.push(band.map(([s, t]) => [s * HY + t * HX, t * HY - s * HX]))
  }
}
// what of a part is in shade under the light `to`, seen in `V`: its stripes'
// outlines on the screen, in head radii from the head's centre. A part is its
// solid `S`, its middle `c` and its corners `pts` in the figure's own three
// dimensions, in head radii; `parts` are all that may shadow it (their `pts`)
function shadeOf(part, parts, V, to, pitch) {
  const out = []
  const eye = V.eye ? V.depth.map(v => v * V.eye) : null
  const snap = v => Math.round(v * 1e9) / 1e9
  for (const f of part.S.faces) {
    if ((eye ? dot3(f.n, sub3(eye, part.c)) - f.off : dot3(f.n, V.depth)) <= 1e-6) continue // (it looks away from you)
    const d = dot3(f.n, to)
    const g = dark(d)
    const C = f.idx.map(i => part.pts[i])
    if (g > 0) stripes(out, C.map(p => onView(V, p)), pitch * HATCH_INK * g, pitch)
    if (d < 1e-3) continue
    // the face's own plane: how far out it lies, and two ways across it
    const off = dot3(f.n, C[0])
    const u = unit3(sub3(C[1], C[0]))
    const v = cross3(f.n, u)
    const flat = X => [snap(dot3(X, u)), snap(dot3(X, v))]
    const win = C.map(flat)
    const cast = g + (1 - g) * Math.min(1, d / GRAZE)
    for (const o of parts) {
      if (o === part) continue
      const hits = []
      for (const a of o.pts) {
        const t = (dot3(f.n, a) - off) / d // how far back along the light the plane lies
        if (t > 1e-6) hits.push(flat([a[0] - to[0] * t, a[1] - to[1] * t, a[2] - to[2] * t]))
      }
      if (hits.length < 3) continue
      let cut = hull2(hits).map(i => hits[i])
      for (let i = 0; i < win.length && cut.length; i++) {
        const a = win[i]
        const b = win[(i + 1) % win.length]
        cut = keep(cut, p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]))
      }
      if (cut.length > 2) stripes(out, cut.map(([a, b]) => onView(V, [0, 1, 2].map(i => u[i] * a + v[i] * b + f.n[i] * off))), pitch * HATCH_INK * cast, pitch)
    }
  }
  return out
}
// the cube turned so the corner it shows the front shows the eye of `V`
// instead: the map's head token, which looks the same from every view
const cubeToward = V => {
  const turned = p => [0, 1, 2].map(i => V.right[i] * p[0] + V.down[i] * p[1] + V.depth[i] * p[2])
  return { pts: CUBE.pts.map(turned), faces: CUBE.faces.map(f => ({ ...f, n: turned(f.n) })) }
}
// what of an outline catches the light `to`, seen in `V`: the band on the
// screen, as its paper's outlines and its stripes'. `lines` are sticks —
// the limbs' ([a, b] screen points, and a width of its own for one that is not
// `weight` wide): a line is lit on whichever side the light is. `rims` are
// parts' outlines (screen points, in turn): an edge is lit where it looks
// toward the light, and round a corner between two lit edges the band runs
// on. All in one measure — points, `weight`, `reach` and `pitch`. (The things
// that stand in the world catch the light with it too: lib/things.js.)
export function litBand(lines, rims, V, to, weight, reach, pitch) {
  const from = [dot3(to, V.right), dot3(to, V.down)] // the light's way across the screen
  const paper = []
  const ink = []
  // a piece of the band: its paper (all pieces turning the same way, so one fill lays their union once) and its stripes
  const piece = poly => {
    let area = 0
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length]
      area += p[0] * q[1] - q[0] * p[1]
    })
    paper.push(area < 0 ? [...poly].reverse() : poly)
    stripes(ink, poly, pitch * HATCH_INK, pitch)
  }
  // the band standing off the edge a → b (a line `wide`) toward (nx, ny), which the light meets `side` squarely: how far it reaches
  const band = (a, b, nx, ny, side, wide = weight) => {
    const off = wide / 2 + reach * Math.min(1, side / LIT_SIDE)
    piece([a, b, [b[0] + nx * off, b[1] + ny * off], [a[0] + nx * off, a[1] + ny * off]])
    return off
  }
  const least = LIT_SIDE * 0.02
  for (const [a, b, wide] of lines) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len < 1e-9) continue
    let nx = -(b[1] - a[1]) / len
    let ny = (b[0] - a[0]) / len
    let side = from[0] * nx + from[1] * ny
    if (side < 0) (nx = -nx), (ny = -ny), (side = -side)
    if (side > least) band(a, b, nx, ny, side, wide)
  }
  for (const rim of rims) {
    let area = 0
    rim.forEach((p, i) => {
      const q = rim[(i + 1) % rim.length]
      area += p[0] * q[1] - q[0] * p[1]
    })
    const turn = area > 0 ? 1 : -1
    // each edge's way out, and how far its band reaches (0 where it looks away)
    const edges = rim.map((a, i) => {
      const b = rim[(i + 1) % rim.length]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const nx = (turn * (b[1] - a[1])) / len
      const ny = (-turn * (b[0] - a[0])) / len
      const side = from[0] * nx + from[1] * ny
      return { b, nx, ny, off: side > least ? band(a, b, nx, ny, side) : 0 }
    })
    edges.forEach((e, i) => {
      const f = edges[(i + 1) % edges.length]
      if (e.off && f.off) piece([e.b, [e.b[0] + e.nx * e.off, e.b[1] + e.ny * e.off], [e.b[0] + f.nx * f.off, e.b[1] + f.ny * f.off]])
    })
  }
  return [paper, ink]
}
// (what is worked out for a figure under a light is KEPT, by all it was
//  worked out from: figures standing under a still light are not shaded anew
//  every frame. The oldest go once more than KEEP numbers are held.)
const KEEP = 120000
const kept = new Map()
let keptSize = 0
const weigh = v => (Array.isArray(v) ? v.reduce((n, w) => n + weigh(w), 0) : 1)
const keptOr = (key, make) => {
  const was = kept.get(key)
  if (was) return was.val
  const val = make()
  const size = weigh(val)
  kept.set(key, { val, size })
  keptSize += size
  for (const [old, it] of kept) {
    if (keptSize <= KEEP || old === key) break
    kept.delete(old)
    keptSize -= it.size
  }
  return val
}
// outlines (stripes, a band's paper) filled for a head of radius `r` centred on (x, y), in the fill's own colour
const inkStripes = (ctx, x, y, r, polys) => {
  ctx.beginPath()
  for (const poly of polys) {
    poly.forEach((p, i) => (i ? ctx.lineTo(x + p[0] * r, y + p[1] * r) : ctx.moveTo(x + p[0] * r, y + p[1] * r)))
    ctx.closePath()
  }
  ctx.fill()
}
// THE MAP'S HEAD TOKEN in shade under `lights`, seen in `V`: the hatch on its
// three faces, to be drawn on its paper and under its lines. (x, y) is its
// centre, `r` its radius; nothing stands over the head to shadow it. Given the
// `paper`'s colour, the head stands alone and catches the light itself — the
// hatched band outside its lit edges (under a body, drawFigure has laid it).
export function hatchHead(ctx, x, y, r, V, lights, ink, weight, paper = null) {
  const pitch = hatchPitch(ctx, weight) / r
  const alpha = ctx.globalAlpha
  for (const l of lights) {
    if (paper) {
      const reach = Math.max(LIT_REACH * weight, LIT_MIN / pxScale(ctx)) / r
      const band = keptOr(["alone", V.right, V.down, l.to, weight / r, reach, pitch].join(), () => litBand([], [TOKEN_OUTLINE], V, l.to, weight / r, reach, pitch))
      ctx.globalAlpha = alpha * l.k
      ctx.fillStyle = paper
      inkStripes(ctx, x, y, r, band[0])
      ctx.fillStyle = ink
      inkStripes(ctx, x, y, r, band[1])
    }
    ctx.fillStyle = ink
    const polys = keptOr(["head", V.right, V.down, V.depth, l.to, pitch].join(), () => {
      const S = cubeToward(V)
      const part = { S, c: [0, 0, 0], pts: S.pts }
      return shadeOf(part, [part], { ...V, eye: 0 }, l.to, pitch) // (the token is flat: no eye)
    })
    ctx.globalAlpha = alpha * l.k
    inkStripes(ctx, x, y, r, polys)
  }
  ctx.globalAlpha = alpha
}
// a solid drawn with its middle at `c` (the figure's own px, from the head's
// centre) for (x, y) on screen: its paper, its `hatch` if it has one — pairs
// of stripes and how strong their ink is — its lines that lie on a face
// looking your way as hairlines, its outline at the weight
function drawSolid(ctx, x, y, r, c, S, V, weight, hatch = null) {
  const at = p => {
    const [sx, sy] = onView(V, [c[0] + p[0] * r, c[1] + p[1] * r, c[2] + p[2] * r], r)
    return [x + sx, y + sy]
  }
  const P = S.pts.map(at)
  // the outline is the solid's own, seen in V — the same at every zoom — its
  // corners snapped first: unsnapped, a straight edge's points sort by their
  // rounding noise and a true corner could drop out of the hull
  const snap = v => Math.round(v * 1e9) / 1e9
  const cu = c.map(v => v / r) // (its middle in head radii: the outline taken there is the same at every zoom)
  const outline = hull2(S.pts.map(p => onView(V, [cu[0] + p[0], cu[1] + p[1], cu[2] + p[2]]).map(snap)))
  const trace = list => list.forEach((i, n) => (n ? ctx.lineTo(...P[i]) : ctx.moveTo(...P[i])))
  ctx.beginPath()
  trace(outline)
  ctx.closePath()
  ctx.fill()
  if (hatch) {
    const paper = ctx.fillStyle
    const alpha = ctx.globalAlpha
    ctx.fillStyle = ctx.strokeStyle
    for (const [polys, k] of hatch) {
      ctx.globalAlpha = alpha * k
      inkStripes(ctx, x, y, r, polys)
    }
    ctx.fillStyle = paper
    ctx.globalAlpha = alpha
  }
  const eye = V.eye ? V.depth.map(v => v * V.eye) : null // (in perspective a face looks your way by where it stands)
  const front = S.faces.filter(f => (eye ? dot3(f.n, sub3(eye, cu)) - f.off : dot3(f.n, V.depth)) > 1e-6)
  ctx.lineWidth = weight * 0.2
  ctx.beginPath()
  for (const [a, b] of S.lines) {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
    if (!front.some(f => Math.abs(dot3(f.n, m) - f.off) < 1e-6)) continue
    ctx.moveTo(...at(a))
    ctx.lineTo(...at(b))
  }
  ctx.stroke()
  ctx.lineWidth = weight
  ctx.beginPath()
  trace(outline)
  ctx.closePath()
  ctx.stroke()
}
// the body's hexes lie flat in the figure's own plane: a corner `dx` across
// and `dy` down from a hex's centre, on the screen
const hexCorner = (V, dx, dy) => [dx * V.right[0] + dy * V.right[1], dx * V.down[0] + dy * V.down[1]]
// every joint of the figure, relative to the head's centre at (0, 0), for a
// head of radius `r`, seen in the view `V` — and the figure's extent (top, bottom,
// left, right), so a caller can seat its middle on a point. The drawn points
// are the screen's; `rig` keeps, per limb, each joint's place in the
// figure's own three dimensions, the frame it turns in and the reach of what
// it turns, for a tool that edits them. `at3` keeps each body part's middle
// in three dimensions, and `strokes` every line of the limbs, for a shadow.
export function figureJoints(pose, skel = SKELETON, r = 1, V = VIEWS.front) {
  const w = r * S3
  const h = r / 2
  const d = 2 * S3 * r // centre to centre, as tiles sit
  const chestY = d * S3
  const hipY = chestY + d * S3
  const baseY = hipY + r
  const step = (p, F, v, len) => {
    const [dx, dy, dz] = carry(F, v)
    return [p[0] + dx * len * r, p[1] + dy * len * r, p[2] + dz * len * r]
  }
  // a limb: root, elbow/knee, wrist/ankle — the frame its hand or foot hangs
  // in, and each joint's rig: where it is, the frame before it, the reach of
  // the segment it turns (a wrist's the fingers', an ankle's the stem's)
  const limb = (rootX, rootY, s, P, names, lens) => {
    let F = { out: [s, 0, 0], along: [0, 1, 0], toward: [0, 0, 1] }
    let p = [rootX, rootY, 0]
    const pts = [p]
    const rig = []
    names.forEach((jn, i) => {
      rig.push({ joint: jn, at: p, F, R: lens[i] * r })
      F = jointTurn(F, jn, P[jn])
      if (i < 2) {
        p = step(p, F, [0, 1, 0], lens[i])
        pts.push(p)
      }
    })
    return { pts, F, rig, open: P.open ?? HAND_OPEN }
  }
  // the HAND, as strokes (point pairs): from the wrist, the fingers out to
  // its own side and the thumb in
  const hand = l => {
    const tip = l.pts[2]
    return [[l.open / 2, skel.finger], [-l.open / 2, skel.thumb]].map(([t, len]) => [tip, step(tip, l.F, [Math.sin(rad(t)), Math.cos(rad(t)), 0], len)])
  }
  // the FOOT: the stem from the ankle down to the ground, the toe forward
  // toward the viewer and the heel back, 60° off the stem each
  const foot = l => {
    const tip = l.pts[2]
    const ground = step(tip, l.F, [0, 1, 0], skel.foot)
    const toe = step(ground, l.F, [0, 0.5, S3], skel.toe)
    const heel = step(ground, l.F, [0, 0.5, -S3], skel.heel)
    return [[tip, ground], [ground, toe], [ground, heel]]
  }
  // the shoulders are the chest hexes' outer UPPER corners, the hips the base's lower ones
  const armLens = [skel.upperArm, skel.lowerArm, skel.finger]
  const legLens = [skel.upperLeg, skel.lowerLeg, skel.foot]
  const armsL = [limb(-(d / 2 + w), chestY - h, -1, pose.larm, JOINTS.arm, armLens), limb(d / 2 + w, chestY - h, 1, pose.rarm, JOINTS.arm, armLens)]
  const legsL = [limb(-w, baseY + h, -1, pose.lleg, JOINTS.leg, legLens), limb(w, baseY + h, 1, pose.rleg, JOINTS.leg, legLens)]
  const flat = p => onView(V, p, r)
  const arms = armsL.map(l => l.pts.map(flat))
  const legs = legsL.map(l => l.pts.map(flat))
  const hands = armsL.map(l => hand(l).map(s => s.map(flat)))
  const feet = legsL.map(l => foot(l).map(s => s.map(flat)))
  const at3 = { head: [0, 0, 0], chest: [[-d / 2, chestY, 0], [d / 2, chestY, 0]], hip: [0, hipY, 0], base: [0, baseY, 0] }
  const head = flat(at3.head)
  const chest = at3.chest.map(flat)
  const hip = flat(at3.hip)
  const base = flat(at3.base)
  // the extent: the hexes' corners, and every point of the limbs
  const corners = [head, ...chest, hip, base].flatMap(([cx, cy]) =>
    [[0, -r], [w, -h], [w, h], [0, r], [-w, h], [-w, -h]].map(([dx, dy]) => {
      const [ox, oy] = hexCorner(V, dx, dy)
      return [cx + ox, cy + oy]
    })
  )
  let top = Infinity
  let bottom = -Infinity
  let left = Infinity
  let right = -Infinity
  for (const [px, py] of [...corners, ...arms.flat(), ...legs.flat(), ...hands.flat(2), ...feet.flat(2)]) {
    top = Math.min(top, py)
    bottom = Math.max(bottom, py)
    left = Math.min(left, px)
    right = Math.max(right, px)
  }
  const rig = { larm: armsL[0].rig, rarm: armsL[1].rig, lleg: legsL[0].rig, rleg: legsL[1].rig }
  // every line of the limbs — their segments, the hands' and the feet's — as [a, b] pairs in three dimensions
  const strokes = [...[...armsL, ...legsL].flatMap(l => [[l.pts[0], l.pts[1]], [l.pts[1], l.pts[2]]]), ...armsL.flatMap(hand), ...legsL.flatMap(foot)]
  return { head, chest, hip, base, at3, arms, legs, hands, feet, rig, strokes, top, bottom, left, right, mid: (top + bottom) / 2 }
}

// draw the figure with its head centred on (x, y). `body` is the body's own
// alpha (hexes and limbs) under the head's: at 0 the head alone draws, so a
// figure can grow its body in from the lone token the map shows. Seen from
// the side or the top, the body's hexes, flat as paper, go edge-on — unless
// it is `solid`: then the body is in the round, its parts laid far to near.
// The BELLY (the hip) is `solid.belly` of a full hex's depth, front and
// back; the BUTT (the base) is `solid.butt` of it behind and the belly's in
// front, so the two meet on one line down the front. `head` off leaves the
// head out: for a caller that draws its own over the body (the map's token).
// Under `lights` a body in the round shades itself (see shadeOf): the head
// shadows the rest whoever draws it. And the WHOLE FIGURE CATCHES THE LIGHT
// (litBand): a hatched band outside every edge of its outline that faces
// it — its parts' and its limbs' — laid down first, under the whole figure,
// so it shows against whatever lies behind it and never on its own body. A
// caller drawing its own head gives that head's outline as `token` (in head
// radii, about its centre) for the band to run round it too.
export function drawFigure(ctx, x, y, r, ink, surface, weight, pose, skel = SKELETON, alpha = 1, body = 1, V = VIEWS.front, solid = null, head = true, lights = null, token = null) {
  const j = figureJoints(pose, skel, r, V)
  const w = r * S3
  const h = r / 2
  const at = (cx, cy, dx, dy) => {
    const [ox, oy] = hexCorner(V, dx, dy)
    return [cx + ox, cy + oy]
  }
  const hex = (cx, cy) => {
    ctx.beginPath()
    ctx.moveTo(...at(cx, cy, 0, -r))
    ctx.lineTo(...at(cx, cy, w, -h))
    ctx.lineTo(...at(cx, cy, w, h))
    ctx.lineTo(...at(cx, cy, 0, r))
    ctx.lineTo(...at(cx, cy, -w, h))
    ctx.lineTo(...at(cx, cy, -w, -h))
    ctx.closePath()
  }
  ctx.strokeStyle = ink
  ctx.fillStyle = surface
  ctx.lineWidth = weight
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  // the head: the cube's own look — outline at the weight, and inside it the
  // cube's three thin edges, centre to the upper corners and the foot
  const drawHead = () => {
    if (solid) {
      ctx.globalAlpha = alpha
      drawSolid(ctx, x, y, r, j.at3.head, CUBE, V, weight)
      return
    }
    const hx = x + j.head[0]
    const hy = y + j.head[1]
    ctx.globalAlpha = alpha
    hex(hx, hy)
    ctx.fill()
    ctx.stroke()
    ctx.lineWidth = weight * 0.2
    ctx.beginPath()
    ctx.moveTo(hx, hy)
    ctx.lineTo(...at(hx, hy, w, -h))
    ctx.moveTo(hx, hy)
    ctx.lineTo(...at(hx, hy, -w, -h))
    ctx.moveTo(hx, hy)
    ctx.lineTo(...at(hx, hy, 0, r))
    ctx.stroke()
    ctx.lineWidth = weight
  }
  if (body <= 0.002) {
    if (head) drawHead()
  } else {
    const limbs = () => {
      ctx.globalAlpha = alpha * body
      ctx.beginPath()
      for (const l of [...j.arms, ...j.legs]) {
        ctx.moveTo(x + l[0][0], y + l[0][1])
        ctx.lineTo(x + l[1][0], y + l[1][1])
        ctx.lineTo(x + l[2][0], y + l[2][1])
      }
      for (const [a, b] of [...j.hands.flat(), ...j.feet.flat()]) {
        ctx.moveTo(x + a[0], y + a[1])
        ctx.lineTo(x + b[0], y + b[1])
      }
      ctx.stroke()
    }
    const paper = () => {
      ctx.globalAlpha = alpha * body
      for (const [cx, cy] of [j.base, j.hip, ...j.chest]) {
        hex(x + cx, y + cy)
        ctx.fill()
        ctx.stroke()
      }
      if (head) drawHead()
    }
    // IN THE ROUND the limbs go in among the parts, far to near, line by
    // line: seen from above the chest covers the legs it stands over, and
    // they come out from under it. Flat, they draw OVER the paper, head
    // included, unless the pose says `under` — then they go down first and
    // their roots tuck beneath it
    if (solid) {
      const belly = solid.belly ?? 1
      const items = [{ c: j.at3.base, S: hexDeep(belly, solid.butt ?? 1) }, { c: j.at3.hip, S: hexDeep(belly, belly) }, ...j.at3.chest.map(c => ({ c, S: HEX3 }))]
      if (head) items.push({ c: j.at3.head, S: CUBE, head: true })
      if (lights && lights.length) {
        const pitch = hatchPitch(ctx, weight) / r
        const reach = Math.max(LIT_REACH * weight, LIT_MIN / pxScale(ctx)) / r
        const parts = items.map(p => ({ S: p.S, c: p.c.map(v => v / r), pts: p.S.pts.map(q => [p.c[0] / r + q[0], p.c[1] / r + q[1], p.c[2] / r + q[2]]) }))
        for (const l of lights) {
          const seen = [V.right, V.down, V.depth, V.eye || 0, l.to, pitch, belly, solid.butt ?? 1, head].join()
          const shades = keptOr("body," + seen, () => {
            const casters = head ? parts : [...parts, { pts: cubeToward(V).pts }] // (the caller's own head: the token's cube)
            return parts.map(p => shadeOf(p, casters, V, l.to, pitch))
          })
          items.forEach((p, i) => (p.hatch ||= []).push([shades[i], l.k]))
          const band = keptOr(["lit", seen, weight / r, reach, token || "", JSON.stringify(pose), JSON.stringify(skel)].join(), () => {
            const flat = p => onView(V, p, r).map(v => v / r)
            const snap = v => Math.round(v * 1e9) / 1e9
            const rims = parts.map(p => {
              const pts = p.pts.map(q => onView(V, q))
              return hull2(pts.map(q => q.map(snap))).map(i => pts[i])
            })
            if (token) rims.push(token)
            return litBand(j.strokes.map(([a, b]) => [flat(a), flat(b)]), rims, V, l.to, weight / r, reach, pitch)
          })
          ctx.globalAlpha = alpha * body * l.k
          inkStripes(ctx, x, y, r, band[0])
          ctx.fillStyle = ink
          inkStripes(ctx, x, y, r, band[1])
          ctx.fillStyle = surface
        }
      }
      for (const p of items) p.z = dot3(p.c, V.depth)
      const tie = pose.under ? -1e-6 : 1e-6 // (level with a part, a line goes over it — under it when the pose tucks its limbs)
      for (const [a, b] of j.strokes) items.push({ seg: [a, b], z: dot3([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], V.depth) + tie })
      items.sort((a, b) => a.z - b.z)
      for (const p of items) {
        if (p.seg) {
          const [ax, ay] = onView(V, p.seg[0], r)
          const [bx, by] = onView(V, p.seg[1], r)
          ctx.globalAlpha = alpha * body
          ctx.lineWidth = weight
          ctx.beginPath()
          ctx.moveTo(x + ax, y + ay)
          ctx.lineTo(x + bx, y + by)
          ctx.stroke()
        } else {
          ctx.globalAlpha = p.head ? alpha : alpha * body
          drawSolid(ctx, x, y, r, p.c, p.S, V, weight, p.hatch)
        }
      }
    } else if (pose.under) {
      limbs()
      paper()
    } else {
      paper()
      limbs()
    }
  }
  ctx.lineWidth = weight
  ctx.globalAlpha = 1
}
