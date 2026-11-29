// node lab/things/zoom.mjs [name] → lab/things/out/<name>.png (default: zoom)
// THE THINGS ON THE TILES AS YOU ZOOM OUT, drawn by the game's own code: the
// part of lib/render.js that lays out and paints what is on the tiles
// (drawThings) is cut out of it and run here, on a canvas that writes SVG,
// over a few tiles of a made-up world. Up close each thing is on its own
// triangle; pulling out they grow and gather, up to seven a tile — one in its
// middle and six round it, each in the place nearest where it truly is — and
// only a tile with more leaves out the ones that matter least.
// What has no drawing of its own yet wears its flat icon. The tile you stand
// on is the one marked with your head's outline; its yields show only there.
// Drawn at two pixels to the unit, as a retina screen draws.
import fs from "node:fs"
import path from "node:path"
import { execSync } from "node:child_process"
import * as S from "../../lib/sim.js"
import * as T from "../../lib/things.js"
import { ITEM_SVG } from "../../lib/itemsvg.js"

const HERE = path.dirname(new URL(import.meta.url).pathname)
const S3 = 0.8660254
const INK = "#161616"
const PAPER = "#f2f1ee"
const SCALE = 2
const UI = 59 // a tile, to a corner, with the whole board in view
const f2 = v => +v.toFixed(2)
const src = fs.readFileSync(path.join(HERE, "../../lib/render.js"), "utf8")
const cut = (a, b) => {
  const i = src.indexOf(a)
  const j = src.indexOf(b, i)
  if (i < 0 || j < 0) throw new Error("not found in render.js: " + a.slice(0, 50))
  return src.slice(i, j)
}
const LAT_Z = Math.sqrt(3 * S.RIVER_RING * (S.RIVER_RING + 1) + 1) // the zoom the lattice shows from (render.js: dialRadius(1))
// the game's own: how the things gather, a tile's corners, and the drawing of everything on the tiles
const GAME = new Function(
  "E",
  `with (E) {
    ${cut("const thingNear = z =>", "// THE FIGURE'S SHADOW: its length")}
    ${cut("export function hexCorners(", "\n// ── the idioms setup borrows").replace("export function", "function")}
    return frame => { with (frame) {
      ${cut("    const latA = Math.max(menuOpen01, lat)", "    drawThings()\n")}
      drawThings()
      if (latticeIn) for (const it of standing.sort((a, b) => a.y - b.y)) it.draw()
    } }
  }`
)

// a canvas that writes SVG: what the game's drawers ask of one
class Rec {
  out = []
  d = ""
  fillStyle = "#000"
  strokeStyle = "#000"
  lineWidth = 1
  globalAlpha = 1
  lineJoin = "round"
  lineCap = "round"
  kept = []
  getTransform() { return { a: SCALE, b: 0, c: 0, d: SCALE, e: 0, f: 0 } }
  save() { this.kept.push([this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha]) }
  restore() { ;[this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha] = this.kept.pop() }
  beginPath() { this.d = "" }
  moveTo(x, y) { this.d += `M${f2(x)} ${f2(y)}` }
  lineTo(x, y) { this.d += `L${f2(x)} ${f2(y)}` }
  closePath() { this.d += "Z" }
  arc(x, y, r, a0, a1) {
    const whole = Math.abs(a1 - a0) >= Math.PI * 2 - 1e-6
    const at = a => [x + r * Math.cos(a), y + r * Math.sin(a)]
    if (whole) this.d += `M${at(0).map(f2).join(" ")}A${f2(r)} ${f2(r)} 0 1 1 ${at(Math.PI).map(f2).join(" ")}A${f2(r)} ${f2(r)} 0 1 1 ${at(0).map(f2).join(" ")}`
    else this.d += `M${at(a0).map(f2).join(" ")}A${f2(r)} ${f2(r)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${at(a1).map(f2).join(" ")}`
  }
  fill() { this.out.push(`<path d="${this.d}" fill="${this.fillStyle}" fill-opacity="${f2(this.globalAlpha)}"/>`) }
  stroke() { this.out.push(`<path d="${this.d}" fill="none" stroke="${this.strokeStyle}" stroke-width="${f2(this.lineWidth)}" stroke-opacity="${f2(this.globalAlpha)}" stroke-linejoin="round" stroke-linecap="round"/>`) }
}

