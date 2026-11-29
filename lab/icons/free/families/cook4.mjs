import { circle, line, arc, poly, path, polar, n } from "../fv.mjs"
import { P, g, lens, egg, body, bez, samp, curve, tan, thru, unit, add, rotv, taper, drop } from "../fv3.mjs"
import { flame } from "./build4.mjs"
import { LINE, WHOLE, ASIDE, driedFish, driedHaunch, driedFruit, driedBerries, pinch } from "../fv4.mjs"
import { icons as forage } from "./forage4.mjs"
export const family = "cook4"

const Pt = p => `${n(p[0])} ${n(p[1])}`

const star = (cls, x, y, R, rot = -90, k = 0.45) => poly(cls, [...Array(10)].map((_, i) => polar(x, y, i % 2 ? R * k : R, rot + i * 36)))

// THE SKEWER'S FRAME. A cooked food lies along the skewer and is drawn in a
// frame of its own — x up the skewer toward its tip, y across it toward the
// flame — which SK sets on the skewer: points go through it, so nothing scales.
const aff = (tx, ty, deg, k = 1) => { const r = deg * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r); return ([x, y]) => [tx + k * (x * c - y * sn), ty + k * (x * sn + y * c)] }
const SK = aff(-0.06, 0, -46)
const pl = (cls, list, closed = true) => poly(cls, P(list.map(SK)), closed)
const ln = (cls, ...segs) => path(cls, segs.map(seg => seg.map((q, i) => (i ? "L" : "M") + Pt(SK(q))).join("")).join(""))
const dot = (cls, x, y, r) => circle(cls, ...SK([x, y]), r)
const leaf = (cls, a, b, h, h2 = h) => lens(cls, ...SK(a), ...SK(b), h, h2)
const oval = (cx, cy, rx, ry, k = 40) => [...Array(k)].map((_, i) => { const a = (i / k) * 2 * Math.PI; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] })
// an egg lying across the skewer at (cx, cy): rx along it, ry across, narrower toward the flame
const eggPts = (cx, cy, rx, ry, k = 40) => [...Array(k)].map((_, i) => { const a = (i / k) * 2 * Math.PI; return [cx + rx * Math.cos(a) * (1 - 0.14 * Math.sin(a)), cy + ry * Math.sin(a)] })
// a hazelnut hanging point-down from (cx, cy), and the ragged husk it sits in (as the forage nuts wear them)
const nutD = (cx, cy, r) => `M${n(cx - r)} ${n(cy)}C${n(cx - r)} ${n(cy + 0.9 * r)} ${n(cx - 0.3 * r)} ${n(cy + 1.25 * r)} ${n(cx)} ${n(cy + 1.32 * r)}C${n(cx + 0.3 * r)} ${n(cy + 1.25 * r)} ${n(cx + r)} ${n(cy + 0.9 * r)} ${n(cx + r)} ${n(cy)}A${n(r)} ${n(r)} 0 0 0 ${n(cx - r)} ${n(cy)}Z`
const huskPts = (cx, cy, r) => P([[-1.12, -0.5], [-1.1, 0.16], [-0.7, -0.22], [-0.36, 0.36], [0, -0.16], [0.36, 0.36], [0.7, -0.22], [1.1, 0.16], [1.12, -0.5], [0.6, -1.22], [0, -1.42], [-0.6, -1.22]].map(([x, y]) => [cx + x * r, cy + y * r]))
// the skewer, from the hand to x = `to` along it, and the flame under it
const skewer = (to = 0.72) => taper("f", ...SK([-1.06, 0]), ...SK([to, 0]), 0.055, 0.03)
const FIRE = flame("f", 0.5, 0.84, 0.56) + flame("p", 0.505, 0.8, 0.24)

