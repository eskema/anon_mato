// node lab/things/shade.mjs [name] → lab/things/out/<name>.png (default: shade)
// THE FIGURE SHADING ITSELF, as the game draws it: this sheet runs the game's
// own code — lib/figure.js, and the figure's drawers cut out of lib/render.js —
// on a canvas that writes SVG. The faces turned from the light are hatched and
// the parts shadow each other. Three lights by day, the night's two, the views
// the camera turns through as it pulls out, the sizes the map shows it at —
// and the figure catching the light, over the kinds of things it stands before.
// The sheet is drawn at two pixels to the unit, as a retina screen draws.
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
    "return { playerWeight, drawPlayer, drawPlayerBody, drawPlayerShadow, figView, feetDrop, BODY_FEET }"
  ].join("\n")
)(F.drawFigure, F.figureJoints, F.tiltView, F.hatchHead, F.TOKEN_OUTLINE, F.SKELETON, F.POSES, F.traceBody, F.BODY_ROUND, F.FIG_EYE)

const SCALE = 2 // the sheet's pixels to the unit
const INK = "#161616"
const PAPER = "#f2f1ee"
const f2 = v => +v.toFixed(2)
// a canvas that writes SVG: what the figure's drawers ask of one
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
// the outline the map gives a head of radius r, where the view's unit is `ui`
const UI = 59
const weightOf = r => Math.min(1, r / ((2 / 3) * UI)) * G.playerWeight(UI)
// a light as the map makes one: from its shadow's lean per unit of height
const lightOf = (vx, vy, k = 1) => {
  const len = Math.hypot(vx, 1, vy)
  return { v: { x: vx, y: vy }, to: [-vx / len, -1 / len, -vy / len], k }
}
// THE MAP'S FIGURE, its head at (x, y): its shadows on the ground, its body
// and its head, under `lights`, seen at `tilt` (1 from the side, 0 from above)
function figure(x, y, r, lights, tilt = 1, shadows = true, body = true) {
  const c = new Rec()
  const wt = weightOf(r)
  const feetY = y + G.feetDrop(tilt) * r
  if (shadows) for (const l of lights) G.drawPlayerShadow(c, x, feetY, r, wt, l.v, `rgba(70,56,30,${f2(0.42 * l.k)})`, body, 0)
  if (body) G.drawPlayerBody(c, x, y, r, INK, PAPER, wt, 1, tilt, lights)
  G.drawPlayer(c, x, y, r, INK, PAPER, wt, 1, 1, lights.length ? { V: G.figView(tilt), lights, alone: !body } : null)
  return c.out.join("")
}

