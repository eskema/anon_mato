import { circle, line, arc, poly, path, polar, n } from "../fv.mjs"
import { P, g, lens, egg, body, bez, samp, curve, tan, taper, thru, add, rotv, glint } from "../fv3.mjs"
import { grain } from "../fv4.mjs"
export const family = "forage4"

// v4 = new drawings, none taken from v1 or v2, in the manner of the ones that
// were liked there: ONE whole thing filling the frame, a heavy outline, big
// areas of solid against paper (hatch where a third tone helps), a detail or
// two cut into the ink, and a view that shows what the thing is.
const star = (cls, x, y, R, rot = -90, k = 0.45) => poly(cls, [...Array(10)].map((_, i) => polar(x, y, i % 2 ? R * k : R, rot + i * 36)))
const eggD = (w, t, b) => `M${n(-w / 2)} 0A${n(w / 2)} ${n(t)} 0 0 1 ${n(w / 2)} 0A${n(w / 2)} ${n(b)} 0 0 1 ${n(-w / 2)} 0Z`
const dots = (cls, list) => list.map(([x, y, r]) => circle(cls, x, y, r)).join("")

const Pt = p => `${n(p[0])} ${n(p[1])}`
// a path's coordinates scaled by k and moved by (tx, ty): the shape changes size, the pen keeps its width
const mapD = (d, k, tx = 0, ty = 0) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${n(k * x + tx)} ${n(k * y + ty)}`)
// a hazelnut hanging point-down from (cx, cy), and the ragged husk it sits in
const nutD = (cx, cy, r) => `M${n(cx - r)} ${n(cy)}C${n(cx - r)} ${n(cy + 0.9 * r)} ${n(cx - 0.3 * r)} ${n(cy + 1.25 * r)} ${n(cx)} ${n(cy + 1.32 * r)}C${n(cx + 0.3 * r)} ${n(cy + 1.25 * r)} ${n(cx + r)} ${n(cy + 0.9 * r)} ${n(cx + r)} ${n(cy)}A${n(r)} ${n(r)} 0 0 0 ${n(cx - r)} ${n(cy)}Z`
const husk = (cx, cy, r) => P([[-1.12, -0.5], [-1.1, 0.16], [-0.7, -0.22], [-0.36, 0.36], [0, -0.16], [0.36, 0.36], [0.7, -0.22], [1.1, 0.16], [1.12, -0.5], [0.6, -1.22], [0, -1.42], [-0.6, -1.22]].map(([x, y]) => [cx + x * r, cy + y * r]))
// a heap: its foot from (x0, yb) to (x1, yb), its top at (cx, yt) — and the half-tone down its right side
const heapD = (x0, x1, yb, cx, yt) =>
  `M${Pt([x0, yb])}C${Pt([x0 + (cx - x0) * 0.3, yb - (yb - yt) * 0.35])} ${Pt([cx - (cx - x0) * 0.35, yt])} ${Pt([cx, yt])}` +
  `C${Pt([cx + (x1 - cx) * 0.35, yt])} ${Pt([x1 - (x1 - cx) * 0.3, yb - (yb - yt) * 0.35])} ${Pt([x1, yb])}Q${Pt([cx, yb + 0.12])} ${Pt([x0, yb])}Z`
const heapShadeD = (x1, yb, cx, yt) =>
  `M${Pt([cx, yt])}C${Pt([cx + (x1 - cx) * 0.35, yt])} ${Pt([x1 - (x1 - cx) * 0.3, yb - (yb - yt) * 0.35])} ${Pt([x1, yb])}` +
  `Q${Pt([cx + (x1 - cx) * 0.5, yb + 0.09])} ${Pt([cx + 0.1, yb + 0.06])}C${Pt([cx + 0.2, yb - 0.3])} ${Pt([cx + 0.16, yt + 0.2])} ${Pt([cx, yt])}Z`
const wavy = (cx, cy, rx, ry, rot, k, ax, ay, m = 96) => { const r = rot * Math.PI / 180; return P([...Array(m)].map((_, i) => { const a = (i / m) * 2 * Math.PI, x = rx * Math.cos(a) * (1 + ax * Math.sin(k * a)), y = ry * Math.sin(a) * (1 + ay * Math.sin(k * a)); return [cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)] })) }

export const icons = {
  berries: { title: "berries", concept: "three blueberries on their twig, one in each tone, each wearing its crown",
    svg: path("s", "M-0.1 -0.86Q0 -0.7 0 -0.5") + path("s", "M0 -0.5Q-0.38 -0.5 -0.43 -0.3") + path("s", "M0 -0.5Q0.38 -0.5 0.43 -0.34") +
      lens("f", 0.05, -0.62, 0.66, -0.84, 0.11) + path("pt", "M0.16 -0.66L0.54 -0.8") +
      circle("f", -0.43, 0, 0.36) + arc("pt", -0.43, 0, 0.23, 185, 250) + star("p", -0.52, 0.13, 0.12, -100) +
      circle("h", 0.43, -0.04, 0.31) + circle("s", 0.43, -0.04, 0.31) + star("f", 0.52, 0.09, 0.12, -80) +
      circle("p", 0, 0.47, 0.43) + circle("s", 0, 0.47, 0.31) + star("f", 0, 0.6, 0.13) },
  eggs: { title: "eggs", concept: "a gull's egg, speckled, its shadowed side in ink, and the feather left beside it",
    svg: (() => {
      const E = eggD(1.06, 0.74, 0.54)
      const quill = bez([0.08, 0.86], [0.3, 0.76], [0.62, 0.56], [0.86, 0.3])
      return body("f", quill, t => (t < 0.12 ? 0.03 : 0.03 + 0.14 * Math.sin(Math.PI * Math.pow((t - 0.12) / 0.88, 0.7)))) + curve("pt", quill, 30, 0.18, 0.9) +
        g("translate(-0.14 -0.06) rotate(14)", path("f", E) + g("translate(0.06 -0.07) scale(0.8)", path("p", E)) + path("s", E) +
          dots("f", [[0.1, -0.42, 0.06], [0.28, -0.2, 0.075], [-0.04, -0.2, 0.05], [0.16, 0.02, 0.085], [-0.14, 0.02, 0.045], [0.32, 0.1, 0.04], [0.02, 0.2, 0.05]]) +
          dots("p", [[-0.36, 0.2, 0.04], [-0.2, 0.4, 0.045], [-0.43, -0.02, 0.035], [0.02, 0.46, 0.035]]))
    })() },
  fish: { title: "fish", concept: "one plump fish in profile: head and back in ink, belly bare, every fin spread",
    svg: (() => {
      const back = bez([-0.8, 0.06], [-0.6, -0.34], [0, -0.46], [0.44, -0.06])
      const belly = bez([-0.8, 0.06], [-0.5, 0.4], [0.1, 0.44], [0.44, -0.06])
      const mid = bez([-0.8, 0.06], [-0.4, -0.06], [0.1, -0.1], [0.44, -0.06])
      const T = 0.3, gt = back(T), gb = belly(T)
      const gill = bez(gt, [gt[0] + 0.17, gt[1] + 0.12], [gb[0] + 0.15, gb[1] - 0.14], gb)
      const BODY = P([...samp(back, 40), ...samp(belly, 40).reverse()])
      const TAIL = P([[0.36, -0.12], [0.84, -0.46], [0.7, -0.03], [0.86, 0.4], [0.36, 0.02]])
      return g("translate(-0.03 0.02) rotate(-8)",
        path("f", "M-0.3 -0.3Q-0.14 -0.66 0.04 -0.66Q0.06 -0.44 0.26 -0.24Z") + path("pt", "M-0.12 -0.36L-0.04 -0.56M0.04 -0.34L0.06 -0.5") +
        poly("f", TAIL) + poly("s", TAIL) + path("pt", "M0.5 -0.14L0.7 -0.3M0.5 0.06L0.72 0.24") +
        path("f", "M-0.3 0.3L-0.16 0.56L-0.03 0.3Z") + path("f", "M0.1 0.22L0.26 0.42L0.31 0.1Z") +
        poly("p", BODY) + poly("f", P([...samp(back, 30, T, 1), ...samp(mid, 30, T, 1).reverse()])) +
        poly("f", P([...samp(back, 16, 0, T), ...samp(gill, 16), ...samp(belly, 16, 0, T).reverse()])) + poly("s", BODY) +
        curve("ps", gill, 16, 0.14, 0.6) + circle("p", -0.57, -0.03, 0.085) + circle("f", -0.57, -0.03, 0.035) + path("ps", "M-0.8 0.06L-0.69 0.1") +
        path("pt", "M-0.24 -0.26Q-0.14 -0.2 -0.2 -0.1M-0.06 -0.3Q0.04 -0.23 -0.02 -0.12M0.12 -0.26Q0.2 -0.2 0.15 -0.11"))
    })() },
  hare: { title: "hare", concept: "sat up and listening: the long ears, the folded haunch, the white scut",
    svg: (() => {
      const BODY = "M0.2 -0.22C-0.2 -0.38 -0.72 -0.12 -0.68 0.36C-0.66 0.58 -0.5 0.68 -0.32 0.68L0.06 0.68C0.24 0.56 0.34 0.28 0.4 0C0.4 -0.1 0.32 -0.2 0.2 -0.22Z"
      const HEAD = "M0.1 -0.4C0.12 -0.66 0.44 -0.72 0.6 -0.54C0.72 -0.46 0.8 -0.36 0.78 -0.26C0.76 -0.17 0.58 -0.11 0.44 -0.13C0.26 -0.13 0.1 -0.22 0.1 -0.4Z"
      return lens("f", 0.22, -0.56, -0.2, -0.84, 0.1) + lens("f", 0.36, -0.6, 0.18, -0.95, 0.105) + path("pt", "M0.32 -0.64L0.22 -0.86") +
        circle("p", -0.7, 0.44, 0.13) + circle("s", -0.7, 0.44, 0.13) +
        path("f", BODY) + path("f", HEAD) + taper("f", 0.3, 0.08, 0.45, 0.62, 0.11, 0.07) + taper("f", 0.45, 0.635, 0.56, 0.635, 0.06, 0.06) +
        taper("f", -0.24, 0.63, 0.3, 0.63, 0.075, 0.075) +
        path("ps", "M-0.08 0.6C0.14 0.4 0.04 0.08 -0.24 0.06") + circle("p", 0.5, -0.42, 0.075) + circle("f", 0.51, -0.42, 0.03)
    })() },
  plants: { title: "plants", concept: "a green pulled up whole: three broad leaves, one in each tone, and the bit of root",
    svg: (() => {
      const mid = "M0.02 0.34C-0.36 0.12 -0.32 -0.5 0.06 -0.86C0.44 -0.5 0.4 0.12 0.02 0.34Z"
      const left = "M-0.02 0.38C-0.16 -0.06 -0.56 -0.3 -0.84 -0.1C-0.74 0.2 -0.34 0.44 -0.02 0.38Z"
      const right = "M0.06 0.38C0.2 0.02 0.52 -0.18 0.82 -0.06C0.7 0.22 0.36 0.44 0.06 0.38Z"
      return path("h", left) + path("s", left) + path("t", "M-0.1 0.3Q-0.4 0 -0.72 -0.08") +
        path("p", right) + path("s", right) + path("t", "M0.14 0.3Q0.42 0.04 0.7 -0.04") +
        path("ps", mid) + path("f", mid) + path("pt", "M0.03 0.2L0.06 -0.7M0.04 -0.02L-0.14 -0.2M0.045 -0.2L0.22 -0.38M0.05 -0.38L-0.08 -0.5") +
        path("s", "M0.02 0.36L0.02 0.52M0.02 0.52L-0.2 0.76M0.02 0.52L0.04 0.82M0.02 0.52L0.24 0.74")
    })() },
  nuts: { title: "nuts", concept: "a pair of hazelnuts hanging in their ragged husks, one nut in ink, one husk in ink",
    svg: (() => {
      const r = 0.32, a = [-0.42, 0.16], b = [0.42, 0.24]
      return path("s", "M-0.42 -0.28Q-0.34 -0.52 0 -0.58Q0.34 -0.52 0.42 -0.2M0 -0.58L0.06 -0.84") +
        path("f", nutD(...a, r)) + path("s", nutD(...a, r)) + arc("pt", a[0], a[1] + 0.34 * r, 0.6 * r, 100, 165) +
        poly("p", husk(...a, r)) + poly("s", husk(...a, r)) + path("t", `M${n(a[0])} ${n(a[1] - 1.1 * r)}L${n(a[0] - 0.36 * r)} ${n(a[1] + 0.02 * r)}M${n(a[0])} ${n(a[1] - 1.1 * r)}L${n(a[0] + 0.36 * r)} ${n(a[1] + 0.02 * r)}`) +
        path("p", nutD(...b, r)) + path("h", nutD(...b, r)) + path("s", nutD(...b, r)) +
        poly("f", husk(...b, r)) + poly("s", husk(...b, r)) + path("pt", `M${n(b[0])} ${n(b[1] - 1.1 * r)}L${n(b[0] - 0.36 * r)} ${n(b[1] + 0.02 * r)}M${n(b[0])} ${n(b[1] - 1.1 * r)}L${n(b[0] + 0.36 * r)} ${n(b[1] + 0.02 * r)}`)
    })() },
  oysters: { title: "oysters", concept: "one prised open: the frilled lower shell in ink, the meat in half-tone, the lid lifted behind",
    svg: (() => {
      const RIM = wavy(0, 0.26, 0.68, 0.3, 0, 9, 0.04, 0.08), LID = wavy(-0.04, -0.3, 0.62, 0.46, -14, 9, 0.035, 0.045)
      return poly("p", LID) + poly("s", LID) + path("t", "M-0.4 -0.36Q-0.14 -0.66 0.26 -0.58M-0.24 -0.26Q-0.06 -0.44 0.2 -0.4") +
        path("f", "M-0.68 0.26C-0.66 0.6 -0.34 0.82 0.04 0.82C0.4 0.82 0.68 0.58 0.68 0.26Z") + path("pt", "M-0.52 0.56Q-0.2 0.72 0.1 0.7M0.26 0.72Q0.44 0.66 0.56 0.52") +
        poly("p", RIM) + poly("s", RIM) +
        `<ellipse class="h" cx="0" cy="0.28" rx="0.42" ry="0.16"/><ellipse class="s" cx="0" cy="0.28" rx="0.42" ry="0.16"/>` + circle("f", 0.14, 0.3, 0.07) + path("pt", "M-0.26 0.22Q-0.16 0.16 -0.04 0.17")
    })() },
  eel: { title: "eel", concept: "one eel in a double bend: the long fin in half-tone down its back, a pale line down its belly",
    svg: (() => {
      const c = thru([[0.66, -0.4], [0.3, -0.62], [-0.3, -0.56], [-0.62, -0.16], [-0.3, 0.16], [0.26, 0.16], [0.58, 0.48], [0.2, 0.74], [-0.3, 0.66]])
      const w = t => (t < 0.55 ? 0.12 : 0.12 - 0.085 * Math.pow((t - 0.55) / 0.45, 1.2))
      const env = t => (t < 0.2 ? 0 : t < 0.3 ? (t - 0.2) / 0.1 : t < 0.9 ? 1 : 1 - 0.6 * (t - 0.9) / 0.1)
      const off = (t, d) => { const [x, y] = c(t), [dx, dy] = tan(c, t); return [x - dy * d, y + dx * d] }
      const fin = t => off(t, w(t) + 0.085 * env(t))
      const pf = t => off(t, -w(t))
      return poly("h", P([...samp(fin, 120, 0.2, 1), ...samp(c, 120, 0.2, 1).reverse()])) + curve("t", fin, 120, 0.2, 1) +
        lens("f", ...off(0.09, -0.08), ...off(0.15, -0.3), 0.06) +
        body("f", c, w) + circle("f", ...c(0), 0.12) + curve("pt", t => off(t, -0.05), 90, 0.07, 0.72) +
        circle("p", ...off(0.015, 0.04), 0.04) + path("pt", `M${Pt(off(0, -0.02).map((v, i) => v + (i ? 0 : 0.12)))}L${Pt(off(0.03, -0.045))}`)
    })() },
  herbs: { title: "herbs", concept: "one leafy sprig: its leaves in pairs up the stem, by turns in ink, half-tone and outline",
    svg: (() => {
      const stem = bez([-0.52, 0.82], [-0.22, 0.34], [0.06, -0.14], [0.36, -0.62])
      const leaf = (cls, t, sg, len) => { const p = stem(t), q = add(p, rotv(tan(stem, t), sg * 58), len); return lens(cls, ...p, ...q, len * 0.34) }
      const vein = (t, sg, len) => { const p = stem(t), d = rotv(tan(stem, t), sg * 58); return `M${Pt(add(p, d, len * 0.22))}L${Pt(add(p, d, len * 0.78))}` }
      let o = ""
      ;[[0.3, 0.5], [0.54, 0.44], [0.76, 0.36]].forEach(([t, len], i) => {
        o += leaf("f", t, -1, len) + path("pt", vein(t, -1, len))
        o += i % 2 ? leaf("p", t, 1, len) + leaf("s", t, 1, len) + path("t", vein(t, 1, len)) : leaf("h", t, 1, len) + leaf("s", t, 1, len)
      })
      const tip = stem(0.94), end = add(stem(1), tan(stem, 1), 0.2)
      return o + curve("s", stem, 40) + lens("f", ...tip, ...end, 0.1) + path("pt", `M${Pt(stem(1))}L${Pt(add(stem(1), tan(stem, 1), 0.13))}`)
    })() },
  fruit: { title: "fruit", concept: "a pear whole in ink, and an apple cut to its core leaning on it",
    svg: (() => {
      const PEAR = "M-0.2 -0.56C-0.36 -0.56 -0.4 -0.38 -0.42 -0.2C-0.46 0.02 -0.68 0.12 -0.68 0.4C-0.68 0.64 -0.48 0.78 -0.24 0.78C0 0.78 0.2 0.64 0.2 0.4C0.2 0.12 0 0.02 -0.02 -0.2C-0.04 -0.38 -0.06 -0.56 -0.2 -0.56Z"
      const HALF = "M0 -0.3C-0.1 -0.44 -0.46 -0.42 -0.46 -0.04C-0.46 0.26 -0.26 0.46 -0.08 0.44Q0 0.42 0 0.4Q0 0.42 0.08 0.44C0.26 0.46 0.46 0.26 0.46 -0.04C0.46 -0.42 0.1 -0.44 0 -0.3Z"
      const K = 0.93, q = ([x, y]) => [K * x - 0.09, K * y], m = d => mapD(d, K, -0.09, 0), [ax, ay] = q([0.36, 0.34]), h = d => mapD(d, K, ax, ay)
      return path("s", m("M-0.2 -0.52Q-0.2 -0.7 -0.1 -0.84")) + lens("f", ...q([-0.17, -0.64]), ...q([0.32, -0.8]), 0.105) + path("pt", m("M-0.08 -0.68L0.24 -0.78")) +
        path("f", m(PEAR)) + path("pt", m("M-0.55 0.34Q-0.56 0.14 -0.44 0.02")) +
        path("p", mapD(HALF, K * 1.26, ax, ay)) + path("s", h(HALF)) + path("s", h("M0 -0.3L0.03 -0.46")) +
        path("t", h("M0 -0.2C-0.2 -0.1 -0.2 0.22 0 0.32C0.2 0.22 0.2 -0.1 0 -0.2")) + egg("f", ax - 0.08, ay + 0.065, 0.075, 0.12, 0.05, -20) + egg("f", ax + 0.08, ay + 0.065, 0.075, 0.12, 0.05, 20)
    })() },
  roots: { title: "roots", concept: "one fat root pulled whole: all ink, nicked across in paper, a fan of three leaves at its crown",
    svg: (() => {
      const c = bez([-0.27, -0.29], [0.01, -0.07], [0.35, 0.33], [0.57, 0.61]), W = 0.34
      const w = t => (t < 0.12 ? W * Math.sqrt(1 - ((0.12 - t) / 0.12) ** 2) : 0.025 + (W - 0.025) * Math.pow(1 - (t - 0.12) / 0.88, 0.8))
      const off = (t, d) => { const [x, y] = c(t), [dx, dy] = tan(c, t); return [x - dy * d, y + dx * d] }
      const nick = (t, sg) => `M${Pt(off(t, sg * w(t) * 1.1))}Q${Pt(off(t + 0.025, sg * w(t) * 0.6))} ${Pt(off(t + 0.015, sg * w(t) * 0.12))}`
      const [cx, cy] = c(0), rib = (a, r0, r1) => `M${polar(cx, cy, r0, a).join(" ")}L${polar(cx, cy, r1, a).join(" ")}`
      const blade = (a, r1, h) => lens("ps", ...polar(cx, cy, 0.04, a), ...polar(cx, cy, r1, a), h) + lens("f", ...polar(cx, cy, 0.04, a), ...polar(cx, cy, r1, a), h)
      return blade(-194, 0.44, 0.1) + blade(-90, 0.44, 0.1) + blade(-142, 0.46, 0.11) + path("pt", rib(-194, 0.16, 0.34) + rib(-90, 0.16, 0.34) + rib(-142, 0.16, 0.36)) +
        body("f", c, w, 120) + path("pt", [[0.26, 1], [0.4, -1], [0.54, 1], [0.68, -1]].map(([t, sg]) => nick(t, sg)).join("")) +
        path("t", `M${Pt(c(0.95))}Q0.65 0.7 0.68 0.58`)
    })() },
  crabs: { title: "crabs", concept: "seen from above with both claws up and open: a broad shell, pointed legs, eyes on stalks",
    svg: (() => {
      const m = sg => ([x, y]) => [x * sg, y]
      const C = (sg, q) => "C" + q.map(p => Pt(m(sg)(p))).join(" ")
      const claw = sg => path("f", `M${Pt(m(sg)([0.48, -0.2]))}` + C(sg, [[0.8, -0.14], [0.9, -0.5], [0.44, -0.78]]) + C(sg, [[0.5, -0.66], [0.48, -0.52], [0.44, -0.44]]) +
        C(sg, [[0.36, -0.46], [0.28, -0.56], [0.18, -0.58]]) + C(sg, [[0.28, -0.44], [0.36, -0.3], [0.48, -0.2]]) + "Z") + taper("f", 0.36 * sg, 0.02, 0.56 * sg, -0.26, 0.085, 0.085)
      const leg = (sg, q) => body("f", bez(...q.map(m(sg))), t => 0.006 + 0.062 * Math.pow(1 - t, 0.8), 40)
      const LEGS = [[[0.4, 0.1], [0.6, -0.06], [0.8, -0.04], [0.86, 0.16]], [[0.42, 0.24], [0.64, 0.16], [0.8, 0.2], [0.76, 0.42]], [[0.34, 0.38], [0.52, 0.38], [0.66, 0.5], [0.56, 0.68]]]
      const front = bez([-0.52, 0.14], [-0.54, -0.04], [-0.36, -0.14], [-0.16, -0.12])
      const ticks = sg => [0.3, 0.55, 0.8].map(t => { const p = front(t), [dx, dy] = tan(front, t), nn = [-dy, dx], k = nn[1] > 0 ? 1 : -1; return `M${Pt(m(sg)(add(p, nn, -0.02 * k)))}L${Pt(m(sg)(add(p, nn, 0.09 * k)))}` }).join("")
      return [1, -1].map(sg => LEGS.map(q => leg(sg, q)).join("") + claw(sg)).join("") +
        path("f", "M-0.52 0.14C-0.54 -0.04 -0.36 -0.14 -0.16 -0.12Q0 -0.08 0.16 -0.12C0.36 -0.14 0.54 -0.04 0.52 0.14C0.5 0.38 0.28 0.54 0 0.54C-0.28 0.54 -0.5 0.38 -0.52 0.14Z") +
        path("pt", ticks(1) + ticks(-1)) + path("pt", "M-0.27 0.22Q-0.14 0.07 0 0.18Q0.14 0.07 0.27 0.22") +
        path("s", "M-0.1 -0.1L-0.11 -0.3M0.1 -0.1L0.11 -0.3") + circle("f", -0.11, -0.33, 0.07) + circle("f", 0.11, -0.33, 0.07)
    })() },
  wood: { title: "wood", concept: "a felled log, its cut face toward you bare to the ring, the heart and one crack; bark in half-tone, in ink where it lies in shade, a branch stub left on",
    svg: (() => {
      const d = [0.819, 0.574], e = [-0.574, 0.819], c = [0.32, 0.24], L = 0.76, R = 0.5, rm = 0.39, b = add(c, d, -L), v0 = 0.42
      const at = (o, u, v) => add(add(o, d, u), e, v)
      const far = (a0, a1) => samp(t => { const a = (a0 + (a1 - a0) * t) * Math.PI / 180; return at(b, -rm * Math.cos(a), R * Math.sin(a)) }, 24)
      const ell = (o, k) => P(samp(t => at(o, rm * k * Math.cos(t * 2 * Math.PI), R * k * Math.sin(t * 2 * Math.PI)), 48))
      const a0 = Math.asin(v0) * 180 / Math.PI, h = at(c, -0.03, 0.04)
      const dash = (u1, u2, v) => `M${Pt(at(b, u1, v * R))}L${Pt(at(b, u2, v * R))}`
      const s0 = at(b, 0.32, -R * 0.8), s1 = at(b, 0.32, -R - 0.21)
      return taper("f", ...s0, ...s1, 0.1, 0.085, "none") +
        poly("p", P([at(c, 0, -R), ...far(-90, 90), at(c, 0, R)])) + poly("h", P([at(c, 0, -R), ...far(-90, a0), at(c, 0, v0 * R)])) + poly("f", P([at(c, 0, v0 * R), ...far(a0, 90), at(c, 0, R)])) +
        poly("s", P([at(c, 0, -R), ...far(-90, 90), at(c, 0, R)]), false) + path("pt", dash(-0.16, 0.1, 0.7) + dash(0.2, 0.34, 0.7)) +
        poly("p", ell(c, 1)) + poly("s", ell(c, 1)) + poly("s", ell(h, 0.54)) + circle("f", ...h, 0.07) + path("t", `M${Pt(at(c, rm * 0.62, -R * 0.74))}L${Pt(at(c, rm * 0.5, -R * 0.52))}L${Pt(at(c, rm * 0.5, -R * 0.4))}`)
    })() },
  branches: { title: "branches", concept: "one forked bough, thick where it broke off and thin at the tips, a last leaf hanging from it",
    svg: (() => {
      const main = thru([[-0.6, 0.64], [-0.1, 0.2], [0.14, -0.3], [0.54, -0.64]]), wm = t => 0.135 - 0.085 * t
      const limb = bez([-0.12, 0.22], [0.14, 0.16], [0.36, 0.12], [0.62, -0.04]), wl = t => 0.085 - 0.045 * t
      const twig = bez([0.13, -0.28], [0.06, -0.46], [-0.04, -0.6], [-0.16, -0.74]), wt = t => 0.07 - 0.035 * t
      const p = limb(0.66), q = add(p, [0.57, 0.82], 0.36)
      return body("f", limb, wl, 40) + circle("f", ...limb(1), wl(1)) + body("f", twig, wt, 40) + circle("f", ...twig(1), wt(1)) +
        body("f", main, wm, 90) + circle("f", ...main(1), wm(1)) +
        lens("f", ...p, ...q, 0.11) + path("pt", `M${Pt(add(p, [0.57, 0.82], 0.12))}L${Pt(add(p, [0.57, 0.82], 0.28))}`)
    })() },
  kelp: { title: "kelp", concept: "broad ruffled blades swaying up from one stalk, a float at the foot of each: one blade in ink, one in half-tone, one bare",
    svg: (() => {
      const A = thru([[-0.03, 0.42], [-0.26, 0.12], [-0.2, -0.26], [-0.34, -0.58], [-0.14, -0.84]])
      const B = thru([[0.07, 0.44], [0.3, 0.2], [0.26, -0.14], [0.5, -0.42], [0.56, -0.62]])
      const C = thru([[-0.08, 0.5], [-0.42, 0.4], [-0.58, 0.14], [-0.64, -0.14]])
      // a blade's two half-widths: pointed at its foot, round at its tip, ruffled along both edges
      const blade = (hw, k, ph, pad = 0) => t => { const e = Math.sqrt(Math.min(1, t / 0.12)) * Math.sqrt(Math.min(1, (1 - t) / 0.1)); return [hw * e * (1 + 0.2 * Math.sin(ph + k * t)) + pad, hw * e * (1 + 0.2 * Math.sin(ph + 2.4 + k * t)) + pad] }
      const wA = blade(0.19, 26, 0), wB = blade(0.14, 22, 1), wC = blade(0.1, 16, 2)
      return body("p", C, wC) + body("s", C, wC) + body("p", B, blade(0.14, 22, 1, 0.05)) + body("h", B, wB) + body("s", B, wB) +
        body("p", A, blade(0.19, 26, 0, 0.05)) + body("f", A, wA) + curve("pt", A, 60, 0.14, 0.86) +
        taper("f", 0.02, 0.66, 0.02, 0.48, 0.05, 0.04) + [[-0.24, 0.74], [-0.12, 0.83], [0.03, 0.86], [0.18, 0.82], [0.3, 0.72]].map(([x, y]) => taper("f", 0.02, 0.64, x, y, 0.045, 0.03)).join("") +
        [[-0.1, 0.4, 0.1], [0.15, 0.42, 0.09], [-0.2, 0.52, 0.07]].map(([x, y, r]) => circle("p", x, y, r) + circle("s", x, y, r)).join("")
    })() },
  rock: { title: "rock", concept: "a lump of stone, heavy and square: its top bare, one side in half-tone, one in shadow with a crack started in it",
    svg: (() => {
      const OUT = [[-0.24, -0.7], [0.26, -0.66], [0.64, -0.3], [0.74, 0.24], [0.5, 0.62], [-0.28, 0.68], [-0.7, 0.4], [-0.74, -0.08], [-0.52, -0.46]], K = [0.08, -0.14], F = [-0.04, 0.66]
      return poly("p", P(OUT)) + poly("h", P([OUT[8], K, F, OUT[5], OUT[6], OUT[7]])) + poly("f", P([K, OUT[2], OUT[3], OUT[4], F])) +
        path("ps", "M0.44 -0.14L0.36 0.1L0.48 0.28L0.42 0.5M0.36 0.1L0.22 0.2") + poly("s", P(OUT)) + poly("s", P([OUT[8], K, OUT[2]]), false) + poly("s", P([K, F]), false) +
        path("t", "M-0.74 -0.08L-0.34 0.12L-0.4 0.5M0.08 -0.14L0.02 -0.68")
    })() },
  metal: { title: "metal", concept: "a dark lump of ore, a seam of bright metal running through it, and a glint where it catches the light",
    svg: (() => {
      const OUT = [[-0.4, -0.5], [-0.1, -0.66], [0.2, -0.56], [0.4, -0.36], [0.68, -0.02], [0.6, 0.4], [0.32, 0.68], [-0.36, 0.7], [-0.72, 0.38], [-0.68, -0.1]]
      const SEAM = [[-0.56, -0.12], [-0.3, -0.3], [-0.08, -0.1], [0.14, -0.22], [0.44, 0.16], [0.5, 0.42], [0.36, 0.5], [0.24, 0.24], [0.04, 0.12], [-0.12, 0.2], [-0.38, -0.02], [-0.56, 0.08]]
      return poly("f", P(OUT)) + poly("s", P(OUT)) + poly("p", P(SEAM)) + path("t", "M-0.3 -0.3L-0.38 -0.02M-0.08 -0.1L-0.12 0.2M0.14 -0.22L0.04 0.12M0.44 0.16L0.24 0.24") +
        poly("p", P([[0.2, -0.4], [0.34, -0.34], [0.3, -0.22], [0.18, -0.28]])) + poly("p", P([[-0.44, 0.34], [-0.3, 0.3], [-0.26, 0.44], [-0.4, 0.5]])) + glint(0.6, -0.6, 0.19)
    })() },
  salt: { title: "salt", concept: "a heap of salt, white, its shaded side in half-tone, grains like little cubes on it and tumbled at its foot",
    svg: (() => {
      const [x0, x1, yb, cx, yt] = [-0.8, 0.8, 0.5, 0, -0.5]
      return path("h", heapShadeD(x1, yb, cx, yt)) + path("s", heapD(x0, x1, yb, cx, yt)) +
        grain("f", -0.34, 0.06, 0.07, 15) + grain("f", -0.12, 0.3, 0.06, -20) + grain("f", -0.5, 0.36, 0.06, 30) + grain("f", -0.1, -0.16, 0.055, 5) +
        grain("p", 0.3, 0.1, 0.1, 25) + grain("f", 0.3, 0.1, 0.06, 25) + grain("p", 0.46, 0.38, 0.09, -10) + grain("f", 0.46, 0.38, 0.055, -10) +
        grain("f", -0.78, 0.72, 0.07, 20) + grain("f", 0.72, 0.74, 0.08, -15) + grain("f", 0.42, 0.78, 0.05, 40) + grain("f", -0.44, 0.78, 0.05, -30)
    })() },
}
