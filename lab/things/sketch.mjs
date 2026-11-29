// node lab/things/sketch.mjs [name] [right] → lab/things/out/<name>.png (default: things; `right` puts the sun on the right)
// THE THINGS THAT STAND IN THE WORLD, on one sheet. Those in the game — the
// bed, four works, and what lies on the ground — are drawn by the game's own
// code (lib/things.js) on a canvas that writes SVG, each on the triangles it
// stands on there; candidates are sketched here with the same kit. Each is BUILT FROM THE
// MATERIALS ITS BILL NAMES, in the item icons' three tones (paper, hatch, ink).
// The world is the head's cube: `a` down to the right and `b` up to the right
// along the lattice's two slanted lines, `h` straight up — a point is [a, b, h]
// in lattice edges. The whole sheet again, underneath, at the map's own size.
import fs from "node:fs"
import path from "node:path"
import { execSync } from "node:child_process"
import * as F from "../../lib/figure.js"
import * as T from "../../lib/things.js"

const HERE = path.dirname(new URL(import.meta.url).pathname)
const S3 = 0.8660254
const TAU = Math.PI * 2
const INK = "#161616"
const PAPER = "#f2f1ee"
const f2 = v => +v.toFixed(2)
const rng = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k)
const sub = (a, b) => a.map((v, i) => v - b[i])

// THE SCALE: a lattice edge in px (the outline is a thirty-fifth of it)
const s = 112
const WT = s / 35
// THE SUN of the sheet: where a point's shadow lands on the ground per edge of
// its height, in a and b (low on the left — or on the right, when asked) — and
// as the one light the things stand under: its shadows' fall on the screen per
// px of height, their colour, its strength
const SUN = process.argv[3] === "right" ? [-0.45, -0.1] : [0.41, 0.17]
const FALL = { x: (SUN[0] + SUN[1]) * S3, y: (SUN[0] - SUN[1]) * 0.5, colour: "rgba(32,38,28,0.3)", k: 1 }
const LIGHTS = [FALL]
// a ground point on the sheet, from a thing's corner at g
const at = (g, [a, b]) => [g[0] + (a + b) * S3 * s, g[1] + (a - b) * 0.5 * s]
const dOf = (pts, close = true) => pts.map((p, i) => (i ? "L" : "M") + f2(p[0]) + " " + f2(p[1])).join("") + (close ? "Z" : "")

// a canvas that writes SVG: what the drawers ask of one
class Rec {
  out = []
  d = ""
  fillStyle = "#000"
  strokeStyle = "#000"
  lineWidth = 1
  globalAlpha = 1
  lineJoin = "round"
  lineCap = "round"
  beginPath() { this.d = "" }
  moveTo(x, y) { this.d += `M${f2(x)} ${f2(y)}` }
  lineTo(x, y) { this.d += `L${f2(x)} ${f2(y)}` }
  closePath() { this.d += "Z" }
  fill() { this.out.push(`<path d="${this.d}" fill="${this.fillStyle}" fill-opacity="${f2(this.globalAlpha)}"/>`) }
  stroke() { this.out.push(`<path d="${this.d}" fill="none" stroke="${this.strokeStyle}" stroke-width="${f2(this.lineWidth)}" stroke-opacity="${f2(this.globalAlpha)}" stroke-linejoin="round" stroke-linecap="round"/>`) }
  save() {}
  restore() {}
}

