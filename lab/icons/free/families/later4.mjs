import { poly, path, n } from "../fv.mjs"
import { P, unit, add, taper } from "../fv3.mjs"
export const family = "later4"

// drawings that were liked and are held for things the game doesn't make yet:
// on the page, not in the game (export.mjs leaves this family out)
const Pt = p => `${n(p[0])} ${n(p[1])}`

export const icons = {
  "knife, shaped blade": { title: "knife, shaped blade", concept: "held for a later, better knife than the first stone one: a pale blade with a straight back and a deep heel, its whole edge dark and flaked, the cord crossed over",
    svg: (() => {
      const A = [-0.6, 0.66], tip = [0.64, -0.62], u = unit(A, tip), w = [-u[1], u[0]], at = (a, b) => add(add(A, u, a), w, b) // a up the knife from the butt, b across toward the edge
      const C = (...q) => q.map(v => Pt(at(...v))).join(" ")
      const BLADE = `M${C([0.74, -0.12])}L${C([1.4, -0.13])}Q${C([1.66, -0.1], [1.782, 0.04])}C${C([1.6, 0.34], [1.2, 0.5], [0.8, 0.42])}L${C([0.74, 0.2])}Z`
      const EDGE = `M${C([1.782, 0.04])}C${C([1.6, 0.34], [1.2, 0.5], [0.8, 0.42])}L${C([0.78, 0.25])}C${C([1.14, 0.3], [1.5, 0.2], [1.782, 0.04])}Z`
      return path("p", BLADE) + path("f", EDGE) + path("ps", `M${C([1.08, 0.44])}L${C([1.1, 0.29])}M${C([1.4, 0.33])}L${C([1.39, 0.21])}`) + path("s", BLADE) +
        path("t", `M${C([0.94, 0.05])}L${C([1.5, 0.0])}`) +
        taper("f", ...A, ...at(0.84, 0), 0.115, 0.105) +
        poly("f", P([at(0.88, 0.15), at(0.88, -0.15), at(0.56, -0.15), at(0.56, 0.15)])) +
        path("pt", `M${C([0.59, -0.13])}L${C([0.85, 0.13])}M${C([0.59, 0.13])}L${C([0.85, -0.13])}M${C([0.59, 0])}L${C([0.85, 0])}`)
    })() },
}
