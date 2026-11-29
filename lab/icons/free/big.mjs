// node big.mjs <spec> ["key,key"] [out.png] [size] [cols] → out/big.png
// The named icons drawn LARGE on paper, each with the frame's 0.85 circle faint
// behind it, in a grid: for judging a drawing's shapes before look.mjs shows
// its true small pixels. A spec is a family (families/<name>.mjs) or a module
// path; no keys means every icon of the module. Delete the PNG afterwards.
import fs from "node:fs"
import path from "node:path"
import { execSync } from "node:child_process"
import { css, defs } from "./style.css.mjs"
const FREE = path.dirname(new URL(import.meta.url).pathname)
const [src, keys = "", out = path.join(FREE, "out", "big.png"), size = "380", colsArg] = process.argv.slice(2)
const file = src.endsWith(".mjs") ? path.resolve(src) : path.join(FREE, "families", src + ".mjs")
const icons = (await import(file + "?t=" + Date.now())).icons
const ks = keys ? keys.split(",") : Object.keys(icons)
const S = +size, PAD = 10, LAB = 24, cols = +colsArg || Math.min(ks.length, Math.max(1, Math.floor(1900 / (S + PAD))))
const rows = Math.ceil(ks.length / cols), W = cols * (S + PAD) + PAD, H = rows * (S + PAD + LAB) + PAD, side = Math.max(W, H)
const INK = "#141414", PAPER = "#f4f1ea"
let body = ""
ks.forEach((k, i) => {
  const d = icons[k]
  if (!d) return console.log("no such key:", k)
  const g = typeof d.svg === "function" ? d.svg() : d.svg
  if (/NaN|undefined/.test(g)) console.log(k + ": NaN/undefined in the drawing")
  const x = PAD + (i % cols) * (S + PAD), y = PAD + Math.floor(i / cols) * (S + PAD + LAB)
  body += `<rect x="${x}" y="${y}" width="${S}" height="${S}" fill="none" stroke="#d8d2c4" stroke-width="1"/>` +
    `<svg x="${x}" y="${y}" width="${S}" height="${S}" viewBox="-1 -1 2 2" style="--ink:${INK};--paper:${PAPER}"><circle cx="0" cy="0" r="0.85" fill="none" stroke="#c9c2b2" stroke-width="0.008"/>${g}</svg>` +
    `<text x="${x + S / 2}" y="${y + S + 17}" font-family="Menlo,monospace" font-size="14" text-anchor="middle" fill="#333">${k.replace(/&/g, "&amp;")}</text>`
})
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}"><style>${css()}</style>${defs(INK, PAPER)}<rect width="100%" height="100%" fill="${PAPER}"/>${body}</svg>`
const dir = path.dirname(path.resolve(out)), tmp = path.join(dir, ".big-" + path.basename(out, ".png") + ".svg")
fs.writeFileSync(tmp, svg)
execSync(`qlmanage -t -s ${side} -o "${dir}" "${tmp}" >/dev/null 2>&1`)
execSync("python3 -", { input: `
from PIL import Image
im = Image.open(${JSON.stringify(tmp + ".png")}).convert("RGB")
k = im.width / ${side}
im.crop((0, 0, round(${W} * k), round(${H} * k))).save(${JSON.stringify(path.resolve(out))})
` })
for (const f of [tmp, tmp + ".png"]) fs.rmSync(f, { force: true })
console.log(path.resolve(out), `${W}x${H}`)