// ── THE SHEET ───────────────────────────────────────────────────────
const DAY = [
  ["sun up to the left, in front of you", [lightOf(0.73, -0.49)]],
  ["sun overhead", [lightOf(-0.06, -0.14)]],
  ["sun low to the right, behind you", [lightOf(-1.25, 0.83)]]
]
const NIGHT = ["night: a near-full moon, and the lamp pointed down to the left", [lightOf(0.5, 0.6, 0.7 * 0.8), lightOf(0.95, -0.7, 0.45)]]
const W = 1240
const text = (x, y, t, size = 13, weight = 400, fill = "#2a2a2a", anchor = "middle") => `<text x="${x}" y="${y}" font-family="Menlo,monospace" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${t}</text>`
let clips = ""
let nClip = 0
// a cell of the sheet: a grey ground, what is drawn in it cut to it
const cell = (x, y, w, h, inner) => {
  const id = "cell" + nClip++
  clips += `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/></clipPath>`
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#d8d8d8"/><g clip-path="url(#${id})">${inner}</g>`
}
let body = ""
let y = 34
body += text(28, y, "THE FIGURE SHADING ITSELF: hatched, the parts shadowing each other (the game's own drawing)", 14, 700, "#161616", "start")
y += 16
// THE BODY UP CLOSE: head to hips, under each of the day's lights and the night's
const CLOSE = [...DAY, NIGHT]
const colW = 296
const X0 = 176
CLOSE.forEach(([name], c) => {
  const words = name.split(" ")
  const half = Math.ceil(words.length / 2)
  body += text(X0 + c * colW, y + 14, words.slice(0, half).join(" "), 12, 400, "#444")
  body += text(X0 + c * colW, y + 29, words.slice(half).join(" "), 12, 400, "#444")
})
y += 40
CLOSE.forEach(([, lights], c) => {
  const x = X0 + c * colW
  body += cell(x - 130, y, 260, 250, figure(x, y + 48, 30, lights, 1, false))
})
y += 262
// THE WHOLE FIGURE with its shadows on the ground
body += text(28, y + 16, "the whole figure, and its shadow on the ground", 12, 400, "#444", "start")
y += 26
CLOSE.forEach(([, lights], c) => {
  const x = X0 + c * colW
  body += cell(x - 130, y, 260, 230, figure(x, y + 36, 14, lights))
})
y += 244
// THE CAMERA PULLING OUT: the view turns from the side to straight above, the
// body folding up under the head, until the head alone is left
body += text(28, y + 16, "pulling out: the view turns from the side to straight above, until the head alone is left (the first light, then the last)", 12, 400, "#444", "start")
y += 26
{
  const TILTS = [1, 0.75, 0.5, 0.25, 0]
  const row = (lights, x0) => {
    let inner = ""
    TILTS.forEach((t, k) => (inner += figure(x0 + 64 + k * 96, y + 40, 14, lights, t, false)))
    return inner + figure(x0 + 64 + 5 * 96 - 6, y + 40, 14, lights, 0, false, false)
  }
  body += cell(28, y, 580, 200, row(DAY[0][1], 28))
  body += cell(632, y, 580, 200, row(DAY[2][1], 632))
}
y += 214
// AT THE MAP'S OWN SIZES: in the menu, where the lattice starts to show and
// twice that, and the lone head zoomed out
body += text(28, y + 16, "at the map's own sizes: in the menu, where the lattice starts to show, twice that; then the head alone, zoomed out", 12, 400, "#444", "start")
y += 26
CLOSE.forEach(([, lights], c) => {
  const x = X0 + c * colW
  let inner = ""
  ;[[3.6, -108], [5.2, -80], [10.4, -36]].forEach(([r, dx]) => (inner += figure(x + dx, y + 14 + r, r, lights, 1, false)))
  body += cell(x - 130, y, 260, 160, inner + figure(x + 70, y + 80, 39.3, lights, 0, false, false))
})
y += 174
// THE FIGURE CATCHING THE LIGHT: a hatched band outside its outline on the
// side the light comes from, over dark ground, a hatched thing, a line drawing
// and the figure's own shadow
body += text(28, y + 16, "the figure catches the light on the side it comes from (the sun low on your left, then on your right): over dark ground, hatching, a line drawing, its own shadow", 12, 400, "#444", "start")
y += 26
{
  const things = (x0, y0) => {
    let g = `<rect x="${x0 + 14}" y="${y0 + 12}" width="124" height="196" fill="hsl(105 28% 30%)"/>`
    // a hatched patch, as the bed's shaded leaves are
    let hat = ""
    for (let k = -30; k < 60; k++) hat += `M${x0 + 156 + k * 5.2} ${y0 + 12}l${0.616 * 250} ${0.788 * 250}`
    const leaf = `M${x0 + 160} ${y0 + 70}q60 -50 118 4q8 80 -50 126q-70 -30 -68 -130Z`
    clips += `<clipPath id="hat${x0}"><path d="${leaf}"/></clipPath><clipPath id="lat${x0}"><rect x="${x0 + 300}" y="${y0 + 12}" width="124" height="196"/></clipPath>`
    g += `<path d="${leaf}" fill="${PAPER}"/><g clip-path="url(#hat${x0})"><path d="${hat}" stroke="${INK}" stroke-width="2.3" fill="none"/></g><path d="${leaf}" fill="none" stroke="${INK}" stroke-width="2"/>`
    // a line drawing: the lattice's rows and an item's outline
    let lat = ""
    for (let k = 0; k < 6; k++) lat += `M${x0 + 300} ${y0 + 30 + k * 32}h124M${x0 + 300 + k * 26} ${y0 + 12}l-62 108M${x0 + 300 + k * 26} ${y0 + 208}l62 -108`
    return g + `<g clip-path="url(#lat${x0})"><path d="${lat}" stroke="${INK}" stroke-width="0.8" fill="none"/><circle cx="${x0 + 362}" cy="${y0 + 150}" r="34" fill="none" stroke="${INK}" stroke-width="2.2"/><path d="M${x0 + 338} ${y0 + 150}h48M${x0 + 362} ${y0 + 126}v48M${x0 + 345} ${y0 + 133}l34 34" stroke="${INK}" stroke-width="2.2" fill="none"/></g>`
  }
  ;[[lightOf(1.1, 0.35)], [lightOf(-1.1, 0.35)]].forEach((lights, n) => {
    const x0 = 28 + n * 604
    let inner = things(x0, y)
    ;[60, 204, 346].forEach(cx => {
      inner += figure(x0 + cx, y + 34, 13, lights, 1, false)
      inner += figure(x0 + cx + 44, y + 130, 5.2, lights, 1, false) + figure(x0 + cx + 62, y + 148, 3.6, lights, 1, false)
    })
    body += cell(x0, y, 580, 220, inner + figure(x0 + 492, y + 34, 13, lights) + figure(x0 + 540, y + 130, 5.2, lights))
  })
}
y += 234
const H = y
const name = process.argv[2] || "shade"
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
print(im.width, k)
`,
  stdio: ["pipe", "inherit", "inherit"]
})
for (const f of [tmp, tmp + ".png"]) fs.rmSync(f, { force: true })
console.log(png)
