// node gallery.mjs [v2|v3|v4] → out/anon-mato-free-icons[-v2|-v3|-v4].html — one self-contained page:
// the three families as inline SVG, an inspector (big, 16/24/40 on paper and
// ink, copy as standalone SVG), and a toggle that shows each icon's earlier
// version beside it: the lattice one for v1, v1 for v2, v1 and v2 for v3.
// The v3 page ends with families/alt3.mjs, the shapes that were tried and not picked.
// v4 is the land types and the items (forage, craft, build, cook), drawn new; its toggle shows v2 where v2 drew the same thing.
import fs from "node:fs"
import path from "node:path"
import { css, defs } from "./style.css.mjs"
const here = path.dirname(new URL(import.meta.url).pathname)
const V2 = process.argv[2] === "v2"
const V3 = process.argv[2] === "v3"
const V4 = process.argv[2] === "v4"
const LAT = path.join(here, "..", "lattice")
const ORDER = V4 ? [
  ["land", "Land", "the ground a tile is"],
  ["forage", "Forage", "what the land gives"],
  ["craft", "Craft", "what the hands make, and you carry"],
  ["build", "Build", "what stays where it was raised"],
  ["cook", "Cook", "what the fire makes of it"],
  ["later", "Kept for later", "liked, and held for things the game doesn't make yet"],
  ["alt", "Also tried", "other shapes drawn for the same things"],
] : [
  ["land", "Land types", "the ground a tile is"],
  ["forage", "Forage", "what the hands take"],
  ["quarry", "Quarry", "what the tools take, and what the hands make of it"],
]
const { svgPath } = await import(path.join(LAT, "lat.mjs"))
const latIcons = {}
const PICKS = JSON.parse(fs.readFileSync(path.join(LAT, "picks.json")))
for (const f of ["land", "forage", "quarry"]) {
  const m = await import(path.join(LAT, "families", f + ".mjs"))
  const icons = { ...m.icons }
  const want = Object.keys(PICKS[f] || {})
  if (want.length) {
    const c = await import(path.join(LAT, "families", "cand-" + f + ".mjs"))
    for (const k of want) if (c.icons[k]) icons[k] = c.icons[k]
  }
  for (const [k, d] of Object.entries(icons)) latIcons[k] = svgPath(d.draw().on, 1, 0, 0, 4)
}
const svgOf = d => (typeof d.svg === "function" ? d.svg() : d.svg)
const fams = []
if (V3 && !V4) ORDER.push(["alt", "Not picked", "other shapes tried for the same things: say the word and one swaps in"])
const older = async file => (fs.existsSync(path.join(here, "families", file)) ? (await import(path.join(here, "families", file))).icons : {})
for (const [name, title, sub] of ORDER) {
  const mod = await import(path.join(here, "families", name + (V4 ? "4" : V3 ? "3" : V2 ? "2" : "") + ".mjs") + "?t=" + Date.now())
  const v1 = V2 || V3 ? await older(name + ".mjs") : null
  const v2 = V4 ? { ...(await older("land2.mjs")), ...(await older("forage2.mjs")), ...(await older("quarry2.mjs")) } : V3 ? await older(name + "2.mjs") : null
  const old = d => (d ? `<svg class="lt" viewBox="-1 -1 2 2" aria-hidden="true">${svgOf(d)}</svg>` : "")
  fams.push({
    name, title, sub,
    items: Object.entries(mod.icons).map(([key, d]) => ({
      key, concept: d.concept || "", svg: svgOf(d),
      // what the compare toggle shows beside it: v1 and v2 for the v3 page, v1 for v2, the lattice for v1
      cmp: V4 ? old(v2[key])
        : V3 ? old(v1[key]) + old(v2[key])
        : V2 ? old(v1[key])
        : latIcons[key] ? `<svg class="lt" viewBox="-1.05 -1.05 2.1 2.1" aria-hidden="true"><path class="lat" fill-rule="evenodd" d="${latIcons[key]}"/></svg>` : "",
    })),
  })
}
const LEDE3 = "31 icons: v2 redrawn to read at 16 and 24px. Marsh, forest, fruit, roots and crabs are v2's own drawings, the log and the branch are v1's. Drag the size down to see them small; \"beside v1 and v2\" puts the two earlier versions next to each one. The last section holds the shapes that were tried and not picked."
const LEDE4 = "The land types and the items, every one drawn new: land, forage, craft, build and cook, all complete. Each is one whole thing filling the frame, in heavy outline, with solid, half-tone and bare paper as its tones and the detail cut into the ink. Drag the size down to see them small; \"beside v2\" shows v2's drawing where v2 had one."
const html = fs.readFileSync(path.join(here, "gallery.tpl.html"), "utf8")
  .replace("/*FONT*/", fs.readFileSync(path.join(here, "..", "..", "..", "fonts", "SourceCodePro-Regular.woff2")).toString("base64"))
  .replace("/*ICONCSS*/", css())
  .replace("<!--TITLE-->", V4 ? "anon&amp;mato — off the grid, v4" : V3 ? "anon&amp;mato — off the grid, v3" : V2 ? "anon&amp;mato — off the grid, v2" : "anon&amp;mato — off the grid")
  .replace("/*DATA*/", `${V4 ? `const LEDE = ${JSON.stringify(LEDE4)};\n` : V3 ? `const LEDE = ${JSON.stringify(LEDE3)};\n` : ""}const CMP_LABEL = ${JSON.stringify(V4 ? "beside v2" : V3 ? "beside v1 and v2" : V2 ? "beside v1" : "beside the lattice")};\nconst FAMS = ${JSON.stringify(fams)};\nconst STANDALONE_CSS = ${JSON.stringify(css("#141414", "#f4f1ea"))};\nconst STANDALONE_DEFS = ${JSON.stringify(defs("#141414", "#f4f1ea"))};`)
const outFile = path.join(here, "out", V4 ? "anon-mato-free-icons-v4.html" : V3 ? "anon-mato-free-icons-v3.html" : V2 ? "anon-mato-free-icons-v2.html" : "anon-mato-free-icons.html")
fs.writeFileSync(outFile, html)
console.log(fams.reduce((s, f) => s + f.items.length, 0), "icons →", outFile)
