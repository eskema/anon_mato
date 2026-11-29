// THE ITEMS' ICONS — the drawings of lab/icons/free (v4) as the game paints
// them. An icon is a list of SVG elements in a 2-unit frame, each wearing one
// class:
//   s / t     the pen (0.1) and the thin pen (0.055), in ink
//   f         solid ink
//   h         half-tone: ink in fine stripes
//   p         a CUT, and ps / pt the two pens cutting
// A cut takes away what was drawn under it, so whatever the icon stands on
// shows through: a box's own paper, or the map. Each icon is painted once per
// size and colour onto a small canvas of its own and blitted from there.
import { ITEM_SVG } from "./itemsvg.js"

// A NAME ENDING ` + <word>` where a `mark/<word>` is drawn wears the icon of the
// name before it with that mark laid on top: a meal cooked with salt in the pot
// (`herbed fish + salt`) is its meal's icon with the pinch on it (RULES 105)
const own = k => Object.prototype.hasOwnProperty.call(ITEM_SVG, k)
const MARKED = new Map() // name → its drawing with the mark on, or null: worked out once
const svgOf = k => {
  if (typeof k !== "string") return null
  if (own(k)) return ITEM_SVG[k]
  if (!MARKED.has(k)) {
    const m = / \+ ([a-z]+)$/.exec(k)
    const base = m && own("mark/" + m[1]) ? svgOf(k.slice(0, m.index)) : null
    MARKED.set(k, base ? base + ITEM_SVG["mark/" + m[1]] : null)
  }
  return MARKED.get(k)
}
export const hasItemIcon = k => !!svgOf(k)

