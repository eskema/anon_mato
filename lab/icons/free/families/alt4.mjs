import { circle, poly, path, n } from "../fv.mjs"
import { P, add, sine } from "../fv3.mjs"
export const family = "alt4"

// other shapes drawn for the same things and not used
const Pt = p => `${n(p[0])} ${n(p[1])}`

export const icons = {
  "raft, cut ends": { title: "raft, cut ends", concept: "logs lashed side by side, seen from their cut ends: bark by turns in ink and half-tone, two cords across",
    svg: (() => {
      const d = [0.5, -0.866], e = [0.866, 0.5], w = [0.3, 0.07], O = [-0.62, 0.2], L = [0.8, 0.7, 0.8, 0.64], hw = 0.148
      const C = i => add(O, w, i), F = i => add(C(i), d, L[i])
      let o = ""
      for (let i = 0; i < 4; i++) {
        const c = C(i), f = F(i), cls = i % 2 ? "h" : "f"
        o += poly(cls, P([add(c, e, hw), add(f, e, hw), add(f, e, -hw), add(c, e, -hw)])) + circle(cls, ...f, hw)
        if (i % 2) o += path("s", `M${Pt(add(c, e, hw - 0.05))}L${Pt(add(f, e, hw - 0.05))}A${n(hw - 0.05)} ${n(hw - 0.05)} 0 0 0 ${Pt(add(f, e, -hw + 0.05))}L${Pt(add(c, e, -hw + 0.05))}`)
      }
      for (const s of [0.2, 0.47]) {
        o += path("ps", `M${Pt(add(add(C(0), d, s), e, -hw))}L${Pt(add(add(C(3), d, s), e, hw))}`)
        for (let i = 0; i < 3; i++) o += circle("f", ...add(add(C(i), d, s), e, hw), 0.05)
      }
      for (let i = 0; i < 4; i++) o += circle("p", ...C(i), hw) + circle("s", ...C(i), hw - 0.05) + circle("f", ...C(i), 0.035)
      return o + sine("s", -0.3, 0.78, 0.78, 0.04, 1.5, 40)
    })() },
  "split firewood": { title: "split firewood", concept: "a log split in halves and stacked: two lying on their flat sides, bark up, and a third rocked in between them with its pale split face up, the grain down it",
    svg: (() => {
      const Z = [-0.36, -0.4], r = 0.27 // a piece runs back along Z; r is the log's radius
      const arc = (o, a0, a1, k = 14) => [...Array(k + 1)].map((_, i) => { const a = ((a0 + ((a1 - a0) * i) / k) * Math.PI) / 180; return [o[0] + r * Math.cos(a), o[1] + r * Math.sin(a)] })
      const back = q => q.map(t => add(t, Z))
      const hull = pts => { const q = [...pts].sort((u, v) => u[0] - v[0] || u[1] - v[1]), cr = (o, u, v) => (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]), lo = [], up = []; for (const t of q) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], t) <= 0) lo.pop(); lo.push(t) } for (const t of q.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], t) <= 0) up.pop(); up.push(t) } return P([...lo.slice(0, -1), ...up.slice(0, -1)]) }
      const strip = q => P([...q, ...back(q).reverse()])
      // a half lying on its flat side at o (the middle of that side): bark up, half-tone where the light falls
      const dome = o => { const e = arc(o, 180, 360), lit = arc(o, 236, 300, 6); return poly("f", hull([...e, ...back(e)])) + poly("s", hull([...e, ...back(e)])) + poly("p", strip(lit)) + poly("h", strip(lit)) }
      const end = (e, o) => poly("p", P(e)) + poly("s", P(e)) + circle("f", ...o, 0.05)
      const A = [-0.1, 0.46], B = [0.44, 0.46], C = [0.17, 0.46 - Math.sqrt(4 * r * r - 0.27 * 0.27)], flat = [[C[0] - r, C[1]], [C[0] + r, C[1]]]
      const grain = x => `M${Pt(add([C[0] + x, C[1]], Z, 0.16))}L${Pt(add([C[0] + x, C[1]], Z, 0.84))}`
      return dome(B) + dome(A) + poly("f", hull([...arc(C, 0, 180), ...back(arc(C, 0, 180))])) + poly("s", hull([...arc(C, 0, 180), ...back(arc(C, 0, 180))])) +
        poly("p", strip(flat)) + poly("s", strip(flat)) + path("t", grain(-0.12) + grain(0.1)) +
        end(arc(B, 180, 360), [B[0], B[1] - 0.06]) + end(arc(A, 180, 360), [A[0], A[1] - 0.06]) + end(arc(C, 0, 180), [C[0], C[1] + 0.06])
    })() },
}
