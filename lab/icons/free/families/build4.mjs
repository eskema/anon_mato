import { circle, line, arc, poly, path, polar, n } from "../fv.mjs"
import { P, g, lens, body, bez, samp, curve, tan, unit, add, rotv, taper, laid, sine, swell, ellPts } from "../fv3.mjs"
import { blobD, mirror, PELT, driedFish, driedHaunch } from "../fv4.mjs"
export const family = "build4"

const Pt = p => `${n(p[0])} ${n(p[1])}`
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
// a flame standing on (x, b), h tall: a main tongue and a smaller one beside it
export const flame = (cls, x, b, h) => path(cls, `M${n(x)} ${n(b)}C${n(x - 0.55 * h)} ${n(b)} ${n(x - 0.5 * h)} ${n(b - 0.55 * h)} ${n(x - 0.12 * h)} ${n(b - 0.72 * h)}C${n(x - 0.08 * h)} ${n(b - 0.5 * h)} ${n(x + 0.08 * h)} ${n(b - 0.56 * h)} ${n(x + 0.06 * h)} ${n(b - h)}C${n(x + 0.4 * h)} ${n(b - 0.72 * h)} ${n(x + 0.55 * h)} ${n(b - 0.05 * h)} ${n(x)} ${n(b)}Z`)
// a stone about (x, y), w wide and h tall, turned by `turn`: a rounded lump, bare (with a ridge down it) or in a tone, with the pen round it
const stone = (x, y, w, h, cls = "p", turn = 0) => {
  const r = turn * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r), at = ([u, v]) => [x + w * (u * c - v * sn), y + h * (u * sn + v * c)]
  const D = blobD([[-0.5, 0.1], [-0.42, -0.36], [-0.06, -0.52], [0.36, -0.4], [0.52, 0.02], [0.4, 0.46], [-0.1, 0.52], [-0.44, 0.42]].map(at))
  return path("ps", D) + path("p", D) + (cls === "p" ? path("t", `M${Pt(at([-0.06, -0.44]))}L${Pt(at([0.1, 0.0]))}L${Pt(at([-0.02, 0.44]))}`) : path(cls, D)) + path("s", D)
}