const PEN = { s: 0.1, t: 0.055, ps: 0.1, pt: 0.055 }
const NUM = /-?\d*\.?\d+(?:e-?\d+)?/g
const numsOf = s => (s.match(NUM) || []).map(Number)
const attrOf = (tag, name) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)
  return m ? m[1] : null
}
// a 2D matrix as the canvas takes it, [a, b, c, d, e, f]; mul(m, n) is n first, then m
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5]
]
// an SVG transform list — translate(x y), rotate(deg [cx cy]), scale(k [ky]) — read left to right
function matrixOf(list) {
  let m = [1, 0, 0, 1, 0, 0]
  for (const [, fn, args] of list.matchAll(/([a-z]+)\(([^)]*)\)/g)) {
    const v = numsOf(args)
    if (fn === "translate") m = mul(m, [1, 0, 0, 1, v[0], v[1] || 0])
    else if (fn === "scale") m = mul(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0])
    else if (fn === "rotate") {
      const r = (v[0] * Math.PI) / 180
      let t = [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]
      if (v.length > 2) t = mul(mul([1, 0, 0, 1, v[1], v[2]], t), [1, 0, 0, 1, -v[1], -v[2]])
      m = mul(m, t)
    }
  }
  return m
}
// one drawing as its strokes and fills: { cls, path, m } — a Path2D in its own
// coordinates and the matrix its groups place it by
function parse(svg) {
  const ops = []
  const stack = [[1, 0, 0, 1, 0, 0]]
  for (const [, close, name, rest] of svg.matchAll(/<(\/?)([a-z]+)([^>]*)>/g)) {
    const top = stack[stack.length - 1]
    if (name === "g") {
      if (close) stack.pop()
      else stack.push(mul(top, matrixOf(attrOf(rest, "transform") || "")))
      continue
    }
    const a = n => +attrOf(rest, n)
    const p = name === "path" ? new Path2D(attrOf(rest, "d")) : new Path2D()
    if (name === "circle") p.arc(a("cx"), a("cy"), a("r"), 0, Math.PI * 2)
    else if (name === "ellipse") p.ellipse(a("cx"), a("cy"), a("rx"), a("ry"), 0, 0, Math.PI * 2)
    else if (name === "rect") p.rect(a("x"), a("y"), a("width"), a("height"))
    else if (name === "line") {
      p.moveTo(a("x1"), a("y1"))
      p.lineTo(a("x2"), a("y2"))
    } else if (name === "polygon" || name === "polyline") {
      const v = numsOf(attrOf(rest, "points") || "")
      for (let i = 0; i + 1 < v.length; i += 2) i ? p.lineTo(v[i], v[i + 1]) : p.moveTo(v[i], v[i + 1])
      if (name === "polygon") p.closePath()
    } else if (name !== "path") continue
    const own = attrOf(rest, "transform")
    ops.push({ cls: attrOf(rest, "class") || "s", path: p, m: own ? mul(top, matrixOf(own)) : top })
  }
  return ops
}
const PARSED = new Map() // name → its ops, read on first use
const opsOf = k => {
  if (!hasItemIcon(k)) return null
  if (!PARSED.has(k)) PARSED.set(k, parse(svgOf(k)))
  return PARSED.get(k)
}
// the half-tone's stripes: 0.032 of ink every 0.09, laid 30° off the level and
// wide enough to cover any shape in the frame once it is clipped to it
let stripes = null
function hatch() {
  if (stripes) return stripes
  stripes = new Path2D()
  for (let i = -40; i <= 40; i++) stripes.rect(-4, i * 0.09, 8, 0.032)
  return stripes
}
// an icon painted `px` device pixels square in one colour, its cuts left clear
function paint(ops, px, colour) {
  const cv = document.createElement("canvas")
  cv.width = cv.height = px
  const c = cv.getContext("2d")
  c.translate(px / 2, px / 2)
  c.scale(px / 2, px / 2)
  c.lineCap = c.lineJoin = "round"
  c.fillStyle = c.strokeStyle = colour
  for (const o of ops) {
    c.save()
    c.transform(...o.m)
    c.globalCompositeOperation = o.cls[0] === "p" ? "destination-out" : "source-over"
    if (o.cls === "h") {
      c.clip(o.path)
      c.rotate(-Math.PI / 6)
      c.fill(hatch())
    } else if (o.cls === "f" || o.cls === "p") c.fill(o.path)
    else {
      c.lineWidth = PEN[o.cls] || PEN.s
      c.stroke(o.path)
    }
    c.restore()
  }
  return cv
}
// WHERE AN ICON'S INK SITS down its frame: { top, bottom }, 0 at the frame's top
// edge and 1 at its foot. A drawing rarely fills its frame evenly, so whoever
// lines an icon up with something (a word beside it) goes by this, not by the
// frame. Measured once, off a painting of the icon.
const INK = new Map()
export function itemIconInk(k) {
  if (INK.has(k)) return INK.get(k)
  const ops = opsOf(k)
  let ink = { top: 0, bottom: 1 }
  if (ops) {
    const n = 96
    const a = paint(ops, n, "#000").getContext("2d").getImageData(0, 0, n, n).data
    const rows = []
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (a[(y * n + x) * 4 + 3] > 40) { rows.push(y); break }
    if (rows.length) ink = { top: rows[0] / n, bottom: (rows[rows.length - 1] + 1) / n }
  }
  INK.set(k, ink)
  return ink
}
const PAINTED = new Map() // "name|px|colour" → its canvas
// THE ICON of item `k`, `side` wide and tall with its top-left corner at (x, y),
// in `colour`, at the context's own alpha. It is painted at the device's
// resolution, whatever the context is scaled by, and set down on whole device
// pixels so it stays sharp. Nothing is drawn for a kind with no icon.
export function drawItemIcon(ctx, k, x, y, side, colour) {
  const ops = opsOf(k)
  if (!ops) return
  const t = ctx.getTransform()
  const scale = Math.hypot(t.a, t.b)
  const px = Math.max(1, Math.round(side * scale))
  if (scale > 0 && !t.b && !t.c) {
    x = (Math.round(t.e + x * t.a) - t.e) / t.a
    y = (Math.round(t.f + y * t.d) - t.f) / t.d
  }
  const id = `${k}|${px}|${colour}`
  let cv = PAINTED.get(id)
  if (!cv) {
    if (PAINTED.size > 600) PAINTED.clear()
    PAINTED.set(id, (cv = paint(ops, px, colour)))
  }
  ctx.drawImage(cv, x, y, side, side)
}
