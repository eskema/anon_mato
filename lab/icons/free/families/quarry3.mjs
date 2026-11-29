import { circle, line, arc, poly, path, polar } from "../fv.mjs"
import { P, lens, tan, samp, body, thru, lensPoly, unit, add, rotv, taper, laid, glint } from "../fv3.mjs"
import { icons as V1 } from "./quarry.mjs"
import { icons as V2 } from "./quarry2.mjs"
export const family = "quarry3"

// v3 = v2 made to read small. Wood and branches are v1's own drawings and
// rock is v2's, untouched. The rest keep v2's subject and detail with larger
// bodies, fewer loose parts and clear paper between them.
// a leaping fish: a two-arc body from nose N to tail root X, a forked tail of two lens lobes
const fish = (N, X, { back = 0.3, belly = 0.26, fork = 36, tl = 0.4, lb = 0.08, eye = 0.05 } = {}) => {
  const d = unit(N, X), nn = [-d[1], d[0]], mid = [(N[0] + X[0]) / 2, (N[1] + X[1]) / 2]
  const base = add(X, d, -0.1), lob = s => { const tip = add(X, rotv(d, s * fork), tl); return lens("f", ...(s > 0 ? [base, tip] : [tip, base]).flat(), lb) }
  const e = add(add(N, d, 0.22), nn, 0.07), ga = Math.atan2(d[1], d[0]) * 180 / Math.PI
  return poly("f", P(lensPoly(N, X, add(mid, nn, back), add(mid, nn, -belly)))) + poly("f", P([add(base, nn, 0.08), add(X, d, 0.05), add(base, nn, -0.08)])) + lob(1) + lob(-1) +
    circle("p", ...e, eye) + arc("ps", ...add(N, d, 0.04), 0.36, ga - 38, ga + 38)
}