export const icons = {
  "cooked fish": { title: "cooked fish", concept: "the fish on its skewer over the flame, scored by the fire",
    svg: (() => {
      const c = thru([[-0.5, 0.42], [-0.22, 0.28], [0.06, -0.14], [0.42, -0.5]])
      const w = t => 0.07 + 0.19 * Math.pow(Math.sin(Math.PI * Math.pow(t, 1.3)), 0.6)
      const N = t => { const [dx, dy] = tan(c, t); return [-dy, dx] }
      const T0 = tan(c, 0), N0 = N(0), root = c(0)
      const tail = P([add(root, N0, 0.06), add(add(root, T0, -0.36), N0, 0.3), add(root, T0, -0.15), add(add(root, T0, -0.36), N0, -0.3), add(root, N0, -0.06)])
      const slash = t => { const p = c(t), nn = N(t), tt = tan(c, t), k = w(t) * 0.7; return `M${Pt(add(add(p, nn, k), tt, 0.05))}L${Pt(add(add(p, nn, -k), tt, -0.05))}` }
      const fin = (t, sg, h) => { const p = c(t), nn = N(t), tt = tan(c, t), k = w(t) - 0.02; return poly("f", P([add(add(p, nn, sg * k), tt, 0.14), add(add(p, nn, sg * (k + h)), tt, -0.08), add(add(p, nn, sg * k), tt, -0.14)])) }
      return taper("f", -0.8, 0.76, 0.1, -0.17, 0.055, 0.045) + poly("f", tail) + poly("s", tail) + fin(0.5, 1, 0.16) + fin(0.55, -1, 0.14) +
        body("f", c, w) + circle("f", ...c(1), 0.07) + path("ps", [0.3, 0.5, 0.7].map(slash).join("")) + circle("p", ...add(c(0.88), N(0.88), -0.03), 0.05) +
        flame("f", 0.5, 0.84, 0.56) + flame("p", 0.505, 0.8, 0.24)
    })() },
  "hunter's stew": { title: "hunter's stew", concept: "the pot, banded like fired clay, a bone and a sprig standing in it, steam coming off",
    svg: (() => {
      const POT = "M-0.5 -0.16C-0.52 -0.06 -0.5 -0.04 -0.52 0C-0.78 0.16 -0.74 0.58 -0.36 0.72L0.36 0.72C0.74 0.58 0.78 0.16 0.52 0C0.5 -0.04 0.52 -0.06 0.5 -0.16Z"
      const RIM = "M-0.52 -0.18A0.52 0.13 0 1 1 0.52 -0.18A0.52 0.13 0 1 1 -0.52 -0.18Z"
      const zig = [...Array(9)].map((_, i) => { const x = -0.56 + i * 0.14; return [x, (i % 2 ? 0.2 : 0.34) + 0.06 * (1 - (x / 0.6) ** 2)] })
      return path("f", POT) + poly("ps", P(zig), false) + [-0.28, -0.14, 0, 0.14, 0.28].map(x => circle("p", x, 0.56 + 0.03 * (1 - (x / 0.3) ** 2), 0.035)).join("") +
        path("p", RIM) + path("h", RIM) + path("s", RIM) +
        taper("f", 0.12, -0.2, 0.42, -0.58, 0.055, 0.055) + circle("f", 0.36, -0.68, 0.09) + circle("f", 0.53, -0.57, 0.09) +
        path("s", "M-0.22 -0.2Q-0.24 -0.4 -0.34 -0.56") + lens("f", -0.25, -0.34, -0.5, -0.36, 0.07) + lens("f", -0.3, -0.48, -0.12, -0.6, 0.06) +
        path("s", "M-0.02 -0.4C-0.14 -0.52 0.1 -0.62 -0.02 -0.8")
    })() },
  "cooked hare": { title: "cooked hare", concept: "a haunch on the skewer over the flame, scored like the fish, its bone end bare",
    svg: taper("f", -0.8, 0.76, -0.2, 0.14, 0.055, 0.045) + path("s", "M0.2 -0.28L0.48 -0.57") +
      drop("f", -0.2, 0.14, 0.33, 0.36, -0.44) + path("ps", "M-0.41 0.06Q-0.3 0.2 -0.13 0.35M-0.23 -0.13Q-0.1 0.02 0.05 0.16") + arc("pt", -0.2, 0.14, 0.23, 200, 250) +
      [[0.44, -0.68], [0.6, -0.55]].map(([x, y]) => circle("p", x, y, 0.085) + circle("s", x, y, 0.085)).join("") +
      flame("f", 0.5, 0.84, 0.56) + flame("p", 0.505, 0.8, 0.24) },
  "fruit salad": { title: "fruit salad", concept: "a bowl heaped with it: half an apple cut to its core, berries with their crowns",
    svg: `<ellipse class="p" cx="0" cy="0.08" rx="0.7" ry="0.16"/><ellipse class="s" cx="0" cy="0.08" rx="0.7" ry="0.16"/>` +
      path("p", "M-0.56 0.1A0.33 0.36 0 0 1 0.1 0.1Z") + path("s", "M-0.56 0.1A0.33 0.36 0 0 1 0.1 0.1") + path("t", "M-0.23 -0.12Q-0.12 -0.02 -0.2 0.08") + lens("f", -0.3, -0.06, -0.26, 0.06, 0.035) +
      path("s", "M-0.23 -0.26Q-0.24 -0.4 -0.16 -0.5") + lens("f", -0.2, -0.42, 0.08, -0.6, 0.07) +
      circle("f", 0.3, -0.16, 0.22) + star("p", 0.3, -0.2, 0.09) + circle("p", 0.56, 0.0, 0.2) + circle("h", 0.56, 0.0, 0.15) + circle("s", 0.56, 0.0, 0.15) + circle("f", 0.08, 0.02, 0.13) +
      path("f", "M-0.7 0.08C-0.7 0.5 -0.4 0.74 0 0.74C0.4 0.74 0.7 0.5 0.7 0.08A0.7 0.16 0 0 1 -0.7 0.08Z") + path("pt", "M-0.6 0.24Q0 0.42 0.6 0.24") +
      [-0.4, -0.2, 0, 0.2, 0.4].map(x => circle("p", x, 0.4 + 0.14 * (1 - (x / 0.56) ** 2), 0.04)).join("") + path("s", "M-0.2 0.77L0.2 0.77") },
  "cooked eel": { title: "cooked eel", concept: "the eel threaded in bends on the skewer over the flame, scored at each bend",
    svg: (() => {
      const S0 = [-0.8, 0.76], E = [0.5, -0.6], u = unit(S0, E), v = [-u[1], u[0]]
      const c = t => add(add(S0, u, 0.42 + 1.12 * t), v, 0.165 * Math.sin(Math.PI + 3 * Math.PI * t))
      const w = t => 0.035 + 0.065 * Math.min(1, t / 0.3)
      const slash = t => { const p = c(t), [dx, dy] = tan(c, t), k = w(t) * 0.75; return `M${Pt([p[0] - dy * k + dx * 0.04, p[1] + dx * k + dy * 0.04])}L${Pt([p[0] + dy * k - dx * 0.04, p[1] - dx * k - dy * 0.04])}` }
      const hd = c(1), ht = tan(c, 1)
      return taper("f", ...S0, ...E, 0.055, 0.03) + body("p", c, t => w(t) + 0.045, 160) + body("f", c, w, 160) + circle("f", ...hd, 0.115) +
        path("ps", [1 / 6, 1 / 2, 5 / 6].map(slash).join("")) + circle("p", hd[0] - ht[1] * 0.04 + ht[0] * 0.02, hd[1] + ht[0] * 0.04 + ht[1] * 0.02, 0.04) +
        flame("f", 0.5, 0.84, 0.56) + flame("p", 0.505, 0.8, 0.24)
    })() },
  omelette: { title: "omelette", concept: "a shallow dish of it, told by what went in: an egg still whole, a shell emptied, a sprig of herbs, steam rising",
    svg: (() => {
      const E = (cls, cx, cy, rx, ry) => `<ellipse class="${cls}" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`
      const SHELL = "M0.04 -0.16L0.13 -0.03L0.21 -0.18L0.3 -0.03L0.4 -0.14C0.42 0.1 0.34 0.3 0.22 0.3C0.1 0.3 0.02 0.1 0.04 -0.16Z"
      return E("p", 0, 0.2, 0.74, 0.15) + E("s", 0, 0.2, 0.74, 0.15) +
        path("s", "M0.5 0.2Q0.5 -0.1 0.62 -0.34") + lens("f", 0.51, -0.02, 0.76, -0.1, 0.06) + lens("f", 0.56, -0.18, 0.36, -0.34, 0.06) + lens("f", 0.62, -0.34, 0.7, -0.56, 0.05) +
        egg("p", -0.28, -0.02, 0.5, 0.38, 0.27, -14) + egg("s", -0.28, -0.02, 0.5, 0.38, 0.27, -14) +
        [[-0.34, -0.22, 0.045], [-0.18, -0.12, 0.055], [-0.4, -0.04, 0.035], [-0.24, 0.04, 0.04]].map(([x, y, r]) => circle("f", x, y, r)).join("") +
        path("p", SHELL) + path("s", SHELL) +
        path("f", "M-0.74 0.2C-0.72 0.44 -0.5 0.62 -0.3 0.62L0.3 0.62C0.5 0.62 0.72 0.44 0.74 0.2A0.74 0.15 0 0 1 -0.74 0.2Z") +
        path("ps", [-0.4, -0.2, 0, 0.2, 0.4].map(x => `M${x} ${n(0.43 + 0.07 * (1 - (x / 0.5) ** 2))}L${x} ${n(0.5 + 0.07 * (1 - (x / 0.5) ** 2))}`).join("")) +
        path("s", "M-0.02 -0.5C-0.14 -0.6 0.1 -0.7 -0.02 -0.84")
    })() },
  "trail mix": { title: "trail mix", concept: "a little pouch drawn shut with cord, and what goes in it beside it: a nut in its husk, a berry with its crown",
    svg: (() => {
      const BODY = "M-0.32 -0.28C-0.62 -0.1 -0.74 0.36 -0.56 0.6C-0.46 0.74 -0.3 0.76 -0.16 0.76C-0.02 0.76 0.14 0.74 0.24 0.6C0.42 0.36 0.3 -0.1 0.0 -0.28Z"
      const MOUTH = "M-0.3 -0.3C-0.4 -0.38 -0.46 -0.46 -0.42 -0.56Q-0.34 -0.72 -0.26 -0.56Q-0.18 -0.72 -0.1 -0.56Q-0.02 -0.72 0.06 -0.56Q0.12 -0.66 0.15 -0.54C0.14 -0.44 0.06 -0.36 -0.02 -0.3Z"
      const NUT = "M0.34 0.46C0.34 0.62 0.44 0.72 0.5 0.74C0.56 0.72 0.66 0.62 0.66 0.46A0.16 0.16 0 0 0 0.34 0.46Z"
      const HUSK = [[0.31, 0.38], [0.34, 0.52], [0.42, 0.44], [0.5, 0.54], [0.58, 0.44], [0.66, 0.52], [0.69, 0.38], [0.6, 0.28], [0.5, 0.24], [0.4, 0.28]]
      return path("p", MOUTH) + path("s", MOUTH) + path("t", "M-0.26 -0.54L-0.22 -0.38M-0.1 -0.54L-0.12 -0.38M0.06 -0.54L-0.01 -0.4") + path("f", BODY) + path("ps", "M-0.36 -0.27Q-0.16 -0.2 0.04 -0.27") +
        path("pt", "M-0.52 0.4Q-0.56 0.14 -0.4 -0.04") + path("ps", "M0.06 0.02L0.1 0.12M0.13 0.22L0.14 0.32M0.14 0.42L0.11 0.52") +
        path("s", "M0.0 -0.24Q0.26 -0.3 0.3 -0.08M-0.02 -0.22Q0.16 -0.14 0.14 0.0") + circle("f", 0.3, -0.06, 0.05) +
        path("ps", NUT) + poly("ps", P(HUSK)) + poly("p", P(HUSK)) + path("p", NUT) + path("h", NUT) + path("s", NUT) + poly("f", P(HUSK)) + poly("s", P(HUSK)) +
        circle("p", 0.6, 0.04, 0.21) + circle("f", 0.6, 0.04, 0.16) + star("p", 0.63, 0.08, 0.07, -80) + circle("p", 0.42, 0.22, 0.105) + circle("f", 0.42, 0.22, 0.065)
    })() },
  "cooked plants": { title: "cooked plants", concept: "a bunch of leaves bound at the stalks and threaded on the skewer over the flame, one leaf in each tone",
    svg: skewer(-0.2) + leaf("p", [-0.36, 0], [0.4, 0.44], 0.19) + leaf("s", [-0.36, 0], [0.4, 0.44], 0.14) + ln("t", [[-0.2, 0.1], [0.26, 0.36]]) +
      leaf("p", [-0.36, 0], [0.4, -0.44], 0.19) + leaf("h", [-0.36, 0], [0.4, -0.44], 0.14) + leaf("s", [-0.36, 0], [0.4, -0.44], 0.14) +
      leaf("p", [-0.38, 0], [0.7, 0], 0.26) + leaf("f", [-0.38, 0], [0.7, 0], 0.21) + ln("pt", [[-0.2, 0], [0.56, 0]], [[0, 0], [0.16, -0.12]], [[0.2, 0], [0.36, 0.11]]) +
      pl("f", [[-0.5, -0.09], [-0.34, -0.09], [-0.34, 0.09], [-0.5, 0.09]]) + ln("pt", [[-0.46, -0.08], [-0.44, 0.08]], [[-0.4, -0.08], [-0.38, 0.08]]) + FIRE },
  "cooked fruit": { title: "cooked fruit", concept: "an apple baked on the skewer over the flame, its skin split by the heat",
    svg: skewer() + g("translate(-0.1 -0.02)", path("f", "M0 -0.26C-0.12 -0.42 -0.44 -0.38 -0.44 -0.02C-0.44 0.26 -0.24 0.42 -0.08 0.4Q0 0.38 0 0.36Q0 0.38 0.08 0.4C0.24 0.42 0.44 0.26 0.44 -0.02C0.44 -0.38 0.12 -0.42 0 -0.26Z") +
      path("s", "M0 -0.28Q0 -0.44 -0.08 -0.56") + lens("f", 0.02, -0.4, 0.34, -0.58, 0.08) + path("ps", "M-0.22 -0.12L-0.06 0.14M0.04 -0.16L0.2 0.1") + path("pt", "M-0.34 0.04Q-0.32 0.2 -0.2 0.28")) + FIRE },
  "cooked roots": { title: "cooked roots", concept: "the root on the skewer over the flame, nicked across, its leaves still on",
    svg: (() => {
      const w = t => 0.03 + 0.21 * Math.pow(t, 0.8), L = [], R = []
      for (let i = 0; i <= 30; i++) { const t = i / 30, x = -0.52 + 0.84 * t; L.push([x, -w(t)]); R.push([x, w(t)]) }
      return skewer(0) + leaf("f", [0.5, -0.06], [0.76, -0.3], 0.07) + leaf("f", [0.5, 0.06], [0.76, 0.3], 0.07) + leaf("p", [0.5, 0], [0.86, 0], 0.13) + leaf("f", [0.5, 0], [0.86, 0], 0.09) +
        pl("f", [...L, ...R.reverse()]) + dot("f", 0.32, 0, 0.24) + ln("ps", [[-0.2, -0.16], [-0.14, 0.02]], [[0.04, 0.2], [0.1, 0.02]], [[0.22, -0.24], [0.3, -0.04]]) + FIRE
    })() },
  "cooked berries": { title: "cooked berries", concept: "three berries threaded on the skewer over the flame, one in each tone, each still wearing its crown",
    svg: skewer() + dot("f", -0.4, 0, 0.2) + star("p", ...SK([-0.4, 0.02]), 0.08) + dot("p", 0.02, 0, 0.25) + dot("h", 0.02, 0, 0.2) + dot("s", 0.02, 0, 0.2) + star("f", ...SK([0.02, 0.02]), 0.08) +
      dot("p", 0.44, 0, 0.25) + dot("f", 0.44, 0, 0.2) + star("p", ...SK([0.44, 0.02]), 0.08) + FIRE },
  "cooked nuts": { title: "cooked nuts", concept: "two nuts in their husks threaded on the skewer over the flame, one nut in ink and one husk in ink",
    svg: (() => {
      const a = SK([-0.34, 0]), b = SK([0.34, 0]), r = 0.2, A = [a[0], a[1] - 0.04], B = [b[0], b[1] - 0.04]
      return skewer() + path("p", nutD(...A, r + 0.05)) + path("f", nutD(...A, r)) + poly("p", huskPts(...A, r)) + poly("s", huskPts(...A, r)) +
        path("p", nutD(...B, r + 0.05)) + path("p", nutD(...B, r)) + path("h", nutD(...B, r)) + path("s", nutD(...B, r)) + poly("f", huskPts(...B, r)) + poly("s", huskPts(...B, r)) + FIRE
    })() },
  "cooked eggs": { title: "cooked eggs", concept: "two eggs on the skewer over the flame: one cut to its yolk, one whole and speckled",
    svg: skewer() + pl("p", eggPts(-0.3, 0, 0.26, 0.34)) + pl("s", eggPts(-0.3, 0, 0.21, 0.29)) + dot("f", -0.3, 0.05, 0.12) +
      pl("p", eggPts(0.3, 0, 0.27, 0.35)) + pl("f", eggPts(0.3, 0, 0.22, 0.3)) + dot("p", 0.22, -0.12, 0.035) + dot("p", 0.38, -0.02, 0.04) + dot("p", 0.26, 0.12, 0.03) + ln("pt", [[0.42, 0.14], [0.36, 0.2]]) + FIRE },
  "cooked herbs": { title: "cooked herbs", concept: "a sprig bound to the skewer over the flame, its leaves in pairs, by turns in ink and half-tone",
    svg: (() => {
      let o = skewer()
      ;[[-0.3, 0.38], [0.02, 0.34], [0.32, 0.28]].forEach(([x, len], i) => {
        const a = [x + len * 0.57, -len * 0.82], b = [x + len * 0.57, len * 0.82]
        o += leaf("p", [x, 0], a, len * 0.42) + leaf("f", [x, 0], a, len * 0.32) + leaf("p", [x, 0], b, len * 0.42) + (i % 2 ? leaf("s", [x, 0], b, len * 0.32) : leaf("h", [x, 0], b, len * 0.32) + leaf("s", [x, 0], b, len * 0.32))
      })
      return o + leaf("f", [0.58, 0], [0.86, 0], 0.08) + ln("pt", [[-0.56, -0.07], [-0.52, 0.07]], [[-0.46, -0.07], [-0.42, 0.07]]) + FIRE
    })() },
  "cooked oysters": { title: "cooked oysters", concept: "an oyster opened on the skewer over the flame: the frilled shell in ink, the meat in half-tone, drawing up in the heat",
    svg: (() => {
      const wavy = (cx, cy, rx, ry, k, ax, ay, m = 96) => P([...Array(m)].map((_, i) => { const a = (i / m) * 2 * Math.PI; return [cx + rx * Math.cos(a) * (1 + ax * Math.sin(k * a)), cy + ry * Math.sin(a) * (1 + ay * Math.sin(k * a))] }))
      const RIM = wavy(-0.12, -0.14, 0.56, 0.24, 9, 0.04, 0.08)
      return skewer() + path("p", "M-0.74 -0.14C-0.72 0.2 -0.44 0.4 -0.1 0.4C0.22 0.4 0.5 0.18 0.5 -0.14Z") + path("f", "M-0.68 -0.14C-0.66 0.16 -0.42 0.34 -0.1 0.34C0.2 0.34 0.44 0.14 0.44 -0.14Z") +
        path("pt", "M-0.54 0.1Q-0.3 0.24 -0.04 0.24M0.1 0.24Q0.26 0.2 0.36 0.08") + poly("p", RIM) + poly("s", RIM) +
        `<ellipse class="h" cx="-0.12" cy="-0.12" rx="0.34" ry="0.13"/><ellipse class="s" cx="-0.12" cy="-0.12" rx="0.34" ry="0.13"/>` + circle("f", -0.02, -0.1, 0.06) +
        path("s", "M-0.3 -0.5C-0.4 -0.6 -0.22 -0.68 -0.3 -0.8") + FIRE
    })() },
  "cooked crabs": { title: "cooked crabs", concept: "a crab threaded on the skewer over the flame, its claws open up the stick, its shell scored by the fire",
    svg: (() => {
      const claw = sg => taper("f", ...SK([0.06, 0.26 * sg]), ...SK([0.36, 0.36 * sg]), 0.065, 0.065) + dot("f", 0.42, 0.36 * sg, 0.14) +
        leaf("f", [0.4, 0.46 * sg], [0.8, 0.3 * sg], 0.07) + leaf("f", [0.44, 0.27 * sg], [0.72, 0.1 * sg], 0.06)
      const leg = (sg, a, b) => taper("f", ...SK([a[0], a[1] * sg]), ...SK([b[0], b[1] * sg]), 0.065, 0.035)
      return skewer(0.5) + [1, -1].map(sg => claw(sg) + leg(sg, [-0.08, 0.3], [-0.16, 0.5]) + leg(sg, [-0.26, 0.26], [-0.42, 0.42])).join("") +
        pl("p", oval(-0.1, 0, 0.31, 0.41)) + pl("f", oval(-0.1, 0, 0.26, 0.36)) + ln("ps", [[-0.22, -0.16], [-0.08, 0.2]], [[-0.04, -0.2], [0.06, 0.06]]) +
        ln("s", [[0.12, -0.1], [0.26, -0.1]], [[0.12, 0.1], [0.26, 0.1]]) + dot("f", 0.28, -0.1, 0.06) + dot("f", 0.28, 0.1, 0.06) + FIRE
    })() },
  "cooked kelp": { title: "cooked kelp", concept: "a ruffled blade of kelp in half-tone wound down the skewer over the flame, its float still on",
    svg: (() => {
      const c = t => SK([-0.5 + 1.1 * t, 0.2 * Math.sin(Math.PI + 3 * Math.PI * t)])
      const w = t => 0.13 * Math.sqrt(Math.min(1, t / 0.1)) * Math.sqrt(Math.min(1, (1 - t) / 0.1)) * (1 + 0.2 * Math.sin(30 * t))
      return skewer() + body("p", c, t => w(t) + 0.03, 160) + body("h", c, w, 160) + body("s", c, w, 160) + dot("p", -0.62, 0, 0.11) + dot("f", -0.62, 0, 0.08) + FIRE
    })() },
  "herbed fish": { title: "herbed fish", concept: "a whole fish laid in a long dish, scored and dark from the fire, a sprig of herbs standing over it, steam rising",
    svg: (() => {
      const DISH = "M-0.8 0.2C-0.7 0.26 -0.6 0.32 -0.5 0.32L0.5 0.32C0.6 0.32 0.7 0.26 0.8 0.2C0.78 0.46 0.5 0.62 0.3 0.62L-0.3 0.62C-0.5 0.62 -0.78 0.46 -0.8 0.2Z"
      const TAIL = P([[0.3, 0.12], [0.62, -0.12], [0.56, 0.12], [0.66, 0.3], [0.3, 0.2]])
      return path("s", "M0.02 -0.08Q0.1 -0.4 0.26 -0.62") + lens("f", 0.05, -0.22, 0.34, -0.26, 0.07) + lens("f", 0.12, -0.4, -0.1, -0.52, 0.06) + lens("f", 0.26, -0.62, 0.34, -0.84, 0.05) +
        poly("f", TAIL) + poly("s", TAIL) + path("f", "M-0.22 -0.1L-0.06 -0.3L0.16 -0.08Z") +
        lens("f", -0.6, 0.14, 0.36, 0.14, 0.26, 0.14) + path("ps", "M-0.36 -0.02Q-0.3 0.1 -0.36 0.24") + circle("p", -0.46, 0.06, 0.05) + circle("f", -0.46, 0.06, 0.02) + path("ps", "M-0.16 0L-0.06 0.2M0.06 0L0.16 0.2") +
        path("f", DISH) + path("ps", "M-0.5 0.46Q0 0.56 0.5 0.46") + path("s", "M-0.44 -0.34C-0.56 -0.46 -0.32 -0.56 -0.44 -0.74")
    })() },
  "surf & turf": { title: "surf & turf", concept: "a haunch and a fish side by side on a board, both scored by the fire, the bone standing up",
    svg: (() => {
      const TAIL = P([[0.5, 0.16], [0.78, -0.06], [0.72, 0.18], [0.8, 0.36], [0.5, 0.26]])
      return path("s", "M-0.18 -0.14L0.06 -0.44") + [[0.02, -0.54], [0.16, -0.42]].map(([x, y]) => circle("p", x, y, 0.08) + circle("s", x, y, 0.08)).join("") +
        drop("f", -0.4, 0.08, 0.3, -0.06, -0.26) + path("ps", "M-0.58 0L-0.36 0.24M-0.42 -0.14L-0.22 0.1") +
        poly("f", TAIL) + poly("s", TAIL) + lens("p", 0.0, 0.22, 0.58, 0.2, 0.2, 0.14) + lens("f", 0.02, 0.22, 0.56, 0.2, 0.15, 0.1) + circle("p", 0.14, 0.17, 0.04) + path("ps", "M0.28 0.1L0.34 0.3M0.42 0.1L0.46 0.28") +
        path("f", "M-0.68 0.36L0.68 0.36A0.1 0.1 0 0 1 0.68 0.56L-0.68 0.56A0.1 0.1 0 0 1 -0.68 0.36Z") + path("pt", "M-0.62 0.43Q-0.2 0.4 0.1 0.44M-0.3 0.5Q0.2 0.47 0.6 0.5") +
        path("f", "M-0.52 0.56L-0.4 0.56L-0.42 0.68L-0.5 0.68ZM0.4 0.56L0.52 0.56L0.5 0.68L0.42 0.68Z")
    })() },
  "marsh pot": { title: "marsh pot", concept: "a tall two-eared jar, a wave cut round it: an eel's head hanging over the rim one side, a root's leaves standing out the other",
    svg: (() => {
      const JAR = "M-0.3 -0.2C-0.32 -0.1 -0.3 -0.06 -0.36 -0.02C-0.66 0.16 -0.62 0.6 -0.34 0.74L0.34 0.74C0.62 0.6 0.66 0.16 0.36 -0.02C0.3 -0.06 0.32 -0.1 0.3 -0.2Z"
      const RIM = "M-0.32 -0.22A0.32 0.09 0 1 1 0.32 -0.22A0.32 0.09 0 1 1 -0.32 -0.22Z"
      const eel = thru([[-0.08, -0.16], [-0.2, -0.52], [-0.46, -0.6], [-0.62, -0.38], [-0.56, -0.2]])
      const wave = [...Array(41)].map((_, i) => { const x = -0.5 + i / 40; return [x, 0.26 + 0.05 * Math.sin(x * 5 * Math.PI) + 0.05 * (1 - (x / 0.56) ** 2)] })
      return path("s", "M-0.4 -0.06C-0.7 -0.1 -0.74 0.2 -0.56 0.26M0.4 -0.06C0.7 -0.1 0.74 0.2 0.56 0.26") +
        lens("f", 0.1, -0.2, 0.2, -0.78, 0.11) + path("pt", "M0.13 -0.36L0.18 -0.66") + lens("p", 0.16, -0.2, 0.52, -0.62, 0.15) + lens("h", 0.16, -0.2, 0.52, -0.62, 0.1) + lens("s", 0.16, -0.2, 0.52, -0.62, 0.1) +
        body("f", eel, t => 0.085, 60) + circle("f", ...eel(1), 0.11) + circle("p", -0.6, -0.2, 0.035) + curve("pt", eel, 30, 0.2, 0.8) +
        path("f", JAR) + poly("ps", P(wave), false) + [-0.3, -0.15, 0, 0.15, 0.3].map(x => circle("p", x, 0.56 + 0.03 * (1 - (x / 0.34) ** 2), 0.035)).join("") +
        path("p", RIM) + path("h", RIM) + path("s", RIM)
    })() },
  "garden bowl": { title: "garden bowl", concept: "a bowl of what the garden gives: two leaves standing, a pear in half-tone, a nut in its husk, leaves cut round the bowl",
    svg: `<ellipse class="p" cx="0" cy="0.08" rx="0.7" ry="0.16"/><ellipse class="s" cx="0" cy="0.08" rx="0.7" ry="0.16"/>` +
      lens("p", -0.5, 0.1, -0.4, -0.7, 0.19) + lens("s", -0.5, 0.1, -0.4, -0.7, 0.14) + path("t", "M-0.48 -0.06L-0.42 -0.56") +
      lens("p", -0.3, 0.12, -0.02, -0.8, 0.24) + lens("f", -0.3, 0.12, -0.02, -0.8, 0.19) + path("pt", "M-0.26 -0.02L-0.06 -0.66M-0.2 -0.2L-0.3 -0.36M-0.14 -0.4L-0.02 -0.5") +
      path("p", "M0.22 -0.5C0.08 -0.5 0.06 -0.34 0.04 -0.2C0.0 -0.04 -0.14 0.0 -0.12 0.16L0.5 0.16C0.52 0.0 0.4 -0.06 0.38 -0.2C0.36 -0.34 0.36 -0.5 0.22 -0.5Z") +
      path("h", "M0.22 -0.46C0.12 -0.46 0.11 -0.32 0.09 -0.2C0.05 -0.04 -0.08 0.0 -0.07 0.14L0.45 0.14C0.46 0.0 0.35 -0.06 0.33 -0.2C0.31 -0.32 0.32 -0.46 0.22 -0.46Z") +
      path("s", "M0.22 -0.46C0.12 -0.46 0.11 -0.32 0.09 -0.2C0.05 -0.04 -0.08 0.0 -0.07 0.14M0.45 0.14C0.46 0.0 0.35 -0.06 0.33 -0.2C0.31 -0.32 0.32 -0.46 0.22 -0.46M0.22 -0.46Q0.22 -0.6 0.3 -0.68") +
      path("p", nutD(0.56, -0.06, 0.2)) + path("f", nutD(0.56, -0.06, 0.15)) + poly("p", huskPts(0.56, -0.06, 0.15)) + poly("s", huskPts(0.56, -0.06, 0.15)) +
      path("f", "M-0.7 0.08C-0.7 0.5 -0.4 0.74 0 0.74C0.4 0.74 0.7 0.5 0.7 0.08A0.7 0.16 0 0 1 -0.7 0.08Z") +
      [-0.42, -0.14, 0.14, 0.42].map(x => lens("p", x - 0.09, 0.44 + 0.1 * (1 - (x / 0.56) ** 2), x + 0.09, 0.38 + 0.1 * (1 - (x / 0.56) ** 2), 0.045)).join("") + path("s", "M-0.2 0.77L0.2 0.77") },
  "shore platter": { title: "shore platter", concept: "a wide platter, a wave cut round it: a crab in the middle with its claws up, an oyster open on one side, a blade of kelp on the other",
    svg: (() => {
      const wavy = (cx, cy, rx, ry, k, ax, ay, m = 72) => P([...Array(m)].map((_, i) => { const a = (i / m) * 2 * Math.PI; return [cx + rx * Math.cos(a) * (1 + ax * Math.sin(k * a)), cy + ry * Math.sin(a) * (1 + ay * Math.sin(k * a))] }))
      const kelp = thru([[0.46, 0.26], [0.66, 0.04], [0.5, -0.2], [0.66, -0.46]]), kw = t => 0.09 * Math.sqrt(Math.min(1, (1 - t) / 0.12)) * (1 + 0.2 * Math.sin(22 * t))
      const claw = sg => taper("f", 0.18 * sg, 0.06, 0.34 * sg, -0.2, 0.06, 0.055) + circle("f", 0.36 * sg, -0.28, 0.12) + lens("f", 0.42 * sg, -0.22, 0.34 * sg, -0.62, 0.065 * sg) + lens("f", 0.27 * sg, -0.32, 0.12 * sg, -0.54, 0.055 * sg)
      const SHELL = wavy(-0.5, 0.1, 0.24, 0.1, 7, 0.05, 0.1), wave = [...Array(41)].map((_, i) => { const x = -0.6 + (1.2 * i) / 40; return [x, 0.4 + 0.03 * Math.sin(x * 6 * Math.PI) + 0.05 * (1 - (x / 0.66) ** 2)] })
      return `<ellipse class="p" cx="0" cy="0.26" rx="0.78" ry="0.12"/><ellipse class="s" cx="0" cy="0.26" rx="0.78" ry="0.12"/>` +
        body("p", kelp, kw, 60) + body("h", kelp, kw, 60) + body("s", kelp, kw, 60) +
        path("f", "M-0.74 0.1C-0.72 0.24 -0.62 0.3 -0.5 0.3C-0.38 0.3 -0.28 0.24 -0.26 0.1Z") + poly("p", SHELL) + poly("s", SHELL) + `<ellipse class="h" cx="-0.5" cy="0.1" rx="0.13" ry="0.045"/>` +
        claw(1) + claw(-1) + path("p", "M-0.34 0.28C-0.34 -0.02 -0.18 -0.12 0 -0.12C0.18 -0.12 0.34 -0.02 0.34 0.28Z") + path("f", "M-0.29 0.28C-0.29 0.02 -0.15 -0.07 0 -0.07C0.15 -0.07 0.29 0.02 0.29 0.28Z") +
        path("pt", "M-0.16 0.08Q-0.08 0.0 0 0.07Q0.08 0.0 0.16 0.08") + path("s", "M-0.08 -0.08L-0.09 -0.2M0.08 -0.08L0.09 -0.2") + circle("f", -0.09, -0.23, 0.055) + circle("f", 0.09, -0.23, 0.055) +
        path("f", "M-0.78 0.26C-0.74 0.44 -0.5 0.56 -0.26 0.56L0.26 0.56C0.5 0.56 0.74 0.44 0.78 0.26A0.78 0.12 0 0 1 -0.78 0.26Z") + poly("ps", P(wave), false) + path("s", "M-0.22 0.6L0.22 0.6")
    })() },
  "dried fruit": { title: "dried fruit", concept: "hung from the drying line: a pear shrunk dark and creased, hanging by its stalk, and a slice of apple on a thread",
    svg: LINE + driedFruit(WHOLE) },
  "dried berries": { title: "dried berries", concept: "the sprig hung upside down from the drying line, its three berries shrunk and creased, one in each tone, each still wearing its crown",
    svg: LINE + driedBerries(WHOLE) },
  "dried fish": { title: "dried fish", concept: "the fish hung by its tail from the drying line: thin, its belly drawn in, the ribs showing",
    svg: LINE + driedFish(WHOLE) },
  "dried hare": { title: "dried hare", concept: "a haunch hung by its shank from the drying line, as a ham is: dark, the cord wound round the shank, the skin cut back in a V",
    svg: LINE + driedHaunch(WHOLE) },
  "cooked dried fruit": { title: "cooked dried fruit", concept: "the dried pear and the slice of apple still on their line, the flame under them",
    svg: LINE + driedFruit(ASIDE) + FIRE },
  "cooked dried berries": { title: "cooked dried berries", concept: "the dried sprig still on its line, the flame under it",
    svg: LINE + driedBerries(ASIDE) + FIRE },
  "cooked dried fish": { title: "cooked dried fish", concept: "the dried fish still on its line, the flame under it",
    svg: LINE + driedFish(ASIDE) + FIRE },
  "cooked dried hare": { title: "cooked dried hare", concept: "the dried haunch still on its line, the flame under it",
    svg: LINE + driedHaunch(ASIDE) + FIRE },
}

