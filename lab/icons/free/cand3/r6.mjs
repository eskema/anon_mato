import { line, poly, path } from "../fv.mjs"
import { P, lens, lensA } from "../fv3.mjs"
const stone = (cls, pts) => poly(cls, P(pts)) + poly("s", P(pts))
// a blade from (x, y): long, bowed outward by giving its two sides different bulges
const leafy = (cls, x, y, len, ang, h, h2) => lensA(cls, x, y, len, ang, h, h2)

export const icons = {
  plants_t: { svg: (() => {
      // a clump of long fibre leaves gathered at the foot, where the first twist of a cord begins
      const b = [0, 0.46]
      return leafy("f", ...b, 0.92, -146, 0.06, 0.13) + leafy("f", ...b, 0.92, -34, 0.13, 0.06) + leafy("s", ...b, 1.16, -118, 0.07, 0.12) + leafy("s", ...b, 1.16, -62, 0.12, 0.07) +
        lensA("p", ...b, 1.4, -90, 0.2) + lensA("f", ...b, 1.34, -90, 0.13) + line(0, 0.34, 0, -0.62, "pt") +
        lens("f", -0.09, 0.46, 0.09, 0.66, 0.07) + lens("f", 0.09, 0.62, -0.09, 0.84, 0.07)
    })() },
  plants_u: { svg: (() => {
      // a sheaf: cut stalks bound round the middle, fanning above and below
      const st = (x0, x1, cls = "s") => line(x0, 0.84, x1, -0.78, cls)
      return [[-0.5, 0.42], [-0.3, 0.24], [-0.1, 0.08], [0.1, -0.08], [0.3, -0.24], [0.5, -0.42]].map(([a, c]) => line(a, 0.84, a * 0.24, 0.06) + line(a * 0.24, -0.02, -c, -0.74)).join("") +
        `<rect class="p" x="-0.26" y="-0.12" width="0.52" height="0.3" rx="0.06"/>` + line(-0.2, -0.04, 0.2, -0.04) + line(-0.2, 0.1, 0.2, 0.1) +
        [[-0.42, -0.8], [-0.24, -0.86], [0.08, -0.86], [0.24, -0.84], [0.42, -0.78]].map(([x, y]) => "").join("")
    })() },
  shard_r: { svg: (() => {
      // rubble: three sharp-cornered chunks with faces, and two chips
      const A = [[-0.74, 0.24], [-0.58, -0.26], [-0.14, -0.4], [0.08, -0.02], [-0.06, 0.5], [-0.52, 0.56]], ka = [-0.3, 0.02]
      const B = [[0.22, 0.02], [0.5, -0.2], [0.82, 0.02], [0.74, 0.46], [0.34, 0.54]], kb = [0.5, 0.12]
      const C = [[0.02, -0.46], [0.18, -0.8], [0.5, -0.62], [0.36, -0.3]]
      return stone("f", A) + poly("pt", P([A[1], ka, A[3]]), false) + poly("pt", P([ka, A[5]]), false) +
        poly("h", P([B[0], B[1], kb, B[4]])) + poly("s", P(B)) + poly("s", P([B[1], kb, B[3]]), false) + poly("s", P([kb, B[4]]), false) +
        stone("f", C) + poly("pt", P([C[1], [0.28, -0.52], C[3]]), false) +
        stone("f", [[-0.36, -0.6], [-0.2, -0.78], [-0.12, -0.56]]) + stone("f", [[0.08, 0.6], [0.2, 0.44], [0.26, 0.66]])
    })() },
  shard_q: { svg: (() => {
      // the same rubble with no hatch and heavier pieces
      const A = [[-0.74, 0.24], [-0.58, -0.26], [-0.14, -0.4], [0.08, -0.02], [-0.06, 0.5], [-0.52, 0.56]], ka = [-0.3, 0.02]
      const B = [[0.22, 0.02], [0.5, -0.2], [0.82, 0.02], [0.74, 0.46], [0.34, 0.54]], kb = [0.5, 0.12]
      const C = [[0.02, -0.46], [0.18, -0.8], [0.5, -0.62], [0.36, -0.3]]
      return stone("f", A) + poly("ps", P([A[1], ka, A[3]]), false) + poly("ps", P([ka, A[5]]), false) +
        stone("p", B) + poly("f", P([kb, B[3], B[4]])) + poly("s", P([B[1], kb, B[3]]), false) + poly("s", P([kb, B[4]]), false) +
        stone("f", C) + stone("f", [[-0.36, -0.6], [-0.2, -0.78], [-0.12, -0.56]]) + stone("f", [[0.08, 0.6], [0.2, 0.44], [0.26, 0.66]])
    })() },
  plants_v: { svg: (() => {
      // the sheaf with v2's tones: leaf tips in ink, a dark binding with its strands cut in, the cord's end left hanging
      const S = [[-0.52, 0.44, 0.78], [-0.32, 0.26, 0.84], [-0.11, 0.09, 0.8], [0.11, -0.09, 0.86], [0.32, -0.26, 0.8], [0.52, -0.44, 0.84]]
      let o = ""
      S.forEach(([a, c, yb], i) => {
        const top = [-c, -0.6 - (i % 2 ? 0.0 : 0.06)]
        o += line(a, yb, a * 0.24, 0.1) + line(a * 0.24, -0.06, ...top)
        // each stalk ends in a slim leaf, set along its own line
        const dx = top[0] - a * 0.24, dy = top[1] + 0.06, l = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) * 180 / Math.PI
        o += lensA("f", ...top, 0.24, ang, 0.055)
      })
      return o + `<rect class="p" x="-0.3" y="-0.16" width="0.6" height="0.36" rx="0.08"/><rect class="f" x="-0.24" y="-0.1" width="0.48" height="0.24" rx="0.07"/>` + line(-0.24, -0.1 + 0.24 / 2, 0.24, -0.1 + 0.24 / 2, "pt") +
        path("t", "M0.22 0.1Q0.44 0.16 0.42 0.34Q0.4 0.46 0.5 0.5")
    })() },
  shard_s2: { svg: (() => {
      // the scatter with nothing leaf-like left in it: straight-edged pieces, no hatch, no veins
      const fr = (cx, cy, a, k, sh) => sh.map(([x, y]) => { const r = a * Math.PI / 180; return [cx + (x * Math.cos(r) - y * Math.sin(r)) * k, cy + (x * Math.sin(r) + y * Math.cos(r)) * k] })
      const big = [[-0.1, -0.4], [0.26, -0.2], [0.3, 0.16], [-0.06, 0.38], [-0.3, 0.04]], quad = [[0, -0.36], [0.28, -0.06], [0.1, 0.3], [-0.24, 0.2]], tri = [[0, -0.34], [0.26, 0.2], [-0.24, 0.22]], sliver = [[-0.06, -0.4], [0.14, 0.34], [-0.14, 0.3]]
      const a = fr(-0.36, -0.12, -16, 1.4, big), b = fr(0.42, -0.36, 28, 1.05, quad), c = fr(0.4, 0.4, 74, 1.1, tri), d = fr(-0.2, 0.6, 196, 0.72, tri), e = fr(0.0, -0.72, 150, 0.56, tri), f = fr(0.06, 0.08, 20, 0.62, sliver)
      return stone("f", a) + poly("pt", P([a[0], [-0.36, -0.08]]), false) + poly("pt", P([a[2], [-0.36, -0.08], a[4]]), false) +
        stone("p", b) + poly("s", P([b[0], [0.42, -0.3], b[2]]), false) + stone("f", c) + stone("f", d) + stone("f", e) + stone("f", f)
    })() },

}