export const icons = {
  fish: { title: "fish", concept: "a fish leaps clear of its own ripple: the moment the net has to meet",
    svg: () => `<ellipse class="s" cx="-0.22" cy="0.68" rx="0.48" ry="0.12"/><ellipse class="t" cx="-0.22" cy="0.68" rx="0.24" ry="0.04"/>` + fish([0.7, -0.74], [-0.2, -0.06], { back: 0.31, belly: 0.27, tl: 0.46, lb: 0.1, eye: 0.06 }) },
  hare: { title: "hare", concept: "a hare at full stretch, ears streaming back: the runner the snare is set for",
    svg: () => poly("f", P(lensPoly([-0.6, 0.1], [0.36, -0.02], [-0.12, -0.3], [-0.1, 0.26]))) + circle("f", -0.36, 0.06, 0.24) + circle("f", 0.46, -0.08, 0.19) + poly("f", P([[0.56, -0.04], [0.84, 0.08], [0.52, 0.12]])) +
      lens("f", 0.4, -0.2, -0.16, -0.62, 0.1) + lens("s", 0.52, -0.24, 0.1, -0.76, 0.085) + line(0.3, -0.3, -0.04, -0.52, "pt") +
      taper("f", -0.44, 0.16, -0.88, 0.38, 0.13, 0.05) + taper("f", 0.24, 0.1, 0.74, 0.42, 0.075, 0.045) +
      circle("f", -0.66, -0.1, 0.1) + circle("p", 0.52, -0.12, 0.04) },
  eel: { title: "eel", concept: "one long wave of ink, the fin a thin line run round the tail; the small fin behind the head says fish, not snake",
    svg: () => {
      const C = t => [-0.82 + 1.56 * t, -0.24 * Math.sin(2 * Math.PI * (t * 1.08 - 0.04)) + 0.04], W = 0.17, gap = 0.07, r = W * 0.43
      const w = t => (t > 0.9 ? W - (t - 0.9) * (W - 0.07) / 0.1 : W * Math.min(1, Math.pow(Math.max(t, 0.001) / 0.5, 0.6)))
      // the fin: off the back from 0.62, round the tail tip, back along the belly to 0.45
      const off = s => t => { const [x, y] = C(t), [dx, dy] = tan(C, t), d = s * (w(t) + gap * Math.min(1, Math.min(t, 0.999) / 0.04)); return [x - dy * d, y + dx * d] }
      const tip = C(0), [tdx, tdy] = tan(C, 0.0005)
      const fin = [...samp(off(1), 60, 0.62, 0.002), [tip[0] - tdx * gap, tip[1] - tdy * gap], ...samp(off(-1), 60, 0.002, 0.45)]
      const [px, py] = C(0.8), [dx, dy] = tan(C, 0.8), wp = w(0.8)
      const [ex, ey] = C(0.93), [edx, edy] = tan(C, 0.93), [mx, my] = C(1), [mdx, mdy] = tan(C, 1)
      return poly("t", P(fin), false) + body("f", C, w, 200) + circle("f", mx, my, r) +
        lens("f", px - dy * (wp - 0.02), py + dx * (wp - 0.02), px - dy * (wp + 0.2) - dx * 0.12, py + dx * (wp + 0.2) - dy * 0.12, 0.06) +
        circle("p", ex + edy * 0.06, ey - edx * 0.06, 0.042) + line(mx + mdx * r - mdy * 0.015, my + mdy * r + mdx * 0.015, mx + mdx * (r - 0.08) - mdy * 0.03, my + mdy * (r - 0.08) + mdx * 0.03, "pt")
    } },
  wood: V1.wood,
  branches: V1.branches,
  rock: V2.rock,
  metal: { title: "metal", concept: "not a stone but a heavy chunk, tipped up, all ink: its facets meet in a Y, and it throws a glint",
    svg: () => {
      const c = [-0.1, 0.12], C = P([0.95, 0.72, 1.0, 0.8, 0.98, 0.74, 0.9, 0.7].map((k, i) => polar(...c, 0.64 * k, -100 + i * 45)))
      return poly("f", C) + poly("s", C) + path("ps", [0, 3, 5].map(i => `M${c.join(" ")}L${C[i].join(" ")}`).join("")) +
        line(-0.5, 0.06, -0.3, -0.24, "pt") + glint(0.6, -0.58, 0.24) + glint(0.28, -0.78, 0.09)
    } },
  cord: { title: "cord", concept: "a ball of twine, wound round and round, its end run out along the ground",
    svg: () => {
      const c = [0.1, -0.16], r = 0.54, wind = (cls, rot, k) => poly(cls, P(samp(t => { const a = Math.PI * t, x = r * 0.97 * Math.cos(a), y = r * k * Math.sin(a), q = rot * Math.PI / 180; return [c[0] + x * Math.cos(q) - y * Math.sin(q), c[1] + x * Math.sin(q) + y * Math.cos(q)] }, 40)), false)
      return circle("p", ...c, r) + wind("s", -32, 0.4) + wind("s", 50, 0.5) + wind("t", -32, 0.76) + wind("t", -32, 0.06) + wind("t", 50, 0.14) +
        circle("s", ...c, r) + path("s", `M-0.28 0.22C-0.52 0.32 -0.8 0.44 -0.66 0.6C-0.56 0.72 -0.1 0.66 0.46 0.66`)
    } },
  rope: { title: "rope", concept: "a heavy laid rope coiled up on the ground, turn on turn, its strands slanting across and one end left out",
    svg: () => {
      const W = 0.14, o = { per: 0.25, sl: 0.2 }, top = t => { const a = 2 * Math.PI * t + 0.6; return [-0.06 + 0.6 * Math.cos(a), -0.26 + 0.28 * Math.sin(a)] }
      // the turns under the top one show only their near half
      const low = dy => t => { const a = Math.PI * t; return [-0.06 + 0.6 * Math.cos(a), -0.26 + dy + 0.28 * Math.sin(a)] }
      const tail = thru([[0.26, 0.5], [0.5, 0.62], [0.7, 0.64], [0.86, 0.58]])
      return laid(tail, W, { ...o, a: 0.05 }) + laid(low(0.5), W, o) + body("p", low(0.25), () => W + 0.06, 60) + laid(low(0.25), W, o) + body("p", top, () => W + 0.06, 120) + laid(top, W, { ...o, caps: false })
    } },
  shard: { title: "shard", concept: "the lump broken up: sharp straight-edged pieces lying where they fell",
    svg: () => {
      // a piece: a shape turned by a and scaled by k about (cx, cy)
      const fr = (cx, cy, a, k, sh) => sh.map(([x, y]) => { const r = a * Math.PI / 180; return [cx + (x * Math.cos(r) - y * Math.sin(r)) * k, cy + (x * Math.sin(r) + y * Math.cos(r)) * k] })
      const piece = (cls, pts) => poly(cls, P(pts)) + poly("s", P(pts))
      const big = [[-0.1, -0.4], [0.26, -0.2], [0.3, 0.16], [-0.06, 0.38], [-0.3, 0.04]], quad = [[0, -0.36], [0.28, -0.06], [0.1, 0.3], [-0.24, 0.2]], tri = [[0, -0.34], [0.26, 0.2], [-0.24, 0.22]], sliver = [[-0.06, -0.4], [0.14, 0.34], [-0.14, 0.3]]
      const a = fr(-0.36, -0.12, -16, 1.4, big), b = fr(0.42, -0.36, 28, 1.05, quad)
      return piece("f", a) + poly("pt", P([a[0], [-0.36, -0.08]]), false) + poly("pt", P([a[2], [-0.36, -0.08], a[4]]), false) + piece("p", b) + poly("s", P([b[0], [0.42, -0.3], b[2]]), false) +
        piece("f", fr(0.4, 0.4, 74, 1.1, tri)) + piece("f", fr(-0.2, 0.6, 196, 0.72, tri)) + piece("f", fr(0.0, -0.72, 150, 0.56, tri)) + piece("f", fr(0.06, 0.08, 20, 0.62, sliver))
    } },

  piercer: { title: "piercer", concept: "a point knapped from a shard: one face inked and flake-scarred, one hatched, notched at the base for the shaft",
    svg: () => {
      const R = [[0, -0.88], [0.24, -0.28], [0.34, 0.2], [0.2, 0.34], [0.33, 0.5], [0.22, 0.7], [0, 0.76]], L = R.map(([x, y]) => [-x, y])
      return poly("f", P(R)) + poly("h", P(L)) + poly("s", P([...R, ...L.slice(1, -1).reverse()])) + line(0, -0.88, 0, 0.76) +
        path("pt", "M0.2 -0.4Q0.08 -0.34 0.03 -0.2M0.27 -0.08Q0.14 -0.02 0.03 0.1M0.3 0.2Q0.16 0.2 0.05 0.32")
    } },
  crusher: { title: "crusher", concept: "a knapped head driven flat face first into stone: the stone cracks and chips fly",
    svg: () => {
      // v2's drawing with the head a little larger and flake-scarred like the piercer, the chips bolder
      const k = 1.12, sc = ([x, y]) => [0.2 + (x - 0.18) * k, y * k], x = 0.32
      const H = [[0.18, -0.36], [-0.2, -0.4], [-0.5, -0.3], [-0.72, -0.06], [-0.66, 0.14], [-0.42, 0.34], [0.18, 0.36]].map(sc), lo = [[0.18, 0], [-0.69, 0], [-0.66, 0.14], [-0.42, 0.34], [0.18, 0.36]].map(sc)
      return poly("h", P(H)) + poly("f", P(lo)) + poly("s", P(H)) + line(0.2 - 0.87 * k, 0, 0.2, 0) + path("pt", "M-0.52 0.1Q-0.44 0.2 -0.3 0.22M-0.24 0.08Q-0.14 0.2 0.0 0.22") +
        path("s", `M${x} -0.7L${x} -0.12L${x + 0.14} 0L${x} 0.12L${x} 0.7`) + poly("s", P([[x + 0.14, 0], [x + 0.27, 0.06], [x + 0.38, -0.02]]), false) + line(x, -0.12, x + 0.2, -0.3) + line(x, 0.12, x + 0.18, 0.3) +
        poly("f", P([[0.54, -0.5], [0.74, -0.62], [0.7, -0.4]])) + poly("f", P([[0.58, 0.46], [0.78, 0.42], [0.68, 0.62]]))
    } },

}
