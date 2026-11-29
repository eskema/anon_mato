import { circle, line, path, n } from "../fv.mjs"
import { g, lens, lensA, egg, bez, body, curve, length } from "../fv3.mjs"
import { icons as V2 } from "./forage2.mjs"
export const family = "forage3"

// v3 = v2 made to read small. Fruit, roots and crabs are v2's own drawings,
// untouched. The rest keep v2's subject and detail with fewer, larger parts.
// a kelp strap's half-widths along f: thin stipe, full width W, blunt round tip, one edge ruffled by r
const strapW = (f, W, r, k, sg) => {
  const e = W / 2 / length(f), base = 0.14
  return t => {
    let w = W
    if (t < base) w = 0.06 + (W - 0.06) * Math.sin((Math.PI / 2) * (t / base))
    if (t > 1 - e) w = W * Math.sqrt(Math.max(0, 1 - ((t - (1 - e)) / e) ** 2))
    const rf = t > base ? r * Math.abs(Math.sin(t * k * Math.PI)) * Math.min(1, (t - base) * 6) * Math.min(1, (1 - t) * 8) : 0
    return sg > 0 ? [w / 2, w / 2 + rf] : [w / 2 + rf, w / 2]
  }
}
const NUT = "M-0.34 0C-0.34 0.42 -0.13 0.68 0 0.78C0.13 0.68 0.34 0.42 0.34 0Z"
const CUP = "M-0.44 -0.04C-0.44 -0.32 -0.24 -0.44 0 -0.44C0.24 -0.44 0.44 -0.32 0.44 -0.04Z"
// an acorn k times life size: the nut and its cup each in one tone, on a paper halo
const acorn = (x, y, rot, k, cup, nut) => {
  const S = d => d.replace(/-?\d*\.?\d+/g, v => n(+v * k))
  return g(`translate(${x} ${y}) rotate(${rot})`,
    path("p", S("M-0.42 -0.04C-0.42 0.46 -0.16 0.76 0 0.9C0.16 0.76 0.42 0.46 0.42 -0.04Z")) + path(nut, S(NUT)) +
    (nut === "f" ? path("pt", S("M-0.19 0.1Q-0.19 0.34 -0.09 0.5")) : path("s", S(NUT)) + path("t", S("M0.16 0.1Q0.16 0.34 0.07 0.5"))) +
    path("p", S("M-0.52 0.02C-0.52 -0.36 -0.28 -0.52 0 -0.52C0.28 -0.52 0.52 -0.36 0.52 0.02Z")) + path(cup, S(CUP)) + path("s", S(CUP)) +
    (cup === "f" ? path("pt", S("M-0.3 -0.14Q0 -0.26 0.3 -0.14M-0.2 -0.3Q0 -0.38 0.2 -0.3")) : "") + line(0, -0.44 * k, 0.02 * k, -0.62 * k))
}
const NEST = "M-0.82 0.22Q-0.4 0.42 0 0.42Q0.44 0.42 0.82 0.2Q0.74 0.62 0.36 0.78Q0 0.88 -0.36 0.78Q-0.74 0.62 -0.82 0.22Z"
const SHELL = "M-0.66 0.02C-0.3 -0.1 0.2 -0.24 0.62 -0.36Q0.64 -0.54 0.46 -0.58Q0.38 -0.76 0.16 -0.72Q-0.06 -0.84 -0.26 -0.66Q-0.48 -0.64 -0.54 -0.44Q-0.74 -0.26 -0.66 0.02Z"

