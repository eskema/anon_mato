import { circle, line, poly, path, n } from "../fv.mjs"
import { P } from "../fv3.mjs"
const dots = (cls, list, r = 0.035) => list.map(([x, y]) => circle(cls, x, y, r)).join("")
const stone = (cls, pts) => poly(cls, P(pts)) + poly("s", P(pts))
const rot = (pts, a, cx = 0, cy = 0, k = 1) => pts.map(([x, y]) => { const r = a * Math.PI / 180; return [cx + (x * Math.cos(r) - y * Math.sin(r)) * k, cy + (x * Math.sin(r) + y * Math.cos(r)) * k] })
// a chunk tipped on a corner: no flat base, three faces meeting at K
const R = [[-0.46, -0.56], [0.16, -0.68], [0.7, -0.26], [0.62, 0.3], [0.2, 0.68], [-0.5, 0.5], [-0.78, -0.04]], K = [0.02, -0.08]
const frag = (cx, cy, a, k, shape = 0) => rot([[[0, -0.34], [0.26, -0.04], [0.14, 0.3], [-0.24, 0.22]], [[-0.04, -0.36], [0.22, -0.16], [0.24, 0.2], [-0.1, 0.34], [-0.26, 0.0]], [[0, -0.3], [0.24, 0.18], [-0.22, 0.24]]][shape], a, cx, cy, k)

export const icons = {
  rock_t: { svg: poly("h", P([R[0], K, R[4], R[5], R[6]])) + poly("f", P([K, R[2], R[3], R[4]])) + poly("s", P(R)) + poly("s", P([R[0], K, R[2]]), false) + line(...K, ...R[4]) +
      dots("f", [[-0.14, -0.44], [0.2, -0.46], [0.08, -0.26], [0.42, -0.3]]) + path("pt", "M0.28 0.08L0.4 0.2L0.34 0.38") },
  rock_u: { svg: poly("f", P([K, R[2], R[3], R[4]])) + poly("s", P(R)) + poly("s", P([R[0], K, R[2]]), false) + line(...K, ...R[4]) +
      dots("f", [[-0.14, -0.44], [0.2, -0.46], [0.08, -0.26], [0.42, -0.3], [-0.48, -0.1], [-0.3, 0.2], [-0.5, 0.26], [-0.16, 0.42], [-0.26, -0.22]]) + path("pt", "M0.28 0.08L0.4 0.2L0.34 0.38") },
  rock_v: { svg: (() => {
      // three stones lying loose, none of them a dome
      const a = rot([[-0.36, -0.3], [0.1, -0.42], [0.42, -0.1], [0.3, 0.3], [-0.2, 0.36], [-0.46, 0.06]], -14, -0.3, -0.12, 1.1), b = rot([[-0.3, -0.24], [0.14, -0.32], [0.36, 0.02], [0.14, 0.3], [-0.28, 0.22]], 22, 0.42, 0.34, 1.0), c = rot([[-0.2, -0.16], [0.12, -0.2], [0.24, 0.06], [0, 0.2], [-0.22, 0.1]], -30, 0.34, -0.5, 0.95)
      return stone("p", a) + poly("s", P([a[0], [-0.28, -0.1], a[2]]), false) + line(-0.28, -0.1, (a[3][0] + a[4][0]) / 2, (a[3][1] + a[4][1]) / 2) + dots("f", [[-0.5, -0.36], [-0.22, -0.4], [-0.56, 0.04], [-0.44, 0.18]]) +
        stone("f", b) + poly("pt", P([b[0], [0.44, 0.34], b[2]]), false) + stone("h", c)
    })() },
  shard_s: { svg: (() => {
      const a = frag(-0.34, -0.1, -20, 1.5, 1), b = frag(0.4, -0.38, 30, 1.05, 0), c = frag(0.38, 0.38, 80, 1.15, 2), d = frag(-0.18, 0.58, 200, 0.8, 2), e = frag(0.02, -0.7, 150, 0.6, 2)
      return stone("f", a) + poly("pt", P([a[0], [-0.34, -0.06], a[2]]), false) + poly("pt", P([[-0.34, -0.06], a[4]]), false) + poly("h", P(b)) + poly("s", P(b)) + stone("f", c) + poly("s", P(d)) + stone("f", e)
    })() },
  shard_t: { svg: (() => {
      // one flake, the way it comes off the core: a bulb at the struck end, ripples, a razor edge
      const F = [[-0.14, -0.78], [0.22, -0.6], [0.5, -0.08], [0.42, 0.5], [0.08, 0.8], [-0.34, 0.5], [-0.5, -0.1]]
      return poly("h", P([F[0], F[1], F[2], F[3], F[4], [0.0, 0.1], [-0.02, -0.4]])) + poly("s", P(F)) + poly("s", P([F[0], [-0.02, -0.4], [0.0, 0.1], F[4]]), false) +
        path("t", "M-0.3 -0.02Q-0.16 -0.1 -0.04 -0.02M-0.3 0.24Q-0.14 0.14 -0.02 0.24") + stone("f", [[-0.78, 0.5], [-0.62, 0.3], [-0.5, 0.62]]) + stone("f", [[0.62, -0.62], [0.82, -0.48], [0.64, -0.36]])
    })() },
  crusher_v: { svg: (() => {
      // v2's drawing, the head a little larger and flake-scarred like the piercer, the chips bolder
      const k = 1.12, H = [[0.18, -0.36], [-0.2, -0.4], [-0.5, -0.3], [-0.72, -0.06], [-0.66, 0.14], [-0.42, 0.34], [0.18, 0.36]].map(([x, y]) => [0.2 + (x - 0.18) * k, y * k])
      const lo = [[0.18, 0], [-0.69, 0], [-0.66, 0.14], [-0.42, 0.34], [0.18, 0.36]].map(([x, y]) => [0.2 + (x - 0.18) * k, y * k]), x = 0.32
      return poly("h", P(H)) + poly("f", P(lo)) + poly("s", P(H)) + line(0.2 - 0.87 * k, 0, 0.2, 0) + path("pt", "M-0.52 0.1Q-0.44 0.2 -0.3 0.22M-0.24 0.08Q-0.14 0.2 0.0 0.22") +
        path("s", `M${x} -0.7L${x} -0.12L${n(x + 0.14)} 0L${x} 0.12L${x} 0.7`) + poly("s", P([[x + 0.14, 0], [x + 0.27, 0.06], [x + 0.38, -0.02]]), false) + line(x, -0.12, x + 0.2, -0.3) + line(x, 0.12, x + 0.18, 0.3) +
        poly("f", P([[0.54, -0.5], [0.74, -0.62], [0.7, -0.4]])) + poly("f", P([[0.58, 0.46], [0.78, 0.42], [0.68, 0.62]]))
    })() },
}
