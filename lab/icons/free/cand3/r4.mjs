import { circle, line, poly, path, n } from "../fv.mjs"
import { P, sine, unit, add } from "../fv3.mjs"
const G = 0.3, X = 0.8
const ground = (a = -X, b = X) => line(a, G, b, G)
const Pt = (x, y) => `${n(x)} ${n(y)}`
const spire = (cls, x, b, h, w) => poly(cls, P([[x - w, b], [x, b - h], [x + w, b]]))
const tree = (x, b, h, w) => spire("f", x, b - 0.06, h - 0.06, w) + line(x, b - 0.08, x, b)
const gull = (x, y, s = 1) => path("f", `M${Pt(x, y)}Q${Pt(x + 0.12 * s, y - 0.12 * s)} ${Pt(x + 0.24 * s, y + 0.02 * s)}Q${Pt(x + 0.36 * s, y - 0.12 * s)} ${Pt(x + 0.48 * s, y)}Q${Pt(x + 0.36 * s, y - 0.04 * s)} ${Pt(x + 0.24 * s, y + 0.1 * s)}Q${Pt(x + 0.12 * s, y - 0.04 * s)} ${Pt(x, y)}Z`)
const dots = (cls, list, r = 0.035) => list.map(([x, y]) => circle(cls, x, y, r)).join("")
const stone = (cls, pts) => poly(cls, P(pts)) + poly("s", P(pts))
const halo = (pts, d = 0.08) => { const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length; return poly("p", P(pts.map(([x, y]) => { const l = Math.hypot(x - cx, y - cy); return [x + (x - cx) / l * d * 1.6, y + (y - cy) / l * d * 1.6] }))) }
// a pounder: narrow at the grip A, broad and flat at the face B
const pounder = (A, B, wa, wb) => {
  const d = unit(A, B), nr = [-d[1], d[0]], M = add(A, d, Math.hypot(B[0] - A[0], B[1] - A[1]) * 0.4), wm = wa + (wb - wa) * 0.62
  const out = [add(add(A, d, -0.06), nr, wa * 0.5), add(A, nr, wa), add(M, nr, wm), add(B, nr, wb), add(B, nr, -wb), add(M, nr, -wm), add(A, nr, -wa), add(add(A, d, -0.06), nr, -wa * 0.5)]
  const dark = [add(A, d, -0.06), add(add(A, d, -0.06), nr, wa * 0.5), add(A, nr, wa), add(M, nr, wm), add(B, nr, wb), B]
  return { out, dark, d, nr }
}