// SALTED (RULES 105): what salt has been at wears its own drawing with a pinch
// of salt laid on it — top left, across from the flame; under the line where
// it hangs from one. A meal cooked with salt in the pot (its name ends `+ salt`)
// wears its meal's icon with MARK/SALT laid on it, put together where it is
// painted (lib/itemicons.js), so no meal needs a salted copy of its own.
const svgOf = d => (typeof d.svg === "function" ? d.svg() : d.svg)
const UNDER_LINE = [-0.64, -0.5]
for (const raw of ["fish", "hare", "eel"]) {
  icons[`salted ${raw}`] = { title: `salted ${raw}`, concept: `the ${raw} as it came, a pinch of salt laid on it`, svg: svgOf(forage[raw]) + (raw === "eel" ? pinch(-0.66, 0.38) : pinch()) }
  icons[`cooked salted ${raw}`] = { title: `cooked salted ${raw}`, concept: `the cooked ${raw} on its skewer over the flame, a pinch of salt laid on it`, svg: svgOf(icons[`cooked ${raw}`]) + pinch() }
}
for (const raw of ["fish", "hare"]) {
  icons[`cured ${raw}`] = { title: `cured ${raw}`, concept: `the dried ${raw} on its line, a pinch of salt laid under the line beside it`, svg: svgOf(icons[`dried ${raw}`]) + pinch(...UNDER_LINE) }
  icons[`cooked cured ${raw}`] = { title: `cooked cured ${raw}`, concept: `the cured ${raw} still on its line, the flame under it, the pinch of salt beside it`, svg: svgOf(icons[`cooked dried ${raw}`]) + pinch(-0.76, 0.06) }
}
icons["mark/salt"] = { title: "salt (mark)", concept: "the pinch alone, laid on a meal cooked with salt in the pot", svg: pinch() }
