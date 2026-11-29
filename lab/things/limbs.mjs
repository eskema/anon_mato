// node lab/things/limbs.mjs [name] → lab/things/out/<name>.png (default: limbs)
// A SKETCH: THE FIGURE'S LIGHT EDGE, on the side the light comes from, three
// ways to choose between. The figure is the game's own (lib/figure.js, and its
// drawers cut out of lib/render.js). Way 3 is what the game draws; ways 1 and 2
// are drawn here, under the figure, in its place. Each is shown over dark
// ground, a hatched thing, a line drawing and the figure's own shadow, at the
// map's sizes too, with the light on one side and then the other.
// Drawn at two pixels to the unit, as a retina screen draws.
import fs from "node:fs"
import path from "node:path"
import { execSync } from "node:child_process"

const HERE = path.dirname(new URL(import.meta.url).pathname)
const OUT = path.join(HERE, "out")
fs.mkdirSync(OUT, { recursive: true })
const F = await import(path.join(HERE, "../../lib/figure.js") + "?t=" + Date.now())
const src = fs.readFileSync(path.join(HERE, "../../lib/render.js"), "utf8")
const cut = (a, b) => {
  const i = src.indexOf(a)
  const j = src.indexOf(b, i)
  if (i < 0 || j < 0) throw new Error("not found in render.js: " + a.slice(0, 40))
  return src.slice(i, j)
}
const G = new Function(
  "drawJointedFigure", "figureJoints", "tiltView", "hatchHead", "TOKEN_OUTLINE", "SKELETON", "POSES", "traceBody", "BODY_ROUND", "FIG_EYE",
  [
    "const S3 = 0.8660254",
    cut("export const playerWeight", "\n").replace("export ", ""),
    cut("export function drawPlayer(", "\n// ").replace("export function", "function"),
    cut("const BODY_FEET = ", "\n// the map figure's head"),
    cut("const figView = ", "\n// THE FIGURE'S SHADOW"),
    cut("function drawPlayerShadow(", "\n// THE FIGURE LYING DOWN"),
    "return { playerWeight, drawPlayer, drawPlayerShadow, figView, feetDrop }"
  ].join("\n")
)(F.drawFigure, F.figureJoints, F.tiltView, F.hatchHead, F.TOKEN_OUTLINE, F.SKELETON, F.POSES, F.traceBody, F.BODY_ROUND, F.FIG_EYE)

