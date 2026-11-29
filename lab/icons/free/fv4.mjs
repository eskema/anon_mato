// fv4.mjs — things the v4 families share (on top of fv.mjs and fv3.mjs): the
// rounded outline and the pelt drawn with it, and the drying line with what
// hangs from it. Everything here places its points itself, so nothing is scaled
// as a group and every pen keeps its width.
import { circle, arc, poly, path, polar, n } from "./fv.mjs"
import { P, lens, egg, body, bez, samp, tan, thru, drop } from "./fv3.mjs"

const Pt = p => `${n(p[0])} ${n(p[1])}`
const star = (cls, x, y, R, rot = -90, k = 0.45) => poly(cls, [...Array(10)].map((_, i) => polar(x, y, i % 2 ? R * k : R, rot + i * 36)))
// a path's coordinates scaled by k and moved by (tx, ty): the shape changes size, the pen keeps its width
const mapD = (d, k, tx = 0, ty = 0) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${n(k * x + tx)} ${n(k * y + ty)}`)

// a closed shape rounded through its corners: each corner pulls the outline toward it, the outline passes through the middle of each side
export const blobD = Q => { const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k = Q.length; return `M${Pt(m(Q[k - 1], Q[0]))}` + Q.map((q, i) => `Q${Pt(q)} ${Pt(m(q, Q[(i + 1) % k]))}`).join("") + "Z" }
// the same outline as points, and `count` points spaced evenly along it, each set `inset` inside it
export const blobPts = (Q, per = 12) => { const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k = Q.length, out = []; Q.forEach((q, i) => { const a = m(Q[(i + k - 1) % k], q), b = m(q, Q[(i + 1) % k]); for (let j = 0; j < per; j++) { const t = j / per, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * q[0] + t * t * b[0], u * u * a[1] + 2 * u * t * q[1] + t * t * b[1]]) } }); return out }
export const alongInside = (pts, count, inset, start = 0) => {
  const k = pts.length
  let area = 0
  for (let i = 0; i < k; i++) area += pts[i][0] * pts[(i + 1) % k][1] - pts[(i + 1) % k][0] * pts[i][1]
  const sg = area > 0 ? 1 : -1
  // the outline moved in by `inset`, then walked at even steps of its own length
  const In = pts.map((q, i) => { const a = pts[(i + k - 1) % k], b = pts[(i + 1) % k], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - sg * ((b[1] - a[1]) / l) * inset, q[1] + sg * ((b[0] - a[0]) / l) * inset] })
  const S = [0]
  for (let i = 1; i <= k; i++) S.push(S[i - 1] + Math.hypot(In[i % k][0] - In[i - 1][0], In[i % k][1] - In[i - 1][1]))
  const out = []
  for (let j = 0; j < count; j++) {
    const s0 = ((j + start) / count) * S[k]
    let i = 0
    while (i < k - 1 && S[i + 1] < s0) i++
    const a = In[i], b = In[(i + 1) % k], t = (s0 - S[i]) / (S[i + 1] - S[i] || 1)
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}
export const mirror = half => [...half, ...half.map(([x, y]) => [-x, y]).reverse()]
// THE PELT, neck up: the right half of its outline, top to bottom
export const PELT = [[0.13, -0.8], [0.2, -0.56], [0.5, -0.7], [0.8, -0.58], [0.7, -0.36], [0.4, -0.3], [0.3, -0.04], [0.42, 0.2], [0.74, 0.34], [0.8, 0.6], [0.56, 0.7], [0.32, 0.5], [0.14, 0.58]]

// THE DRYING LINE. A dried food hangs from it, as a cooked one sits on the skewer;
// dried and then cooked, it hangs from the line with the flame under it. What
// hangs is drawn through a HANG: full size under the middle of the line, or
// smaller and to the left to leave the flame its corner. Points go through it,
// so nothing scales but the drawing.
export const LINE = path("s", "M-0.88 -0.8Q0 -0.68 0.88 -0.8")
export const HANG = (k = 1, dx = 0) => { const M = ([x, y]) => [dx + k * x, -0.74 + k * (y + 0.74)]; M.k = k; return M }
export const WHOLE = HANG(), ASIDE = HANG(0.8, -0.22)
// …or sent through any map M
const mapPath = (d, M) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => Pt(M([+x, +y])))

// the fish hung by its tail, head down: the fresh fish with its belly drawn in and the ribs showing through
export const driedFish = M => {
  const F = ([x, y]) => M([0.02 + 0.84 * y, 0.1 - 0.84 * x]) // the fresh fish's frame (head at −x, back at −y), stood on its head
  const back = bez([-0.8, 0.06], [-0.6, -0.34], [0, -0.46], [0.44, -0.06]), belly = bez([-0.8, 0.06], [-0.5, 0.3], [0.1, 0.26], [0.44, -0.06]), mid = bez([-0.8, 0.06], [-0.4, -0.04], [0.1, -0.1], [0.44, -0.06])
  const T = 0.3, gt = back(T), gb = belly(T), gill = bez(gt, [gt[0] + 0.17, gt[1] + 0.12], [gb[0] + 0.15, gb[1] - 0.1], gb)
  const E = pts => P(pts.map(F)), BODY = [...samp(back, 40), ...samp(belly, 40).reverse()]
  const TAIL = [[0.36, -0.1], [0.84, -0.32], [0.72, -0.03], [0.86, 0.26], [0.36, 0.02]]
  const rib = (x, y0, y1) => `M${Pt(F([x, y0]))}L${Pt(F([x + 0.1, y1]))}`
  return path("s", `M${Pt(M([0, -0.74]))}L${Pt(F([0.7, -0.03]))}`) + poly("f", E(TAIL)) +
    poly("p", E(BODY)) + poly("f", E([...samp(back, 30, T, 1), ...samp(mid, 30, T, 1).reverse()])) + poly("f", E([...samp(back, 16, 0, T), ...samp(gill, 16), ...samp(belly, 16, 0, T).reverse()])) + poly("s", E(BODY)) +
    circle("p", ...F([-0.57, -0.04]), 0.08 * M.k) +
    path("pt", rib(-0.16, -0.3, -0.13) + rib(0.0, -0.32, -0.15) + rib(0.16, -0.28, -0.13)) + path("t", rib(-0.16, 0.02, 0.15) + rib(0.0, 0.0, 0.13) + rib(0.16, -0.02, 0.1))
}
// a haunch hung by its shank, as a ham is: dark, the cord wound round the shank, the skin cut back in a V, creased where it has drawn in
export const driedHaunch = M => {
  const c = thru([[0.04, -0.68], [0.06, -0.3], [0.0, 0.1], [-0.04, 0.42], [-0.02, 0.72]].map(M)), k = M.k
  const sm = v => v * v * (3 - 2 * v)
  const w = t => { const v = (t < 0.26 ? 0.07 : t < 0.72 ? 0.07 + 0.3 * sm((t - 0.26) / 0.46) : 0.37 * Math.sqrt(Math.max(0, 1 - ((t - 0.72) / 0.28) ** 2))) * k; return [v * 0.9, v * 1.1] }
  const off = (t, d) => { const [x, y] = c(t), [dx, dy] = tan(c, t); return [x - dy * d, y + dx * d] }
  const cut = t => `M${Pt(off(t - 0.012, 0.1 * k))}L${Pt(off(t + 0.012, -0.1 * k))}`
  return path("s", `M${Pt(M([0.04, -0.74]))}L${Pt(M([0.04, -0.6]))}`) + body("f", c, w) + circle("f", ...c(0), 0.085 * k) +
    poly("f", P([off(0.08, 0.125 * k), off(0.21, 0.125 * k), off(0.21, -0.125 * k), off(0.08, -0.125 * k)])) + path("pt", cut(0.115) + cut(0.145) + cut(0.175)) +
    path("ps", `M${Pt(off(0.44, 0.2 * k))}L${Pt(off(0.6, 0))}L${Pt(off(0.44, -0.24 * k))}`) +
    path("pt", `M${Pt(off(0.72, 0.2 * k))}Q${Pt(off(0.82, 0.24 * k))} ${Pt(off(0.92, 0.14 * k))}M${Pt(off(0.74, -0.08 * k))}Q${Pt(off(0.84, -0.04 * k))} ${Pt(off(0.93, -0.1 * k))}`)
}
// AN APPLE SLICE, cut down through the core, about (cx, cy): pale with its pips, or dark with the core cut pale
const HALF = "M0 -0.3C-0.1 -0.44 -0.46 -0.42 -0.46 -0.04C-0.46 0.26 -0.26 0.46 -0.08 0.44Q0 0.42 0 0.4Q0 0.42 0.08 0.44C0.26 0.46 0.46 0.26 0.46 -0.04C0.46 -0.42 0.1 -0.44 0 -0.3Z"
const CORE = "M0 -0.2C-0.2 -0.1 -0.2 0.22 0 0.32C0.2 0.22 0.2 -0.1 0 -0.2"
const slice = (cx, cy, k) => path("p", mapD(HALF, k * 1.22, cx, cy)) + path("s", mapD(HALF, k, cx, cy)) + path("t", mapD(CORE, k, cx, cy)) +
  egg("f", cx - 0.09 * k, cy + 0.07 * k, 0.09 * k, 0.13 * k, 0.06 * k, -20) + egg("f", cx + 0.09 * k, cy + 0.07 * k, 0.09 * k, 0.13 * k, 0.06 * k, 20)
// a pear shrunk dark and creased, hanging by its stalk, and a slice of apple on a thread beside it
const PEAR = "M-0.2 -0.56C-0.36 -0.56 -0.4 -0.38 -0.42 -0.2C-0.46 0.02 -0.68 0.12 -0.68 0.4C-0.68 0.64 -0.48 0.78 -0.24 0.78C0 0.78 0.2 0.64 0.2 0.4C0.2 0.12 0 0.02 -0.02 -0.2C-0.04 -0.38 -0.06 -0.56 -0.2 -0.56Z"
export const driedFruit = M => {
  const m = d => mapPath(d, ([x, y]) => M([0.74 * x - 0.22, 0.74 * y + 0.02])), sc = M([0.42, 0.22])
  return path("s", m("M-0.2 -0.54L-0.2 -1.03")) + path("f", m(PEAR)) +
    path("pt", m("M-0.56 0.38Q-0.58 0.16 -0.44 0.02M-0.42 0.54Q-0.46 0.32 -0.34 0.14M-0.26 0.66Q-0.3 0.46 -0.2 0.3")) +
    path("s", `M${Pt(M([0.42, -0.74]))}L${Pt(M([0.42, 0.02]))}`) + slice(...sc, 0.72 * M.k)
}
// the sprig hung upside down: its three berries shrunk and creased, strung down it by turns left and right, one in each tone, each still wearing its crown
export const driedBerries = M => {
  const k = M.k, q = (...pts) => pts.map(p => Pt(M(p))).join(" ")
  const E = (cls, [x, y], r, rot) => `<ellipse class="${cls}" cx="${n(x)}" cy="${n(y)}" rx="${n(r)}" ry="${n(r * 0.84)}" transform="rotate(${rot} ${n(x)} ${n(y)})"/>`
  const a = M([-0.25, -0.12]), b = M([0.27, 0.17]), c = M([-0.13, 0.5])
  return path("s", `M${q([0, -0.74])}C${q([0, -0.5], [0.06, -0.2], [0, 0.0])}M${q([0.02, -0.4])}L${q([-0.12, -0.32])}M${q([0.03, -0.12])}L${q([0.14, -0.02])}M${q([0, 0.0])}Q${q([-0.04, 0.16], [-0.1, 0.28])}`) +
    lens("f", ...M([0.05, -0.55]), ...M([0.5, -0.6]), 0.07 * k) +
    E("p", a, 0.3 * k, 20) + E("f", a, 0.25 * k, 20) + star("p", a[0] - 0.03 * k, a[1] + 0.08 * k, 0.09 * k, -100) + arc("pt", a[0], a[1], 0.15 * k, 200, 265) +
    E("p", b, 0.3 * k, -25) + E("h", b, 0.24 * k, -25) + E("s", b, 0.24 * k, -25) + star("f", b[0] + 0.03 * k, b[1] + 0.07 * k, 0.09 * k, -80) +
    E("p", c, 0.32 * k, 8) + E("s", c, 0.26 * k, 8) + star("f", c[0], c[1] + 0.08 * k, 0.1 * k) + arc("t", c[0], c[1], 0.14 * k, 215, 300)
}

// SALT (RULES 105). A grain is a little cube: a square turned about its middle,
// half-side r. A PINCH is three of them laid on a drawing about (x, y) — top
// left by default, across the frame from a cooked food's flame — each with a
// cut round it, so it reads on ink and on paper alike.
export const grain = (cls, x, y, r, rot = 0) => poly(cls, P([0, 90, 180, 270].map(a => polar(x, y, r * Math.SQRT2, a + 45 + rot))))
const PINCH = [[0, 0, 0.09, 15], [0.21, 0.1, 0.07, -20], [0.03, 0.23, 0.065, 35]]
export const pinch = (x = -0.6, y = -0.6) =>
  PINCH.map(([dx, dy, r, rot]) => grain("p", x + dx, y + dy, r * 1.75, rot)).join("") + PINCH.map(([dx, dy, r, rot]) => grain("f", x + dx, y + dy, r, rot)).join("")
