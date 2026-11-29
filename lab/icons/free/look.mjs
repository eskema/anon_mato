// node look.mjs <spec …> [--out name] [--cols n] [--sizes 16,24] [--blind] [--small] [--k 5]
// → out/<name>.png. A spec is a family (families/<name>.mjs), a family with
// keys (land2:marsh,forest) or a module path (scratch/land-a.mjs[:keys]).
// Each cell: the icon large, then its TRUE small rasters (rendered at 16 and
// 24 px, enlarged ×k with hard pixels) on paper and on ink.
// --small leaves the large drawing out; --blind labels cells by number only;
// --shuffle <seed> deals the cells in a fixed random order (for naming tests).
import fs from "node:fs"
import path from "node:path"
import { execSync } from "node:child_process"
import { css, defs } from "./style.css.mjs"
const here = path.dirname(new URL(import.meta.url).pathname)
const argv = process.argv.slice(2)
const opt = (name, dflt) => { const i = argv.indexOf("--" + name); if (i < 0) return dflt; const v = argv[i + 1]; argv.splice(i, 2); return v }
const flag = name => { const i = argv.indexOf("--" + name); if (i < 0) return false; argv.splice(i, 1); return true }
const outName = opt("out", "look"), K = +opt("k", 5), sizes = opt("sizes", "16,24").split(",").map(Number)
const blind = flag("blind"), smallOnly = flag("small"), seed = +opt("shuffle", 0)
let cols = +opt("cols", 0)
const INK = "#141414", PAPER = "#f4f1ea"
const cells = []
for (const spec of argv) {
  const [src, ks] = spec.split(":")
  const file = src.endsWith(".mjs") ? path.resolve(here, src) : path.join(here, "families", src + ".mjs")
  const icons = (await import(file + "?t=" + Date.now())).icons
  const tag = path.basename(file, ".mjs")
  for (const k of ks ? ks.split(",") : Object.keys(icons)) {
    const d = icons[k]
    if (!d) { console.log("no such key:", spec, k); continue }
    let g
    try { g = typeof d.svg === "function" ? d.svg() : d.svg } catch (e) { console.log(`${tag}/${k}: ${e.message}`); continue }
    if (/NaN|undefined/.test(g)) console.log(`${tag}/${k}: NaN/undefined in the drawing`)
    if (/stroke-width|opacity|fill="#|stroke="#/.test(g)) console.log(`${tag}/${k}: sets its own stroke-width / colour / opacity`)
    cells.push({ label: `${tag}/${k}`, g })
  }
}
if (seed) { let z = seed; const rnd = () => (z = (z * 1664525 + 1013904223) % 4294967296) / 4294967296; for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]] } }
const at = (g, s, x, y, inv) => `<svg x="${x}" y="${y}" width="${s}" height="${s}" viewBox="-1 -1 2 2" class="${inv ? "inv" : ""}" style="--ink:${inv ? PAPER : INK};--paper:${inv ? INK : PAPER}">${g}</svg>`
const wrap = (side, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><style>${css()}</style>${defs(INK, PAPER)}<rect width="100%" height="100%" fill="${PAPER}"/>${body}</svg>`
// stage 1: every small raster at its true size
const smax = Math.max(...sizes), stripW = sizes.reduce((a, s) => a + s + 4, 0), perRow = Math.max(1, Math.floor(900 / stripW))
const small = [], jobs = []
const BIG = smallOnly ? 0 : 170, PAD = 14, LAB = 26
const stripH = smax * K + 10, cellW = Math.max(BIG, sizes.reduce((a, s) => a + s * K + 8, 0)) + PAD * 2, cellH = BIG + 2 * stripH + LAB + PAD
if (!cols) cols = Math.max(1, Math.min(cells.length, Math.floor(1880 / cellW)))
const big = []
cells.forEach((c, i) => {
  const sx0 = (i % perRow) * stripW, sy0 = Math.floor(i / perRow) * (2 * (smax + 4))
  const X0 = (i % cols) * cellW, Y0 = Math.floor(i / cols) * cellH
  if (BIG) big.push(at(c.g, BIG, X0 + (cellW - BIG) / 2, Y0 + 4, 0))
  for (const inv of [0, 1]) {
    let sx = sx0 + 2, X = X0 + PAD
    const sy = sy0 + inv * (smax + 4) + 2, Y = Y0 + BIG + inv * stripH + 8
    if (inv) small.push(`<rect x="${sx0}" y="${sy - 2}" width="${stripW}" height="${smax + 4}" fill="${INK}"/>`)
    big.push(`<rect x="${X - 4}" y="${Y - 4}" width="${cellW - 2 * PAD + 8}" height="${stripH}" fill="${inv ? INK : PAPER}"/>`)
    for (const s of sizes) {
      small.push(at(c.g, s, sx, sy + (smax - s), inv))
      jobs.push([sx, sy + (smax - s), s, X, Y + (smax - s) * K])
      sx += s + 4; X += s * K + 8
    }
  }
  big.push(`<text x="${X0 + cellW / 2}" y="${Y0 + cellH - PAD - 2}" font-family="Menlo,monospace" font-size="${blind ? 20 : 13}" text-anchor="middle" fill="#333">${blind ? i + 1 : c.label.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`)
})
const sideS = Math.max(perRow * stripW, Math.ceil(cells.length / perRow) * 2 * (smax + 4))
const sideB = Math.max(cols * cellW, Math.ceil(cells.length / cols) * cellH)
const dir = path.join(here, "out")
fs.mkdirSync(dir, { recursive: true })
const fS = path.join(dir, `.${outName}-s.svg`), fB = path.join(dir, `.${outName}-b.svg`), png = path.join(dir, outName + ".png")
fs.writeFileSync(fS, wrap(sideS, small.join("")))
fs.writeFileSync(fB, wrap(sideB, big.join("")))
execSync(`qlmanage -t -s ${sideS} -o "${dir}" "${fS}" >/dev/null 2>&1; qlmanage -t -s ${sideB} -o "${dir}" "${fB}" >/dev/null 2>&1`)
const py = `
import json, sys
from PIL import Image
S = Image.open(${JSON.stringify(fS + ".png")}).convert("RGB"); B = Image.open(${JSON.stringify(fB + ".png")}).convert("RGB")
ks = S.width / ${sideS}; kb = B.width / ${sideB}
assert abs(ks - 1) < 1e-6, ("small sheet not 1:1", S.size)
for sx, sy, s, X, Y in json.loads(${JSON.stringify(JSON.stringify(jobs))}):
    t = S.crop((sx, sy, sx + s, sy + s)).resize((round(s * ${K} * kb), round(s * ${K} * kb)), Image.NEAREST)
    B.paste(t, (round(X * kb), round(Y * kb)))
B = B.crop((0, 0, round(${cols * cellW} * kb), round(${Math.ceil(cells.length / cols) * cellH} * kb)))
B.save(${JSON.stringify(png)})
print(B.size)
`
const r = execSync("python3 -", { input: py }).toString().trim()
for (const f of [fS, fB, fS + ".png", fB + ".png"]) fs.rmSync(f, { force: true })
console.log(png, r)
if (blind) console.log(cells.map((c, i) => `${i + 1}=${c.label}`).join("  "))