// ── SKETCHED HERE (not in the game) ─────────────────────────────────
const WTe = 1 / 35 // the outline, in edges
// THE LARDER: a rough box of round branches tied with cord, with a lid, on
// four rock shards. Every branch is its own stick — pale, outlined, round at
// its ends, none quite straight or the same length. The walls' branches stand
// apart, lashed across outside the corner posts, the dim inside between them;
// the lid is branches laid side by side under two more, tied across them.
function larderCrate(K) {
  const rnd = rng(41)
  const unit = v => {
    const l = Math.hypot(...v) || 1
    return v.map(x => x / l)
  }
  const cast = p => [...K.P([p[0], p[1], 0]), p[2] || 0]
  const RIM = WTe * 0.6
  // a round branch through its points, D thick
  const stick = (pts, D) => ({ ops: [["stroke", "ink", D, [pts.map(K.P)], false], ["stroke", "paper", D - 2 * RIM, [pts.map(K.P)], false]], casts: { hulls: [], lines: [[pts.map(cast), D]] }, edge: { rims: [], lines: T.segments(pts.map(K.P), D) } })
  // …one laid from A to B: past both by its own measure, its ends a little off the line, a bend in it — and now and then a twig left on
  const rough = (A, B, D = 0.08, past = [0.04, 0.17]) => {
    const d = unit(sub(B, A))
    const off = k => [0, 1, 2].map(() => (rnd() - 0.5) * k)
    const A2 = add(add(A, d, -(past[0] + (past[1] - past[0]) * rnd())), off(0.03))
    const B2 = add(add(B, d, past[0] + (past[1] - past[0]) * rnd()), off(0.03))
    const t = 0.35 + 0.3 * rnd()
    const mid = add(A2.map((v, i) => v + (B2[i] - v) * t), off(0.034))
    const thick = D * (0.8 + 0.36 * rnd())
    const it = stick([A2, mid, B2], thick)
    if (rnd() < 0.3) {
      const twig = stick([mid, add(add(mid, d, 0.09), [0.03, -0.03, 0.05])], thick * 0.62)
      it.ops.unshift(...twig.ops)
    }
    return it
  }
  const [a0, a1, b0, b1] = [0.28, 1.12, 0.38, 0.9]
  const [h0, h1] = [0.22, 0.64] // its floor, and its rim
  const up = k => h0 + (h1 - h0) * k
  // the legs: far, left, right, near
  const legs = [[a0 + 0.07, b1 - 0.07, 2.2, 3], [a0 + 0.07, b0 + 0.07, 3.6, 5], [a1 - 0.07, b1 - 0.07, 0.9, 8], [a1 - 0.07, b0 + 0.07, -0.6, 13]].map(([a, b, turn, seed]) => K.shard([a, b, 0], 0.13, h0 + 0.04, turn, seed))
  // the dim inside, seen through the wall toward you (b = b0) and the one to its right (a = a1) — and the dark of its open top
  const walls = [[[a1, b0, h0], [a1, b1, h0], [a1, b1, h1], [a1, b0, h1]], [[a0, b0, h0], [a1, b0, h0], [a1, b0, h1], [a0, b0, h1]]]
  const inside = { ops: [...walls.flatMap(wall => K.toned(wall.map(K.P), "hatch")), ["fill", "ink", [[[a0, b0, h1], [a1, b0, h1], [a1, b1, h1], [a0, b1, h1]].map(K.P)]]], casts: { hulls: [[h0, h1].flatMap(h => [[a0, b0, h], [a1, b0, h], [a1, b1, h], [a0, b1, h]]).map(cast)], lines: [] }, edge: { rims: [], lines: [] } }
  // the corner posts you see: right, left, near
  const posts = [[a1, b1], [a0, b0], [a1, b0]].map(([a, b]) => rough([a, b, h0 - 0.02], [a, b, h1 + 0.02], 0.085, [0.01, 0.09]))
  // the walls' branches, lashed across outside the posts: the right wall's sit between the heights of the near one's
  const right = [0.2, 0.52, 0.84].map(k => rough([a1 + 0.035, b1, up(k)], [a1 + 0.035, b0, up(k)]))
  const front = [0.04, 0.36, 0.68, 0.98].map(k => rough([a0, b0 - 0.035, up(k)], [a1, b0 - 0.035, up(k)]))
  const knots = [[a0, b0 - 0.035, up(0.04)], [a0, b0 - 0.035, up(0.98)], [a1, b0 - 0.035, up(0.04)], [a1, b0 - 0.035, up(0.98)], [a1 + 0.035, b1, up(0.2)], [a1 + 0.035, b1, up(0.84)]].map(p => K.lash(p, 0.9, 0.85))
  // the lid: branches side by side along the box, far to near, two more across them, tied where they cross the outer ones
  const top = h1 + 0.06
  const n = 6
  const row = i => b1 + 0.05 - ((b1 - b0 + 0.1) * i) / (n - 1)
  const lid = Array.from({ length: n }, (_, i) => rough([a0, row(i), top], [a1, row(i), top], 0.095, [0.03, 0.17]))
  const across = [0.2, 0.8].map(k => rough([a0 + (a1 - a0) * k, row(0), top + 0.07], [a0 + (a1 - a0) * k, row(n - 1), top + 0.07], 0.08, [0.03, 0.1]))
  const ties = [0.2, 0.8].flatMap(k => [row(0), row(n - 1)].map(bb => K.lash([a0 + (a1 - a0) * k, bb, top + 0.07], 0.3, 0.8)))
  return [...legs, inside, ...posts, ...right, ...front, ...knots, ...lid, ...across, ...ties]
}

