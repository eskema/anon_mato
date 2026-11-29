// fv3.mjs — shared shapes for the v3 families (on top of fv.mjs). Mostly the
// helpers v1 and v2 each kept privately, gathered so v3 draws with one kit.
import { path, poly, polar, circle, line, n } from "./fv.mjs"
export const P = list => list.map(([x, y]) => [n(x), n(y)])
export const g = (t, s) => `<g transform="${t}">${s}</g>`
// a lens between two points, bulging h to one side and h2 to the other
export const lens = (cls, x1, y1, x2, y2, h, h2 = h) => {
  const c = Math.hypot(x2 - x1, y2 - y1), r = (c * c / 4 + h * h) / (2 * Math.abs(h)), r2 = (c * c / 4 + h2 * h2) / (2 * Math.abs(h2))
  return path(cls, `M${n(x1)} ${n(y1)}A${n(r)} ${n(r)} 0 0 1 ${n(x2)} ${n(y2)}A${n(r2)} ${n(r2)} 0 0 1 ${n(x1)} ${n(y1)}Z`)
}
export const lensA = (cls, cx, cy, len, ang, h, h2 = h) => lens(cls, cx, cy, ...polar(cx, cy, len, ang), h, h2)
// an egg: two half-ellipses meeting at the widest line (t = top height, b = bottom height)
export const egg = (cls, cx, cy, w, t, b, rot = 0) =>
  g(`translate(${cx} ${cy}) rotate(${rot})`, path(cls, `M${-w / 2} 0A${w / 2} ${t} 0 0 1 ${w / 2} 0A${w / 2} ${b} 0 0 1 ${-w / 2} 0Z`))
