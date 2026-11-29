import { circle, line, poly, path, n } from "../fv.mjs"
import { P, lens, lensA, body, bez, samp, curve, taper, thru, sine, swell, glint } from "../fv3.mjs"
export const family = "land4"

// v4 land = the ground a tile is, drawn new in the manner of the v4 items: a
// bold piece of that land filling the frame, its masses in ink, half-tone and
// bare paper, the detail cut into the ink. Each keeps inside the frame's
// circle, so the wide parts sit near the middle and the foot is rounded off.
const Pt = p => `${n(p[0])} ${n(p[1])}`
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
// a solid grass blade rooted at (x, b), h tall, its tip leaning by `lean`
const blade = (x, b, h, lean = 0, w = 0.05) => path("f", `M${n(x - w)} ${n(b)}Q${n(x + lean * 0.2)} ${n(b - h * 0.55)} ${n(x + lean)} ${n(b - h)}Q${n(x + lean * 0.4 + w)} ${n(b - h * 0.45)} ${n(x + w)} ${n(b)}Z`)
// a conifer of two tiers: apex (x, top), foot on y = b, half-width w
const spire = (x, top, b, w) => { const m = (top + b) / 2; return P([[x, top], [x + w * 0.62, m], [x + w * 0.3, m], [x + w, b], [x - w, b], [x - w * 0.3, m], [x - w * 0.62, m]]) }
// a head of seven petals round a pale ring and a dark eye
const daisy = (x, y, r, k = 7) => [...Array(k)].map((_, i) => lensA("f", x, y, r, -90 + (i * 360) / k, r * 0.2)).join("") + circle("p", x, y, r * 0.34) + circle("f", x, y, r * 0.17)
// an upright capsule: w wide, h tall, its top at (x, top)
const capD = (x, top, w, h) => { const r = w / 2; return `M${n(x - r)} ${n(top + r)}L${n(x - r)} ${n(top + h - r)}A${n(r)} ${n(r)} 0 0 0 ${n(x + r)} ${n(top + h - r)}L${n(x + r)} ${n(top + r)}A${n(r)} ${n(r)} 0 0 0 ${n(x - r)} ${n(top + r)}Z` }
// a line of waves from x0 to x1: pointed crests over round troughs, the troughs on y
const waves = (y, ph, x0 = -0.78, x1 = 0.78, amp = 0.2) => [...Array(97)].map((_, i) => { const x = x0 + ((x1 - x0) * i) / 96; return [x, y - amp * (1 - Math.abs(Math.sin(6 * x + ph)))] })
// …and a band of them, th thick
const band = (y, ph, x0, x1, th = 0.17) => P([...waves(y, ph, x0, x1), ...waves(y + th, ph, x0, x1).reverse()])
// the rounded foot a block of land or water stands on, right to left
const FOOT = [[0.78, 0.3], [0.7, 0.52], [0.5, 0.6], [-0.5, 0.6], [-0.7, 0.52], [-0.78, 0.3]]

