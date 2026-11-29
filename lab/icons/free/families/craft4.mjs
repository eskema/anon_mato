import { circle, line, arc, poly, path, polar, n } from "../fv.mjs"
import { P, g, lens, body, bez, samp, curve, tan, thru, unit, add, rotv, taper, laid } from "../fv3.mjs"
import { blobD, blobPts, alongInside, mirror, PELT } from "../fv4.mjs"
export const family = "craft4"

const Pt = p => `${n(p[0])} ${n(p[1])}`
// the knapped head, butt up and edge down, about (0, 0): the cutter is this stone, the axe is it on a haft
const CELT = "M-0.17 -0.7Q0 -0.84 0.17 -0.7C0.3 -0.4 0.5 0 0.5 0.36Q0.3 0.78 0 0.78Q-0.3 0.78 -0.5 0.36C-0.5 0 -0.3 -0.4 -0.17 -0.7Z"

const aff = (tx, ty, deg, k = 1) => { const r = deg * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r); return ([x, y]) => [tx + k * (x * c - y * sn), ty + k * (x * sn + y * c)] }
const pl = (cls, M, list, closed = true) => poly(cls, P(list.map(M)), closed)
const ln = (cls, M, ...segs) => path(cls, segs.map(seg => seg.map((q, i) => (i ? "L" : "M") + Pt(M(q))).join("")).join(""))
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
// THE STONE HEADS, each about (0, 0) and placed by M: the worked part is the part in ink.
// the piercer, point up
const piercer = M => {
  const OUT = [[0, -0.86], [0.2, -0.22], [0.27, 0.3], [0.16, 0.72], [-0.13, 0.76], [-0.28, 0.34], [-0.19, -0.24]]
  return pl("p", M, OUT) + pl("h", M, [[0.02, -0.34], [0.03, -0.22], [-0.02, 0.3], [0.01, 0.74], [-0.13, 0.76], [-0.28, 0.34], [-0.19, -0.24]]) +
    pl("f", M, [[0, -0.86], [0.2, -0.22], [0.02, -0.34], [-0.19, -0.24]]) + ln("pt", M, [[0.005, -0.62], [0.02, -0.38]]) + pl("s", M, OUT) +
    ln("s", M, [[0.02, -0.34], [0.03, -0.22], [-0.02, 0.3], [0.01, 0.6]]) + ln("t", M, [[0.03, -0.1], [0.2, 0.04]], [[-0.02, 0.3], [0.22, 0.42]])
}
// the crusher, blunt face down; k scales its pits with M
const crusher = (M, k = 1) => {
  const OUT = [[-0.16, -0.66], [0.22, -0.64], [0.5, -0.26], [0.56, 0.3], [0.42, 0.62], [-0.4, 0.66], [-0.58, 0.34], [-0.5, -0.2]]
  return pl("p", M, OUT) + pl("h", M, [[-0.16, -0.66], [0.02, -0.65], [0.08, -0.2], [-0.02, 0.4], [-0.3, 0.4], [-0.58, 0.34], [-0.5, -0.2]]) +
    pl("f", M, [[-0.58, 0.34], [-0.4, 0.66], [0.42, 0.62], [0.56, 0.3], [0.3, 0.36], [-0.3, 0.4]]) +
    [[-0.36, 0.52, 0.045], [-0.14, 0.53, 0.05], [0.1, 0.51, 0.045], [0.32, 0.48, 0.04]].map(([x, y, r]) => circle("p", ...M([x, y]), r * k)).join("") +
    pl("s", M, OUT) + ln("s", M, [[0.02, -0.65], [0.08, -0.2], [-0.02, 0.36]]) + ln("t", M, [[0.08, -0.2], [0.44, -0.08]])
}