// a circle joined to a point by its two tangents
export const drop = (cls, cx, cy, r, px, py) => {
  const d = Math.hypot(cx - px, cy - py), psi = Math.atan2(py - cy, px - cx), b = Math.acos(r / d)
  const [x1, y1] = [cx + r * Math.cos(psi + b), cy + r * Math.sin(psi + b)], [x2, y2] = [cx + r * Math.cos(psi - b), cy + r * Math.sin(psi - b)]
  return path(cls, `M${n(px)} ${n(py)}L${n(x1)} ${n(y1)}A${n(r)} ${n(r)} 0 1 1 ${n(x2)} ${n(y2)}Z`)
}
// ── curves ────────────────────────────────────────────────────────────
export const bez = (p0, p1, p2, p3) => t => {
  const u = 1 - t
  return [0, 1].map(i => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i])
}
// Catmull-Rom through points, as f(t)
export const thru = Q => t => {
  const m = Q.length - 1, u = Math.max(0, Math.min(t * m, m - 1e-9)), i = Math.floor(u), s = u - i
  const p0 = Q[Math.max(0, i - 1)], p1 = Q[i], p2 = Q[i + 1], p3 = Q[Math.min(m, i + 2)]
  return [0, 1].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * s + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * s * s + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * s * s * s))
}
export const tan = (f, t) => {
  const [x1, y1] = f(Math.max(0, t - 1e-3)), [x2, y2] = f(Math.min(1, t + 1e-3)), l = Math.hypot(x2 - x1, y2 - y1) || 1
  return [(x2 - x1) / l, (y2 - y1) / l]
}
export const samp = (f, k = 90, a = 0, b = 1) => [...Array(k + 1)].map((_, i) => f(a + ((b - a) * i) / k))
export const curve = (cls, f, k = 90, a = 0, b = 1) => poly(cls, P(samp(f, k, a, b)), false)
// the outline of a body along the centreline f; w(t) is its half-width, or [left, right]
export const bodyPts = (f, w, k = 120, a = 0, b = 1) => {
  const L = [], R = []
  for (let i = 0; i <= k; i++) {
    const t = a + ((b - a) * i) / k, [x, y] = f(t), [dx, dy] = tan(f, t)
    let ww = w(t); if (!Array.isArray(ww)) ww = [ww, ww]
    L.push([x - dy * ww[0], y + dx * ww[0]]); R.push([x + dy * ww[1], y - dx * ww[1]])
  }
  return [...L, ...R.reverse()]
}
export const body = (cls, f, w, k = 120, a = 0, b = 1) => poly(cls, P(bodyPts(f, w, k, a, b)))
export const length = (f, k = 300) => { let L = 0, p = f(0); for (let i = 1; i <= k; i++) { const q = f(i / k); L += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q } return L }
// arc-length lookup: { L, tAt(s) }
export const arclen = (f, k = 400) => {
  const S = [0]; let p = f(0)
  for (let i = 1; i <= k; i++) { const q = f(i / k); S.push(S[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); p = q }
  const L = S[k]
  const tAt = s => { s = Math.max(0, Math.min(L, s)); let i = 0; while (i < k - 1 && S[i + 1] < s) i++; const d = S[i + 1] - S[i]; return (i + (d ? (s - S[i]) / d : 0)) / k }
  return { L, tAt }
}
export const sineP = (x0, x1, y, amp, waves, k = 64, ph = 0) => [...Array(k + 1)].map((_, i) => { const t = i / k; return [n(x0 + (x1 - x0) * t), n(y + amp * Math.sin(ph + t * waves * 2 * Math.PI))] })
export const sine = (cls, ...a) => poly(cls, sineP(...a), false)
// a swell: a solid sine ribbon that tapers to a point at both ends
export const swell = (x0, x1, y, amp, waves, hw, cls = "f") =>
  body(cls, t => [x0 + (x1 - x0) * t, y + amp * Math.sin(t * waves * 2 * Math.PI)], t => hw * Math.pow(Math.sin(Math.PI * t), 0.6), 160)
// ── arcs through points ───────────────────────────────────────────────
export const circ3 = ([ax, ay], [bx, by], [cx, cy]) => {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d
  return [ux, uy, Math.hypot(ax - ux, ay - uy)]
}
// the arc A→B that passes through M, sampled
export const arcPts = (A, B, M, k = 40) => {
  const [cx, cy, r] = circ3(A, M, B), norm = a => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
  const a0 = Math.atan2(A[1] - cy, A[0] - cx), a1 = Math.atan2(B[1] - cy, B[0] - cx), am = Math.atan2(M[1] - cy, M[0] - cx)
  const span = norm(am - a0) < norm(a1 - a0) ? norm(a1 - a0) : -norm(a0 - a1)
  return samp(t => [cx + r * Math.cos(a0 + span * t), cy + r * Math.sin(a0 + span * t)], k)
}
// a two-arc lens from N to X, its upper arc through U and its lower through D
export const lensPoly = (N, X, U, D) => [...arcPts(N, X, U), ...arcPts(X, N, D).slice(1, -1)]
// an elliptical arc (degrees), as a polyline
export const ellPts = (cx, cy, rx, ry, rotd, a0, a1, k = 40) => samp(t => {
  const a = (a0 + (a1 - a0) * t) * Math.PI / 180, x = rx * Math.cos(a), y = ry * Math.sin(a), r = rotd * Math.PI / 180
  return [cx + x * Math.cos(r) - y * Math.sin(r), cy + x * Math.sin(r) + y * Math.cos(r)]
}, k)
export const ellArc = (cls, cx, cy, rx, ry, rotd, a0, a1, k = 40) => poly(cls, P(ellPts(cx, cy, rx, ry, rotd, a0, a1, k)), false)
// ── small vector algebra ──────────────────────────────────────────────
export const unit = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
export const add = (p, v, k = 1) => [p[0] + v[0] * k, p[1] + v[1] * k]
export const rotv = (v, a) => { const r = a * Math.PI / 180; return [v[0] * Math.cos(r) - v[1] * Math.sin(r), v[0] * Math.sin(r) + v[1] * Math.cos(r)] }
// ── things ────────────────────────────────────────────────────────────
// a tapered stick; round = which ends get a round cap ("both", "tip", "none")
export const taper = (cls, x1, y1, x2, y2, w1, w2, round = "both") => {
  const l = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / l, ny = (x2 - x1) / l
  return poly(cls, P([[x1 + nx * w1, y1 + ny * w1], [x2 + nx * w2, y2 + ny * w2], [x2 - nx * w2, y2 - ny * w2], [x1 - nx * w1, y1 - ny * w1]])) +
    (round !== "none" ? circle(cls, x2, y2, w2) : "") + (round === "both" ? circle(cls, x1, y1, w1) : "")
}
// a laid rope: a solid band of half-width W along f, its strands cut slanting across in paper, the ends rounded
export const laid = (f, W, { per = 0.17, sl = 0.24, bow = 0.2, cut = "pt", caps = true, a = 0, b = 1 } = {}) => {
  const { L, tAt } = arclen(f)
  const at = (s, u) => { const t = tAt(s), [x, y] = f(t), [dx, dy] = tan(f, t); return [x - dy * W * u, y + dx * W * u] }
  let o = poly("f", P(bodyPts(f, () => W, 160, a, b))) + (caps ? circle("f", ...f(a), W) + circle("f", ...f(b), W) : "")
  for (let s0 = per * 0.6; s0 < L - per * 0.3; s0 += per) {
    const t0 = tAt(s0); if (t0 < a || t0 > b) continue
    const B = [...Array(9)].map((_, i) => { const u = -1 + i / 4; return [s0 + (sl / 2) * u + bow * per * (1 - u * u), u] }).filter(([s]) => s > 0.01 && s < L - 0.01)
    if (B.length > 1) o += poly(cut, P(B.map(([s, u]) => at(s, u * 1.15))), false)
  }
  return o
}
// a four-point glint
export const glint = (cx, cy, r, k = 0.3) => poly("f", [...Array(8)].map((_, i) => polar(cx, cy, i % 2 ? r * k : r, -90 + i * 45)))
export const capsule = (cls, x, y, w, h) => `<rect class="${cls}" x="${n(x - w / 2)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(w / 2)}"/>`
