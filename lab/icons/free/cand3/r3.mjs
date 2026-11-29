import { circle, line, poly, path, polar, n } from "../fv.mjs"
import { P, g, lens, lensA, tan, samp, body, curve, swell, sine } from "../fv3.mjs"
import { icons as Q2 } from "../families/quarry2.mjs"
const G = 0.3, X = 0.8
const ground = (a = -X, b = X) => line(a, G, b, G)
const Pt = (x, y) => `${n(x)} ${n(y)}`
const spire = (cls, x, b, h, w) => poly(cls, P([[x - w, b], [x, b - h], [x + w, b]]))
const tree = (x, b, h, w) => spire("f", x, b - 0.06, h - 0.06, w) + line(x, b - 0.08, x, b)
const gull = (x, y, s = 1) => path("f", `M${Pt(x, y)}Q${Pt(x + 0.12 * s, y - 0.12 * s)} ${Pt(x + 0.24 * s, y + 0.02 * s)}Q${Pt(x + 0.36 * s, y - 0.12 * s)} ${Pt(x + 0.48 * s, y)}Q${Pt(x + 0.36 * s, y - 0.04 * s)} ${Pt(x + 0.24 * s, y + 0.1 * s)}Q${Pt(x + 0.12 * s, y - 0.04 * s)} ${Pt(x, y)}Z`)
const dots = (cls, list, r = 0.035) => list.map(([x, y]) => circle(cls, x, y, r)).join("")
// the boulder: wider than tall, no single apex, three faces meeting at K
const k = 0.92, sc = ([x, y]) => [x * k - 0.06, y * k + 0.02]
const B = [[-0.74, 0.44], [-0.8, 0.04], [-0.5, -0.38], [-0.04, -0.54], [0.42, -0.44], [0.78, -0.06], [0.7, 0.44]].map(sc), K = sc([0.1, -0.08]), FOOT = sc([0.2, 0.44])
const head = (fx, kk = 1) => {
  const H = [[0, -0.4], [-0.44, -0.47], [-0.84, -0.38], [-1.02, -0.14], [-1.0, 0.16], [-0.82, 0.4], [-0.42, 0.47], [0, 0.4]].map(([x, y]) => [fx + x * kk, y * kk])
  const lo = [[fx, 0.03 * kk], [fx - 1.01 * kk, 0.02 * kk], ...H.slice(4)]
  return poly("p", P(H)) + poly("h", P(H)) + poly("f", P(lo)) + poly("s", P(H)) + line(fx - 1.0 * kk, 0.02 * kk, fx, 0.03 * kk)
}
const lav = () => {
  let s = line(0, 0.84, 0, -0.3)
  for (const [y, L, a] of [[-0.26, 0.27, 52], [-0.44, 0.24, 48], [-0.6, 0.2, 44]]) s += lensA("f", 0, y, L, -90 - a, 0.085) + lensA("f", 0, y, L, -90 + a, 0.085)
  return s + lensA("f", 0, -0.64, 0.24, -90, 0.08)
}
const eelC = t => [-0.82 + 1.56 * t, -0.24 * Math.sin(2 * Math.PI * (t * 1.08 - 0.04)) + 0.04]