export const icons = {
  cutter: { title: "cutter", concept: "a stone knapped to an edge: one face in shadow, a ridge down the middle, the worked edge dark and faceted",
    svg: g("rotate(24)", (() => {
      const OUT = P([[-0.12, -0.78], [0.2, -0.72], [0.5, -0.1], [0.52, 0.36], [0.26, 0.7], [-0.1, 0.8], [-0.44, 0.56], [-0.54, 0.12], [-0.34, -0.42]])
      const IN = [[-0.36, 0.12], [-0.25, 0.4], [-0.04, 0.54], [0.19, 0.46], [0.36, 0.3]]
      return poly("p", OUT) + poly("h", P([[-0.12, -0.78], [0.03, -0.75], [0.09, -0.2], [-0.04, 0.54], [-0.25, 0.4], [-0.36, 0.12], [-0.54, 0.12], [-0.34, -0.42]])) +
        poly("f", P([[0.52, 0.36], [0.26, 0.7], [-0.1, 0.8], [-0.44, 0.56], [-0.54, 0.12], ...IN])) +
        path("ps", "M0.26 0.7L0.19 0.46M-0.1 0.8L-0.04 0.54M-0.44 0.56L-0.25 0.4") + poly("s", OUT) +
        path("s", "M0.03 -0.75L0.09 -0.2L-0.04 0.5") + path("t", "M0.09 -0.2L0.4 -0.02M0.03 0.14L0.36 0.3")
    })()) },
  axe: { title: "axe", concept: "the cutter lashed across a branch: stone in half-tone, its edge dark, the cord crossed over",
    svg: (() => {
      const A = [-0.54, 0.78], B = [0.5, -0.62]
      const u = unit(A, B), v = [u[1], -u[0]], len = Math.hypot(B[0] - A[0], B[1] - A[1])
      const H = add(A, u, len * 0.76), at = (a, b) => add(add(H, u, a), v, b) // a along the haft, b out to the blade side
      const c1 = at(0.27, 0.58), c2 = at(-0.27, 0.58), b1 = at(0.1, -0.2), b2 = at(-0.1, -0.2)
      const e1 = at(0.11, 0.71), e2 = at(-0.13, 0.69)
      const HEAD = P([b1, c1, e1, e2, c2, b2, at(0, -0.27)])
      const S = add(A, u, len * 0.34), sd = rotv(u, 45)
      return poly("h", HEAD) + poly("f", P([c1, e1, e2, c2, at(-0.15, 0.47), at(0.13, 0.49)])) + path("ps", `M${Pt(at(-0.01, 0.7))}L${Pt(at(-0.01, 0.48))}`) + poly("s", HEAD) +
        path("t", `M${Pt(at(0.13, 0.49))}L${Pt(at(0.06, 0.2))}`) +
        taper("f", ...A, ...B, 0.085, 0.065) + taper("f", ...S, ...add(S, sd, 0.2), 0.055, 0.04) +
        poly("f", P([at(0.18, 0.15), at(0.18, -0.15), at(-0.18, -0.15), at(-0.18, 0.15)])) +
        path("pt", `M${Pt(at(-0.15, -0.13))}L${Pt(at(0.15, 0.13))}M${Pt(at(-0.15, 0.13))}L${Pt(at(0.15, -0.13))}M${Pt(at(-0.15, 0))}L${Pt(at(0.15, 0))}`)
    })() },
  knife: { title: "knife", concept: "a long flake of stone lashed into the split end of a short branch: the stone bare with its facets, one of them in shadow, the cutting side dark and flaked as the cutter's is, the cord wound thick",
    svg: (() => {
      const A = [-0.62, 0.68], tip = [0.64, -0.62], u = unit(A, tip), w = [-u[1], u[0]], at = (a, b) => add(add(A, u, a), w, b) // a up the knife from the butt, b across toward the cutting side
      const Q = list => P(list.map(q => at(...q))), L = (...segs) => segs.map(seg => seg.map((q, i) => (i ? "L" : "M") + Pt(at(...q))).join("")).join("")
      const OUT = [[0.72, -0.16], [1.05, -0.25], [1.45, -0.2], [1.81, 0.0], [1.66, 0.24], [1.4, 0.4], [1.1, 0.46], [0.86, 0.4], [0.72, 0.24]]
      const IN = [[0.8, 0.2], [1.06, 0.28], [1.36, 0.22], [1.6, 0.1]]
      const grip = thru([[0, 0], [0.3, 0.035], [0.6, -0.02], [0.8, 0]].map(q => at(...q)))
      return poly("p", Q(OUT)) + poly("h", Q([OUT[0], OUT[1], IN[1], IN[0]])) +
        poly("f", Q([...OUT.slice(3), ...IN])) + path("ps", L([OUT[5], IN[2]], [OUT[6], IN[1]])) +
        poly("s", Q(OUT)) + path("t", L([OUT[1], IN[1]], [OUT[2], IN[2]])) +
        body("f", grip, t => 0.115 - 0.02 * t, 60) + circle("f", ...grip(0), 0.115) + taper("f", ...at(0.3, -0.05), ...at(0.43, -0.23), 0.05, 0.035) +
        poly("f", Q([[0.44, 0.17], [0.8, 0.17], [0.8, -0.17], [0.44, -0.17]])) +
        path("pt", [0.2, 0.4, 0.6, 0.8].map(t => { const a = 0.44 + 0.36 * t; return L([[a - 0.035, -0.15], [a + 0.035, 0.15]]) }).join(""))
    })() },
  basket: { title: "basket", concept: "woven of cord: the weave cut into the body, the hollow in half-tone, a twisted handle over it",
    svg: (() => {
      const cy = -0.12, rx = 0.66, ry = 0.2
      const BODY = `M${-rx} ${cy}C${-rx} 0.24 -0.56 0.52 -0.44 0.64A0.44 0.12 0 0 0 0.44 0.64C0.56 0.52 ${rx} 0.24 ${rx} ${cy}A${rx} ${ry} 0 0 1 ${-rx} ${cy}Z`
      const RIM = `M${-rx} ${cy}A${rx} ${ry} 0 1 1 ${rx} ${cy}A${rx} ${ry} 0 1 1 ${-rx} ${cy}Z`
      const handle = bez([-0.58, -0.16], [-0.58, -1.04], [0.58, -1.04], [0.58, -0.16])
      let st = ""
      ;[0.2, 0.39, 0.57].forEach((dj, j) => {
        const f = dj / 0.76, hw = 0.66 - 0.22 * Math.pow(f, 1.6) - 0.1, r = ry - 0.08 * f
        const y = x => cy + dj + r * Math.sqrt(Math.max(0, 1 - (x / (hw + 0.1)) ** 2))
        for (let x = -hw + (j % 2 ? 0.2 : 0.02); x + 0.16 <= hw; x += 0.36) st += path("ps", `M${n(x)} ${n(y(x))}L${n(x + 0.16)} ${n(y(x + 0.16))}`)
      })
      return laid(handle, 0.07, { per: 0.2, sl: 0.16 }) + path("p", RIM) + path("h", RIM) + path("f", BODY) + st + path("s", RIM) + path("s", BODY)
    })() },
  net: { title: "net", concept: "a length of net: knotted mesh hung from a twisted head rope with its floats, weights along the foot",
    svg: (() => {
      const K = 4, R = 3
      const top = a => [-0.78 + 1.56 * a, -0.44 + 0.16 * Math.sin(Math.PI * a)], foot = a => [-0.62 + 1.24 * a, 0.6 + 0.1 * Math.sin(Math.PI * a)]
      const at = (a, b) => { const t = top(a), f = foot(a); return [t[0] + (f[0] - t[0]) * b, t[1] + (f[1] - t[1]) * b] }
      let mesh = ""
      for (const sg of [1, -1]) for (let i = -R; i <= K + R; i++) {
        const run = []
        for (let k = 0; k <= 24; k++) { const b = k / 24, a = i / K + sg * b * R / K; if (a >= -1e-6 && a <= 1 + 1e-6) run.push(at(a, b)) }
        if (run.length > 1) mesh += poly("s", P(run), false)
      }
      const rope = t => top(-0.08 + 1.16 * t)
      const float = a => { const [x, y] = top(a), [dx, dy] = tan(top, a); return ["p", "s"].map(c => `<ellipse class="${c}" cx="${n(x)}" cy="${n(y)}" rx="0.14" ry="0.09" transform="rotate(${n(Math.atan2(dy, dx) * 180 / Math.PI)} ${n(x)} ${n(y)})"/>`).join("") }
      return mesh + curve("s", foot, 30) + [0, 1, 2, 3, 4].map(i => circle("f", ...foot(i / K), 0.075)).join("") +
        laid(rope, 0.06, { per: 0.17, sl: 0.14 }) + [0.2, 0.5, 0.8].map(float).join("")
    })() },
  piercer: { title: "piercer", concept: "a stone knapped to a point: the same faces and ridge as the cutter, and the point itself dark",
    svg: piercer(aff(0, 0, 32)) },
  crusher: { title: "crusher", concept: "a stone with one blunt face: the face dark, and pitted from the work",
    svg: crusher(aff(0, 0.02, -14)) },
  spear: { title: "spear", concept: "the piercer bound to the end of a branch",
    svg: (() => {
      const tip = [0.62, -0.66], A = [-0.64, 0.68], u = unit(A, tip), v = [u[1], -u[0]], k = 0.52
      const T0 = add(tip, u, -0.86 * k), M = aff(T0[0], T0[1], Math.atan2(u[0], -u[1]) * 180 / Math.PI, k)
      const butt = add(T0, u, -0.76 * k), B = add(butt, u, 0.14), S = lerp(A, B, 0.42), c = add(butt, u, 0.03)
      const at = (a, b) => add(add(c, u, a), v, b)
      return taper("f", ...A, ...B, 0.07, 0.06) + taper("f", ...S, ...add(S, rotv(u, 45), 0.18), 0.05, 0.035) + piercer(M) +
        poly("f", P([at(0.16, 0.115), at(0.16, -0.115), at(-0.16, -0.115), at(-0.16, 0.115)])) +
        path("pt", [-0.09, 0, 0.09].map(a => `M${Pt(at(a - 0.03, -0.1))}L${Pt(at(a + 0.03, 0.1))}`).join(""))
    })() },
  hammer: { title: "hammer", concept: "the crusher bound across a branch, its pitted face leading",
    svg: (() => {
      const A = [-0.5, 0.8], B = [0.36, -0.4], u = unit(A, B), v = [u[1], -u[0]], k = 0.6
      const H = add(B, u, -0.3), at = (a, b) => add(add(H, u, a), v, b), M = ([x, y]) => at(k * x, k * (y + 0.12))
      const S = lerp(A, B, 0.36)
      return crusher(M, k) + taper("f", ...A, ...B, 0.085, 0.07) + taper("f", ...S, ...add(S, rotv(u, 45), 0.2), 0.055, 0.04) +
        poly("f", P([at(0.18, 0.15), at(0.18, -0.15), at(-0.18, -0.15), at(-0.18, 0.15)])) +
        path("pt", `M${Pt(at(-0.15, -0.13))}L${Pt(at(0.15, 0.13))}M${Pt(at(-0.15, 0.13))}L${Pt(at(0.15, -0.13))}M${Pt(at(-0.15, 0))}L${Pt(at(0.15, 0))}`)
    })() },
  cord: { title: "cord", concept: "a ball of it: one broad band of windings in ink across the older ones, the end let out",
    svg: (() => {
      const C = [-0.06, -0.06], R = 0.6, rim = a => polar(C[0], C[1], R, a)
      const q = (p0, p2, off) => { const m = [(p0[0] + p2[0]) / 2 + off[0], (p0[1] + p2[1]) / 2 + off[1]]; return t => [(1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * m[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * m[1] + t * t * p2[1]] }
      const up = q(rim(172), rim(-62), [-0.16, -0.16]), lo = q(rim(118), rim(-8), [-0.16, -0.16])
      const arcR = (a0, a1) => [...Array(13)].map((_, i) => rim(a0 + (a1 - a0) * i / 12))
      const belt = P([...samp(up, 30), ...arcR(-62, -8), ...samp(lo, 30).reverse(), ...arcR(118, 172)])
      const mix = s => t => lerp(up(t), lo(t), s)
      const tail = bez(rim(62), [0.42, 0.66], [0.56, 0.34], [0.84, 0.52]), e = tail(1), te = tan(tail, 1)
      return circle("p", ...C, R) + poly("f", belt) + [0.26, 0.5, 0.74].map(s => curve("pt", mix(s), 30)).join("") +
        [[-155, 0.2], [-125, 0.45], [-98, 0.7]].map(([a, t]) => curve("s", q(rim(a), up(t), [0.05, -0.05]), 12)).join("") +
        [[0.3, 85], [0.55, 55], [0.8, 22]].map(([t, a]) => curve("s", q(lo(t), rim(a), [0.05, 0.05]), 12)).join("") +
        circle("s", ...C, R) + laid(tail, 0.055, { per: 0.15, sl: 0.12 }) +
        path("t", [-28, 0, 28].map(a => `M${Pt(e)}L${Pt(add(e, rotv(te, a), 0.12))}`).join(""))
    })() },
  snare: { title: "snare", concept: "a noose of cord laid open on the ground, made fast to a stake",
    svg: (() => {
      const loop = t => { const a = t * 2 * Math.PI, r = -12 * Math.PI / 180, x = 0.5 * Math.cos(a), y = 0.34 * Math.sin(a); return [-0.22 + x * Math.cos(r) - y * Math.sin(r), 0.3 + x * Math.sin(r) + y * Math.cos(r)] }
      const k0 = loop(0), line2 = bez(k0, [0.36, 0.1], [0.38, -0.02], [0.45, -0.12])
      return laid(loop, 0.07, { per: 0.22, sl: 0.14, caps: false }) + laid(line2, 0.06, { per: 0.18, sl: 0.12 }) +
        poly("f", P([[0.36, -0.78], [0.56, -0.8], [0.53, 0.5], [0.42, 0.84], [0.31, 0.5]])) + poly("s", P([[0.41, -0.74], [0.51, -0.75], [0.48, 0.5], [0.42, 0.74], [0.36, 0.5]])) +
        taper("f", 0.5, -0.46, 0.7, -0.64, 0.05, 0.035) + path("pt", "M0.34 -0.2L0.54 -0.12M0.34 -0.1L0.54 -0.02M0.34 0L0.54 0.08") +
        `<ellipse class="f" cx="${n(k0[0])}" cy="${n(k0[1])}" rx="0.1" ry="0.08" transform="rotate(-30 ${n(k0[0])} ${n(k0[1])})"/>`
    })() },
  rope: { title: "rope", concept: "cord laid up thick and coiled: two turns of it, the whipped end let out",
    svg: (() => {
      const ring = (cx, cy, rx, ry, rot) => t => { const a = t * 2 * Math.PI, r = rot * Math.PI / 180, x = rx * Math.cos(a), y = ry * Math.sin(a); return [cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)] }
      const W = 0.1, back = ring(-0.08, -0.15, 0.5, 0.38, -10), front = ring(-0.12, 0.05, 0.54, 0.42, -10), O = { per: 0.24, sl: 0.18, caps: false }
      const tail = bez(front(0.08), [0.56, 0.3], [0.36, 0.62], [0.7, 0.6]), e = tail(1), te = tan(tail, 1), nn = [-te[1], te[0]]
      const whip = k => `M${Pt(add(add(e, te, -k), nn, W))}L${Pt(add(add(e, te, -k), nn, -W))}`
      return laid(back, W, O) + laid(tail, W, { ...O, b: 0.78 }) + body("f", tail, () => W, 20, 0.76, 1) + circle("f", ...e, W) + path("pt", whip(0.03) + whip(0.12)) +
        body("p", front, () => W + 0.04, 160) + laid(front, W, O)
    })() },
  shard: { title: "shard", concept: "the rock broken in three: one piece in ink with its ridge and flake scars, one in half-tone, one bare",
    svg: (() => {
      const S1 = [[-0.6, 0.66], [-0.72, 0.1], [-0.3, -0.74], [-0.02, -0.2], [-0.2, 0.5]], S2 = [[0.1, -0.78], [0.56, -0.5], [0.44, 0.06], [0.16, -0.1]], S3 = [[0.0, 0.74], [0.06, 0.14], [0.5, 0.3], [0.74, 0.56], [0.4, 0.78]]
      return poly("f", P(S1)) + poly("s", P(S1)) + path("pt", "M-0.3 -0.54L-0.36 0L-0.42 0.58M-0.36 0L-0.1 -0.06M-0.4 0.34L-0.62 0.28") +
        poly("p", P(S2)) + poly("h", P(S2)) + poly("s", P(S2)) + path("t", "M0.1 -0.78L0.3 -0.02") +
        poly("p", P(S3)) + poly("s", P(S3)) + path("t", "M0.06 0.14L0.4 0.78")
    })() },
  "fine axe": { title: "fine axe", concept: "the axe made again with care: a shaped handle, a long ground blade all in ink, the binding wound close",
    svg: (() => {
      const A = [-0.38, 0.78], B = [0.38, -0.42], u = unit(A, B), v = [u[1], -u[0]]
      const H = add(B, u, -0.18), at = (a, b) => add(add(H, u, a), v, b) // a along the handle, b out to the blade side
      const haft = bez(A, add(add(A, u, 0.5), v, -0.07), add(add(B, u, -0.5), v, 0.06), B), wh = t => 0.068 + 0.05 * Math.pow(Math.max(0, 1 - t / 0.12), 1.5)
      const BLADE = `M${Pt(at(0.13, 0))}C${Pt(at(0.14, 0.3))} ${Pt(at(0.22, 0.44))} ${Pt(at(0.3, 0.56))}Q${Pt(at(-0.02, 0.8))} ${Pt(at(-0.4, 0.56))}C${Pt(at(-0.26, 0.42))} ${Pt(at(-0.15, 0.3))} ${Pt(at(-0.13, 0))}Z`
      const cross = (f, t, k) => { const p = f(t), [dx, dy] = tan(f, t); return `M${Pt([p[0] - dy * k, p[1] + dx * k])}L${Pt([p[0] + dy * k, p[1] - dx * k])}` }
      return path("f", BLADE) + path("s", BLADE) + path("ps", `M${Pt(at(0.2, 0.5))}Q${Pt(at(-0.03, 0.67))} ${Pt(at(-0.3, 0.5))}`) +
        poly("f", P([at(0.11, 0), at(0.1, -0.2), at(-0.1, -0.2), at(-0.11, 0)])) + poly("s", P([at(0.1, -0.2), at(-0.1, -0.2)]), false) +
        body("f", haft, wh, 60) + circle("f", ...B, 0.068) + path("pt", cross(haft, 0.17, 0.06) + cross(haft, 0.22, 0.06)) +
        poly("f", P([at(0.17, 0.105), at(0.17, -0.105), at(-0.17, -0.105), at(-0.17, 0.105)])) +
        path("pt", [-0.12, -0.06, 0, 0.06, 0.12].map(a => `M${Pt(at(a - 0.02, -0.09))}L${Pt(at(a + 0.02, 0.09))}`).join(""))
    })() },
  "fine net": { title: "fine net", concept: "the net hung in a hoop of bent wood on a handle: the mesh a bag, the hollow in half-tone, the join wound close",
    svg: (() => {
      const C = [-0.16, -0.36], rx = 0.56, ry = 0.22, rot = 16 * Math.PI / 180, ax = [Math.cos(rot), Math.sin(rot)]
      const hoop = a => [C[0] + rx * Math.cos(a) * ax[0] - ry * Math.sin(a) * ax[1], C[1] + rx * Math.cos(a) * ax[1] + ry * Math.sin(a) * ax[0]]
      const top = a => hoop(Math.PI * (1 - a)), foot = a => [-0.48 + 0.58 * a, 0.56 + 0.17 * Math.sin(Math.PI * a)]
      const at = (a, b) => { const t = top(a), f = foot(a); return [t[0] + (f[0] - t[0]) * Math.pow(b, 1.3), t[1] + (f[1] - t[1]) * b] }
      const K = 4, R = 3
      let mesh = ""
      for (const sg of [1, -1]) for (let i = -R; i <= K + R; i++) {
        const run = []
        for (let k = 0; k <= 24; k++) { const b = k / 24, a = i / K + sg * b * R / K; if (a >= -1e-6 && a <= 1 + 1e-6) run.push(at(a, b)) }
        if (run.length > 1) mesh += poly("s", P(run), false)
      }
      const E = hoop(0), G = add(E, ax, 0.5), nn = [-ax[1], ax[0]], RING = P(samp(t => hoop(t * 2 * Math.PI), 72))
      const blk = (a, b, k) => add(add(E, ax, a), nn, b * k)
      return poly("p", RING) + poly("h", RING) + mesh + curve("s", b => at(0, b), 24) + curve("s", b => at(1, b), 24) + curve("s", a => at(a, 1), 24) +
        taper("f", ...E, ...G, 0.06, 0.075) + body("f", t => hoop(t * 2 * Math.PI), () => 0.06, 120) +
        poly("f", P([blk(-0.04, 1, 0.1), blk(0.22, 1, 0.1), blk(0.22, -1, 0.1), blk(-0.04, -1, 0.1)])) +
        path("pt", [0, 0.06, 0.12, 0.18].map(a => `M${Pt(blk(a - 0.02, -1, 0.085))}L${Pt(blk(a + 0.02, 1, 0.085))}`).join(""))
    })() },
  "fine snare": { title: "fine snare", concept: "the noose hung from a bent sapling: a toggle caught under a notched peg holds it down until something pulls",
    svg: (() => {
      const pole = bez([0.54, 0.72], [0.8, -0.3], [0.4, -1.0], [-0.2, -0.54]), wp = t => 0.085 - 0.055 * t, tip = pole(1)
      const loop = t => { const a = t * 2 * Math.PI; return [-0.4 + 0.3 * Math.cos(a), 0.47 + 0.3 * Math.sin(a)] }
      const PEG = [[-0.06, -0.08], [0.12, -0.1], [0.13, 0.5], [0.05, 0.84], [-0.04, 0.5]]
      return body("f", pole, wp, 80) + circle("f", ...tip, 0.03) + laid(loop, 0.06, { per: 0.22, sl: 0.14, caps: false }) +
        path("s", `M${Pt(tip)}L-0.21 0.08M-0.32 0.1L-0.37 0.17`) + poly("f", P(PEG)) + poly("p", P([[-0.09, 0.0], [0.03, 0.07], [-0.09, 0.16]])) +
        taper("f", -0.4, 0.1, 0.0, 0.06, 0.045, 0.045) + `<ellipse class="f" cx="-0.38" cy="0.18" rx="0.09" ry="0.07"/>`
    })() },
  "fine spear": { title: "fine spear", concept: "the spear made again with care: a straight shaft, a barbed head ground to a rib, the binding wound close",
    svg: (() => {
      const tip = [0.6, -0.64], A = [-0.62, 0.66], u = unit(A, tip), v = [u[1], -u[0]]
      const c0 = add(tip, u, -0.6), at = (a, b) => add(add(c0, u, a), v, b) // a along the shaft from the head's base, b across
      const HEAD = `M${Pt(at(0.6, 0))}Q${Pt(at(0.34, 0.2))} ${Pt(at(0.08, 0.13))}L${Pt(at(-0.14, 0.27))}L${Pt(at(-0.04, 0.06))}L${Pt(at(-0.04, -0.06))}L${Pt(at(-0.14, -0.27))}L${Pt(at(0.08, -0.13))}Q${Pt(at(0.34, -0.2))} ${Pt(at(0.6, 0))}Z`
      const G = add(A, u, 0.3), ga = (a, b) => add(add(G, u, a), v, b)
      return taper("f", ...A, ...at(0.02, 0), 0.062, 0.052) + path("f", HEAD) + path("pt", `M${Pt(at(0.1, 0))}L${Pt(at(0.46, 0))}`) +
        poly("f", P([at(-0.1, 0.085), at(-0.1, -0.085), at(-0.42, -0.085), at(-0.42, 0.085)])) +
        path("pt", [-0.38, -0.32, -0.26, -0.2, -0.14].map(a => `M${Pt(at(a - 0.02, -0.075))}L${Pt(at(a + 0.02, 0.075))}`).join("")) +
        path("pt", [0, 0.06].map(a => `M${Pt(ga(a - 0.015, -0.06))}L${Pt(ga(a + 0.015, 0.06))}`).join(""))
    })() },
  "rope shoes": { title: "rope shoes", concept: "a pair of sandals woven of rope, seen from above: one sole in ink, one in half-tone, each inside its rim of rope, with its toe strap and its heel loop",
    svg: (() => {
      // a sole's half-width down its length, heel (t = 0) to toe (t = 1): a round heel, a narrow waist, a broad ball, a round toe
      const wide = t => (0.2 + 0.1 * Math.min(1, Math.max(0, (t - 0.32) / 0.38))) * (t < 0.14 ? Math.sqrt(1 - ((0.14 - t) / 0.14) ** 2) : 1) * (t > 0.82 ? Math.sqrt(Math.max(0, 1 - ((t - 0.82) / 0.18) ** 2)) : 1)
      const yAt = t => 0.6 - 1.2 * t
      const rim = M => { const L = [], R = []; for (let i = 0; i <= 40; i++) { const t = i / 40; L.push(M([-wide(t), yAt(t)])); R.push(M([wide(t), yAt(t)])) } return [...L, ...R.reverse().slice(1, -1)] }
      const weave = M => [0.15, 0.25, 0.35].map(t => `M${Pt(M([-wide(t) * 0.6, yAt(t)]))}Q${Pt(M([0, yAt(t) - 0.03]))} ${Pt(M([wide(t) * 0.6, yAt(t)]))}`).join("")
      const strap = M => `M${Pt(M([-wide(0.46) * 0.8, yAt(0.46)]))}L${Pt(M([0, yAt(0.8)]))}L${Pt(M([wide(0.46) * 0.8, yAt(0.46)]))}`
      const loop = M => `M${Pt(M([-wide(0.2) * 0.9, yAt(0.2)]))}C${Pt(M([-0.3, 0.74]))} ${Pt(M([0.3, 0.74]))} ${Pt(M([wide(0.2) * 0.9, yAt(0.2)]))}`
      const A = aff(-0.39, 0.03, -8, 1.1), B = aff(0.39, -0.03, 8, 1.1), ra = rim(A), rb = rim(B), O = { per: 0.16, sl: 0.1, caps: false }
      return path("s", loop(A)) + poly("f", P(ra)) + laid(thru([...ra, ra[0]]), 0.055, O) + path("pt", weave(A)) + path("ps", strap(A)) + circle("p", ...A([0, yAt(0.8)]), 0.055) +
        path("s", loop(B)) + poly("p", P(rb)) + poly("h", P(rb)) + laid(thru([...rb, rb[0]]), 0.055, O) + path("s", strap(B)) + circle("f", ...B([0, yAt(0.8)]), 0.07)
    })() },
  firewood: { title: "firewood", concept: "a small stack of cut lengths lying toward you, two on the ground and one on top: bark in half-tone, in ink where it lies in shade, the pale ends each with its heart",
    svg: (() => {
      const Z = [-0.44, -0.3], r = 0.27, za = Math.atan2(Z[1], Z[0]) // a length runs back along Z; za is that way as an angle
      const arc = (o, a0, a1, k = 12) => [...Array(k + 1)].map((_, i) => { const a = a0 + ((a1 - a0) * i) / k; return [o[0] + r * Math.cos(a), o[1] + r * Math.sin(a)] })
      const log = o => {
        const f = add(o, Z), lo = za + Math.PI / 2, hi = za - Math.PI / 2 // the two sides of the length: lo the lit one (up and right), hi the shaded
        const all = P([...arc(o, lo, lo + Math.PI), ...arc(f, hi, hi + Math.PI)])
        return poly("p", all) + poly("h", P([o, ...arc(o, lo, lo), ...arc(f, lo, za), f])) + poly("f", P([o, ...arc(o, hi, hi), ...arc(f, hi, za), f])) + poly("s", all)
      }
      const end = o => circle("p", ...o, r) + circle("s", ...o, r) + circle("t", ...o, r * 0.5) + circle("f", ...o, 0.05)
      const A = [-0.1, 0.42], B = [0.46, 0.42], C = [0.18, -0.05]
      return log(B) + log(A) + log(C) + end(B) + end(A) + end(C)
    })() },
  charcoal: { title: "charcoal", concept: "a little heap of it, black right through: a burnt length lying across two lumps, light catching their upper edges, a crack in each",
    svg: (() => {
      const M = aff(-0.02, -0.36, -14)
      const L1 = [[-0.6, -0.14], [-0.42, -0.27], [0.3, -0.28], [0.56, -0.2], [0.64, 0.02], [0.52, 0.23], [-0.2, 0.27], [-0.52, 0.2], [-0.66, 0.04]].map(M)
      const L2 = [[-0.78, 0.2], [-0.6, -0.04], [-0.22, 0.0], [0.0, 0.26], [-0.04, 0.6], [-0.4, 0.74], [-0.72, 0.58]]
      const L3 = [[0.1, 0.24], [0.34, 0.04], [0.68, 0.1], [0.82, 0.4], [0.64, 0.7], [0.24, 0.74], [0.04, 0.54]]
      const lump = (O, marks) => poly("ps", P(O)) + poly("p", P(O)) + poly("f", P(O)) + marks
      return lump(L1, ln("pt", M, [[-0.48, 0.0], [-0.38, -0.14], [0.22, -0.15]], [[0.3, 0.2], [0.27, 0.04], [0.38, -0.06]], [[-0.1, 0.25], [-0.08, 0.1]])) +
        lump(L2, path("pt", "M-0.66 0.28L-0.54 0.08L-0.28 0.11M-0.34 0.4L-0.22 0.5")) + lump(L3, path("pt", "M0.2 0.3L0.37 0.16L0.62 0.2M0.48 0.44L0.6 0.54L0.54 0.64"))
    })() },
  belt: { title: "belt", concept: "a belt of rope, knotted at one end, with the three stone heads slung from it: the cutter, the piercer and the crusher, each with its worked part in ink",
    svg: (() => {
      const run = bez([-0.8, -0.5], [-0.5, -0.12], [0.3, -0.12], [0.7, -0.44])
      // a head slung under the belt at p: its outline in its own measure (top first), and where down it the worked part starts
      const head = (p, out, from) => {
        const M = ([x, y]) => [p[0] + x * 0.9, p[1] + 0.16 + y * 0.9], all = P(out.map(M))
        return line(p[0], p[1], p[0], p[1] + 0.2) + poly("p", all) + poly("h", all) + poly("f", P(out.filter(q => q[1] >= from).map(M))) + poly("s", all)
      }
      const CUT = [[-0.09, 0], [0.09, 0], [0.2, 0.36], [0.16, 0.5], [0, 0.58], [-0.16, 0.5], [-0.2, 0.36]]
      const PIERCE = [[-0.09, 0], [0.09, 0], [0.13, 0.32], [0, 0.66], [-0.13, 0.32]]
      const CRUSH = [[-0.14, 0], [0.14, 0], [0.21, 0.36], [0.15, 0.52], [-0.15, 0.52], [-0.21, 0.36]]
      const k = run(1), tail = bez(k, [0.82, -0.3], [0.74, -0.12], [0.8, 0.02])
      return head(run(0.2), CUT, 0.36) + head(run(0.5), PIERCE, 0.32) + head(run(0.8), CRUSH, 0.36) +
        laid(tail, 0.05, { per: 0.14, sl: 0.1 }) + body("p", run, () => 0.125, 60) + laid(run, 0.09, { per: 0.2, sl: 0.16 }) + circle("p", ...k, 0.15) + circle("f", ...k, 0.11)
    })() },
  "carrying pole": { title: "carrying pole", concept: "a branch carried over the shoulder with a basket slung from each end on rope: the weave cut into the baskets, their hollows in half-tone",
    svg: (() => {
      const pole = bez([-0.84, -0.34], [-0.3, -0.62], [0.3, -0.7], [0.84, -0.56])
      const over = x => { let t = 0.5; for (let i = 0, lo = 0, hi = 1; i < 24; i++) { t = (lo + hi) / 2; pole(t)[0] < x ? (lo = t) : (hi = t) } return pole(t) } // the pole's point above x
      const seg = (p0, p1) => t => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]
      const basket = (cx, cy, rx) => {
        const ry = rx * 0.32, h = rx * 1.5, bw = rx * 0.64
        const BODY = `M${n(cx - rx)} ${n(cy)}C${n(cx - rx)} ${n(cy + h * 0.6)} ${n(cx - rx * 0.86)} ${n(cy + h * 0.86)} ${n(cx - bw)} ${n(cy + h)}A${n(bw)} ${n(ry * 0.6)} 0 0 0 ${n(cx + bw)} ${n(cy + h)}C${n(cx + rx * 0.86)} ${n(cy + h * 0.86)} ${n(cx + rx)} ${n(cy + h * 0.6)} ${n(cx + rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 0 1 ${n(cx - rx)} ${n(cy)}Z`
        const RIM = `M${n(cx - rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 1 ${n(cx + rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 1 ${n(cx - rx)} ${n(cy)}Z`
        const top = over(cx), dash = (x, y) => `M${n(cx + x - 0.06)} ${n(cy + y)}L${n(cx + x + 0.06)} ${n(cy + y)}`
        return laid(seg(top, [cx - rx * 0.9, cy]), 0.04, { per: 0.14, sl: 0.09, caps: false }) + laid(seg(top, [cx + rx * 0.9, cy]), 0.04, { per: 0.14, sl: 0.09, caps: false }) +
          path("p", RIM) + path("h", RIM) + path("f", BODY) + path("ps", dash(-rx * 0.46, h * 0.42) + dash(rx * 0.3, h * 0.42) + dash(-rx * 0.1, h * 0.7) + dash(rx * 0.52, h * 0.7)) + path("s", RIM) + path("s", BODY)
      }
      const stub = pole(0.3)
      return basket(-0.48, 0.14, 0.3) + basket(0.5, 0.0, 0.3) + body("f", pole, t => 0.05 + 0.02 * Math.sin(Math.PI * t), 60) + circle("f", ...pole(0), 0.05) + circle("f", ...pole(1), 0.05) +
        taper("f", ...stub, ...add(stub, [-0.06, -0.2]), 0.05, 0.035) + circle("f", ...over(-0.48), 0.085) + circle("f", ...over(0.5), 0.085)
    })() },
  hide: { title: "hide", concept: "a hare's skin laid open, fur side up in half-tone: the four legs spread, the white scut left on",
    svg: (() => {
      const D = blobD(mirror(PELT))
      return path("p", D) + path("h", D) + path("s", D) + circle("p", 0, 0.66, 0.13) + circle("s", 0, 0.66, 0.13)
    })() },
  leather: { title: "leather", concept: "the skin tanned: smooth and dark right through, the lace holes still round its edge",
    svg: (() => {
      const Q = mirror(PELT)
      return path("f", blobD(Q)) + path("s", blobD(Q)) + alongInside(blobPts(Q), 22, 0.1, 0.5).map(([x, y]) => circle("p", x, y, 0.045)).join("")
    })() },
}