// ── A MADE-UP WORLD: four tiles, as the sim would report them ────────
const POINTY = S.orientOf(S.MAX_DEPTH)
// a building's own triangles on its tile, set down in wedge `w` (the first place there it fits, a little way out)
const stood = (what, w) => {
  for (const n of [20, 21, 22, 12, 13, 30, 31, 9, 10, 40]) {
    const tris = S.footprintOf(what, w * S.LATTICE * S.LATTICE + n)
    if (tris) return tris
  }
  throw new Error("no room for " + what)
}
const tri = (w, n) => w * S.LATTICE * S.LATTICE + n
const HOME = [0, 0] // the bed's tile
const WORKS = [1, 0] // a tile of works
const YOURS = [0, 1] // the one you stand on
const STORE = [-1, 1] // one with nothing built on it
const BUILDINGS = [
  { what: "cooking fire", at: HOME, tris: stood("cooking fire", 2) },
  { what: "larder", at: HOME, tris: stood("larder", 5) },
  { what: "drying rack", at: WORKS, tris: stood("drying rack", 0) },
  { what: "tanning rack", at: WORKS, tris: stood("tanning rack", 1) },
  { what: "charcoal pit", at: WORKS, tris: stood("charcoal pit", 3) },
  { what: "cooking fire", at: YOURS, tris: stood("cooking fire", 4) }
]
const STASHES = [
  { at: HOME, n: 9, piles: [{ tri: tri(0, 30), n: 6, item: "firewood" }, { tri: tri(3, 27), n: 3, item: "plants" }] },
  { at: WORKS, n: 14, piles: [{ tri: tri(2, 33), n: 4, item: "wood" }, { tri: tri(4, 22), n: 5, item: "rock" }, { tri: tri(5, 24), n: 2, item: "hide" }, { tri: tri(4, 45), n: 3, item: "branches" }] },
  { at: YOURS, n: 2, piles: [{ tri: tri(1, 26), n: 2, item: "branches" }] },
  { at: STORE, n: 15, piles: [{ tri: tri(0, 22), n: 6, item: "rock" }, { tri: tri(2, 26), n: 7, item: "wood" }, { tri: tri(3, 40), n: 2, item: "berries" }] }
]
const YIELDS = [
  { res: "berries", place: { tri: tri(0, 24) }, ready: true, verb: "gather" },
  { res: "roots", place: { tri: tri(2, 30) }, ready: false, regrow: 0.4, verb: "gather" },
  { res: "herbs", place: { tri: tri(5, 28) }, ready: true, verb: "gather" },
  { res: "hare", place: { tri: tri(3, 34) }, ready: true, verb: "hunt" }
]
const sim = {
  bed: () => ({ at: HOME.slice(), tris: S.bedTris(POINTY) }),
  spot: () => 1,
  buildings: () => BUILDINGS,
  stashes: () => STASHES,
  gatherInfo: () => YIELDS,
  dryingAt: () => null,
  skillOf: () => 0,
  regrowRingAt: () => null
}
const TILES = [HOME, WORKS, YOURS, STORE]
const GROUND = { [HOME]: "hsl(32 58% 60%)", [WORKS]: "#d8d8d8", [YOURS]: "#b9c7a2", [STORE]: "#d8d8d8" }

