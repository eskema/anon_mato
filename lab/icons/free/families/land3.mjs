import { circle, line, arc, poly, path, polar, n } from "../fv.mjs"
import { P, swell, sine } from "../fv3.mjs"
import { icons as V2 } from "./land2.mjs"
export const family = "land3"

// v3 = v2 made to read small. Marsh, forest, mountain and peak are v2's own
// drawings, untouched. The rest keep v2's idea and its detail, redrawn with
// fewer and larger parts and clear paper between them: at 16px a gap under a
// pen wide closes up and a hatch goes grey, so the shape has to be carried by
// solid ink and the detail cut into it.
const G = 0.3, X = 0.8
const ground = (a = -X, b = X) => line(a, G, b, G)
const Pt = (x, y) => `${n(x)} ${n(y)}`
// a solid grass blade rooted at (x, b), leaning to (x + lean, b - h)
const blade = (x, w, lean, h, b = G) => path("f", `M${n(x - w)} ${b}Q${n(x + lean * 0.15)} ${n(b - h * 0.55)} ${n(x + lean)} ${n(b - h)}Q${n(x + lean * 0.35 + w)} ${n(b - h * 0.45)} ${n(x + w)} ${b}Z`)
const spire = (cls, x, b, h, w) => poly(cls, P([[x - w, b], [x, b - h], [x + w, b]]))
// a spire on a trunk, standing on the line y = b
const tree = (x, b, h, w) => spire("f", x, b - 0.06, h - 0.06, w) + line(x, b - 0.08, x, b)
const gull = (x, y, s = 1) => path("f", `M${Pt(x, y)}Q${Pt(x + 0.12 * s, y - 0.12 * s)} ${Pt(x + 0.24 * s, y + 0.02 * s)}Q${Pt(x + 0.36 * s, y - 0.12 * s)} ${Pt(x + 0.48 * s, y)}Q${Pt(x + 0.36 * s, y - 0.04 * s)} ${Pt(x + 0.24 * s, y + 0.1 * s)}Q${Pt(x + 0.12 * s, y - 0.04 * s)} ${Pt(x, y)}Z`)
const starPts = (x, y, R, rot = -90) => [...Array(10)].map((_, i) => polar(x, y, i % 2 ? R * 0.4 : R, rot + i * 36))
// a starfish: a fat five-armed star, its tips rounded by the pen, a paper eye
const starfish = (x, y, R, rot = -90) => poly("f", starPts(x, y, R, rot)) + poly("s", starPts(x, y, R, rot)) + circle("pt", x, y, R * 0.2)
// a daisy: k fat petals round a paper ring and a solid eye
const daisy = (x, y, r, k = 6) => [...Array(k)].map((_, i) => `<ellipse class="f" cx="0" cy="${n(-r * 0.58)}" rx="${n(r * 0.3)}" ry="${n(r * 0.42)}" transform="translate(${n(x)} ${n(y)}) rotate(${n(i * 360 / k)})"/>`).join("") + circle("p", x, y, r * 0.3) + circle("f", x, y, r * 0.15)
// v1's curling wave with its foot at (ax, ay), scaled k without scaling the pen
const curl = (ax, ay, k) => {
  const q = (x, y) => Pt(ax + (x - 0.3) * k, ay + (y - 0.25) * k)
  return path("f", `M${q(0.05, 0.17)}A${n(0.3 * k)} ${n(0.3 * k)} 0 1 1 ${q(0.62, -0.01)}A${n(0.16 * k)} ${n(0.16 * k)} 0 1 0 ${q(0.3, -0.01)}L${q(0.3, 0.25)}Z`) +
    arc("pt", ax + 0.035 * k, ay - 0.17 * k, 0.2 * k, 196, 318)
}

export const icons = {
  plain: { title: "plain", concept: "one daisy stands above the grass: open ground, easy going",
    svg: ground() + blade(-0.68, 0.06, 0.06, 0.24) + blade(-0.5, 0.07, 0.08, 0.42) + blade(-0.3, 0.06, 0.06, 0.28) + blade(0.52, 0.07, 0.08, 0.34) + blade(0.7, 0.06, 0.05, 0.22) +
      line(0, G, 0, -0.1) + path("f", `M0 0.14Q0.04 -0.1 0.42 -0.14Q0.36 0.16 0 0.14Z`) + path("pt", `M0.07 0.09Q0.18 -0.02 0.33 -0.08`) + daisy(0, -0.4, 0.46) },
  river: { title: "river", concept: "one swell runs between two banks, and the far bank's trees are right there",
    svg: line(-X, -0.36, X, -0.36) + tree(-0.4, -0.36, 0.5, 0.2) + tree(0.02, -0.36, 0.36, 0.14) + tree(0.46, -0.36, 0.44, 0.17) + swell(-0.64, 0.64, -0.03, 0.05, 2, 0.085) + ground() },
  water: { title: "water", concept: "the ground line itself goes soft, and nothing stands beyond the swells",
    svg: swell(-0.42, 0.42, G - 0.64, -0.06, 1.5, 0.085) + swell(-0.68, 0.68, G - 0.32, 0.07, 2.5, 0.1) + sine("s", -X, X, G, 0.055, 2.5, 80, Math.PI) +
      sine("t", 0.36, 0.7, G - 0.56, 0.025, 1, 24) + sine("t", -0.7, -0.4, G - 0.52, 0.025, 1, 24) + sine("t", -0.3, 0.3, G - 0.15, 0.025, 1.5, 24) },
  beach: { title: "beach", concept: "a starfish left on the sand, and the wave that left it curling in again",
    svg: ground() + curl(0.3, 0.26, 1.45) + starfish(-0.5, G - 0.3, 0.28, -82) },
  marsh: V2.marsh,
  forest: V2.forest,
  mountain: V2.mountain,
  cliff: { title: "cliff", concept: "the rock drops sheer and cracked into the swell; one tree on top, and you look down on the gull",
    svg: (() => {
      const T = -0.6, face = [[-0.3, T], [-0.12, -0.42], [-0.2, -0.2], [-0.08, 0.02], [-0.16, G]]
      return path("f", `M0.8 ${G}V${T}${face.map(p => "L" + Pt(...p)).join("")}Z`) + poly("s", P([[0.8, T], ...face]), false) +
        path("ps", "M0.12 -0.6L0.16 -0.3L0.08 -0.06") + path("ps", "M0.46 -0.6L0.42 -0.38") + path("pt", "M0.3 -0.2L0.34 0.1M0.6 -0.3L0.56 0.02M-0.02 0.0L0.02 0.2") +
        tree(0.6, T, 0.28, 0.1) + ground() + sine("s", -0.76, -0.3, 0.08, 0.045, 1.5, 32) + gull(-0.82, -0.4, 1.0)
    })() },
  peak: V2.peak,
}