const SCALE = 2
const INK = "#161616"
const PAPER = "#f2f1ee"
const f2 = v => +v.toFixed(2)
class Rec {
  out = []
  d = ""
  fillStyle = "#000"
  strokeStyle = "#000"
  lineWidth = 1
  globalAlpha = 1
  lineJoin = "round"
  lineCap = "round"
  filter = "none"
  getTransform() { return { a: SCALE, b: 0 } }
  beginPath() { this.d = "" }
  moveTo(x, y) { this.d += `M${f2(x)} ${f2(y)}` }
  lineTo(x, y) { this.d += `L${f2(x)} ${f2(y)}` }
  closePath() { this.d += "Z" }
  fill() { this.out.push(`<path d="${this.d}" fill="${this.fillStyle}" fill-opacity="${f2(this.globalAlpha)}"/>`) }
  stroke() { this.out.push(`<path d="${this.d}" fill="none" stroke="${this.strokeStyle}" stroke-width="${f2(this.lineWidth)}" stroke-opacity="${f2(this.globalAlpha)}" stroke-linejoin="round" stroke-linecap="round"/>`) }
  save() {}
  restore() {}
}
const UI = 59
const weightOf = r => Math.min(1, r / ((2 / 3) * UI)) * G.playerWeight(UI)
const lightOf = (vx, vy, k = 1) => {
  const len = Math.hypot(vx, 1, vy)
  return { v: { x: vx, y: vy }, to: [-vx / len, -1 / len, -vy / len], k }
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

// the hatch, as the figure's own shade lays it (lib/figure.js): stripes down to
// the right, one through the head's centre
const HX = Math.cos((52 * Math.PI) / 180)
const HY = Math.sin((52 * Math.PI) / 180)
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
function stripes(out, poly, pitch, wide) {
  const P = poly.map(([x, y]) => [x * HY - y * HX, x * HX + y * HY])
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
const dOf = polys => polys.map(poly => poly.map((p, i) => (i ? "L" : "M") + f2(p[0]) + " " + f2(p[1])).join("") + "Z").join("")

// THE WAYS: how wide the edge stands off the line, in line weights (and never
// under so many of the sheet's pixels), and what fills it
const WAYS = {
  line: { name: "1  a single light line", wide: 0.4, min: 1 },
  marks: { name: "2  light hatch marks", wide: 0.9, min: 2, marks: true },
  band: { name: "3  a hatched band: paper with the shade's own ink stripes (in the game now)" }
}
// the edge of one way under a figure whose head is at (x, y): outside every
// edge of its outline that faces the light — its limbs' lines on whichever
// side the light is, its parts' hexes where they look toward it — thinner as
// the light swings round to shine along an edge or straight at you. (As the
// game's litMarks lays its marks; the parts' outlines here are the plain hexes
// the front view shows.)
const HEX = [[0, -1], [0.8660254, -0.5], [0.8660254, 0.5], [0, 1], [-0.8660254, 0.5], [-0.8660254, -0.5]]
function edge(x, y, r, V, wt, lights, way) {
  const W = WAYS[way]
  if (!W.wide) return ""
  const j = F.figureJoints(F.POSES.stand, F.SKELETON, r, V)
  const pitch = Math.max(0.6 * wt, 2.4 / SCALE)
  const reach = Math.max(W.wide * wt, W.min / SCALE)
  let svg = ""
  for (const l of lights) {
    const from = [dot(l.to, V.right), dot(l.to, V.down)]
    const polys = []
    const band = (a, b, nx, ny, side) => {
      const off = wt / 2 + reach * Math.min(1, side / 0.3)
      polys.push([a, b, [b[0] + nx * off, b[1] + ny * off], [a[0] + nx * off, a[1] + ny * off]])
      return off
    }
    for (const [a3, b3] of j.strokes) {
      const a = F.onView(V, a3, r)
      const b = F.onView(V, b3, r)
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (len < 1e-6) continue
      let nx = -(b[1] - a[1]) / len
      let ny = (b[0] - a[0]) / len
      let side = from[0] * nx + from[1] * ny
      if (side < 0) (nx = -nx), (ny = -ny), (side = -side)
      if (side > 0.006) band(a, b, nx, ny, side)
    }
    for (const c of [j.head, ...j.chest, j.hip, j.base]) {
      const rim = HEX.map(([dx, dy]) => [c[0] + dx * r, c[1] + dy * r])
      const edges = rim.map((a, i) => {
        const b = rim[(i + 1) % 6]
        const len = Math.hypot(b[0] - a[0], b[1] - a[1])
        const nx = (b[1] - a[1]) / len // (the hex runs clockwise on the screen: its outside is to the left of its way)
        const ny = -(b[0] - a[0]) / len
        const side = from[0] * nx + from[1] * ny
        return { b, nx, ny, off: side > 0.006 ? band(a, b, nx, ny, side) : 0 }
      })
      edges.forEach((e, i) => {
        const f = edges[(i + 1) % 6]
        if (e.off && f.off) polys.push([e.b, [e.b[0] + e.nx * e.off, e.b[1] + e.ny * e.off], [e.b[0] + f.nx * f.off, e.b[1] + f.ny * f.off]])
      })
    }
    const at = poly => poly.map(p => [p[0] + x, p[1] + y])
    if (W.marks) {
      const marks = []
      for (const poly of polys) stripes(marks, poly, pitch, pitch * 0.55)
      svg += `<path d="${dOf(marks.map(at))}" fill="${PAPER}" fill-opacity="${f2(l.k)}"/>`
    } else svg += `<path d="${dOf(polys.map(at))}" fill="${PAPER}" fill-opacity="${f2(l.k)}"/>`
  }
  return svg
}
// THE MAP'S FIGURE, its head at (x, y), edged one of the ways
function stand(x, y, r, lights, way, shadows = false) {
  const c = new Rec()
  const wt = weightOf(r)
  const V = G.figView(1)
  if (shadows) for (const l of lights) G.drawPlayerShadow(c, x, y + G.feetDrop(1) * r, r, wt, l.v, `rgba(70,56,30,${f2(0.5 * l.k)})`, true, 0)
  const under = c.out.join("")
  c.out = []
  F.drawFigure(c, x, y, r, INK, PAPER, wt, F.POSES.stand, F.SKELETON, 1, 1, V, F.BODY_ROUND, false, lights, F.TOKEN_OUTLINE)
  if (way !== "band") c.out.splice(0, 2 * lights.length) // (the game's own band, its first two fills per light, makes way for this way's edge)
  G.drawPlayer(c, x, y, r, INK, PAPER, wt, 1, 1, lights.length ? { V, lights } : null)
  return under + edge(x, y, r, V, wt, lights, way) + c.out.join("")
}

// ── THE SHEET ───────────────────────────────────────────────────────
const text = (x, y, t, size = 13, weight = 400, fill = "#2a2a2a", anchor = "start") => `<text x="${x}" y="${y}" font-family="Menlo,monospace" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${t}</text>`
let clips = ""
let nClip = 0
const cell = (x, y, w, h, inner) => {
  const id = "cell" + nClip++
  clips += `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/></clipPath>`
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#d8d8d8"/><g clip-path="url(#${id})">${inner}</g>`
}
// what the figure stands in front of: dark ground, a hatched thing, a line drawing
const things = (x0, y0) => {
  const id = nClip++
  let g = `<rect x="${x0 + 14}" y="${y0 + 12}" width="124" height="196" fill="hsl(105 28% 30%)"/>`
  let hat = ""
  for (let k = -30; k < 60; k++) hat += `M${x0 + 156 + k * 5.2} ${y0 + 12}l${0.616 * 250} ${0.788 * 250}`
  const leaf = `M${x0 + 160} ${y0 + 70}q60 -50 118 4q8 80 -50 126q-70 -30 -68 -130Z`
  clips += `<clipPath id="hat${id}"><path d="${leaf}"/></clipPath><clipPath id="lat${id}"><rect x="${x0 + 300}" y="${y0 + 12}" width="124" height="196"/></clipPath>`
  g += `<path d="${leaf}" fill="${PAPER}"/><g clip-path="url(#hat${id})"><path d="${hat}" stroke="${INK}" stroke-width="2.3" fill="none"/></g><path d="${leaf}" fill="none" stroke="${INK}" stroke-width="2"/>`
  let lat = ""
  for (let k = 0; k < 6; k++) lat += `M${x0 + 300} ${y0 + 30 + k * 32}h124M${x0 + 300 + k * 26} ${y0 + 12}l-62 108M${x0 + 300 + k * 26} ${y0 + 208}l62 -108`
  return g + `<g clip-path="url(#lat${id})"><path d="${lat}" stroke="${INK}" stroke-width="0.8" fill="none"/><circle cx="${x0 + 362}" cy="${y0 + 150}" r="34" fill="none" stroke="${INK}" stroke-width="2.2"/><path d="M${x0 + 338} ${y0 + 150}h48M${x0 + 362} ${y0 + 126}v48M${x0 + 345} ${y0 + 133}l34 34" stroke="${INK}" stroke-width="2.2" fill="none"/></g>`
}
const LEFT = [lightOf(1.1, 0.35)] // the sun low on your left, a little behind you: shadows fall right and toward you
const RIGHT = [lightOf(-1.1, 0.35)]
const scene = (x0, y0, lights, way) => {
  let inner = things(x0, y0)
  ;[60, 204, 346].forEach(cx => {
    inner += stand(x0 + cx, y0 + 34, 13, lights, way)
    inner += stand(x0 + cx + 44, y0 + 130, 5.2, lights, way) + stand(x0 + cx + 62, y0 + 148, 3.6, lights, way)
  })
  return inner + stand(x0 + 492, y0 + 34, 13, lights, way, true) + stand(x0 + 540, y0 + 130, 5.2, lights, way, true)
}
const W = 1240
let body = ""
let y = 34
body += text(28, y, "THE FIGURE'S LIGHT EDGE, on the side the light comes from: three ways", 14, 700, "#161616")
y += 12
body += text(28, y + 16, "left: the sun low on your left · right: the sun low on your right", 12, 400, "#444")
y += 26
for (const way of Object.keys(WAYS)) {
  body += text(28, y + 16, WAYS[way].name, 13, 700, "#161616")
  y += 24
  body += cell(28, y, 580, 220, scene(28, y, LEFT, way))
  body += cell(632, y, 580, 220, scene(632, y, RIGHT, way))
  y += 232
}
// UP CLOSE: the hips and the legs of each, the light on your left
body += text(28, y + 16, "up close (the light on your left): the three ways side by side, over dark ground and over hatching", 12, 400, "#444")
y += 26
{
  const R = 44
  let inner = `<rect x="28" y="${y}" width="592" height="300" fill="hsl(105 28% 30%)"/>`
  let hat = ""
  for (let k = -60; k < 140; k++) hat += `M${620 + k * 6.4} ${y}l${0.616 * 420} ${0.788 * 420}`
  clips += `<clipPath id="closehat"><rect x="620" y="${y}" width="592" height="300"/></clipPath>`
  inner += `<rect x="620" y="${y}" width="592" height="300" fill="${PAPER}"/><g clip-path="url(#closehat)"><path d="${hat}" stroke="${INK}" stroke-width="2.8" fill="none"/></g>`
  ;["line", "marks", "band"].forEach((way, k) => {
    for (const x0 of [28, 620]) {
      inner += stand(x0 + 110 + k * 190, y - 150, R, LEFT, way)
      inner += `<rect x="${x0 + 110 + k * 190 - 13}" y="${y + 272}" width="26" height="22" rx="4" fill="${PAPER}"/>` + text(x0 + 110 + k * 190, y + 288, way === "line" ? "1" : way === "marks" ? "2" : "3", 13, 700, INK, "middle")
    }
  })
  body += cell(28, y, 1184, 300, inner)
}
y += 314
const H = y
const name = process.argv[2] || "limbs"
const side = Math.max(W, H)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side * SCALE}" height="${side * SCALE}" viewBox="0 0 ${side} ${side}"><defs>${clips}</defs><rect width="100%" height="100%" fill="${PAPER}"/>${body}</svg>`
const tmp = path.join(OUT, "." + name + ".svg")
const png = path.join(OUT, name + ".png")
fs.writeFileSync(tmp, svg)
execSync(`qlmanage -t -s ${side * SCALE} -o "${OUT}" "${tmp}" >/dev/null 2>&1`)
execSync("python3 -", {
  input: `
from PIL import Image
im = Image.open(${JSON.stringify(tmp + ".png")}).convert("RGB")
k = im.width / ${side}
im.crop((0, 0, round(${W} * k), round(${H} * k))).save(${JSON.stringify(png)})
`
})
for (const f of [tmp, tmp + ".png"]) fs.rmSync(f, { force: true })
console.log(png)