// ── ONE VIEW of it, the map `z` times its whole-board size, in a window ──
let clips = ""
let nClip = 0
function view(x0, y0, w, h, z, look = [0.25, 0.45]) {
  const size = UI * z
  const c = new Rec()
  // (the window's middle looks at `look`, in tiles)
  const L = { w: 4000, h: 4000, cx: x0 + w / 2 - size * (Math.sqrt(3) * look[0] + (Math.sqrt(3) / 2) * look[1]), cy: y0 + h / 2 - size * 1.5 * look[1] }
  const hexToPixel = (L, q, r, size) => ({ x: L.cx + size * (Math.sqrt(3) * q + (Math.sqrt(3) / 2) * r), y: L.cy + size * 1.5 * r })
  const latticeIn = z > LAT_Z
  // your head, as the map sizes it (render.js mapHead), and how far it has taken your tile over
  const small = S3 / S.LATTICE / (4.5 + 2.6 + 3.6 + 1)
  const lead = z > 1 ? (2 / 3) * Math.pow(small / (2 / 3), Math.log(z) / Math.log(LAT_Z)) : Infinity
  const tokR = Math.min(Math.max(small, Math.min(2 / 3 / z, lead)) * z * UI, (2 / 3) * size)
  const Ra = 11.7 * tokR
  const u = size >= Ra ? 0 : size <= 1.5 * tokR ? 1 : Math.log(Ra / size) / Math.log(Ra / (1.5 * tokR))
  // the ground: each tile, its lattice where it shows, its outline
  let svg = ""
  for (const g of TILES) {
    const p = hexToPixel(L, g[0], g[1], size)
    const hex = [0, 1, 2, 3, 4, 5].map(k => [p.x + size * Math.cos(((60 * k - 30) * Math.PI) / 180), p.y + size * Math.sin(((60 * k - 30) * Math.PI) / 180)])
    const d = hex.map((q, i) => (i ? "L" : "M") + f2(q[0]) + " " + f2(q[1])).join("") + "Z"
    svg += `<path d="${d}" fill="${GROUND[g]}"/>`
    if (latticeIn) {
      const id = "lat" + nClip++
      clips += `<clipPath id="${id}"><path d="${d}"/></clipPath>`
      let rows = ""
      for (let f = 0; f < 3; f++) {
        const a = (60 * f * Math.PI) / 180
        for (let k = 1 - S.LATTICE; k < S.LATTICE; k++) {
          const m = [p.x + (Math.cos(a) * k * size * S3) / S.LATTICE, p.y + (Math.sin(a) * k * size * S3) / S.LATTICE]
          rows += `M${f2(m[0] - Math.sin(a) * size)} ${f2(m[1] + Math.cos(a) * size)}L${f2(m[0] + Math.sin(a) * size)} ${f2(m[1] - Math.cos(a) * size)}`
        }
      }
      svg += `<g clip-path="url(#${id})"><path d="${rows}" fill="none" stroke="${INK}" stroke-opacity="0.16" stroke-width="0.8"/></g>`
    }
    svg += `<path d="${d}" fill="none" stroke="${INK}" stroke-opacity="0.5" stroke-width="1.1"/>`
  }
  GAME({ ...S, hasThing: T.hasThing, drawThing: T.drawThing, boxOf: T.boxOf, LAT_Z, S3, NIGHT_FALL: 0.38, SHADOW_LEN: 1.5, MOON_SHADOW: 0.45, MOON_SHADE: 0.7, REGROW_EYE: 6, REGROW_PX: 2, mix: (a, b, t) => a + (b - a) * t, eq: (a, b) => a[0] === b[0] && a[1] === b[1] })({
    ctx: c, L, size, uiSize: UI, sim, hexToPixel, o: POINTY, v: { player: YOURS }, ui: {}, fig: { u }, ink: INK, surface: PAPER, zw: z,
    menuOpen01: 0, lat: latticeIn ? 1 : 0, latticeIn, stepK: 1, stepFrom: null,
    isNight: false, sunAlt: 0.6, sunRad: 1.9, sunDeg: 109, dayExtreme: 0.4, moon: { isUp: false, illum: 0, alt: 0, moonAngle: 0 },
    iconOf: k => (ITEM_SVG[k] ? k : null),
    itemIconInk: () => ({ top: 0.08, bottom: 0.92 }),
    drawItemIcon: (ctx, k, x, y, side, colour) => ctx.out.push(`<g class="icon" style="--ink:${colour}" transform="translate(${f2(x + side / 2)} ${f2(y + side / 2)}) scale(${f2(side / 2)})" opacity="${f2(ctx.globalAlpha)}">${ITEM_SVG[k]}</g>`)
  })
  svg += c.out.join("")
  // …and where you stand: your head's outline, as big as the map draws it
  const you = hexToPixel(L, YOURS[0], YOURS[1], size)
  const head = [0, 1, 2, 3, 4, 5].map(k => [you.x + tokR * Math.cos(((60 * k - 30) * Math.PI) / 180), you.y + tokR * Math.sin(((60 * k - 30) * Math.PI) / 180)])
  if (u > 0.02) svg += `<path d="${head.map((q, i) => (i ? "L" : "M") + f2(q[0]) + " " + f2(q[1])).join("")}Z" fill="${PAPER}" fill-opacity="${f2(u)}" stroke="${INK}" stroke-width="${f2(Math.max(1, tokR * 0.15))}"/>`
  const id = "view" + nClip++
  clips += `<clipPath id="${id}"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="6"/></clipPath>`
  return `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="6" fill="#e9e8e4"/><g clip-path="url(#${id})">${svg}</g>`
}

