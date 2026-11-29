import { circle, line, arc, poly, path, polar, n } from "../fv.mjs"
import { P, g, lens, tan, samp, body, thru, lensPoly, ellArc, unit, add, rotv, taper, laid, glint } from "../fv3.mjs"

// a leaping fish: two-arc body N→X, a forked tail of two lens lobes, and its ripple
const leap = (N, X, { back = 0.3, belly = 0.26, ripple, fork = 36, tl = 0.4, lb = 0.08, eye = 0.05, gill = "pt", through = true, drops = [] } = {}) => {
  const d = unit(N, X), nn = [-d[1], d[0]], mid = [(N[0] + X[0]) / 2, (N[1] + X[1]) / 2]
  const L = lensPoly(N, X, add(mid, nn, back), add(mid, nn, -belly))
  const base = add(X, d, -0.1)
  const lob = s => { const tip = add(X, rotv(d, s * fork), tl); return lens("f", ...(s > 0 ? [base, tip] : [tip, base]).flat(), lb) }
  const pedu = poly("f", P([add(base, nn, 0.08), add(X, d, 0.05), add(base, nn, -0.08)]))
  const [cx, cy, rx, ry] = ripple
  const e = add(add(N, d, 0.22), nn, 0.07), gp = add(N, d, 0.04), ga = Math.atan2(d[1], d[0]) * 180 / Math.PI
  const fish = poly("f", P(L)) + pedu + lob(1) + lob(-1) + circle("p", ...e, eye) + arc(gill, ...gp, 0.36, ga - 38, ga + 38)
  return through
    ? ellArc("s", cx, cy, rx, ry, 0, 195, 345) + fish + ellArc("ps", cx, cy, rx, ry, 0, 25, 155) + ellArc("s", cx, cy, rx, ry, 0, 15, 165)
    : `<ellipse class="s" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>` + fish + drops.map(([x, y, r]) => circle("f", x, y, r)).join("")
}
const S = [[-0.76, 0.42], [-0.62, -0.06], [-0.28, -0.48], [0.06, -0.58], [0.38, -0.32], [0.76, 0.04], [0.72, 0.42]]
const V = [0.04, -0.21], F = [0.12, 0.42]
const eel = (W, gap, eye) => {
  const C = t => [-0.82 + 1.56 * t, -0.24 * Math.sin(2 * Math.PI * (t * 1.08 - 0.04)) + 0.04], r = W * 0.43
  const w = t => (t > 0.9 ? W - (t - 0.9) * (W - 0.07) / 0.1 : W * Math.min(1, Math.pow(Math.max(t, 0.001) / 0.5, 0.6)))
  const off = s => t => { const [x, y] = C(t), [dx, dy] = tan(C, t), d = s * (w(t) + gap * Math.min(1, Math.min(t, 0.999) / 0.04)); return [x - dy * d, y + dx * d] }
  const tip = C(0), [tdx, tdy] = tan(C, 0.0005)
  const fin = [...samp(off(1), 60, 0.62, 0.002), [tip[0] - tdx * gap, tip[1] - tdy * gap], ...samp(off(-1), 60, 0.002, 0.45)]
  const [px, py] = C(0.8), [dx, dy] = tan(C, 0.8), wp = w(0.8)
  const [ex, ey] = C(0.93), [edx, edy] = tan(C, 0.93), [mx, my] = C(1), [mdx, mdy] = tan(C, 1)
  return poly("t", P(fin), false) + body("f", C, w, 200) + circle("f", mx, my, r) +
    lens("f", px - dy * (wp - 0.02), py + dx * (wp - 0.02), px - dy * (wp + 0.2) - dx * 0.12, py + dx * (wp + 0.2) - dy * 0.12, 0.06) +
    circle("p", ex + edy * 0.06, ey - edx * 0.06, eye) + line(mx + mdx * r - mdy * 0.015, my + mdy * r + mdx * 0.015, mx + mdx * (r - 0.08) - mdy * 0.03, my + mdy * (r - 0.08) + mdx * 0.03, "pt")
}
// the crusher's head: a blunt cobble lying on its side, flat face to the right (x = fx)
const head = (fx, sc = 1) => {
  const H = [[fx, -0.4], [fx - 0.42, -0.47], [fx - 0.86, -0.4], [fx - 1.16, -0.2], [fx - 1.24, 0.04], [fx - 1.1, 0.28], [fx - 0.8, 0.42], [fx - 0.4, 0.47], [fx, 0.4]].map(([x, y]) => [fx + (x - fx) * sc, y * sc])
  const lo = [[fx, 0.03 * sc], [fx - 1.24 * sc, 0.04 * sc], ...H.slice(5)]
  return { H, draw: poly("h", P(H)) + poly("f", P(lo)) + poly("s", P(H)) + line(fx - 1.2 * sc, 0.035 * sc, fx, 0.03 * sc) }
}

