// kayak candidates (v4 look) — one of these goes into families/build4.mjs as `kayak`
import { circle, poly, path, n } from "../fv.mjs"
import { P, lens, bez, samp, body, taper, add, ellPts, swell } from "../fv3.mjs"

const Pt = p => `${n(p[0])} ${n(p[1])}`
const D = [0.848, -0.53], E = [0.53, 0.848] // the raft's axis, and across it
const at = (u, v) => add(add([0, 0], D, u), E, v) // a point along the hull (u) and across it (v)
const ell = (cls, c, rx, ry, rot) => poly(cls, P(ellPts(c[0], c[1], rx, ry, rot, 0, 360, 48)))
const ROT = (Math.atan2(D[1], D[0]) * 180) / Math.PI
// the hull from above: a long lens, its ends pointed
const hull = (cls, L = 0.84, w = 0.2) => lens(cls, ...at(-L, 0), ...at(L, 0), w)
// a double paddle across the hull at angle a (degrees from the hull's axis): shaft, a blade at each end
const paddle = (a, len = 0.78, c = [0, 0]) => {
  const r = (ROT + a) * Math.PI / 180, d = [Math.cos(r), Math.sin(r)], A = add(c, d, -len), B = add(c, d, len)
  const blade = (p, s) => lens("f", ...add(p, d, s * -0.24), ...add(p, d, s * 0.06), 0.085)
  return taper("p", ...A, ...B, 0.1, 0.1, "none") + path("s", `M${Pt(add(c, d, -len + 0.16))}L${Pt(add(c, d, len - 0.16))}`) + blade(A, -1) + blade(B, 1)
}

export const icons = {
  "kayak, paddle across": { title: "kayak", concept: "the hull from above, a long pointed lens in ink, its cockpit cut in paper, the double paddle laid across it",
    svg: hull("f", 0.86, 0.2) + ell("p", at(-0.12, 0), 0.18, 0.08, ROT) + paddle(76, 0.66, at(0.26, 0)) },
  "kayak, skin on frame": { title: "kayak", concept: "a skin on a frame: the hull in ink with its ribs and keel showing through the skin as fine paper lines, the cockpit cut in paper",
    svg: (() => {
      let o = hull("f", 0.86, 0.22)
      for (const u of [-0.52, -0.3, 0.3, 0.52]) { const w = 0.22 * (1 - (u / 0.86) ** 2) * 0.78; o += path("pt", `M${Pt(at(u, -w))}L${Pt(at(u, w))}`) }
      return o + ell("p", at(0, 0), 0.17, 0.085, ROT) + path("pt", `M${Pt(at(-0.68, 0))}L${Pt(at(-0.2, 0))}M${Pt(at(0.2, 0))}L${Pt(at(0.68, 0))}`)
    })() },
  "kayak, on the water": { title: "kayak", concept: "the boat side-on: a low pointed hull in ink riding a swell, its cockpit rim on top, the paddle held across the sky",
    svg: (() => {
      const top = bez([-0.88, -0.1], [-0.4, 0.04], [0.4, 0.04], [0.88, -0.1]), bot = bez([-0.88, -0.1], [-0.5, 0.36], [0.5, 0.36], [0.88, -0.1])
      const H = P([...samp(top, 40), ...samp(bot, 40).reverse()])
      const r = -34 * Math.PI / 180, d = [Math.cos(r), Math.sin(r)], c = [0.1, -0.44], A = add(c, d, -0.7), B = add(c, d, 0.7)
      const blade = (p, s) => lens("f", ...add(p, d, s * -0.22), ...add(p, d, s * 0.06), 0.08)
      return poly("f", H) + lens("f", -0.2, 0.02, 0.16, 0.02, 0.09) + taper("p", ...A, ...B, 0.1, 0.1, "none") +
        path("s", `M${Pt(add(c, d, -0.56))}L${Pt(add(c, d, 0.56))}`) + blade(A, -1) + blade(B, 1) +
        `<rect class="p" x="-0.72" y="0.42" width="1.44" height="0.3"/>` + swell(-0.66, 0.66, 0.56, 0.05, 2, 0.075)
    })() },
  "kayak, paddler": { title: "kayak", concept: "from above with someone in it: the ink hull, a paper ring of cockpit round the paddler's head, the paddle across",
    svg: hull("f", 0.86, 0.21) + circle("p", ...at(-0.14, 0), 0.17) + circle("f", ...at(-0.14, 0), 0.1) + paddle(82, 0.66, at(0.28, 0)) },
}
// for comparison
export { icons as default }