export const icons = {
  raft: { title: "raft", concept: "five poles side by side, their ends uneven, two cords cut across them",
    svg: (() => {
      const d = [0.848, -0.53], e = [0.53, 0.848], sp = 0.27, r = 0.095
      const poles = [[-2, 0.04, 1.1], [-1, -0.05, 1.36], [0, 0.05, 1.26], [1, -0.03, 1.38], [2, 0.05, 1.06]]
      let o = poles.map(([i, off, len]) => { const c = add(add([0, 0], e, i * sp), d, off); return taper("f", ...add(c, d, -len / 2), ...add(c, d, len / 2), r, r) }).join("")
      for (const s of [-0.32, 0.32]) {
        o += path("ps", `M${Pt(add(add([0, 0], d, s), e, -2.5 * sp))}L${Pt(add(add([0, 0], d, s), e, 2.5 * sp))}`)
        for (let k = -2; k <= 1; k++) o += circle("f", ...add(add([0, 0], d, s), e, (k + 0.5) * sp), 0.055)
      }
      return o
    })() },
  kayak: { title: "kayak", concept: "the hull from above, a long pointed lens in ink on the raft's own slant, its cockpit cut in paper, the double paddle laid across it",
    svg: (() => {
      const d = [0.848, -0.53], e = [0.53, 0.848], at = (u, v) => add(add([0, 0], d, u), e, v), rot = Math.atan2(d[1], d[0]) * 180 / Math.PI
      const r = (rot + 76) * Math.PI / 180, q = [Math.cos(r), Math.sin(r)], c = at(0.26, 0), A = add(c, q, -0.66), B = add(c, q, 0.66)
      const blade = (p, s) => lens("f", ...add(p, q, s * -0.24), ...add(p, q, s * 0.06), 0.085)
      const pit = at(-0.12, 0)
      return lens("f", ...at(-0.86, 0), ...at(0.86, 0), 0.2) + poly("p", P(ellPts(pit[0], pit[1], 0.18, 0.08, rot, 0, 360, 48))) +
        taper("p", ...A, ...B, 0.1, 0.1, "none") + path("s", `M${Pt(add(c, q, -0.5))}L${Pt(add(c, q, 0.5))}`) + blade(A, -1) + blade(B, 1)
    })() },
  camp: { title: "camp", concept: "a lean shelter of poles, thatched in rows, its mouth dark, and the fire kept in front of it",
    svg: (() => {
      const A = [0.0, -0.56], B1 = [-0.36, 0.52], B2 = [0.4, 0.52], A2 = [-0.6, -0.4], B3 = [-0.86, 0.38]
      const ext = (a, b, k) => [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k]
      const ROOF = P([A, A2, B3, B1]), FRONT = P([A, B1, B2])
      return poly("h", ROOF) + poly("s", ROOF) +
        [0.36, 0.7].map(f => path("s", `M${Pt(lerp(A, B1, f))}L${Pt(lerp(A2, B3, f))}`)).join("") +
        poly("p", FRONT) + poly("f", P([[0.01, -0.16], [-0.17, 0.52], [0.25, 0.52]])) + poly("s", FRONT) +
        path("s", `M${Pt(A)}L${Pt(ext(B1, A, 0.24))}M${Pt(A)}L${Pt(ext(B2, A, 0.24))}`) +
        flame("f", 0.7, 0.5, 0.46) + flame("p", 0.705, 0.47, 0.2) + path("s", "M0.5 0.56L0.9 0.46M0.52 0.46L0.88 0.56")
    })() },
  bridge: { title: "bridge", concept: "a span of logs over the water: the deck in ink with its logs cut across it, a railing above, its legs in the stream",
    svg: (() => {
      const deck = bez([-0.8, 0.22], [-0.3, -0.2], [0.3, -0.2], [0.8, 0.22]), rail = t => { const [x, y] = deck(t); return [x, y - 0.34] }
      const cut = t => { const [x, y] = deck(t), [dx, dy] = tan(deck, t); return `M${n(x - dy * 0.1)} ${n(y + dx * 0.1)}L${n(x + dy * 0.1)} ${n(y - dx * 0.1)}` }
      return [0.24, 0.76].map(t => { const [x, y] = deck(t); return taper("f", x, y, x, 0.56, 0.06, 0.06, "none") }).join("") +
        curve("s", rail, 40, 0.05, 0.95) + [0.05, 0.35, 0.65, 0.95].map(t => { const [x, y] = deck(t); return taper("f", x, y, x, y - 0.4, 0.055, 0.05) }).join("") +
        body("f", deck, () => 0.1) + circle("f", ...deck(0), 0.1) + circle("f", ...deck(1), 0.1) + path("pt", [0.13, 0.2, 0.28, 0.43, 0.5, 0.57, 0.72, 0.8, 0.87].map(cut).join("")) +
        `<rect class="p" x="-0.72" y="0.5" width="1.44" height="0.26"/>` + swell(-0.66, 0.66, 0.63, 0.05, 2, 0.075)
    })() },
  larder: { title: "larder", concept: "a store raised off the ground on two stone legs, each under its flat cap: plank walls, a dark doorway, a thatched roof with its poles crossed at the ridge",
    svg: (() => {
      const leg = sg => { const L = [[sg * 0.52, 0.5], [sg * 0.32, 0.5], [sg * 0.27, 0.86], [sg * 0.57, 0.86]]; return poly("p", P(L)) + poly("h", P(L)) + poly("s", P(L)) + poly("f", P([[sg * 0.68, 0.42], [sg * 0.16, 0.42], [sg * 0.2, 0.54], [sg * 0.64, 0.54]])) }
      const ROOF = [[-0.84, -0.12], [-0.06, -0.72], [0.06, -0.72], [0.84, -0.12], [0.72, -0.04], [-0.72, -0.04]]
      return leg(-1) + leg(1) + `<rect class="p" x="-0.56" y="-0.1" width="1.12" height="0.42"/><rect class="s" x="-0.56" y="-0.1" width="1.12" height="0.42"/>` +
        path("s", "M-0.56 0.04L0.56 0.04M-0.56 0.18L0.56 0.18") + `<rect class="f" x="-0.15" y="-0.02" width="0.3" height="0.34"/>` + poly("f", P([[-0.72, 0.28], [0.72, 0.28], [0.72, 0.42], [-0.72, 0.42]])) +
        path("s", "M-0.16 -0.56L0.14 -0.9M0.16 -0.56L-0.14 -0.9") + poly("f", P(ROOF)) + poly("s", P(ROOF)) +
        path("pt", "M-0.5 -0.22L-0.42 -0.34M-0.26 -0.2L-0.18 -0.34M0.02 -0.2L0.02 -0.36M0.26 -0.2L0.18 -0.34M0.5 -0.22L0.42 -0.34M-0.16 -0.44L-0.1 -0.56M0.16 -0.44L0.1 -0.56")
    })() },
  "charcoal pit": { title: "charcoal pit", concept: "a mound heaped over the wood: a fire in its mouth, smoke winding off the top, the charcoal it has made lying at its foot",
    svg: (() => {
      const DOME = "M-0.72 0.62C-0.72 -0.04 -0.4 -0.34 0 -0.34C0.4 -0.34 0.72 -0.04 0.72 0.62Z"
      const lump = (O, marks) => poly("ps", P(O)) + poly("p", P(O)) + poly("f", P(O)) + path("pt", marks)
      return path("s", "M-0.1 -0.42C-0.22 -0.52 0.0 -0.62 -0.12 -0.74M0.12 -0.4C0.0 -0.54 0.26 -0.66 0.12 -0.86") + path("p", DOME) + path("h", DOME) + path("s", DOME) +
        path("f", "M-0.22 0.62L-0.22 0.36A0.22 0.22 0 0 1 0.22 0.36L0.22 0.62Z") + flame("p", 0, 0.6, 0.3) +
        lump([[-0.92, 0.82], [-0.9, 0.58], [-0.74, 0.44], [-0.5, 0.5], [-0.42, 0.7], [-0.5, 0.84]], "M-0.82 0.62L-0.72 0.54L-0.58 0.57") +
        lump([[0.62, 0.62], [0.66, 0.42], [0.84, 0.36], [0.94, 0.54], [0.9, 0.76], [0.72, 0.8]], "M0.72 0.5L0.82 0.44") + lump([[0.36, 0.84], [0.4, 0.64], [0.56, 0.56], [0.7, 0.68], [0.64, 0.84]], "M0.46 0.7L0.56 0.64")
    })() },
  "drying rack": { title: "drying rack", concept: "the drying line strung between two pairs of crossed branches, a fish and a haunch hanging from it",
    svg: (() => {
      const trestle = sg => taper("f", sg * 0.88, 0.8, sg * 0.6, -0.72, 0.065, 0.045) + taper("f", sg * 0.44, 0.8, sg * 0.76, -0.72, 0.065, 0.045) + circle("f", sg * 0.685, -0.34, 0.1)
      const hang = (dx, k) => { const M = ([x, y]) => [dx + k * x, -0.3 + k * (y + 0.74)]; M.k = k; return M }
      return path("s", "M-0.68 -0.36Q0 -0.24 0.68 -0.36") + driedFish(hang(-0.19, 0.62)) + driedHaunch(hang(0.19, 0.62)) + trestle(-1) + trestle(1)
    })() },
  "cooking fire": { title: "cooking fire", concept: "a fire kept between three stones, as a pot wants it: one stone in half-tone, one bare, one in ink, the flame standing up behind them",
    svg: flame("f", 0, 0.6, 1.16) + flame("p", 0.01, 0.5, 0.5) + path("s", "M-0.56 0.5L0.56 0.34M-0.56 0.34L0.56 0.5") +
      stone(-0.56, 0.62, 0.5, 0.42, "h", 0) + stone(0.56, 0.62, 0.5, 0.42, "f", 180) + stone(0, 0.7, 0.5, 0.36, "p", 20) },
  "tanning rack": { title: "tanning rack", concept: "a frame of four branches lashed at the corners, a hide laced out tight inside it",
    svg: (() => {
      const k = 0.56, Q = mirror(PELT).map(([x, y]) => [k * x, k * y - 0.04]), D = blobD(Q)
      const laces = [[[0.4, -0.38], [0.6, -0.56]], [[0.42, 0.3], [0.6, 0.5]], [[0.0, -0.48], [0.0, -0.6]], [[0.0, 0.3], [0.0, 0.52]], [[0.18, -0.04], [0.6, -0.04]]]
      return path("t", laces.flatMap(([a, b]) => [`M${Pt(a)}L${Pt(b)}`, a[0] ? `M${Pt([-a[0], a[1]])}L${Pt([-b[0], b[1]])}` : ""]).join("")) +
        path("p", D) + path("h", D) + path("s", D) +
        taper("f", -0.6, -0.8, -0.62, 0.84, 0.05, 0.065) + taper("f", 0.6, -0.8, 0.62, 0.84, 0.05, 0.065) + taper("f", -0.82, -0.6, 0.82, -0.56, 0.055, 0.05) + taper("f", -0.82, 0.52, 0.82, 0.5, 0.055, 0.05) +
        [[-0.6, -0.59], [0.6, -0.57], [-0.61, 0.52], [0.61, 0.5]].map(([x, y]) => circle("f", x, y, 0.1)).join("")
    })() },
  "fish weir": { title: "fish weir", concept: "a wall of fitted stones set across the stream, and a fish held behind it in the water",
    svg: (() => {
      const TAIL = [[-0.42, -0.3], [-0.78, -0.54], [-0.66, -0.28], [-0.78, -0.02], [-0.42, -0.24]]
      const WALL = [[[-0.9, 0.52], [-0.88, 0.36], [-0.6, 0.26], [-0.34, 0.34], [-0.34, 0.52]], [[-0.26, 0.52], [-0.26, 0.32], [0.02, 0.24], [0.28, 0.32], [0.28, 0.52]], [[0.36, 0.52], [0.36, 0.34], [0.62, 0.26], [0.88, 0.36], [0.9, 0.52]],
        [[-0.9, 0.86], [-0.9, 0.6], [-0.62, 0.6], [-0.62, 0.86]], [[-0.54, 0.86], [-0.54, 0.6], [-0.04, 0.6], [-0.04, 0.86]], [[0.04, 0.86], [0.04, 0.6], [0.54, 0.6], [0.54, 0.86]], [[0.62, 0.86], [0.62, 0.6], [0.9, 0.6], [0.9, 0.86]]]
      return sine("s", -0.86, -0.3, -0.76, 0.05, 1) + sine("s", 0.34, 0.86, 0.04, 0.05, 1) +
        poly("f", P(TAIL)) + lens("f", -0.48, -0.28, 0.52, -0.28, 0.26, 0.24) + circle("p", 0.28, -0.35, 0.055) + path("pt", "M0.1 -0.46Q0.17 -0.28 0.1 -0.1") + path("f", "M-0.14 -0.47L0.0 -0.72L0.14 -0.47Z") +
        WALL.map(O => poly("f", P(O))).join("")
    })() },
  "garden plot": { title: "garden plot", concept: "a bed of turned earth between two branches, three seedlings up in a row",
    svg: (() => {
      const sprout = (x, y0, h, s) => path("s", `M${x} ${y0}L${x} ${n(y0 - h)}`) + lens("f", x, n(y0 - h + 0.04), n(x - s), n(y0 - h - s * 0.62), s * 0.3) + lens("f", x, n(y0 - h + 0.04), n(x + s), n(y0 - h - s * 0.62), s * 0.3)
      const SOIL = "M-0.84 0.66Q-0.84 0.3 -0.52 0.3L0.52 0.3Q0.84 0.3 0.84 0.66Z"
      return taper("f", -0.8, 0.3, 0.8, 0.26, 0.05, 0.045) + sprout(-0.5, 0.36, 0.3, 0.24) + sprout(0, 0.36, 0.56, 0.3) + sprout(0.5, 0.36, 0.38, 0.26) +
        path("p", SOIL) + path("h", SOIL) + path("s", SOIL) + taper("f", -0.88, 0.74, 0.88, 0.7, 0.075, 0.06) + taper("f", 0.5, 0.71, 0.66, 0.54, 0.05, 0.035)
    })() },
}