// ── THE SHEET ───────────────────────────────────────────────────────
const W = 1400
const text = (x, y, t, size = 13, weight = 400, fill = "#2a2a2a", anchor = "start") => `<text x="${x}" y="${y}" font-family="Menlo,monospace" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${t}</text>`
let body = ""
let y = 36
body += text(28, y, "THE THINGS ON THE TILES AS YOU ZOOM OUT — the game's own drawing, no rings or marks", 15, 700, "#161616")
y += 22
body += text(28, y, "four tiles: the bed's (orange, 5 things), a tile of works (7), the one you stand on (green, your head's outline on it, 6) and one with only piles (3)", 12, 400, "#555")
y += 18
const row = (views, h) => {
  let x = 28
  for (const [z, w, note, look] of views) {
    body += view(x, y, w, h, z, look)
    body += text(x + 8, y + h + 18, `${z}x`, 13, 700, "#161616") + text(x + 52, y + h + 18, note, 11.5, 400, "#555")
    x += w + 16
  }
  y += h + 34
}
row([[1, 330, "up to seven a tile, in their places"], [1.6, 440, "on their way to where they are"], [2.6, 566, ""]], 300)
row([[3.6, 664, "the ones left out start to come back"], [5.5, 664, ""]], 470)
row([[8, 664, "nearly where they are", [0.5, 0.3]], [9.6, 664, "up close: all where they are, true size", [0.62, 0.22]]], 470)
const H = y
const name = process.argv[2] || "zoom"
const side = Math.max(W, H)
// the flat icons' own classes (lib/itemicons.js): the pens, solid ink, the half-tone, and the cuts — here in the paper's colour
const style = `<style>.icon .s{fill:none;stroke:${INK};stroke-width:0.1;stroke-linecap:round;stroke-linejoin:round}.icon .t{fill:none;stroke:${INK};stroke-width:0.055;stroke-linecap:round;stroke-linejoin:round}.icon .f{fill:${INK}}.icon .h{fill:url(#ih)}.icon .p{fill:${PAPER}}.icon .ps{fill:none;stroke:${PAPER};stroke-width:0.1;stroke-linecap:round}.icon .pt{fill:none;stroke:${PAPER};stroke-width:0.055;stroke-linecap:round}</style>`
const half = `<pattern id="ih" width="0.09" height="0.09" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><rect width="0.09" height="0.032" fill="${INK}"/></pattern>`
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side * SCALE}" height="${side * SCALE}" viewBox="0 0 ${side} ${side}"><defs>${half}${clips}</defs>${style}<rect width="100%" height="100%" fill="${PAPER}"/>${body}</svg>`
const tmp = path.join(HERE, "out", "." + name + ".svg")
const png = path.join(HERE, "out", name + ".png")
fs.mkdirSync(path.join(HERE, "out"), { recursive: true })
fs.writeFileSync(tmp, svg)
execSync(`qlmanage -t -s ${side * SCALE} -o "${path.join(HERE, "out")}" "${tmp}" >/dev/null 2>&1`)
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
