import { circle, line, arc, poly, path, polar, n } from "../fv.mjs"
import { P, swell, sine, sineP } from "../fv3.mjs"
const G = 0.3, X = 0.8
const ground = (a = -X, b = X) => line(a, G, b, G)
const Pt = (x, y) => `${n(x)} ${n(y)}`
const blade = (x, w, lean, h, b = G) => path("f", `M${n(x - w)} ${b}Q${n(x + lean * 0.15)} ${n(b - h * 0.55)} ${n(x + lean)} ${n(b - h)}Q${n(x + lean * 0.35 + w)} ${n(b - h * 0.45)} ${n(x + w)} ${b}Z`)
const spire = (cls, x, b, h, w) => poly(cls, P([[x - w, b], [x, b - h], [x + w, b]]))
const tree = (x, b, h, w) => spire("f", x, b - 0.06, h - 0.06, w) + line(x, b - 0.08, x, b)
const gull = (x, y, s = 1) => path("f", `M${Pt(x, y)}Q${Pt(x + 0.12 * s, y - 0.12 * s)} ${Pt(x + 0.24 * s, y + 0.02 * s)}Q${Pt(x + 0.36 * s, y - 0.12 * s)} ${Pt(x + 0.48 * s, y)}Q${Pt(x + 0.36 * s, y - 0.04 * s)} ${Pt(x + 0.24 * s, y + 0.1 * s)}Q${Pt(x + 0.12 * s, y - 0.04 * s)} ${Pt(x, y)}Z`)
const starPts = (x, y, R, rot = -90, k = 0.4) => [...Array(10)].map((_, i) => polar(x, y, i % 2 ? R * k : R, rot + i * 36))
const starfish = (x, y, R, rot = -90) => poly("f", starPts(x, y, R, rot)) + poly("s", starPts(x, y, R, rot)) + circle("pt", x, y, R * 0.2)
const daisy = (x, y, r, k = 6, rot = 0) => [...Array(k)].map((_, i) => `<ellipse class="f" cx="0" cy="${n(-r * 0.58)}" rx="${n(r * 0.3)}" ry="${n(r * 0.42)}" transform="translate(${n(x)} ${n(y)}) rotate(${n(rot + i * 360 / k)})"/>`).join("") + circle("p", x, y, r * 0.3) + circle("f", x, y, r * 0.15)
// a seigaiha fan standing on y, clipped to |x| <= lim
const fan = (x, y, R, st = "a", lim = X) => {
  const cut = r => [x - r < -lim ? 360 - (Math.acos((-lim - x) / r) * 180) / Math.PI : 180, x + r > lim ? 360 - (Math.acos((lim - x) / r) * 180) / Math.PI : 360]
  const sg = r => { const [a0, a1] = cut(r), [x0, y0] = polar(x, y, r, a0), [x1, y1] = polar(x, y, r, a1); return `M${Pt(Math.max(-lim, x - r), y)}L${Pt(x0, y0)}A${n(r)} ${n(r)} 0 0 1 ${Pt(x1, y1)}L${Pt(Math.min(lim, x + r), y)}Z` }
  const ar = (cls, k) => { const [a0, a1] = cut(R * k); return arc(cls, x, y, R * k, a0, a1) }
  if (st === "a") return path("p", sg(R)) + ar("s", 1) + ar("t", 0.67) + path("f", sg(R * 0.38))
  if (st === "a2") return path("p", sg(R)) + ar("s", 1) + path("f", sg(R * 0.5))
  if (st === "c") return path("p", sg(R)) + ar("s", 1) + ar("s", 0.52)
  return path("p", sg(R + 0.07)) + path("f", sg(R)) + ar("ps", 0.6) + ar("pt", 0.28)
}
const sea = (st, R = 0.4) => fan(-R, G - R * 0.9, R, st) + fan(R, G - R * 0.9, R, st) + fan(0, G, R, st) + fan(-2 * R, G, R, st) + fan(2 * R, G, R, st) + ground()
// v1's curling wave, its foot at (ax, ay), scaled k without scaling the pen
const curl = (ax, ay, k, extra = "") => {
  const q = (x, y) => Pt(ax + (x - 0.3) * k, ay + (y - 0.25) * k)
  return path("f", `M${q(0.05, 0.17)}A${n(0.3 * k)} ${n(0.3 * k)} 0 1 1 ${q(0.62, -0.01)}A${n(0.16 * k)} ${n(0.16 * k)} 0 1 0 ${q(0.3, -0.01)}L${q(0.3, 0.25)}Z`) +
    arc("pt", ax + 0.035 * k, ay - 0.17 * k, 0.2 * k, 196, 318)
}
const leaf = path("f", `M0 0.14Q0.04 -0.1 0.42 -0.14Q0.36 0.16 0 0.14Z`) + path("pt", `M0.07 0.09Q0.18 -0.02 0.33 -0.08`)