// ── THE SHEET ───────────────────────────────────────────────────────
const W = 1400
const H = 1470
const out = []
// a patch of the lattice under a thing: a0..a1 by b0..b1 of it, in its ground's colour
function ground(g, a0, a1, b0, b1, colour) {
  const c = (a, b) => at(g, [a, b])
  let d = ""
  for (let a = Math.ceil(a0); a <= a1; a++) d += dOf([c(a, b0), c(a, b1)], false)
  for (let b = Math.ceil(b0); b <= b1; b++) d += dOf([c(a0, b), c(a1, b)], false)
  for (let k = Math.floor(a0 + b0) + 1; k < a1 + b1; k++) {
    // the third way: the short diagonals, straight up the screen
    const lo = Math.max(a0, k - b1)
    const hi = Math.min(a1, k - b0)
    if (hi > lo) d += dOf([c(lo, k - lo), c(hi, k - hi)], false)
  }
  return `<path d="${dOf([c(a0, b0), c(a1, b0), c(a1, b1), c(a0, b1)])}" fill="${colour}"/>` + `<path d="${d}" fill="none" stroke="${INK}" stroke-opacity="0.16" stroke-width="0.9"/>`
}
// the figure, standing with its feet on a point of the ground — as tall as
// the map's is up close: one lattice triangle, head to feet — and its shadow
const FIG_1 = F.figureJoints(F.POSES.stand, F.SKELETON, 1, F.VIEWS.front)
const FIG_R = (S3 * s) / (FIG_1.bottom - FIG_1.top)
function figure(feet) {
  const J = F.figureJoints(F.POSES.stand, F.SKELETON, FIG_R, F.VIEWS.front)
  const c = new Rec()
  c.fillStyle = FALL.colour
  c.beginPath()
  F.traceBody(c, feet[0] + J.bottom * FALL.x, feet[1] + J.bottom * FALL.y, FIG_R, { right: [1, -FALL.x, 0], down: [0, -FALL.y, 1] }, F.BODY_ROUND, J.strokes, WT, true)
  c.fill()
  F.drawFigure(c, feet[0], feet[1] - J.bottom, FIG_R, INK, PAPER, WT, F.POSES.stand)
  return c.out.join("")
}
// ONE THING ON ITS GROUND: the patch, the triangles it stands on (`foot`, a
// shade darker), the thing — the game's own by its name (`what`), standing on
// the middle of those triangles as it does there, or one sketched here
// (`make`, about `mid`) — the figure beside it, and its name
function scene({ g, patch, colour, what, make, mid, foot, name, note, fig }) {
  let svg = ground(g, ...patch, colour)
  if (foot) svg += `<path d="${foot.map(t => dOf(t.map(p => at(g, p)))).join("")}" fill="#000" fill-opacity="0.07"/>`
  const c = new Rec()
  if (what) {
    // (the middle of its triangles: the mean of their own middles)
    const m = foot.map(t => t.reduce((q, p) => add(q, p, 1 / 3), [0, 0])).reduce((q, p) => add(q, p, 1 / foot.length), [0, 0])
    T.drawThing(c, what, ...at(g, m), s, INK, PAPER, 1, LIGHTS)
  } else T.drawParts(c, make(T.kit(mid, T.sunOf(FALL))), ...at(g, mid), s, INK, PAPER, 1, LIGHTS)
  svg += c.out.join("")
  if (fig) svg += figure(at(g, fig))
  if (name) {
    const x = at(g, [(patch[0] + patch[1]) / 2, (patch[2] + patch[3]) / 2])[0]
    const y = at(g, [patch[1], patch[2]])[1] + 26
    svg += `<text x="${f2(x)}" y="${f2(y)}" font-family="Menlo,monospace" font-size="14" text-anchor="middle" fill="#2a2a2a">${name}</text>`
    if (note) svg += `<text x="${f2(x)}" y="${f2(y + 19)}" font-family="Menlo,monospace" font-size="12" text-anchor="middle" fill="#6a6a6a">${note}</text>`
  }
  return svg
}