export const icons = {
  plain: { title: "plain", concept: "open rolling ground: one rise in half-tone, one bare, the near turf in ink with its grass, and a daisy standing over it all",
    svg: (() => {
      const H2 = "M-0.8 0.3C-0.66 -0.1 -0.14 -0.28 0.3 0.3Z", TURF = "M-0.8 0.32C-0.5 0.16 0.4 0.14 0.8 0.32C0.82 0.46 0.74 0.56 0.56 0.6L-0.56 0.6C-0.74 0.56 -0.82 0.46 -0.8 0.32Z"
      return path("s", "M0.0 0.3C0.14 -0.06 0.62 -0.1 0.8 0.3") + path("p", H2) + path("h", H2) + path("s", "M-0.8 0.3C-0.66 -0.1 -0.14 -0.28 0.3 0.3") +
        path("s", "M0.26 0.22Q0.36 -0.06 0.3 -0.3") + lens("f", 0.3, 0.02, 0.6, -0.12, 0.08) + daisy(0.3, -0.48, 0.34) +
        blade(-0.6, 0.28, 0.46, -0.1, 0.055) + blade(-0.46, 0.26, 0.64, 0.02, 0.06) + blade(-0.32, 0.26, 0.42, 0.12, 0.055) + blade(0.6, 0.28, 0.26, 0.08) + blade(0.7, 0.3, 0.18, 0.1) +
        path("f", TURF) + path("pt", "M-0.42 0.47L-0.38 0.36M-0.32 0.47L-0.32 0.36M0 0.49L0.04 0.38M0.1 0.49L0.16 0.4M0.42 0.47L0.44 0.37")
    })() },
  river: { title: "river", concept: "a river coming down to you from between a far rise and a stand of firs, narrow far off and broad at your feet, dark with its ripples cut pale",
    svg: (() => {
      const c = thru([[0.08, -0.56], [0.04, -0.34], [-0.18, -0.12], [0.14, 0.1], [-0.04, 0.36], [-0.04, 0.62]]), w = t => 0.06 + 0.3 * t * t
      const HILL = "M-0.8 -0.34C-0.7 -0.62 -0.42 -0.62 -0.3 -0.34Z"
      return path("p", HILL) + path("h", HILL) + path("s", HILL) + poly("f", spire(0.46, -0.76, -0.34, 0.15)) + poly("f", spire(0.68, -0.62, -0.34, 0.11)) + line(0.3, -0.34, 0.8, -0.34) +
        body("f", c, w, 100) + sine("pt", -0.24, 0.1, 0.52, 0.022, 1, 16) + sine("pt", -0.08, 0.14, 0.34, 0.02, 1, 14) + sine("pt", 0.02, 0.16, 0.14, 0.015, 1, 12) +
        blade(-0.6, 0.14, 0.2, -0.04, 0.035) + blade(-0.5, 0.14, 0.26, 0.02, 0.04) + blade(-0.4, 0.14, 0.18, 0.06, 0.035) + blade(0.56, 0.38, 0.24, 0.02, 0.04) + blade(0.66, 0.38, 0.16, 0.06, 0.035) +
        path("t", "M-0.68 0.14L-0.3 0.14M0.48 0.38L0.74 0.38")
    })() },
  water: { title: "water", concept: "open water under a skyline: three long swells running side by side with clear water between, the far one a line, the next in half-tone, the near one in ink, and a fish clear of it for a moment",
    svg: (() => {
      // a swell from -x1 to x1 along y: every swell rises and falls in step, so the paper between them stays even
      const roll = (x1, y) => t => { const x = -x1 + 2 * x1 * t; return [x, y + 0.055 * Math.sin(x * 4 * Math.PI)] }
      const r2 = roll(0.7, 0.2), r3 = roll(0.66, 0.5)
      const far = x => `M${n(x - 0.1)} -0.24Q${n(x)} -0.32 ${n(x + 0.1)} -0.24`
      return line(-0.76, -0.42, 0.76, -0.42) + path("t", far(-0.46) + far(-0.02) + far(0.42)) + curve("s", roll(0.6, -0.06), 80) +
        body("h", r2, () => 0.085, 110) +
        body("f", r3, () => 0.1, 120) + circle("f", ...r3(0), 0.1) + circle("f", ...r3(1), 0.1) + path("pt", "M-0.34 0.5Q-0.24 0.44 -0.14 0.5") +
        lens("f", 0.2, -0.62, 0.56, -0.78, 0.09) + poly("f", P([[0.23, -0.62], [0.08, -0.68], [0.14, -0.5]])) + circle("p", 0.46, -0.76, 0.03) + circle("f", 0.06, -0.52, 0.028)
    })() },
  beach: { title: "beach", concept: "the sand and the wave that comes for it: a shell left on the slope, the wave curling over in ink",
    svg: (() => {
      const SAND = "M-0.8 0.44C-0.6 0.24 -0.2 0.2 0.14 0.36C0.28 0.44 0.36 0.52 0.4 0.6L-0.62 0.6C-0.74 0.6 -0.8 0.54 -0.8 0.44Z"
      const WAVE = "M0.16 0.56C0.36 0.4 0.42 0.12 0.2 -0.04C0.12 -0.1 0.04 -0.06 0.02 0.04C0.02 -0.26 0.3 -0.44 0.54 -0.32C0.78 -0.18 0.84 0.28 0.74 0.56Z"
      const H = [-0.42, 0.3], R = 0.38, rim = a => [H[0] + R * Math.cos(a * Math.PI / 180), H[1] + R * Math.sin(a * Math.PI / 180)]
      const SHELL = P([[H[0] - 0.08, H[1] + 0.02], ...[...Array(13)].map((_, i) => rim(-158 + i * 11.33)), [H[0] + 0.08, H[1] + 0.02]])
      return path("p", SAND) + path("s", SAND) + [[-0.6, 0.5], [-0.42, 0.46], [-0.24, 0.52], [-0.06, 0.44], [0.08, 0.52], [-0.5, 0.56], [-0.14, 0.56], [0.2, 0.56]].map(([x, y]) => circle("f", x, y, 0.024)).join("") +
        poly("f", SHELL) + poly("s", SHELL) + path("pt", [-140, -115, -90, -65, -40].map(a => `M${Pt(lerp(H, rim(a), 0.24))}L${Pt(lerp(H, rim(a), 0.9))}`).join("")) +
        path("f", WAVE) + path("ps", "M0.3 -0.2Q0.54 -0.22 0.62 0.1") + path("pt", "M0.5 0.46Q0.62 0.3 0.6 0.12") +
        circle("f", -0.06, -0.02, 0.035) + circle("f", -0.02, -0.18, 0.03) + circle("f", -0.16, 0.06, 0.025)
    })() },
  marsh: { title: "marsh", concept: "cattails standing in dark still water, their heads by turns in ink and half-tone, each doubled as a pale mark below",
    svg: (() => {
      const POND = "M-0.78 0.36Q0 0.26 0.78 0.36Q0.74 0.62 0 0.64Q-0.74 0.62 -0.78 0.36Z"
      const head = (cls, x, top, h) => path(cls, capD(x, top, 0.2, h))
      return lens("f", -0.2, 0.34, -0.66, -0.18, 0.06) + lens("f", 0.14, 0.34, 0.66, -0.06, 0.055) + lens("f", -0.06, 0.34, -0.14, -0.3, 0.045) +
        path("s", "M-0.3 0.34Q-0.37 -0.06 -0.34 -0.12M0.04 0.34Q-0.02 -0.2 0.02 -0.28M0.34 0.34Q0.4 0.1 0.38 0.02") +
        line(-0.34, -0.62, -0.34, -0.5, "t") + line(0.02, -0.8, 0.02, -0.68, "t") + line(0.38, -0.46, 0.38, -0.34, "t") +
        head("f", -0.34, -0.52, 0.42) + head("p", 0.02, -0.7, 0.44) + head("h", 0.02, -0.7, 0.44) + head("s", 0.02, -0.7, 0.44) + head("f", 0.38, -0.36, 0.38) +
        path("f", POND) + path("pt", "M-0.34 0.42L-0.34 0.56M0.02 0.42L0.02 0.6M0.38 0.42L0.38 0.54") + path("ps", "M-0.64 0.45Q-0.56 0.41 -0.48 0.45M0.14 0.52Q0.2 0.48 0.26 0.52M0.52 0.44Q0.58 0.41 0.64 0.44")
    })() },
  forest: { title: "forest", concept: "three trees on their ground: a broad crown in ink with its branches cut pale inside, a fir in half-tone, a small one bare",
    svg: (() => {
      const A = spire(-0.6, -0.22, 0.34, 0.19), B = spire(0.52, -0.62, 0.3, 0.27)
      const CROWN = [[-0.3, -0.22, 0.25], [-0.02, -0.44, 0.3], [0.16, -0.16, 0.24]]
      return line(-0.6, 0.34, -0.6, 0.5) + poly("p", A) + poly("s", A) + line(0.52, 0.3, 0.52, 0.5) + poly("p", B) + poly("h", B) + poly("s", B) +
        CROWN.map(([x, y, r]) => circle("p", x, y, r + 0.05)).join("") + taper("f", -0.08, 0.5, -0.08, 0.0, 0.09, 0.07, "none") + CROWN.map(([x, y, r]) => circle("f", x, y, r)).join("") +
        path("ps", "M-0.08 0.02L-0.08 -0.24M-0.08 -0.12L-0.26 -0.3M-0.08 -0.24L0.08 -0.4") + path("pt", "M-0.46 -0.28Q-0.4 -0.4 -0.28 -0.4M0.04 -0.64Q0.18 -0.62 0.22 -0.5M0.22 -0.28Q0.32 -0.22 0.32 -0.1") +
        path("f", "M-0.76 0.5Q0 0.4 0.76 0.5Q0.74 0.62 0.56 0.62L-0.56 0.62Q-0.74 0.62 -0.76 0.5Z")
    })() },
  mountain: { title: "mountain", concept: "a broad, broken mountain: blunt crags along its top, the faces that catch the light in half-tone, the rest in ink with its cracks cut pale, loose rock at its foot",
    svg: (() => {
      const TOP = [[-0.8, 0.46], [-0.62, 0.08], [-0.5, 0.14], [-0.38, -0.3], [-0.26, -0.32], [-0.16, -0.1], [-0.02, -0.5], [0.1, -0.58], [0.22, -0.52], [0.3, -0.28], [0.42, -0.3], [0.54, 0.0], [0.64, -0.04], [0.8, 0.46]]
      const F1 = [[-0.8, 0.46], [-0.62, 0.08], [-0.5, 0.14], [-0.38, -0.3], [-0.32, -0.04], [-0.4, 0.46]], F2 = [[-0.16, -0.1], [-0.02, -0.5], [0.1, -0.58], [0.06, -0.2], [0.14, 0.12], [0.04, 0.46], [-0.2, 0.46], [-0.24, 0.12]]
      const ROCK = P([[-0.3, 0.46], [-0.26, 0.3], [-0.12, 0.26], [-0.04, 0.46]])
      return poly("f", P(TOP)) + poly("p", P(F1)) + poly("h", P(F1)) + poly("p", P(F2)) + poly("h", P(F2)) + poly("s", P(TOP)) +
        poly("s", P([[-0.38, -0.3], [-0.32, -0.04], [-0.4, 0.46]]), false) + poly("s", P([[0.1, -0.58], [0.06, -0.2], [0.14, 0.12], [0.04, 0.46]]), false) +
        path("ps", "M0.24 -0.34L0.3 -0.06L0.22 0.2") + path("pt", "M0.42 -0.06L0.5 0.24M0.3 -0.06L0.4 0.08M0.6 0.14L0.62 0.36M-0.3 -0.14L-0.22 0.1") +
        poly("p", ROCK) + poly("s", ROCK) + poly("f", P([[0.5, 0.46], [0.54, 0.34], [0.66, 0.36], [0.7, 0.46]]))
    })() },
  cliff: { title: "cliff", concept: "the land ends and drops sheer to the sea: a tall bluff in ink, its beds cut pale, a wind-bent tree on top, a nest of eggs on a ledge, a gull out over the half-tone water",
    svg: (() => {
      const FACE = [[0.06, -0.46], [0.2, -0.4], [0.1, -0.2], [0.16, -0.02], [0.3, 0.02], [0.14, 0.2], [0.2, 0.56]]
      const BLUFF = P([[-0.74, -0.4], ...FACE, [-0.62, 0.56], [-0.74, 0.34]]), SEA = P([[0.18, 0.34], [0.8, 0.34], [0.74, 0.5], [0.6, 0.56], [0.2, 0.56]])
      return poly("p", SEA) + poly("h", SEA) + line(0.2, 0.34, 0.8, 0.34) + swell(0.3, 0.74, 0.47, 0.03, 1.5, 0.05) +
        line(-0.46, -0.5, -0.46, -0.4) + poly("f", spire(-0.46, -0.84, -0.5, 0.15)) + blade(-0.2, -0.42, 0.16, -0.03, 0.035) + blade(-0.1, -0.44, 0.2, 0.04, 0.035) +
        poly("f", BLUFF) + poly("s", BLUFF) + path("ps", "M-0.62 -0.16L-0.2 -0.2M-0.36 0.06L0.04 0.02M-0.64 0.3L-0.3 0.28M-0.14 0.36L0.08 0.4") + path("pt", "M-0.1 -0.3L0.04 -0.3M-0.56 0.06L-0.46 0.06") +
        [0.3, 0.39, 0.48].map(x => `<ellipse class="p" cx="${x}" cy="-0.06" rx="0.042" ry="0.06"/><ellipse class="t" cx="${x}" cy="-0.06" rx="0.042" ry="0.06"/>`).join("") +
        path("f", "M0.2 -0.04Q0.39 0.14 0.58 -0.04L0.54 0.08Q0.39 0.16 0.24 0.08Z") +
        path("s", "M0.4 -0.5Q0.5 -0.64 0.58 -0.48Q0.68 -0.62 0.78 -0.52")
    })() },
  peak: { title: "peak", concept: "one steep summit above the weather: its near side in half-tone, its far side in ink, snow down from the tip, cloud lying against its flanks, and the glint of the metal it holds",
    svg: (() => {
      const A = [0.02, -0.84], OUT = [A, [0.2, -0.4], [0.3, -0.34], [0.46, 0.06], [0.58, 0.12], [0.74, 0.5], [-0.74, 0.5], [-0.6, 0.2], [-0.46, 0.14], [-0.4, -0.14], [-0.3, -0.1], [-0.14, -0.46]]
      const RIDGE = [[0.06, -0.44], [-0.02, -0.1], [0.08, 0.2], [0.02, 0.5]], SL = [-0.2, -0.3], SR = [0.3, -0.34], ZIG = [[-0.1, -0.44], [-0.02, -0.26], [0.08, -0.44], [0.18, -0.26]]
      const cloud = (x, y, k) => `M${n(x - 0.3 * k)} ${n(y)}C${n(x - 0.3 * k)} ${n(y - 0.14 * k)} ${n(x - 0.14 * k)} ${n(y - 0.18 * k)} ${n(x - 0.08 * k)} ${n(y - 0.1 * k)}C${n(x - 0.02 * k)} ${n(y - 0.26 * k)} ${n(x + 0.22 * k)} ${n(y - 0.22 * k)} ${n(x + 0.22 * k)} ${n(y - 0.06 * k)}C${n(x + 0.34 * k)} ${n(y - 0.08 * k)} ${n(x + 0.36 * k)} ${n(y + 0.08 * k)} ${n(x + 0.24 * k)} ${n(y + 0.08 * k)}L${n(x - 0.2 * k)} ${n(y + 0.08 * k)}C${n(x - 0.28 * k)} ${n(y + 0.08 * k)} ${n(x - 0.3 * k)} ${n(y + 0.04 * k)} ${n(x - 0.3 * k)} ${n(y)}Z`
      return poly("p", P(OUT)) + poly("h", P([A, ...RIDGE, ...OUT.slice(6)])) + poly("f", P([...OUT.slice(0, 6), ...[...RIDGE].reverse()])) + path("pt", "M0.34 0.1L0.42 0.4M0.52 0.26L0.58 0.44") +
        poly("p", P([A, OUT[11], SL, ...ZIG, SR, OUT[1]])) + poly("s", P(OUT)) + poly("s", P([SL, ...ZIG, SR]), false) + poly("s", P([ZIG[1], ...RIDGE.slice(1)]), false) +
        path("p", cloud(-0.48, 0.2, 1.1)) + path("s", cloud(-0.48, 0.2, 1.1)) + path("p", cloud(0.5, -0.02, 0.9)) + path("s", cloud(0.5, -0.02, 0.9)) + glint(0.5, -0.6, 0.19)
    })() },
  home: { title: "home", concept: "your own board, seen from outside its gate: a ring of stakes round bare ground, the far side in half-tone, the near side in ink, the one gate standing open and the centre's mark inside",
    svg: (() => {
      const H = 0.26, V = [...Array(6)].map((_, k) => [0.74 * Math.cos((k * Math.PI) / 3), 0.2 + 0.4 * Math.sin((k * Math.PI) / 3)])
      const G1 = [0.15, V[1][1]], G2 = [-0.15, V[2][1]]
      // a run of k stakes from a to b: a band H tall standing on the ground line, its top cut to points
      const stakes = (a, b, k) => { const top = []; for (let i = 0; i <= 2 * k; i++) { const q = lerp(b, a, i / (2 * k)); top.push([q[0], q[1] - H - (i % 2 ? 0.08 : 0)]) } return P([a, b, ...top]) }
      const joints = (a, b, k) => [...Array(k - 1)].map((_, i) => { const q = lerp(a, b, (i + 1) / k); return `M${Pt([q[0], q[1] - 0.05])}L${Pt([q[0], q[1] - H + 0.02])}` }).join("")
      const far = [[V[3], V[4], 4], [V[4], V[5], 6], [V[5], V[0], 4]], near = [[V[0], V[1], 4], [V[1], G1, 2], [G2, V[2], 2], [V[2], V[3], 4]]
      return far.map(([a, b, k]) => poly("p", stakes(a, b, k)) + poly("h", stakes(a, b, k)) + poly("s", stakes(a, b, k))).join("") +
        `<ellipse class="f" cx="0" cy="0.02" rx="0.11" ry="0.06"/>` + path("s", "M-0.15 0.6L-0.25 0.76M0.15 0.6L0.25 0.76") +
        near.map(([a, b, k]) => poly("f", stakes(a, b, k)) + poly("s", stakes(a, b, k)) + path("pt", joints(a, b, k))).join("") +
        taper("f", 0.15, 0.56, 0.15, 0.2, 0.055, 0.055) + taper("f", -0.15, 0.56, -0.15, 0.2, 0.055, 0.055)
    })() },
}