export const icons = {
  rock_p: { svg: (() => {
      const big = [[-0.6, 0.34], [-0.7, -0.1], [-0.42, -0.5], [0.06, -0.62], [0.46, -0.42], [0.6, 0.0], [0.5, 0.34]]
      const mid = [[0.1, 0.52], [0.12, 0.14], [0.4, -0.06], [0.72, 0.1], [0.82, 0.52]], sm = [[-0.8, 0.52], [-0.72, 0.26], [-0.46, 0.18], [-0.26, 0.36], [-0.22, 0.52]]
      return stone("p", big) + poly("s", P([[-0.42, -0.5], [-0.1, -0.22], [0.46, -0.42]]), false) + line(-0.1, -0.22, -0.16, 0.2) + dots("f", [[-0.46, -0.08], [-0.34, 0.14], [0.14, -0.4], [0.3, -0.16], [0.1, -0.06]]) +
        halo(mid) + stone("f", mid) + path("pt", "M0.4 -0.06L0.44 0.22L0.3 0.5M0.44 0.22L0.7 0.3") + halo(sm) + stone("h", sm)
    })() },
  rock_q: { svg: (() => {
      // one rock, no dark face reaching the ground: faces drawn in line, the shade a hatch under the brow, grit as dots
      const B = [[-0.72, 0.46], [-0.8, 0.08], [-0.52, -0.36], [-0.08, -0.56], [0.4, -0.46], [0.76, -0.06], [0.7, 0.46]], K = [0.06, -0.12]
      return poly("h", P([B[2], B[3], B[4], K])) + poly("s", P(B)) + poly("s", P([B[2], K, B[4]]), false) + line(...K, 0.16, 0.46) +
        dots("f", [[-0.5, 0.0], [-0.3, 0.24], [-0.22, -0.1], [-0.56, 0.3], [0.44, 0.1], [0.36, 0.3], [0.56, 0.28], [-0.06, 0.26]]) + path("t", "M0.3 -0.2L0.4 -0.06")
    })() },
  shard_f: { svg: (() => {
      const f1 = [[-0.56, 0.58], [-0.72, 0.02], [-0.42, -0.76], [-0.1, -0.2], [-0.14, 0.52]], f2 = [[0.08, 0.6], [0.1, 0.02], [0.44, -0.52], [0.76, 0.06], [0.58, 0.58]]
      return stone("f", f1) + path("pt", "M-0.52 0.32Q-0.36 0.14 -0.2 0.26M-0.56 0.06Q-0.4 -0.1 -0.2 0.0M-0.5 -0.22Q-0.4 -0.32 -0.26 -0.26") +
        poly("h", P([f2[0], f2[1], f2[2], [0.34, 0.59]])) + poly("s", P(f2)) + line(0.44, -0.52, 0.34, 0.59) + stone("f", [[-0.04, -0.46], [0.1, -0.82], [0.24, -0.5]])
    })() },
  shard_g: { svg: (() => {
      // three flakes struck off, fanned the way they fall
      const fl = (cx, cy, rot, k) => [[0, -0.62], [0.2, -0.1], [0.14, 0.42], [-0.06, 0.5], [-0.2, 0.06]].map(([x, y]) => { const a = rot * Math.PI / 180; return [cx + (x * Math.cos(a) - y * Math.sin(a)) * k, cy + (x * Math.sin(a) + y * Math.cos(a)) * k] })
      const a = fl(-0.44, 0.06, -24, 1.08), b = fl(0.04, 0.0, 4, 1.26), c = fl(0.52, 0.12, 30, 1.0)
      return stone("f", a) + poly("pt", P([a[0], [(a[2][0] + a[3][0]) / 2, (a[2][1] + a[3][1]) / 2]]), false) + stone("p", b) + poly("h", P([b[0], b[1], b[2], [(b[2][0] + b[3][0]) / 2, (b[2][1] + b[3][1]) / 2]])) + poly("s", P(b)) + line(...b[0], (b[2][0] + b[3][0]) / 2, (b[2][1] + b[3][1]) / 2) +
        stone("f", c) + poly("pt", P([c[0], [(c[2][0] + c[3][0]) / 2, (c[2][1] + c[3][1]) / 2]]), false)
    })() },
  crusher_p: { svg: (() => {
      const { out, dark } = pounder([-0.5, -0.64], [0.24, 0.26], 0.14, 0.36)
      return poly("p", P(out)) + poly("f", P(dark)) + poly("s", P(out)) + line(-0.54, -0.69, 0.24, 0.26) + path("pt", "M-0.3 -0.2Q-0.2 -0.22 -0.12 -0.14M-0.2 0.06Q-0.06 0.02 0.04 0.1M-0.06 0.3Q0.06 0.26 0.14 0.32") +
        dots("f", [[0.3, -0.06], [0.42, 0.02], [0.24, -0.2]], 0.03) +
        poly("f", P([[0.5, 0.52], [0.7, 0.44], [0.66, 0.68]])) + poly("f", P([[0.14, 0.66], [0.34, 0.62], [0.26, 0.82]])) + poly("f", P([[0.74, 0.14], [0.9, 0.2], [0.78, 0.34]])) + dots("f", [[0.46, 0.78], [0.84, 0.5], [0.06, 0.5]], 0.035)
    })() },
  crusher_q: { svg: (() => {
      // the same pounder, stood on its face on the stone it is breaking
      const { out, dark } = pounder([0.0, -0.84], [0.0, 0.18], 0.16, 0.4)
      return poly("p", P(out)) + poly("f", P(dark)) + poly("s", P(out)) + line(0, -0.9, 0, 0.18) + path("pt", "M-0.14 -0.4Q-0.06 -0.44 -0.02 -0.36M-0.24 -0.12Q-0.12 -0.18 -0.04 -0.1M-0.3 0.06Q-0.16 0.0 -0.04 0.08") +
        dots("f", [[0.14, -0.1], [0.24, 0.04], [0.1, 0.06]], 0.03) +
        stone("f", [[-0.66, 0.74], [-0.56, 0.42], [-0.22, 0.36], [-0.1, 0.52], [-0.14, 0.74]]) + stone("p", [[0.14, 0.74], [0.1, 0.52], [0.22, 0.36], [0.56, 0.42], [0.66, 0.74]]) +
        poly("f", P([[-0.84, 0.16], [-0.62, 0.1], [-0.7, 0.32]])) + poly("f", P([[0.84, 0.14], [0.64, 0.08], [0.7, 0.3]]))
    })() },
  cliff_d2: { svg: (() => {
      const T = -0.6, face = [[-0.3, T], [-0.12, -0.42], [-0.2, -0.2], [-0.08, 0.02], [-0.16, G]]
      return path("f", `M0.8 ${G}V${T}${face.map(p => "L" + Pt(...p)).join("")}Z`) + poly("s", P([[0.8, T], ...face]), false) +
        path("ps", "M0.14 -0.44L0.16 -0.22L0.08 0.0") + path("ps", "M0.44 -0.46L0.42 -0.28") + path("pt", "M0.3 -0.2L0.34 0.1M0.6 -0.3L0.56 0.02M-0.02 0.0L0.02 0.2") +
        tree(0.56, T, 0.34, 0.13) + ground() + sine("s", -0.76, -0.3, 0.08, 0.045, 1.5, 32) + gull(-0.82, -0.4, 1.0)
    })() },
}