export const icons = {
  water_w: { svg: swell(-0.42, 0.42, G - 0.64, -0.06, 1.5, 0.085) + swell(-0.68, 0.68, G - 0.32, 0.07, 2.5, 0.1) + sine("s", -X, X, G, 0.055, 2.5, 80, Math.PI) },
  water_w2: { svg: sine("s", -0.44, 0.44, G - 0.66, 0.06, 1.5, 48, Math.PI) + sine("s", -0.66, 0.66, G - 0.33, 0.065, 2.25, 64) + sine("s", -X, X, G, 0.055, 2.5, 80, Math.PI) + sine("t", 0.2, 0.62, G - 0.5, 0.03, 1, 24) + sine("t", -0.6, -0.2, G - 0.16, 0.03, 1, 24) },
  water_w3: { svg: swell(-0.42, 0.42, G - 0.64, -0.06, 1.5, 0.085) + swell(-0.68, 0.68, G - 0.32, 0.07, 2.5, 0.1) + sine("s", -X, X, G, 0.055, 2.5, 80, Math.PI) + sine("t", 0.36, 0.7, G - 0.56, 0.025, 1, 24) + sine("t", -0.7, -0.4, G - 0.52, 0.025, 1, 24) + sine("t", -0.3, 0.3, G - 0.15, 0.025, 1.5, 24) },
  rock_b: { svg: poly("f", P([K, B[4], B[5], B[6], FOOT])) + poly("s", P(B)) + poly("s", P([B[2], K, B[4]]), false) + line(...K, ...FOOT) +
      dots("f", [[-0.5, 0.02], [-0.3, 0.24], [-0.22, -0.1], [-0.56, 0.3], [-0.06, -0.32], [0.14, -0.38]]) + path("pt", "M0.34 0.02L0.44 0.16L0.38 0.3") +
      poly("f", P([[0.66, 0.5], [0.72, 0.36], [0.86, 0.34], [0.94, 0.5]])) + poly("s", P([[0.66, 0.5], [0.72, 0.36], [0.86, 0.34], [0.94, 0.5]])) },
  rock_c: { svg: poly("h", P([B[2], B[3], B[4], K])) + poly("f", P([K, B[4], B[5], B[6], FOOT])) + poly("s", P(B)) + poly("s", P([B[2], K, B[4]]), false) + line(...K, ...FOOT) +
      dots("f", [[-0.5, 0.02], [-0.3, 0.24], [-0.22, -0.1], [-0.56, 0.3]]) + path("pt", "M0.34 0.02L0.44 0.16L0.38 0.3") +
      poly("f", P([[0.66, 0.5], [0.72, 0.36], [0.86, 0.34], [0.94, 0.5]])) + poly("s", P([[0.66, 0.5], [0.72, 0.36], [0.86, 0.34], [0.94, 0.5]])) },
  shard_b: { svg: (() => {
      const d = 0.24, brk = [[-0.04, -0.54], [0.06, -0.34], [-0.06, -0.16], [0.06, 0.04], [-0.04, 0.24], [0.04, 0.44]].map(sc).map(([x, y]) => [x - 0.08, y])
      const Lp = [B[0], B[1], B[2], ...brk].map(([x, y], i) => [i < 3 ? x - 0.04 : x, y]), Rp = [...brk.slice().reverse().map(([x, y]) => [x + d, y]), [brk[0][0] + d + 0.02, brk[0][1]], B[4], B[5], B[6]].map(([x, y]) => [x + 0.06, y])
      return poly("s", P(Lp)) + dots("f", [[-0.56, 0.04], [-0.38, 0.26], [-0.32, -0.1], [-0.62, 0.32]]) + poly("f", P(Rp)) + poly("s", P(Rp)) + path("pt", "M0.5 0.04L0.6 0.18L0.54 0.32") +
        poly("f", P([[0.0, -0.62], [0.12, -0.84], [0.22, -0.6]])) + poly("f", P([[0.02, 0.5], [0.08, 0.36], [0.2, 0.5]]))
    })() },
  crusher_v2: Q2.crusher,
  crusher_h: { svg: (() => { const x = 0.36
      return head(0.26, 0.9) + path("s", `M${x} -0.7L${x} -0.12L${n(x + 0.14)} 0L${x} 0.12L${x} 0.7`) + poly("s", P([[x + 0.14, 0], [x + 0.28, 0.07], [x + 0.4, -0.03]]), false) + line(x, -0.12, x + 0.22, -0.32) + line(x, 0.12, x + 0.2, 0.32) +
        poly("f", P([[0.56, -0.5], [0.78, -0.62], [0.74, -0.38]])) + poly("f", P([[0.58, 0.48], [0.8, 0.44], [0.7, 0.66]])) })() },
  crusher_g: { svg: (() => {
      const c = [0.3, 0.02], R = [0.56, 0.24, 0.46, 0.22, 0.6, 0.24, 0.48, 0.22, 0.56, 0.24, 0.44, 0.22, 0.5, 0.24], st = R.map((r, i) => polar(...c, r, -96 + i * (192 / (R.length - 1))))
      return poly("p", P([[0.1, -0.5], ...st, [0.1, 0.5]])) + poly("s", P([[0.14, -0.46], ...st, [0.14, 0.46]]), false) + head(0.22, 0.9) })() },
  crusher_i: { svg: (() => {
      // the head alone, big, blunt end down on a split stone
      return g("rotate(-90) translate(0.2 0)", head(0.42, 0.86)) + poly("s", P([[-0.7, 0.86], [-0.62, 0.5], [-0.14, 0.44], [-0.04, 0.6], [-0.1, 0.86]])) + poly("f", P([[0.1, 0.86], [0.04, 0.6], [0.14, 0.44], [0.62, 0.5], [0.7, 0.86]])) + poly("s", P([[0.1, 0.86], [0.04, 0.6], [0.14, 0.44], [0.62, 0.5], [0.7, 0.86]])) +
        poly("f", P([[-0.84, 0.2], [-0.62, 0.12], [-0.7, 0.34]])) + poly("f", P([[0.84, 0.16], [0.64, 0.1], [0.7, 0.32]])) })() },
  herbs_c: { svg: lav() + lensA("f", 0, 0.54, 0.56, -150, 0.12) + line(-0.08, 0.49, -0.38, 0.32, "pt") + lensA("s", 0, 0.54, 0.56, -30, 0.12) + lensA("s", 0, 0.18, 0.42, -144, 0.1) + lensA("f", 0, 0.18, 0.42, -36, 0.1) + line(0.07, 0.13, 0.26, 0.0, "pt") },
  herbs_d: { svg: (() => {
      // a sprig the way the herb is usually drawn: a curved stem, leaves in pairs, the flower spike only at the tip
      const C = t => [-0.3 + 0.62 * t + 0.16 * Math.sin(Math.PI * t), 0.82 - 1.5 * t]
      let s = curve("s", C, 40, 0, 0.86)
      for (const [t, L, tone] of [[0.14, 0.44, 0], [0.34, 0.4, 1], [0.54, 0.34, 0], [0.72, 0.26, 1]]) {
        const [x, y] = C(t), [dx, dy] = tan(C, t), a = Math.atan2(dy, dx) * 180 / Math.PI
        s += lensA(tone ? "s" : "f", x, y, L, a - 52, 0.1 * (L / 0.44)) + lensA(tone ? "f" : "s", x, y, L, a + 52, 0.1 * (L / 0.44))
      }
      const [x, y] = C(0.86), [dx, dy] = tan(C, 0.86), a = Math.atan2(dy, dx) * 180 / Math.PI
      return s + lensA("f", x, y, 0.3, a, 0.09)
    })() },
  cliff_g: { svg: (() => {
      const T = -0.6, face = [[-0.3, T], [-0.12, -0.42], [-0.2, -0.2], [-0.08, 0.02], [-0.16, G]]
      return path("f", `M0.8 ${G}V${T}${face.map(p => "L" + Pt(...p)).join("")}Z`) + poly("s", P([[0.8, T], ...face]), false) +
        path("ps", "M0.34 -0.6L0.26 -0.34L0.1 -0.12") + path("pt", "M0.6 -0.6L0.56 -0.4M-0.02 -0.26L0.14 -0.24M0.0 0.04L0.2 0.08M0.4 -0.1L0.36 0.12") +
        ground() + sine("s", -0.78, -0.26, 0.06, 0.05, 1.5, 32) + sine("s", -0.7, -0.34, -0.14, 0.04, 1, 24) + gull(-0.84, -0.5, 1.05)
    })() },
  cliff_h: { svg: (() => {
      // a headland: the ground climbs to the lip and stops
      const face = [[-0.28, -0.62], [-0.1, -0.44], [-0.18, -0.2], [-0.06, 0.02], [-0.14, G]]
      return path("f", `M0.8 ${G}L0.8 -0.02L${face.map(p => Pt(...p)).join("L")}Z`) + poly("s", P([[0.8, -0.02], ...face]), false) +
        path("ps", "M0.24 -0.34L0.18 -0.12L0.04 0.06") + path("pt", "M0.52 -0.12L0.46 0.1M0.0 -0.3L0.14 -0.28") +
        ground() + sine("s", -0.78, -0.26, 0.06, 0.05, 1.5, 32) + sine("s", -0.7, -0.34, -0.14, 0.04, 1, 24) + gull(-0.84, -0.5, 1.05)
    })() },
  eel_b: { svg: (() => {
      const C = eelC, W = 0.17, r = W * 0.5
      const w = t => (t > 0.9 ? W - (t - 0.9) * (W - 0.085) / 0.1 : W * Math.min(1, Math.pow(Math.max(t, 0.001) / 0.5, 0.6)))
      const [px, py] = C(0.8), [dx, dy] = tan(C, 0.8), wp = w(0.8)
      const [ex, ey] = C(0.94), [edx, edy] = tan(C, 0.94), [mx, my] = C(1)
      // dark back, pale belly: the countershading of a fish, which a worm does not have
      return body("f", C, w, 200) + circle("f", mx, my, r) + curve("ps", t => { const [x, y] = C(t), [tx, ty] = tan(C, t), o = w(t) * 0.42; return [x - ty * o, y + tx * o] }, 80, 0.2, 0.9) +
        lens("f", px - dy * (wp - 0.02), py + dx * (wp - 0.02), px - dy * (wp + 0.22) - dx * 0.14, py + dx * (wp + 0.22) - dy * 0.14, 0.07) +
        circle("p", ex + edy * 0.07, ey - edx * 0.07, 0.045)
    })() },
  eel_c: { svg: (() => {
      // longer and slimmer, a full S, with a ragged fin along the back
      const C = t => [-0.8 + 1.56 * t, -0.3 * Math.sin(2 * Math.PI * (t * 1.3 - 0.06)) + 0.02], W = 0.14, r = W * 0.6
      const w = t => (t > 0.88 ? W + (t - 0.88) * 0.3 : W * Math.min(1, Math.pow(Math.max(t, 0.001) / 0.5, 0.6)))
      const fin = t => { const [x, y] = C(t), [tx, ty] = tan(C, t), o = w(t) + 0.1 * Math.sin(Math.PI * Math.min(1, t / 0.7)); return [x + ty * o, y - tx * o] }
      const [px, py] = C(0.8), [dx, dy] = tan(C, 0.8), wp = w(0.8)
      const [ex, ey] = C(0.95), [edx, edy] = tan(C, 0.95), [mx, my] = C(1)
      return poly("f", P([...samp(fin, 60, 0.02, 0.72), ...samp(C, 30, 0.72, 0.02)])) + body("f", C, w, 200) + circle("f", mx, my, r + 0.03) +
        lens("f", px - dy * (wp - 0.02), py + dx * (wp - 0.02), px - dy * (wp + 0.22) - dx * 0.14, py + dx * (wp + 0.22) - dy * 0.14, 0.07) +
        circle("p", ex + edy * 0.06, ey - edx * 0.06, 0.045) + curve("pt", t => { const [x, y] = C(t), [tx, ty] = tan(C, t), o = w(t) * 0.98; return [x + ty * o, y - tx * o] }, 60, 0.08, 0.7)
    })() },
}