export const icons = {
  plain_a: { svg: ground() + blade(-0.68, 0.06, 0.06, 0.24) + blade(-0.5, 0.07, 0.08, 0.42) + blade(-0.3, 0.06, 0.06, 0.28) + blade(0.52, 0.07, 0.08, 0.34) + blade(0.7, 0.06, 0.05, 0.22) +
      line(0, G, 0, -0.1) + leaf + daisy(0, -0.4, 0.46) },
  plain_b: { svg: ground() + blade(-0.66, 0.06, 0.06, 0.22) + blade(-0.48, 0.07, 0.08, 0.36) + blade(0.5, 0.07, 0.08, 0.3) + blade(0.68, 0.06, 0.05, 0.2) +
      line(0, G, 0, -0.1) + leaf + daisy(0, -0.4, 0.46, 8, 22.5) },
  river_a: { svg: line(-X, -0.2, X, -0.2) + tree(-0.44, -0.2, 0.6, 0.18) + tree(-0.12, -0.2, 0.4, 0.13) + tree(0.46, -0.2, 0.5, 0.16) + swell(-0.64, 0.64, 0.05, 0.065, 2, 0.1) + ground() },
  river_b: { svg: line(-X, -0.2, X, -0.2) + tree(-0.44, -0.2, 0.6, 0.18) + tree(-0.12, -0.2, 0.4, 0.13) + tree(0.46, -0.2, 0.5, 0.16) + sine("s", -0.6, 0.6, 0.05, 0.07, 2, 48) + ground() },
  river_c: { svg: line(-X, -0.24, X, -0.24) + tree(-0.36, -0.24, 0.56, 0.2) + tree(0.3, -0.24, 0.4, 0.15) + swell(-0.66, 0.66, 0.03, 0.07, 2, 0.11) + ground() },
  water_a: { svg: sea("a") },
  water_a2: { svg: sea("a2") },
  water_b: { svg: sea("b") },
  water_c: { svg: sea("c") },
  beach_a: { svg: (() => { const top = sineP(0.04, 0.8, -0.1, 0.06, 1.25, 32); return path("f", `M-0.04 ${G}C0.02 0.1 0.02 -0.06 ` + top.map(([x, y]) => `${x} ${y}`).join("L") + `V${G}Z`) + poly("ps", sineP(0.16, 0.8, 0.1, 0.045, 1.25, 32), false) + ground() + starfish(-0.44, G - 0.36, 0.34, -82) })() },
  beach_b: { svg: ground() + curl(0.36, 0.26, 1.2) + starfish(-0.44, G - 0.36, 0.34, -82) },
  cliff_a: { svg: (() => {
      const face = [[-0.3, -0.56], [-0.12, -0.36], [-0.2, -0.14], [-0.08, 0.08], [-0.14, G]]
      return path("f", `M0.8 ${G}L${face.map(p => Pt(...p)).join("L")}Z`) + poly("s", P([[0.78, G - 0.02], ...face]), false) +
        line(-0.12, -0.2, 0.2, -0.14, "ps") + line(-0.06, 0.04, 0.44, 0.12, "ps") + line(0.0, -0.3, 0.14, -0.27, "pt") +
        [[-0.02, -0.4, 0.22], [0.22, -0.22, 0.26], [0.46, -0.03, 0.18]].map(([x, y, h]) => blade(x, 0.055, -0.07, h, y)).join("") +
        ground(-X, -0.12) + sine("s", -0.74, -0.3, 0.08, 0.045, 1.5, 32) + gull(-0.8, -0.36, 0.95)
    })() },
  cliff_b: { svg: (() => {
      const T = -0.46, face = [[-0.2, T], [-0.04, -0.3], [-0.12, -0.1], [-0.02, 0.08], [-0.08, G]]
      const inner = face.map(([x, y]) => [x + 0.34, y]).reverse()
      return path("h", `M0.7 ${T}${face.map(p => "L" + Pt(...p)).join("")}L0.8 ${G}Z`) + path("f", `M${face.map(p => Pt(...p)).join("L")}L${inner.map(p => Pt(...p)).join("L")}Z`) + poly("s", P([[0.7, T], ...face]), false) +
        line(-0.02, -0.22, 0.2, -0.2, "ps") + line(-0.06, 0.0, 0.18, 0.04, "ps") +
        [[0.14, 0.22], [0.36, 0.28], [0.56, 0.16]].map(([x, h]) => blade(x, 0.055, -0.07, h, T)).join("") +
        ground(-X, -0.06) + ground(0.3, X) + sine("s", -0.74, -0.24, 0.08, 0.045, 1.5, 32) + gull(-0.8, -0.3, 0.95)
    })() },
  cliff_c: { svg: (() => {
      const T = -0.46, face = [[-0.2, T], [-0.04, -0.3], [-0.12, -0.1], [-0.02, 0.08], [-0.08, G]]
      return path("f", `M0.8 ${G}V${T}${face.map(p => "L" + Pt(...p)).join("")}Z`) + poly("s", P([[0.8, T], ...face]), false) +
        line(-0.02, -0.22, 0.3, -0.18, "ps") + line(-0.06, 0.02, 0.5, 0.08, "ps") + line(0.3, -0.32, 0.62, -0.28, "pt") +
        [[0.1, 0.22], [0.32, 0.28], [0.54, 0.16]].map(([x, h]) => blade(x, 0.055, -0.07, h, T)).join("") +
        ground() + fan(-0.46, G, 0.26, "a2") + gull(-0.8, -0.3, 0.95)
    })() },
  river_d: { svg: line(-X, -0.36, X, -0.36) + tree(-0.42, -0.36, 0.48, 0.18) + tree(-0.1, -0.36, 0.32, 0.13) + tree(0.46, -0.36, 0.4, 0.16) + swell(-0.64, 0.64, -0.03, 0.05, 2, 0.085) + ground() },
  river_e: { svg: line(-X, -0.36, X, -0.36) + tree(-0.4, -0.36, 0.48, 0.19) + tree(0.36, -0.36, 0.36, 0.15) + swell(-0.64, 0.64, -0.03, 0.05, 2, 0.085) + ground() },
  river_f: { svg: line(-X, -0.36, X, -0.36) + tree(-0.42, -0.36, 0.48, 0.18) + tree(-0.1, -0.36, 0.32, 0.13) + tree(0.46, -0.36, 0.4, 0.16) + sine("s", -0.6, 0.6, -0.03, 0.06, 2, 48) + sine("t", -0.3, 0.44, 0.13, 0.03, 1.5, 32) + ground() },
  cliff_d: { svg: (() => {
      const T = -0.6, face = [[-0.3, T], [-0.12, -0.42], [-0.2, -0.2], [-0.08, 0.02], [-0.16, G]]
      return path("f", `M0.8 ${G}V${T}${face.map(p => "L" + Pt(...p)).join("")}Z`) + poly("s", P([[0.8, T], ...face]), false) +
        path("ps", "M0.12 -0.6L0.16 -0.3L0.08 -0.06") + path("ps", "M0.46 -0.6L0.42 -0.38") + path("pt", "M0.3 -0.2L0.34 0.1M0.6 -0.3L0.56 0.02M-0.02 0.0L0.02 0.2") +
        tree(0.6, T, 0.28, 0.1) + ground() + sine("s", -0.76, -0.3, 0.08, 0.045, 1.5, 32) + gull(-0.82, -0.4, 1.0)
    })() },
  cliff_e: { svg: (() => {
      const T = -0.6, face = [[-0.3, T], [-0.12, -0.42], [-0.2, -0.2], [-0.08, 0.02], [-0.16, G]]
      const inner = [[0.22, G], [0.16, 0.0], [0.24, -0.24], [0.14, -0.44], [0.2, T]]
      return path("h", `M0.72 ${T}L${Pt(...inner[4])}L${inner.slice().reverse().slice(1).map(p => Pt(...p)).join("L")}L0.8 ${G}Z`) +
        path("f", `M${face.map(p => Pt(...p)).join("L")}L${inner.map(p => Pt(...p)).join("L")}Z`) + poly("s", P([[0.72, T], ...face]), false) +
        path("ps", "M-0.04 -0.6L0.0 -0.34") + path("ps", "M0.04 -0.1L0.0 0.14") +
        tree(0.52, T, 0.28, 0.1) + ground(-X, -0.14) + ground(0.2, X) + sine("s", -0.76, -0.3, 0.08, 0.045, 1.5, 32) + gull(-0.82, -0.4, 1.0)
    })() },
  cliff_f: { svg: (() => {
      // the sea at the foot is the fan, as in water; the rock is one dark mass with cracks
      const T = -0.6, face = [[-0.26, T], [-0.08, -0.42], [-0.16, -0.2], [-0.04, 0.02], [-0.12, G]]
      return path("f", `M0.8 ${G}V${T}${face.map(p => "L" + Pt(...p)).join("")}Z`) + poly("s", P([[0.8, T], ...face]), false) +
        path("ps", "M0.16 -0.6L0.2 -0.3L0.12 -0.06") + path("ps", "M0.5 -0.6L0.46 -0.38") + path("pt", "M0.34 -0.2L0.38 0.1M0.62 -0.3L0.6 0.02") +
        ground() + fan(-0.5, G, 0.26, "c") + gull(-0.82, -0.36, 1.0)
    })() },

}