export const icons = {
  fish_a: { svg: () => leap([0.72, -0.66], [-0.14, 0.1], { back: 0.31, belly: 0.27, ripple: [-0.22, 0.6, 0.46, 0.13], tl: 0.46, lb: 0.1, eye: 0.06, gill: "ps" }) },
  fish_b: { svg: () => leap([0.72, -0.74], [-0.16, 0.0], { back: 0.31, belly: 0.27, ripple: [-0.2, 0.66, 0.46, 0.12], tl: 0.44, lb: 0.1, eye: 0.06, gill: "ps", through: false, drops: [[-0.5, 0.28, 0.05], [0.12, 0.34, 0.045]] }) },
  hare_a: { svg: () => {
      const B = lensPoly([-0.6, 0.1], [0.36, -0.02], [-0.12, -0.3], [-0.1, 0.26])
      return poly("f", P(B)) + circle("f", -0.36, 0.06, 0.24) + circle("f", 0.46, -0.08, 0.19) + poly("f", P([[0.56, -0.04], [0.84, 0.08], [0.52, 0.12]])) +
        lens("f", 0.4, -0.2, -0.16, -0.62, 0.1) + lens("s", 0.52, -0.24, 0.1, -0.76, 0.085) + line(0.3, -0.3, -0.04, -0.52, "pt") +
        taper("f", -0.44, 0.16, -0.88, 0.38, 0.13, 0.05) + taper("f", 0.24, 0.1, 0.74, 0.42, 0.075, 0.045) +
        circle("f", -0.66, -0.1, 0.1) + circle("p", 0.52, -0.12, 0.04)
    } },
  hare_b: { svg: () => {
      // gathered mid-bound: back arched, hind legs swung forward under the body, forelegs reaching
      const B = lensPoly([-0.52, 0.16], [0.3, -0.14], [-0.2, -0.36], [-0.04, 0.2])
      return poly("f", P(B)) + circle("f", -0.34, 0.08, 0.27) + circle("f", 0.42, -0.2, 0.19) + poly("f", P([[0.52, -0.18], [0.8, -0.06], [0.48, 0.0]])) +
        lens("f", 0.36, -0.32, -0.12, -0.78, 0.1) + lens("s", 0.48, -0.36, 0.2, -0.86, 0.085) +
        taper("f", -0.3, 0.22, 0.14, 0.56, 0.13, 0.05) + taper("f", 0.18, 0.0, 0.7, 0.34, 0.075, 0.045) +
        circle("f", -0.64, -0.06, 0.1) + circle("p", 0.48, -0.24, 0.04)
    } },
  eel_a: { svg: () => eel(0.17, 0.07, 0.042) },
  metal_a: { svg: () => {
      const c = [-0.1, 0.12], C = [0.95, 0.72, 1.0, 0.8, 0.98, 0.74, 0.9, 0.7].map((k, i) => polar(...c, 0.64 * k, -100 + i * 45))
      return poly("f", P(C)) + poly("s", P(C)) + path("ps", `M${c.join(" ")}L${P([C[0]])[0].join(" ")}M${c.join(" ")}L${P([C[3]])[0].join(" ")}M${c.join(" ")}L${P([C[5]])[0].join(" ")}`) +
        line(-0.5, 0.06, -0.3, -0.24, "pt") + glint(0.6, -0.58, 0.24) + glint(0.28, -0.78, 0.09)
    } },
  metal_b: { svg: () => poly("p", P(S)) + poly("s", P(S)) + poly("t", P([S[2], V, S[4]]), false) + line(...V, ...F, "t") +
      poly("f", P([[-0.5, 0.2], [-0.38, -0.08], [-0.16, -0.02], [-0.22, 0.24]])) + poly("f", P([[0.24, -0.04], [0.5, -0.02], [0.56, 0.22], [0.3, 0.26]])) + poly("f", P([[-0.12, -0.42], [0.08, -0.46], [0.14, -0.32], [-0.06, -0.28]])) +
      glint(0.62, -0.6, 0.22) },
  cord_a: { svg: () => {
      const c = [0.1, -0.16], r = 0.54
      return circle("p", ...c, r) + ellArc("s", ...c, r * 0.97, r * 0.4, -32, 0, 180) + ellArc("s", ...c, r * 0.97, r * 0.5, 50, 0, 180) +
        ellArc("t", ...c, r * 0.97, r * 0.76, -32, 0, 180) + ellArc("t", ...c, r * 0.97, r * 0.06, -32, 0, 180) + ellArc("t", ...c, r * 0.97, r * 0.14, 50, 0, 180) +
        circle("s", ...c, r) + path("s", `M-0.28 0.22C-0.52 0.32 -0.8 0.44 -0.66 0.6C-0.56 0.72 -0.1 0.66 0.46 0.66`)
    } },
  rope_a: { svg: () => {
      const c = [-0.08, -0.1], R = 0.46, W = 0.16
      const ring = t => polar(...c, R, 40 + 360 * t), tail = thru([[0.16, 0.3], [0.4, 0.5], [0.62, 0.6], [0.8, 0.56]])
      return laid(tail, W * 0.95, { per: 0.2, a: 0.1 }) + body("p", ring, () => W + 0.07, 120) + laid(ring, W, { per: 0.2, caps: false })
    } },
  rope_b: { svg: () => {
      const c = [-0.08, -0.1], R = 0.46, W = 0.16
      const ring = t => polar(...c, R, 40 + 360 * t), tail = thru([[0.16, 0.3], [0.4, 0.5], [0.62, 0.6], [0.8, 0.56]])
      return laid(tail, W * 0.95, { per: 0.24, cut: "ps", a: 0.1 }) + body("p", ring, () => W + 0.07, 120) + laid(ring, W, { per: 0.24, cut: "ps", caps: false })
    } },
  rope_c: { svg: () => {
      const f = thru([[-0.7, 0.6], [-0.4, 0.42], [0.0, 0.2], [0.38, -0.06], [0.52, -0.42], [0.26, -0.68], [-0.1, -0.56], [-0.14, -0.22], [0.2, 0.14], [0.58, 0.58]].map(([x, y]) => [x * 0.9 + 0.04, y * 0.9 + 0.04])), W = 0.15
      return laid(t => f(t * 0.5), W, { cut: "ps", per: 0.22 }) + body("p", f, () => W + 0.08, 60, 0.62, 0.86) + laid(t => f(0.5 + t * 0.5), W, { cut: "ps", per: 0.22 })
    } },
  shard_a: { svg: () => {
      const brk = [[-0.06, -0.56], [0.0, -0.38], [-0.1, -0.2], [0.0, -0.01], [-0.1, 0.2], [-0.02, 0.42]], d = 0.22
      const Lp = [S[0], S[1], S[2], ...brk], Rp = [[brk[0][0] + d, brk[0][1]], S[4], S[5], S[6], ...brk.slice().reverse().map(([x, y]) => [x + d, y])]
      return poly("h", P(Lp)) + poly("s", P(Lp)) + poly("f", P(Rp)) + poly("s", P(Rp)) + poly("f", P([[0.0, -0.66], [0.1, -0.86], [0.2, -0.64]]))
    } },
  piercer_a: { svg: () => {
      const R = [[0, -0.88], [0.24, -0.28], [0.34, 0.2], [0.2, 0.34], [0.33, 0.5], [0.22, 0.7], [0, 0.76]], L = R.map(([x, y]) => [-x, y])
      return poly("f", P(R)) + poly("h", P(L)) + poly("s", P([...R, ...L.slice(1, -1).reverse()])) + line(0, -0.88, 0, 0.76) +
        path("pt", "M0.2 -0.4Q0.08 -0.34 0.03 -0.2M0.27 -0.08Q0.14 -0.02 0.03 0.1M0.3 0.2Q0.16 0.2 0.05 0.32")
    } },
  crusher_a: { svg: () => { const h = head(0.62); return g("rotate(-10)", h.draw + path("ps", "M-0.02 0.44Q-0.1 0.24 -0.08 0.05") + path("pt", "M-0.06 -0.44Q-0.12 -0.2 -0.08 0.0") +
      [[0.5, 0.14], [0.42, 0.26], [0.52, 0.3], [0.36, 0.12]].map(([x, y]) => circle("p", x, y, 0.035)).join("")) } },
  crusher_b: { svg: () => { const h = head(0.36, 0.8); return g("rotate(90) translate(-0.2 0)", h.draw) +
      path("p", "M-0.74 0.5L-0.5 0.34H0.5L0.74 0.5V0.82H-0.74Z") + path("h", "M-0.7 0.52L-0.48 0.38H0.48L0.7 0.52V0.8H-0.7Z") + path("s", "M-0.7 0.52L-0.48 0.38H0.48L0.7 0.52V0.8H-0.7Z") +
      path("s", "M0 0.38L-0.08 0.54L0.06 0.62L0 0.8") + poly("f", P([[-0.62, 0.04], [-0.8, 0.14], [-0.64, 0.22]])) + poly("f", P([[0.62, 0.0], [0.82, 0.08], [0.66, 0.2]])) } },
  crusher_c: { svg: () => { const h = head(0.34, 0.8); return h.draw + path("s", `M0.44 -0.7L0.44 -0.12L0.58 0L0.44 0.12L0.44 0.7`) + poly("s", P([[0.58, 0], [0.7, 0.06], [0.8, -0.02]]), false) +
      poly("f", P([[0.62, -0.5], [0.8, -0.6], [0.76, -0.4]])) + poly("f", P([[0.64, 0.44], [0.82, 0.4], [0.74, 0.58]])) } },
  fish_c: { svg: () => leap([0.7, -0.74], [-0.2, -0.06], { back: 0.31, belly: 0.27, ripple: [-0.22, 0.68, 0.48, 0.12], tl: 0.46, lb: 0.1, eye: 0.06, gill: "ps", through: false }) },
  rope_d: { svg: () => {
      const c = [-0.1, -0.12], R = 0.45, W = 0.17
      const ring = t => polar(...c, R, 40 + 360 * t), tail = thru([[0.12, 0.3], [0.36, 0.5], [0.6, 0.62], [0.82, 0.6]])
      const [ex, ey] = tail(0.84), [dx, dy] = tan(tail, 0.84)
      return laid(tail, W * 0.92, { per: 0.2, a: 0.1, b: 0.8 }) + circle("f", ...tail(1), W * 0.92) + body("f", tail, () => W * 0.92, 20, 0.86, 1) +
        body("p", ring, () => W + 0.07, 120) + laid(ring, W, { per: 0.2, caps: false })
    } },
  crusher_d: { svg: () => { const h = head(0.32, 0.86); return h.draw + path("s", `M0.44 -0.74L0.44 -0.14L0.58 0L0.44 0.14L0.44 0.74`) + poly("s", P([[0.58, 0], [0.7, 0.07], [0.82, -0.02]]), false) +
      poly("f", P([[0.6, -0.56], [0.84, -0.66], [0.78, -0.4]])) + poly("f", P([[0.62, 0.44], [0.86, 0.4], [0.74, 0.64]])) } },
  crusher_e: { svg: () => { const h = head(0.3, 0.86); return h.draw +
      path("p", "M0.42 -0.76H0.7V-0.1L0.6 -0.02L0.7 0.08V0.76H0.42Z") + path("h", "M0.44 -0.74H0.68V-0.12L0.56 -0.02L0.68 0.1V0.74H0.44Z") + path("s", "M0.44 -0.74H0.68V-0.12L0.56 -0.02L0.68 0.1V0.74H0.44Z") + line(0.44, -0.02, 0.56, -0.02) +
      poly("f", P([[0.76, -0.2], [0.94, -0.3], [0.9, -0.08]])) + poly("f", P([[0.78, 0.16], [0.96, 0.14], [0.88, 0.34]])) } },
  crusher_f: { svg: () => { const h = head(0.3, 0.9); return g("rotate(90) translate(-0.42 0)", h.draw + [[0.22, 0.16], [0.14, 0.3], [0.22, 0.3], [0.1, 0.14]].map(([x, y]) => circle("p", x, y, 0.035)).join("")) +
      line(0, 0.5, 0, 0.76) + line(-0.3, 0.46, -0.48, 0.68) + line(0.3, 0.46, 0.48, 0.68) } },

  rope_e: { svg: () => {
      // a coil tied off: the end wrapped once round the coil, then left out
      const c = [-0.04, -0.08], R = 0.5, W = 0.17, ring = t => polar(...c, R, 50 + 360 * t)
      const [wx, wy] = polar(...c, R, 50), ax = polar(0, 0, 1, 50)
      const end = t => [wx + ax[0] * (0.1 + 0.34 * t), wy + ax[1] * (0.1 + 0.34 * t)]
      return laid(end, W * 0.8, { per: 0.18 }) + laid(ring, W, { per: 0.2, caps: false }) +
        g(`rotate(50 ${n(wx)} ${n(wy)})`, `<rect class="p" x="${n(wx - 0.3)}" y="${n(wy - 0.15)}" width="0.6" height="0.3" rx="0.14"/><rect class="f" x="${n(wx - 0.25)}" y="${n(wy - 0.1)}" width="0.5" height="0.2" rx="0.1"/>` + line(wx - 0.14, wy, wx + 0.14, wy, "pt"))
    } },
  rope_f: { svg: () => {
      // a coil lying down, seen at an angle: two turns stacked, the end run out along the ground
      const W = 0.13, top = t => { const a = 2 * Math.PI * t + 0.6; return [-0.04 + 0.58 * Math.cos(a), -0.22 + 0.27 * Math.sin(a)] }
      const low = dy => t => { const a = Math.PI * (0.0 + 1.0 * t); return [-0.04 + 0.58 * Math.cos(a), -0.22 + dy + 0.27 * Math.sin(a)] }
      const tail = thru([[0.3, 0.42], [0.5, 0.56], [0.68, 0.6], [0.84, 0.56]])
      return laid(tail, W, { per: 0.18, a: 0.05 }) + laid(low(0.44), W, { per: 0.19 }) + body("p", low(0.22), () => W + 0.06, 60) + laid(low(0.22), W, { per: 0.19 }) + body("p", top, () => W + 0.06, 120) + laid(top, W, { per: 0.19, caps: false })
    } },
  rope_g: { svg: () => {
      // a hank: long loops gathered and bound round the middle
      const W = 0.11, loop = (x, y0, y1) => thru([[x - 0.02, 0], [x, y0 * 0.5], [x * 0.9, y0 * 0.86], [0, y0], [-x * 0.9, y0 * 0.86], [-x, y0 * 0.5], [-x + 0.02, 0], [-x, y1 * 0.5], [-x * 0.9, y1 * 0.86], [0, y1], [x * 0.9, y1 * 0.86], [x, y1 * 0.5], [x - 0.02, 0]])
      return laid(loop(0.34, -0.8, 0.8), W, { per: 0.19, caps: false }) +
        `<rect class="p" x="-0.5" y="-0.24" width="1" height="0.48" rx="0.1"/>` + [-0.14, 0, 0.14].map(y => line(-0.36, y, 0.36, y)).join("")
    } },

  rope_h: { svg: () => {
      const W = 0.14, o = { per: 0.25, sl: 0.2 }, top = t => { const a = 2 * Math.PI * t + 0.6; return [-0.06 + 0.6 * Math.cos(a), -0.26 + 0.28 * Math.sin(a)] }
      const low = dy => t => { const a = Math.PI * t; return [-0.06 + 0.6 * Math.cos(a), -0.26 + dy + 0.28 * Math.sin(a)] }
      const tail = thru([[0.26, 0.5], [0.5, 0.62], [0.7, 0.64], [0.86, 0.58]])
      return laid(tail, W, { ...o, a: 0.05 }) + laid(low(0.5), W, o) + body("p", low(0.25), () => W + 0.06, 60) + laid(low(0.25), W, o) + body("p", top, () => W + 0.06, 120) + laid(top, W, { ...o, caps: false })
    } },
  rope_i: { svg: () => {
      const W = 0.15, o = { per: 0.3, sl: 0.2, cut: "pt" }, top = t => { const a = 2 * Math.PI * t + 0.6; return [-0.06 + 0.6 * Math.cos(a), -0.2 + 0.3 * Math.sin(a)] }
      const low = dy => t => { const a = Math.PI * t; return [-0.06 + 0.6 * Math.cos(a), -0.2 + dy + 0.3 * Math.sin(a)] }
      const tail = thru([[0.3, 0.36], [0.52, 0.5], [0.7, 0.54], [0.86, 0.48]])
      return laid(tail, W, { ...o, a: 0.05 }) + laid(low(0.3), W, o) + body("p", top, () => W + 0.07, 120) + laid(top, W, { ...o, caps: false })
    } },

}