const CENTRE = "hsl(32 58% 60%)" // home's middle tile wears your own colour: one of them
const GREY = "#d8d8d8" // the rest of home
const LAND = "#b9c7a2" // any land
const heading = (x, y, t) => `<text x="${x}" y="${y}" font-family="Menlo,monospace" font-size="15" font-weight="700" fill="#161616">${t}</text>`
// THE TRIANGLES EACH STANDS ON in the game (lib/sim.js SHAPE_TRIS), as they lie there
const BED = [[[0, 0], [1, 0], [0, 1]], [[1, 0], [1, 1], [0, 1]]]
const ONE = [[[0, 0], [1, 0], [0, 1]]]
const DIAMOND = [[[2, 0], [1, 0], [1, 1]], [[1, 0], [1, 1], [0, 1]]]
const THREE = [[[0, 0], [1, 0], [0, 1]], [[1, 0], [1, 1], [0, 1]], [[0, 1], [1, 1], [0, 2]]]
const FOUR = [[[1, 0], [2, 0], [1, 1]], [[0, 0], [1, 0], [0, 1]], [[1, 0], [1, 1], [0, 1]], [[0, 1], [1, 1], [0, 2]]]

// IN THE GAME: the bed and four works, drawn by the game's own code
out.push(heading(40, 44, "IN THE GAME"))
out.push(scene({ g: [70, 215], patch: [-0.5, 1.6, -0.5, 1.6], colour: CENTRE, what: "bed", foot: BED, name: "the bed of leaves", fig: [1.38, 1.02, 0] }))
out.push(scene({ g: [520, 215], patch: [-0.45, 1.25, -0.45, 1.25], colour: LAND, what: "cooking fire", foot: ONE, name: "cooking fire", note: "three shards" }))
out.push(scene({ g: [900, 215], patch: [-0.3, 2.3, -0.5, 1.5], colour: GREY, what: "drying rack", foot: DIAMOND, name: "drying rack", note: "four branches, two cords", fig: [2.05, 0.9, 0] }))
out.push(scene({ g: [120, 610], patch: [-0.3, 2.3, -0.5, 1.5], colour: GREY, what: "tanning rack", foot: DIAMOND, name: "tanning rack", note: "four branches, a rope — and the hide on it", fig: [2.05, 0.9, 0] }))
out.push(scene({ g: [720, 610], patch: [-0.5, 1.6, -0.3, 2.2], colour: GREY, what: "charcoal pit", foot: THREE, name: "charcoal pit", note: "three rocks, two branches", fig: [1.5, 0.95, 0] }))
// NOT IN THE GAME YET: the larder — a rough box of round branches on four shards, with a lid
out.push(heading(40, 880, "THE LARDER (not in the game)"))
out.push(scene({ g: [60, 1050], patch: [-0.2, 2.15, -0.2, 2.15], colour: GREY, make: larderCrate, mid: [0.667, 0.667], name: "a rough box of branches, tied with cord", note: "on four rock shards, its lid branches too", fig: [1.72, 0.66, 0], foot: FOUR }))
// WHAT LIES ON THE GROUND, each as its own material (in the game: a pile is drawn as the thing itself)
out.push(heading(1000, 880, "AS THEY LIE ON THE GROUND"))
;["plants", "branches", "wood", "rock", "hide", "firewood"].forEach((what, i) => out.push(scene({ g: [990 + (i % 2) * 205, 975 + (i >> 1) * 175], patch: [0, 1, 0, 1], colour: GREY, what, foot: BED, name: what })))

const name = process.argv[2] || "things"
const body = out.join("")
// the sheet, and under it the same drawings AT THE MAP'S OWN SIZE: a lattice
// edge of 36 px, which is a tile about 290 px in radius
const K0 = 36 / s
const tall = H + Math.ceil(H * K0) + 60
const side = Math.max(W, tall)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><rect width="100%" height="100%" fill="${PAPER}"/>${body}<line x1="40" y1="${H + 6}" x2="${W - 40}" y2="${H + 6}" stroke="#161616" stroke-opacity="0.25"/>${heading(40, H + 34, "AT THE MAP'S OWN SIZE")}<g transform="translate(40 ${H + 44}) scale(${K0})">${body}</g></svg>`
const tmp = path.join(HERE, "out", "." + name + ".svg")
const png = path.join(HERE, "out", name + ".png")
fs.mkdirSync(path.join(HERE, "out"), { recursive: true })
fs.writeFileSync(tmp, svg)
execSync(`qlmanage -t -s ${side} -o "${path.join(HERE, "out")}" "${tmp}" >/dev/null 2>&1`)
execSync("python3 -", {
  input: `
from PIL import Image
im = Image.open(${JSON.stringify(tmp + ".png")}).convert("RGB")
k = im.width / ${side}
im.crop((0, 0, round(${W} * k), round(${tall} * k))).save(${JSON.stringify(png)})
`
})
for (const f of [tmp, tmp + ".png"]) fs.rmSync(f, { force: true })
console.log(png)