export const icons = {
  plants: { title: "plants", concept: "a sheaf of fibre stalks bound round the middle, the binding's end left hanging: cord, before it is cord",
    svg: () => {
      // six stalks crossing at the waist, each ending in a slim leaf set along its own line
      let o = ""
      ;[[-0.52, 0.44, 0.78], [-0.32, 0.26, 0.84], [-0.11, 0.09, 0.8], [0.11, -0.09, 0.86], [0.32, -0.26, 0.8], [0.52, -0.44, 0.84]].forEach(([a, c, yb], i) => {
        const top = [-c, -0.6 - (i % 2 ? 0 : 0.06)], ang = Math.atan2(top[1] + 0.06, top[0] - a * 0.24) * 180 / Math.PI
        o += line(a, yb, a * 0.24, 0.1) + line(a * 0.24, -0.06, ...top) + lensA("f", ...top, 0.24, ang, 0.055)
      })
      return o + `<rect class="p" x="-0.3" y="-0.16" width="0.6" height="0.36" rx="0.08"/><rect class="f" x="-0.24" y="-0.1" width="0.48" height="0.24" rx="0.07"/>` + line(-0.24, 0.02, 0.24, 0.02, "pt") +
        path("t", "M0.22 0.1Q0.44 0.16 0.42 0.34Q0.4 0.46 0.5 0.5")
    } },
  fruit: V2.fruit,
  roots: V2.roots,
  berries: { title: "berries", concept: "a hanging strig of currants, each with its glint",
    svg: () => {
      const B = [[-0.38, -0.2, 0.24], [0.42, -0.04, 0.24], [-0.24, 0.38, 0.25], [0.26, 0.62, 0.24]]
      return path("s", "M-0.04 -0.84Q-0.1 -0.2 0.18 0.36") + lens("f", -0.05, -0.62, 0.54, -0.76, 0.15) + path("pt", "M0.04 -0.64L0.46 -0.75M0.16 -0.67L0.24 -0.59M0.3 -0.71L0.38 -0.63") +
        path("s", "M-0.03 -0.46L-0.3 -0.3M0.02 -0.18L0.34 -0.08M0.1 0.14L-0.14 0.3M0.18 0.36L0.24 0.5") +
        B.map(([x, y, r]) => circle("p", x, y, r + 0.06) + circle("f", x, y, r) + circle("p", x - r * 0.4, y - r * 0.4, 0.055)).join("")
    } },
  nuts: { title: "nuts", concept: "two acorns hung from one forked stalk: the near one inked in a hatched cup, the far one drawn in a scaled cup",
    svg: path("s", "M0.06 -0.86Q0.04 -0.72 -0.24 -0.6M0.06 -0.76Q0.32 -0.72 0.52 -0.58") + acorn(0.54, -0.26, -16, 0.56, "f", "s") + acorn(-0.28, 0.02, 14, 0.98, "h", "f") },
  oysters: { title: "oysters", concept: "prised open at the hinge: a rough lid lifted off a dark pearl",
    svg: path("f", "M-0.7 0.2C-0.3 0.12 0.3 0.08 0.74 0.14Q0.74 0.34 0.56 0.4Q0.5 0.6 0.24 0.6Q0.02 0.74 -0.2 0.62Q-0.46 0.62 -0.52 0.44Q-0.74 0.38 -0.7 0.2Z") +
      path("pt", "M-0.44 0.28Q-0.3 0.44 -0.04 0.48M0.04 0.28Q0.2 0.4 0.44 0.34") + path("h", SHELL) + path("s", SHELL) +
      circle("p", 0.2, -0.04, 0.22) + circle("f", 0.2, -0.04, 0.15) + circle("p", 0.15, -0.09, 0.045) },
  crabs: V2.crabs,
  kelp: { title: "kelp", concept: "three blunt ruffled straps leaning one way with the current, under the surface line",
    svg: () => {
      const A = bez([-0.34, 0.8], [-0.5, 0.3], [-0.56, -0.1], [-0.16, -0.52]), B = bez([-0.02, 0.8], [-0.1, 0.3], [0.1, 0.0], [0.5, -0.32]), C = bez([0.3, 0.8], [0.32, 0.56], [0.5, 0.4], [0.76, 0.3])
      const wA = strapW(A, 0.22, 0.045, 6, -1), wB = strapW(B, 0.26, 0.05, 6, 1), wC = strapW(C, 0.2, 0.04, 5, 1)
      return path("s", "M-0.46 -0.8Q-0.3 -0.88 -0.14 -0.8T0.18 -0.8T0.5 -0.8") + body("s", C, wC, 90) +
        body("h", A, wA, 90) + body("s", A, wA, 90) + body("f", B, wB, 90) + curve("pt", B, 40, 0.18, 0.86) + line(-0.62, 0.82, 0.62, 0.82, "t")
    } },
  eggs: { title: "eggs", concept: "two speckled eggs, one inked and one drawn, in a nest of straws",
    svg: egg("p", 0.42, 0.04, 0.62, 0.52, 0.38, 24) + egg("s", 0.42, 0.04, 0.5, 0.44, 0.3, 24) + circle("f", 0.48, -0.08, 0.04) + circle("f", 0.36, 0.1, 0.035) + circle("f", 0.56, 0.12, 0.035) +
      egg("p", -0.16, -0.14, 0.84, 0.74, 0.56, -12) + egg("f", -0.16, -0.14, 0.72, 0.66, 0.48, -12) +
      circle("p", -0.29, -0.44, 0.06) + circle("p", -0.02, -0.32, 0.05) + circle("p", -0.35, -0.04, 0.05) + circle("p", 0.0, 0.04, 0.055) + circle("p", -0.14, -0.16, 0.04) +
      path("p", "M-0.92 0.12Q-0.4 0.3 0 0.3Q0.44 0.3 0.92 0.1L0.84 0.6H-0.84Z") + path("f", NEST) + path("s", NEST) +
      path("pt", "M-0.62 0.42Q0 0.62 0.62 0.4M-0.46 0.6Q0 0.74 0.46 0.58") + line(-0.8, 0.26, -0.9, 0.12) + line(0.8, 0.24, 0.92, 0.14) + line(-0.62, 0.32, -0.66, 0.18, "t") + line(0.64, 0.3, 0.72, 0.18, "t") },
  herbs: { title: "herbs", concept: "a lavender spike: fat whorls of buds climbing one stem",
    svg: () => {
      let s = line(0, 0.84, 0, -0.2)
      for (const [y, L, a] of [[-0.1, 0.3, 54], [-0.3, 0.27, 50], [-0.48, 0.23, 46], [-0.64, 0.19, 42]]) s += lensA("f", 0, y, L, -90 - a, 0.085) + lensA("f", 0, y, L, -90 + a, 0.085)
      return s + lensA("f", 0, -0.66, 0.24, -90, 0.08) + lensA("f", 0, 0.52, 0.58, -150, 0.12) + line(-0.08, 0.47, -0.4, 0.29, "pt") + lensA("s", 0, 0.52, 0.58, -30, 0.12)
    } },
}
