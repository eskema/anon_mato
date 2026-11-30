// Rendering for the hex-grid screen. Pure presentation: reads the sim (and
// the controller's ui state — hover, pending waits, replay, menu) and draws.
// Pixels never decide sim outcomes; anything topological comes from sim.js.
//
// The view is one continuous hex field: the board's interior, the one-tile
// RIVER around it (the parent grid's edges/vertices as tiles), and the
// neighbouring boards' facing rows beyond — everything on the same lattice.

import { theme, arrowTip, easeSplit, clickPulse } from "./draw.js"
import { DIRS } from "./world.js"
import * as Hex from "./hex.js"
import { RINGS, RIVER_RING, VIEW_RING, BASE_DEPTH, WATER_LEVEL, spotAt, SPOT_C, SPOT_E, edgeOf, LATTICE, triOf, triAt, CORNER_TRIS, cornerKey, triCorners, STAT_NAMES, LESSON_COST, SKILL_CAP, MASTERY, SKILL_INFO, RESOURCES, RECIPES, BOATS, COMBOS, COOK_SERVINGS, EAT_CAP, tagOf, defOf, dishOf, potKind, gateEdgeFor } from "./sim.js"
import { drawIcon, SKILL_ICON } from "./icons.js"
import { drawItemIcon, hasItemIcon, itemIconInk } from "./itemicons.js"
import { sunState, moonState, drawMoon, INTRADAY_AXIS, skillWheelPos, hhmm } from "./clock.js"
import { ZOOM_RATE } from "./zoom.js"
import { KEYS } from "./keys.js"
import { drawFigure as drawJointedFigure, figureJoints, tiltView, hatchHead, TOKEN_OUTLINE, SKELETON, POSES, traceBody, BODY_ROUND, FIG_EYE } from "./figure.js" // aliased: the frame has a drawFigure of its own (the player on the map)
import { drawThing, hasThing, boxOf } from "./things.js"
import { createHexMap, hexInstances, sunShadow, REGROW_PX } from "./glmap.js"

const key = Hex.key
const eq = Hex.equals

// a figure's display NAME — a placeholder read straight off the key: three
// consonant-vowel syllables from the pubkey's first three bytes. Derivable
// by anyone, like everything else about the world's people.
const NAME_C = "bcdfghjklmnprstv"
const NAME_V = "aeiou"
export function npcName(pubkey) {
  let s = ""
  for (let i = 0; i < 3; i++) {
    const b = parseInt(pubkey.slice(i * 2, i * 2 + 2), 16)
    s += NAME_C[b >> 4] + NAME_V[(b & 15) % 5]
  }
  return s[0].toUpperCase() + s.slice(1)
}

// …and a figure's COLOUR, read the same way: the key's first three bytes ARE
// the hex colour (#rrggbb). Derivable by anyone, like the name — every board
// centre wears its own figure's colour (2026-08-10).
export const keyColor = pubkey => (pubkey ? "#" + pubkey.slice(0, 6) : null)

// home's own ground: ONE flat light grey, opaque (2026-08-28). It used to be
// paper at 0.55, which meant the map and the menu composited it over different
// backgrounds and it came out as two shades. A solid colour has nothing to
// compose against, so a grown copy of the tile is exactly the tile.
const HOME_GREY = "#d8d8d8"

// ONE WATER: the sea, the river between boards and the streams all wear this
// blue — the contours tell a tile's depth, the shore line where it meets land
export const WATER = "rgb(81,139,191)"
// biome palette (matches world.html) — the derived land's look in play
const BIOME_RGB = {
  beach: [217, 197, 138],
  marsh: [88, 152, 133], // wet teal — reads soggy, well apart from forest's leaf green
  plain: [143, 191, 94],
  forest: [51, 105, 30],
  mountain: [138, 135, 125],
  cliff: [93, 106, 114],
  peak: [240, 237, 228]
}
export const STREAM_W = 0.14 // a stream's stroke, in tile radii
// the walls: half their 3px stroke keeps them inside the tile, and WALL_GAP
// (× tile, so it holds at any zoom) then stands them BACK off the edge — the
// wall reads as built on the ground rather than painted on the border
export const WALL_GAP = 0.08
// a river's ripples with its texture off: its own blue lifted toward white
export const RIVER_RIPPLE = "rgb(150,196,236)"
const lerpRGB = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t)
]
// shade an rgb toward white (f>0) or black (f<0), |f|<=1
const shadeRGB = (c, f) => (f >= 0 ? lerpRGB(c, [255, 255, 255], f) : lerpRGB(c, [0, 0, 0], -f))

// THE BOARD'S FRAME in a window L: everything below the status line
function gridFrame(L) {
  const top = 28 // room for the status line at the very top
  const h = Math.max(50, L.h - top)
  return { w: L.w, h, cx: L.w / 2, cy: top + h / 2 }
}
// THE GAME'S TILE AT 1:1 in a frame — the view's own unit (the renderer's
// baseSize). Above the base the river ring + neighbour rows are part of the
// view — fit them. (Slimmer margins than the interior-only days: two real
// rings joined a fixed fit, so every reclaimable pixel goes back to the board.)
const tileFit = (fr, sim) => {
  const d = DISPLAY.get(sim.orient())
  const ext = sim.depth() > BASE_DEPTH ? d.extView : d.ext
  return Math.min((0.48 * fr.w) / ext.hx, (0.48 * fr.h) / ext.hy)
}
// …for a window L ({ w, h }): what the GPU map scales its lines from
export const baseTileSize = (L, sim) => tileFit(gridFrame(L), sim)

// WHAT A TILE WEARS, read straight off the sim — the GPU map (lib/glmap.js)
// draws it, and the menu reads home's rule off it. Home is ONE flat light
// grey, our own centre in our angle's hue; a river wears the water; any other
// board's centre its figure's key colour; the rest their biome.
export function tileDressOf(sim, h) {
  const bh0 = sim.boardHexOf(h)
  if (bh0 && !bh0[0] && !bh0[1])
    return !h[0] && !h[1]
      ? { fill: `hsl(${sim.angle()} 70% 55%)`, alpha: 1, rule: true } // our own centre
      : { fill: HOME_GREY, alpha: 1, rule: true } // the rest of home: one flat light grey
  if (sim.isRiver(h)) return { fill: WATER, alpha: 1 }
  if (bh0 && eq(sim.centreOf(bh0), h)) return { fill: keyColor(sim.npcAt(bh0)?.pubkey) || HOME_GREY, alpha: 1 }
  return { fill: biomeColor(sim.typeNameAt(h), sim.heightAt(h), sim.smoothAt(h)), alpha: 1 }
}

// A TILE'S COLOUR: FLAT per biome — one base per kind keeps neighbours of a
// type reading as one ground, and the contours alone say who stands taller (or
// sits deeper, for water)
export function biomeColor(biome) {
  if (biome === "water") return WATER
  const base = BIOME_RGB[biome]
  return base ? `rgb(${base[0]},${base[1]},${base[2]})` : null
}

// the identity view: a pubkey nibble rendered in the terrain palette — the
// key as land, same bands as the world (water <4, flats, mountains ≥12), so
// home reads in the world's visual language while showing WHO you are
export function nibbleColor(v) {
  const lerp = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t))
  let c
  if (v < 4) c = lerp([12, 68, 124], [91, 155, 216], v / 4)
  else if (v >= 12) c = lerp([138, 135, 125], [240, 237, 228], (v - 12) / 3)
  else c = lerp([143, 191, 94], [186, 117, 23], (v - 4) / 8)
  return `rgb(${c})`
}

// ── shared icon painters ───────────────────────────────────────────
// The player: a regular hexagon (half a tile wide) with a filled background
// plus three inner lines from alternating vertices to the center — reads as an
// iso cube (NOT shaded/3D). The inverted set reads as an open cube / floor
// (the home-centre special tile).
export function drawCube(ctx, cx, cy, size, ink, surface, startDeg, invert = false, alpha = 1) {
  const r = size * 0.5 // half the width of a grid tile
  const c = []
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i + startDeg)
    c.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
  }
  ctx.beginPath()
  c.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
  ctx.closePath()
  ctx.globalAlpha = alpha
  ctx.fillStyle = surface
  ctx.fill()
  ctx.strokeStyle = ink
  ctx.lineWidth = 1.5
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  ctx.stroke()
  for (const i of invert ? [1, 3, 5] : [0, 2, 4]) {
    ctx.beginPath()
    ctx.moveTo(c[i][0], c[i][1])
    ctx.lineTo(cx, cy)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

// THE NIGHT SKY — the 12 skill CONSTELLATIONS ringing the dial. The whole wheel
// rotates once a year (skillWheelPos) and only the crest arc pokes ABOVE the ring;
// stars = the level dots, lines = the LEARNED wedges (the dashed not-yet edges are
// left off). Night only, and MOON-washed — bright under a new moon, barely on a
// full one. Shared by the game clock and the styles test dial so they can't drift.
// `progressOf(i)` → { sides, filled, partial } for skill i; `shown(i)` → whether it's drawn at all.
export function drawSkillWheel(ctx, { cx, cy, R, size, day, sunAlt, moonIllum, ink, dotInk = ink, glyphInk = ink, progressOf, shown = () => true, w, h, fade = 1 }) {
  const iconR = size / 0.9
  const ringR = iconR * 0.9 // the level polygon's radius (= the menu ring's)
  const dotR = size * 0.04 // tinier stars in the sky — the menu ring's dots are bigger
  const lift = size * 1.3 // the tip floats the WHOLE featured figure a bit above the ring
  const sink = size * 1.2 // the body tucks just inside the ring — hidden in the sky, "nearly touching" in the menu
  const spout = 12 // teardrop sharpness — bigger = tighter tip, fewer skills diverge out
  const vis = Math.max(0, -sunAlt) * (1 - 0.85 * moonIllum) * fade // day / full moon → ~0; `fade` lets a caller bring the sky in
  if (vis <= 0.02) return
  ctx.save()
  // SHARP CLIP to OUTSIDE the ring — everything below the horizon is cut, so the
  // constellations rise cleanly over it (crest fully out, the rest cut away)
  ctx.beginPath()
  ctx.rect(0, 0, w, h)
  ctx.arc(cx, cy, R, 0, Math.PI * 2, true)
  ctx.clip("evenodd")
  for (let i = 0; i < 12; i++) {
    if (!shown(i)) continue // a skill not yet revealed has no constellation
    const { x, y, height, th, ux, uy } = skillWheelPos(i, { day, cx, cy, R, lift, sink, spout })
    if (height < -iconR) continue // whole figure tucked inside the ring → skip (the clip cuts the rest)
    const prog = progressOf(i)
    const rot = -th // the GLYPH's own spin: 0 (upright) exactly at its peak, winding as it rises/sets
    // the polygon does NOT spin with the year — it sits WHEEL-ANCHORED (rotated by
    // the outward unit u), phased so the growing edge's start vertex faces INWARD
    // (basis π): the exact orientation the menu ring keeps, so the two never differ.
    const off = Math.PI - (prog.filled / prog.sides) * Math.PI * 2
    const pts = []
    for (let k = 0; k < prog.sides; k++) {
      const ph = (k / prog.sides) * Math.PI * 2 + off
      const rx = ux * Math.cos(ph) - uy * Math.sin(ph)
      const ry = ux * Math.sin(ph) + uy * Math.cos(ph)
      pts.push([x + rx * ringR, y + ry * ringR])
    }
    ctx.strokeStyle = ink // the LEARNED wedges — solid + the partial fill, no dashed
    ctx.globalAlpha = vis
    ctx.lineWidth = 0.75 // thinner completed wedges in the sky
    ctx.beginPath()
    if (prog.sides === 1) {
      // the seed levels (0/1): the lone star's earned fraction closes as a ring
      const frac = Math.min(1, prog.filled + prog.partial)
      if (frac > 0.001) ctx.arc(pts[0][0], pts[0][1], dotR * 2.4, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2)
    } else
      for (let k = 0; k < prog.sides; k++) {
        let [ax, ay] = pts[k]
        let [bx, by] = pts[(k + 1) % prog.sides]
        if (prog.sides === 2) {
          // the two-dot line: each edge rides its own side of the segment
          const dxe = bx - ax
          const dye = by - ay
          const len = Math.hypot(dxe, dye) || 1
          ax += (-dye / len) * 1.6
          ay += (dxe / len) * 1.6
          bx += (-dye / len) * 1.6
          by += (dxe / len) * 1.6
        }
        if (k < prog.filled) {
          ctx.moveTo(ax, ay)
          ctx.lineTo(bx, by)
        } else if (k === prog.filled && prog.partial > 0.001) {
          ctx.moveTo(ax, ay)
          ctx.lineTo(ax + (bx - ax) * prog.partial, ay + (by - ay) * prog.partial)
        }
      }
    ctx.stroke()
    ctx.fillStyle = dotInk // stars = the level dots — the one part that stays BRIGHT at night
    for (const [px, py] of pts) {
      ctx.beginPath()
      ctx.arc(px, py, dotR, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.save() // only the GLYPH does the constellation rotation — the shape stays put
    ctx.translate(x, y)
    ctx.rotate(rot) // upright at the season's peak (th=0), winding as it rises/sets on the flanks
    // the icon shows FAINTLY — half the stars' strength, a figure you can just
    // make out behind its own constellation
    drawIcon(ctx, SKILL_ICON[STAT_NAMES[i]], 0, 0, iconR, glyphInk, vis * 0.5)
    ctx.restore()
  }
  ctx.restore() // drop the horizon clip
  ctx.globalAlpha = 1
}

// Two short barbs forming an open arrowhead at (tx,ty) opening back against (dx,dy).
export function arrowBarbs(ctx, tx, ty, dx, dy, s) {
  const a = Math.atan2(dy, dx)
  const w = 0.78 // barb half-angle — wider = more open
  ctx.beginPath()
  ctx.moveTo(tx - s * Math.cos(a - w), ty - s * Math.sin(a - w))
  ctx.lineTo(tx, ty)
  ctx.lineTo(tx - s * Math.cos(a + w), ty - s * Math.sin(a + w))
  ctx.stroke()
}

// Straight arrow through the button centre, pointing along (dx,dy).
export function drawArrowStraight(ctx, btn, dx, dy) {
  const len = btn.r * 0.6
  ctx.beginPath()
  ctx.moveTo(btn.x - dx * len, btn.y - dy * len)
  ctx.lineTo(btn.x + dx * len, btn.y + dy * len)
  ctx.stroke()
  arrowBarbs(ctx, btn.x + dx * len, btn.y + dy * len, dx, dy, btn.r * 0.5)
}

// Shaft that runs along the bottom then rounds up into a vertical shaft, pointing up —
// "get out to parent". Rounded-corner (arcTo) so the arrowhead sits on a clean vertical.
export function drawArrowUp(ctx, btn) {
  const r = btn.r
  const leftX = btn.x - r * 0.42
  const rightX = btn.x + r * 0.3
  const bottomY = btn.y + r * 0.42
  const topY = btn.y - r * 0.48
  ctx.beginPath()
  ctx.moveTo(leftX, bottomY)
  ctx.arcTo(rightX, bottomY, rightX, topY, r * 0.3) // along the bottom, round the corner up
  ctx.lineTo(rightX, topY)
  ctx.stroke()
  arrowBarbs(ctx, rightX, topY, 0, -1, r * 0.5) // head pointing up
}

export function hexCorners(cx, cy, size, startDeg) {
  const out = []
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i + startDeg)
    out.push({ x: cx + size * Math.cos(a), y: cy + size * Math.sin(a) })
  }
  return out
}

// ── the idioms setup borrows ────────────────────────────────────────
// Setup happens IN the game view: the tile it discovers IS the home centre,
// its status line IS the status line, its fog IS the fog. So the pieces both
// the frame and the intake screens draw live out here as plain functions —
// one definition, no lookalikes.

export const TITLE = "anon & mato"
// THE INTAKE'S LIGHT, on its black — module scope on purpose: helpers declared
// at draw scope cannot see the intake branch's own consts (2026-09-04)
const GLOW = "#e8eaf2"
// THE GAME FACE — Source Code Pro, shipped in fonts/ and loaded by index.html's
// @font-face. Everything the game types is this one family, canvas included; the
// fallbacks are monospace too, so a frame drawn before the webfont lands still
// has its columns square. Sizes are built off it so there's one place to change.
// REGULAR by default — Source Code Pro's semibold reads heavy at these sizes;
// the 600 face still ships for anything that wants weight (see the +/− sign).
export const FONT = '"Source Code Pro", ui-monospace, SFMono-Regular, Menlo, monospace'
export const gameFont = (px, weight = 400) => `${weight} ${px}px ${FONT}`
export const UI_FONT = gameFont(11) // the status line's type
export const UI_SEP = "  ·  " // …and what it puts between facts
export const UI_MARGIN = 14 // its inset from the corner

// A glyph centred on its own INK, not on the font's midline. `textBaseline =
// "middle"` centres the EM BOX, which is only the same thing for text that fills
// it — a lone +, − or digit sitting inside a shape lands visibly high (Source
// Code Pro's operators ride the math axis, ~8% of the size above the midline).
// Measure what will actually be drawn and shift by half its imbalance. Assumes
// the caller has set font/align/baseline (middle) and colour.
export function inkCentred(ctx, glyph, x, y) {
  const m = ctx.measureText(glyph)
  ctx.fillText(glyph, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
}

// The status line, top-left. `text` is the whole joined line.
export function statusLine(ctx, text, ink, alpha = 0.9) {
  ctx.font = UI_FONT
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"
  ctx.fillStyle = ink
  ctx.globalAlpha = alpha
  ctx.fillText(text, UI_MARGIN, UI_MARGIN)
  ctx.globalAlpha = 1
}

// THE DIAL — the day's clock rings the board at this radius, pinned to the
// frame centre. The sun and moon ride it, the sleep line IS it, and setup's
// angle ray is measured against it.
// THE RIVER RING'S CIRCUMCIRCLE (2026-08-10, settled after trying the tighter
// tangent fits): the dial passes through the far corners of the river ring's
// six CORNER tiles, at √(3N²+3N+1)·size — just touching the grid. (The menu's
// outline grid that once made this visible is gone — the radius rule stays.)
export const dialRadius = size => size * Math.sqrt(3 * RIVER_RING * (RIVER_RING + 1) + 1)

// Our own cursor — a small dot over the world (the OS cursor is hidden there).
// Ink centre with a surface ring, so it separates from any ground on either
// theme.
export function cursorDot(ctx, pointer, ink, surface, alpha = 1) {
  if (!pointer || alpha <= 0.002) return
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.arc(pointer.x, pointer.y, 3, 0, Math.PI * 2)
  ctx.fillStyle = ink
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = surface
  ctx.stroke()
  ctx.globalAlpha = 1
}

// THE PLAYER — a pointy-top isometric cube (a cup), its own glyph, drawn the
// same whichever way the tiles sit: an opaque body under a bold outline, and
// the identity Y (two arms up to the side faces, a stem down the front edge).
// The cast shadow is the frame's own business and lives with the sun; this is
// the token itself, and it's the same token in setup as on the board.
// `body` is HOW MUCH PAPER IT HAS: whole at 1, and below that the fill opens
// outward from the middle through a growing circle while the outline and the Y
// stand whole from the first frame — a hollow token filling in, never switched
// on. (The map figure's wake, drawFigure, is this same movement.) `alpha` is
// the whole token's, paper and lines together — a hollow one fading in and out
// is one thing fading, not a line over a hole. `shade` — the view it is seen
// in and the lights it stands under, { V, lights } — hatches the faces turned
// from them, on the paper (the figure shading itself: figure.js); `alone`, with
// no body under it, it catches the light on its own outline too.
const S3 = 0.8660254 // √3/2 — the pointy hex's horizontal reach
export const playerWeight = size => Math.max(1.5, size * 0.1)
// …and the share of it the figures wear under the menu, where they stand big
const MENU_LINE = 0.7
export function drawPlayer(ctx, x, y, r, ink, surface, weight, body = 1, alpha = 1, shade = null) {
  const w = r * S3 // lid/surface diamond half-width
  const h = r / 2 // …and half-height (the pointy hex's side vertices sit at ±h)
  const cup = () => {
    ctx.beginPath()
    ctx.moveTo(x, y - r) // top peak
    ctx.lineTo(x + w, y - h) // upper-right
    ctx.lineTo(x + w, y + h) // lower-right
    ctx.lineTo(x, y + r) // bottom point
    ctx.lineTo(x - w, y + h) // lower-left
    ctx.lineTo(x - w, y - h) // upper-left
    ctx.closePath()
  }
  ctx.globalAlpha = alpha
  if (body > 0.002) {
    const part = body < 1
    if (part) {
      ctx.save()
      ctx.beginPath()
      ctx.arc(x, y, r * 1.35 * body, 0, Math.PI * 2)
      ctx.clip()
    }
    cup()
    ctx.fillStyle = surface // opaque backing — the body sits solid over its own shadow
    ctx.fill()
    if (shade) hatchHead(ctx, x, y, r, shade.V, shade.lights, ink, weight, shade.alone ? surface : null)
    if (part) ctx.restore()
  }
  cup()
  ctx.strokeStyle = ink
  ctx.lineWidth = weight
  ctx.lineJoin = "round"
  ctx.stroke()
  const ell = r / 2
  ctx.lineCap = "round"
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + ell * S3, y - ell / 2)
  ctx.moveTo(x, y)
  ctx.lineTo(x - ell * S3, y - ell / 2)
  ctx.moveTo(x, y)
  ctx.lineTo(x, y + ell)
  ctx.stroke()
}

// THE BODY under the head: two chest hexes side by side under
// it, a hip hex under those and a bottom hex half over the hip — each the
// head's own size and outline on plain paper, no Y — with the arms hanging
// straight down from the chest's outer corners and the legs from the bottom
// hex's lower corners, at the outline's width. (x, y) is the HEAD's centre;
// the head itself is drawPlayer's, drawn after. `alpha` is the body's alone.
// A TILE AND ITS SHORE: the grown menu tile is the icon creator's cube, a
// lattice of triangles LATTICE rows from the middle to each side. Its outer
// two rows are the SHORE, where it runs into its found neighbours' ground
// (lib/glmap.js). Its TEN AREAS (the sim's SPOT_C) are where you stand: the
// shore cut by its spokes into six edges, the inner two rows — the CENTRE hex —
// and the three diamonds the cube's Y cuts the ring between into. TILE_INNER
// is the hex inside the shore and CENTRE_IN the centre's, both in tile radii.
export const TILE_INNER = (LATTICE - 2) / LATTICE
const CENTRE_IN = 2 / LATTICE
// AREAS ARE PICKED once a tile's shore is this many pixels deep on screen —
// thinner than that, a click picks the whole tile and the route says where in
// it you land
const AREA_PX = 10
// the hover cue's lines, in screen pixels at every zoom: a hairline grid, and
// the one under the pointer (its area, or the whole tile zoomed out) bolder
const HOVER_THIN = 0.5
const HOVER_BOLD = 1.5
// a travel time to the second — "36s", "1m 24s", "12m" — since a walk to
// another area of a one-minute tile is a matter of seconds
const fmtTravel = min => {
  const t = Math.round(min * 60)
  const m = Math.floor(t / 60)
  const s = t % 60
  return m ? (s ? `${m}m ${s}s` : `${m}m`) : `${s}s`
}
// THE MAP FIGURE IS THE LAB'S (lib/figure.js): its standing pose on its
// skeleton, under the map's own head (drawPlayerBody).
// The head's centre down to where it stands — chest, hip and base hexes (4.5)
// and the straight leg — in head radii: the figure is ANCHORED at its feet,
// this far below it
const BODY_FEET = 4.5 + SKELETON.upperLeg + SKELETON.lowerLeg + SKELETON.foot
// THE FIGURE IN PERSPECTIVE, its eye FIG_EYE head radii off (figure.js
// onView): nearer parts draw bigger, so seen from above the legs run in under
// the body — and how far below its head its feet land on the screen, in head
// radii, seen at `tilt` (1 from the side, 0 from straight above)
const feetDrop = (tilt, feet = BODY_FEET) => {
  const t = Math.max(0, Math.min(1, tilt))
  return (feet * t * FIG_EYE) / (FIG_EYE + feet * Math.sqrt(1 - t * t))
}
// …and every line of its limbs, hands and feet for a head of radius 1, in the
// figure's own three dimensions: what its shadow is cast from
const STAND_STROKES = figureJoints(POSES.stand, SKELETON, 1).strokes
// …and SEATED, as the boards' masters sit: the head's centre down to the
// ground under it, and the lines its shadow is cast from
const SIT_FEET = figureJoints(POSES.sit, SKELETON, 1).bottom
const SIT_STROKES = figureJoints(POSES.sit, SKELETON, 1).strokes
// the map figure's head, in the view's unit, until true scale takes over:
// the old cup's at 1x (two thirds of the tile), so at 1x and out the figure
// has closed down to the lone head and the map is as it was
const FIG_HEAD = 2 / 3
// …and the zoom the map's lattice starts to show at (a tile as wide as the
// dial, latK): the figure has reached its smallest share of the tile by then
const LAT_Z = dialRadius(1)
// THE FIGURE AT ITS SMALLEST is one lattice triangle tall, head to feet:
// its head's share of the tile then, reached at LAT_Z and kept beyond
const FIG_SMALL = S3 / LATTICE / (BODY_FEET + 1)
// THE FIGURE'S WINDOW zoomed in, in tile radii: wide enough that a figure as
// tall as its tile, standing on the rim, crops nowhere
const FIG_WIN = 2.5
// THE RAFT's scale against its tile (raftSpot): 1 — its icon's hex the
// tile's own, lattice on lattice — while the figure shrinks against its tile
// as you zoom in, until the figure stands to the raft as it will at true
// scale; from there the two shrink together, the raft reaching RAFT_MIN of
// its tile as the figure reaches true scale and on down with it to the
// figure's smallest, and grow with the world beyond
const RAFT_MIN = 1 / 4
// THE THINGS ON A TILE GATHER AS YOU PULL OUT (see drawThings). With the whole
// board in view a tile shows up to THING_MOST of them, each in A PLACE OF ITS
// OWN — one in the tile's middle and six round it, THING_OUT of the tile's
// radius out toward the middle of each side, so the seven fill the tile where
// it has that many — the place nearest where it truly is, and THING_FIT
// lattice edges on its longer side. Only a tile with more leaves any out: the
// ones that matter least. `thingNear(z)` is how near you are, 0 with the whole
// board in view to 1 where the lattice starts to show (LAT_Z), in zoom's own
// terms: on the way in each thing glides from its place to where it truly is
// and comes down to its true size, growing on the screen all the way, and the
// ones left out come back between THING_MORE's two.
const thingNear = z => Math.max(0, Math.min(1, Math.log(z) / Math.log(LAT_Z)))
const THING_MOST = 7
const THING_OUT = 0.58
const THING_FIT = 4
const THING_MORE = [0.5, 0.85]
// (a tile's seating is kept, by what is on it and where: it is the same at every zoom)
const SEATS = new Map()
// …and which building matters more, where a tile has too many to show (the bed before them all)
const THING_ORDER = ["cooking fire", "larder", "drying rack", "tanning rack", "charcoal pit", "garden plot", "fish weir", "camp"]
// THE FIGURE'S SHADOW: its length with the light on the horizon, in the
// figure's own heights — shorter as the sun or the moon climbs, or as the eye
// points nearer (the lamp's) — and how dark the night's two fall (a full
// moon's, the lamp's)
const SHADOW_LEN = 1.5
const MOON_SHADOW = 0.45
const LAMP_SHADOW = 0.3
// …and how strongly the two shade the figure's OWN body, against the sun's
// whole shade (a full moon's, the lamp's)
const MOON_SHADE = 0.7
const LAMP_SHADE = 0.45
// …and the lamp's softens only toward the lamp's edge: none while you point
// within half its reach, then easing in to this, in the figure's heights
const LAMP_BLUR = 0.09
// THE LAMP'S REACH on the map, in the figure's own heights: it shrinks with
// you zoomed in, never past its reach in tiles (LAMP_R) zoomed out
const LAMP_FIGS = 2
// THE PATH MARKS' FLOOR: trails, their arrowheads and the arrow home shrink
// with the zoom below 1x, but never under this share of their 1x size
const PATH_MIN = 0.5
// clip the context to a polygon of { x, y } points (the figure's window)
function clipPoly(ctx, pts) {
  ctx.beginPath()
  pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  ctx.closePath()
  ctx.clip()
}
// THE LATTICE of a tile drawn at (cx, cy), `size` across: the icon creator's
// rows of triangles, LATTICE from the middle to each side, laid along all
// three ways of the sides and clipped to the hex — in hairlines of `color`
function latticeRows(ctx, cx, cy, size, startDeg, color, alpha) {
  const ap = size * S3 // the middle to a side
  ctx.save()
  clipPoly(ctx, hexCorners(cx, cy, size, startDeg))
  ctx.beginPath()
  for (let f = 0; f < 3; f++) {
    const a = ((startDeg + 30 + 60 * f) * Math.PI) / 180 // a side's normal: its rows run along it
    const nx = Math.cos(a)
    const ny = Math.sin(a)
    for (let k = 1 - LATTICE; k < LATTICE; k++) {
      const x = cx + nx * (k / LATTICE) * ap
      const y = cy + ny * (k / LATTICE) * ap
      ctx.moveTo(x - ny * size, y + nx * size)
      ctx.lineTo(x + ny * size, y - nx * size)
    }
  }
  ctx.strokeStyle = color
  ctx.globalAlpha = alpha
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()
}
// THE FIGURE'S BODY under its head (drawPlayer's token, drawn after it): the
// lab's standing figure, its body in the round, all but its head. `tilt` is
// the view's — 1 from the side, 0 from straight above: the camera turning over
// the figure as it pulls out, so every part's drop below the head shortens
// with it, until the head sits over the chest's middle with the rest folded
// in under them. Under `lights` it shades itself, and the whole figure, this
// body and the head over it, catches them on the side they come from (figure.js).
const figView = tilt => tiltView((Math.acos(Math.max(0, Math.min(1, tilt))) * 180) / Math.PI, FIG_EYE)
function drawPlayerBody(ctx, x, y, r, ink, surface, weight, alpha = 1, tilt = 1, lights = null) {
  drawJointedFigure(ctx, x, y, r, ink, surface, weight, POSES.stand, SKELETON, alpha, 1, figView(tilt), BODY_ROUND, false, lights, TOKEN_OUTLINE)
}

// THE FIGURE'S SHADOW on the ground, cast by its body IN THE ROUND (the
// figure lab's: the cube head, the 3D hexes, BODY_ROUND's depths) and every
// line of its limbs, hands and feet (STAND_STROKES), in one fill so
// overlapping parts never darken twice. Its feet stay on the figure's FEET (fx, fy): every point of
// the body lands there plus its own place across (x) and in depth (toward
// the screen's foot), plus its height times `v`, the light's lean per unit
// of height — so the light straight overhead leaves the body's own footprint,
// and from the side the body's depth still casts. `body` off: the head
// alone. `blur` softens it, in pixels. `seated`: a seated figure's.
function drawPlayerShadow(ctx, fx, fy, r, weight, v, color, body = true, blur = 0, seated = false) {
  const F = (seated ? SIT_FEET : BODY_FEET) * r
  const limbs = (seated ? SIT_STROKES : STAND_STROKES).map(seg => seg.map(p => p.map(c => c * r)))
  ctx.save()
  // (a filter's blur is in the canvas's own pixels, under the frame's scale)
  if (blur > 0.3) ctx.filter = `blur(${(blur * (ctx.getTransform().a || 1)).toFixed(2)}px)`
  ctx.beginPath()
  // the ground's projection: across stays across, depth runs down the
  // screen, height (up the body, against its y) runs along v
  traceBody(ctx, fx + F * v.x, fy + F * v.y, r, { right: [1, -v.x, 0], down: [0, -v.y, 1] }, BODY_ROUND, limbs, weight, body)
  ctx.fillStyle = color
  ctx.globalAlpha = 1
  ctx.fill()
  ctx.restore()
}

// THE FIGURE LYING DOWN (RULES 100's bed): the standing figure turned a
// quarter onto its side, head to the left, `len` from head to feet, its
// middle on (cx, cy). `alpha` is the whole figure's.
function drawLying(ctx, cx, cy, len, ink, surface, weight, alpha = 1) {
  const r = len / (BODY_FEET + 1)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(-Math.PI / 2)
  const hy = (-(BODY_FEET - 1) * r) / 2 // the head, so the figure's middle is the bed's
  drawPlayerBody(ctx, 0, hy, r, ink, surface, weight, alpha, 1)
  drawPlayer(ctx, 0, hy, r, ink, surface, weight, 1, alpha)
  ctx.restore()
}
// …and GETTING UP off it on waking: the lying figure turns upright and steps
// to where you stand, one movement this long
const RISE_MS = 700

// A frontier mark — the only thing an undiscovered tile ever shows. Discovery
// marks live in the fog, so they ride the NIGHT ink: light points on the
// blackened unknown after dark.
export function frontierDot(ctx, x, y, ink, alpha = 1, r = 2.5) {
  ctx.fillStyle = ink
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
}

// PEERING INTO THE FOG: hovering a reachable undiscovered tile pools a soft
// glow in the cell (the fog's own soft language, no hard fill) under a light
// outline. Both ride the night ink, so the effect reads on the blackened
// unknown after dark too (theme ink went invisible there).
// `outline` off leaves only the pooled light — for ground so unknown that even
// its shape is a spoiler (setup's very first tile).
export function fogHover(ctx, x, y, size, startDeg, ink, outline = true, width = 1.5) {
  const cs = hexCorners(x, y, size, startDeg)
  const glow = ctx.createRadialGradient(x, y, 0, x, y, size)
  glow.addColorStop(0, rgba(ink, 0.16))
  glow.addColorStop(1, rgba(ink, 0))
  ctx.beginPath()
  for (let i = 0; i < 6; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, cs[i].x, cs[i].y)
  ctx.closePath()
  ctx.fillStyle = glow
  ctx.globalAlpha = 1
  ctx.fill()
  if (!outline) return
  ctx.strokeStyle = ink
  ctx.globalAlpha = 0.45
  ctx.lineWidth = width
  ctx.stroke()
  ctx.globalAlpha = 1
}

// THE READABLE LAYER'S NIGHT PAIR. After dark the ink flips light so it stays
// legible over the blackened world, and surface flips near-black for everything
// that uses a surface FILL as a backing — ink up, surface down, always as a
// pair. Not an invert: bands, glyphs and the rest keep their colours. A no-op
// by day, and on the dark theme whose ink is already light.
//
// A STEEP, EARLY switch — not a long crossfade: mid-blend, the two ramps
// converge on the same mid-gray and the whole readable layer goes same-tint
// mush. So the dress commits to the next side while the sun is still shallow
// (fully day below depth 0.10, fully night by 0.15) — a flick, not a pop.
export function nightPair(ink, surface, sunAlt, isNight) {
  const t = isNight ? Math.min(1, Math.max(0, (-sunAlt - 0.1) / 0.05)) : 0
  if (t <= 0.001) return { ink, surface, t }
  return { ink: mixHex(ink, "#e8eaf2", t), surface: mixHex(surface, "#06070f", t), t }
}

// THE FOG IS THE CANVAS — undiscovered ground is simply the untouched base
// coat, painted explicitly. The game hands it the PINNED night surface
// (2026-08-31): the unknown is black at every hour, day included.
export function fogCoat(ctx, L, surface) {
  ctx.fillStyle = surface
  ctx.fillRect(0, 0, L.w, L.h)
}

// …and how it MEETS the drawn ground (the GPU map's frontier, lib/glmap.js):
// how far the fog breathes outward and eats inward, both as a fraction of the
// hex, each fading on a quadratic — most of it spent in the first third
export const FOG_OUT = 0.34 // the outward breath past the edge
export const FOG_IN = (1 - TILE_INNER) * S3 // how deep it eats into the tile's own rim: the whole shore

// THE MAP'S LIGHT — the other half of feeling the cycle. Laid right over the
// ground layer and UNDER everything the player reads and touches (clock, menu,
// labels, trail, the player all draw after), so the dark never fights
// interaction.
//
// By night the map goes dark, all the way within the evening's first stretch, with a pool of
// light around `at` so the eye is always drawn there instead of lost, and the
// night-sight vignette past your range; a moon that's up lights a wide faint
// pool around you and barely touches the far map.
// By day a whisper of the season's own light (the sun's hue IS the day of year)
// washes over the ground, strongest at high sun, gone at the horizons — the day
// reads LIT, not merely undimmed.
//
// Returns nightDimAt(x, y) (used by the setup stage only now — in the game the
// veil lies over the whole world, so nothing needs to ask): how visible a
// point is THROUGH the night — the
// veil's transmittance there (the setup vignette is gone, 2026-09-02). Anything drawn OVER
// the darkness but belonging to the WORLD multiplies by it, so the night
// swallows it exactly as it swallows the ground it stands on.
// THE ONE LIGHT (2026-08-30): a circle that STRETCHES INTO AN OVAL — nothing
// more. At rest the light is a plain circle around the player. Drawing the
// cursor out pulls the circle's far point toward it: the shape elongates
// along the look (kx) and its centre slides ahead (off) — an oval reaching
// toward the cursor, the rear staying put at your back. ONE radial gradient
// draws it, in rotated+scaled space; its inner circle hugs the player, so the
// feet sit in almost-full light in EVERY state while the body of the oval
// thins as it stretches. The last stop carries the deep-edge dark, so beyond
// the oval the veil pads straight to near-black — no second layer anywhere.
// All × tile size; pairs = [contracted, stretched] along the reach. These are
// the progression knobs too — a torch or a lantern skill widens them later.
// THE NIGHT IS BLACK, AND THE LIGHT IS THE LAMP AT YOUR EYE (2026-08-31).
// After a long day of beams, eggs, comets and held torches, the settled
// answer is the simplest one: ONE static round source, centred on the
// player's EYE DOT — the eye already leans after the cursor, so the light
// sits slightly ahead of you and sways with your hand for free, one tracker
// for both. Pure black veil, deep (NIGHT_MAX), one round source at the eye.
const LAMP_CORE = 0.7 // the full-light plateau about the eye
const LAMP_R = 2.2 // the lamp's edge — full night past here (the tight circle)
const LAMP_E = 0.62 // how much night it clears at its centre — a lamp, not a floodlight
const NIGHT_MAX = 0.88 // the veil's ceiling — the dark means it
const NIGHT_FALL = 0.38 // how far under the horizon the sun is when the veil is all the way down — about an hour and a half past sunset, and as long before sunrise
// MOONLIGHT IS LOCAL: a wide, faint pool about you — you see by it near at
// hand, and the far map only catches a slight reflection. Both × the moon's
// illumination, and only while it is up. It falls from the sky, so no wall
// stops it and dousing your lamp leaves it standing.
const MOON_CORE = 1 // the pool's plateau about you
const MOON_R = 6 // …and its edge: past here only the far lift is left
const MOON_E = 0.33 // how much night a full moon clears at the pool's heart
const MOON_FAR = 0.03 // …and everywhere else — a reflection, not a light
// THE ARROW'S OWN LIGHT, at its tip: THE LAMP'S OWN NUMBERS, to the last one —
// the same light as the one at your eye, standing still — the one light in the
// world that never goes out, and what makes the way out findable after dark. Like yours, it does not pass through walls (see `occlude`).
const TIP_CORE = LAMP_CORE
const TIP_R = LAMP_R
const TIP_E = LAMP_E

// …AND THE WORLD HAS ITS OWN (2026-09-09). The veil used to be that one
// gradient painted STRAIGHT to the canvas. Several sources cannot be several
// fills: each one paints BLACK, so where two overlapped the night came out
// DARKER, which is backwards. So it is built once on its own sheet — solid
// night, every light PUNCHED OUT of it — and blitted whole. Punching MULTIPLIES
// what is left (a light clearing `e` leaves 1−e of the night standing), so
// sources only ever add up to brighter and two overlapping beat either alone.
// One light punched out of a solid fill is, to the value, the gradient it
// replaces — so nothing on screen moved the day this landed. What it opens is
// everything that wants a second source: a torch you carry, a fire on a tile,
// daylight through an opening.
// A LIGHT is { x, y (canvas), r, core (× tile), e }: where it stands, how far it
// reaches, the plateau inside which it clears its full `e`, and how much of the
// night that is. The eye's lamp is one of these and LAMP_* are its numbers.
//
// …AND NOTHING SHINES THROUGH A WALL (2026-09-09). `occlude(x, y, r)` is the
// caller's answer to "what could stop a light standing here": a list of [A, B]
// segments in canvas coords. Every light is asked, so this is the ONE place
// anything ever has to be added — a wall today, a building, a closed shutter,
// a boulder. What it must NOT be is a region the light is clipped into: a region
// stops light at its edge whether or not anything stands there, so an OPEN door
// blocks exactly as well as a shut one. Segments do not: a gate whose wall bit
// has been cleared simply isn't in the list, and the light streams through it.

// do the segments P→Q and A→B cross? (the sampler's own shadow test — the
// painted one is the quads below, this is the same question asked of a point)
function crosses(px, py, qx, qy, A, B) {
  const s1x = qx - px
  const s1y = qy - py
  const s2x = B.x - A.x
  const s2y = B.y - A.y
  const den = s1x * s2y - s2x * s1y
  if (!den) return false
  const s = (s1x * (py - A.y) - s1y * (px - A.x)) / den
  const t = (s2x * (py - A.y) - s2y * (px - A.x)) / den
  return s >= 0 && s <= 1 && t >= 0 && t <= 1
}
let veil = null // the veil's own sheet, kept between frames (one game, one veil)
let lamp = null // …and a scratch sheet, where a light that casts shadows is built
const sheet = (slot, ctx, L) => {
  const dpr = (ctx.getTransform ? ctx.getTransform().a : 1) || 1
  const w = Math.ceil(L.w * dpr)
  const h = Math.ceil(L.h * dpr)
  const s = slot || { cnv: document.createElement("canvas"), dpr }
  if (s.cnv.width !== w || s.cnv.height !== h) (s.cnv.width = w), (s.cnv.height = h)
  s.dpr = dpr
  s.ctx = s.cnv.getContext("2d")
  s.ctx.setTransform(dpr, 0, 0, dpr, 0, 0) // …painted in CSS pixels, like the canvas it covers
  return s
}

export function mapLight(
  ctx,
  L,
  at,
  size,
  { sunAlt, sunDeg, isNight, moon, douse = false, lights = [], occlude = null, lampK = 1 }
) {
  if (!isNight) {
    const lift = Math.max(0, Math.min(1, sunAlt))
    ctx.fillStyle = `hsl(${sunDeg} 70% 62% / ${(0.08 * lift).toFixed(3)})`
    ctx.fillRect(0, 0, L.w, L.h)
    return () => 1 // by day everything is fully lit
  }
  const depth = Math.max(0, Math.min(1, -sunAlt))
  const moonLight = moon.isUp ? moon.illum : 0
  // REAL darkness: BLACK, up to NIGHT_MAX under a new moon — no blue wash
  // (2026-08-31: the tinted veil left the world showing through and the
  // carried light felt pointless). Rising fast out of dusk (the 0.7 power),
  // continuously from zero at the horizon, and ALL the way down by NIGHT_FALL:
  // the evening is night, not a long dusk. The moon lifts the whole of it only
  // by MOON_FAR; the rest of its light is the pool about you, below.
  const fall = Math.min(1, depth / NIGHT_FALL)
  const nightA = NIGHT_MAX * Math.pow(fall, 0.7) * (1 - MOON_FAR * moonLight)
  // the far rim goes REALLY dark — but its +0.35 floor RAMPS in with the
  // night's first stretch instead of popping on/off at the dawn/dusk crossing
  const edgeA = Math.min(0.96, nightA + 0.35 * Math.min(1, depth / 0.1))
  // EVERY SOURCE, the eye's lamp first. DOUSED (2026-08-31) drops that one and
  // only that one — dreaming, YOU carry nothing, but a light out there in the
  // world is the world's and goes on shining. (Also the hook for any other
  // no-lamp state: exhaustion, a spent torch…)
  const lit = douse ? [...lights] : [{ x: at.x, y: at.y, r: LAMP_R * lampK, core: LAMP_CORE * lampK, e: LAMP_E }, ...lights]
  // …and the moon's pool, about you: `sky` light, which no wall stops
  if (moonLight > 0) lit.push({ x: at.x, y: at.y, r: MOON_R, core: MOON_CORE, e: MOON_E * moonLight, sky: true })
  veil = sheet(veil, ctx, L)
  const m = veil.ctx
  m.globalAlpha = 1
  m.globalCompositeOperation = "copy" // solid night, and last frame's sheet with it
  m.fillStyle = `rgba(0,0,0,${nightA})`
  m.fillRect(0, 0, L.w, L.h)
  m.globalCompositeOperation = "destination-out"
  const blocked = []
  for (const li of lit) {
    const cL = li.core * size
    const rL = li.r * size
    const grad = c => {
      const g = c.createRadialGradient(li.x, li.y, cL, li.x, li.y, rL)
      g.addColorStop(0, `rgba(0,0,0,${li.e})`) // clears this much of the night at its heart…
      g.addColorStop(1, "rgba(0,0,0,0)") // …and nothing at all past its reach
      return g
    }
    const walls = occlude && !li.sky ? occlude(li.x, li.y, li.r) : null
    blocked.push(walls) // …kept for the sampler, which has to answer what was painted
    // the plain light: straight into the veil, over its own reach only — the
    // night past it is already standing
    if (!walls || !walls.length) {
      m.fillStyle = grad(m)
      m.fillRect(li.x - rL, li.y - rL, rL * 2, rL * 2)
      continue
    }
    // …AND ONE THAT CASTS SHADOWS is built on its own sheet first: the light laid
    // down, each wall's shadow TAKEN OUT of it there, and the result punched into
    // the veil whole. It cannot be done on the veil directly — an even-odd clip
    // would let two crossing shadows cancel into light, and painting darkness
    // back over a gradient never lands on the value it had. Only the light's own
    // box is ever touched, so the sheet costs its reach and not the screen.
    const bx = Math.max(0, Math.floor(li.x - rL))
    const by = Math.max(0, Math.floor(li.y - rL))
    const bw = Math.min(L.w, Math.ceil(li.x + rL)) - bx
    const bh = Math.min(L.h, Math.ceil(li.y + rL)) - by
    if (bw <= 0 || bh <= 0) continue // standing off screen: it lights nothing we are drawing
    lamp = sheet(lamp, ctx, L)
    const s = lamp.ctx
    s.globalAlpha = 1
    s.globalCompositeOperation = "source-over"
    s.clearRect(bx, by, bw, bh)
    s.fillStyle = grad(s)
    s.fillRect(bx, by, bw, bh)
    // each wall throws its own: the stretch itself, and its two ends run away
    // from the light far enough to leave the light's reach behind them
    s.globalCompositeOperation = "destination-out"
    s.fillStyle = "#000"
    const away = (X, Y) => {
      const ax = X - li.x
      const ay = Y - li.y
      const d = Math.hypot(ax, ay) || 1
      return [X + (ax / d) * rL * 2, Y + (ay / d) * rL * 2]
    }
    // ONE FILL EACH, not one fill for all of them: in a single path two quads
    // that happen to wind opposite ways cancel where they cross and the light
    // pours through the seam. Taken one at a time there is no winding to get
    // wrong — overlapping shadows simply take the light out twice.
    for (const [A, B] of walls) {
      const [px2, py2] = away(B.x, B.y)
      const [px1, py1] = away(A.x, A.y)
      s.beginPath()
      s.moveTo(A.x, A.y)
      s.lineTo(B.x, B.y)
      s.lineTo(px2, py2)
      s.lineTo(px1, py1)
      s.closePath()
      s.fill()
    }
    s.globalCompositeOperation = "source-over"
    m.drawImage(lamp.cnv, bx * lamp.dpr, by * lamp.dpr, bw * lamp.dpr, bh * lamp.dpr, bx, by, bw, bh)
  }
  ctx.globalAlpha = 1
  // the sheet's own slice, never the ceil'd margin a fractional DPR leaves on it
  ctx.drawImage(veil.cnv, 0, 0, L.w * veil.dpr, L.h * veil.dpr, 0, 0, L.w, L.h)
  return (x, y) => {
    // the exact mirror of what was punched: each light leaves 1 − e·(1−t) of the
    // night standing where it reaches, and they MULTIPLY, so two overlapping
    // sources are brighter than either and none of them can ever darken.
    let a = nightA
    lit.forEach((li, i) => {
      // …in shadow of any of its walls, this light never got here at all
      if (blocked[i] && blocked[i].some(([A, B]) => crosses(li.x, li.y, x, y, A, B))) return
      const cL = li.core * size
      const rL = li.r * size
      const t = Math.max(0, Math.min(1, (Math.hypot(x - li.x, y - li.y) - cL) / (rL - cL)))
      a *= 1 - li.e * (1 - t)
    })
    return 1 - a
  }
}

// "#rgb"/"#rrggbb" → "rgba(r,g,b,a)" — canvas gradient stops need the alpha
// baked into the colour string.
function rgba(hex, a) {
  let h = hex.trim().replace("#", "")
  if (h.length === 3) h = [...h].map(ch => ch + ch).join("")
  const n = parseInt(h, 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}

// blend two hex colours (t: 0 = a, 1 = b) → "#rrggbb" — hex out, so the result
// can feed rgba() again (the night inks pass through gradient stops too)
function mixHex(a, b, t) {
  const px = hex => {
    let h = hex.trim().replace("#", "")
    if (h.length === 3) h = [...h].map(ch => ch + ch).join("")
    const n = parseInt(h, 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const [ar, ag, ab] = px(a)
  const [br, bg, bb] = px(b)
  const to = v => Math.round(v).toString(16).padStart(2, "0")
  return `#${to(ar + (br - ar) * t)}${to(ag + (bg - ag) * t)}${to(ab + (bb - ab) * t)}`
}

// ELEVATION RINGS — banded contours PER TYPE (settled 2026-07-24): 0–4 inset
// hexagons marching from the edges toward the centre, marking where a tile
// sits within ITS OWN kind's height band — raised ground on land, the basin
// stepping down over water. The biome COLOUR carries the absolute height
// class; the rings carry the within-type position (a mountain-12 wears fewer
// rings than a plain-11 on purpose — like compares with like).
//   water      rings = how far below 0 (0 shore … −4 floor — WATER_LEVEL caps it)
//   beach      0 — pinned to the waterline by design, the flat ribbon
//   lowlands   (plain/marsh/forest) ceil((elev − 4) / 2): one ring per 2 points
//              above sea, sunken flats stay flat (beach falls out at 0 too)
//   highlands  (mountain/cliff/peak) elev − 11: the tight 12–15 band gets its
//              own four steps — global banding would flatten it to a constant
const ELEV_RING_MAX = 4 // the tallest a tile gets — and the peak scale's reference
export function elevRingCount(type, land) {
  const cap = n => Math.max(0, Math.min(ELEV_RING_MAX, n))
  if (!land) return 0
  if (land.biome === "water") return cap(-land.elevation)
  if (type === "mountain" || type === "cliff" || type === "peak") return cap(land.elevation - 11)
  return cap(Math.ceil((land.elevation - 4) / 2))
}
// CONTOUR SPACING is part of a kind's signature — how its levels sit inside the
// tile, so terrain reads by its profile as much as its colour:
//   flat country (plain/marsh/forest/water) keeps them TIGHT to the rim — a wide
//     level shelf with a thin lip, ground that lies down
//   highlands (mountain/cliff) run LOOSER — steeper, more of the tile in relief
//   PEAKS and WATER divide the tile from the CENTRE, on the DEEPEST/TALLEST
//     distribution: the full radius splits into ELEV_RING_MAX+1 parts and ring k
//     always sits at the same ratio, whatever the tile's own level. A lesser peak
//     is a shorter cone of the same mountain; a shallower tile a gentler bowl of
//     the same basin. Water is the peak inverted — the extreme is still at the
//     centre (level 1 rings the whole body, level 4 rings only the floor), so the
//     geometry matches and the TINT carries the direction: peaks whiten upward,
//     water darkens downward. Spacing never depends on n, so both merge freely.
const CONTOUR_STEP = { mountain: 0.13, cliff: 0.13 }
const CONTOUR_FLAT = 0.07
const CONTOUR_CENTRED = new Set(["peak", "water"])
export const contourScale = (type, k) =>
  CONTOUR_CENTRED.has(type)
    ? (ELEV_RING_MAX + 1 - k) / (ELEV_RING_MAX + 1)
    : 1 - (CONTOUR_STEP[type] ?? CONTOUR_FLAT) * k

function fillHex(ctx, c, size, fill, alpha, startDeg) {
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i + startDeg)
    const x = c.x + size * Math.cos(a)
    const y = c.y + size * Math.sin(a)
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.globalAlpha = alpha
  ctx.fill()
  ctx.globalAlpha = 1
}

// ── display extras per orientation ───────────────────
// The two corner indices bounding each neighbour's shared edge, and the
// half-extents (interior / with perimeter) used to fit the viewport.
function displayOf(o) {
  const d = { o }
  d.edgeCorners = DIRS.map(dir => {
    const theta = (Hex.screenAngle(o, dir.q, dir.r) * 180) / Math.PI
    let best = 0
    let bestDiff = Infinity
    for (let i = 0; i < 6; i++) {
      const mid = 60 * i + o.startDeg + 30 // midpoint angle of edge between corner i, i+1
      const diff = Math.abs(((theta - mid + 540) % 360) - 180)
      if (diff < bestDiff) {
        bestDiff = diff
        best = i
      }
    }
    return [best, (best + 1) % 6]
  })
  const ext = n => {
    let hx = 0
    let hy = 0
    for (const [q, r] of Hex.range(n)) {
      hx = Math.max(hx, Math.abs(o.f[0] * q + o.f[1] * r))
      hy = Math.max(hy, Math.abs(o.f[2] * q + o.f[3] * r))
    }
    return { hx: hx + 1, hy: hy + 1 }
  }
  d.ext = ext(RINGS)
  d.extView = ext(VIEW_RING)
  return d
}
const DISPLAY = new Map([
  [Hex.POINTY, displayOf(Hex.POINTY)],
  [Hex.FLAT, displayOf(Hex.FLAT)]
])


// Every hover readout — tile info AND menu focus — renders the same way: lines
// of dark text on snug full-white backgrounds, pinned near the cursor. It's
// split into three so the leader FAN can be drawn under the hover trail while
// the boxes + text land on top: labelLayout (place it), labelFan (the leader
// lines), labelBox (backgrounds + text). `lines` is [{ text, color?, alpha?,
// small? }] — `small` lines wear the card type (13px, shorter box). A line
// may instead carry { cells: [{ text, … }, …] }: side-by-side boxes sharing
// one row (they abut edge-to-edge, each with its own border). Each text
// must MEASURE and DRAW in its own font, or its box mis-sizes.
// The BOXES are typed in the semibold face — every one of them, everywhere.
// (Loose canvas text — the dial's readings, the badge signs — stays regular:
// gameFont's own default.)
const NEED_GREEN = "#4a8a52" // a recipe's materials, answering the alarm red
// THE KITCHEN'S SEATS: every raw food has ONE place on the cook category's ring,
// in the table's own order from noon — so fish is always where fish was, however
// much else you happen to be carrying.
const KITCHEN_SEATS = Object.keys(RESOURCES).filter(potKind) // …and the salt that seasons them
// a meal as the kitchen and the pack NAME it: one kind is its own name; a dish is
// its combo's, or its first two ingredients — and how many more went in with
// them — and what seasoned it, by name, last (`herbed fish + salt`)
const mealName = k => {
  const d = defOf(k)
  if (!Array.isArray(d?.cooked)) return k
  const foods = d.cooked.filter(x => !RESOURCES[x]?.seasoning)
  const seasons = d.cooked.filter(x => RESOURCES[x]?.seasoning)
  const named = d.combo ? COMBOS.find(c => c.name === d.combo).kinds.length : Math.min(2, foods.length)
  const more = foods.length - named
  return (d.combo || (foods.length > 1 ? `cooked ${foods.slice(0, 2).join(" + ")}` : `cooked ${foods[0]}`)) + (more > 0 ? ` + ${more}` : "") + seasons.map(x => ` + ${x}`).join("")
}
// THE ICON A KIND WEARS (lib/itemicons.js), where one is drawn for it: the one
// filed under the name the kind goes by. A kind with none yet answers null.
const iconOf = k => {
  const name = mealName(k)
  return hasItemIcon(name) ? name : null
}
// …and A LAND TYPE'S, filed under land/<type> (the home board's among them):
// null for a place that has none (a figure's name)
const landIconOf = type => (type && hasItemIcon("land/" + type) ? "land/" + type : null)
// AN ITEM'S BOX: its icon where it has one, then its full name and — more than
// one of it — how many. One with no icon yet stands as tall as the ones that
// have (`tall`), so a column of them is even.
// A BOAT on the water, r its radius: the raft in its own glyph, the kayak in
// its item icon — the one the build menu shows
function drawBoat(ctx, kind, x, y, r, ink) {
  if (kind === "raft") return drawIcon(ctx, "raft", x, y, r, ink, 0.9)
  ctx.save()
  ctx.globalAlpha = 0.9
  drawItemIcon(ctx, kind, x - r, y - r, 2 * r, ink)
  ctx.restore()
}
const itemCell = (k, n = 1) => {
  const icon = iconOf(k)
  const name = mealName(k)
  return { ...(icon ? { icon } : { tall: true }), ...(n > 1 ? { text: `${name} x${n}`, runs: [{ text: `${name} ` }, { text: `x${n}`, alpha: 0.6 }] } : { text: name }) }
}
// …a kind's FACE in the kitchen's boxes: its icon before its tag
const faceCell = k => {
  const icon = iconOf(k)
  return { ...(icon ? { icon } : {}), text: tagOf(k) }
}
// …and a box of the make rows: the icon of the thing it makes (`k`) before its label
const makeCell = it => {
  const icon = it.k ? iconOf(it.k) : null
  return { ...(icon ? { icon } : { tall: true }), text: it.label }
}
const LABEL_FONT = gameFont(16, 600)
const LABEL_FONT_SMALL = gameFont(13, 600) // the card-content blocks
const LABEL_FONT_BIG = gameFont(32, 600) // `big` cells — the pack's boxes, twice the size (2026-08-10)
// a shelf life as ONE span, in the biggest unit that still reads: minutes under
// the hour, then hours, then days
const spanOf = m => (m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`)
// `mono` used to mean a SECOND face for keys and literals. The game face is a
// monospace now, so these are the same type — the flag stays only so old callers
// keep working, and there is no longer any mixing of faces within a row (which
// is what made the log's columns sit at different heights).
const MONO_FONT = LABEL_FONT
const MONO_FONT_SMALL = LABEL_FONT_SMALL
const lineFont = l => (l.big ? LABEL_FONT_BIG : l.mono ? (l.small ? MONO_FONT_SMALL : MONO_FONT) : l.small ? LABEL_FONT_SMALL : LABEL_FONT)
// …a cell with an icon (or `tall`, standing among ones that have) is as tall as
// the icon needs, three clear above and below it; a `tight` one keeps its row's
const lineHOf = l => {
  const h = l.big ? 44 : l.small ? 17 : 22
  return (l.icon || l.tall) && !l.tight ? Math.max(h, iconSideOf(l) + 6) : h
}
const padOf = l => (l.big ? 12 : 6) // a big cell breathes twice as wide too
// A CELL'S ICON (`icon`: an item's name in lib/itemicons.js) stands before what
// the cell says, square: its side — 24 beside the 16px type, 36 in a big cell,
// 18 in a `tight` one (a table's, a packed row's) — and the room it takes of
// the row: itself, and a gap when words follow it
const iconSideOf = l => (l.big ? 36 : l.tight ? 18 : l.small ? 13 : 24)
const iconRoomOf = l => (l.icon ? iconSideOf(l) + (l.text ? (l.big ? 8 : l.tight ? 4 : 6) : 0) : 0)
// …and WHERE IT STANDS in a cell h tall at y: its INK (not its frame) centred
// on the middle of a tall letter beside it — halfway from the words' baseline
// to the top of a "d" — so icon and word sit on one line. `ctx` wears the
// cell's font and the `middle` baseline, as labelBox sets them. A face's
// measure is kept once the fonts have loaded (before that it is the fallback's).
const TALL_MID = new Map() // font → that halfway point, from the cell's middle (above it is negative)
const tallMidOf = ctx => {
  if (TALL_MID.has(ctx.font)) return TALL_MID.get(ctx.font)
  const m = ctx.measureText("d")
  const v = (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2
  if (!isFinite(v)) return 0
  if (typeof document !== "undefined" && document.fonts?.status === "loaded") TALL_MID.set(ctx.font, v)
  return v
}
const iconTopOf = (ctx, l, y, h) => {
  const ink = itemIconInk(l.icon)
  return y + h / 2 + tallMidOf(ctx) - (iconSideOf(l) * (ink.top + ink.bottom)) / 2
}
// a sentence as label ROWS no wider than maxW — one box per row, the style shared
function wrapRows(ctx, text, maxW, style = {}) {
  ctx.font = lineFont(style)
  const out = []
  let line = ""
  for (const w of String(text).split(" ")) {
    const t = line ? line + " " + w : w
    if (line && ctx.measureText(t).width > maxW) {
      out.push({ ...style, text: line })
      line = w
    } else line = t
  }
  if (line) out.push({ ...style, text: line })
  return out
}
// the corners' breathing room (2026-08-31): every corner-anchored chrome box
// stands off the screen edge by the boxes' own cell padding — outside air
// matching the inside air
export const CHROME_M = 6
// measure a stack of lines: the width of every cell, every row height, and the
// block they add up to. Placement is the caller's business — labelLayout puts
// it beside the cursor, labelPanel pins it to a corner.
export function labelMeasure(ctx, lines) {
  const pad = 6
  // `minW` (a cell's minimum TEXT width) is how stacked rows share a column: give
  // every cell in a column the widest text in it and the boxes line up down the
  // page, whatever each row happens to say. Padding is added on top, as always.
  const measure = l => {
    ctx.font = lineFont(l)
    return iconRoomOf(l) + Math.max(ctx.measureText(l.text).width, l.minW || 0) + padOf(l) * 2
  }
  const cellW = lines.map(l => (l.cells ? l.cells.map(measure) : null))
  const widths = lines.map((l, i) => (l.cells ? cellW[i].reduce((a, b) => a + b, 0) : measure(l)))
  const hs = lines.map(l => (l.cells ? Math.max(...l.cells.map(lineHOf)) : lineHOf(l)))
  const ys = [] // each line's offset from the stack top
  let boxH = 0
  for (const h of hs) {
    ys.push(boxH)
    boxH += h
  }
  return { lines, hs, ys, pad, widths, cellW, boxW: Math.max(...widths), boxH }
}

// RIGHT-ALIGNED ROWS (2026-09-13) hang off the block's RIGHT edge — the widest
// row's — instead of every row starting at its left. One offset, read by the
// boxes and by their leader fan alike, so a row's lines still meet its own
// corners. Opt in with `alignRight` on the layout; the default is unchanged.
const rowLeft = (lay, i) => lay.left + (lay.alignRight ? Math.max(...lay.widths) - lay.widths[i] : 0)

// The same boxes, PINNED — a corner of the screen instead of the cursor. Give
// it `left` or `right` and `top` or `bottom`; `alpha` fades the whole block in.
// This is the UI's one furniture: everything that isn't the world is a stack of
// these, and every separator is a box edge.
export function labelPanel(ctx, lines, { left, right, top, bottom, alpha = 1, alignRight = false } = {}) {
  if (!lines.length) return null
  const m = labelMeasure(ctx, lines)
  const x = left != null ? left : right - m.boxW
  const y = top != null ? top : bottom - m.boxH
  return { ...m, left: x, top: y, alpha, alignRight, x, y, w: m.boxW, h: m.boxH }
}

// `head` ({ w, h }) reserves room ABOVE the boxes for something drawn with them
// (the scout hover's tile): the whole block is placed, the boxes under it.
export function labelLayout(ctx, L, pointer, lines, tile, outward = false, keepClear = null, alignRight = false, head = null) {
  if (!pointer || !lines.length) return null
  const { hs, ys, pad, widths, cellW, boxW: bw, boxH: bh } = labelMeasure(ctx, lines)
  const boxW = Math.max(bw, head?.w || 0)
  const boxH = bh + (head?.h || 0)
  const gap = tile * 1.2 // a full tile of clear space off the cursor
  // place the box a gap off the cursor along a unit direction, clamped on-screen;
  // report how far it clears the keep-clear circle (negative = overlapping)
  const place = (ux, uy) => {
    const reach = gap + (Math.abs(ux) * boxW + Math.abs(uy) * boxH) / 2
    let lft = Math.max(4, Math.min(L.w - boxW - 4, pointer.x + ux * reach - boxW / 2))
    let tp = Math.max(4, Math.min(L.h - boxH - 4, pointer.y + uy * reach - boxH / 2))
    let clr = Infinity
    if (keepClear) {
      const nx = Math.max(lft, Math.min(keepClear.x, lft + boxW))
      const ny = Math.max(tp, Math.min(keepClear.y, tp + boxH))
      clr = Math.hypot(nx - keepClear.x, ny - keepClear.y) - keepClear.r
    }
    return { left: lft, top: tp, clr }
  }
  // candidate directions, best first. With a keep-clear circle (the player),
  // aim PERPENDICULAR to the player→cursor line — a triangle of player/cursor/
  // label — trying the centre-ward side first, then the other, then straight
  // away from the player. Try each and take the first that clears; else the one
  // that clears most. (This behaves at the edges, where a single direction +
  // push would fight the clamp.)
  let dirs
  if (keepClear && !outward) {
    let px = pointer.x - keepClear.x
    let py = pointer.y - keepClear.y
    const pl = Math.hypot(px, py) || 1
    px /= pl
    py /= pl
    const towardC = -py * (L.cx - pointer.x) + px * (L.cy - pointer.y)
    const perpA = towardC >= 0 ? [-py, px] : [py, -px]
    const perpB = towardC >= 0 ? [py, -px] : [-py, px]
    dirs = [perpA, perpB, [px, py]] // two perpendiculars, then away from the player
  } else {
    const s = outward ? -1 : 1
    let dx = (L.cx - pointer.x) * s
    let dy = (L.cy - pointer.y) * s
    const dl = Math.hypot(dx, dy) || 1
    dirs = [[dx / dl, dy / dl]]
  }
  let best = null
  for (const [ux, uy] of dirs) {
    const p = place(ux, uy)
    if (p.clr >= 0) {
      best = p
      break
    }
    if (!best || p.clr > best.clr) best = p
  }
  return { lines, left: best.left, top: best.top + (head?.h || 0), hs, ys, pad, widths, cellW, pointer, alignRight }
}

// A line box read as a 3D slab lit from the cursor: only the edges that FACE the
// cursor (the cursor is on their outer side) are "front" — the away edges are
// hidden. Returns the front edges as [[x1,y1],[x2,y2]] segments.
function boxFrontEdges(pointer, left, y, w, lineH) {
  const r = left + w
  const b = y + lineH
  const edges = []
  if (pointer.y < y) edges.push([[left, y], [r, y]]) // top
  if (pointer.y > b) edges.push([[left, b], [r, b]]) // bottom
  if (pointer.x < left) edges.push([[left, y], [left, b]]) // left
  if (pointer.x > r) edges.push([[r, y], [r, b]]) // right
  return edges
}

// thin leader lines from the cursor to the corners of the FRONT edges only — a
// little fan (white everywhere; the boxes wear black borders). Away corners are culled (as if
// the box faced the cursor), and where boxes STACK the shared/interior corners
// are dropped too. Drawn under the hover trail + boxes.
// …the fan's SEGMENTS: [corner, pointer] pairs, one per front corner (the
// fuse of the intake lights these one length at a time — see the dot's click)
export function fanSegments(lay) {
  if (!lay) return []
  const { lines, left, top, hs, ys, widths, pointer } = lay
  // count each corner across all line boxes: a point shared by ≥2 boxes sits on
  // the interior of the stacked outline, so it's not a real corner to fan to
  const count = new Map()
  lines.forEach((l, i) => {
    const y = top + ys[i]
    const x0 = rowLeft(lay, i) // …its OWN left: right-aligned rows do not share the block's
    for (const cx of [x0, x0 + widths[i]]) {
      for (const cy of [y, y + hs[i]]) {
        const k = cx + "," + cy
        count.set(k, (count.get(k) || 0) + 1)
      }
    }
  })
  const out = []
  const done = new Set()
  lines.forEach((l, i) => {
    const y = top + ys[i]
    const x0 = rowLeft(lay, i)
    for (const [a, b] of boxFrontEdges(pointer, x0, y, widths[i], hs[i])) {
      for (const c of [a, b]) {
        const k = c[0] + "," + c[1]
        if (count.get(k) >= 2 || done.has(k)) continue // shared/interior or already drawn
        done.add(k)
        // THE PAPER'S CORNER (2026-09-04): the box's 2px border straddles its
        // rect, so the rect corner is the border's middle — the line ends a
        // half-border in, on the corner of the paper itself
        out.push([[c[0] === x0 ? c[0] + FAN_IN : c[0] - FAN_IN, c[1] === y ? c[1] + FAN_IN : c[1] - FAN_IN], pointer])
      }
    }
  })
  return out
}
const FAN_IN = 1 // half the box border: where the paper's corner is
export function labelFan(ctx, lay, stroke = null) {
  if (!lay) return
  stroke = stroke || theme("--surface", "#111") // themed: the label paper colour
  ctx.save()
  ctx.setLineDash([])
  ctx.strokeStyle = stroke
  ctx.globalAlpha = lay.alpha ?? 1 // the fan fades with its box
  ctx.lineWidth = 1
  ctx.lineCap = "round"
  ctx.beginPath()
  for (const [c, p] of fanSegments(lay)) {
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(c[0], c[1])
  }
  ctx.stroke()
  ctx.restore()
}

export function labelBox(ctx, lay, border = null) {
  if (!lay) return
  // themed paper + ink — the labels follow the light/dark switch
  const paper = theme("--surface", "#111")
  const inkCol = theme("--text", "#eee")
  border = border || paper
  const { lines, top, hs, ys, pad, widths, cellW } = lay // …a row's own left comes from rowLeft
  const fade = lay.alpha ?? 1 // the whole block eases in as one
  if (fade <= 0.001) return
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"
  ctx.lineJoin = "round"
  ctx.setLineDash([])
  // one cell = one bordered box; a plain line is a single cell, a `cells`
  // line lays its boxes edge-to-edge along the row
  const cell = (l, x, y, w, h) => {
    ctx.font = lineFont(l) // must match labelMeasure's measurement, or the box mis-sizes
    const f = fade * (l.fade ?? 1) // …and one cell can fade in on its own (the bar's angle cell)
    ctx.globalAlpha = f
    if (l.dashed) {
      // A HOLLOW SLOT — dashed border, no paper: the box for a thing that ISN'T
      // there, so what's behind shows through the gap it stands for. A `thin`
      // one draws its dashes at 1px, in its text's own tint.
      ctx.setLineDash([4, 3])
      ctx.strokeStyle = l.color || inkCol
      ctx.lineWidth = l.thin ? 1 : 2
      if (l.thin) ctx.globalAlpha = (l.alpha ?? 0.55) * f
      ctx.strokeRect(x, y, w, h)
      ctx.setLineDash([])
      ctx.globalAlpha = (l.alpha ?? 0.55) * f
      ctx.fillStyle = l.color || inkCol
      if (l.icon) drawItemIcon(ctx, l.icon, x + padOf(l), iconTopOf(ctx, l, y, h), iconSideOf(l), ctx.fillStyle)
      ctx.fillText(l.text, x + padOf(l) + iconRoomOf(l), y + h / 2)
      return
    }
    ctx.fillStyle = l.fill || (l.invert || l.dim ? inkCol : paper) // `invert` = ink box, paper figure (marks the higher side); `fill` = its own paper
    // `dim` is HALF inverted — paper with the ink laid over it at half strength,
    // so the box reads as on but held back (replay mode's clock: grey, not black)
    if (l.dim) {
      ctx.fillStyle = paper
      ctx.fillRect(x, y, w, h)
      ctx.globalAlpha = f * 0.5
      ctx.fillStyle = inkCol
    }
    ctx.fillRect(x, y, w, h)
    ctx.globalAlpha = f
    // the WHOLE box is bordered (caps the fan so lines never poke past the edge)
    ctx.strokeStyle = l.fill || (l.invert || l.dim ? inkCol : border)
    ctx.lineWidth = 2
    ctx.strokeRect(x, y, w, h)
    ctx.globalAlpha = (l.alpha ?? 1) * f
    ctx.fillStyle = l.color || (l.invert || l.dim ? paper : inkCol)
    // the cell's icon, in the colour its words take, and the words after it
    if (l.icon) drawItemIcon(ctx, l.icon, x + padOf(l), iconTopOf(ctx, l, y, h), iconSideOf(l), ctx.fillStyle)
    const tx = x + padOf(l) + iconRoomOf(l)
    if (l.runs) {
      // RUNS (2026-09-02): one box, several strengths — `text` is the runs
      // joined (that's what labelMeasure sized the box by), and each run draws
      // at its own alpha, butted against the last, no gaps
      let rx = tx
      for (const r of l.runs) {
        ctx.globalAlpha = (r.alpha ?? l.alpha ?? 1) * f
        ctx.fillText(r.text, rx, y + h / 2)
        rx += ctx.measureText(r.text).width
      }
    } else ctx.fillText(l.text, tx, y + h / 2)
  }
  lines.forEach((l, i) => {
    const y = top + ys[i]
    const x0 = rowLeft(lay, i)
    if (l.cells) {
      let x = x0
      l.cells.forEach((c2, j) => {
        cell(c2, x, y + (c2.dy ?? 0), cellW[i][j], hs[i])
        x += cellW[i][j]
      })
    } else cell(l, x0, y, widths[i], hs[i])
  })
  ctx.globalAlpha = 1
}

// fan + box together — for the no-trail case (the radial menu's focus label),
// which sits AWAY from the player/tile
export function cursorLabel(ctx, L, pointer, lines, tile, { outward = false, stroke = null, keepClear = null, alignRight = false } = {}) {
  const lay = labelLayout(ctx, L, pointer, lines, tile, outward, keepClear, alignRight)
  labelFan(ctx, lay)
  labelBox(ctx, lay, stroke || theme("--text", "#eee"))
}
// …and A THING'S: the same label with its icon (its name in lib/itemicons.js,
// or null for none) standing over the boxes — big, loose (no box of its own),
// in the paper's colour straight on what lies behind. The block is placed
// whole, icon and all.
const ICON_HOVER = 64
function iconLabel(ctx, L, pointer, lines, tile, icon, stroke = null) {
  const lay = labelLayout(ctx, L, pointer, lines, tile, false, null, false, icon ? { w: ICON_HOVER, h: ICON_HOVER + CHROME_M } : null)
  labelFan(ctx, lay)
  labelBox(ctx, lay, stroke || theme("--text", "#eee"))
  if (icon && lay) drawItemIcon(ctx, icon, lay.left, lay.top - ICON_HOVER - CHROME_M, ICON_HOVER, theme("--surface", "#111"))
}
// …an item's, by its kind
const itemLabel = (ctx, L, pointer, lines, tile, k, stroke = null) => iconLabel(ctx, L, pointer, lines, tile, iconOf(k), stroke)

// THE SAME BOXES, PINNED — every piece of chrome in the game is one of these:
// the title bar, the corner readouts, the setup screens' key. `anchor` takes
// `left` or `right` and `top` or `bottom`, plus an `alpha` for fading in.
// Returns its rect, so a stack can hang the next one off it.
export function panel(ctx, lines, anchor, border = null) {
  const lay = labelPanel(ctx, lines, anchor)
  labelBox(ctx, lay, border)
  return lay
}

// A THOUGHT (a watched save's note): the note's rows in one narrow column of
// boxes beside the figure's head, on the side away from the cursor (right when
// there is none), kept on screen, and one line in the paper's colour from the
// head to the box's near corner.
const THOUGHT_W = 220 // the column's widest row, in px
let thoughtDrawn = null // the head's x and the side, as last drawn — a cursor crossing the head flips it
function drawThought(ctx, L, text, head, headR, cursor) {
  const maxW = Math.min(L.w - CHROME_M * 2, THOUGHT_W)
  const rows = wrapRows(ctx, text, maxW)
  ctx.font = lineFont({})
  const w = Math.max(0, ...rows.map(r => ctx.measureText(r.text).width))
  const lines = rows.map(r => ({ ...r, minW: w }))
  const m = labelMeasure(ctx, lines)
  const right = !cursor || cursor.x <= head.x
  thoughtDrawn = { x: head.x, right }
  const off = headR * 1.5 + 28 // out from the head's middle to the box's near side
  const left = Math.round(Math.min(Math.max(right ? head.x + off : head.x - off - m.boxW, CHROME_M), L.w - CHROME_M - m.boxW))
  const top = Math.round(Math.min(Math.max(head.y - headR - m.boxH, CHROME_M + lineHOf({}) * 2), L.h - CHROME_M - m.boxH))
  const corner = { x: right ? left + FAN_IN : left + m.boxW - FAN_IN, y: top + m.boxH - FAN_IN }
  const a = Math.atan2(corner.y - head.y, corner.x - head.x)
  const paper = theme("--surface", "#111")
  ctx.save()
  ctx.setLineDash([])
  ctx.strokeStyle = paper
  ctx.lineWidth = 1
  ctx.lineCap = "round"
  ctx.beginPath()
  ctx.moveTo(head.x + Math.cos(a) * headR * 1.2, head.y + Math.sin(a) * headR * 1.2)
  ctx.lineTo(corner.x, corner.y)
  ctx.stroke()
  ctx.restore()
  panel(ctx, lines, { left, top }, theme("--text", "#eee"))
}

// ── THE MORPH TOOLKIT (2026-08-28) ────────────────────────────────────
// Nothing in this game should cut from one state to another: a thing grows out
// of what it already was — same identity, new size, new place — so the eye
// follows it rather than re-finding it. Every asset's transition is built from
// these, so they share one feel instead of each inventing an ease:
//   mix(a, b, t)      — a number between two states
//   mixPt(a, b, t)    — …and a point
//   mixAng(a, b, t)   — …an angle, the shortest way round (no unwinding)
//   EASE.io / .out / .back — the three curves: settle, arrive, arrive-with-life
// A transition is then: an amount (0→1 on its own clock) put through a curve,
// and every property of the asset mixed by it. See the focused skill's shape,
// which travels with its glyph from the ring to the top-right seat, growing.
export const mix = (a, b, t) => a + (b - a) * t
export const mixPt = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) })
export const mixAng = (a, b, t) => {
  let d = b - a
  d = ((((d + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI
  return a + d * t
}
// THE ZOOM READOUT — the map's zoom ("2.4x", 1x the map's own fit), a box at
// the very bottom centre on the corners' own line, like the rest of the
// chrome. `a` is its fade.
function drawZoomRead(ctx, L, text, a) {
  const line = [{ text }]
  const m = labelMeasure(ctx, line)
  panel(ctx, line, { left: Math.round(L.w / 2 - m.boxW / 2), bottom: L.h - CHROME_M, alpha: a }, theme("--text", "#eee"))
}

export const EASE = {
  io: u => (u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2), // settle both ends
  out: u => 1 - Math.pow(1 - u, 4), // quick away, long landing
  in: u => u * u, // a little ease-in: slow off the mark, quick arrival (gentle — quadratic)
  back: u => {
    const c = 1.70158
    return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2) // …with a little life at the end
  }
}

export const REGROW_EYE = 6 // the scout level that lets you SEE a picked patch coming back

// WHO YOU ARE, on the cursor — SHARED (2026-08-28): the game and the setup
// flow draw the same block, from the same code. `me` is { rows: [[key, val]…],
// pic }: one box per fact in the label's own furniture, with the FACE as a box
// of its own down the left, full height, its width following the picture's
// shape. (It lived inside the renderer's frame; setup was reinventing it.)
export function identityLabel(ctx, L, pointer, me, ink) {
  if (!me || !pointer) return
    const lines = me.rows.map(([k, val]) => ({ cells: [{ text: k, alpha: 0.6 }, { text: String(val) }] }))
    const m = labelMeasure(ctx, lines)
    const img = me.pic
    const H = m.boxH
    // the picture keeps its shape, within reason — a panorama or a pillar
    // would wreck the block, so the width is clamped either side of square
    const ratio = img && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1
    const imgW = img ? Math.round(H * Math.max(0.6, Math.min(1.8, ratio))) : 0
    const w = m.boxW + imgW
    const p = pointer
    const left = Math.max(4, Math.min(L.w - w - 4, p.x + 14))
    const top = Math.max(4, Math.min(L.h - H - 4, p.y - H - 10))
    if (img) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, top, imgW, H)
      ctx.fillStyle = theme("--surface", "#111")
      ctx.fill()
      ctx.clip()
      // COVER: fill the box, crop the overflow, never squash a face
      const scale = Math.max(imgW / img.naturalWidth, H / img.naturalHeight)
      const dw = img.naturalWidth * scale
      const dh = img.naturalHeight * scale
      ctx.drawImage(img, left + (imgW - dw) / 2, top + (H - dh) / 2, dw, dh)
      ctx.restore()
      ctx.strokeStyle = theme("--text", "#eee")
      ctx.lineWidth = 2
      ctx.globalAlpha = 1
      ctx.strokeRect(left, top, imgW, H)
    }
    labelBox(ctx, { lines, left: left + imgW, top, hs: m.hs, ys: m.ys, pad: m.pad, widths: m.widths, cellW: m.cellW }, ink)
  }

export function createRenderer(sim0) {
  // THE SIM IS A BINDING, NOT A CONSTANT (2026-08-05). Everything below reads
  // `sim` by name, so pointing that name at a DIFFERENT sim re-aims the whole
  // renderer in one move — which is how the game looks at a past day: the
  // controller hydrates a scratch sim to the moment in question and hands it
  // over. Nothing else changes; the world simply is what it was.
  let sim = sim0
  let menuLayout = null // last radial-menu layout (hit list), refreshed each draw
  let skillLayout = [] // last skills-ring hit list (learnable slots on the clock), refreshed each draw
  let kitchenLayout = [] // last kitchen hit list — every live box: [{ k, op: "add" | "remove" | "cook", left, top, w, h }]
  let timelineLayout = [] // …and the timeline's — every live box: [{ id, left, top, w, h }]
  let timelineNums = [] // …and its level numbers, as drawn: [{ level, left, top, w, h }]
  let timelineNumHover = null // the closed column whose number is under the pointer — its label rides the cursor
  let itemLayout = [] // last pack-box hit list (lower-left), the worn row's boxes with it — [{ i, k, n, x, y, w, h, edge? }]
  let makeLayout = [] // …and the make block's over it — [{ id, x, y, w, h }]
  let groundLayout = [] // …and the tile's own pile (lower-right), the same shape
  let rowMenuLayout = [] // …and the action list open ON one of those boxes — [{ id, disabled, x, y, w, h }]
  let rowMenuRect = null
  // its rise has to keep its OWN clock: the corner rows draw before the frame's
  // listBusy reset in the menu-closed path, so the shared flag would be wiped
  // the moment this list set it and the rows would freeze half risen
  let rowMenuBusy = false
  let rowMenuKey = "" // which box the open list belongs to — moving to another box re-runs its rise
  let quickBtns = [] // last on-screen corner-button hit rects — [{ key, x, y, r }]
  let wakeHits = [] // asleep, every way out while it can be pressed: the wake button, the dream's seat glyph, its word icon — { x, y, r } or { rect }
  let punchCv = null // small compose sheet for a PUNCHED corner button (icon = a hole in the hex)
  const quickIn = new Map() // key → when it appeared: the buttons fade in with a small size pop
  const QUICK_MS = 420
  let quickAnimating = false
  const quickPopping = () => quickAnimating
  // THE ACTION FLASHES IN: the moment an action starts, its entry drops into the
  // head's place on the bar, down from above while fading in, and follows it
  // (a walk's tile ticks as it goes). With the log closed it fades out where it
  // stands once the action lands, never before LOG_FLASH_MIN; open it stays.
  const LOG_FLASH_IN = 200
  const LOG_FLASH_OUT = 500
  const LOG_FLASH_MIN = 1000
  let logSeen = null // { i, day } — the newest entry the bar has shown
  let logFlash = null // { k, text, t0, a0, endAt } — endAt null while the action runs
  let logHeadPending = false // the bar's head is the running action — the list keeps the last landed entry
  const logFlashOutAt = f => Math.max(f.endAt, f.t0 + LOG_FLASH_MIN - LOG_FLASH_OUT)
  const logFlashIn = (f, now) => EASE.out(Math.min(1, (now - f.t0) / LOG_FLASH_IN))
  const logFlashOut = (f, now) => (f.endAt == null ? 0 : EASE.out(Math.max(0, Math.min(1, (now - logFlashOutAt(f)) / LOG_FLASH_OUT))))
  const logFlashAlpha = (f, now) => (f.a0 + (1 - f.a0) * logFlashIn(f, now)) * (1 - logFlashOut(f, now))
  const logFlashing = () => !!logFlash && (logFlash.endAt == null || performance.now() < logFlashOutAt(logFlash) + LOG_FLASH_OUT)
  const inRect = (p, r) => !!r && p.x >= r.left && p.x <= r.left + r.w && p.y >= r.top && p.y <= r.top + r.h
  const onWake = p => !!p && wakeHits.some(h => (h.rect ? inRect(p, h.rect) : Math.hypot(p.x - h.x, p.y - h.y) <= h.r))
  let meCellRect = null // the bar's NAME cell — opens who you are (2026-09-02: it was the lower-left corner, on hover)
  let meRect = null // …and the block it drops: the face and the npub
  let angleCellRect = null // the bar's ANGLE cell — drops the games (2026-09-04: NEW GAME and the shelf moved here from under the name)
  let angleNewRect = null // …NEW GAME, the first row of that list
  let angleGameLayout = [] // …and the shelf's rows — [{ id, current, x, y, w, h }]
  let placeRect = null // …and the lower-right one — opens where you are
  let titleCellRect = null // the bar's NAME cell — opens the helpers
  let dayCellRect = null // the DAY you're on, in the bar — opens the days you've played
  let barKeys = [] // the replay bar's own cells while it's up — [{ key, left, top, w, h }]
  let dayLayout = [] // …and that list's rows — [{ day, x, y, w, h }]
  let logsBarRect = null // …and the clock, which opens the log
  let helperLayout = [] // the open helpers list's rows — [{ id, x, y, w, h }]
  let logLayout = [] // …and the open log's rows — [{ i, x, y, w, h }], i indexing the day
  let logHead = null // …the newest of them, which rides the clock's own line
  let logRunRect = null // …and the REPLAY button on whichever row is hovered
  let logRestoreRect = null // …with RESTORE beside it — rewind the save to just before that row
  // EVERY BOX THE CHROME DRAWS, so the world knows to stop reading tiles beneath
  // it. Not just the ones that open something: a box is a box, and the map behind
  // any of them is not what you're pointing at. Kept per drawing site, because
  // the bar's rows survive a cached frame while the lists redraw every frame.
  let chromeBar = [] // the title / day / clock rows
  let helpersRect = null // …the name's list
  let packRect = null // …what you carry
  let wornRect = null // …and what you wear, on the load under it
  let makeRects = [] // …what you can do, over it and over the ground (one rect per side)
  let loadRect = null // …the load it stands on, bottom left — opens "drop everything"
  let raftRect = null // …and the raft moored where you stand, left of the place's name
  let builtRect = null // …and the building on your tile, left of those
  let groundRect = null // …and what lies on the tile (the column on the name)
  let sleepRect = null // …and SLEEP, over the tile's rows, wherever you can lie down
  const rectOf = lay => (lay ? { left: lay.left, top: lay.top, w: lay.w, h: lay.h } : null)
  let logsRect = null // the unrolled log's block (the wheel scrolls it) …
  let logsMaxScroll = 0 // …and how many rows it can still travel
  let logsLeft = 0 // …and where it hangs from: the bar's own TIME column,
  let logsTop = 0 // just under the bar
  let helpersLeft = 0 // …and where the name's list hangs from
  let helpersTop = 0
  let daysLeft = 0 // …and the played-days column, under its bar cell
  let daysTop = 0
  let meLeft = 0 // …and who you are, under your name's cell
  let meTop = 0
  let anglesLeft = 0 // …and the games, under the angle's cell
  let anglesTop = 0
  let intakeDot = null // the "dot" phase's one mark — { x, y, r }, for its hover and click
  // ── THE INTAKE'S OWN MOTION (2026-09-03) ────────────────────────────
  // THE PULL: before anything is clicked, the home centre's dot and the cursor
  // attract. The dot brightens as you near it and holds full once you're in
  // growth range; there an EDGE stretches from the centre toward a point that
  // lags your hand, its resting length an exponential of how near you are (a
  // hair far out, the whole way at the tile), on a damped spring that quickens
  // as you close in. Still for a beat, it breathes — all the way back to the
  // centre when far, only at the tip when near. Inside the tile it CONNECTS:
  // the dashes open and march, and the title stands at the cursor — the
  // game's own hover label. A new move softly resets it.
  // THE CLICK: the label stands where the click found it — its lines RETREAT
  // into the box, then the box wipes out where it stands (the reveal's wipe
  // again, hiding) while the title wipes in at its corner, the same way. A
  // SECOND DOT then rides out to that box's lower-right corner and rests
  // there, hovering it: the line runs centre — dot — your cursor, ants
  // marching on both. Then THE REEL: whenever your hand rests the dot keeps
  // trying for the centre, gathering speed, and a move lets it go back to the
  // title. Reaching the centre it BLASTS — 360 of the clock's dots (one in
  // two) thrown out to settle at the clock's ring — and the signer is asked
  // as it goes. WITHOUT ONE the dot never leaves the title: the box says so
  // and offers to say what a signer is.
  // while it is waited for the ring and the user box (inverted) BREATHE as
  // one, all the dots at once. The key in hand, the box reads it in full —
  // still black, still breathing — while the profile is looked up, and a
  // light runs round the ring, dot after dot, scanning. The profile found,
  // the breath stops, the box shrinks onto the name and turns to paper, and
  // the ANGLE MENU fades in beside it with NEW GAME and the games on the
  // shelf. New game is the angle phase: the compass picker on the ring.
  const PULL = {
    reach: 12, // tiles out from the centre where the dot begins to brighten
    grow: 7, // …where it is full, and the edge begins to grow
    curve: 4, // the growth's exponent — almost nothing until very near
    lag: 220, // ms the aimed-at point trails the cursor
    far: 700, // the stretch's period far out…
    near: 120, // …and at the tile
    settle: 0.6, // the stretch's damping while moving (1 = no overshoot)
    still: 500, // ms of stillness before the edge breathes
    tip: 0.15, // the share of the edge that still breathes at the tile
    slow: 520, // the breath's clock far out…
    frantic: 110, // …and at the tile
    reset: 0.35, // the share of its length the edge keeps when a new move begins
    ants: 40 // the connected edge's marching clock (the lesson ring's own)
  }
  let pull = null // the pull's live state (see pullStep)
  // THE REEL (2026-09-04): after the click the cursor is a point of our own —
  // it follows the hand a lag behind, and, the box in its corner, is drawn to
  // the centre whenever the hand rests: reaching it is the blast
  const REEL = {
    still: 300, // ms of a resting hand before the pull takes hold
    tether: 0.7, // …the alpha of the line from the dot on to your own cursor
    decouple: 350, // …and how long that line takes to retreat into the dot, once a signer is there
    inMs: 900, // …the reeling in, from wherever it rests, eased in (gathering speed)
    outMs: 200, // …and letting go again on a move
    hit: 3 // px of the centre that count as reaching it
  }
  let reel = null // the travelling dot — { cur, aim, q, last, moved, at }; see the key phase
  let pullLabel = null // the dot phase's hover label as last drawn (its layout), for the click to freeze
  // THE LABEL'S ENTRANCE (2026-09-04): connected, its lines GROW from the cursor
  // to the paper's corners, and on arriving the paper WIPES across from the
  // lines' side, revealing the type. Disconnected, it all runs back.
  const LABEL_IN_MS = 520 // the whole entrance…
  const LABEL_LINES = 0.4 // …the lines' share of it, eased IN: slow off the cursor, quick onto the corners…
  const LABEL_OVERLAP = 0.08 // …and the wipe, eased OUT, starts this much before they land, so one motion reads through the handoff
  let labelT = 0 // its progress, 0..1
  let labelAt = 0 // …and its clock
  let signerT = 0 // …and the signer's word, which comes in the same way
  let signerAt = 0
  let frozenLabel = null // …and frozen at the click: it stands there while its lines retreat, then escapes
  let titleT0 = 0 // the click (0 = there was none: the title stands in its corner)
  let keyedAt = 0 // the key's arrival (0 = still waited for): the scan runs from here
  let keyBreath = 1 // …and the breath the ring was at, eased down to its rest
  let foundAt = 0 // the profile's arrival (0 = still looked up, -1 = known before this page drew)
  let foundBreath = 1 // …and the words' alpha at that moment, eased up to full
  let intakeSize = 0 // the intake frame's tile, for the angle picker's geometry
  let intakeAnim = false // the intake has motion this frame — keep frames coming
  const BLAST_MS = 800 // the dots' flight to the ring (a touch past it, then settling)
  const BLAST_OVER = 0.1 // …how far past
  const COOL_HOLD = 1500 // …the dots' own hues held full after the burst…
  const COOL_MS = 1800 // …then cooling to the grey over this
  const POP_MS = 360 // the burst's own pop: each dot swells and contracts over this…
  const POP_R = 2.4 // …by this much beyond its size
  const TRAIL_LEN = 0.45 // the trail behind each flying dot, as a share of its distance from the centre
  const RIPPLE_MS = 600 // a ripple ringing out of a landed dot…
  const RIPPLE_GAP = 140 // …the second one this much behind the first…
  const RIPPLE_R = 9 // …and how far out they ring
  const RETREAT_MS = 450 // the click: the label's lines retreat into its box…
  const ESCAPE_MS = 450 // …then the box wipes out where it stands (the reveal's wipe, hiding) and in at its corner, together
  const TO_TITLE_MS = 420 // …and our cursor slides onto the landed title's lower-right corner
  const HOVER_IN = 6 // …that far inside it, so the box reads hovered
  const DIAL_REST = 0.4 // the dial's dots at rest — the shade angle.js draws its own circles at (DOT_A)
  const UNSWEEP_EDGE = 14 // degrees of soft edge on the front that takes the lit sweep back into the angle
  const SCAN_MS = 2400 // one turn of the scanning light
  const SCAN_TAIL = 48 // the dots the light trails over
  const BOX_IN_MS = 450 // the user box's words fading in, once the title has landed
  const FOUND_STILL_MS = 350 // the profile lands: the box's breath eases to full…
  const FOUND_SHRINK_MS = 500 // …then the box shrinks from the key's width to the name's…
  const MENU_IN_MS = 450 // …and the angle menu fades in beside it
  // THE CLICK'S SEQUENCE IS STEPPED (2026-09-04, to work on each part): the
  // click starts the first part and every part waits at its end for the next
  // click — the lines into the box, the box to its corner and the cursor onto
  // it (one part). That one hands on BY ITSELF (2026-09-04 — the cursor rests
  // on the title, so a click there is the title's, not the sequence's) to the
  // reel, which ends by itself too: the cursor reaching the centre BLASTS, and
  // the signer is asked with it, from where it runs on. The clock reads as one
  // elapsed time that simply stops between parts; each part's start is
  // recorded, since the reel takes as long as it takes.
  const T_TITLE_IN = RETREAT_MS + ESCAPE_MS // the title is in its corner: the cursor sets off for it
  const INTAKE_PARTS = [T_TITLE_IN + TO_TITLE_MS, Infinity, Infinity]
  const REEL_PART = 1
  const BLAST_PART = 2
  let askDue = false // the blast has begun and the signer has not been asked yet (the host takes it)
  let intakeStage = 0 // the part playing or holding…
  let stageAt = 0 // …and when it began
  let stageBase = 0 // …the clock's reading at that moment…
  let stageStarts = [0] // …and every part's, for stepping back
  let blastRealAt = 0 // the blast's start in real time: the hues cool on it, through the hold after the flight
  const intakeSince = () => {
    if (!titleT0) return Infinity // no click on this page: the bar simply stands
    return stageBase + Math.min(INTAKE_PARTS[intakeStage], performance.now() - stageAt)
  }
  const intakePartDone = () => !!titleT0 && performance.now() - stageAt >= INTAKE_PARTS[intakeStage]
  // …and when the blast happened, on that clock. NO CLICK ON THIS PAGE (a
  // remembered key boots straight into the key phase) means it is long done:
  // 0, not Infinity — the clock is Infinity there too, and Infinity − Infinity
  // is NaN, which drew the whole ring at a NaN radius and lost it (2026-09-05).
  const intakeBlastAt = () => (!titleT0 ? 0 : intakeStage >= BLAST_PART ? stageStarts[BLAST_PART] : Infinity)
  // on to the next part (a click, or the reel reaching the centre)
  const advanceIntake = () => {
    if (!titleT0 || intakeStage >= INTAKE_PARTS.length - 1) return false
    stageBase += Math.min(INTAKE_PARTS[intakeStage], performance.now() - stageAt)
    intakeStage++
    stageStarts[intakeStage] = stageBase
    stageAt = performance.now()
    if (intakeStage === BLAST_PART) (blastRealAt = stageAt), (askDue = true) // …the ask goes out as the dots do
    return true
  }
  const chaseTo = (v, t, dt, ms) => v + (t - v) * (1 - Math.pow(0.001, dt / ms))
  const smooth01 = u => {
    u = Math.max(0, Math.min(1, u))
    return u * u * (3 - 2 * u)
  }
  // one frame of the pull — `p` the cursor (or null), `c` the centre, `hit`
  // the tile's radius, `size` a tile. Returns the edge's tip, its length, how
  // connected it is, and the dot's brightness; null with no cursor.
  function pullStep(now, p, c, hit, size) {
    if (!p) {
      pull = null
      return null
    }
    if (!pull) pull = { aim: { x: p.x, y: p.y }, len: 0, vel: 0, phase: 0, conn: 0, amp: 0, moved: now, wasStill: false, last: null, at: now }
    const st = pull
    const dt = Math.min(50, now - st.at)
    st.at = now
    if (!st.last || st.last.x !== p.x || st.last.y !== p.y) st.moved = now
    st.last = { x: p.x, y: p.y }
    st.aim.x = chaseTo(st.aim.x, p.x, dt, PULL.lag)
    st.aim.y = chaseTo(st.aim.y, p.y, dt, PULL.lag)
    const reach = PULL.reach * size
    const grow = PULL.grow * size
    const d = Math.hypot(st.aim.x - c.x, st.aim.y - c.y)
    const u = d <= hit ? 1 : d >= grow ? 0 : (grow - d) / (grow - hit) // 0..1 across the growth range
    const g = (Math.exp(PULL.curve * u) - 1) / (Math.exp(PULL.curve) - 1)
    const bright = d <= grow ? 1 : d >= reach ? 0 : smooth01((reach - d) / (reach - grow))
    const still = now - st.moved > PULL.still
    if (still && !st.wasStill) st.phase = 0
    if (!still && st.wasStill) (st.len *= PULL.reset), (st.vel = 0)
    st.wasStill = still
    st.conn = chaseTo(st.conn, d <= hit ? 1 : 0, dt, 140)
    st.amp = chaseTo(st.amp, still ? (1 - st.conn) * mix(1, PULL.tip, g) : 0, dt, still ? 320 : 120)
    const tau = mix(PULL.far, PULL.near, g)
    let target = g
    let period = tau
    let zeta = PULL.settle
    if (still) {
      st.phase += dt / mix(PULL.slow, PULL.frantic, g)
      const breath = (1 - Math.cos(st.phase)) / 2
      target = g * (1 - st.amp * (1 - breath))
      period = tau * 1.6
      zeta = mix(0.35, 0.2, g)
    }
    // the damped spring, sub-stepped so a slow frame can't blow it up
    const w = (2 * Math.PI) / period
    const k = w * w
    const cc = 2 * zeta * w
    const n = Math.ceil(dt / 8)
    const h = dt / n
    for (let i = 0; i < n; i++) {
      st.vel += (k * (target - st.len) - cc * st.vel) * h
      st.len += st.vel * h
    }
    if (st.len < 0) (st.len = 0), (st.vel = 0)
    if (st.len > 1.15) (st.len = 1.15), (st.vel = 0)
    return { tip: { x: c.x + (st.aim.x - c.x) * st.len, y: c.y + (st.aim.y - c.y) * st.len }, len: st.len, conn: st.conn, bright }
  }
  // THE LISTS DROP IN (2026-08-28): opening any of the bar's menus slides its
  // rows down into place, each a beat behind the one above, so they stack. One
  // clock per list, started the frame it opens and cleared when it closes.
  // A BEAT PER ROW (2026-09-03): the stagger is a fixed step from one row to
  // the next, so a list takes as long as it has rows — two rows a beat apart,
  // ten rows ten beats. (It was a fixed window the whole stack was spread
  // over, which held two rows far apart and crammed a long list together.)
  const LIST_MS = 150 // one row's own slide
  const LIST_STEP = 45 // …and the beat from each row's start to the next's
  const listT0 = new Map()
  let listBusy = false
  const easeIO = u => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2)
  const listIn = (key, open) => {
    if (!open) {
      listT0.delete(key)
      return null
    }
    if (!listT0.has(key)) listT0.set(key, performance.now())
    const t = performance.now() - listT0.get(key)
    return i => {
      const u = Math.max(0, Math.min(1, (t - i * LIST_STEP) / LIST_MS))
      if (u < 1) listBusy = true
      return easeIO(u)
    }
  }
  const listsAnimating = () => listBusy
  let daysClockRect = null // …the hours box sitting beside the selected day, which opens the log
  // THE EYE (2026-08-28): a single dot inside the player's own body, looking
  // wherever the cursor is. It is TRAPPED in the token's hex — free to roam
  // anywhere inside it, not pinned to a ring — and because the trap is a
  // clamp on the pointer itself, an eye whose cursor is over the player has
  // nothing to clamp: it sits exactly under it and the two merge. Awake only.
  let eye = null // its screen point at the feet' level (the lamp rides it)
  let eyeLook = null // …and its LOOK: the offset from the head's centre, in head radii, eased after the cursor
  let eyeMoving = false
  let menuTile = null // the grown menu tile as DRAWN — { x, y, r, deg }
  let backRect = null // a category's back icon, as drawn — the way out to the ring
  let voiceRect = null // THE INNER VOICE's box as drawn — a click on it reads it (see drawVoice)
  let journalLayout = [] // lore's journal's hit list — every name: [{ id, left, top, w, h }]

  // THE INNER VOICE (lore) — a first, said the moment it happens: what was first
  // on top, inverted, and how many more wait behind it, then what the voice
  // says, in the big type, a column of rows as wide as the widest, standing
  // bottom centre over everything. A journal entry opens here too, its date on
  // top. Under the pointer the rows invert, as any box you can click does; the
  // click reads it (grid.js).
  function drawVoice(ctx, L, voice, pointer) {
    const big = { big: true }
    const maxW = Math.min(L.w - CHROME_M * 2, 760) - padOf(big) * 2
    const rows = voice.lines.flatMap(t => wrapRows(ctx, t, maxW, big))
    ctx.font = lineFont(big)
    const w = Math.max(0, ...rows.map(r => ctx.measureText(r.text).width))
    const head = { cells: [{ text: voice.head, invert: true }, ...(voice.more > 0 ? [{ text: `+${voice.more}`, alpha: 0.6 }] : [])] }
    const lines = [head, ...rows.map(r => ({ ...r, minW: w }))]
    const m = labelMeasure(ctx, lines)
    const left = Math.round((L.w - m.boxW) / 2)
    const bottom = L.h - CHROME_M - lineHOf({}) * 2 // two text boxes up off the bottom
    voiceRect = { left, top: bottom - m.boxH, w: m.boxW, h: m.boxH }
    if (pointer && inRect(pointer, voiceRect)) for (const l of lines.slice(1)) l.invert = true
    panel(ctx, lines, { left, bottom }, theme("--text", "#eee"))
  }
  // WHAT A FOUND TILE COUNTS AS, on the scout's lists: its land type — and off
  // the land `river`, `home` (the middle board, all of it) or `centre` (a
  // board's own middle tile).
  const scoutKindOf = g => {
    if (sim.isRiver(g)) return "river"
    const h = sim.boardHexOf(g)
    if (!h) return null
    if (!h[0] && !h[1]) return "home"
    if (eq(sim.centreOf(h), g)) return "centre"
    return sim.typeNameAt(g)
  }
  // THE TALLY: the counts the lists print — the found tiles by kind (`rows`)
  // and by height (`heights`, a tile's elevation as text, "7", "-2"; none off
  // the land). Kept until the world changes; low ground first, the rest after
  // the land.
  const SCOUT_KINDS = ["water", "beach", "marsh", "plain", "forest", "mountain", "cliff", "peak", "river", "home", "centre"]
  let scoutTallyMemo = null
  function scoutTally() {
    const stamp = sim.worldStamp() + ":" + sim.depth()
    if (scoutTallyMemo && scoutTallyMemo.sim === sim && scoutTallyMemo.stamp === stamp) return scoutTallyMemo
    const by = {}
    const high = {}
    for (const g of sim.discovered()) {
      const k = scoutKindOf(g)
      if (!k) continue
      ;(by[k] || (by[k] = { k, n: 0 })).n++
      const land = sim.landAt(g)
      if (land) high[land.elevation] = (high[land.elevation] || 0) + 1
    }
    const rank = k => (SCOUT_KINDS.indexOf(k) + 1 || SCOUT_KINDS.length + 1)
    const rows = Object.values(by).sort((a, b) => rank(a.k) - rank(b.k))
    const heights = Object.keys(high).sort((a, b) => a - b).map(hk => ({ hk, n: high[hk] }))
    return (scoutTallyMemo = { sim, stamp, rows, heights })
  }
  let barClock = "00:00" // the bar's own hh:mm reading — the days column borrows it while looking back
  let logsRows = [] // …and the rows themselves (both outlive the menu scene cache,
  // (both outlive the menu scene cache, which redraws the list on its own)
  let menuBlur = null // CACHED blurred+dimmed world backdrop for the menu (a full-screen
  let menuBlurStamp = "" // blur is costly) — rebuilt only when the view under it moves
  let menuScene = null // CACHED full static menu frame (everything BUT the live foreground),
  let menuSceneStamp = "" // blitted each idle frame so only ring/labels/card/logs/dot redraw
  // SEATS ARE KEPT (2026-09-09): a category's items hold the cell they were
  // first given, and KEEP IT ACROSS RELOADS (2026-09-10). Using a thing up
  // leaves its seat EMPTY — nothing slides up to take it, and the card notches
  // around the gap — and the next new item fills the lowest empty seat. Per
  // category, by name: seat index → node id, a null being a held, empty seat.
  // It rides localStorage, not the save: the save is the action log, and where
  // a thing sits on screen is a habit of the hands, not a move in the game.
  // One map for every game on the shelf, so a kind keeps its place wherever you
  // play — and a seating that no longer matches your pack heals itself, since
  // an id that isn't there frees its seat and the trailing gaps are refilled.
  const FAN_SEATS_KEY = KEYS.fanSeats
  const fanSeats = new Map(readFanSeats())
  // …read defensively, like every other stored blob: anything that isn't a list
  // of ids is dropped rather than trusted into the layout
  function readFanSeats() {
    try {
      const raw = JSON.parse(localStorage.getItem(FAN_SEATS_KEY) || "{}")
      const out = []
      for (const [cat, seats] of Object.entries(raw)) {
        if (!Array.isArray(seats)) continue
        const seen = new Set()
        out.push([
          cat,
          seats.map(id => {
            if (typeof id !== "string" || seen.has(id)) return null // one seat per id
            seen.add(id)
            return id
          })
        ])
      }
      return out
    } catch {
      return []
    }
  }
  function saveFanSeats() {
    try {
      localStorage.setItem(FAN_SEATS_KEY, JSON.stringify(Object.fromEntries(fanSeats)))
    } catch {}
  }
  // the frame's seating for `list` — the nodes by seat, holes included
  function seatNodes(skill, list) {
    const cat = skill || "ring"
    let seats = fanSeats.get(cat)
    if (!seats) fanSeats.set(cat, (seats = []))
    const here = new Map(list.map(n => [n.id, n]))
    let moved = false // only a seating that CHANGED is written back
    // let go of what's GONE first, so a thing that replaces another (a tool's
    // fine tier for its crude one) drops straight into the seat just freed
    for (let i = 0; i < seats.length; i++)
      if (seats[i] && !here.has(seats[i])) (seats[i] = null), (moved = true)
    const seated = new Set(seats.filter(Boolean))
    for (const n of list) {
      if (seated.has(n.id)) continue
      const i = seats.indexOf(null)
      seats[i < 0 ? seats.length : i] = n.id
      seated.add(n.id)
      moved = true
    }
    if (moved) saveFanSeats()
    return seats.map(id => (id ? here.get(id) : null))
  }

  const disp = () => DISPLAY.get(sim.orient())

  // ── pixel geometry ─────────────────────────────────
  // The area the grid actually gets: full width, below the top status line.
  let frame = { w: 0, h: 0, cx: 0, cy: 0 } // set per draw; hit-tests reuse the last one
  const setFrame = L => (frame = gridFrame(L))
  // RIVER VIEW: while the player stands in a river (nobody's board), the
  // camera centres THEM and the boards move instead — the classic inversion.
  // cam is the pixel offset that pins the anchor tile to the frame centre.
  let cam = { x: 0, y: 0 }
  let camFrom = null // the slide's departure point (null = at rest)
  let camT0 = 0 // …and its start time
  let camMs = 700 // this glide's duration — SET PER SLIDE from how far it travels
  let camMove = false // is this glide MOVE-driven? (then it uses the asymmetric quad below)
  let freeCam = false // FREE-PAN mode: the camera stops following; the player drags it (menu still centres)
  let camHold = false // a TRANSIT GRAB: mid-walk the map was dragged — the camera lets go until the walk lands
  // the DREAM camera's acquire glide (2026-08-30): entering the dream (and each
  // lap restart, when the ghost teleports back to the day's start) used to SNAP
  // the camera onto the ghost's track. It now departs from wherever it stands
  // and eases onto the LIVE track with the camera's own distance-scaled
  // smootherstep, then pins and follows.
  let dreamCamOn = false // tracking the ghost (acquire glide running or landed)
  let dreamCamFrom = null // the acquire's departure point
  let dreamCamT0 = 0
  let dreamCamMs = 0
  let dreamLastI = -1 // last dream row — a step BACKWARD is a lap restart (re-acquire)
  const CAM_EASE_IN = 0.4 // the camera: SHORT ease-in, LONG ease-out (40% / 60%) — a gentle, drawn-out settle
  // The slide's length scales with the DISTANCE it covers (≈ how many tiles the
  // camera crosses), clamped. A single-tile step barely moves the camera, so a
  // fixed long tween left it crawling into place long after the token landed —
  // that lag is what read as jank. Short hops settle fast; only the big jumps
  // (a teleport across boards) earn the full unhurried, cinematic glide.
  const CAM_MS_PER_TILE = 120 // real ms per tile of camera travel
  const CAM_MS_MIN = 260 // a one-tile hop still eases, just briskly
  const CAM_MS_MAX = 1000 // and a long haul never drags past this
  const easeInOut = t => t * t * t * (t * (t * 6 - 15) + 10) // smootherstep: gentle out AND in
  const easeOutQuart = t => 1 - Math.pow(1 - t, 4) // strong ease-out = cubic-bezier(0.25, 1, 0.5, 1)
  // `onTile`: frame the anchor tile itself rather than its board's centre —
  // as `direct` does, but without overriding a camera the hand has hold of
  function setCam(anchor, size, direct = false, moveMs = 0, onTile = false) {
    const centre = !direct && !onTile && anchor ? sim.boardCentreOf(anchor) : null
    const anchorTile = centre || anchor || [0, 0]
    const f = sim.orient().f
    const target = {
      x: size * (f[0] * anchorTile[0] + f[1] * anchorTile[1]),
      y: size * (f[2] * anchorTile[0] + f[3] * anchorTile[1])
    }
    // anchor changes — menu centring, crossings, river wades — SLIDE eased. When a
    // MOVE drives the change, the glide borrows the move's own duration so cube and
    // camera run the same window (a DIFFERENT quad — longer in, shorter out — so it
    // trails then catches up); otherwise its LENGTH tracks the distance.
    const now = performance.now()
    if (!camTargetPos) {
      cam = camTargetPos = target // very first frame: no glide into existence
      return
    }
    // FREE-PAN (or a mid-walk GRAB): hold wherever the user dragged to — don't
    // chase the player. The menu (direct) is the exception: it still centres
    // so the ring has room.
    if ((freeCam || camHold) && !direct) {
      camTargetPos = { x: cam.x, y: cam.y } // pin, so nothing reads as animating
      camFrom = null
      return
    }
    // (a hair of slack: the zoom rescales the target with the camera, and the
    // float that comes back is not always the bit-identical one)
    if (Math.abs(camTargetPos.x - target.x) > 0.01 || Math.abs(camTargetPos.y - target.y) > 0.01) {
      camFrom = { x: cam.x, y: cam.y } // a new destination: depart from wherever we are
      camT0 = now
      camTargetPos = target
      if (moveMs > 0) {
        camMs = moveMs // the move's EXACT window (no min floor — it would outrun the cube)
        camMove = true
      } else {
        const tiles = Math.hypot(target.x - camFrom.x, target.y - camFrom.y) / size
        // a menu recenter (direct) runs a touch quicker than a plain glide
        camMs = Math.max(CAM_MS_MIN, Math.min(CAM_MS_MAX, tiles * CAM_MS_PER_TILE * (direct ? 0.75 : 1)))
        camMove = false // its own distance-scaled smootherstep
      }
    }
    if (!camFrom) {
      cam = target // at rest on an unchanged anchor: stay pinned
      return
    }
    const t = Math.min(1, (now - camT0) / camMs)
    const e = camMove ? easeSplit(t, CAM_EASE_IN) : easeInOut(t)
    cam = {
      x: camFrom.x + (camTargetPos.x - camFrom.x) * e,
      y: camFrom.y + (camTargetPos.y - camFrom.y) * e
    }
    if (t >= 1) {
      cam = camTargetPos
      camFrom = null
    }
  }
  let camTargetPos = null
  const camAnimating = () => !!camTargetPos && (cam.x !== camTargetPos.x || cam.y !== camTargetPos.y)

  // ── THE GROUND, ON THE GPU (lib/glmap.js) ───────────────────────────
  // The found world is drawn by the GPU map onto a canvas of its own, every
  // frame, at the frame's own camera and zoom, and laid down as the world's
  // first layer — everything else draws over it as before. The tiles go up as
  // numbers once per change of the world (and of the hour, while the regrow
  // clocks show), their standing facts read once per world.
  const groundCv = document.createElement("canvas")
  let ground = null
  const groundStart = () => {
    try {
      ground = createHexMap(groundCv)
    } catch (e) {
      ground = null
      console.error("the GPU map would not start", e)
    }
    if (!ground) console.error("no WebGL2 here: the ground can't be drawn")
  }
  groundStart()
  // …and a GPU that drops the canvas (a laptop switching graphics, a driver
  // reset) gets it back: the map is made again and the tiles sent anew
  groundCv.addEventListener("webglcontextlost", e => e.preventDefault())
  groundCv.addEventListener("webglcontextrestored", () => {
    groundStart()
    groundMemo = null
  })
  let factsMemo = null // the tiles' standing facts, one map per world, depth and lattice — { stamp, facts }
  let groundMemo = null // the tiles as sent — { sim, stamp }
  const groundFacts = () => {
    const stamp = [sim.worldKey(), sim.angle(), sim.depth(), sim.orient().startDeg].join(":")
    if (!factsMemo || factsMemo.stamp !== stamp) factsMemo = { stamp, facts: new Map() }
    return factsMemo.facts
  }
  // the found tiles, sent fresh when the world or (with the regrow clocks
  // showing) the hour has moved
  function groundSync() {
    const eyes = sim.skillOf("scout") >= REGROW_EYE
    const stamp = [sim.worldStamp(), sim.day(), sim.depth(), sim.orient().startDeg, eyes ? Math.round(sim.dayBudget() - sim.energy()) : ""].join(":")
    if (groundMemo && groundMemo.sim === sim && groundMemo.stamp === stamp) return
    const t0 = perfNow()
    ground.setTiles(hexInstances(sim, sim.discovered(), null, groundFacts()))
    groundMemo = { sim, stamp }
    perfAdd("tiles", t0)
    if (perf.on) perf.builds++
  }
  // lay the GPU canvas down on the frame, pixel for pixel — with `clip`, only
  // inside the path just traced
  // THE CURRENT'S CLOCK: seconds of drift the rivers have shown. It runs only
  // on frames that show a current, a step at most a tenth of a second, so a
  // river that stood still while the frames stopped moves on from where it was.
  // When the next frame comes is grid.js's call (riverDrifting).
  let currentT = 0
  let currentAt = 0
  let currentShown = false // …and whether the last full frame had a current in view
  function groundBlit(ctx, clip = false) {
    ctx.save()
    if (clip) ctx.clip()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(groundCv, 0, 0)
    ctx.restore()
  }

  // MENU OPEN/CLOSE — an eased 0→1 that morphs the skill ring between the sky
  // teardrop (0) and the menu's perfect circle (1). Time-driven like the camera, so
  // the loop keeps running (menuAnimating) until it settles. Long + calm, and the
  // SAME accentuated ease-out both ways: quick off the mark, soft landing.
  const MENU_MS = 540
  const GROW_MS = 900 // the menu's zoom in on your tile — unhurried, a camera move
  // (the menu ROAM experiment — cursor-chasing player with soft-body
  //  collision — was scrapped 2026-08-10 after a long day of wrong models;
  //  the open menu shows a plain player mark on its tile instead)
  const RECENTRE_LEAD = 0.4 // opened off-centre, the grow sets off this far into the recentre's glide
  let growDelay = null // …this open's wait before the grow, in ms (null: not read off its glide yet)
  const menuGrowing = () => menuTgt === 1 && performance.now() - menuT0 < (growDelay || 0) + GROW_MS + 60
  let menuVal = 0
  let menuTgt = 0
  let menuFrom = 0
  let menuT0 = 0
  // THE SKILLS YOU'VE MET (2026-10-02): the ring shows a skill only once it's
  // met (sim.skillMet). The first open after that fades it in once the ring has
  // landed; from then on it's SEEN, and the sky draws it too. A new sim counts
  // whatever it has already met as seen, so a reload replays no fades.
  const SKILL_FADE_MS = 500
  let seenSim = null
  let skillSeen = new Set()
  const skillFadeT0 = {} // skill → when its fade-in starts (this open only)
  function syncSeen() {
    if (seenSim === sim) return
    seenSim = sim
    skillSeen = new Set(STAT_NAMES.filter(s => sim.skillMet(s)))
    for (const k in skillFadeT0) delete skillFadeT0[k]
  }
  // A LEVEL GAINED STANDS OUT (2026-11-28): the skill's constellation shows
  // over the game at its seat on the wheel — the ring's own element, at full
  // strength, upright and turning as a hovered glyph does — until the menu
  // opens (it hands over to the ring as it rises) or it is clicked — or, while
  // watching, LEVEL_WATCH_MS after it arrived. Its new dot
  // ARRIVES first: out of the anchor dot, the shape opening from its old sides
  // to the new over LEVEL_MS. A new sim takes its levels as seen.
  const LEVEL_MS = 1200
  const LEVEL_FADE_MS = 300
  const LEVEL_WATCH_MS = 4000 // while watching, a level puts itself away this long after it arrived
  let levelSim = null
  const levelShown = {} // skill → the level last seen
  const lastSides = {} // skill → its shape's sides last frame
  const levelNote = {} // skill → { from: the sides before, t0, read: the menu has opened on it, a: how much it stands out }
  function syncLevels(now, ui, menuOpen01) {
    if (levelSim !== sim) {
      levelSim = sim
      for (const s of STAT_NAMES) {
        levelShown[s] = sim.skillOf(s)
        lastSides[s] = sim.skillProgress(s).sides
        delete levelNote[s]
      }
      return
    }
    for (const s of STAT_NAMES) {
      const p = sim.skillProgress(s)
      if (p.level > levelShown[s]) {
        const was = levelNote[s]
        levelNote[s] = { from: was && now - was.t0 < LEVEL_MS ? was.from : lastSides[s], t0: now, read: false, a: 1 }
      }
      levelShown[s] = p.level
      lastSides[s] = p.sides
    }
    // the open menu reads them: each lets go as the ring rises, never coming back
    // — and one clicked away fades where it stands (LEVEL_FADE_MS)
    for (const s in levelNote) {
      const n = levelNote[s]
      if (ui.menu) n.read = true
      if (ui.watching && n.gone == null && now - n.t0 >= LEVEL_WATCH_MS) n.gone = now
      if (n.read) n.a = Math.min(n.a, 1 - menuOpen01)
      if (n.gone != null) n.a = Math.min(n.a, Math.max(0, 1 - (now - n.gone) / LEVEL_FADE_MS))
      if (n.a <= 0.001 && now - n.t0 >= LEVEL_MS) delete levelNote[s]
    }
  }
  const levelA = s => levelNote[s]?.a || 0
  const levelsShown = () => Object.values(levelNote).some(n => n.a > 0.001)
  // 0 hidden … 1 shown, for the open ring
  function skillReveal(s, now) {
    if (!sim.skillMet(s)) return 0
    if (skillSeen.has(s)) return 1
    if (skillFadeT0[s] == null) skillFadeT0[s] = Math.max(now, menuT0 + MENU_MS)
    const t = (now - skillFadeT0[s]) / SKILL_FADE_MS
    if (t >= 1) {
      skillSeen.add(s)
      delete skillFadeT0[s]
      return 1
    }
    return Math.max(0, t)
  }
  function menuAmount(wantOpen) {
    const want = wantOpen ? 1 : 0
    const now = performance.now()
    if (want !== menuTgt) {
      menuFrom = menuVal
      menuTgt = want
      menuT0 = now
      growDelay = null // a new open reads its own recentre
    }
    const t = Math.min(1, (now - menuT0) / MENU_MS)
    menuVal = menuFrom + (menuTgt - menuFrom) * easeOutQuart(t) // both ways: quick off the mark, soft landing
    if (t >= 1) menuVal = menuTgt
    return menuVal
  }
  // SKILL FOCUS — the same eased 0→1 as the menu open, for ENTERING a skill's
  // category (2026-08-10): the other glyphs fade DOWN with it while the chosen
  // one is PULLED from its ring seat into the centre; backing out runs it in
  // reverse. focusSkill remembers WHICH glyph travels through the close ease
  // (ui.menu.skill is already null by then).
  const FOCUS_MS = 720 // a touch longer than the menu's own 540 — the pull has phases to read
  let focusVal = 0
  let focusTgt = 0
  let focusFrom = 0
  let focusT0 = 0
  let focusSkill = null
  // THE SKILL'S TAG: the ring's hover label as last drawn ({ skill, lay }), and
  // the one the click froze — it retreats and escapes to the top left (drawSkillTag)
  let skillHoverLay = null
  let skillTag = null
  function focusAmount(skill) {
    if (skill) focusSkill = skill
    const want = skill ? 1 : 0
    const now = performance.now()
    if (want !== focusTgt) {
      if (want === 1) skillTag = skillHoverLay?.skill === skill ? skillHoverLay.lay : null
      focusFrom = focusVal
      focusTgt = want
      focusT0 = now
      // the level shape's spin. OPENING CARRIES ON from wherever the shape is
      // turned right now — the hover's angle from rest, or what a close had left
      // of the last spin if it's re-opened mid-way — so the grow starts from the
      // shape you were looking at. CLOSING wraps it shortest-way round so ×gF
      // eases it home ≤ half a turn.
      const j = STAT_NAMES.indexOf(focusSkill)
      if (want === 1) (focusSpinA = (j >= 0 ? hoverSpin[j] : 0) + focusSpinA * EASE.io(focusVal)), (focusSpinT = 0)
      else focusSpinA = (((focusSpinA % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI
    }
    const t = Math.min(1, (now - focusT0) / FOCUS_MS)
    focusVal = focusFrom + (focusTgt - focusFrom) * easeOutQuart(t)
    if (t >= 1) focusVal = focusTgt
    return focusVal
  }
  // per-skill rotation eased on HOVER — a skill straightens to upright when the
  // pointer is on it, and drifts back to its constellation tilt when it leaves. Soft,
  // slow, shortest-path. `skillRotBusy` keeps the loop alive while any are settling.
  const SKILL_ROT_TAU = 170 // ms — soft, slow approach
  let skillRot = new Array(STAT_NAMES.length).fill(0) // the GLYPH's spin (the polygon never spins)
  let skillPhase = new Array(STAT_NAMES.length).fill(0) // the polygon's eased phase — steps one dot per edge gained/given
  let skillHovA = new Array(STAT_NAMES.length).fill(0) // icon-hover amount — drives the shape fill, in sync with the straighten
  let skillRotInit = false // snapped to rest on the frame the menu opens
  let skillRotBusy = false
  let skillRotT = 0
  // the focused level-shape's SLOW SPIN, as an accumulator so it can belong to
  // the one element (2026-08-30): 0 at open — the shape starts at the ring's own
  // wheel-anchored phase — growing while the category is open, and wrapped to
  // ≤ half a turn at the close so the ease carries it home shortest-way. Applied
  // ×gF, so at both ends of the transition the shape sits exactly on its anchor.
  let focusSpinA = 0
  let focusSpinT = 0 // its frame clock (dt-based, so a dropped frame doesn't lurch)
  // THE HOVER SPIN (2026-09-17): pointing at a glyph on the ring turns its level
  // shape round it; letting go eases it home the shortest way. Kept within half
  // a turn of home, so home is always ≤ π away. Opening that skill HANDS the
  // angle to focusSpinA, which carries on from it — see focusAmount.
  const hoverSpin = new Array(STAT_NAMES.length).fill(0)
  const HOVER_SPIN = (Math.PI * 2) / 6000 // rad/ms — a turn every 6s while pointed at
  const FOCUS_SPIN = (Math.PI * 2) / 26000 // …and a category's shape at its seat, a turn every ~26s
  const SEAT_GROW = 1.5 // a focused glyph and its level shape at the top-right seat, × their ring size
  let focusSpin = false // a category is open: its shape turns at the seat, so frames must keep coming
  let menuAnts = false // facing a figure: the marching-ants + previews animate → keep frames coming
  const menuAnimating = () =>
    menuVal !== menuTgt || skillRotBusy || menuAnts || focusVal !== focusTgt || menuGrowing() || focusSpin
  // ── SLEEP IS NOT A SCREEN: THE CLOCK JUST RUNS ON ────────────────────
  // Lying down starts the hand sweeping from wherever the day stopped round to
  // MIDNIGHT — 1440, which is the next day's own zero. The world goes with it:
  // the sun sets, the night ink comes up, the ground darkens, all off the same
  // minute. Nothing is covered up; you watch the day end where you're standing.
  const DAY_MIN = 1440 // a full day in minutes (sim's FREE_CAP — the dial's whole turn)
  const DAY_LAST = DAY_MIN - 1 // …and its LAST minute, 23:59 — midnight already belongs
  // to the next day, so that's where the night stops and what the sleep is stamped with
  const REST_MS = 2600 // …and how long that sweep takes to play
  // THE DIAL'S THREE DEADLINES, each with its own DRAWN minute: the day's END
  // (the budget), the next MEAL's due minute and BED (RULES 52). Each sweeps to
  // its new post when it moves rather than teleporting — see markSweep.
  const mkMark = () => ({ shown: null, from: 0, t0: 0 })
  const endMark = mkMark()
  const mealMark = mkMark()
  // …and the SKY'S DAY eases the same way (2026-08-10): waking steps the
  // day-of-year — the sun's angle, the moon's phase, the whole constellation
  // wheel — and it used to snap. A short eased glide carries them over.
  const DAY_EASE_MS = 900
  let dayShown = null
  let dayFrom = 0
  let dayT0 = 0
  function daySmooth(d) {
    if (dayShown == null) return (dayShown = d)
    if (d !== dayShown && !dayT0) {
      dayFrom = dayShown
      dayT0 = performance.now()
    }
    if (dayT0) {
      const t = Math.min(1, (performance.now() - dayT0) / DAY_EASE_MS)
      dayShown = dayFrom + (d - dayFrom) * easeInOut(t)
      if (t >= 1) (dayShown = d), (dayT0 = 0)
    }
    return dayShown
  }
  // A MARK SWEEPS TO ITS NEW POST (2026-08-10): when a deadline moves — waking
  // into a new budget, a meal pushing the hunger clock on — the mark travels
  // round the dial to its new minute, eased, instead of teleporting. THE
  // SHORTEST WAY ROUND (2026-09-09): past half a turn forward it goes BACKWARD
  // instead. Waking off a long day drops a deadline by minutes, and read as
  // forward-only that short retreat was a whole lap of the clock.
  // ON THE WAKE'S OWN CURVE (2026-09-10, was smootherstep): easeOutQuart, the
  // same ease the day's dots collapse to the horizon on — a mark leaves fast
  // and settles long onto its minute, so every move the dial makes reads as one
  // hand. Its LENGTH is its own (the marks travel a distance the collapse
  // doesn't), and WAKE_FILL_MS is still timed against it.
  const END_SWEEP_MS = 1100
  function markSweep(s, to) {
    if (s.shown == null) return (s.shown = to)
    if (s.shown !== to && !s.t0) {
      s.from = s.shown
      s.t0 = performance.now()
    }
    if (s.t0) {
      const t = Math.min(1, (performance.now() - s.t0) / END_SWEEP_MS)
      const fwd = (((to - s.from) % DAY_MIN) + DAY_MIN) % DAY_MIN
      const dist = fwd > 720 ? fwd - DAY_MIN : fwd // half a turn is a tie — take it forward
      s.shown = s.from + dist * easeOutQuart(t)
      if (t >= 1) (s.shown = to), (s.t0 = 0)
    }
    return s.shown
  }
  const endSweeping = () => endMark.t0 !== 0 || mealMark.t0 !== 0 || dayT0 !== 0 || (wakeT0 != null && performance.now() - wakeT0 < END_SWEEP_MS) // the clock/sky transitions share one frame probe
  // ── THE DREAM (v1, 2026-08-10) — asleep, the day REPLAYS: a faint hollow
  // ghost of the cube re-walks everything the log did, sped up, looping with
  // a dark beat between laps. Display-only (no sim state, no rules) — the
  // sleep screen was dead time, now it's the day compressed. The consolidation
  // boost (dream-level scaled) is v2; the routines editor is the long game.
  // THE DREAM (v2, 2026-08-10): asleep, the VIEW relives the day — the camera
  // follows a hollow ghost through every logged move, one log row per beat,
  // the actual log rows lighting in step. The sweep to midnight no longer
  // plays at sleep; it waits for the WAKE click (ui.dayEnd.leaving).
  const DREAM_CLOCK = true // the dream drives the DISPLAY clock: sun, sky and dial replay the day as it loops (set false to revert to the held moment)
  // THE DREAM RUNS ON THE DAY'S OWN MINUTES (2026-09-01): a row's beat is its
  // lived minutes at DREAM_MS_PER_MIN, floored at DREAM_ROW_MS. The old fixed
  // 900ms beat gave a 40m gather and a 2m step the same screen time — the
  // ghost whipped through long treks while the dial crawled, then traded — so
  // TIME is what replays now, and the floor alone keeps every log line lit
  // long enough to read (the dream still teaches the logs).
  const DREAM_MS_PER_MIN = 90 // one lived minute = 90ms of dream (a ~5h outing laps in ~½min)
  const DREAM_ROW_MS = 400 // the FLOOR: no line's beat runs shorter (was the fixed beat, 900)
  const DREAM_GAP_MS = 0 // SEAMLESS (2026-08-10): the dream loops straight round, no beat, no fade
  const DREAM_SMEAR_MS = 300 // the whoosh's floor at the dream's turns (falling in, each lap restart)
  let dreamKey = "" // day:log-length — rebuild the dream when the day changes
  let dreamRows = null // the day's log lines, relived one at a time
  let dreamPaths = null // per-row ghost path: a move's via; everything else holds
  let dreamRafts = null // per-row boats as the row begins — [{ at, kind, shore }]
  let dreamMins = null // per-row landing minute — the dream's own clock reading
  let dreamRowMs = null // per-row beat (ms): minutes-weighted, floored — the lap's timeline
  let dreamRowT0 = null // each row's start on that timeline (cumulative)
  let dreamTotalMs = 0 // one lap, first row to last row's end
  let dreamLast = null // the ghost's last tile — the wake hover holds there through the dark beat
  let dreamT0 = 0
  let dreamOn = false // true while the dream is playing → keeps frames coming
  const dreaming = () => dreamOn
  // WHERE THE LAP IS: the current row and the raw progress through its beat,
  // read off the minutes-weighted timeline. ONE lookup feeds the pose, the
  // dial and the log lighting alike, so the three can never drift. Null in
  // the dark beat between laps.
  const dreamAt = () => {
    if (!dreamRows || !dreamRows.length || !dreamRowMs) return null
    const t = (performance.now() - dreamT0) % (dreamTotalMs + DREAM_GAP_MS)
    if (t >= dreamTotalMs) return null // the dark beat between laps
    let i = dreamRows.length - 1
    for (let j = 1; j < dreamRows.length; j++)
      if (t < dreamRowT0[j]) {
        i = j - 1
        break
      }
    return { i, u: (t - dreamRowT0[i]) / dreamRowMs[i] }
  }
  // …and WHICH log entry the dream is on right now (its `i`; null in the dark
  // beat between laps) — the bar's head row and the open list both read this
  // to light the ACTUAL row being relived, so the dream teaches the logs.
  const dreamRowIdx = () => {
    const at = dreamAt()
    return at ? dreamRows[at.i].i : null
  }
  // …how far through the lap the dream is (0 → 1) — the loop's own clock
  const dreamLapPhase = () => {
    if (!dreamTotalMs) return 0
    return (((performance.now() - dreamT0) % (dreamTotalMs + DREAM_GAP_MS)) % dreamTotalMs) / dreamTotalMs
  }
  // …and WHERE the dream is: the ghost's position along the current row's
  // path (fractional [q,r]; null in the dark beat) — the camera follows this.
  // `e` is the row's EASED progress, and it is the ONE motion of the beat: the
  // ghost walks its path by it and the dial reads its minutes by it (dreamMin),
  // so the cube and the clock speed up, settle and land together.
  const dreamPose = () => {
    const at = dreamAt()
    if (!at) return null
    const { i, u } = at
    const e = easeInOut(u)
    const path = dreamPaths && dreamPaths[i]
    if (!path || !path.length) return { i, u, e, pos: null }
    if (path.length === 1) return { i, u, e, pos: path[0] }
    const ft = e * (path.length - 1) // eased along its own walk
    const s2 = Math.min(path.length - 2, Math.floor(ft))
    const fr = ft - s2
    const a = path[s2]
    const b = path[s2 + 1]
    return { i, u, e, s: s2, fr, pos: [a[0] + (b[0] - a[0]) * fr, a[1] + (b[1] - a[1]) * fr] } // `s`: the step being crossed, `fr` how far
  }
  let restT0 = null // when this sleep began (null = awake)
  let restFrom = 0 // the minute it began at
  function restSweep(resting, spent) {
    if (!resting) return (restT0 = null), spent
    if (restT0 == null) (restT0 = performance.now()), (restFrom = spent)
    const t = Math.min(1, (performance.now() - restT0) / REST_MS)
    return restFrom + (DAY_LAST - restFrom) * easeInOut(t) // eased at both ends: the day slows into the night
  }
  // (a short tail past the sweep, so the last frame lands with the hand-over
  // FINISHED — otherwise the night could stop mid-cross-fade and leave the wake
  // glyph half-drawn until something else asked for a frame)
  const restAnimating = () => restT0 != null && performance.now() - restT0 < REST_MS + 200
  // WAKING — the day you just lived collapses onto the horizon rather than
  // blinking out. The new day's line is empty, so what flattens is the LAST one
  // drawn: its segments are kept each frame and, for a short beat after the
  // wake, re-drawn with their heights eased to nothing. Fast, but not abrupt.
  const WAKE_MS = 320
  // …and the WAKING FILL: the body comes in as the day turns — started on the
  // wake itself and running the deadline pin's own sweep, so you fill in
  // exactly while the end marker travels to its new post (2026-08-10).
  const WAKE_FILL_MS = 620 // …quicker than the pin's own travel: you're back before it lands
  let fillT0 = 0
  const wakeFilling = () => fillT0 && performance.now() - fillT0 < WAKE_FILL_MS
  const wakeFillP = () => (fillT0 ? Math.min(1, (performance.now() - fillT0) / WAKE_FILL_MS) : 1)
  // ── THE DIAL'S REACH, shared ────────────────────────────────────────
  // The clock's own numbers, out here so the SKILL SHAPES can land on them
  // exactly: the menu's shapes stand on dialRimR — the deadline pin's head
  // hanging OUTWARD, the outermost mark the dial can draw — so a shape stops
  // where the clock's marks stop.
  const LAP_GAP = 4 // the afternoon ring's stand-off from the horizon, in CSS px
  const dialHU = size => size * 0.4 * 0.42 // one height step between the dial's levels
  const PIN_H = 2.5 // the deadline pin's head, in height steps (half a step above h3)
  const dialRimR = (R, size) => R + PIN_H * dialHU(size)

  // THE PREVIEW ARRIVES IN PLACE — a hovered action's minutes appear at their TRUE
  // height and grow there, all together, over PREVIEW_IN_MS. They must never rise
  // INTO place: a dot part-way up sits at a height that MEANS something else on
  // this dial (a scout reading as a walk on the way). Growing says "these minutes,
  // here" without ever drawing a height that isn't true. Not the lived day's lift —
  // that is time passing; this is only the answer landing.
  const PREVIEW_IN_MS = 180
  let arriveT0 = 0 // when the standing preview began arriving (0 = nothing previewed)
  const arriveVal = () => (arriveT0 ? EASE.out(Math.min(1, (performance.now() - arriveT0) / PREVIEW_IN_MS)) : 0)
  // ticked ONCE a frame, by drawClock — it starts and clears the arrival. Everyone
  // else (the menu's scene stamp) reads arriveVal, which mutates nothing.
  const previewArrive = on => {
    if (!on) return (arriveT0 = 0)
    if (!arriveT0) arriveT0 = performance.now()
    return arriveVal()
  }
  const previewArriving = () => arriveT0 !== 0 && performance.now() - arriveT0 < PREVIEW_IN_MS
  let lastSegs = null // the day's plateaus as last drawn
  let wakeT0 = null
  let riseKey = null // …the wake a GETTING-UP was started for, and when it started (riseAmt)
  let riseT0 = 0
  const wakeCollapse = () => {
    if (wakeT0 == null) return 0
    const u = Math.min(1, (performance.now() - wakeT0) / WAKE_MS)
    if (u >= 1) (wakeT0 = null), (lastSegs = null)
    return 1 - easeOutQuart(u) // 1 = full height, 0 = flat on the horizon
  }
  const waking = () => wakeT0 != null
  // …and how far through the night we are, 0→1 (1 = the hand has reached 23:59)
  const restProgress = () => (restT0 == null ? 1 : Math.min(1, (performance.now() - restT0) / REST_MS))
  // A DRAG MOVES THE BOARD: shift the offset by the pointer delta and kill any
  // in-flight auto-glide so the two never fight (screen = centre − cam + …,
  // so following the finger means subtracting the delta) — on its leash
  const panBy = (dx, dy) => {
    cam = { x: cam.x - dx, y: cam.y - dy }
    camFrom = null
    camTargetPos = { x: cam.x, y: cam.y }
    leash()
  }
  const setFreeCam = on => {
    freeCam = !!on
    if (!freeCam) camFrom = null // dropping back to follow: let setCam glide home from here
  }
  const setCamHold = on => {
    camHold = !!on
    if (!camHold) camFrom = null // released (the walk landed): let setCam glide home from here
  }

  // ── THE ARROW COMES BACK (2026-09-09) ───────────────────────────────
  // Clearing the home board fells the gate, and what fells it is THE ARROW YOU
  // SHOT AT SETUP. The camera rides off the board's centre to the doorstep, the
  // arrow comes back down the angle line — the same ray that chose this edge, so
  // it lands on the wall with nothing to fudge — and the stretch breaks where the
  // line crosses it. Its halves go into their own ends and the arrow goes into
  // the mark with them, all on one ease: the drawing takes itself away.
  // It is ONE element the whole way — a length of that line with the setup bow's
  // own head on its leading end, which the strike stops and which then drives on
  // through and STAYS THERE, spanning the doorway it opened. It is not state
  // either: an open gate IS the arrow standing in it, so it survives a rewind
  // exactly the way the felled wall does, and nothing is logged.
  // Armed by the controller on a LIVE discovery only: the sim opens the gate
  // again on every replay and rewind, and the shot is not a thing to re-watch.
  const SHOT_RIDE = 420 // the camera leaves the middle for the doorstep, and the world holds while it travels
  const SHOT_FALL = 320 // …then the arrow comes down the line, gathering speed onto the wall
  const SHOT_BURY = 260 // …and strikes: violently, the wall breaking at the mark and the shaft driving through it
  const SHOT_RUN = 460 // …and behind it THE LINE RUNS IN, off the broken wall to the middle
  const SHOT_STAND = 620 // …then the doorway stands open this long, arrow across it, before the camera lets go
  const SHOT_MS = SHOT_RIDE + SHOT_FALL + Math.max(SHOT_BURY, SHOT_RUN) + SHOT_STAND
  const SHOT_LEN = 2.2 // the arrow in flight, in TILES — the world's own unit, so it weighs the same at any zoom
  const SHOT_W = 2.5 // …and its weight, the setup bow's own: heavier than the drawing round it
  const SHAFT_MIN = 0.5 // …and the shortest it may be drawn: below this the head has no shaft to stand on
  const ARROW_OUT = 3 // …and thrown out past the clock ring, the dial steps its TAIL stands off it: level four, one past the clock's own three
  let shotT0 = 0 // when the wall fell (0 = nothing to play)
  let shotGate = null // …and the edge it fell from: { h, side }, h the doorstep's global hex
  const shooting = () => {
    if (shotT0 && performance.now() - shotT0 >= SHOT_MS) (shotT0 = 0), (shotGate = null)
    return shotT0 !== 0
  }
  // ── A WALL FALLS FROM AFAR (RULES 93) ──────────────────────────────
  // Finding the last tile of the map on a home wall edge's own line fells that
  // edge, and the shot makes the link: an arrow leaves the tile just found and
  // flies back down the line onto the edge, the camera riding with it, and the
  // stretch breaks at the mark as the gate's does. Every edge one find fells
  // flies at once. Armed by the controller on a LIVE action only, like the gate.
  const CR_RIDE = 300 // the camera leaves where it was for the tile just found
  const CR_FLY = 1100 // …the arrow flies home down the line, the camera with it
  const CR_BREAK = 420 // …strikes, and the edge breaks into its ends
  const CR_STAND = 520 // …then the break stands this long before the camera lets go
  const CR_MS = CR_RIDE + CR_FLY + CR_BREAK + CR_STAND
  let crumbT0 = 0
  let crumbList = null // [{ far, home, side }] — hex coords
  let crumbCam0 = null // where the camera stood when it was armed
  const crumbling = () => {
    if (crumbT0 && performance.now() - crumbT0 >= CR_MS) (crumbT0 = 0), (crumbList = null)
    return crumbT0 !== 0
  }
  const crumbPhase = () => {
    const at = performance.now() - crumbT0
    return {
      ride: Math.min(1, Math.max(0, at / CR_RIDE)),
      fly: Math.min(1, Math.max(0, (at - CR_RIDE) / CR_FLY)),
      brk: Math.min(1, Math.max(0, (at - CR_RIDE - CR_FLY) / CR_BREAK))
    }
  }
  // the middle of a felled edge, as a fractional axial point (where its arrow lands)
  const crumbMid = c => [c.home[0] + DIRS[c.side].q * 0.5, c.home[1] + DIRS[c.side].r * 0.5]
  // …and where the camera looks: the arrows' tips, averaged (the tiles found, then the walls)
  const crumbFocus = () => {
    const { fly } = crumbPhase()
    const e = easeInOut(fly)
    let q = 0
    let r = 0
    for (const c of crumbList) {
      const m = crumbMid(c)
      q += c.far[0] + (m[0] - c.far[0]) * e
      r += c.far[1] + (m[1] - c.far[1]) * e
    }
    return [q / crumbList.length, r / crumbList.length]
  }
  // how far through, each 0→1: `fall` down the line, `bury` through the wall and
  // into the ground, `run` the line's own way in behind it
  const shotPhase = () => {
    const at = performance.now() - shotT0
    return {
      fall: Math.min(1, Math.max(0, (at - SHOT_RIDE) / SHOT_FALL)),
      bury: Math.min(1, Math.max(0, (at - SHOT_RIDE - SHOT_FALL) / SHOT_BURY)),
      run: Math.min(1, Math.max(0, (at - SHOT_RIDE - SHOT_FALL) / SHOT_RUN))
    }
  }

  // THE TWO SIZES: `baseSize` is the view's own unit — the dial, the ring, the
  // menu's fan, the corner buttons and every label gap are built from it — and
  // `sizeFor` is the WORLD's tile: the base times the world's zoom, what the
  // map and everything on it are drawn at and what a pointer is read against.
  // The world rests at the MAP'S OWN ZOOM (`mapZoom`, the wheel's) — at 1x
  // while you dream — and the menu's grow rides on top of it while the menu is up.
  function baseSize() {
    return tileFit(frame, sim)
  }
  let worldZoom = 1
  let mapZoom = 1
  // A GLIDE OF THE MAP'S OWN ZOOM to `to` (the placing hand's, down to where
  // the lattice shows): { from, to, t0 }, eased in zoom's own terms
  const ZOOM_GLIDE_MS = 700
  let zoomGlide = null
  // THE LATTICE COMES IN ON A SWITCH: once a tile is wider than the dial (the
  // zoom latticeOn reads) everything tied to it — the lattice's rows, your
  // tile's clocks growing out, each pile's and yield's own clock — plays in
  // over LAT_MS, and back out the same way once you zoom back under it; the
  // zoom never holds it at a mid state. 0 (out) to 1 (in). (The things
  // themselves follow the zoom, not this switch: thingNear.)
  const LAT_MS = 300
  // STEPPING ONTO A TILE its clocks' rings grow out of the small ones in its
  // middle, and the tile you left's shrink back the same way, over STEP_MS
  const STEP_MS = 300
  let stepAt = null // the tile you stand on, as last drawn
  let stepFrom = null // …and the one you left, while the step plays
  let stepT0 = 0
  let latTo = null // where it is going (null: the first frame, which lands at once)
  let latGo = null // …and the play between: { from, t0 }
  const latAt = now => {
    if (!latGo) return latTo ?? 0
    const t = (now - latGo.t0) / LAT_MS
    if (t >= 1) return (latGo = null), latTo
    return mix(latGo.from, latTo, easeOutQuart(t))
  }
  const latSwitch = (on, now) => {
    const to = on ? 1 : 0
    if (latTo === null) return void (latTo = to)
    if (to === latTo) return
    latGo = { from: latAt(now), t0: now }
    latTo = to
  }
  // THE DREAM IS SEEN AT 1x: lying down, the world eases from the map's zoom to
  // 1x as the camera falls into the dream; waking, it eases back to the map's
  // zoom on the ride home. 0 = the map's zoom, 1 = 1x; the wheel's own setting
  // is never touched. A camera move, so the camera's ease.
  const DREAM_ZOOM_MS = 900
  let dreamZVal = 0
  let dreamZTgt = 0
  let dreamZFrom = 0
  let dreamZT0 = 0
  function dreamZoomAmount(want) {
    const now = performance.now()
    const tgt = want ? 1 : 0
    if (tgt !== dreamZTgt) {
      dreamZFrom = dreamZVal
      dreamZTgt = tgt
      dreamZT0 = now
    }
    const t = Math.min(1, (now - dreamZT0) / DREAM_ZOOM_MS)
    dreamZVal = t >= 1 ? dreamZTgt : dreamZFrom + (dreamZTgt - dreamZFrom) * easeInOut(t)
    return dreamZVal
  }
  // THE TILE'S ZOOM INSIDE A SKILL (refreshed each frame): the figure's TRUE
  // SCALE is measured by it — at this zoom the map's figure is exactly the
  // skill view's — and so is the map's deepest zoom
  let skillZ = 1
  // …and its READOUT: shown from the wheel's last change, held while the zoom
  // stays still for ZOOM_HOLD_MS, then let go over ZOOM_FADE_MS on the quart
  // ease (quick away, long landing)
  const ZOOM_HOLD_MS = 2000
  const ZOOM_FADE_MS = 1000
  let zoomSeenAt = 0
  // …and its DETENT at 1x: how much wheel it takes to leave it, and how much
  // has pushed against it so far
  const ZOOM_SNAP_DY = 40
  let zoomSnapPush = 0
  const zoomReadA = () => {
    const age = performance.now() - zoomSeenAt
    if (!zoomSeenAt || age >= ZOOM_HOLD_MS + ZOOM_FADE_MS) return 0
    return 1 - EASE.out(Math.max(0, (age - ZOOM_HOLD_MS) / ZOOM_FADE_MS))
  }
  function sizeFor() {
    return baseSize() * worldZoom
  }
  // THE MAP'S REACH: the found world's bounds (1:1 world pixels, a tile's
  // radius round every found tile's middle), and from them the wheel's range —
  // out until it all fits the frame — and at least until the map's figure has
  // closed down to the old cup (its head two thirds of the tile) — in until
  // the figure's head, at true scale, is as big as the tile inside a skill.
  // Kept while the world and the window stand.
  let reachMemo = null
  function mapReach() {
    const u = baseSize()
    const stamp = [sim.worldStamp(), sim.depth(), u, frame.w, frame.h, skillZ].join(":")
    if (reachMemo && reachMemo.sim === sim && reachMemo.stamp === stamp) return reachMemo
    const f = sim.orient().f
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (const g of sim.discovered()) {
      const x = u * (f[0] * g[0] + f[1] * g[1])
      const y = u * (f[2] * g[0] + f[3] * g[1])
      x0 = Math.min(x0, x - u)
      y0 = Math.min(y0, y - u)
      x1 = Math.max(x1, x + u)
      y1 = Math.max(y1, y + u)
    }
    if (x0 > x1) x0 = y0 = x1 = y1 = 0
    const min = Math.min(1.5 * FIG_HEAD, frame.w / (x1 - x0 || 1), frame.h / (y1 - y0 || 1))
    // (true scale: the head is z / (3·skillZ) of the view's unit — see mapHead —
    // so it reaches the skill tile's radius, skillZ units, at 3·skillZ²)
    const headFill = 3 * skillZ * skillZ
    return (reachMemo = { sim, stamp, x0, y0, x1, y1, min, max: Math.max((dialRadius(u) * 0.88) / u, headFill) })
  }
  // THE MAP'S LEASH: the point at the frame's middle stays over the found world
  const leash = () => {
    const b = mapReach()
    const x = cam.x / worldZoom
    const y = cam.y / worldZoom
    const lx = Math.max(b.x0, Math.min(b.x1, x))
    const ly = Math.max(b.y0, Math.min(b.y1, y))
    if (lx === x && ly === y) return
    cam = { x: lx * worldZoom, y: ly * worldZoom }
    camTargetPos = { x: cam.x, y: cam.y }
    camFrom = null
  }
  // ZOOMING THE WORLD about YOUR TILE (`pivot`: its point at 1:1, in world
  // pixels): wherever the camera has it on screen — mid-glide included — it
  // stays put while the map scales round it, so a menu opened off-centre
  // recentres and grows as one motion. The glide's destination is a point of
  // the world too, so it scales with it and the glide itself never restarts.
  function setWorldZoom(z, pivot = { x: 0, y: 0 }) {
    if (z === worldZoom) return
    const d = z - worldZoom
    const k = z / worldZoom
    const pivoted = p => p && { x: p.x + d * pivot.x, y: p.y + d * pivot.y }
    const scaled = p => p && { x: p.x * k, y: p.y * k }
    cam = pivoted(cam)
    camFrom = pivoted(camFrom)
    camTargetPos = scaled(camTargetPos)
    dreamCamFrom = scaled(dreamCamFrom) // the dream's acquire glide rides its ease to 1x
    worldZoom = z
  }

  function hexToPixel(L, q, r, size) {
    const f = sim.orient().f
    return {
      x: frame.cx - cam.x + size * (f[0] * q + f[1] * r),
      y: frame.cy - cam.y + size * (f[2] * q + f[3] * r)
    }
  }

  // A TILE'S RIM toward `back`, as a (fractional) axial point: the middle of
  // the side that faces it, or the corner a diagonal faces; the tile's middle
  // with nothing to face
  function rimToward(tile, back) {
    if (!back) return tile
    const dq = back[0] - tile[0]
    const dr = back[1] - tile[1]
    const hop = Hex.length([dq, dr])
    const corner = hop === 2 && dq && dr && dq + dr // a diagonal: no axis of it is zero
    const stand = !hop ? 0 : corner ? 1 : S3
    if (!stand) return tile
    const f = sim.orient().f
    const k = stand / Math.hypot(f[0] * dq + f[1] * dr, f[2] * dq + f[3] * dr) // in tile radii
    return [tile[0] + dq * k, tile[1] + dr * k]
  }
  // WHERE THE MAP'S FIGURE IS this frame, as a (fractional) axial point: on its
  // own triangle of the lattice (ui.figAt) or its spot's middle (the sim's
  // spotAt), or mid-walk gliding from the one to the next
  function figureSpot(ui) {
    const seg = ui.pending?.ghostSeg
    if (!seg) return ui.figAt || spotAt(sim.view().player, sim.spot())
    const a = seg.pFrom || spotAt(seg.from, seg.sFrom)
    const b = seg.pTo || spotAt(seg.to, seg.sTo) // the same tile's other spot, on a walk inside it
    return [a[0] + (b[0] - a[0]) * seg.frac, a[1] + (b[1] - a[1]) * seg.frac]
  }
  // THE RAFT IN ITS TILE: its hex is the tile's own scaled by `k` (1 at 1x and
  // out, down to RAFT_MIN zoomed in) about an ANCHOR on the tile's rim, so it
  // always lies inside its tile — whole and centred at 1, tucked against the
  // anchor below it, never cropped. The anchor is YOU while you're aboard —
  // the area you stand on, and wherever a walk inside the tile or a sail on
  // takes you — and the bank you stepped off onto once you've left it (the
  // middle, with no bank to know): stepping off it stays behind at that bank,
  // stepping on it comes to meet you; riding, tile and anchor glide with you.
  // `at` is its tile, `shore` that bank; `w` the walker — { from, sFrom } at
  // rest, or on a step { from, to, frac, sFrom, sTo } with the areas it walks
  // between — and `mid` for a walker in the tiles' middles (the dream's
  // ghost). Returns the raft's centre, as a (fractional) axial point.
  // `ridden`: whether it's the boat under the walker (boatRidden) — any other
  // just lies against its bank.
  function raftSpot(at, shore, w, k, ridden = true) {
    const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
    const bank = shore && Hex.length([shore[0] - at[0], shore[1] - at[1]]) === 1 ? rimToward(at, shore) : at
    if (!ridden) return lerp(bank, at, k)
    // where the walker sets off, where it is headed, and where it is now
    const p0 = w.mid ? w.from : w.pFrom || spotAt(w.from, w.sFrom)
    const p1 = !w.to ? p0 : w.mid ? w.to : w.pTo || spotAt(w.to, w.sTo)
    const fig = lerp(p0, p1, w.frac || 0)
    let c = at
    let a = bank
    if (!w.to || eq(w.to, w.from)) {
      if (w.from && eq(w.from, at)) a = fig // aboard: under you, wherever on the water you stand or walk
    } else if (eq(w.from, at)) {
      if (sim.navWater(w.to)) (c = lerp(at, w.to, w.frac)), (a = fig) // riding on
      else a = lerp(p0, rimToward(at, w.to), w.frac) // stepping off: it stays at the bank you leave by
    } else if (eq(w.to, at)) a = lerp(bank, p1, w.frac) // stepping on: it comes to meet you
    return lerp(a, c, k)
  }
  // THE BOATS BY THE SIM'S OWN RULE (rideAlong): the best boat on a water tile
  // you stand on is under you — it comes along while the steps stay on water
  // and is left against the bank of a step ashore. `list` [{ at, kind, shore }]
  // carried over steps 1..n of `path`; a new list.
  const bestBoat = (list, g) => {
    let r = null
    for (const b of list) if (eq(b.at, g) && (!r || BOATS[b.kind].rank > BOATS[r.kind].rank)) r = b
    return r
  }
  function carryBoats(list, path, n) {
    const bs = list.map(b => ({ ...b }))
    for (let i = 1; i <= n && i < path.length; i++) {
      const b = sim.navWater(path[i - 1]) ? bestBoat(bs, path[i - 1]) : null
      if (!b) continue
      if (sim.navWater(path[i])) (b.at = path[i]), (b.shore = null)
      else b.shore = path[i]
    }
    return bs
  }
  // …and whether boat b of `list` is the walker's: under it, or the one it is
  // stepping onto from land
  function boatRidden(b, list, w) {
    const under = w.from && sim.navWater(w.from) ? bestBoat(list, w.from) : null
    if (under) return under === b
    return !!w.to && !eq(w.to, w.from) && bestBoat(list, w.to) === b
  }
  // …the live walker, for raftSpot: the map's figure, on its areas
  function walkerOf(ui) {
    const seg = ui.pending?.ghostSeg
    if (!seg) return { from: sim.view().player, sFrom: sim.spot(), pFrom: ui.figAt }
    return { from: seg.from, to: seg.to, frac: seg.frac, sFrom: seg.sFrom, sTo: seg.sTo, pFrom: seg.pFrom, pTo: seg.pTo }
  }

  function pixelToHex(L, x, y, size) {
    const b = sim.orient().b
    const px = (x - frame.cx + cam.x) / size
    const py = (y - frame.cy + cam.y) / size
    const [q, r] = Hex.round(b[0] * px + b[1] * py, b[2] * px + b[3] * py)
    return { q, r }
  }
  // AN AREA'S ANGLE (see the sim's SPOT_C), in degrees on screen: an edge's
  // is its side's normal, a diamond's its own corner's
  function areaDeg(s) {
    const [q, r] = spotAt([0, 0], s)
    const f = sim.orient().f
    return (Math.atan2(f[2] * q + f[3] * r, f[0] * q + f[1] * r) * 180) / Math.PI
  }
  // WHICH AREA of its tile a point falls on: the shore's edge by the side it
  // lies along, the centre hex, or the diamond whose third of the ring —
  // between two arms of the Y — holds it
  function spotHit(L, x, y, size) {
    const { q, r } = pixelToHex(L, x, y, size)
    const c = hexToPixel(L, q, r, size)
    const dx = (x - c.x) / size // in tile radii
    const dy = (y - c.y) / size
    const along = s => {
      const a = (areaDeg(s) * Math.PI) / 180
      return dx * Math.cos(a) + dy * Math.sin(a)
    }
    let side = 0
    for (let d = 1; d < 6; d++) if (along(edgeOf(d)) > along(edgeOf(side))) side = d
    const out = along(edgeOf(side)) / S3 // how far out, as a share of the way to the rim
    if (out > TILE_INNER) return edgeOf(side)
    if (out <= CENTRE_IN) return SPOT_C
    let best = 1
    for (let k = 2; k <= 3; k++) if (along(k) > along(best)) best = k
    return best
  }
  // WHICH TRIANGLE a screen point falls on (the sim's triOf): [tile, t]
  function triHit(L, x, y, size) {
    const b = sim.orient().b
    const px = (x - frame.cx + cam.x) / size
    const py = (y - frame.cy + cam.y) / size
    return triOf([b[0] * px + b[1] * py, b[2] * px + b[3] * py])
  }
  // …and THE CORNER a screen point is on, when it's that near one of its
  // triangle's corners (a third of the triangle's height): { g, c, tris } —
  // the tile, the corner's offset from its middle, the triangles meeting there
  function cornerHit(L, x, y, size) {
    const b = sim.orient().b
    const px = (x - frame.cx + cam.x) / size
    const py = (y - frame.cy + cam.y) / size
    const [g, t] = triOf([b[0] * px + b[1] * py, b[2] * px + b[3] * py])
    const reach = ((size * S3) / LATTICE) / 3
    for (const c of triCorners(t)) {
      const at = hexToPixel(L, g[0] + c[0], g[1] + c[1], size)
      if (Math.hypot(at.x - x, at.y - y) <= reach) return { g, c, tris: CORNER_TRIS.get(cornerKey(c)) || [t] }
    }
    return null
  }
  // …and an area's outline around a tile drawn at (cx, cy), `size` across
  function areaPoly(cx, cy, size, s) {
    const o = sim.orient()
    if (s === SPOT_C) return hexCorners(cx, cy, size * CENTRE_IN, o.startDeg)
    const at = (r, deg) => ({ x: cx + size * r * Math.cos((deg * Math.PI) / 180), y: cy + size * r * Math.sin((deg * Math.PI) / 180) })
    const a = areaDeg(s)
    if (s >= SPOT_E) return [at(1, a - 30), at(1, a + 30), at(TILE_INNER, a + 30), at(TILE_INNER, a - 30)]
    return [at(CENTRE_IN, a - 60), at(TILE_INNER, a - 60), at(TILE_INNER, a), at(TILE_INNER, a + 60), at(CENTRE_IN, a + 60), at(CENTRE_IN, a)]
  }
  // does the lattice show at the world's zoom now (a tile wider than the dial)?
  const latticeOn = () => sizeFor() > dialRadius(baseSize())
  // are areas picked at the world's zoom now (AREA_PX)?
  const areasOn = () => sizeFor() * (1 - TILE_INNER) * S3 >= AREA_PX

  // ── draw pieces ────────────────────────────────────
  // The trail + hover preview render in TWO passes (see the frame): first the
  // whole SILHOUETTE in surface colour (lines + heads, always solid), then the
  // ink lines and heads on top. So the border reads as one clean shape beneath
  // everything, instead of each head's border sitting over the trail line.
  // These primitives each draw ONE layer.

  // one poly-line, single colour/width (dash optional)
  function strokePath(ctx, L, size, path, color, width, alpha, dash) {
    if (!path || path.length < 2) return
    strokePixels(ctx, path.map(h => hexToPixel(L, h[0], h[1], size)), color, width, alpha, dash)
  }

  // same, but from pixel points already (so a path can end somewhere other than
  // a tile centre — e.g. the hover trail finishing at the cursor)
  function strokePixels(ctx, pts, color, width, alpha, dash) {
    if (!pts || pts.length < 2) return
    ctx.save()
    ctx.lineJoin = "round"
    ctx.lineCap = "round"
    ctx.setLineDash(dash || [])
    ctx.beginPath()
    pts.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)))
    ctx.strokeStyle = color
    ctx.globalAlpha = alpha
    ctx.lineWidth = width
    ctx.stroke()
    ctx.restore()
  }

  // one arrowhead per trail leg (at each segment midpoint), single colour/width,
  // its head sized off `u` (the caller's mark unit, not the tile)
  function trailArrows(ctx, L, size, trail, color, width, alpha, u) {
    if (trail.length < 2) return
    ctx.globalAlpha = alpha
    for (let i = 1; i < trail.length; i++) {
      const a = hexToPixel(L, trail[i - 1][0], trail[i - 1][1], size)
      const b = hexToPixel(L, trail[i][0], trail[i][1], size)
      arrowTip(ctx, a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2, color, u * 0.32, u * 0.2, width)
    }
    ctx.globalAlpha = 1
  }

  // an X centred at (cx,cy) — the "move not permitted" mark, replacing the tip
  // arrowhead on an illegal hover
  function crossTip(ctx, cx, cy, color, size, width, alpha) {
    const s = size * 0.24
    ctx.globalAlpha = alpha
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.lineJoin = "round"
    ctx.lineCap = "round"
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.moveTo(cx - s, cy - s)
    ctx.lineTo(cx + s, cy + s)
    ctx.moveTo(cx + s, cy - s)
    ctx.lineTo(cx - s, cy + s)
    ctx.stroke()
    ctx.globalAlpha = 1
  }


  // ── the frame ──────────────────────────────────────
  // ui: { hovered, hoverPath, hoverIllegal, skillHover, pointer, logsOpen, replaying, menu, card,
  //       pending: null | { verb, target, ghostTile, ghostPos, ghostSeg, ghostTrail, inflightMin, remainingMin } }
  // ── THE LAYER STACK (2026-08-10) ──────────────────────────────────────
  // Draw order is DECLARED, not accidental. Anything that must sit above
  // something else is queued onto a NAMED layer and flushed at the end of the
  // frame in this fixed order — so a new element picks its altitude by name
  // and can never land under (or over) the wrong thing because of where its
  // code happens to sit in the file.
  //   world   — the map and everything standing on it
  //   chrome  — bars, lists, panels
  //   buttons — the corner buttons and other on-screen controls
  //   items   — what you carry and what the tile holds. Their boxes take the
  //             pointer BEFORE the corner buttons (grid.js asks them first), so
  //             they draw over them too: what you see on top is what you click
  //   menus   — what a click OPENS on a control: it's the thing you're using,
  //             so it must clear every other control
  //   labels  — every hover readout (they must clear the controls)
  //   cursor  — our dot, always last
  const LAYERS = ["world", "chrome", "buttons", "items", "menus", "labels", "cursor"]
  let layerQ = new Map()
  const onLayer = (name, fn) => {
    const q = layerQ.get(name) || []
    q.push(fn)
    layerQ.set(name, q)
  }
  const flushLayers = () => {
    for (const n of LAYERS) for (const fn of layerQ.get(n) || []) fn()
    layerQ = new Map()
  }
  // the public entry: run the frame, then let the layers land in order —
  // wrapping it this way means every early return inside still flushes
  // WHAT A CENTRE TILE WEARS — one answer, used by the map, the grown menu
  // tile, its shrink and the scout view (2026-08-10): OUR OWN centre is the
  // game ANGLE's hue (our colour, never our key); any other board's centre is
  // its figure's key colour.
  // …keyed on the TILE, not on which board owns it (2026-08-10): OUR centre is
  // the world's origin, full stop — deriving it from boardHexOf left room for
  // the wrong branch to win, and the tile came out wearing the key's colour.
  const centreColor = (bh, tile) =>
    tile && !tile[0] && !tile[1] ? `hsl(${sim.angle()} 70% 55%)` : keyColor(sim.npcAt(bh)?.pubkey)

  // THE WHOOSH — frame feedback: each frame keeps a heavy print of the last
  // with a hair of outward zoom, so motion smears and radiates. Worn by the
  // WAKE ride home, and by the DREAM (falling in, and every lap restart).
  let smearOn = false // a whoosh is live
  let smearEnd = 0 // when the motion ended — the smear fades out over a short tail
  let smearT0 = 0 // when it was armed (to disarm cleanly if no motion ever starts)
  let smearHold = 0 // …live until this moment, whatever the camera is doing (the dream's
  // glide moves `cam` and `camTargetPos` together, so camAnimating never sees it)
  let smearPrev = null // last frame's pixels, reused as the trail
  // …and HOW HEAVY the print is. The wake's ride is a flight, and a heavy
  // print reads as speed there; the dream's turns are short and slow, where
  // the same weight reads as a double image rather than motion.
  const SMEAR_WAKE = 0.85
  const SMEAR_DREAM = 0.7
  let smearA = SMEAR_WAKE
  // arm it: `ms` holds the smear for its own window (the dream's, whose motion
  // the camera can't be asked about); 0 rides the camera glide (the wake's).
  const smear = (ms = 0, a = SMEAR_WAKE) => {
    smearOn = true
    smearEnd = 0
    smearT0 = performance.now()
    smearHold = ms ? smearT0 + ms : 0
    smearA = a
  }
  function draw(ctx, L, ui) {
    const tF = perfNow()
    currentShown = false // a frame that never reaches the ground (the menu's cached scene) shows none
    layerQ = new Map()
    voiceRect = null
    try {
      drawFrame(ctx, L, ui)
      if (ui.voice) onLayer("labels", () => drawVoice(ctx, L, ui.voice, ui.pointer))
      const zA = ui.menu ? 0 : zoomReadA()
      if (zA > 0) onLayer("chrome", () => drawZoomRead(ctx, L, `${mapZoom.toFixed(1)}x`, zA))
    } finally {
      const tL = perfNow()
      flushLayers()
      perfAdd("labels", tL)
    }
    if (perf.on) drawPerf(ctx, L, tF)
  }
  // THE FRAME-TIME READOUT (a dev helper, from the title's list): what each
  // part of a drawn frame costs in milliseconds of script, averaged over the
  // last half second of frames, with the worst whole frame in it and the frame
  // rate while frames run back to back. A canvas hands its pixels on to the
  // GPU, so what's measured is the handing — the part a frame waits on.
  const PERF_PARTS = ["map", "tiles", "veil", "blur", "clock", "ring", "labels"]
  const perf = { on: false, sum: {}, frames: 0, worst: 0, builds: 0, gapSum: 0, gapN: 0, lastAt: 0, since: 0, shown: null }
  const perfNow = () => (perf.on ? performance.now() : 0)
  const perfAdd = (part, t0) => {
    if (perf.on) perf.sum[part] = (perf.sum[part] || 0) + performance.now() - t0
  }
  function drawPerf(ctx, L, tF) {
    const now = performance.now()
    const ms = now - tF
    perf.frames++
    perf.worst = Math.max(perf.worst, ms)
    if (perf.lastAt && tF - perf.lastAt < 100) (perf.gapSum += tF - perf.lastAt), perf.gapN++ // back to back: a frame rate
    perf.lastAt = tF
    perf.sum.frame = (perf.sum.frame || 0) + ms
    if (!perf.since) perf.since = now
    if (now - perf.since >= 500) {
      const avg = k => (perf.sum[k] || 0) / perf.frames
      perf.shown = {
        frame: avg("frame"),
        worst: perf.worst,
        fps: perf.gapN ? 1000 / (perf.gapSum / perf.gapN) : null,
        builds: perf.builds,
        parts: PERF_PARTS.map(k => [k, avg(k)])
      }
      perf.sum = {}
      perf.frames = perf.worst = perf.builds = perf.gapSum = perf.gapN = 0
      perf.since = now
    }
    const P = perf.shown
    if (!P) return
    const ms1 = v => v.toFixed(1)
    const row = (name, value) => ({ cells: [{ text: name, alpha: 0.6 }, { text: value }] })
    const lines = [
      row("frame", `${ms1(P.frame)} ms`),
      row("worst", `${ms1(P.worst)} ms`),
      row("fps", P.fps ? String(Math.round(P.fps)) : "–"),
      ...P.parts.map(([k, v]) => row(k === "tiles" ? `tiles ×${P.builds}` : k, `${ms1(v)} ms`))
    ]
    ctx.save()
    panel(ctx, lines, { right: L.w - CHROME_M, top: CHROME_M }, theme("--text", "#eee"))
    ctx.restore()
  }
  // THE WHOOSH (2026-08-31): while the motion runs — the wake's ride home, or
  // the dream's own turns — each frame keeps a HEAVY print of the last with a
  // hair of outward zoom, so the smear radiates, bleary, just-woken. It fades
  // out over a short tail once the motion lands.
  // THE WORLD ALONE WEARS IT (2026-09-01): this runs MID-FRAME, at the seam
  // between the world and the chrome, so it prints and captures the map, the
  // veil and the bodies only. It used to run after the whole frame — the
  // clock, bar and corners smeared too, and a static dial doubled against
  // itself reads as a bleary drop shadow rather than motion. They draw sharp
  // over it now.
  function smearPass(ctx) {
    if (smearOn) {
      const gliding = camAnimating() || performance.now() < smearHold
      if (!gliding && !smearPrev && performance.now() - smearT0 > 250) {
        smearOn = false // the ride never happened (the camera was already home)
        smearEnd = 0
        smearHold = 0
      } else {
        if (!gliding && !smearEnd) smearEnd = performance.now()
        const tail = smearEnd ? 1 - (performance.now() - smearEnd) / 350 : 1
        if (tail <= 0) {
          smearOn = false
          smearEnd = 0
          smearHold = 0
          smearPrev = null
        } else {
          if (smearPrev) {
            ctx.save()
            ctx.setTransform(1, 0, 0, 1, 0, 0) // device-exact: the print is raw backing pixels
            const cw = ctx.canvas.width
            const chh = ctx.canvas.height
            ctx.globalAlpha = smearA * tail
            ctx.drawImage(smearPrev, -cw * 0.006, -chh * 0.006, cw * 1.012, chh * 1.012)
            ctx.restore()
          }
          const cv = ctx.canvas
          if (!smearPrev || smearPrev.width !== cv.width || smearPrev.height !== cv.height) {
            smearPrev = document.createElement("canvas")
            smearPrev.width = cv.width
            smearPrev.height = cv.height
          }
          const bctx = smearPrev.getContext("2d")
          bctx.clearRect(0, 0, smearPrev.width, smearPrev.height)
          bctx.drawImage(cv, 0, 0)
        }
      }
    }
  }
  function drawFrame(ctx, L, ui) {
    wakeHits = [] // re-armed only by a frame that draws the dream — see THE DREAM, STANDING AS ITS OPEN CATEGORY
    const ink = theme("--text", "#eee")
    const surface = theme("--surface", "#111")
    // THE DREAM'S TINT IS YOURS (2026-08-28): the veil, its wash, the mark's
    // shadow and the loop's fade were an arbitrary indigo. They take the game
    // ANGLE's hue now — deep enough (10% lightness) that any hue reads as
    // night rather than as a colour, with a lighter, softer wash over the pool
    // where the hue is actually meant to show.
    const dreamDark = a => `hsla(${sim.angle()}, 42%, 10%, ${a})`
    const dreamWash = `hsla(${sim.angle()}, 45%, 38%, 0.12)`
    // the WHOLE dress of a tile — fill, alpha, and whether it wears the chart's
    // black rule — one answer for every reader (tileDressOf)
    const tileDress = h => tileDressOf(sim, h)
    setFrame(L)
    const menuOpen01 = menuAmount(!!ui.menu) // eased open amount: 0 = sky teardrop, 1 = menu circle
    // THE MENU CENTRES ON THE WINDOW: shut, the view is centred in the space
    // under the bar; opening, its middle — the world, the dial, the ring —
    // glides up to the window's own middle, and back down as it closes
    frame = { ...frame, cy: mix(frame.cy, L.h / 2, menuOpen01) }
    const focus01 = focusAmount(ui.menu?.skill || null) // eased skill-focus amount: 0 = the ring, 1 = inside a category
    const uiSize = baseSize() // the view's own unit: dial, ring, fan, corners, label gaps
    // THE RING'S LIMIT: the biggest circle round the dial that keeps the
    // window's margin on every side — the bar's own depth (its margin and one
    // box row). Inside a skill the dial reaches out until its outermost mark
    // is on it (catDialR).
    const ringInset = CHROME_M + lineHOf({})
    const ringLimAt = cy => Math.min(frame.cx, L.w - frame.cx, cy, L.h - cy) - ringInset
    const ringLimR = ringLimAt(frame.cy)
    const catDialR = ringLimR - PIN_H * dialHU(uiSize)
    // …and the tile inside a skill, the menu all the way open (centred on the
    // window): one view tile inside that dial
    skillZ = Math.max(1, (ringLimAt(L.h / 2) - PIN_H * dialHU(uiSize) - uiSize) / uiSize)
    // THE MENU ZOOMS THE WORLD: opening, the map itself glides in around your
    // tile, from wherever the map's own zoom had it, until that tile's corners
    // stand one view tile inside twelve equal circles packed in the dial.
    // Inside a skill the dial grows
    // to catDialR and the tile grows with it, on the focus's own amount.
    // CLOSING, it lets go on its OWN ease (2026-08-10): the menu's raw clock
    // through an ease-IN with a little elastic — it swells a hair as it lets
    // go, then draws down smoothly and lands EXACTLY on the map's zoom. (Only
    // while a close is running: opening, menuRaw is 0 and 1 − easeInBack(0) is
    // 1.) Shut, the world rests at the map's zoom.
    const pT = sim.view().player
    const dialR0 = dialRadius(uiSize)
    const s12T = Math.sin(Math.PI / 12)
    const tileIn = mix(dialR0 - (dialR0 * s12T) / (1 + s12T), catDialR, focus01) - uiSize // the menu's dial (grown inside a skill), less one view tile
    const tileZ = tileIn / uiSize
    // FIRST THE RECENTRE, THEN THE GROW (growDelay): opened off-centre, the
    // camera glides you to the middle and the zoom sets off while that glide
    // is still slowing, on the camera's own ease-in-out, so one picks up as
    // the other settles — one continuous move
    const growP = menuTgt === 1 ? easeInOut(Math.max(0, Math.min(1, (performance.now() - menuT0 - (growDelay || 0)) / GROW_MS))) : 1
    // THE MORPH (2026-08-28): ease-IN-OUT, so it reads the same going in as
    // coming back — an ease-out run backwards is an ease-in. About two thirds
    // of the category's ease, not a third.
    const morphP = EASE.io(Math.min(1, focus01 * 1.5))
    const closing = menuTgt === 0 && !ui.menu && menuOpen01 > 0.001
    const menuRaw = closing ? Math.min(1, (performance.now() - menuT0) / MENU_MS) : 1
    const cB = 1.70158
    const shrinkP = closing && menuRaw < 1 ? 1 - ((cB + 1) * menuRaw * menuRaw * menuRaw - cB * menuRaw * menuRaw) : 0
    const fT = sim.orient().f
    const pivotT = { x: uiSize * (fT[0] * pT[0] + fT[1] * pT[1]), y: uiSize * (fT[2] * pT[0] + fT[3] * pT[1]) } // your tile at 1:1
    // …the grow and the let-go run in ZOOM'S OWN TERMS — a mix of the zooms'
    // logs, so every stretch of it scales the map by the same factor and it
    // keeps one even pace (a straight run from 1 to tileZ doubled the map in
    // its first moments: the pop)
    // (the map's own zoom keeps to its range as the world and the window change under it)
    const reach = mapReach()
    if (zoomGlide) {
      const t = Math.min(1, (performance.now() - zoomGlide.t0) / ZOOM_GLIDE_MS)
      mapZoom = Math.exp(mix(Math.log(zoomGlide.from), Math.log(zoomGlide.to), easeOutQuart(t)))
      if (t >= 1) zoomGlide = null
    }
    mapZoom = Math.max(reach.min, Math.min(reach.max, mapZoom))
    // …and asleep the world rests at 1x instead (THE DREAM IS SEEN AT 1x) —
    // a menu let go as you lie down lands there, not on the map's zoom
    const restZ = Math.exp(mix(Math.log(mapZoom), 0, dreamZoomAmount(!!ui.dayEnd && !ui.dayEnd.leaving)))
    const zMenu = t => (t <= 0 ? restZ : t === 1 ? tileZ : Math.exp(mix(Math.log(restZ), Math.log(tileZ), t)))
    setWorldZoom(zMenu(ui.menu ? growP : shrinkP), pivotT)
    const size = sizeFor() // the world's tile
    // …and EVERYTHING ON THE MAP is drawn a share of its tile: a line or a mark
    // held at its 1:1 width is this many times it at the zoom now
    const zw = worldZoom
    const latticeIn = size > dialRadius(uiSize) // the lattice shows (its switch thrown)
    latSwitch(latticeIn, performance.now())
    const lat = latAt(performance.now()) // the lattice's switch, 0..1
    // …but the PATH MARKS (trails, their heads, the arrow home) only follow it
    // DOWN: their 1x size is their biggest, PATH_MIN of it their smallest
    const pathK = Math.min(1, Math.max(PATH_MIN, zw))
    // THE PLAYER: the whole figure, head over body, everywhere. On the map its
    // head is FIG_HEAD on screen up to 1x; from there its share of the tile
    // falls steadily (in zoom's own terms) to its smallest, one lattice triangle
    // tall (FIG_SMALL), reached as the lattice starts to show (LAT_Z), and from
    // there it grows with the world. THE MENU'S TILE IS AT THE LATTICE'S LEVEL
    // whatever its zoom: the figure stands in it at that smallest share — the
    // same figure, drawn the same way. Opening or closing the menu, it travels
    // between the two on the menu's own amount.
    const mapHead = z => {
      const t = FIG_SMALL // the head's smallest share of its tile
      const lead = z > 1 ? FIG_HEAD * Math.pow(t / FIG_HEAD, Math.log(z) / Math.log(LAT_Z)) : Infinity
      return Math.max(t, Math.min(FIG_HEAD / z, lead)) * z * uiSize
    }
    // …and never past the old cup's head, two thirds of its tile (see fig)
    const tokR = Math.min(mix(mapHead(mapZoom), FIG_SMALL * size, menuOpen01), (2 / 3) * size)
    // the raft's scale: see RAFT_MIN — the figure's head against its tile, over
    // its true-scale share (1 / 3·skillZ), puts the raft that many RAFT_MINs
    const raftK = Math.max(RAFT_MIN * 3 * skillZ * FIG_SMALL, Math.min(1, RAFT_MIN * 3 * skillZ * (tokR / size)))
    // …and the board centres' seat marks shrink on the raft's curve, but only to RAFT_MIN
    const seatK = Math.max(RAFT_MIN, raftK)
    const raftR = (raftK * size) / 0.9 // …as drawIcon's r, whose hex is r·0.9
    // THE HEAD'S OWN SCALE against the lone head the map stood at 1x (two
    // thirds of the tile): the EYE is the cursor's own (3px of ink, a 1.5px
    // ring) there, scaled with the head; the OUTLINE is the old cup's there,
    // thinning with the head below 1x and held at that width above it — in
    // the menu as on the map
    const eyeK = tokR / ((2 / 3) * uiSize)
    const tokW = Math.min(1, eyeK) * playerWeight(uiSize)
    const v = sim.view()
    if (!stepAt || !eq(stepAt, v.player)) {
      if (stepAt) (stepFrom = stepAt), (stepT0 = performance.now())
      stepAt = v.player.slice()
    }
    const stepE = stepFrom ? Math.min(1, (performance.now() - stepT0) / STEP_MS) : 1
    if (stepE >= 1) stepFrom = null
    const stepK = easeOutQuart(stepE) // how far the step has come: the new tile's stack out, the old one's in
    const mapMid = g => {
      const f = sim.orient().f
      return { x: f[0] * g[0] + f[1] * g[1], y: f[2] * g[0] + f[3] * g[1] }
    }
    const o = sim.orient()
    // asked ONCE a frame — it is the call that retires a spent shot, and the
    // camera, the scene cache and the two draws must all get the same answer
    const shotOn = shooting()
    const crumbOn = crumbling()
    // The camera frames the DESTINATION, not the walker: it glides once toward
    // the end tile's board (averaging the whole move) instead of mirroring every
    // in-and-out of boards along the route — so a winding path doesn't bump the
    // camera fixed→follow→fixed. Within one board the end centre == the current
    // one, so it holds still and the cube walks across. An OPEN MENU centres the
    // player (board slides, as in a river) so the fanned items always have room.
    // BOARD-ANCHORED, except when asked: within a board the camera holds still
    // and the cube walks across; a river crossing slides the board; free-pan
    // keeps whatever you framed. An open MENU recentres — and so does a
    // CONTROLLED travel (the walk home), which pins to its DESTINATION and
    // glides there over the move's own window, so you ride in frame.
    // THE DREAM DRIVES THE CAMERA (2026-08-10): asleep and not yet leaving,
    // the view relives the day — a hard follow on the dream ghost (its own
    // glide is the smoothness; easing the chase just lagged it). During the
    // dark beat between laps the camera simply rests where the dream left it.
    let dreamP = null
    let dreamBoats = null // where the dream has the boats right now: [{ kind, p }]
    let dreamMin = null // the dream's clock reading, when a lap is playing
    if (ui.dayEnd && !ui.dayEnd.leaving) {
      const lg = sim.log()
      const dk = ui.dayEnd.day + ":" + lg.length
      if (dreamKey !== dk) {
        dreamKey = dk
        dreamT0 = performance.now()
        dreamLast = null // a fresh dream — no last stand yet
        dreamRows = logLines()
        // per-row ghost path: a move walks its via, everything else holds still
        let last = (lg.find(a => a.type === "move" && Array.isArray(a.via))?.via || [v.player])[0]
        dreamPaths = dreamRows.map(r => {
          const a = r.i > 0 ? lg[r.i - 1] : null
          if (a && a.type === "move" && Array.isArray(a.via)) {
            last = a.via[a.via.length - 1]
            return a.via
          }
          return [last]
        })
        // …and the BOATS under it, row by row, by the sim's own rule (stepOnto):
        // moored where the day began, the one under you carried by every step
        // onto water, left against the bank of every step onto land, and one
        // raised where a raft or kayak row built it
        let bs = sim.boatsAtDayStart()
        dreamRafts = dreamRows.map((r, j) => {
          const row = bs
          const a = r.i > 0 ? lg[r.i - 1] : null
          const path = dreamPaths[j]
          if (a && BOATS[a.type]) bs = [...bs, { at: path[path.length - 1].slice(), kind: a.type, shore: null }]
          else bs = carryBoats(bs, path, path.length - 1)
          return row
        })
        // …and each row's LANDING minute, so the dream can read as a clock
        const meta = sim.logMeta()
        const wake = sim.wakeAt() // the day ran from the minute you woke
        let cum = wake
        dreamMins = dreamRows.map(r => {
          if (r.i === 0) return wake
          const m = meta[r.i - 1]
          if (m != null) return (cum += m)
          return cum // the sleep row holds the LIVED end — the dream never
          // sweeps the unlived night (that's the wake click's leaving sweep):
          // reaching the day's end, the clock jumps back to the start
        })
        // …and the lap's TIMELINE: each row's beat from its own minutes,
        // floored, laid end to end — what dreamAt reads the lap off
        dreamRowMs = dreamMins.map((m, j) => Math.max(DREAM_ROW_MS, (m - (j ? dreamMins[j - 1] : 0)) * DREAM_MS_PER_MIN))
        dreamRowT0 = []
        dreamTotalMs = 0
        for (const ms of dreamRowMs) (dreamRowT0.push(dreamTotalMs), (dreamTotalMs += ms))
      }
      dreamP = dreamPose()
      // the boats as the lap has them: the row's moorings and banks carried
      // along the steps already crossed, then placed by the live walk's rule
      // (raftSpot) — the ghost walking the tiles' middles
      if (dreamP && dreamRafts) {
        const path = dreamPaths[dreamP.i]
        const s = dreamP.s
        const bs = s != null ? carryBoats(dreamRafts[dreamP.i], path, s) : dreamRafts[dreamP.i]
        const w = s != null ? { from: path[s], to: path[s + 1], frac: dreamP.fr, mid: true } : { from: dreamP.pos, mid: true }
        dreamBoats = bs.map(b => ({ kind: b.kind, p: raftSpot(b.at, b.shore, w, raftK, boatRidden(b, bs, w)) }))
      }
      // the dream's minute: through the current row's span, riding the row's
      // EASED progress — the same motion the ghost walks, so dial and cube
      // move as one (null in the dark beat — the sky rests between laps,
      // back at the moment you lay down)
      if (dreamP && dreamMins) {
        const from = dreamP.i > 0 ? dreamMins[dreamP.i - 1] : 0
        dreamMin = from + ((dreamMins[dreamP.i] ?? from) - from) * dreamP.e
      }
    }
    if (dreamP && dreamP.pos) {
      const fD = sim.orient().f
      const want = {
        x: size * (fD[0] * dreamP.pos[0] + fD[1] * dreamP.pos[1]),
        y: size * (fD[2] * dreamP.pos[0] + fD[3] * dreamP.pos[1])
      }
      // a lap restart teleports the ghost back to the day's start — the row
      // index stepping BACKWARD is the tell; re-acquire with the glide
      if (dreamCamOn && dreamP.i < dreamLastI) dreamCamOn = false
      dreamLastI = dreamP.i
      if (!dreamCamOn) {
        dreamCamOn = true
        dreamCamFrom = { x: cam.x, y: cam.y }
        dreamCamT0 = performance.now()
        const tiles = Math.hypot(want.x - cam.x, want.y - cam.y) / size
        // already framed (slept where the day began): no glide, straight to pin
        dreamCamMs = tiles < 0.5 ? 0 : Math.max(CAM_MS_MIN, Math.min(CAM_MS_MAX, tiles * CAM_MS_PER_TILE))
        // …AND IT WHOOSHES (2026-09-01) — the wake's own smear, worn by the two
        // turns the dream makes: falling in (this acquire runs off the sleep
        // click) and every lap restart. It covers exactly the glide, floored at
        // DREAM_SMEAR_MS so a dream that reopens where it closed still turns
        // over rather than cutting.
        smear(Math.max(DREAM_SMEAR_MS, dreamCamMs), SMEAR_DREAM)
      }
      // ease from the departure toward the LIVE track point — the ghost walks
      // on while we approach, and e→1 lands us exactly on it; from there the
      // mix IS the pin, and the camera follows as before
      const tG = dreamCamMs > 0 ? Math.min(1, (performance.now() - dreamCamT0) / dreamCamMs) : 1
      const eG = easeInOut(tG)
      cam = {
        x: dreamCamFrom.x + (want.x - dreamCamFrom.x) * eG,
        y: dreamCamFrom.y + (want.y - dreamCamFrom.y) * eG
      }
      camTargetPos = { x: cam.x, y: cam.y }
      camFrom = null
    } else if (shotOn) {
      // THE SHOT RIDES TO THE DOORSTEP — direct, so the camera leaves the board's
      // centre for the tile the gate stands on and frames the strike; the last
      // tile of a board is as often found by a scout from the far side as walked
      // to, and the arrow must not land off-screen. It lets go when the shot is
      // spent and the board's own centre takes the camera back.
      dreamCamOn = false
      setCam(shotGate.h, size, true, 0)
    } else if (crumbOn) {
      // A WALL FALLING FROM AFAR: ride to the tile just found, then with the arrow home
      dreamCamOn = false
      const g = crumbFocus()
      const fW = sim.orient().f
      const want = { x: size * (fW[0] * g[0] + fW[1] * g[1]), y: size * (fW[2] * g[0] + fW[3] * g[1]) }
      const e = easeInOut(crumbPhase().ride)
      const from = crumbCam0 || want
      cam = { x: from.x + (want.x - from.x) * e, y: from.y + (want.y - from.y) * e }
      camTargetPos = { x: cam.x, y: cam.y }
      camFrom = null
    } else if (ui.follow && ui.pending?.ghostPos && !ui.menu) {
      // A WATCHED WALK IS FOLLOWED STEP BY STEP: the camera rides the walker
      // itself, frame by frame, rather than gliding to the walk's end over its
      // whole window (a long route would leave the figure behind until it landed)
      dreamCamOn = false
      const g = ui.pending.ghostPos
      const fW = sim.orient().f
      cam = { x: size * (fW[0] * g[0] + fW[1] * g[1]), y: size * (fW[2] * g[0] + fW[3] * g[1]) }
      camTargetPos = { x: cam.x, y: cam.y }
      camFrom = null
    } else if (ui.dayEnd) {
      // asleep but not mid-lap (the dark beat, the leaving sweep): centre the
      // SLEEPER directly — the wake tile holds the middle and the map moves
      dreamCamOn = false
      setCam(v.player, size, true, 0)
    } else {
      dreamCamOn = false
      // ZOOMED IN, THE CAMERA KEEPS YOU: a board no longer fits the frame, so
      // it frames your tile itself (or a walk's end) instead of the board's
      // middle — framing a scout's tile would only lurch the map
      // …and a watched game (ui.follow) always keeps the figure in the middle
      const close = mapZoom > 1 || !!ui.follow
      const at = ui.pending?.target && (!close || ui.pending.path) ? ui.pending.target : v.player
      setCam(at, size, !!ui.menu || !!ui.pending?.cam, ui.pending?.moveMs || 0, close)
    }
    // …and the OPEN'S RECENTRE sets when its grow may begin: once, on the
    // frame the menu opens, from the glide that frame started (none: at once)
    if (ui.menu && menuTgt === 1 && growDelay == null) growDelay = camFrom && camT0 >= menuT0 ? camMs * RECENTRE_LEAD : 0

    // THE FIGURE IN ITS TILE: the feet hold the spot you stand on, and the
    // figure, bigger as you zoom out, stands up from them, the head rising,
    // uncropped (its window FIG_WIN wide): a figure on the rim spills past its
    // tile. Only zooming out to 1x does the window close in: the figure is
    // pushed down below the tile's top (the point standing on the spot slides
    // up toward the head) and drawn in toward the middle, the feet and then
    // the sides cropping away, while the window narrows from wide open to the
    // old cup's outline (two thirds of the tile) — until the head alone sits at the
    // middle: the cup, shrinking with the tile from there (tokR's cap). `u`
    // runs that close-in, 0 → 1, from the tile's radius as tall as the figure
    // to the head two thirds of it, even in zoom's own terms; the push-down
    // comes in with it. Over the whole way out, from the smallest (LAT_Z) to
    // 1x, the view tilts from the side to straight above (`tilt`, in zoom's
    // own terms): the body folds up under the head (drawPlayerBody).
    // In the menu the feet stand on the spot, nothing crops and the view is
    // from the side.
    // Mid-walk the window travels centre to centre under the walker. `at` is
    // the point standing on the spot, where the lamp rides.
    // …and THE SAME WINDOW FOR ANY FIGURE (figWindow): `C` its tile's middle
    // on screen, `S` the spot it stands on, `feet` how far below its head its
    // ground lies, in head radii (a seated figure's is its own), `r` its head
    // and `w` its line. The close-in is the ZOOM's — yours, whatever the
    // figure's size — so at 1x every figure is its head alone, cupped at its
    // own size.
    const figWindow = (C, S, feet = BODY_FEET, r = tokR, w = tokW, cupDeg = 30) => {
      const Ra = (BODY_FEET + 1) * tokR
      const Rb = 1.5 * tokR
      const u = size >= Ra ? 0 : size <= Rb ? 1 : Math.log(Ra / size) / Math.log(Ra / Rb)
      const tilt = Math.max(menuOpen01, Math.min(1, Math.max(0, Math.log(size / uiSize) / Math.log(LAT_Z))))
      const at = { x: mix(S.x, C.x, u), y: mix(S.y, C.y, u) }
      const tileV = hexCorners(C.x, C.y, size, o.startDeg)
      const winV = hexCorners(C.x, C.y, size * FIG_WIN, o.startDeg) // the window, wide open: it crops nothing
      // the cup is pointy whichever way the tiles sit — and the window ends
      // half its outline proud of it, so the lone head keeps its whole line
      const cupR = (2 / 3) * size * (r / tokR) // (yours: two thirds of the tile — your head at 1x)
      const cupV = hexCorners(C.x, C.y, cupR + w / Math.sqrt(3), cupDeg)
      const clip = winV.map((p, k) => {
        const j = ((Math.round((o.startDeg + 60 * k - cupDeg) / 60) % 6) + 6) % 6 // the cup's corner nearest this one
        return { x: mix(p.x, cupV[j].x, u), y: mix(p.y, cupV[j].y, u) }
      })
      const head = { x: at.x, y: at.y - mix(feetDrop(tilt, feet), 0, u) * r } // the feet (as the tilt and the eye lay them) on the spot
      // pushed down by the tile's top, kept the cup's own margin below it (the
      // gap between the cup's top and the tile's), where it crosses the head's line
      const topAt = x => {
        let t = Infinity
        for (let k = 0; k < 6; k++) {
          const p = tileV[k]
          const q = tileV[(k + 1) % 6]
          if (p.x === q.x || (x - p.x) * (x - q.x) > 0) continue
          t = Math.min(t, p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x))
        }
        return t
      }
      const margin = C.y - cupR - topAt(C.x)
      const top = topAt(head.x)
      if (top < Infinity) head.y = mix(head.y, Math.max(head.y, top + margin + r), u) // …on the close-in's own amount
      return { head, at, clip, u, tilt }
    }
    const fig = (() => {
      const ca = ui.pending?.ghostPos || v.player
      return figWindow(hexToPixel(L, ca[0], ca[1], size), hexToPixel(L, ...figureSpot(ui), size))
    })()
    // the lamp's reach in pixels: LAMP_FIGS of the figure's heights as drawn
    // (head top to feet, the lone head two radii), at most LAMP_R tiles — the
    // menu's the same
    const lampReach = Math.min(LAMP_R * size, LAMP_FIGS * tokR * Math.max(2, 1 + feetDrop(fig.tilt)))


    // the player's clearance circle — cursor labels are kept out of it: round
    // what shows of the figure (fig), a little proud of it
    const playerClear = () => {
      // what of the figure shows: head top down to the feet or the window's foot
      const top = fig.head.y - tokR
      const half = (Math.min(fig.head.y + feetDrop(fig.tilt) * tokR, Math.max(...fig.clip.map(p => p.y))) - top) / 2
      return { x: fig.head.x, y: top + half, r: half + tokR * 0.275 }
    }

    // The SUN sits at its DAY-OF-YEAR angle on the dial (the year walks the
    // colour wheel — day n wears hue n°), INDEPENDENT of your budget. The only
    // intraday motion is a SUBTLE radial WOBBLE about the orbit: it peeks just
    // ABOVE the orbit ring by day and sinks just BELOW by night, where the ring —
    // the horizon — eclipses it (hidden when down). Season shifts the wobble, so
    // day length drifts across the year. Shadows cast away from it, longest near
    // the horizon, GONE at night.
    const inflight = ui.pending ? ui.pending.inflightMin : 0
    const liveEnergy = sim.energy() - inflight
    const dayBudget = sim.dayBudget()
    const dayWake = sim.wakeAt() // the minute you woke: 00:00 until the budget outgrows 18h
    // the minute of the day: the wake plus what you've spent — and while you
    // sleep the hand runs on to midnight instead (restSweep), so the whole
    // frame below (sun, night, dial) plays the day ending
    let spent = restSweep(!!ui.dayEnd?.leaving, dayWake + dayBudget - liveEnergy) // the night passes on WAKE, not on lying down
    // …and WAKING LATER THAN MIDNIGHT, the hand glides on from 00:00 to the
    // wake rather than jumping there — the new day's first frames ease it over
    // on the end pin's own sweep
    if (wakeT0 != null && dayWake > 0 && !ui.dayEnd) {
      const t = Math.min(1, (performance.now() - wakeT0) / END_SWEEP_MS)
      if (t < 1) spent = Math.min(spent, dayWake * easeOutQuart(t))
    }
    // …and while a dream lap plays, the DISPLAY clock is the dream's (2026-08-10):
    // the sun re-arcs, the sky wheel turns, night falls and lifts, the dial's
    // profile regrows — the whole day passing overhead as the ghost re-walks it.
    // Display only; the sim holds the committed moment (the ground's walls
    // cast the shadows of the sun shown).
    if (DREAM_CLOCK && dreamMin != null) spent = dreamMin
    // the clock is PINNED to the viewport centre — never the sliding board — so it
    // stays put while the world moves under it (a river wade, a menu-centre glide)
    const sunCentre = { x: frame.cx, y: frame.cy }
    const sunDialR = dialRadius(uiSize) // the river ring's circumcircle — through the six undrawn corner hexes' tips
    // THE MENU'S RING: the skills stand just inside the dial (menuR, see
    // skillPos) — far enough in that each one's level circle reaches halfway
    // between the afternoon lap's base and its first level. The dial itself holds its size while the
    // menu is up; ENTERING A SKILL it grows out to the ring's limit (catDialR),
    // on the focus's amount, and draws back as you leave.
    const menuR = sunDialR - LAP_GAP - dialHU(uiSize) / 2 - uiSize // the level circle's radius is one view unit
    const dialR = mix(sunDialR, catDialR, focus01)
    // the SUN — shared math (lib/clock.js). At its day-of-year angle, wobbling
    // radially about the orbit (the horizon): above by day, below/eclipsed by
    // night. Season shifts the wobble → day length drifts. Shadows away from it,
    // longest near the horizon, gone at night. The dial dot + eclipse draw below.
    const dispDay = daySmooth(sim.day()) // the sky's own day — eased over the wake step
    const { sunDeg, sunRad, sunAlt, isNight, sunPos, dayExtreme, sunLen, sunTo } = sunState({
      day: dispDay,
      minuteOfDay: spent,
      cx: sunCentre.x,
      cy: sunCentre.y,
      R: dialR
    })
    // the MOON rides the same dial: it shares the sun's day angle but drifts in
    // time (its offset = its phase) and swings sideways off the axis, crossing it
    // only at the nodes — so it's usually a little to the side, and eclipses are
    // rare. A moon that's up (bright when full) lightens the night below.
    const moon = moonState({ day: dispDay, minuteOfDay: spent, cx: sunCentre.x, cy: sunCentre.y, R: dialR })
    // NIGHT INK — after dark, the READABLE layer (the header text, the whole dial)
    // flips to a light ink so it stays legible over the blackened world. Not an
    // invert: bands, glyphs and the rest keep their colours. Blends in over the
    // first stretch of the sun's descent (continuous with dusk), and is a no-op on
    // the dark theme, whose ink is already light.
    const themeInk = ink // the untouched theme ink (the sky wheel's figures keep it)
    // ONE INK, EVERY HOUR (2026-08-31): the pair used to flip with the sun —
    // bright ink and black fog after dark, theme colours by day — and the
    // whole UI changed clothes twice a day (on the light theme the clock was
    // least legible exactly at noon, and the unknown went paper). PINNED to
    // the night side now: the fog stays black in daylight, the clock and
    // every reading keep the bright ink, and only the WORLD's tiles wear the
    // day. (nightPair still exists for the setup stage's own dial.)
    const { ink: nightInk, surface: nightSurface } = nightPair(ink, surface, -1, true)
    fogCoat(ctx, L, nightSurface)
    // THE SKILL WHEEL (positions) — shared math (clock.js), so the night sky (menu
    // closed) and the menu's ring (open) can't drift, and the styles test dial runs
    // the exact same geometry. The whole wheel rotates once a year, pushed up ~1 tile.
    // THE CLOSE RUNS ON RAW TIME (2026-08-10): focus01 rides a quart ease-OUT,
    // which sprints at the start — every close beat keyed to it was a blink
    // followed by a long crawl. One shared linear clock for the return, eased
    // gently where it's used: the centre's motion+fade first (foreground),
    // then ring, fan and player all fading in together from 0.55.
    const closeRaw =
      focusTgt === 0 ? (focusVal !== focusTgt ? Math.min(1, (performance.now() - focusT0) / FOCUS_MS) : 1) : 0
    const ringIn01 = easeInOut(Math.max(0, Math.min(1, (closeRaw - 0.42) / 0.58))) // on the fade's heels — no dead air
    // …and the OPEN too (2026-08-10): its beats were still keyed to the eased
    // value, whose sprint burned the wind-up in ~50ms — nothing read. Raw
    // clock, per-beat easing, exactly like the close.
    const openRaw = focusTgt === 1 ? Math.min(1, (performance.now() - focusT0) / FOCUS_MS) : 0
    const ringOut01 = easeInOut(Math.min(1, openRaw / 0.4)) // the resting glyphs' exit
    // fully closed → the sky (not the menu ring) draws, so stop easing: clear the busy
    // flag (or the loop would spin with drawSkills no longer running) and re-arm the snap
    syncLevels(performance.now(), ui, menuOpen01)
    if (!ui.menu && menuOpen01 <= 0.001 && !levelsShown()) (skillRotInit = false), (skillRotBusy = false), (menuAnts = false)
    syncSeen()
    if (!ui.menu && menuOpen01 <= 0.001) for (const k in skillFadeT0) delete skillFadeT0[k] // a fade cut short replays next open
    // the world changes between menu sessions, so drop the backdrop caches whenever the
    // menu isn't up — the next open rebuilds them from the current world (rounded-camera
    // keys could otherwise collide across sessions and show a stale backdrop)
    if (!ui.menu) (menuBlurStamp = ""), (menuTile = null)
    // …and the roaming cup parks: this is the reset that actually RUNS when
    // the menu is down (the foreground's else never did — it's only called
    // with the menu up; a stale tile sent the cup sprinting in from afar)

    // a skill's position, morphed between the SKY teardrop (open 0) and the MENU circle
    // (open 1): the radius goes from the teardrop out to `ring`, at the
    // wheel's seasonal angle. `roll` turns it back toward the skill's day-one
    // place (skill i at i·30°) — one shared delta, shortest way round.
    const skillPos = (i, open, ring = menuR, roll = 0) => {
      const t = skillWheelPos(i, { day: dispDay, cx: sunCentre.x, cy: sunCentre.y, R: sunDialR, lift: uiSize * 1.3, sink: uiSize * 1.2, spout: 12 })
      const home = i * (Math.PI / 6)
      let d = home - t.th
      d = ((((d + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI
      const a = t.th + d * roll
      const ux = Math.sin(a)
      const uy = -Math.cos(a)
      const tearRad = sunDialR + t.height
      const rad = tearRad + (ring - tearRad) * open
      return { x: sunCentre.x + ux * rad, y: sunCentre.y + uy * rad, th: a, ux, uy }
    }
    const skillWheel = i => skillPos(i, menuOpen01) // the menu ring, eased between the sky teardrop and the circle

    // A SKILL'S LEVEL as a bare figure — 3.42 is level 3, 42% into the next; at
    // the cap there is no fraction left and it stands as the bare level
    const skillFigure = (pct, level) => (pct == null ? String(level) : `${level}.${String(pct).padStart(2, "0")}`)
    // …and the ONE ROW a skill is named by: the ring's hover label and the tag a
    // category wears top left are the same boxes, built here once
    const skillRow = s => {
      const prog = sim.skillProgress(s)
      const pct = prog.level >= SKILL_CAP ? null : Math.round(((prog.filled + prog.partial) / prog.sides) * 100)
      return { cells: [{ text: s }, { text: skillFigure(pct, prog.level) }] }
    }
    // THE TOP-RIGHT SEAT: the corner buttons' spot mirrored up — halfway from the
    // dial's rim to the window's top-right corner. A category's glyph rests here.
    const topSeat = () => {
      const dx = L.w - sunCentre.x
      const dy = -sunCentre.y
      const d = Math.hypot(dx, dy) || 1
      const at = (sunDialR + d) / 2
      return { x: sunCentre.x + (dx / d) * at, y: sunCentre.y + (dy / d) * at }
    }
    // THE SKILL'S TAG: clicking a glyph, its hover label goes to the top left,
    // under your name, a margin off the bar, the way setup's label goes to the
    // title — its lines retreat into the box, then the box wipes out where it
    // stands while the same row wipes in at the corner, the edge travelling the
    // same way. Backing out, the tag wipes back out the way it came in. (No
    // label at the click: only the wiping in, from the top.)
    function drawSkillTag() {
      if (!focusSkill) return
      const since = performance.now() - focusT0
      if (focusTgt === 0 && since >= ESCAPE_MS) return
      const frozen = skillTag
      const fH = frozen ? frozen.hs.reduce((a, b) => a + b, 0) : 0
      const fW = frozen ? Math.max(...frozen.widths) : 0
      const edgeDown = frozen ? frozen.pointer.y < frozen.top + fH / 2 : true // the lines' side — the wipe sets off from it
      const lay = labelPanel(ctx, [skillRow(focusSkill)], { left: meLeft, top: logsTop + CHROME_M })
      const wiped = (l, w, h, seen, fromTop) => {
        if (seen <= 0.5) return
        ctx.save()
        ctx.beginPath()
        ctx.rect(l.left - 2, fromTop ? l.top - 2 : l.top + h - seen, w + 4, seen + 2)
        ctx.clip()
        labelBox(ctx, l, themeInk)
        ctx.restore()
      }
      if (focusTgt === 0) {
        // backing out: the edge runs back the way it came, eating the tag
        wiped(lay, lay.w, lay.h, lay.h * (1 - EASE.out(since / ESCAPE_MS)), edgeDown)
        return
      }
      if (frozen && since < RETREAT_MS) {
        // each line drawn from a point sliding along it into the box
        const r = EASE.io(since / RETREAT_MS)
        ctx.save()
        ctx.setLineDash([])
        ctx.strokeStyle = theme("--surface", "#111")
        ctx.globalAlpha = 1
        ctx.lineWidth = 1
        ctx.lineCap = "round"
        ctx.beginPath()
        for (const [b, p] of fanSegments(frozen)) {
          ctx.moveTo(mix(p.x, b[0], r), mix(p.y, b[1], r))
          ctx.lineTo(b[0], b[1])
        }
        ctx.stroke()
        ctx.restore()
        labelBox(ctx, frozen, themeInk)
        return
      }
      const e = EASE.out(Math.min(1, Math.max(0, since - (frozen ? RETREAT_MS : 0)) / ESCAPE_MS))
      if (frozen && e < 1) wiped(frozen, fW, fH, fH * (1 - e), !edgeDown) // …what is still there: the far part, the edge eating toward it
      if (e >= 1) labelBox(ctx, lay, themeInk)
      else wiped(lay, lay.w, lay.h, lay.h * e, edgeDown)
    }
    // THE WAY BACK: under the title, a margin off the bar, the skill's WORD icon
    // (its main one where it has no word yet), as wide as the title's box —
    // inside a category, clicking it steps back out to the ring. Fades with the
    // focus; clickable once settled in.
    function drawBack() {
      backRect = null
      if (!focusSkill || focus01 <= 0.002 || !titleCellRect) return
      const w = titleCellRect.w
      const s = w / Math.sqrt(3) // the icon's hex radius: a pointy hex this wide
      const rect = { left: titleCellRect.left, top: logsTop + CHROME_M, w, h: s * 2 }
      drawIcon(ctx, SKILL_ICON[focusSkill], rect.left + w / 2, rect.top + s, s / 0.9, nightInk, 0.95 * focus01, "word")
      if (focusTgt === 1 && focus01 > 0.5) backRect = rect
    }
    // the hovered skill's reference label (name · level), riding the cursor
    // INWARD. Pulled out so it can draw ON TOP of the ring in every path.
    function drawSkillLabel() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
      if (!ui.menu || !ui.skillHover || !ui.pointer) return
      // the focused skill wears its tag top left — a hover label would only repeat it
      if (ui.skillHover.kind === "info" && ui.skillHover.skill === ui.menu.skill) return
      const s = ui.skillHover.skill
      const prog = sim.skillProgress(s)
      let lines
      if (ui.skillHover.kind === "action") {
        // the EXCHANGE readout: YOUR level + progress sit LEFT of the title, the
        // FIGURE's mirror it on the RIGHT — and the higher level wears the dark
        // (inverted) box, the difference marked right where you act on it
        const bc2 = sim.boardHexOf(v.player)
        const faced2 = bc2 && sim.npcAt(bc2)
        const npc2 = faced2 && eq(faced2.pos, v.player) ? faced2 : null
        const tp = npc2 ? sim.npcProgress(npc2, s) : null
        // THE EXCHANGE, AS ONE SENTENCE (2026-08-10): the skill names itself on
        // top, and the row below reads the verb, YOUR level.percent, an arrow,
        // and THEIRS — so the trade's direction and both sides are one line.
        //   travel
        //   learn 3.42 → 7.10
        const dot = p => `${p.level}.${String(Math.min(99, Math.round(((p.filled + p.partial) / p.sides) * 100))).padStart(2, "0")}`
        const mine = prog.level >= SKILL_CAP ? `${prog.level} max` : dot(prog)
        const theirs = tp ? (tp.level >= SKILL_CAP ? `${tp.level} max` : dot(tp)) : null
        const learn = ui.skillHover.action !== "teach"
        // YOU FIRST, ALWAYS, and the sign says which way the edge moves: + when
        // you take one, − when you give one (2026-08-28 — they were arrows)
        const row = theirs ? [{ text: mine }, { text: learn ? "+" : "−", alpha: 0.6 }, { text: theirs }] : [{ text: mine }]
        // (the "empty shape — gives up the level" warning left 2026-08-10 —
        //  the two levels already say what the trade costs)
        lines = [{ cells: [{ text: learn ? "learn" : "teach", alpha: 0.6 }, { text: s }] }, { cells: row }]
      } else {
        // THE ROW THE TAG WEARS: pointing at a glyph on the ring reads exactly as
        // standing inside its category does — the same boxes the click carries
        // to the top left
        lines = [skillRow(s)]
        // …and THE DREAM GLYPH IS THE SLEEP BUTTON (2026-09-18): the row under
        // says the click lies you down, or why it can't, in a few words
        if (s === "dream" && ui.sleepBtn?.can) lines.push({ text: "go to sleep", alpha: 0.6 })
        else if (s === "dream" && ui.sleepBtn && ui.sleepBtn.why) lines.push({ text: ui.sleepBtn.why, alpha: 0.6 })
      }
      const lay = labelLayout(ctx, L, ui.pointer, lines, size)
      labelFan(ctx, lay)
      labelBox(ctx, lay, ink)
      if (ui.skillHover.kind === "info") skillHoverLay = { skill: s, lay } // …what a click on it freezes
    }

    // THE KITCHEN (2026-09-17) — the cook category, in THE STASH'S OWN BOXES: no
    // hexagons and no hex grid here. Round the ring, where the twelve skills
    // stood, every raw food you carry has its seat — its box exactly as the pack
    // wears it, and under it a − and a + either side of `in the pot / on your
    // back`. In the middle, under the fire, THE POT: a row a meal, the boxes that
    // go into it and the name it comes out under (a box clicked goes back to the
    // pack), then the COOK button. And under the category's corner the readout,
    // a column a meal — minutes, keeping, calories, proteins. LIVE layer — it
    // follows every click at once — so it leans on module-scope helpers and the
    // frame's early consts only.
    function drawKitchen() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
      kitchenLayout = []
      const K = ui.menu?.kitchen
      if (!K || focus01 <= 0.002) return
      const A = focus01 // in on the category's own ease
      const live = A > 0.5 && !ui.pending // nothing to click while it arrives, nor while the pot is on
      const red = "#c0433a"
      // ONE ROW OF BOXES centred on cx. A cell with a `hit` is a button — it inverts
      // under the pointer and joins the hit list; `whole` makes the row ONE button.
      const row = (cells, cx, top, whole = null) => {
        const line = { cells }
        const m = labelMeasure(ctx, [line])
        const left = cx - m.boxW / 2
        const rects = []
        let x = left
        cells.forEach((c, j) => {
          const rect = { left: x, top, w: m.cellW[0][j], h: m.hs[0] }
          rects.push(rect)
          x += rect.w
          if (!c.hit || !live) return
          if (ui.pointer && inRect(ui.pointer, rect)) c.invert = true
          kitchenLayout.push({ ...c.hit, ...rect })
        })
        if (whole && live) {
          const rect = { left, top, w: m.boxW, h: m.boxH }
          if (ui.pointer && inRect(ui.pointer, rect)) for (const c of cells) c.invert = true
          kitchenLayout.push({ ...whole, ...rect })
        }
        panel(ctx, [line], { left, top, alpha: A }, ink)
        return { h: m.boxH, rects }
      }
      // THE SEATS: as many tangent circles as raw foods, packed inside the clock —
      // the skills' own rule — and a kind always on the same one, from noon round
      const n = KITCHEN_SEATS.length
      const sN = Math.sin(Math.PI / n)
      const seatR = sunDialR - (sunDialR * sN) / (1 + sN)
      let pointed = null // the seat whose box is under the pointer → its facts ride the cursor
      for (const seat of K.seats) {
        const i = KITCHEN_SEATS.indexOf(seat.k)
        if (i < 0) continue
        const a = (i / n) * Math.PI * 2
        const x = sunCentre.x + Math.sin(a) * seatR
        const y = sunCentre.y - Math.cos(a) * seatR
        const top = y - 33 // a big box over a regular row: 44 + 22, centred on the seat
        const box = row([{ ...faceCell(seat.k), big: true }], x, top)
        if (ui.pointer && inRect(ui.pointer, box.rects[0])) pointed = seat
        row(
          [
            { text: "−", minW: 14, alpha: seat.canRemove ? 1 : 0.3, hit: seat.canRemove ? { k: seat.k, op: "remove" } : null },
            { text: `${seat.inPot}/${seat.have}`, alpha: seat.inPot ? 1 : 0.6 },
            { text: "+", minW: 14, alpha: seat.canAdd ? 1 : 0.3, hit: seat.canAdd ? { k: seat.k, op: "add" } : null }
          ],
          x,
          top + box.h
        )
      }
      // THE POT, under the fire: a row a meal — serving j is every kind the pot
      // holds at least j of — so what a further unit does is there to be seen
      if (K.plan) {
        const inPot = Object.fromEntries(K.seats.map(s => [s.k, s.inPot]))
        const servings = []
        for (let j = 1; j <= K.plan.servings; j++) servings.push(K.plan.kinds.filter(k => inPot[k] >= j))
        // BIG boxes, the stash's size, while they fit between the fire and the
        // ring's lowest seats — a fuller pot drops to the small ones
        let top = sunCentre.y + size + 10
        const room = sunCentre.y + seatR - 33 - 8 - top
        const bandsOf = kinds => Math.ceil((kinds.length + 1) / 8) // boxes wrap at eight to a line, the name with the last
        const need = servings.reduce((h, kinds) => h + bandsOf(kinds) * 44, 0) + 10 + 44 + (K.plan.why ? 22 : 0)
        const big = K.plan.kinds.length <= 6 && need <= room
        for (const kinds of servings) {
          const cells = [
            ...kinds.map(k => ({ ...faceCell(k), big, tight: !big, hit: { k, op: "remove" } })),
            { ...itemCell(dishOf(kinds)), tight: !big, alpha: 0.6 }
          ]
          for (let c = 0; c < cells.length; c += 8) top += row(cells.slice(c, c + 8), sunCentre.x, top).h
        }
        top += 10
        const off = !!K.cook?.disabled
        top += row(
          [
            { text: "cook", big: true, alpha: off ? 0.4 : 1 },
            { text: `${Math.ceil(K.plan.cost)}m`, big: true, alpha: off ? 0.25 : 0.6 }
          ],
          sunCentre.x,
          top,
          off ? null : { op: "cook" }
        ).h
        if (K.plan.why) row([{ text: K.plan.why, color: red }], sunCentre.x, top)
      }
      // THE READOUT, under the category's glyph at the top-right seat: a COLUMN a
      // meal under the face the pack will show it by
      const lines = []
      if (!K.hearth) lines.push({ text: "only at a cooking fire", color: red })
      else {
        if (K.plan) {
          const meals = K.plan.meals
          const faces = meals.map(m => iconOf(m.k)) // a meal's icon heads its column, before its tag, where it has one
          const rows = [
            ["meal", ...meals.map(m => `${tagOf(m.k)} x${m.n}`)],
            ["time", ...meals.map(m => `+${m.food}m`)],
            ["keeps", ...meals.map(m => spanOf(m.shelf))],
            ["kcal", ...meals.map(m => String(m.kcal))],
            ["protein", ...meals.map(m => `${m.protein}g`)]
          ]
          // the columns line up: every cell as wide as the widest in its column,
          // a head's icon counted with what it says
          ctx.font = lineFont({})
          const faceAt = (r, c) => (r === rows[0] && c && faces[c - 1] ? { icon: faces[c - 1], tight: true } : {})
          const colW = rows[0].map((_, c) => Math.max(...rows.map(r => ctx.measureText(r[c]).width + iconRoomOf({ ...faceAt(r, c), text: r[c] }))))
          for (const r of rows) lines.push({ cells: r.map((text, c) => ({ text, ...faceAt(r, c), minW: colW[c] - iconRoomOf({ ...faceAt(r, c), text }), alpha: c ? 1 : 0.6 })) })
          // …and the fuel, only the cook the fire wants some (RULES 57)
          const noFuel = !K.plan.fuelKind // none of the fuels at hand
          lines.push({
            cells: [
              { text: "cook", alpha: 0.6 },
              { text: `${Math.ceil(K.plan.cost)}m` },
              ...(K.plan.burn
                ? [
                    { text: K.plan.fuelKind || "fuel", alpha: 0.6, color: noFuel ? red : null },
                    { text: `x${K.plan.burn}`, color: noFuel ? red : null }
                  ]
                : [])
            ]
          })
        }
        // the foods and the seasonings each against the level on their own (RULES 108) — the seasonings once you have one
        const seasons = K.seats.filter(s => RESOURCES[s.k]?.seasoning)
        const seasoned = seasons.filter(s => s.inPot).length
        lines.push({
          cells: [
            { text: "kinds", alpha: 0.6 },
            { text: `${K.plan ? K.plan.kinds.length - seasoned : 0}/${K.level}` },
            ...(seasons.length ? [{ text: "seasoning", alpha: 0.6 }, { text: `${seasoned}/${K.level}` }] : []),
            { text: "each", alpha: 0.6 },
            { text: `≤${COOK_SERVINGS}` },
            { text: "sticks", alpha: 0.6 }, // the cooks the last fuel still has in it
            { text: `x${K.fuel}` }
          ]
        })
      }
      const seat = topSeat()
      const readW = labelMeasure(ctx, lines).boxW
      const readLeft = Math.max(CHROME_M, Math.min(L.w - CHROME_M - readW, seat.x - readW / 2)) // centred under it, kept on screen
      panel(ctx, lines, { left: readLeft, top: seat.y + size / 0.9 + CHROME_M, alpha: A, alignRight: true }, themeInk)
      // …and a seat's box under the pointer says what it is, as a box in the pack does
      if (pointed && live) {
        const d = defOf(dishOf([pointed.k])) // what it is worth COOKED — this is the kitchen
        itemLabel(
          ctx,
          L,
          ui.pointer,
          [
            { cells: [{ text: pointed.k }, { text: `x${pointed.have}`, alpha: 0.6 }] },
            { cells: [{ text: "time", alpha: 0.6 }, { text: `+${d.food}m` }] },
            { cells: [{ text: "keeps", alpha: 0.6 }, { text: spanOf(d.shelf) }] },
            { cells: [{ text: "kcal", alpha: 0.6 }, { text: String(d.kcal) }] },
            { cells: [{ text: "protein", alpha: 0.6 }, { text: `${d.protein}g` }] }
          ],
          size,
          pointed.k,
          ink
        )
      }
      ctx.globalAlpha = 1
      ctx.textAlign = "left"
      ctx.textBaseline = "middle"
    }

    // THE TIMELINE (craft, build) — what the category makes, a COLUMN a level,
    // the columns spread evenly round the CLOCK, the first at 12 o'clock (two sit
    // top and bottom, three four hours apart … twelve an hour apart): the level
    // stands as a big bare number just inside the dial where a clock writes its
    // hours, and its things hang inward from it, toward the empty middle, by
    // their full names — every box as wide as the column's widest. The number
    // opens and closes its column; pointing at a closed one, its names ride the
    // cursor. What can't be made now is faded; the next level is hollow, dashed
    // borders only, its number faint; the box under the pointer inverts, and
    // what it takes goes green here as it does in the corners (its bill rides
    // the cursor — the focus label). LIVE layer, like the kitchen: module-scope
    // helpers and the frame's early consts only.
    function drawTimeline() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
      timelineLayout = []
      timelineNums = []
      timelineNumHover = null
      const T = ui.menu?.timeline
      if (!T || !T.columns.length || focus01 <= 0.002) return
      const A = focus01
      const live = A > 0.5 && !ui.pending
      const wants = menuNodeById(ui.menu.focusId)?.needs || null
      const cx = sunCentre.x
      const cy = sunCentre.y
      const NUM_FONT = gameFont(48, 600)
      const NUM_H = 36 // the number's ink height at that size
      const rNum = dialR - LAP_GAP - 2 * dialHU(size) - NUM_H // inside the afternoon lap, where the hours go
      T.columns.forEach((c, i) => {
        const a = (i / T.columns.length) * Math.PI * 2 // 0 = 12 o'clock, clockwise
        const ux = Math.sin(a)
        const uy = -Math.cos(a)
        const num = String(c.level)
        ctx.font = NUM_FONT
        const numW = ctx.measureText(num).width
        ctx.globalAlpha = A * (c.next ? 0.4 : 1)
        ctx.fillStyle = "#fff"
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText(num, cx + ux * rNum, cy + uy * rNum)
        const numRect = { level: c.level, left: cx + ux * rNum - numW / 2, top: cy + uy * rNum - NUM_H / 2, w: numW, h: NUM_H }
        if (live) {
          timelineNums.push(numRect)
          if (c.closed && ui.pointer && inRect(ui.pointer, numRect)) timelineNumHover = c
        }
        if (c.closed) return
        // the column's outer edge clears the number by three margins, on the same ray
        const rEdge = rNum - (Math.abs(ux) * numW + Math.abs(uy) * NUM_H) / 2 - CHROME_M * 3
        ctx.font = lineFont({})
        // a thing's box: its icon before its name (itemCell), and the column's
        // boxes all as wide as the widest, the icon counted with the name
        const wide = Math.max(...c.items.map(n => iconRoomOf(itemCell(n.k)) + ctx.measureText(n.label).width))
        const lines = c.items.map(n => {
          const box = { ...itemCell(n.k), text: n.label }
          const minW = wide - iconRoomOf(box)
          const pointed = n.id === ui.menu.focusId
          const want = wants?.[n.k] > 0
          if (c.next) return { ...box, minW, dashed: true, thin: true, color: want ? NEED_GREEN : surface, alpha: pointed || want ? 1 : 0.55 }
          if (want) return { ...box, minW, fill: NEED_GREEN, color: surface }
          return { ...box, minW, invert: pointed, ...(n.disabled ? { alpha: 0.4 } : {}) }
        })
        const m = labelMeasure(ctx, lines)
        const reach = rEdge - (Math.abs(ux) * m.boxW + Math.abs(uy) * m.boxH) / 2
        const lay = panel(ctx, lines, { left: cx + ux * reach - m.boxW / 2, top: cy + uy * reach - m.boxH / 2, alpha: A }, ink)
        if (live) c.items.forEach((n, j) => timelineLayout.push({ id: n.id, left: lay.left, top: lay.top + lay.ys[j], w: lay.widths[j], h: lay.hs[j] }))
      })
      ctx.globalAlpha = 1
      ctx.textAlign = "left"
      ctx.textBaseline = "middle"
    }

    // THE SCOUT'S LISTS — what you have found, under the category's title, top
    // left. Leftmost THE ELEVATIONS: a row a height found, and how many tiles
    // stand at it. Beside them THE KINDS: the total, then a row a kind. Read,
    // not pressed. LIVE layer, like the timeline: module-scope helpers and the
    // frame's early consts only.
    function drawScoutLists() {
      if (ui.menu?.skill !== "scout" || focus01 <= 0.002) return
      const A = focus01
      const T = scoutTally()
      const top = logsTop + CHROME_M + lineHOf({}) + CHROME_M // under the skill's label (drawSkillTag)
      const pad = padOf({})
      ctx.font = lineFont({})
      const textW = ts => Math.max(0, ...ts.map(t => ctx.measureText(t).width))
      // ONE LIST at `left`: [name][n] rows, every cell as wide as the widest in
      // its column, under a head that stands inverted — and spans both columns
      // where it has no figure
      // A row may wear an ICON before its name: the name column is as wide as its
      // widest row, icon and all, and once one row has an icon they all stand as tall.
      const list = (left, head, rows) => {
        const w1 = textW([...rows.map(r => r.n), ...(head.n != null ? [head.n] : [])])
        const room = r => iconRoomOf({ icon: r.icon, text: r.name })
        const tall = rows.some(r => r.icon)
        const w0 = Math.max(0, ...rows.map(r => room(r) + ctx.measureText(r.name).width), ctx.measureText(head.name).width - (head.n != null ? 0 : w1 + pad * 2))
        const lines = [
          head.n != null
            ? { cells: [{ text: head.name, minW: w0, invert: true }, { text: head.n, minW: w1, invert: true }] }
            : { cells: [{ text: head.name, minW: w0 + w1 + pad * 2, invert: true }] },
          ...rows.map(r => ({ cells: [{ ...(r.icon ? { icon: r.icon } : {}), text: r.name, minW: w0 - room(r), tall }, { text: r.n, minW: w1 }] }))
        ]
        return rectOf(panel(ctx, lines, { left, top, alpha: A }, ink))
      }
      let left = meLeft // under the skill's label, flush with it
      if (T.heights.length) {
        const rect = list(left, { name: "elevation" }, T.heights.map(h => ({ name: h.hk, n: String(h.n) })))
        left = rect.left + rect.w + CHROME_M
      }
      const found = T.rows.reduce((n, r) => n + r.n, 0)
      list(left, { name: "found", n: String(found) }, T.rows.map(r => ({ name: r.k, n: String(r.n), icon: landIconOf(r.k) })))
      ctx.globalAlpha = 1
      ctx.textAlign = "left"
      ctx.textBaseline = "middle"
    }

    // LORE'S JOURNAL — every first the voice wrote, newest first, under the
    // category's title, top left: a column of names, every box as wide as the
    // widest. Each is a button: it opens its entry in the voice's box, bottom
    // centre, and stands inverted while it's there, as it does under the
    // pointer. The wheel steps through it a name at a time (grid.js); what
    // won't fit above the bottom waits for it. LIVE layer, like the timeline:
    // module-scope helpers and the frame's early consts only.
    function drawJournal() {
      journalLayout = []
      const J = ui.menu?.journal
      if (!J || focus01 <= 0.002) return
      const A = focus01
      const live = A > 0.5 && !ui.pending
      const top = logsTop + CHROME_M + lineHOf({}) + CHROME_M // under the skill's label (drawSkillTag), flush with it
      if (!J.entries.length) {
        panel(ctx, [{ text: "nothing yet", alpha: 0.55 }], { left: meLeft, top, alpha: A }, ink)
        return
      }
      const fits = Math.max(1, Math.floor((L.h - CHROME_M - top) / lineHOf({})))
      const shown = J.entries.slice(J.scroll, J.scroll + fits)
      ctx.font = lineFont({})
      const minW = Math.max(...shown.map(e => ctx.measureText(e.head).width))
      const lines = shown.map(e => ({ text: e.head, minW }))
      const m = labelMeasure(ctx, lines)
      shown.forEach((e, i) => {
        const rect = { left: meLeft, top: top + m.ys[i], w: m.widths[i], h: m.hs[i] }
        if (e.id === J.open || (live && !!ui.pointer && inRect(ui.pointer, rect))) lines[i].invert = true
        if (live) journalLayout.push({ id: e.id, ...rect })
      })
      panel(ctx, lines, { left: meLeft, top, alpha: A }, ink)
      ctx.globalAlpha = 1
      ctx.textAlign = "left"
      ctx.textBaseline = "middle"
    }

    // the menu's LIVE layer — everything that must track state instantly (and sit
    // ABOVE the ring): the ring itself, the focused badge's label, the hovered
    // skill's reference, the stats card, the logs strip, our cursor dot. Drawn
    // AFTER the static-scene capture on both the full and the cached path, so a
    // click (logs, camera toggle) or a pointer twitch never shows a stale frame.
    // find a node in the menu SPEC by id (folders' children included) — shared by
    // the foreground's focus label and the clock's cost preview, so both always
    // read the node's LIVE state
    function menuNodeById(id) {
      if (id == null || !ui.menu) return null
      if (ui.menu.kitchen?.cook?.id === id) return ui.menu.kitchen.cook // the kitchen's COOK button: a node the fan doesn't draw
      for (const c of ui.menu.timeline?.columns || []) for (const n of c.items) if (n.id === id) return n // …and the timeline's boxes
      for (const n of [...(ui.menu.self || []), ...(ui.menu.them || [])]) {
        if (n.id === id) return n
        for (const k of n.children || []) if (k.id === id) return k
      }
      return null
    }

    function drawMenuForeground() {
      // THE BAR'S LISTS GO DOWN FIRST — under the ring, not over it. They live in
      // the live layer because the static scene behind is cached and they change
      // as you point at them; but the menu is the thing you're using, so where
      // the two meet the menu wins.
      // THE BAR'S LISTS RIDE THE CHROME LAYER (2026-08-28): they used to draw
      // inline, before the ring, so the skills sat on top of them. The layer
      // flushes after the frame body, so now the boxes you opened are above
      // the ring — which is right: they're the thing you're reading.
      onLayer("chrome", () => {
        drawLogs(logsLeft, logsTop, logsRows) // hangs off the bar the static scene already drew
        drawHelpers(helpersLeft, helpersTop) // …and so does the title's own list
        drawDays(daysLeft, daysTop) // …and the played days' column
        drawMe(meLeft, meTop) // …and who you are, under your name
        drawAngles(anglesLeft, anglesTop) // …and the games, under the angle
      })
      focusSpin = false
      const tRing = perfNow()
      drawSkills()
      perfAdd("ring", tRing)
      drawKitchen()
      drawTimeline()
      drawScoutLists()
      drawJournal()
      // THE PLAYER IN THE MENU is the map's own figure, drawn with the scene
      // under this layer (see the menu's tile). Only ITS EYE is live here: half
      // the head's radius is its CEILING, not its perch — it follows the cursor
      // right in, so a pointer at the middle meets it there and they merge, the
      // same as out in the world. (Module-scope drawers only: this runs on the
      // cached-menu fast path, early in the frame.)
      if (ui.menu) {
        const head3 = fig.head
        if (ui.pointer) {
          const rPin = tokR * 0.5
          const dx = ui.pointer.x - head3.x
          const dy = ui.pointer.y - head3.y
          const d = Math.hypot(dx, dy) || 1
          const k = Math.min(1, rPin / d) // inside the ceiling nothing binds → it lands on the cursor
          const ex = head3.x + dx * k
          const ey = head3.y + dy * k
          ctx.globalAlpha = 1
          ctx.beginPath()
          ctx.arc(ex, ey, 3 * eyeK, 0, Math.PI * 2)
          ctx.fillStyle = ink
          ctx.fill()
          ctx.lineWidth = 1.5 * eyeK
          ctx.strokeStyle = surface
          ctx.stroke()
        }
      }
      // THE FACED FIGURE, SEATED WITH YOU: standing on a figure's tile, it sits
      // cross-legged at the tile's dead centre (lib/figure.js) while you stand
      // in your wedge. Live layer: the world pass behind is cached. ONE element
      // across the open: shut, the head alone sits where the map's own stack
      // draws its token (a third of the tile, the token's weight — anything
      // else snapped the moment the menu took over); opening, the body grows
      // in under it with the menu and the whole figure's middle slides onto
      // the centre, the head riding up to make room.
      if (ui.menu && !ui.menu.skill) {
        const bhF = sim.boardHexOf(v.player)
        const npcF = bhF && sim.npcAt(bhF)
        if (npcF && eq(npcF.pos, v.player)) {
          const hubF = hexToPixel(L, v.player[0], v.player[1], size)
          const rFig = (mix(uiSize * mapZoom, uiSize, menuOpen01) * (2 / 3)) / 2
          const WF = mix(mapZoom, MENU_LINE, menuOpen01) * playerWeight(uiSize) // the player's own menu weight
          const jF = figureJoints(POSES.sit, SKELETON, rFig)
          drawJointedFigure(ctx, hubF.x, hubF.y - jF.mid * menuOpen01, rFig, ink, surface, WF, POSES.sit, SKELETON, 1, menuOpen01)
        }
      }

      // (THE FOCUSED SKILL lives in the ring itself now, 2026-08-30: it is the
      //  SAME element as its ring glyph — one draw path in drawSkills, the
      //  shape's centre/radius/spin and the glyph's size modulated by focus01 —
      //  so the open and the close cannot seam. The block that lived here drew
      //  a SECOND copy of the glyph and shape over the ring's, and every
      //  handoff between the two jumped: position, rotation, alpha. One
      //  element, no handoff, nothing to align.)
      // the focused badge's label — looked up from the SPEC (not the layout pass),
      // so it works on cached frames too and always carries the node's LIVE text
      const focusNode = menuNodeById(ui.menu.focusId)
      skillHoverLay = null
      // a node may carry LINES of its own (what it takes, what it costs, why
      // it's greyed) — otherwise its label is the whole story. An INWARD node
      // (a timeline box) leans its label toward the middle, as a corner box does.
      // …and over an inward node's label stands its thing's icon (itemLabel).
      if (focusNode && (focusNode.lines || focusNode.label) && ui.pointer) {
        const lines = focusNode.lines || [{ text: focusNode.label }]
        if (focusNode.inward) itemLabel(ctx, L, ui.pointer, lines, uiSize, focusNode.k, ink)
        else cursorLabel(ctx, L, ui.pointer, lines, uiSize, { outward: true, stroke: ink, keepClear: playerClear() })
      } else drawSkillLabel()
      // (the standing top-right card left 2026-08-10 — its facts ride a HOVER
      //  on the bottom-right place name now, mirroring the user's own corner)
      drawSideViews() // the pack chips + the corner rows
      onLayer("labels", () => {
        drawItemLabel()
        drawGroundLabel()
        drawMakeLabel()
        drawSleepLabel()
        drawTimelineNumLabel()
      })
      onLayer("cursor", drawCursorDot)
    }

    // the hovered PACK ITEM's label: what the thing on your back IS — what it
    // weighs, when it spoils, what it's worth eaten, what a tool of it serves.
    // Not where it came from and not what it feeds into (2026-09-13): the label
    // describes the thing, it doesn't plan your day — the making is the craft
    // menu's business and the land's is the ground row's.
    // A BOX IS A KIND and carries how many; the label speaks about ONE of it —
    // no ×n (the box says it), and no running total of the pack.
    function drawItemLabel() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
      if (ui.rowMenu || ui.itemHover == null || !ui.pointer) return // a list is up: it IS the readout
      const hit = itemLayout.find(it => it.i === ui.itemHover)
      if (!hit) return
      const k = hit.k
      const d = sim.packDetail().find(x => x.k === k)
      if (!d) return
      const made = RECIPES[k]
      const res = made && !RESOURCES[k] ? null : defOf(k) // a resource, or a dish — which is written nowhere but in its own name (salted food is made, and food)
      const unit = res?.weight ?? made?.weight ?? 1
      // what one weighs rides the name's own row, the way the ground row carries
      // a take's minutes
      const lines = [{ cells: [{ text: mealName(k) }, { text: `${unit}g` }] }]
      // …and SPOILING is the only vocabulary: everything either spoils at a
      // time or never does, so there is nothing to work out from "keeps" (the
      // time is the kind's soonest)
      if (d.spoilsIn != null)
        lines.push({
          text: `spoils in ${spanOf(d.spoilsIn)}`,
          alpha: 0.9,
          small: true,
          color: d.spoilsIn <= 60 ? "#c0433a" : null
        })
      else if (res) lines.push({ text: "never spoils", alpha: 0.6, small: true })
      if (res?.food) lines.push({ text: `+${res.food}m eaten`, alpha: 0.9, small: true })
      if (made?.carry) lines.push({ text: `carries +${made.carry}`, alpha: 0.9, small: true })
      if (made?.keeps) lines.push({ text: `food keeps ×${made.keeps}`, alpha: 0.9, small: true })
      if (made?.tool) {
        // what the tool is FOR: the hunts it makes possible, or the take it eases;
        // the forage that can't be taken without it; the recipes worked with it
        const serves = Object.keys(RESOURCES).filter(r => RESOURCES[r].hunt === made.tool || RESOURCES[r].tool === made.tool)
        const quick = made.speed < 1 ? ` · ${Math.round((1 - made.speed) * 100)}% quicker` : ""
        if (serves.length) lines.push({ text: `${RESOURCES[serves[0]]?.hunt ? "hunts" : "eases"} ${serves.join(", ")}${quick}`, alpha: 0.9, small: true })
        const takes = Object.keys(RESOURCES).filter(r => RESOURCES[r].with?.includes(made.tool))
        if (takes.length) lines.push({ text: `gathers ${takes.join(", ")}`, alpha: 0.9, small: true })
        const works = Object.keys(RECIPES).filter(r => RECIPES[r].with?.includes(made.tool))
        if (works.length) lines.push({ text: `for ${works.join(", ")}`, alpha: 0.9, small: true })
      }
      itemLabel(ctx, L, ui.pointer, lines, size, k, ink)
    }

    // …and a box of the make rows, hovered: its time, what it gives eaten, and
    // — dimmed — why it can't be done
    function drawMakeLabel() {
      const size = uiSize
      if (ui.rowMenu || !ui.pointer) return
      const on = makeLayout.find(it => it.id && inRect(ui.pointer, { left: it.x, top: it.y, w: it.w, h: it.h }))
      const it = on && (ui.makes || []).flatMap(g => g.items).find(x => x.id === on.id)
      if (!it) return
      const lines = [{ cells: [{ text: it.label }, ...(it.cost > 0 ? [{ text: `${Math.ceil(it.cost)}m`, alpha: 0.6 }] : [])] }]
      if (it.food) lines.push({ text: `+${it.food}m eaten`, alpha: 0.9, small: true })
      if (it.disabled && it.why) lines.push({ text: it.why, alpha: 0.6, small: true })
      itemLabel(ctx, L, ui.pointer, lines, size, it.k, ink)
    }

    // …and the SLEEP box, hovered while it can't: why not
    function drawSleepLabel() {
      if (!sleepRect || !ui.pointer || !inRect(ui.pointer, sleepRect) || ui.sleepBtn?.can || !ui.sleepBtn?.why) return
      cursorLabel(ctx, L, ui.pointer, [{ text: "sleep" }, { text: ui.sleepBtn.why, alpha: 0.6, small: true }], uiSize, { outward: false, stroke: ink })
    }

    // …and a box of the ground, hovered: what lies there, and — when it won't
    // come up — why
    function drawGroundLabel() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
      if (ui.rowMenu || ui.groundHover == null || !ui.pointer) return // …the same
      const hit = groundLayout.find(g => g.i === ui.groundHover)
      if (!hit) return
      // what one weighs rides the name's row, as the pack's label carries it
      const unit = RESOURCES[hit.k]?.weight ?? RECIPES[hit.k]?.weight ?? 0
      const lines = [{ cells: [{ text: hit.k }, { text: `${unit}g` }] }]
      // the take's own rule: its weight must fit
      if (sim.loadOf() + unit > sim.carryCap()) lines.push({ text: "no space left", alpha: 0.6, small: true })
      itemLabel(ctx, L, ui.pointer, lines, size, hit.k, ink)
    }

    // …and a CLOSED LEVEL'S NAMES, pointing at its number on the timeline — faded
    // as its column would fade them
    function drawTimelineNumLabel() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
      const c = timelineNumHover
      if (!c || !ui.pointer || !ui.menu?.timeline) return
      const lines = c.items.map(n => ({ ...itemCell(n.k), text: n.label, ...(c.next ? { alpha: 0.55 } : n.disabled ? { alpha: 0.4 } : {}) }))
      cursorLabel(ctx, L, ui.pointer, lines, size, { outward: false, stroke: ink })
    }

    const drawCursorDot = () => cursorDot(ctx, ui.pointer, ink, surface)

    // ── the SIDE VIEWS (figure-view overhaul, 2026-07-24) ─────────────────
    // Lower-left, the PLAYER'S side: the pack made VISIBLE — one pointy hex chip
    // per item UNIT, its TAG as its face (tagOf: the item's initial, or the tag
    // its RESOURCES/RECIPES entry declares where that letter is already taken —
    // a fine tool wears its kind's capital). Food spoiling soon turns alarm red; the load
    // line rides above — and standing on a STASH, the buried units get a dashed
    // row of their own on top. Top-right, under the card: the LAND underfoot as
    // an actual tile copy, a bit bigger — or, standing with a FIGURE, its whole
    // board as a FLAT-TOP tile (a board IS the parent scale, the other parity)
    // holding the discovered interior, home-board-miniature style.



    // THE CORNERS RIDE THE LAYER STACK (2026-09-17). They drew straight into
    // the frame, and anything drawn there lands under EVERY queued layer — so the
    // corner buttons painted over a box's opened strip. Each piece now takes its
    // altitude by name: the rows are items (over the corner buttons, whose clicks
    // they already win), what a box opens is a menu right above them, and the
    // name's card is a hover readout. The layers flush in order, so the rows'
    // layout is always in place before the strip and the card are hung on it.
    function drawSideViews() {
      onLayer("items", drawCornerRows)
      onLayer("menus", drawRowMenu)
      onLayer("labels", drawPlaceCard)
    }
    function drawCornerRows() {
      // THE CORNERS STAND ON THEIR NAMES: bottom-right is WHERE YOU ARE — the
      // place's name, a button in the title bar's own idiom (inverts under the
      // pointer) onto the place's own facts — and bottom-left is WHAT YOU CAN
      // CARRY: the load against the allowance, by weight, which opens "drop
      // everything". Each corner's boxes stand in a column on its name.
      placeRect = null
      loadRect = null
      // A BOX WHOSE LIST IS OPEN STANDS INVERTED, exactly as a bar button does
      // while its own list is down — held, hovered and open are one look
      const openBox = (side, i) => ui.rowMenu?.side === side && ui.rowMenu.i === i
      // (a block stands as tall as the item boxes over it, and wears its `icon` where it has one; `big` is the big cell)
      const nameBlock = (side, title, take, held, icon = null, big = false) => {
        if (!title) return L.h - CHROME_M
        const anchor = side === "left" ? { left: CHROME_M } : { right: L.w - CHROME_M }
        // measured before it's drawn: a live block inverts under the pointer, and
        // the pointer can only be tested against a rect we already know
        const line = [{ cells: [{ ...(icon ? { icon } : {}), text: String(title), tall: true, ...(big ? { big: true } : {}) }] }]
        const m = labelMeasure(ctx, line)
        const rect = {
          left: side === "left" ? CHROME_M : L.w - CHROME_M - m.boxW,
          top: L.h - CHROME_M - m.boxH,
          w: m.boxW,
          h: m.boxH
        }
        line[0].cells[0].invert = held || (!!ui.pointer && inRect(ui.pointer, rect))
        panel(ctx, line, { ...anchor, bottom: L.h - CHROME_M }, ink)
        take(rect)
        return rect.top
      }
      // WHILE YOU WALK the tile's corner stands down — name, raft, what lies
      // there, what you can do there: it would be the tile you're leaving, and the one you're
      // headed for is only true once you arrive
      const moving = ui.pending?.type === "move"
      // …and THE PLACE, which is the MENU'S BUTTON: a click opens the menu, and
      // inside it the name stands BIG and the same click closes it. (The card
      // drops its own title — one name, one place on screen.)
      const rightTop = moving ? L.h - CHROME_M : nameBlock("right", ui.card?.title, r => (placeRect = r), false, landIconOf(ui.card?.land), !!ui.menu)
      // (the name's hover label draws AFTER both corner rows — see the end of the
      //  rows below — or the pack's boxes, drawn later, would sit on top of it)
      // …and THE BOAT under you, when you stand in one: a box on the name's own
      // line, left of it
      raftRect = null
      const rk = sim.riding()
      if (!moving && rk) {
        const lay = panel(ctx, [itemCell(rk)], { right: placeRect ? placeRect.left : L.w - CHROME_M, bottom: L.h - CHROME_M }, ink)
        raftRect = rectOf(lay)
      }
      // …and THE BUILDING standing on the tile (2026-11-27): a box on the same
      // line, left of the raft's (or the name's) — a garden says what it grows
      builtRect = null
      const here = sim.view().player
      const built = sim.workAt(here) || (sim.larders().some(l => eq(l, here)) ? { what: "larder" } : null)
      if (!moving && built) {
        const label = built.what === "garden plot" ? (built.plant ? `garden plot · ${built.plant}` : "garden plot · empty") : built.what
        const lay = panel(ctx, [{ ...itemCell(built.what), text: label }], { right: raftRect ? raftRect.left : placeRect ? placeRect.left : L.w - CHROME_M, bottom: L.h - CHROME_M }, ink)
        builtRect = rectOf(lay)
      }

      // ONE BOX PER KIND (itemCell): its icon, its full name and — more than one
      // of it — how many, every box as wide as what it holds
      // A BILL UNDER THE POINTER LIGHTS WHAT IT WOULD TAKE, in the order it would
      // take it — off the ground at your feet first, then off your back (a
      // craft, the pot and the raft alike) — and no more than
      // it needs: a box goes GREEN only when some of it would be spent. What is
      // still short stands as a RED dashed slot at the top of the pack, with how
      // many, and a take of the tile's lights when it is one of those.
      // …and so does a box of the make block under the pointer (read off the
      // layout the last frame drew: the block is laid out further down)
      const makeOn = (!moving && ui.pointer && makeLayout.find(it => inRect(ui.pointer, { left: it.x, top: it.y, w: it.w, h: it.h }))) || null
      const makeBill = (makeOn?.id && (ui.makes || []).flatMap(g => g.items).find(it => it.id === makeOn.id)) || null
      const bill = (ui.menu && menuNodeById(ui.menu.focusId)) || makeBill
      const pile = (!moving && sim.stashHere()) || []
      const offGround = {} // kind → units the bill would take off the ground
      const offPack = {} // …off your back
      const short = {} // …and still be missing
      if (bill?.needs) {
        const pack = sim.inventory()
        for (const [k, n] of Object.entries(bill.needs)) {
          // how much of it your back owes: the bill's own reading where it has one
          // (a craft's), else whatever the ground can't give (`atHand`), else all
          const owed = bill.offPack?.[k] ?? (bill.atHand ? Math.max(0, n - (pile.find(e => e.item === k)?.n || 0)) : n)
          const p = Math.min(owed, pack[k] || 0)
          if (n - owed > 0) offGround[k] = n - owed
          if (p) offPack[k] = p
          if (owed - p > 0) short[k] = owed - p
        }
      }
      // WHAT YOU WEAR (RULES 77) stands apart from what you carry: of each kind
      // the one that works, on a row of its own on the load, and the rest of its
      // kind in the pack with everything else. A bill spends what you carry
      // before what you wear.
      const wornKeys = new Set(sim.worn())
      const wornRow = [] // { k, need } — the row's boxes, indexed after the column's
      const cells = []
      const owners = [] // cell index → { k, n }: which kind it is and how many the box holds (hit-testing)
      for (const d of sim.packDetail()) {
        const on = wornKeys.has(d.k)
        const n = on ? d.n - 1 : d.n
        const spent = offPack[d.k] || 0
        if (on) wornRow.push({ k: d.k, need: spent > n })
        if (!n) continue
        // the kind's soonest to spoil shows in the ALARM colour; the hovered
        // box alone inverts (ink box, paper words)
        const need = spent > 0
        cells.push({
          ...itemCell(d.k, n),
          invert: ui.itemHover === cells.length || openBox("pack", cells.length),
          fill: need ? NEED_GREEN : null,
          color: need ? surface : d.spoilsIn != null && d.spoilsIn <= 60 ? "#c0433a" : null
        })
        owners.push({ k: d.k, n })
      }
      // …and the SLOTS for what is still short, standing empty at the column's top
      for (const [k, n] of Object.entries(short)) {
        cells.push({ ...itemCell(k, n), dashed: true, thin: true, color: "#c0433a", alpha: 1 })
        owners.push(null) // nothing to point at: you do not have it yet
      }
      // THEY STAND IN A COLUMN (2026-09-16): what you carry rises from the load,
      // the first thing nearest it and the newest on top, so every box has the
      // whole line beside it for its own actions to open along (see drawRowMenu).
      itemLayout = []
      packRect = null
      wornRect = null
      makeLayout = []
      makeRects = []
      // WHAT YOU CAN DO RIGHT NOW stands over a corner's column: a ROW per
      // skill, its heading at the screen's edge and then a box per thing, which
      // a click runs. The heading folds the row down to how many it holds.
      // Craft rides the pack's side; cook, build, hunt and gather the tile's.
      const makeRows = (side, from) => {
        const groups = (ui.makes || []).filter(g => g.side === side)
        if (!groups.length) return from
        let bottom = from
        let rect = null
        for (const g of [...groups].reverse()) {
          // { cell, fold | id } in reading order, the heading nearest the edge
          const row = [
            { c: { text: g.title, tall: true }, fold: g.title }, // as tall folded as open, where its things wear their icons
            ...(g.folded
              ? [{ c: { text: String(g.items.length) } }]
              : g.items.map(it => ({ c: { ...makeCell(it), ...(short[it.res] ? { fill: NEED_GREEN, color: surface } : {}), ...(it.disabled ? { alpha: 0.4 } : {}) }, id: it.id, off: !!it.disabled })))
          ]
          if (side === "right") row.reverse()
          const cells = row.map(r => r.c)
          const line = [{ cells }]
          const m = labelMeasure(ctx, line)
          const left = side === "left" ? CHROME_M : L.w - CHROME_M - m.boxW
          const top = bottom - m.boxH
          const at = [] // each cell's rect, measured before it's drawn so the pointer can be tested
          let x = left
          for (const w of m.cellW[0]) {
            at.push({ left: x, top, w, h: m.hs[0] })
            x += w
          }
          // the heading stands inverted while its row is open, as a bar button does
          // while its list is down, and under the pointer; the things invert under
          // the pointer; the count is not a button
          const on = j => !!ui.pointer && inRect(ui.pointer, at[j])
          row.forEach((r, j) => (r.c.invert = r.fold ? !g.folded || on(j) : !!r.id && !r.off && on(j)))
          const lay = panel(ctx, line, { left, bottom }, ink)
          at.forEach((c, j) => {
            if (row[j].fold) makeLayout.push({ fold: row[j].fold, x: c.left, y: c.top, w: c.w, h: c.h })
            else if (row[j].id) makeLayout.push({ id: row[j].id, x: c.left, y: c.top, w: c.w, h: c.h })
          })
          const r = rectOf(lay)
          rect = rect
            ? { left: Math.min(rect.left, r.left), top: r.top, w: Math.max(rect.left + rect.w, r.left + r.w) - Math.min(rect.left, r.left), h: rect.top + rect.h - r.top }
            : r
          bottom = r.top - CHROME_M
        }
        makeRects.push(rect)
        return bottom // where the next thing up the column may stand
      }
      // ASLEEP THE PACK STANDS DOWN (2026-08-31), the load with it: the dream is
      // not a place to rummage — what you carry returns with the morning
      if (!ui.dayEnd) {
        const leftTop = nameBlock("left", `${sim.loadOf()}/${sim.carryCap()}g`, r => (loadRect = r), openBox("load", 0))
        // WHAT YOU WEAR stands on the load's own line, a box per thing worn
        // right after it (2026-11-25). A worn box's actions open upward, over
        // the box; the load's, rightward over the worn boxes.
        let packBottom = leftTop
        if (wornRow.length && loadRect) {
          const base = cells.length // the row's boxes take the indices after the column's
          // …ICON ONLY while closed (2026-11-25): the name joins its icon only
          // while its menu is open; a kind with no icon keeps its name
          const row = wornRow.map((w, j) => ({
            ...(() => {
              const c = itemCell(w.k)
              return c.icon && !openBox("pack", base + j) ? { icon: c.icon, text: "" } : c
            })(),
            invert: ui.itemHover === base + j || openBox("pack", base + j),
            fill: w.need ? NEED_GREEN : null,
            color: w.need ? surface : null
          }))
          const lay = panel(ctx, [{ cells: row }], { left: loadRect.left + loadRect.w, bottom: L.h - CHROME_M }, ink)
          wornRect = rectOf(lay)
          let x = lay.left
          lay.cellW[0].forEach((w, j) => {
            itemLayout.push({ i: base + j, k: wornRow[j].k, n: 1, x, y: lay.top + lay.ys[0], w, h: lay.hs[0], above: true })
            x += w
          })
          packBottom = Math.min(leftTop, wornRect.top)
        }
        if (cells.length) {
          const lay = panel(ctx, [...cells].reverse(), { left: CHROME_M, bottom: packBottom }, ink)
          packRect = rectOf(lay)
          lay.lines.forEach((_, li) => {
            const j = cells.length - 1 - li // drawn top-down, laid bottom-up
            if (owners[j]) itemLayout.push({ i: j, k: owners[j].k, n: owners[j].n, x: lay.left, y: lay.top + lay.ys[li], w: lay.widths[li], h: lay.hs[li] })
          })
        }
        if (!moving) makeRows("left", (packRect ? packRect.top : packBottom) - CHROME_M)
      }
      // WHAT LIES ON THE TILE, in a column on the name: what has been PUT DOWN,
      // one box per kind with how many — a click picks one up
      groundLayout = []
      groundRect = null
      const ground = pile.map((e, j) => ({
        ...itemCell(e.item, e.n),
        invert: ui.groundHover === j,
        fill: offGround[e.item] ? NEED_GREEN : null,
        color: offGround[e.item] ? surface : null
      }))
      if (ground.length) {
        const lay = panel(ctx, [...ground].reverse(), { right: L.w - CHROME_M, bottom: rightTop, alignRight: true }, ink)
        groundRect = rectOf(lay)
        lay.lines.forEach((_, li) => {
          const j = ground.length - 1 - li // drawn top-down, laid bottom-up
          groundLayout.push({ i: j, k: pile[j].item, x: rowLeft(lay, li), y: lay.top + lay.ys[li], w: lay.widths[li], h: lay.hs[li] })
        })
      }
      // …and over it, what you can do here (asleep it stands down with the pack)
      sleepRect = null
      if (!moving && !ui.dayEnd) {
        const top = makeRows("right", (groundRect ? groundRect.top : rightTop) - CHROME_M)
        // …and over all of it SLEEP, on any tile you can lie down on — one box,
        // a click lies down (off home's middle, it walks you there first); dimmed
        // while it can't, and its hover says why
        if (ui.sleepBtn && sim.atRestSpot()) {
          const can = !!ui.sleepBtn.can
          const line = [{ cells: [{ text: "sleep" }] }]
          const m = labelMeasure(ctx, line)
          const at = { left: L.w - CHROME_M - m.boxW, top: top - m.boxH, w: m.boxW, h: m.boxH }
          line[0].cells[0].invert = can && !!ui.pointer && inRect(ui.pointer, at)
          if (!can) line[0].cells[0].alpha = 0.4
          sleepRect = rectOf(panel(ctx, line, { right: L.w - CHROME_M, bottom: top, alignRight: true }, ink))
        }
      }
    }
    // …and THE PLACE'S, mirroring it: hovering the bottom-right name raises
    // its card as a PROPER HOVER LABEL riding the pointer (fan and all, the
    // same furniture as every hover) — not the old panel appearing in place
    function drawPlaceCard() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
      if (ui.card && ui.pointer && placeRect && inRect(ui.pointer, placeRect)) {
        const lines = [
          { cells: [{ text: ui.card.title }, ...(ui.card.subtitle ? [{ text: ui.card.subtitle, alpha: 0.6 }] : [])] }
        ]
        for (const [k2, val] of ui.card.rows || []) lines.push({ cells: [{ text: k2, alpha: 0.6 }, { text: String(val) }] })
        // …and where you sit: the tile and the area of it, as the log writes them
        const at = sim.view().player
        lines.push({ text: `[${at[0]},${at[1]}]·${sim.spot()}` })
        iconLabel(ctx, L, ui.pointer, lines, size, landIconOf(ui.card.land), ink)
      }
      // (the tile/board copies that stood top-right moved to the MIDDLE of
      //  the open menu, full board scale — see the menu block, 2026-08-10)
    }

    // THE DAY'S LOG — one entry is three boxes: the MINUTE it happened, WHERE, and
    // WHAT. Consecutive moves collapse into one line. It reads NEWEST FIRST, and
    // It reads NEWEST FIRST, and it is the whole day — the bar above it is just
    // the clock now (2026-08-05: the day and the log became separate lines, and
    // the closed log says only the time). Every cell keeps the game's one font;
    // the columns line up because each is measured to its widest row (minW) rather
    // than by a typewriter face, so the rows share a grid without changing type.
    // WHERE is the tile's one address: its global hex, land and river alike —
    // and, where you stood on it, the area (see the sim's SPOT_C) after a dot.
    // (a hoisted function, and self-contained on purpose: the DREAM builds its
    //  rows at the very top of the frame — before `trail` and friends exist —
    //  so nothing here may lean on consts declared further down the draw)
    function logWhere(g, s = null) {
      return s == null ? `[${g[0]},${g[1]}]` : `[${g[0]},${g[1]}]·${s}`
    }
    function logLines() {
      const log = sim.log()
      const meta = sim.logMeta()
      // the day opens with WAKING — 00:00, where you opened your eyes: the first
      // tile of the day's own trail, which is where the night left you
      const tr0 = (ui.pending?.ghostTrail || v.trail)[0]
      const out = [{ i: 0, at: hhmm(0), where: logWhere(tr0 || v.player, SPOT_C), what: "wake" }] // a day starts in the middle of its tile
      let at = 0 // running minute-of-day: the clock when that entry landed
      // EVERY action gets its own line — no collapsing runs into "×N". (Moves used
      // to merge; a walk then read as one entry and the day lost its steps. How
      // repetition should read is still open — for now the log is literal.)
      // WHERE an entry happened: the tile it aimed at when it aimed at one you
      // didn't go to (a scout), else where it left you, area and all
      const stood = sim.logAt()
      for (let i = 0; i < log.length; i++) {
        at += meta[i] || 0
        const aimed = log[i].target && log[i].type !== "move"
        const here = stood[i]
        const where = aimed ? logWhere(log[i].target) : here ? logWhere(here.at, here.spot) : logWhere(log[i].target || v.player)
        out.push({ i: i + 1, at: hhmm(at), where, what: log[i].type })
      }
      // …and when we're STANDING INSIDE a day (looking back, or replaying it), the
      // rest of it is listed too — dimmed, and with no time, because it hasn't
      // been paid for yet. Stepping forward lights each one as it happens, which
      // is the whole point: the day doesn't shrink to where you are.
      const rest = ui.logDay ? ui.logDay.acts.slice(log.length) : []
      rest.forEach((a, k) =>
        out.push({ i: log.length + k + 1, at: "--:--", where: logWhere(a.target || v.player, a.type === "move" ? a.spot : null), what: a.type, ahead: true })
      )
      // …and asleep, the day's last act is the SLEEP, where you lay down. For now
      // it simply takes what's left of the day, so it's stamped with the day's
      // last minute; once sleep is something you can set, this becomes its own.
      if (ui.dayEnd) out.push({ i: log.length + 1, at: hhmm(DAY_LAST), where: logWhere(v.player, sim.spot()), what: "sleep" })
      return out
    }
    // Boxes are sized to what they say — no forcing a column to one width. The
    // face is monospace, so equal-length readings (every time, most coordinates)
    // come out equal anyway, and the ones that don't are simply not the same size.
    // ONE box: the whole entry, minute and all — "00:03 [-1,0] scout". The
    // face is monospace, so the readings still stack in columns inside the box.
    const logCells = (l, on = false) => [
      { text: `${l.at} ${l.where} ${l.what}`, invert: on, alpha: l.ahead ? 0.4 : 1 }
    ]
    // THE HELPERS — what the name cell raises. Each is a BUTTON: the pointer picks
    // it out by inverting it (ink box, paper text), and a click runs it. They open
    // SIDEWAYS, one row of boxes continuing the title's own line — the bar stacks
    // now, so the room beside the name is exactly the room they need.
    // …DOWNWARD again (2026-08-10): one column under the title, labels padded
    // to the longest so the boxes stack in an even column (the face is mono)
    // draws a list's rows one at a time, each sliding down into place a beat
    // after the one above it, and hands back the settled layout (the hit rects
    // key off the final positions — the slide is 260ms, not a place to click)
    const dropList = (rows, left, top, key) => {
      const m = labelMeasure(ctx, rows)
      const at = listIn(key, true)
      // FROM UNDER THE BAR (2026-09-02): the rows slide DOWN into place, so
      // clipped to below their own top they emerge from beneath the bar's
      // boxes instead of sliding over them — the titles stay on top.
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, top, L.w, L.h - top)
      ctx.clip()
      rows.forEach((r, i) => {
        const u = at ? at(i) : 1
        if (u <= 0.002) return
        labelBox(
          ctx,
          {
            lines: [r],
            left,
            top: top + m.ys[i] - (1 - u) * m.hs[i] * 0.9,
            hs: [m.hs[i]],
            ys: [0],
            pad: m.pad,
            widths: [m.widths[i]],
            cellW: [m.cellW[i]],
            alpha: u
          },
          ink
        )
      })
      ctx.restore()
      return { ...m, left, top, x: left, y: top, w: m.boxW, h: m.boxH }
    }
    // A BOX'S OWN ACTIONS, opened BESIDE the box (2026-09-16). The pack stands
    // in a column, so its actions run out sideways along the box's own line —
    // rightward from a pack box or the load, in toward the screen — every cell
    // as tall as the box it belongs to, and the cell nearest the box leading
    // out of its edge. grid.js owns which box is open and what the cells say;
    // this only places them.
    function drawRowMenu() {
      rowMenuLayout = []
      rowMenuRect = null
      rowMenuBusy = false
      const spec = ui.rowMenu
      if (!spec?.rows?.length) return
      const box =
        spec.side === "load"
          ? loadRect && { x: loadRect.left, y: loadRect.top, w: loadRect.w, h: loadRect.h }
          : itemLayout.find(b => b.i === spec.i)
      if (!box) return // the column re-laid out under it — nothing to hang the strip on
      const cells = spec.rows.map(r => ({ text: r.label, invert: ui.rowMenuHover === r.id, alpha: r.disabled ? 0.4 : 1 }))
      const m = labelMeasure(ctx, [{ cells }])
      const ws = m.cellW[0]
      const total = ws.reduce((a, b) => a + b, 0)
      // …and it OPENS AGAIN on another box: moving from box to box without
      // restarting its clock would land the next strip fully out
      const anchor = `${spec.side}:${spec.i}`
      if (anchor !== rowMenuKey) {
        listIn("rowmenu", false)
        rowMenuKey = anchor
      }
      const at = listIn("rowmenu", true)
      // A WORN BOX'S ACTIONS STACK UPWARD (2026-11-25): it stands on the load's
      // line, so they rise over it, one cell a line, the nearest first, every
      // cell as wide as the widest and as tall as the box
      if (box.above) {
        const W = Math.max(box.w, ...ws)
        ctx.save()
        ctx.beginPath()
        ctx.rect(0, 0, L.w, box.y) // clipped at the box's top: the cells come up from behind it
        ctx.clip()
        let y = box.y
        cells.forEach((c, j) => {
          y -= box.h
          const u = at ? at(j) : 1
          if (u < 1) rowMenuBusy = true
          rowMenuLayout.push({ id: spec.rows[j].id, disabled: !!spec.rows[j].disabled, x: box.x, y, w: W, h: box.h })
          if (u > 0.002)
            labelBox(
              ctx,
              { lines: [{ cells: [c] }], left: box.x, top: y + (1 - u) * box.h * 0.9, hs: [box.h], ys: [0], pad: m.pad, widths: [W], cellW: [[W]], alpha: u },
              ink
            )
        })
        ctx.restore()
        rowMenuRect = { left: box.x, top: y, w: W, h: box.y - y }
        return
      }
      const edge = box.edge ?? box.x + box.w
      ctx.save()
      ctx.beginPath()
      ctx.rect(edge, 0, L.w - edge, L.h) // clipped at the box's edge: the cells come out from behind it
      ctx.clip()
      let x = edge
      cells.forEach((c, j) => {
        const w = ws[j]
        const u = at ? at(j) : 1
        if (u < 1) rowMenuBusy = true
        rowMenuLayout.push({ id: spec.rows[j].id, disabled: !!spec.rows[j].disabled, x, y: box.y, w, h: box.h })
        if (u > 0.002)
          labelBox(
            ctx,
            {
              lines: [{ cells: [c] }],
              left: x - (1 - u) * w * 0.9,
              top: box.y,
              hs: [box.h],
              ys: [0],
              pad: m.pad,
              widths: [w],
              cellW: [[w]],
              alpha: u
            },
            ink
          )
        x += w
      })
      ctx.restore()
      rowMenuRect = { left: edge, top: box.y, w: total, h: box.h }
    }
    function drawHelpers(left, top) {
      helperLayout = []
      helpersRect = null
      if (!ui.helpers?.length) return top
      const wMax = Math.max(...ui.helpers.map(h => h.label.length))
      const rows = ui.helpers.map(h => ({ cells: [{ text: h.label.padEnd(wMax), invert: ui.helperHover === h.id }] }))
      const lay = dropList(rows, left, top, "helpers")
      ui.helpers.forEach((h, i) => helperLayout.push({ id: h.id, x: lay.left, y: lay.top + lay.ys[i], w: lay.widths[i], h: lay.hs[i] }))
      helpersRect = rectOf(lay)
      return lay.top + lay.h
    }
    // the played days, dropped under their bar cell: bare numbers, RIGHT-ALIGNED
    // into the button's own column (padded to "day N"'s width — monospace makes
    // the alignment exact). The day you're on sits grey among them.
    function drawDays(left, top) {
      dayLayout = [] // reset HERE (not only in the bar build): on cached menu
      // frames the bar is a blit and only this runs — it must not accumulate
      if (!ui.days) return
      // the LIVE day is the button itself — lit in place, never repeated in the
      // column below. Picking another day does NOT promote it to the button
      // (2026-08-28): it stays where it sits in the list, lit, with the time
      // that day had reached beside it.
      const today = ui.today ?? sim.day()
      const sel = ui.browsing?.day ?? today
      const list = ui.days
      if (!list.length) return
      // ZERO-PADDED to the highest day (2026-08-28): day 7 reads "07" beside
      // day 12, so the box holds one width whatever you pick — selecting a
      // one-digit day used to shrink it.
      const digits = String(Math.max(...list.map(d => d.day))).length
      const num = n => String(n).padStart(digits, "0")
      const padLen = `day ${num(today)}`.length
      const rows = list.map(d => {
        const on = d.day === sel
        // the selected row carries the WORD — it's the toggle now, so it reads
        // exactly as the closed box does; the others are bare numbers under it
        const cells = [{ text: on ? `day ${num(d.day)}` : num(d.day).padStart(padLen), invert: ui.dayHover === d.day || on }]
        // …the HOURS BOX rides the selected day, not the top of the screen
        if (on) cells.push({ text: barClock, alpha: 0.6 })
        return { cells }
      })
      const lay = dropList(rows, left, top, "days")
      daysClockRect = null
      list.forEach((d, i) => {
        dayLayout.push({ day: d.day, x: lay.left, y: lay.top + lay.ys[i], w: lay.cellW[i][0], h: lay.hs[i] })
        if (d.day === sel && lay.cellW[i][1])
          daysClockRect = { left: lay.left + lay.cellW[i][0], top: lay.top + lay.ys[i], w: lay.cellW[i][1], h: lay.hs[i] }
      })
      chromeBar.push(rectOf(lay))
    }
    // WHO YOU ARE, dropped under your name (2026-09-02 — it was the lower-left
    // corner's hover label): the FACE as a box down the left, the full height
    // of the block, and the npub beside it. (THE GAMES and NEW GAME went to the
    // angle cell's own list 2026-09-04, and REFRESH left with them.) The rows
    // slide in like every other bar list; the face rides the first row.
    function drawMe(left, top) {
      meRect = null
      if (!ui.meOpen) return
      const me = ui.me
      // the npub as ONE box: "npub", the 1 light — the only delimiter — then the
      // key's first eight and last eight
      const facts = me?.npub
        ? [
            {
              cells: [
                {
                  text: me.npub.pre + me.npub.sep + me.npub.body,
                  runs: [{ text: me.npub.pre }, { text: me.npub.sep, alpha: 0.3 }, { text: me.npub.body }]
                }
              ]
            }
          ]
        : []
      if (!facts.length) return
      const all = facts
      const m = labelMeasure(ctx, all)
      const H = m.boxH // the face spans the whole block
      const img = me?.pic
      // THE FACTS LINE UP UNDER THE NAME; the face stands to their LEFT, under
      // the title, its right edge flush with their boxes. The picture keeps
      // its shape within reason (a panorama or a pillar would wreck the
      // block, so the width is clamped either side of square) and never runs
      // past the screen's own margin.
      const ratio = img && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1
      const imgW = img ? Math.min(Math.round(H * Math.max(0.6, Math.min(1.8, ratio))), Math.max(0, left - CHROME_M)) : 0
      const fx = left - imgW
      const at = listIn("me", true)
      const u0 = at ? at(0) : 1
      if (img && imgW > 0 && u0 > 0.002) {
        const fy = top - (1 - u0) * m.hs[0] * 0.9 // …sliding in with the first row
        ctx.save()
        ctx.beginPath()
        ctx.rect(0, top, L.w, L.h - top) // from under the bar, like the rows (dropList)
        ctx.clip()
        ctx.globalAlpha = u0
        ctx.beginPath()
        ctx.rect(fx, fy, imgW, H)
        ctx.fillStyle = surface
        ctx.fill()
        ctx.save()
        ctx.clip()
        // COVER: fill the box, crop the overflow, never squash a face
        const scale = Math.max(imgW / img.naturalWidth, H / img.naturalHeight)
        const dw = img.naturalWidth * scale
        const dh = img.naturalHeight * scale
        ctx.drawImage(img, fx + (imgW - dw) / 2, fy + (H - dh) / 2, dw, dh)
        ctx.restore()
        ctx.strokeStyle = ink
        ctx.lineWidth = 2
        ctx.strokeRect(fx, fy, imgW, H)
        ctx.restore()
      }
      const lay = dropList(all, left, top, "me")
      meRect = { left: fx, top, w: imgW + lay.w, h: lay.h }
    }
    // A LABEL'S ENTRANCE (2026-09-04), ONE MOTION IN TWO BEATS: the lines ease
    // IN out of the cursor — gathering speed onto the paper's corners — and the
    // wipe eases OUT of that speed, begun a touch before they land so the
    // handoff carries through. The lines go UNDER the box, as every fan does;
    // the far side's grows WITH the wipe, its tip and the paper's edge reaching
    // that corner together. Run `t` back and the whole thing runs back.
    function labelIn(lay, t) {
      if (!lay || t <= 0.001) return
      const g = EASE.in(Math.min(1, t / LABEL_LINES))
      const w0 = LABEL_LINES - LABEL_OVERLAP
      const w = EASE.out(Math.max(0, Math.min(1, (t - w0) / (1 - w0))))
      const bw = Math.max(...lay.widths)
      const bh = lay.hs.reduce((a, b) => a + b, 0)
      const fromTop = lay.pointer.y < lay.top + bh / 2 // the lines' side — where the wipe starts
      ctx.save()
      ctx.setLineDash([])
      ctx.strokeStyle = GLOW
      ctx.globalAlpha = 1
      ctx.lineWidth = 1
      ctx.lineCap = "round"
      ctx.beginPath()
      for (const [b, p] of fanSegments(lay)) {
        const far = fromTop ? b[1] > lay.top + bh / 2 : b[1] < lay.top + bh / 2
        const gg = far ? w : g
        if (gg <= 0.001) continue
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(mix(p.x, b[0], gg), mix(p.y, b[1], gg))
      }
      ctx.stroke()
      ctx.restore()
      if (w > 0.001) {
        const seen = bh * w
        ctx.save()
        ctx.beginPath()
        ctx.rect(lay.left - 2, fromTop ? lay.top - 2 : lay.top + bh - seen, bw + 4, seen + 2) // (the border rides 1px out)
        ctx.clip()
        labelBox(ctx, lay, ink)
        ctx.restore()
      }
    }
    // THE ANGLES, dropped under the angle's cell (2026-09-04): every game on
    // the shelf by its angle alone, in the order the grid hands them, the one
    // you're in lit, another switching you into it — and NEW last, pressed
    // while the compass is out and no angle is held yet. One column: every
    // row as wide as the widest.
    function drawAngles(left, top) {
      angleNewRect = null
      angleGameLayout = []
      if (!ui.games?.length) return
      const games = ui.games
      const rows = [...games.map(g => ({ cells: [{ text: `${Math.round(g.angle)}°` }] })), { cells: [{ text: "new" }] }]
      ctx.font = lineFont({})
      const wide = Math.max(...rows.map(r => ctx.measureText(r.cells[0].text).width))
      rows.forEach(r => (r.cells[0].minW = wide))
      const m = labelMeasure(ctx, rows)
      const rectOfRow = i => ({ left, top: top + m.ys[i], w: m.widths[i], h: m.hs[i] })
      // the rows light under the pointer — by rect, before they draw
      games.forEach((g, i) => {
        const r = rectOfRow(i)
        rows[i].cells[0].invert = g.current || (!!ui.pointer && inRect(ui.pointer, r))
        angleGameLayout.push({ id: g.id, current: g.current, x: r.left, y: r.top, w: r.w, h: r.h })
      })
      const nr = rectOfRow(games.length)
      rows[games.length].cells[0].invert = !!ui.newPressed || (!!ui.pointer && inRect(ui.pointer, nr))
      angleNewRect = nr
      dropList(rows, left, top, "angles")
    }
    // …and the hovered entry offers what an entry can do: RUN the day again
    // from there, or RESTORE the save to just before it. They appear beside
    // the row they belong to — including the newest, up on the clock's line.
    function logRun(i) {
      logRunRect = null
      logRestoreRect = null
      if (i == null || ui.replay) return
      const row = logLayout.find(r => r.i === i)
      if (!row) return
      const line = [{ cells: [{ text: "replay" }] }]
      const m = labelMeasure(ctx, line)
      const rect = { left: row.x + row.w, top: row.y, w: m.boxW, h: m.boxH }
      line[0].cells[0].invert = !!ui.pointer && inRect(ui.pointer, rect)
      panel(ctx, line, { left: rect.left, top: rect.top }, ink)
      logRunRect = { i, ...rect }
      // RESTORE (2026-08-31) — rewind the SAVE itself to just before this
      // entry: the entry and everything after it are removed for good, and the
      // game reboots standing exactly where the world stood. (The controller
      // keeps one backup of the discarded save under ":before-restore".)
      const line2 = [{ cells: [{ text: "restore" }] }]
      const m2 = labelMeasure(ctx, line2)
      const rect2 = { left: rect.left + rect.w, top: row.y, w: m2.boxW, h: m2.boxH }
      line2[0].cells[0].invert = !!ui.pointer && inRect(ui.pointer, rect2)
      panel(ctx, line2, { left: rect2.left, top: rect2.top }, ink)
      logRestoreRect = { i, ...rect2 }
    }

    // …and the list itself, hung under the bar and starting at the bar's TIME
    // column (`left`) — the log is the clock's own block, not the corner's.
    // A long day doesn't fit: the list SCROLLS (ui.logScroll, in whole rows, the
    // wheel over it), and reports back how far it can go so the controller can
    // clamp. The day never gets truncated away — you can always reach the dawn.
    function drawLogs(left, top, lines) {
      logsRect = null
      logLayout = logHead ? [logHead] : [] // the head row is on the bar, but it's still a row
      logsMaxScroll = 0
      if (!ui.logsOpen) return top
      const rest = (logHeadPending ? lines : lines.slice(0, -1)).reverse() // newest first, minus the one riding the clock
      if (!rest.length) return top
      // ASLEEP the list stands down entirely — the entry being relived rides
      // the BAR itself, beside the running clock (see the time row), fading
      // as the dream walks. Nothing hangs below.
      if (ui.dayEnd && !ui.dayEnd.leaving) return top
      const fits = Math.max(1, Math.floor((L.h - top - 16) / 22))
      logsMaxScroll = Math.max(0, rest.length - fits)
      const from = Math.min(ui.logScroll || 0, logsMaxScroll)
      const shown = rest.slice(from, from + fits)
      const rows = shown.map(l => ({ cells: logCells(l, ui.logHover === l.i) }))
      const lay = dropList(rows, left, top, "logs")
      shown.forEach((l, i) => logLayout.push({ i: l.i, x: lay.left, y: lay.top + lay.ys[i], w: lay.widths[i], h: lay.hs[i] }))
      logsRect = { left: lay.left, top: lay.top, w: lay.w, h: lay.h }
      logRun(ui.logHover)
      return lay.top + lay.h
    }

    // THE BAR, laid out and drawn from its CELLS — the play frame's full row or
    // the intake's short one (2026-09-02); one layout, one set of hit rects,
    // one place the lists hang from.
    function drawBar(cells) {
      const barRow = [{ cells: cells.map(c => ({ text: c.text, alpha: c.alpha, fill: c.fill, color: c.color, fade: c.fade, dy: c.dy, minW: c.minW })) }]
      const barM = labelMeasure(ctx, barRow)
      const onBar = !!ui.pointer && ui.pointer.y >= CHROME_M && ui.pointer.y < CHROME_M + barM.boxH
      let dx = CHROME_M
      dayLayout = []
      dayCellRect = null
      meCellRect = null
      angleCellRect = null
      barKeys = []
      logHead = null
      logsBarRect = null
      // DREAMING, THE DAY'S OWN CELLS ARE HELD (2026-09-09): the angle, the day,
      // the hours and the entry being relived stand INVERTED and stop being
      // buttons — the day is replaying itself and there is nothing here to open.
      // The title and your name are not about the day, so they stay live.
      const asleep = !!ui.dayEnd && !ui.dayEnd.leaving
      cells.forEach((c, i) => {
        const w = barM.cellW[0][i]
        const held = asleep && c.kind !== "title" && c.kind !== "me"
        const live = !held && !!(c.kind || c.key) && !(c.kind === "head" && ui.replay)
        const over = live && onBar && ui.pointer.x >= dx && ui.pointer.x < dx + w
        barRow[0].cells[i].invert = held || (over && !c.dim) || !!c.lit
        if (c.dim) barRow[0].cells[i].dim = true
        const rect = { left: dx, top: CHROME_M, w, h: barM.boxH }
        if (c.kind === "title") titleCellRect = rect
        else if (c.kind === "me") meCellRect = rect
        else if (c.kind === "angle") angleCellRect = rect
        else if (c.kind === "day") dayCellRect = rect
        else if (c.kind === "time") logsBarRect = rect
        else if (c.kind === "head") logHead = { i: c.i, x: dx, y: CHROME_M, w, h: barM.boxH }
        else if (c.key) barKeys.push({ key: c.key, ...rect })
        dx += w
      })
      const barLay = panel(ctx, barRow, { left: CHROME_M, top: CHROME_M }, ink)
      logsLeft = logsBarRect ? logsBarRect.left : CHROME_M
      logsTop = barLay.top + barLay.h
      helpersLeft = CHROME_M
      helpersTop = barLay.top + barLay.h
      meLeft = meCellRect ? meCellRect.left : CHROME_M
      meTop = barLay.top + barLay.h
      // …and with no angle cell at all (the key phase, a shelf to choose from
      // and nothing chosen) the column stands ON the bar's row, right after the
      // last cell — the way the open day list does
      anglesLeft = angleCellRect ? angleCellRect.left : dx
      anglesTop = angleCellRect ? barLay.top + barLay.h : barLay.top
      // …and with the day cell gone (the list is open) the column starts where the
      // cell would have stood: right after the last cell still on the bar — the
      // angle, since 2026-09-02 (hanging it off the title buried the name and angle)
      daysLeft = dayCellRect ? dayCellRect.left : dx
      // …and it starts ON the bar's own row when it's open (2026-08-28): with no
      // day cell up there, hanging the column below the bar left that slot empty
      // and the whole list read as jumping a line. The first day sits exactly
      // where the closed box sits; the rest run on below it.
      daysTop = ui.days ? barLay.top : barLay.top + barLay.h
      chromeBar = [rectOf(barLay)]
    }

    // THE INTAKE (2026-09-02): before there is a world, the frame is black, the
    // home centre's dot, and — from the key phase — the bar with the title and
    // the user box: the same bar, the same lists, the same menus as the game's.
    // The whole world pass below is SKIPPED: none of it would be on screen,
    // and the list slides want every frame.
    intakeAnim = false // (only the intake sets it — a play frame has none of its motion)
    if (ui.phase && ui.phase !== "play") logFlash = logSeen = null // no bar to flash on; a new world's log starts fresh
    if (ui.phase && ui.phase !== "play") {
      // THE GROUND IS BLACK AND STAYS BLACK, and NOTHING OF THE SKY IS DRAWN HERE
      // (2026-09-07). The constellations used to come in under the angle's last
      // turn, but at 00:00 of day one the moon is exactly FULL — which washes the
      // stars out to a sixth of their strength by the game's own rule — so all
      // that arrived was a lone moon, and it read as a stray mark rather than a
      // sky. The world draws its own when it opens.
      ctx.fillStyle = "#000"
      ctx.fillRect(0, 0, L.w, L.h)
      const c = hexToPixel(L, 0, 0, size)
      intakeDot = { x: c.x, y: c.y, r: size * 0.87 }
      const now = performance.now()
      const glow = GLOW
      // the lists' clocks, kept the way the corner pass keeps them in play
      listBusy = false
      if (!ui.helpers?.length) listIn("helpers", false)
      if (!ui.meOpen) listIn("me", false)
      if (!ui.games) listIn("angles", false)
      if (!ui.rowMenu) listIn("rowmenu", false)
      intakeSize = size
      if (ui.phase === "dot") {
        // THE PULL — see PULL above. Nothing is written yet: the edge and the
        // dot are the whole screen, and the click lights the edge.
        const pl = pullStep(now, ui.pointer, c, intakeDot.r, size)
        if (pl && pl.len > 0.002) {
          ctx.strokeStyle = glow
          ctx.globalAlpha = 1
          ctx.lineWidth = 1
          ctx.lineCap = "butt"
          ctx.setLineDash([3, 3 * pl.conn]) // connected, the dashes open and march
          ctx.lineDashOffset = -((now / PULL.ants) % 6)
          ctx.beginPath()
          ctx.moveTo(c.x, c.y)
          ctx.lineTo(pl.tip.x, pl.tip.y)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.lineDashOffset = 0
        }
        frontierDot(ctx, c.x, c.y, glow, 0.45 + 0.55 * (pl ? pl.bright : 0))
        // CONNECTED, THE TITLE: the hover label at the cursor, the game's own,
        // placed OUTWARD of the centre the way the menu's labels are, its lines
        // in the glow (ink would vanish on the black), fading with the connection
        pullLabel = null
        const dtL = Math.min(50, labelAt ? now - labelAt : 0)
        labelAt = now
        const wantLabel = !!pl && pl.conn > 0.5
        labelT = ui.pointer ? Math.max(0, Math.min(1, labelT + (wantLabel ? 1 : -1) * (dtL / LABEL_IN_MS))) : 0
        if (labelT > 0.001) {
          const lay = labelLayout(ctx, L, ui.pointer, [{ text: TITLE }], size, true, null)
          labelIn(lay, labelT)
          pullLabel = lay
        }
        // …and IN RANGE the cursor wears the click's own pulse: the ring the
        // compass breathes for a click, opening off the cursor
        if (pl && ui.pointer) clickPulse(ctx, ui.pointer.x, ui.pointer.y, 6, 20, glow, pl.conn, 1.5, now)
        intakeAnim = !!ui.pointer // the pull never rests while a hand is on the page
      } else {
        const since = intakeSince() // the stepped clock — see INTAKE_PARTS
        const T_BLAST = intakeBlastAt() // the blast (Infinity until the reel has reached the centre)
        const T_SETTLE = T_BLAST + BLAST_MS // the ring has settled
        const T_LAND = T_SETTLE // …and the user box comes in on the ring's settling
        const asked = !titleT0 || intakeStage >= BLAST_PART // the ask is out (or this page never clicked)
        // ONE BREATH for the ring and the box while the signer is waited for:
        // from the ring's settling, a fifth up to full and back
        const breath = titleT0 ? 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(Math.max(0, since - T_SETTLE) / 420)) : 1
        if (ui.keyWaiting || !asked) keyedAt = 0
        else if (!keyedAt) (keyedAt = now), (keyBreath = breath)
        // …and the centre's dot POPS with the blast (2026-09-04): swelling as
        // the dots leave it, back to itself as they settle
        const bu = Math.max(0, Math.min(1, (since - T_BLAST) / BLAST_MS))
        const pop = EASE.out(Math.min(1, bu * 3)) * (1 - EASE.io(bu))
        // …and THE LOOSE TAKES IT OUT (2026-09-08): firing the bow empties the
        // middle, the dot going as the cords run out of it to the corners, so
        // what is left inside the circle is your hand and the lines coming in
        // from them. The picker owns that clock (`fired`); this is the mark it
        // is talking about, since the picker is handed centreDot: false.
        const gone = ui.pick?.fired ?? 0
        if (gone < 0.998) frontierDot(ctx, c.x, c.y, glow, mix(0.7, 1, pop) * (1 - gone), 2.5 * (1 + 3 * pop))
        // THE REEL — see REEL: our own cursor, a lag behind the hand, and drawn
        // to the centre whenever the hand rests once the box is in its corner.
        // Reaching the centre is the blast; after it the cursor stays there
        // until the hand moves.
        if (intakeStage === 0 && intakePartDone()) advanceIntake() // …the title has it: on to the reel
        if (reel) {
          const hand = ui.pointer
          const dtR = Math.min(50, now - reel.at)
          reel.at = now
          if (hand) {
            if (!reel.last || hand.x !== reel.last.x || hand.y !== reel.last.y) reel.moved = now
            reel.last = { x: hand.x, y: hand.y }
          }
          const still = now - reel.moved > REEL.still
          // WHERE IT RESTS (2026-09-04): the title landed, the dot rides out to
          // its lower-right corner and waits there, the box reading hovered
          const park =
            since >= T_TITLE_IN && titleCellRect
              ? { x: titleCellRect.left + titleCellRect.w - HOVER_IN, y: titleCellRect.top + titleCellRect.h - HOVER_IN }
              : null
          if (park) {
            reel.aim.x = chaseTo(reel.aim.x, park.x, dtR, TO_TITLE_MS)
            reel.aim.y = chaseTo(reel.aim.y, park.y, dtR, TO_TITLE_MS)
          } else if (hand) {
            reel.aim.x = chaseTo(reel.aim.x, hand.x, dtR, PULL.lag) // …before the title lands it trails your hand
            reel.aim.y = chaseTo(reel.aim.y, hand.y, dtR, PULL.lag)
          }
          // …and the pull waits for the word to run out and the dot to settle
          // back on the title (2026-09-04): an extension switched on mid-wait
          // takes its label away before anything moves
          const settled = !park || Math.hypot(reel.aim.x - park.x, reel.aim.y - park.y) < 1
          // IT LETS GO OF YOUR HAND FIRST (2026-09-04): a signer in place, the
          // word gone and the dot resting on the title, the tether RETREATS
          // into the dot and is gone — what is left is one line, title to
          // centre, and that is the line the reel pulls in. A moving hand
          // hands it back.
          const ready = intakeStage === REEL_PART && !!ui.signer && signerT <= 0.001 && settled && still
          reel.tether = Math.max(0, Math.min(1, reel.tether + (ready ? -1 : 1) * (dtR / REEL.decouple)))
          const reeling = ready && reel.tether <= 0.001 // no signer, no pull: it waits on the title
          if (reeling && still) reel.q = Math.min(1, reel.q + dtR / REEL.inMs)
          else if (!(intakeStage > REEL_PART && still)) reel.q = Math.max(0, reel.q - dtR / REEL.outMs)
          const q = Math.pow(reel.q, 4) // a BIG ease-in: barely moving at first, full speed at impact, nothing eased out
          reel.cur = { x: mix(reel.aim.x, c.x, q), y: mix(reel.aim.y, c.y, q) }
          if (reeling && Math.hypot(reel.cur.x - c.x, reel.cur.y - c.y) <= REEL.hit) {
            reel.q = 1 // …DEAD CENTRE, and held there while the hand rests
            reel.cur = { x: c.x, y: c.y }
            advanceIntake() // …the blast
          }
        }
        if (since < T_BLAST) {
          // CENTRE — DOT — YOUR CURSOR: the first segment is the one that
          // matters (it shortens as the reel draws the dot in); the second is
          // the tether, fainter, following your hand wherever it goes
          if (reel) {
            ctx.strokeStyle = glow
            ctx.lineWidth = 1
            ctx.lineCap = "butt"
            ctx.setLineDash([3, 3])
            ctx.lineDashOffset = -((now / PULL.ants) % 6)
            ctx.globalAlpha = 1
            ctx.beginPath()
            ctx.moveTo(reel.cur.x, reel.cur.y)
            ctx.lineTo(c.x, c.y)
            ctx.stroke()
            if (ui.pointer && reel.tether > 0.001) {
              ctx.globalAlpha = REEL.tether
              ctx.beginPath()
              ctx.moveTo(reel.cur.x, reel.cur.y)
              ctx.lineTo(mix(reel.cur.x, ui.pointer.x, reel.tether), mix(reel.cur.y, ui.pointer.y, reel.tether))
              ctx.stroke()
            }
            ctx.setLineDash([])
            ctx.lineDashOffset = 0
            ctx.globalAlpha = 1
            frontierDot(ctx, reel.cur.x, reel.cur.y, glow, 0.9) // …and the dot itself
          }
          // NO SIGNER, NO PULL (2026-09-04): the dot never leaves the title, and
          // the word rides YOUR cursor — the game's own label, two lines, coming
          // in the way that one does
          const dtS = Math.min(50, signerAt ? now - signerAt : 0)
          signerAt = now
          const wantWord = !!(ui.keyWaiting && !ui.signer && since >= T_TITLE_IN && ui.pointer)
          signerT = ui.pointer ? Math.max(0, Math.min(1, signerT + (wantWord ? 1 : -1) * (dtS / LABEL_IN_MS))) : 0
          if (signerT > 0.001 && ui.pointer)
            labelIn(
              labelLayout(ctx, L, ui.pointer, [{ text: "signer not found" }, { text: "make sure it's enabled" }], size, true, null),
              signerT
            )
          intakeAnim = true
        } else {
          // THE BLAST — 360 of the clock's dots at the dial's own angles, thrown
          // out of the centre: fast off the mark, a touch past the ring, settling
          // onto it. Settled, the whole ring breathes with the box while the
          // signal is waited for; once it has come the ring eases down to the
          // horizon's own faint and the light runs round it, scanning.
          if (titleT0 || ui.phase === "angle") {
            const R = dialRadius(uiSize)
            const u = Math.min(1, (since - T_BLAST) / BLAST_MS)
            const rr = R * (EASE.out(u) * (1 + BLAST_OVER) - BLAST_OVER * EASE.io(u))
            const scanning = u >= 1 && !!keyedAt && ui.phase === "key" // (the angle phase draws on a ring at rest)
            const head = scanning ? (((now - keyedAt) / SCAN_MS) * 360) % 360 : -1
            const rest = scanning ? mix(keyBreath, DIAL_REST, EASE.out(Math.min(1, (now - keyedAt) / BOX_IN_MS))) : keyedAt ? DIAL_REST : breath
            // THE COMPASS ON THE RING (2026-09-04): while the angle is chosen
            // the sweep — 00:00 round to the reading — is the ring's own dots
            // FILLING, one per degree, not a dashed arc over them; and an angle
            // already struck (a game on the shelf) is a HOLLOW dot, used, which
            // the aim steps past.
            const used = new Set(ui.used || [])
            const sweep = ui.pick ? ui.pick.sweep : 0
            // THE SWEEP GOES BACK IN (2026-09-05): chosen, the lit arc is not
            // dropped all at once — it goes out from 00:00 ROUND TO THE READING,
            // each dot darkening as the front passes it, so the arc is drawn
            // into the angle and a clean ring is what is left.
            const settle = ui.pick ? ui.pick.settle : 0
            const front = -UNSWEEP_EDGE + settle * (sweep + UNSWEEP_EDGE)
            // …and THE BOW THE WAY HOME OPENS out of that angle: the two places
            // the compass cuts the dial slide apart from the number's own degree
            // as you walk, and the ring keeps their trail — one arc each side,
            // lit, reaching the hexagon's first two corners as you arrive.
            const bow = ui.pick?.bow ?? 0
            // FIREWORKS (2026-09-04): each dot is a rocket — shot from the
            // centre with a TRAIL fading behind it, white in flight — that
            // BURSTS as it lands: there it shows ITS OWN HUE (its angle as the
            // game colours an angle, a sneaky hint of what is chosen here) and
            // RIPPLES ring out of it; then it cools to the grey
            const landed = blastRealAt ? now - blastRealAt - BLAST_MS : -Infinity // ms since the landing (negative: in flight)
            const cool = landed >= 0 ? smooth01((landed - COOL_HOLD) / COOL_MS) : 1
            const pt = landed / POP_MS
            const pop = landed >= 0 && pt < 1 ? EASE.out(Math.min(1, pt * 3)) * (1 - EASE.io(pt)) : 0 // quick out, slower back
            const hueOf = k => `hsl(${k} ${70 * (1 - cool)}% ${mix(55, 92, cool)}%)`
            ctx.fillStyle = glow
            ctx.strokeStyle = glow
            ctx.lineWidth = 1
            for (let k = 0; k < 360; k++) {
              const a = (k / 360) * Math.PI * 2 // from the top, clockwise — the dial's own reading
              const ux = Math.sin(a)
              const uy = -Math.cos(a)
              const x = c.x + ux * rr
              const y = c.y + uy * rr
              if (u < 1 && rr > 2) {
                // the trail: from a point behind the dot, out of nothing, to the dot
                const back = rr * (1 - TRAIL_LEN)
                const g = ctx.createLinearGradient(c.x + ux * back, c.y + uy * back, x, y)
                g.addColorStop(0, "rgba(232, 234, 242, 0)")
                g.addColorStop(1, glow)
                ctx.strokeStyle = g
                ctx.globalAlpha = 0.7 * (1 - u)
                ctx.beginPath()
                ctx.moveTo(c.x + ux * back, c.y + uy * back)
                ctx.lineTo(x, y)
                ctx.stroke()
                ctx.strokeStyle = glow
              }
              ctx.fillStyle = cool < 1 ? hueOf(k) : glow
              if (u >= 1 && used.has(k)) {
                ctx.globalAlpha = 0.8
                ctx.beginPath()
                ctx.arc(x, y, 3, 0, Math.PI * 2)
                ctx.stroke()
                continue
              }
              let lit = 0
              if (head >= 0) {
                const d = (head - k + 360) % 360 // how far behind the light this dot is
                if (d < SCAN_TAIL) lit = Math.pow(1 - d / SCAN_TAIL, 1.5)
              }
              const filled = !!ui.pick && sweep > 0 && k > 0 && k <= sweep // from 00:00 — the dot AT 00:00 is not part of the sweep
              // bright in flight, FULL at the burst while its colour is hot, and down to the breath's floor as it cools
              const ahead = filled ? smooth01((k - front) / UNSWEEP_EDGE) : 0 // …still lit: the front has not reached it
              const inBow = bow > 0.5 && Math.abs(((k - sweep + 540) % 360) - 180) <= bow
              const at = inBow ? 1 : filled ? mix(rest, 1, ahead) : rest + (1 - rest) * lit
              ctx.globalAlpha = u < 1 ? 1 - 0.8 * u : mix(1, at, cool)
              ctx.beginPath()
              ctx.arc(x, y, 1.2 + POP_R * pop, 0, Math.PI * 2) // the dial's own dot — swelling with the burst
              ctx.fill()
              if (landed >= 0 && landed < RIPPLE_MS + RIPPLE_GAP) {
                // the burst's ripples, in the dot's own colour, ringing out and fading
                ctx.strokeStyle = cool < 1 ? hueOf(k) : glow
                for (let i = 0; i < 2; i++) {
                  const rip = (landed - i * RIPPLE_GAP) / RIPPLE_MS
                  if (rip <= 0 || rip >= 1) continue
                  ctx.globalAlpha = 0.5 * (1 - rip)
                  ctx.beginPath()
                  ctx.arc(x, y, 1.2 + RIPPLE_R * EASE.out(rip), 0, Math.PI * 2)
                  ctx.stroke()
                }
                ctx.strokeStyle = glow
              }
            }
            // THE COMPASS'S OWN CIRCLE (2026-09-04): the one opened from the
            // centre on the way out is the ring's OTHER HALF — 360 dots on the
            // half-degrees, at the unchosen dots' own shade — so on reaching
            // the ring they fall exactly between its dots: 720, aligned.
            const cr = ui.pick ? ui.pick.compassR : 0
            if (cr > 0.5 && (ui.pick?.compassA ?? 1) > 0.002) {
              ctx.globalAlpha = rest * (ui.pick?.compassA ?? 1)
              for (let k = 0; k < 360; k++) {
                const a = ((k + 0.5) / 360) * Math.PI * 2
                ctx.beginPath()
                ctx.arc(c.x + Math.sin(a) * cr, c.y - Math.cos(a) * cr, 1.2, 0, Math.PI * 2)
                ctx.fill()
              }
            }
            // …and AT THE END the dial's ring fills back to 720 as its second
            // lap is drawn inward off it: this one takes the half degrees the
            // other used to hold, so each is a full clock face
            const twin = ui.pick?.twin ?? 0
            if (u >= 1 && twin > 0.002) {
              ctx.fillStyle = glow
              ctx.globalAlpha = rest * twin
              for (let k = 0; k < 360; k++) {
                const a = ((k + 0.5) / 360) * Math.PI * 2
                ctx.beginPath()
                ctx.arc(c.x + Math.sin(a) * rr, c.y - Math.cos(a) * rr, 1.2, 0, Math.PI * 2)
                ctx.fill()
              }
            }
            ctx.globalAlpha = 1
            if (u < 1 || cool < 1 || scanning || ui.keyWaiting) intakeAnim = true
          }
        }
        // THE LABEL GOES TO ITS CORNER (2026-09-04): the hover label the click
        // found stands where it stood; its lines RETREAT into the box, then the
        // box wipes OUT where it stands — the reveal's own wipe, the same way
        // from the lines' side, but hiding — while the title wipes IN at its
        // corner, the edge travelling the same way: one motion handed from box
        // to box. The
        // bar stands there from then on, the user box fading in with the ask,
        // inverted, breathing while the signer is waited for.
        const flight = titleT0 ? since - RETREAT_MS : Infinity // ms into the box's escape (negative: the lines still retreating)
        if (titleT0 && flight < ESCAPE_MS) {
          if (flight < 0 && frozenLabel) {
            // each line drawn from a point sliding along it into the box —
            // under the box, as every fan is
            const r = EASE.io(since / RETREAT_MS)
            ctx.save()
            ctx.setLineDash([])
            ctx.strokeStyle = glow
            ctx.globalAlpha = 1
            ctx.lineWidth = 1
            ctx.lineCap = "round"
            ctx.beginPath()
            for (const [b, p] of fanSegments(frozenLabel)) {
              ctx.moveTo(mix(p.x, b[0], r), mix(p.y, b[1], r))
              ctx.lineTo(b[0], b[1])
            }
            ctx.stroke()
            ctx.restore()
            labelBox(ctx, frozenLabel, ink)
          } else {
            // (no label at the click — a hand quicker than the connection — and
            // there is only the wiping in, from the top)
            const e = EASE.out(Math.max(0, flight) / ESCAPE_MS)
            let edgeDown = true // which way the wipe's edge travels, in both boxes
            if (frozenLabel && e < 1) {
              const bw = frozenLabel.widths[0]
              const bh = frozenLabel.hs[0]
              const fromTop = frozenLabel.pointer.y < frozenLabel.top + bh / 2 // the lines' side — the wipe sets off from it, as the reveal did
              edgeDown = fromTop
              const seen = bh * (1 - e) // …what is still there: the far part, the edge eating toward it
              ctx.save()
              ctx.beginPath()
              ctx.rect(frozenLabel.left - 2, fromTop ? frozenLabel.top + bh - seen : frozenLabel.top - 2, bw + 4, seen + 2)
              ctx.clip()
              labelBox(ctx, frozenLabel, ink)
              ctx.restore()
            } else if (frozenLabel) edgeDown = frozenLabel.pointer.y < frozenLabel.top + frozenLabel.hs[0] / 2
            const lay2 = labelPanel(ctx, [{ cells: [{ text: TITLE }] }], { left: CHROME_M, top: CHROME_M })
            const bw2 = lay2.widths[0]
            const bh2 = lay2.hs[0]
            const seen2 = bh2 * e
            if (seen2 > 0.5) {
              ctx.save()
              ctx.beginPath()
              ctx.rect(lay2.left - 2, edgeDown ? lay2.top - 2 : lay2.top + bh2 - seen2, bw2 + 4, seen2 + 2)
              ctx.clip()
              labelBox(ctx, lay2, ink)
              ctx.restore()
            }
          }
          intakeAnim = true
        } else {
          const landed = titleT0 ? Math.max(0, since - T_LAND) : Infinity
          const fadeIn = Math.min(1, landed / BOX_IN_MS)
          // THE PROFILE LANDS (2026-09-04): the box stops breathing, then
          // SHRINKS from the key's width to the name's — black to paper, the
          // key giving way to the name inside it — and the ANGLE MENU fades in
          // beside it, its games dropped open: this is where the game is
          // chosen. Known before this page ever drew (a remembered key), it
          // all simply stands.
          if (ui.meWaiting) foundAt = 0
          else if (!foundAt && fadeIn >= 1) (foundAt = titleT0 && ui.phase === "key" ? now : -1), (foundBreath = breath) // …once the box is in
          const waiting = ui.meWaiting || !foundAt // the box reads as waiting until the morph may begin
          const found = waiting ? 0 : foundAt < 0 ? Infinity : now - foundAt
          const stillU = Math.min(1, found / FOUND_STILL_MS)
          const shrink = EASE.io(Math.max(0, Math.min(1, (found - FOUND_STILL_MS) / FOUND_SHRINK_MS)))
          const menuIn = Math.max(0, Math.min(1, (found - FOUND_STILL_MS - FOUND_SHRINK_MS) / MENU_IN_MS))
          const morphing = !waiting && !!ui.me && shrink < 1
          let npubW = 0
          let nameW = 0
          if (morphing) {
            ctx.font = lineFont({})
            npubW = ctx.measureText(ui.me.npubFull || ui.me.name).width
            nameW = ctx.measureText(ui.me.name).width
          }
          const meCell = !ui.me
            ? null
            : waiting
              ? {
                  // waiting for the key: what the signer is doing; waiting for
                  // the profile: the key in full — FULL black, white words, breathing
                  text: ui.me.npubFull || ui.me.name,
                  kind: "me",
                  lit: true,
                  fade: fadeIn, // the box comes in with the blast…
                  alpha: fadeIn * breath, // …its words with it, then breathing
                  fill: "#000",
                  color: "#fff"
                }
              : morphing
                ? {
                    // the name, in a box still as wide as the key was, closing on it
                    text: ui.me.name,
                    kind: "me",
                    fade: fadeIn, // (the box may still be coming in)
                    minW: mix(npubW, nameW, shrink),
                    alpha: smooth01((shrink - 0.5) * 2),
                    fill: mixHex("#000", surface, shrink),
                    color: mixHex("#fff", ink, shrink)
                  }
                : { text: ui.me.name, kind: "me", lit: !!ui.meOpen }
          // THE ANGLE'S CELL: the angle once one is held (the compass's, or the
          // game's); before that, with nothing on the shelf, it is NEW itself — a
          // single button, pressed while the compass is out; with a shelf to choose
          // from, no cell at all: the column stands open on the bar's own row
          const angleTxt = ui.angle != null ? `${Math.round(ui.angle)}°` : null
          const angleCell =
            menuIn <= 0
              ? null
              : angleTxt
                ? { text: angleTxt, kind: "angle", lit: !!ui.games?.length || !!ui.anglePending, fade: menuIn } // …pressed until the strike confirms it
                : !ui.gameCount
                  ? { text: "new", kind: "angle", lit: !!ui.newPressed, fade: menuIn }
                  : null
          drawBar([
            { text: TITLE, kind: "title", lit: !!ui.helpers?.length },
            ...(meCell ? [meCell] : []),
            ...(angleCell ? [angleCell] : [])
          ])
          if (morphing && meCellRect && ui.me.npubFull) {
            // …and the key itself, fading out of the closing box (clipped to it)
            const a = fadeIn * mix(foundBreath, 1, stillU) * (1 - smooth01(shrink * 2))
            if (a > 0.002) {
              ctx.save()
              ctx.beginPath()
              ctx.rect(meCellRect.left, meCellRect.top, meCellRect.w, meCellRect.h)
              ctx.clip()
              ctx.font = lineFont({})
              ctx.textAlign = "left"
              ctx.textBaseline = "middle"
              ctx.fillStyle = mixHex("#fff", ink, shrink)
              ctx.globalAlpha = a
              ctx.fillText(ui.me.npubFull, meCellRect.left + padOf({}), meCellRect.top + meCellRect.h / 2)
              ctx.restore()
              ctx.globalAlpha = 1
            }
          }
          drawHelpers(helpersLeft, helpersTop)
          drawMe(meLeft, meTop)
          if (ui.games?.length && menuIn > 0) drawAngles(anglesLeft, anglesTop)
          else listIn("angles", false)
          if (fadeIn < 1 || ui.meWaiting || found < FOUND_STILL_MS + FOUND_SHRINK_MS + MENU_IN_MS) intakeAnim = true
          // THE ANGLE PHASE: the compass picker (lib/setup/angle.js) draws on the
          // ring at rest — the game's own dial — in the glow; the reading, the
          // strike and the wheel are its own. Once the ceremony has played out
          // THE FINISHED TILE IS THE WAY IN: it takes the angle's own hue under
          // your hand and the wake mark stands on the player (see angle.js) —
          // there is no sign to click besides it.
          if (ui.pick) ui.pick.draw(ctx, L, { ink: glow, surface: "#000" }) // …its reading's circle hides the ring's dots with the ground
        }
      }
      // …and our cursor, unless it's on the picker's reading: the circle it lit
      // is the mark for that spot
      onLayer("cursor", () => {
        if (ui.pick?.onReading) return
        // …and while aiming it is PULLED with the snap (2026-09-04): onto the
        // angle's dot, fading into the reading's circle there
        const cu = ui.pick?.cursor
        if (cu) cursorDot(ctx, cu, "#e8eaf2", "#000", cu.alpha)
        else cursorDot(ctx, ui.pointer, "#e8eaf2", "#000")
      })
      return
    }

    // ── STATIC-SCENE CACHE (so animating the ring doesn't re-render the world) ──
    // With the menu settled — no pending action, no camera glide — everything BENEATH
    // the foreground (world, backdrop, clock, badges, punch-out) is driven only by the
    // fields stamped below. The whole live layer (ring, labels, card, logs, cursor dot)
    // draws POST-capture via drawMenuForeground, so the pointer is deliberately NOT in
    // the stamp: moving the mouse over the settled menu re-blits the cache and redraws
    // only the foreground. A full render happens only when a stamped field changes
    // (crossing onto a different skill/badge, an action, open/close, resize, theme).
    // …and NOT while the skill-focus ease runs: the fan fades THROUGH the
    // stamp's fields (the first post-deselect frame cached an empty fan and
    // re-blitted it until the next stamp change — sleep/play seemed gone)
    // …and never through a SHOT: the world pass is where the arrow and the
    // breaking wall draw, and this path skips it entirely
    const menuIdle =
      !!ui.menu && menuOpen01 === 1 && !ui.pending && !camAnimating() && focusVal === focusTgt && !menuGrowing() && !shotOn &&
      !endSweeping() && // …nor while a clock mark travels: a bite pushes the meal mark on, and a cached dial froze it at the start of its sweep
      !logFlashing() // …nor while the bar's action flash fades
    const cv0 = ctx.canvas
    const menuStamp = menuIdle
      ? [
          sim.worldStamp(), sim.day(), Math.round(sim.dayBudget() - sim.energy()),
          Math.round(cam.x), Math.round(cam.y), cv0.width, cv0.height, surface, ink,
          // the clock's lesson-cost preview draws pre-capture from the hovered action
          ui.skillHover?.skill || "", ui.skillHover?.kind || "", ui.skillHover?.action || "",
          // …and so does a hovered GROUND YIELD's take: the corner rows are live
          // with the menu open too, so an unstamped hover would bake one clock and
          // re-blit it while the pointer walked the row
          ui.groundHover ?? -1,
          // …AND ITS ARRIVAL: the preview dots grow in over PREVIEW_IN_MS and the
          // clock is part of this cached scene — unstamped, the hover would bake
          // one frame at scale ~0 (no dots at all) and re-blit it forever. Stamped,
          // the scene re-bakes while they grow and settles once they land.
          Math.round(arriveVal() * 50),
          ui.menu.focusId ?? "", ui.menu.openId ?? "", ui.menu.skill ?? "",
          // the title bar's two buttons invert under the pointer, and they're
          // drawn INTO the cached scene — so the hover has to be part of its stamp
          ui.pointer && ui.pointer.y < 96 ? `${Math.round(ui.pointer.x)},${Math.round(ui.pointer.y)}` : "",
          Math.round((ui.veil || 0) * 50), // a dip is baked into the scene, so it can't be cached through one
          // …and so is the whole BAR: opening the days, the log's head row, the
          // replay transport, looking back. Without these the cache happily
          // reused a picture of the bar as it was, and a menu you opened while
          // the radial menu was up simply never appeared.
          [
            ui.days ? ui.days.length : 0,
            ui.dayHover ?? "",
            ui.logsOpen ? 1 : 0,
            ui.logHover ?? "",
            ui.replay ? 1 : 0,
            ui.playing ? 1 : 0,
            ui.browsing ? ui.browsing.day + ":" + ui.browsing.at : "",
            ui.helpers ? ui.helpers.length : 0,
            ui.meOpen ? 1 : 0
          ].join(",")
        ].join("|")
      : ""
    if (menuIdle && menuScene && menuSceneStamp === menuStamp) {
      ctx.save() // blit pixel-exact in backing-store space — a dpr-transformed drawImage
      ctx.setTransform(1, 0, 0, 1, 0, 0) // resamples at fractional DPRs (soft text flicker)
      ctx.drawImage(menuScene, 0, 0)
      ctx.restore()
      drawMenuForeground() // ring + labels + card + logs + cursor dot — the live layer
      drawCornerBtns() // …and the corner buttons: this path skips the world pass, and
      // without them queued here they blinked out on every cached frame
      return
    }

    const castShadow = (ctx, on) => {
      if (on && !isNight) {
        ctx.shadowColor = `hsla(${sunDeg}, 55%, 32%, 0.65)`
        ctx.shadowOffsetX = -Math.sin(sunRad) * sunLen
        ctx.shadowOffsetY = Math.cos(sunRad) * sunLen
        ctx.shadowBlur = 3
      } else {
        ctx.shadowColor = "transparent"
        ctx.shadowOffsetX = ctx.shadowOffsetY = ctx.shadowBlur = 0
      }
    }

    const wInset = 1 - (3 + 2 * WALL_GAP * size) / (Math.sqrt(3) * size)
    // how far a wall runs ON past the inset corner to reach the tile's boundary
    // (a pushed-in side is shorter by exactly this at each end) — see the walls
    const wallRun = size * (1 - wInset)
    // corner index → the two sides meeting there, straight from the
    // orientation's own table; wallNext is the OTHER one — the side that would
    // carry a wall's end on around the corner
    const wallCorner = {}
    for (let d = 0; d < 6; d++) for (const ci of disp().edgeCorners[d]) (wallCorner[ci] = wallCorner[ci] || []).push(d)
    const wallNext = (ci, d) => wallCorner[ci].find(e => e !== d)
    // the drawn stretch of ONE wall, off a tile's already-inset corners: its own
    // side, carried on past each end to the tile's boundary wherever this tile's
    // next side does not continue it. The wall pass draws every wall this way,
    // and the gate's shot and the shadows both need that same line to the pixel.
    const wallSeg = (cw, bits, d) => {
      const [ca, cb] = disp().edgeCorners[d]
      const A = cw[ca]
      const B = cw[cb]
      const l = Math.hypot(B.x - A.x, B.y - A.y) || 1
      const ex = (B.x - A.x) / l
      const ey = (B.y - A.y) / l
      const aRun = (bits >> wallNext(ca, d)) & 1 ? 0 : wallRun
      const bRun = (bits >> wallNext(cb, d)) & 1 ? 0 : wallRun
      return [
        { x: A.x - ex * aRun, y: A.y - ey * aRun },
        { x: B.x + ex * bRun, y: B.y + ey * bRun }
      ]
    }
    // the trail is the full record of the day's walk — backtracking appends, so
    // it never truncates on hover; the in-flight ghost overrides it mid-wait.
    const trail = ui.pending?.ghostTrail || v.trail

    // the frontier's own dots — the discovery marks, drawn over the night below
    const dots = sim.reachableDots()
    // (THE YEAR'S SKY draws with the clock again — see drawClock. It lived
    //  here, under the world, 2026-08-29→30: tiles occluded the figures and
    //  the night veil swallowed them, while the menu ring stayed above the
    //  world — the same element flipping layers at the handoff. Above, night-
    //  bright, and layer-matched with the ring is the settled answer.)

    // ── THE GROUND: the found world, drawn by the GPU map (lib/glmap.js) at
    // this frame's camera and zoom and laid down over the fog's coat, under
    // everything else the world draws. Its lines scale with the tile from the
    // view's 1:1 unit, and its walls take the sun's shadow as it stands now.
    {
      const tMap = perfNow()
      if (ground) {
        groundSync()
        // its camera is the world point (in tile radii) at the canvas's
        // middle: the frame's own middle sits below the status line
        const gCam = { x: (L.w / 2 - frame.cx + cam.x) / size, y: (L.h / 2 - frame.cy + cam.y) / size }
        const now = performance.now()
        currentShown = ground.currentInView({ cam: gCam, zoom: size, width: L.w, height: L.h })
        if (currentShown) currentT += Math.min(0.1, (now - currentAt) / 1000)
        currentAt = now
        ground.draw({
          cam: gCam,
          zoom: size,
          unit: uiSize,
          width: L.w,
          height: L.h,
          dpr: ctx.canvas.width / L.w,
          startDeg: o.startDeg,
          ground: mixHex(surface, ink, 0.05), // the bare ground, under a tile with no dress
          ink,
          ripple: RIVER_RIPPLE,
          fog: { ink: nightInk, surface: nightSurface },
          shadow: sunShadow({ isNight, sunRad, sunLen, sunDeg }),
          seats: false, // the board centres' stacks are the world pass's own
          drift: currentT,
          // the tile you stand on and, while the step plays, the one you left
          // (their middles, in the map's own tile radii): their regrow clocks
          // are drawn over the map, with the tile's drying clock (ringStack)
          me: mapMid(v.player),
          left: stepFrom && mapMid(stepFrom)
        })
        groundBlit(ctx)
      }
      perfAdd("map", tMap)
    }

    // ── THE GATE, ON ONE RAY ────────────────────────────────────────────
    // Worked out once a frame whether or not the shot is running, because three
    // separate things hang off it and they must agree to the pixel: the ANGLE
    // LINE is cut at this wall until it comes down, the SHOT breaks it here, and
    // the ARROW comes to rest across it. All of it is the seed angle's own
    // ray, which is why they can be one computation at all.
    // It belongs to HOME'S PLANE, not to the board you happen to be standing on:
    // the arrow stays in its doorway when you walk out through it. So nothing
    // here asks for home's tile. The doorstep is the angle's own (the same
    // gateEdgeFor the sim sealed it with) and whether it is open is its wall bit —
    // the bit IS the gate, cleared by the one thing that opens it — and both read
    // the same from any board on that plane. Null on any other plane, where
    // those coordinates are somewhere else entirely.
    const gate = (() => {
      if (sim.depth() !== BASE_DEPTH + 1) return null
      const g = gateEdgeFor(sim.angle())
      const h = g.k.split(",").map(Number) // home sits at the origin, so the doorstep's offset IS its global hex
      const c = hexToPixel(L, h[0], h[1], size)
      const cw = hexCorners(c.x, c.y, size * wInset, o.startDeg)
      // the runs read against the wall AS IT STOOD — the gate's own bit is put
      // back, so the stretch ends exactly where the ground had it ending
      const [P0, P1] = wallSeg(cw, sim.wallsAt(h) | (1 << g.side), g.side)
      // WHERE THE RAY MEETS THE WALL — the line's own end while the board is
      // sealed, and the place the arrow lands. This edge is the gate BECAUSE the
      // ray leaves through it, so the crossing is always out in front and never
      // behind. It can sit a WHISKER past a corner: the wall is drawn pushed
      // inward, so on the angles that leave almost exactly through a board corner
      // the ray clears the stretch's end by up to 4% of its length (~1.6px at a
      // 40px tile). The clamp puts the strike on that end, and the wall then goes
      // as one length into its far one.
      const org = hexToPixel(L, 0, 0, size)
      const rad = (sim.angle() * Math.PI) / 180
      const dx = Math.sin(rad)
      const dy = -Math.cos(rad)
      const wx = P1.x - P0.x
      const wy = P1.y - P0.y
      const den = dx * wy - dy * wx
      const s = den ? Math.min(1, Math.max(0, ((P0.x - org.x) * dy - (P0.y - org.y) * dx) / den)) : 0.5
      const at = { x: P0.x + wx * s, y: P0.y + wy * s }
      // …AND WHERE THE ARROW COMES TO REST: it takes the ANGLE TILE'S OWN LENGTH,
      // the ray's whole chord through the doorstep — head at the far side, where
      // the ray carries on toward home, nock at the near one, which is the wall it
      // came through. So the arrow spans the doorway and nothing about it is an
      // arbitrary number: the tile it went into says how long it is.
      // (Clipped against the tile's three axes — the same test its own hexagon is
      // drawn from.) A median world gives 1.65 of a tile's radius and the longest
      // 2.0; the 36 angles of 360 that leave almost through a CORNER cut a chord
      // barely there at all, and the floor is what keeps a head from standing on
      // no shaft.
      let lo = -Infinity
      let hi = Infinity
      const hIn = (size * Math.sqrt(3)) / 2 // the tile's inradius: its three axes bound it
      for (let k = 0; k < 3; k++) {
        const a = ((o.startDeg + 30 + k * 60) * Math.PI) / 180
        const nx = Math.cos(a)
        const ny = Math.sin(a)
        const off = (org.x - c.x) * nx + (org.y - c.y) * ny
        const run = dx * nx + dy * ny
        if (Math.abs(run) < 1e-9) continue // the ray runs parallel to this pair of sides
        const t1 = (-hIn - off) / run
        const t2 = (hIn - off) / run
        lo = Math.max(lo, Math.min(t1, t2))
        hi = Math.min(hi, Math.max(t1, t2))
      }
      const span = lo <= hi ? Math.max(hi - lo, size * SHAFT_MIN) : size * SHAFT_MIN
      const head = lo <= hi ? { x: org.x + dx * lo, y: org.y + dy * lo } : at
      return { h, side: g.side, open: !((sim.wallsAt(h) >> g.side) & 1), P0, P1, org, dx, dy, at, head, span }
    })()
    // the shot's own reading of it, once (null when nothing is playing)
    const shot = shotOn && gate ? { ...gate, ...shotPhase() } : null
    // …and THE ARROW STANDING IN IT, which is simply what an open gate looks like.
    // Worked out here rather than at the draw because THE LIGHT IS ON ITS TIP and
    // the veil goes down long before the arrow does: one pose, read twice, so what
    // is lit and what is drawn can never be a frame apart.
    const arrow = (() => {
      if (!gate || !gate.open) return null
      const b = easeOutQuart(shot ? shot.bury : 1)
      const back = shot ? Math.hypot(L.w, L.h) * (1 - shot.fall * shot.fall) : 0
      // far out on the ray, onto the wall, then through it to its rest
      const tip = {
        x: gate.at.x + gate.dx * back + (gate.head.x - gate.at.x) * b,
        y: gate.at.y + gate.dy * back + (gate.head.y - gate.at.y) * b
      }
      // …shortening from the flight's own length to the angle tile's as it goes in.
      // NEVER DRAWN LONGER THAN AT 1x: zoomed in, the head keeps its place and
      // the shaft gives way from the tail (`short`). Only the DRAWN lengths take
      // it — the hold below still reckons in the tile's own lengths, so it locks,
      // gives and throws on the same stretch of travel at every zoom
      const short = Math.min(1, 1 / zw)
      const len = size * SHOT_LEN + (gate.span - size * SHOT_LEN) * b
      const dir = { x: -gate.dx, y: -gate.dy } // nock to head: down the ray, toward home
      // AT REST IT KEEPS TO THE CLOCK RING. Walk off and the doorway slides out
      // past the ring like everything else — the arrow does not. It LOCKS on the
      // ring at the DOORWAY'S BEARING from the frame centre, tip just inside,
      // and from there its body goes one for one with how far the doorway has
      // drawn past it, turning to face the doorway as it shortens; at the
      // shortest shaft a head can stand on it is THROWN out past the ring along
      // that bearing and stands there, tail at level four (one dial step past
      // the clock's own three), the shaft at its shortest, facing the doorway.
      // (It used to lock where the angle RAY crosses the ring — but near home
      // the ray runs almost along the ring, crossing it twice close together,
      // and a drag flipped the tip between the crossings.) It is a direction
      // only — nothing to click. `held` is that pose, for the drawing; `tip`
      // stays in the doorway, and so does the light.
      const held = (() => {
        if (shot) return null
        const C = { x: frame.cx, y: frame.cy }
        const R = dialRadius(uiSize)
        const R_IN = R - SHOT_W * pathK // the lock: tip just inside the ring
        const d = Math.hypot(tip.x - C.x, tip.y - C.y)
        if (d <= R_IN) return null
        const uA = Math.atan2(tip.y - C.y, tip.x - C.x) // the doorway's bearing from the centre
        const f = { x: Math.cos(uA), y: Math.sin(uA) } // …facing it
        const on = r => ({ x: C.x + f.x * r, y: C.y + f.y * r }) // on that bearing, r out
        const drag = d - R_IN // how far the doorway has drawn past the lock
        const minLen = size * SHAFT_MIN
        const give = Math.max(0, len - minLen) // the shaft the body has to lose
        if (drag <= give) {
          // HELD: tip locked, the body shortening one for one, turning to face the doorway
          const a0 = Math.atan2(dir.y, dir.x)
          const a = a0 + Math.atan2(Math.sin(uA - a0), Math.cos(uA - a0)) * easeOutQuart(give ? drag / give : 1) // the short way round
          return { tip: on(R_IN), dir: { x: Math.cos(a), y: Math.sin(a) }, len: (len - drag) * short }
        }
        // THROWN: out past the ring over the next half tile, TAIL landing at level four
        const HU = dialHU(uiSize)
        const v = easeOutQuart(Math.min(1, (drag - give) / (ARROW_OUT * HU)))
        const p = on(R_IN + (R + ARROW_OUT * HU - R_IN) * v)
        const shown = minLen * short
        return { tip: { x: p.x + f.x * shown * v, y: p.y + f.y * shown * v }, dir: f, len: shown }
      })()
      return { tip, len: len * short, dir, held }
    })()
    // WHAT STOPS A LIGHT STANDING HERE — every wall within its reach, as the
    // segments the eye sees. The sim is the whole authority: a side is a blocker
    // because it carries a wall bit, so the moment a gate opens its stretch is
    // gone from this list and the light goes through the doorway. This is the one
    // place anything that casts a shadow ever has to be added.
    // …EXCEPT WHILE THE SHOT IS STILL CARRYING THE GATE'S OWN STRETCH. The sim
    // clears that bit the instant the last tile is found — three quarters of a
    // second before the arrow reaches it — and for that stretch the wall is still
    // there to look at. Light must not get through a wall you can still see, so
    // the shot lends its bit back for exactly as long as it is drawing it.
    // (Declared down here, below `gate` and `shot`, so it closes over values that
    // already exist rather than ones the frame has yet to reach.)
    const occlude = (x, y, tiles) => {
      const here = pixelToHex(L, x, y, size)
      const standing = shot && shot.bury < 1 ? gate : null
      const out = []
      for (const d of Hex.range(Math.ceil(tiles) + 1)) {
        const h = [here.q + d[0], here.r + d[1]]
        const lend = standing && h[0] === standing.h[0] && h[1] === standing.h[1] ? 1 << standing.side : 0
        const bits = sim.wallsAt(h) | lend
        if (!bits) continue
        const c = hexToPixel(L, h[0], h[1], size)
        const cw = hexCorners(c.x, c.y, size * wInset, o.startDeg)
        for (let i = 0; i < 6; i++) if ((bits >> i) & 1) out.push(wallSeg(cw, bits, i))
      }
      return out
    }
    // WHERE THE ANGLE LINE BEGINS. Sealed, it does not come inside at all — it
    // runs from the wall out, so the one line on the map has been ending at the
    // exact spot the arrow will hit since the first day, and nothing says why.
    // The breach lets it in: it runs off the break to the middle behind the
    // shaft, and from then on the ray reaches home. (Setup settled this at the
    // loose — the angle is the part standing OUTSIDE the shape and the inner half
    // is simply never drawn; this is the game agreeing with the screen it grew
    // out of.) null = start at the origin, which is every other board's answer.
    const rayFrom = (() => {
      if (!gate || (gate.open && !shot)) return null
      if (!gate.open) return gate.at
      const e = easeOutQuart(shot.run)
      return { x: gate.at.x + (gate.org.x - gate.at.x) * e, y: gate.at.y + (gate.org.y - gate.at.y) * e }
    })()

    // THE GATE'S STRETCH while the shot runs. The sim clears the bit the moment
    // the last tile is found, so the ground drops the wall on the very next frame —
    // from there the shot carries it: whole until the arrow lands, then BROKEN AT
    // THE MARK, each half drawn into its own end and gone. Right on top of the
    // ground layer, in the wall pass's own ink, weight and round caps, so the
    // hand-off has nothing to see and the light and the night fall on it the same.
    if (shot) {
      const b = easeOutQuart(shot.bury)
      if (b < 1) {
        const { P0, P1, at } = shot
        ctx.strokeStyle = ink
        ctx.globalAlpha = 1
        ctx.lineWidth = 3 * zw
        ctx.lineCap = "round"
        castShadow(ctx, true)
        ctx.beginPath()
        ctx.moveTo(P0.x, P0.y)
        ctx.lineTo(at.x + (P0.x - at.x) * b, at.y + (P0.y - at.y) * b)
        ctx.moveTo(P1.x, P1.y)
        ctx.lineTo(at.x + (P1.x - at.x) * b, at.y + (P1.y - at.y) * b)
        ctx.stroke()
        castShadow(ctx, false)
        ctx.lineCap = "butt"
      }
    }

    // A WALL FALLING FROM AFAR (RULES 93): each felled edge whole until its
    // arrow lands, then broken at the mark into its ends, in the wall pass's own
    // ink and weight; the arrow down its line from the tile just found, fading
    // as it goes in
    if (crumbOn && crumbList) {
      const { fly, brk } = crumbPhase()
      const b = easeOutQuart(brk)
      for (const c of crumbList) {
        const hc = hexToPixel(L, c.home[0], c.home[1], size)
        const cw = hexCorners(hc.x, hc.y, size * wInset, o.startDeg)
        const [P0, P1] = wallSeg(cw, sim.wallsAt(c.home) | (1 << c.side), c.side)
        const at = { x: (P0.x + P1.x) / 2, y: (P0.y + P1.y) / 2 }
        ctx.strokeStyle = ink
        ctx.lineCap = "round"
        if (b < 1) {
          ctx.globalAlpha = 1
          ctx.lineWidth = 3 * zw
          castShadow(ctx, true)
          ctx.beginPath()
          ctx.moveTo(P0.x, P0.y)
          ctx.lineTo(at.x + (P0.x - at.x) * b, at.y + (P0.y - at.y) * b)
          ctx.moveTo(P1.x, P1.y)
          ctx.lineTo(at.x + (P1.x - at.x) * b, at.y + (P1.y - at.y) * b)
          ctx.stroke()
          castShadow(ctx, false)
        }
        if (brk < 1) {
          const fp = hexToPixel(L, c.far[0], c.far[1], size)
          const e = easeInOut(fly)
          const tip = { x: fp.x + (at.x - fp.x) * e, y: fp.y + (at.y - fp.y) * e }
          const l = Math.hypot(at.x - fp.x, at.y - fp.y) || 1
          const ux = (at.x - fp.x) / l
          const uy = (at.y - fp.y) / l
          const len = Math.min(size * SHOT_LEN, l * e + size * 0.3)
          ctx.globalAlpha = 1 - easeOutQuart(brk)
          ctx.lineWidth = SHOT_W * zw
          ctx.beginPath()
          ctx.moveTo(tip.x - ux * len, tip.y - uy * len)
          ctx.lineTo(tip.x, tip.y)
          ctx.stroke()
          arrowBarbs(ctx, tip.x, tip.y, ux, uy, size * 0.3)
        }
        ctx.globalAlpha = 1
        ctx.lineCap = "butt"
        ctx.lineWidth = 1
      }
    }

    // built CAMPS — a small tent over their tile (a handful at most, so the
    // dynamic layer carries them; they're resting places, worth spotting)
    for (const cmp of sim.camps()) {
      const cp = hexToPixel(L, cmp[0], cmp[1], size)
      if (cp.x < -size || cp.x > L.w + size || cp.y < -size || cp.y > L.h + size) continue
      ctx.strokeStyle = ink
      ctx.lineWidth = 1.5 * zw
      ctx.globalAlpha = 0.9
      ctx.beginPath()
      ctx.moveTo(cp.x - size * 0.3, cp.y + size * 0.2)
      ctx.lineTo(cp.x, cp.y - size * 0.28)
      ctx.lineTo(cp.x + size * 0.3, cp.y + size * 0.2)
      ctx.closePath()
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    // THE BOATS — each a hull on the water where you left it. You need to see
    // them: the whole game of owning one is knowing where it is (DESIGN.md,
    // *Rivers*), and a vehicle you can't find is a vehicle you don't have.
    {
      // mid-move the sim hasn't been told yet (the action lands on arrival), so
      // the controller reports the boats' LIVE moorings and banks; raftSpot puts
      // the one under you with you and the rest against the banks you left them
      // by. Asleep, the dream has them where the day relived has them
      const w = walkerOf(ui)
      const list = ui.pending?.boats || sim.boats()
      const placed = dreamP ? dreamBoats || [] : list.map(b => ({ kind: b.kind, p: raftSpot(b.at, b.shore, w, raftK, boatRidden(b, list, w)) }))
      // …each drawn as ITS OWN GLYPH: the same icon the build menu offers, so
      // what you build and what floats out there are one drawing — raftR big
      for (const { kind, p } of placed) {
        const rp = hexToPixel(L, p[0], p[1], size)
        if (rp.x > -raftR && rp.x < L.w + raftR && rp.y > -raftR && rp.y < L.h + raftR) drawBoat(ctx, kind, rp.x, rp.y, raftR, ink)
      }
    }

    // (REGROW clocks on tiles you've gathered are part of the ground — the
    // GPU map draws them with each tile.)

    // FORAGE map (node dots + regrow rings on tiles you haven't gathered) is
    // deliberately NOT drawn: knowing a tile's yield at a glance is a tech to
    // be earned/learned later (see VISION.md), not a free perk. For now you
    // learn a tile's yield only by standing on it (the info card shows it).

    // WHAT LIES ON A TILE is drawn as the things themselves (drawThings), each
    // pile on its own triangle (RULES 97) — in global coords (RULES 29: what
    // you put down stays where you put it, anywhere), so every depot in the
    // viewport shows, not just the home board's cells.
    // `latA` is the lattice's switch as the clocks read it. THE MENU'S TILE IS
    // AT THE LATTICE'S LEVEL whatever its zoom.
    const latA = Math.max(menuOpen01, lat)
    const triH = (size * S3) / LATTICE // a lattice triangle's height
    // THE BED (RULES 100): its two triangles on home's middle tile, its middle
    // on screen, and the length a figure lying on it has
    const bedOf = sim.bed()
    const bedMid = (() => {
      const m = bedOf.tris.map(t => triAt(bedOf.at, t)).reduce((a, b) => [a[0] + b[0] / 2, a[1] + b[1] / 2], [0, 0])
      return hexToPixel(L, m[0], m[1], size)
    })()
    const bedLen = triH * 1.7
    const onBed = eq(v.player, bedOf.at) && sim.spot() === SPOT_C // where you lie down when you sleep at home
    // EVERYTHING THAT STANDS OR LIES ON THE TILES — the bed, the buildings, what
    // lies there, your tile's yields — is ONE drawing (drawThings), made twice while
    // the menu is up or closing: here for the whole map, and again for your own
    // tile alone (`only`) once the menu's tile has laid its ground back over
    // the trail and the hover, which buries what was drawn here.
    // WHILE THE LATTICE SHOWS, what stands on it — the bed, the buildings, the
    // things lying on their triangles, your tile's yields — waits for you and
    // the seated figures, and they all draw together, the higher on the screen
    // the farther back (see the standing pass); at 1x each draws here, under
    // you. `only` (the menu's own redraw of your tile) never waits.
    const standing = []
    const drawThings = (only = null) => {
      const put = (y, draw) => (!only && latticeIn ? standing.push({ y, draw }) : draw())
      const stashes = sim.stashes() // every tile's piles
      // THE LIGHTS THE THINGS STAND UNDER, the figures' own: the sun by day —
      // its shadows away from it and longer toward the horizon, in the walls'
      // colour — and by night the moon while it is up, fainter as it wanes.
      // Each is the lean of its shadows, their colour, and how strongly it
      // shades (lib/things.js). The lamp throws your own shadow only.
      const nightFall = Math.min(1, -sunAlt / NIGHT_FALL)
      const lights = !isNight
        ? [{ x: -Math.sin(sunRad) * SHADOW_LEN * dayExtreme, y: Math.cos(sunRad) * SHADOW_LEN * dayExtreme, colour: `hsla(${sunDeg}, 55%, 32%, 0.65)`, k: 1 }]
        : moon.isUp && moon.illum > 0
          ? [{ x: -Math.sin(moon.moonAngle) * SHADOW_LEN * (1 - Math.min(1, moon.alt)), y: Math.cos(moon.moonAngle) * SHADOW_LEN * (1 - Math.min(1, moon.alt)), colour: `rgba(0,0,0,${(MOON_SHADOW * moon.illum * nightFall).toFixed(3)})`, k: MOON_SHADE * moon.illum * nightFall }]
          : []
    // WHAT IS ON THE TILES IS THE THINGS THEMSELVES — the bed, the buildings,
    // what lies there, and (on the tile you stand on, whose yields you know)
    // what grows there: no ring or mark stands in for any of them. A thing with
    // a drawing of its own (lib/things.js) is that, lit as the figure is
    // (`lights`); one without wears its flat icon in its place.
    // UP CLOSE, where the lattice shows, each is on its own triangles at its
    // true size. PULLING OUT THEY GROW AND GATHER (thingNear): with the whole
    // board in view a tile shows up to seven of them, one in its middle and six
    // round it, each in the place nearest where it truly is. Only a tile with
    // more leaves any out, and THE ESSENTIAL stay — a building (the first
    // of THING_ORDER first) over what is ready to take, that over what lies
    // there (the bigger pile first), that over what is growing back — the rest
    // shrinking into the nearest of those. Nothing switches: every thing
    // glides between its place and where it truly is, and scales all the way.
    // On the tile you stand on they fade as your head takes the tile over. THE
    // MENU'S TILE IS AT THE LATTICE'S LEVEL whatever its zoom: everything
    // where it is.
    {
      const e = size / LATTICE // a lattice edge
      const iconSide = (triH * 1.6) / 3 // a flat icon at its true size: inside its triangle
      const BUILD_FIT = { "cooking fire": 1 / 2, "drying rack": 1 / 2, "tanning rack": 1 / 2, "charcoal pit": 1 / 2, larder: 2 / 3, "garden plot": 1, "fish weir": 1 / 2 } // a building's icon: its shape's inradius, in triangle heights
      const near = mix(thingNear(size / uiSize), 1, menuOpen01)
      const px = c => hexToPixel(L, c[0], c[1], size)
      const middle = (g, tris) => (tris ? tris.map(t => triAt(g, t)).reduce((m, c) => [m[0] + c[0] / tris.length, m[1] + c[1] / tris.length], [0, 0]) : g)
      // a thing, painted with its ground middle at (x, y), `k` times its true size
      const paint = (t, x, y, k, alpha) => {
        if (hasThing(t.what)) drawThing(ctx, t.what, x, y, e * k, t.colour || ink, surface, alpha * (t.faint ? 0.45 : 1), lights)
        else if (t.what) {
          const side = t.side * k
          ctx.save()
          if (t.building && !isNight && dayExtreme > 0) {
            const reach = side * 0.35 * dayExtreme // a building's icon casts the sun's shadow: away from it, longer toward the horizon
            ctx.shadowColor = `hsla(${sunDeg}, 55%, 32%, 0.65)`
            ctx.shadowOffsetX = -Math.sin(sunRad) * reach * (ctx.getTransform().a || 1)
            ctx.shadowOffsetY = Math.cos(sunRad) * reach * (ctx.getTransform().a || 1)
            ctx.shadowBlur = side * 0.08 * (ctx.getTransform().a || 1)
          }
          ctx.globalAlpha = alpha * (t.faint ? 0.35 : t.building ? 0.95 : 0.9)
          const drawn = itemIconInk(t.what) // its INK centred on the point, not its frame (a drawing rarely fills it evenly)
          drawItemIcon(ctx, t.what, x - side / 2, y - side * ((drawn.top + drawn.bottom) / 2), side, t.colour || ink) // (it draws from its top-left corner)
          ctx.restore()
        } else {
          // (a kind with neither a drawing nor an icon: a small ring where it lies)
          ctx.strokeStyle = ink
          ctx.lineWidth = 0.75 * zw
          ctx.globalAlpha = 0.85 * alpha
          ctx.beginPath()
          ctx.arc(x, y, triH * 0.3 * k, 0, Math.PI * 2)
          ctx.stroke()
        }
        // …and ITS CLOCK round it, up close: a pile drying on a rack, a yield
        // growing back (to an eye that can see one, REGROW_EYE) — the faint
        // socket, and the arc filling clockwise from the top
        const clock = t.dry != null && t.dry < 1 ? t.dry : t.regrow != null && t.regrow < 1 && sim.skillOf("scout") >= REGROW_EYE ? t.regrow : null
        if (clock != null && latA > 0.001) {
          const r = triH * 0.3 * k
          ctx.strokeStyle = ink
          ctx.lineWidth = (t.dry != null ? 0.75 * zw : 1.5 * zw * mix(1, 0.5, latA)) * k
          ctx.globalAlpha = 0.25 * latA * alpha
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.stroke()
          ctx.globalAlpha = 0.85 * latA * alpha
          ctx.beginPath()
          ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, clock))
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }
      // every tile's things: what each is, how much it matters, where it truly is on the screen
      const tiles = new Map()
      const on = (g, t) => {
        if (only && !eq(g, only)) return
        const key = g[0] + "," + g[1]
        if (!tiles.has(key)) tiles.set(key, { g, things: [] })
        tiles.get(key).things.push(t)
      }
      on(bedOf.at, { what: "bed", rank: 3000, p: bedMid })
      for (const b of sim.buildings()) on(b.at, { what: b.what, rank: 3000 - 1 - Math.max(0, THING_ORDER.indexOf(b.what)), p: px(middle(b.at, b.tris)), building: true, side: triH * 1.6 * (b.tris ? BUILD_FIT[b.what] ?? 1 / 3 : 1) })
      // …what lies IN A LARDER is put away: the larder stands for it, nothing lies loose
      const stored = new Set(sim.buildings().flatMap(b => (b.what === "larder" && b.tris ? b.tris.map(t => b.at[0] + "," + b.at[1] + ":" + t) : [])))
      for (const st of stashes) {
        if (!st.n) continue
        for (const p of st.piles) if (!stored.has(st.at[0] + "," + st.at[1] + ":" + p.tri)) on(st.at, { what: hasThing(p.item) ? p.item : iconOf(p.item), rank: 1000 + p.n, p: px(triAt(st.at, p.tri)), side: iconSide, dry: latA > 0.001 ? sim.dryingAt(st.at, p.tri) : null })
      }
      // (you learn a tile's yields by standing on it, so only your own tile shows them — faint where one is not ready: growing back, or wanting a tool you haven't got)
      for (const y of sim.gatherInfo() || []) {
        const ready = y.ready && !y.lacks
        on(v.player, { what: hasThing(y.res) ? y.res : iconOf(y.res) || y.res, rank: ready ? 2000 : 0, p: px(triAt(v.player, y.place.tri)), side: iconSide, faint: !ready, regrow: y.regrow })
      }
      const smooth = t => t * t * (3 - 2 * t)
      const glide = smooth(near)
      const back = smooth(Math.max(0, Math.min(1, (near - THING_MORE[0]) / (THING_MORE[1] - THING_MORE[0])))) // how far the ones left out have come back
      for (const { g, things } of [...tiles.values()].sort((p, q) => p.g[1] - q.g[1])) {
        const c = px(g)
        if (c.x < -2 * size || c.x > L.w + 2 * size || c.y < -2 * size || c.y > L.h + 2 * size) continue
        const C = hexCorners(c.x, c.y, size, o.startDeg)
        // THE PLACES: the tile's middle, and one toward the middle of each of its six sides
        const places = [c, ...C.map((p, k) => ({ x: c.x + ((p.x + C[(k + 1) % 6].x) / 2 - c.x) * (THING_OUT / S3), y: c.y + ((p.y + C[(k + 1) % 6].y) / 2 - c.y) * (THING_OUT / S3) }))]
        for (const t of things) {
          t.box = hasThing(t.what) ? boxOf(t.what) : { mid: [0, 0], span: t.side / e }
          t.off = [(t.p.x - c.x) / size, (t.p.y - c.y) / size] // where it truly is, from the tile's middle, in tile radii
        }
        // THE SEATING: the ones that show gathered — all of them, up to
        // THING_MOST; past that, the ones that matter most — each in a place of
        // its own, as near where they truly are as they can all be (the seating
        // that moves them least in all)
        const tell = o.startDeg + ";" + things.map(t => t.rank + ":" + t.off[0].toFixed(3) + "," + t.off[1].toFixed(3)).join("|")
        if (!SEATS.has(tell)) {
          const who = things.map((_, i) => i).sort((p, q) => things[q].rank - things[p].rank).slice(0, THING_MOST)
          const spots = places.map(p => [(p.x - c.x) / size, (p.y - c.y) / size])
          const moved = (i, k) => (things[i].off[0] - spots[k][0]) ** 2 + (things[i].off[1] - spots[k][1]) ** 2
          let seats = []
          let least = Infinity
          const seat = (n, taken, sum, at) => {
            if (sum >= least) return
            if (n === who.length) {
              least = sum
              seats = at.slice()
              return
            }
            // (its nearer places first: a good seating early spares most of the rest)
            for (const k of spots.map((_, k) => k).filter(k => !(taken & (1 << k))).sort((p, q) => moved(who[n], p) - moved(who[n], q))) {
              at[n] = k
              seat(n + 1, taken | (1 << k), sum + moved(who[n], k), at)
            }
          }
          seat(0, 0, 0, [])
          if (SEATS.size >= 400) SEATS.delete(SEATS.keys().next().value)
          SEATS.set(tell, { who, seats })
        }
        const { who, seats } = SEATS.get(tell)
        const shown = who.map(i => things[i])
        const fade = eq(g, v.player) ? 1 - fig.u * (1 - menuOpen01) : 1
        things
          .map(t => {
            const mine = shown.indexOf(t)
            // (one left out stands with the nearest of those that show, and comes back out of it)
            const host = mine >= 0 ? mine : shown.reduce((b, sh, j) => ((t.p.x - sh.p.x) ** 2 + (t.p.y - sh.p.y) ** 2 < (t.p.x - shown[b].p.x) ** 2 + (t.p.y - shown[b].p.y) ** 2 ? j : b), 0)
            const place = places[seats[host]]
            const full = (THING_FIT * (hasThing(t.what) ? 1 : 0.6)) / t.box.span // how big it stands in its place (a flat icon standing in stays smaller than a drawn thing)
            // in its place its drawing's middle is on the place's; from there to where it truly is, and down to its true size
            return { t, x: mix(place.x - t.box.mid[0] * e * full, t.p.x, glide), y: mix(place.y - t.box.mid[1] * e * full, t.p.y, glide), k: Math.pow(full, 1 - near) * (mine >= 0 ? 1 : back) }
          })
          .filter(it => it.k > 0.04)
          .sort((p, q) => p.y - q.y)
          .forEach(it => put(it.y, () => paint(it.t, it.x, it.y, it.k, Math.min(1, it.k * 2.5) * fade)))
      }
      // …and THE ONE A PLACING HAND HOLDS, at its true size over a faint wash
      // of the triangles it would cover (red where it can't go): in the hand,
      // over it all
      if (!only && ui.placing?.tris) {
        const { what, g, tris } = ui.placing
        const colour = ui.placing.why ? "#c0433a" : ink
        const mp = px(middle(g, tris))
        if (!(mp.x < -size || mp.x > L.w + size || mp.y < -size || mp.y > L.h + size)) {
          ctx.fillStyle = colour
          ctx.globalAlpha = 0.25
          ctx.beginPath()
          for (const t of tris) {
            triCorners(t).forEach(([q, r], k) => {
              const c = hexToPixel(L, g[0] + q, g[1] + r, size)
              k ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)
            })
            ctx.closePath()
          }
          ctx.fill()
          paint({ what, colour, building: true, side: triH * 1.6 * (BUILD_FIT[what] ?? 1 / 3) }, mp.x, mp.y, 1, 0.75)
        }
      }
    }
    // THE TILE YOU STAND ON WEARS ITS CLOCKS as rings round its middle, a small
    // gap apart: its regrow clock inside, and a drying rack's clock outside it
    // (for the least dried of what hangs there). At 1x the outer one lies just
    // inside the tile's outline; as the lattice comes in they grow out until
    // the regrow clock clears the corners, both off the tile. Each clock: a
    // faint socket, and the arc filling clockwise from the top.
    // `k` runs from a tile's small rings (0: in its middle) to these (1): the
    // step onto a tile plays them out, the tile you left plays them back in.
    const ringStack = (g, k) => {
      const sp = hexToPixel(L, g[0], g[1], size)
      const gap = 2 * zw
      const wR = REGROW_PX * zw // the regrow clock's stroke, the map's own
      const wP = 1.5 * zw // the drying clock's
      const rP0 = size * S3 - wP / 2 // touching the outline
      const rP1 = size + gap + wR + gap + wP / 2 // …the regrow clock a gap clear of the corners
      const rP = mix(size * 0.22, mix(rP0, rP1, latA), k)
      const rR = mix(size * 0.28, rP - wP / 2 - gap - wR / 2, k)
      const rD = mix(rP, rP + wP / 2 + gap + wP / 2, k)
      const pileA = mix(1 - latA, 1, k) // (the small ring gives way to the clocks on their own piles)
      const arc = (r, w, share, a) => {
        ctx.lineWidth = w
        ctx.globalAlpha = a
        ctx.beginPath()
        ctx.arc(sp.x, sp.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share)
        ctx.stroke()
      }
      ctx.strokeStyle = ink
      const rg = sim.skillOf("scout") >= REGROW_EYE ? sim.regrowRingAt(g) : null
      if (rg) {
        if (rg.ready) arc(rR, wR, 1, 0.8)
        else {
          arc(rR, wR, 1, 0.15)
          arc(rR, wR, Math.max(0.02, rg.progress), 0.45)
        }
      }
      const here = stashes.some(st => st.n && eq(st.at, g))
      const dry = here ? sim.dryingAt(g) : null
      const drying = dry != null && dry < 1
      if (drying) {
        arc(rD, wP, 1, 0.25 * pileA)
        arc(rD, wP, Math.max(0.02, dry), 0.85 * pileA)
      }
      ctx.globalAlpha = 1
    }
    if (!only || eq(only, v.player)) ringStack(v.player, stepK)
    if (!only && stepFrom) ringStack(stepFrom, 1 - stepK)
    // …and ON ANY OTHER TILE, zoomed out, a drying rack's clock is one ring in
    // the tile's middle (sim.dryingAt): a faint socket, and the arc filling
    // clockwise from the top as the least-dried unit dries — fading as the
    // lattice comes in, where each pile wears its own
    if (latA < 1)
      for (const st of stashes) {
        if (!st.n || (only && !eq(st.at, only)) || eq(st.at, v.player) || (stepFrom && eq(st.at, stepFrom))) continue
        const sp = hexToPixel(L, st.at[0], st.at[1], size)
        if (sp.x < -size || sp.x > L.w + size || sp.y < -size || sp.y > L.h + size) continue
        const dry = sim.dryingAt(st.at)
        if (dry == null || dry >= 1) continue
        const r = size * 0.22
        ctx.strokeStyle = ink
        ctx.lineWidth = 1.5 * zw
        ctx.globalAlpha = 0.25 * (1 - latA)
        ctx.beginPath()
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2)
        ctx.stroke()
        ctx.globalAlpha = 0.85 * (1 - latA)
        ctx.beginPath()
        ctx.arc(sp.x, sp.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, dry))
        ctx.stroke()
        ctx.globalAlpha = 1
      }
    }
    drawThings()

    // the map's light, laid down HERE — right over the ground layer, under
    // everything the player reads and touches. At night the pool of light
    // follows the PLAYER (mid-move, the walking ghost), so the eye is always
    // drawn to them instead of lost in the dark.
    const lightAt = hexToPixel(L, ...(ui.pending?.ghostTile || v.player), size)
    // (THE NIGHT VEIL moved to the END of the world pass, 2026-08-31 — ONE wash
    //  over ground, trail, stacks and player alike, so nothing world-side needs
    //  to react to the light any more. See the mapLight call below the tokens.)
    // THE MENU'S TILE — your own, on the zoomed map, while the menu is up and
    // through its close. Its radius is read early (the stacks pass skips the
    // tile it covers), and it PAINTS further down: above the trail and the
    // hover, so it covers them, and below the stacks and you. The zoom has
    // already made the map's own tile this big, so it is always one world tile.
    const closeR = ui.menu || shrinkP > 0.002 ? size : 0


    // the day's CLOCK, ringing the board — a 12h face (720min = one turn, 00:00 at
    // the top, clockwise). The orbit ring and hour marks are hidden: the SLEEP line
    // rides at the orbit radius and IS the horizon we read. The day draws as a
    // diagonal landscape of dots ABOVE it — sleep at the ring, move a step up,
    // scout + every other action higher still — lifting out of the sleep ring at
    // 00:00. A sparser dot-run rides ahead to where the way home lands; the wake/home/
    // arrival times mark the ring with their label hairlines. Dot = sun (day of year).
    function drawClock() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
      const ink = nightInk // the WHOLE dial rides the night ink (shadowed on purpose —
      // every line, marker, profile and outline below flips light after dark; the
      // sky wheel's figures alone keep the theme ink, passed explicitly as themeInk)
      const R = dialR // the horizon the sun and moon ride
      const cx = sunCentre.x
      const cy = sunCentre.y
      const TAU = Math.PI * 2
      const big = size * 0.4 // the reference length for the height scale + label pads
      const at = (a, rad) => [cx + Math.sin(a) * rad, cy - Math.cos(a) * rad] // 0 = 12 o'clock, clockwise
      // the DAY — drawn ENTIRELY in the horizon's own dots (2026-09-01, was a
      // stroked step-profile): lived minutes lift their dots to height, the
      // way home is the ring's own dots, every minute marked for movement by
      // a thin bare stick up to walk level — striped, not backed, and
      // grounded until lived; free
      // time is the ring lit up. One vocabulary — every mark is a minute, its
      // place is what that minute did, and DENSITY IS CERTAINTY. OFF hides
      // it; the 720-dot horizon and the deadline pin stay either way.
      const SHOW_DAY_LINE = true
      // the orbit ring + hour marks are HIDDEN — the sleep line, riding at the
      // orbit radius, is the horizon we read; the sun/moon still clip against R.
      const now = spent // the minute of the day — the day begins at the wake
      // THE TWO DEADLINES, EACH ITS OWN MARK (2026-09-10, was one pin on
      // whichever bound first): the day's END is the budget, and the MEAL is
      // when you next have to eat (RULES 42). Mixed into one mark they were
      // unreadable — past ~180 tiles the meal clock always binds, so the pin
      // parked at 3h and every day you discovered read as no longer than the
      // last. Apart, the pin shows the day discovery earned you and the meal
      // mark travels through it.
      // …and BED IS THE END (2026-11-13): the pin stands at whichever comes
      // first, the budget's last minute or bed, 18h past the wake. A day longer
      // than that is lit on past the pin (see the allowance), with no mark of its own.
      // …and a hovered EAT shows both of its pushes: the meal clock on by the
      // food's own minutes, and the day's end on by what the bite adds to today
      // (only what the pushed hunger overruns it by), the marks sweeping there and back as you point
      const eatRow = ui.rowMenu?.side === "pack" && ui.rowMenuHover === "eat" ? ui.rowMenu.rows?.find(r => r.id === "eat" && !r.disabled) : null
      const end = Math.min(dayWake + dayBudget + (eatRow?.food || 0), sim.bedDue())
      // …and THE MEAL NEVER OUTRUNS THE END (2026-09-10): a bite pushes the
      // meal clock on by the food's worth, which on a long-fed day lands past
      // the budget — a meal you'd never live to need, drawn as a mark beyond
      // the day's own last minute. Clamped, it rides up to the pin and stops
      // there (hidden under it, by the stacking above), so the day always ends
      // at the pin and the meal is only ever a mark on the way to it.
      const meal = Math.min(sim.mealDue() + (eatRow?.meal || 0), end)
      const nearer = Math.min(end, meal) // …and the one that actually bites first
      // THE DAY'S LANDSCAPE — the actions we take lift dots ABOVE the horizon,
      // each lived minute a dot at its action's HEIGHT. THREE
      // levels only: SLEEP rides AT the orbit radius (h0 — it IS the horizon ring
      // now), MOVE one step up, and SCOUT + every other action (gather, craft,
      // learn, teach…) together on top. (The clock is a 12h face; sleep fills most
      // of the day, so it wraps into one ring at the horizon.)
      const HU = dialHU(size) // one height step between levels (shared — see THE DIAL'S REACH)
      const H = { sleep: 0, move: HU, high: 2 * HU }
      const actHeight = type => (type === "move" ? H.move : H.high) // scout + all others ride h3
      const angleOf = min => (min / 720) * TAU
      // heights ride OUTWARD for the day's first lap and flip INWARD past noon —
      // the 12h face wraps at 720, and the flip keeps the two laps from writing
      // over each other (morning outside the ring, afternoon inside it).
      // THE AFTERNOON STANDS OFF: the MORNING keeps the orbit radius — it IS the
      // horizon — and only the second lap is set LAP_GAP inward, so the two rings
      // read as separate without the horizon itself drifting. Which side of the
      // gap a minute sits on says which half of the day it belongs to.
      // 720 belongs to the AFTERNOON: it sits at the very same angle as 0, so out
      // here it would land on the day's opening mark — two minutes drawn as one.
      // Inward it slots in after the morning's last (719), and the split is even:
      // 0..719 outside, 720..1439 inside, 720 minutes each.
      const radOf = (min, h) => (min >= 720 ? R - (LAP_GAP + h) : R + h)
      const ptOf = (min, h) => at(angleOf(min), radOf(min, h))

      // the lived day's runs — contiguous same-HEIGHT stretches over 0..now
      const runs = []
      {
        const log = sim.log()
        const meta = sim.logMeta()
        let cum = dayWake
        let runH = null
        let runStart = 0
        for (let i = 0; i < log.length; i++) {
          const m = meta[i] || 0
          if (m <= 0) continue
          const h = actHeight(log[i].type)
          if (h !== runH) {
            if (runH != null) runs.push({ from: runStart, to: cum, h: runH })
            runH = h
            runStart = cum
          }
          cum += m
        }
        if (runH != null) runs.push({ from: runStart, to: cum, h: runH })
      }
      // (the STEP-PROFILE walk — plateau arcs, one-minute ramps, the noon
      //  split — left with the stroked line and its band, 2026-09-01: every
      //  dot answers ptOf for itself now, and the flip at noon just happens
      //  between two adjacent dots.)
      // THE DAY'S DOTS (2026-09-01, was drawProfile's stroked line) — a run of
      // per-minute dots over `segs`, each at its segment's height. Whole
      // minutes sit exactly on the horizon grid's angles, so a lifted dot and
      // the ring dot it left are the SAME element apart. `sparse` draws one
      // minute in n (the provisional rhythm — density is certainty);
      // `liftEdge` is NOW: the minute being consumed rises with its own
      // progress, so the lift IS the spend. `hScale` eases a whole day's dots
      // back down onto the ring at wake.
      // ONE stick recipe for the whole dial (2026-09-01): a bare thin ink
      // stick, lived and way-back alike (it wore a black border for a day;
      // removed — the ink alone is the mark).
      const DOT_R = 1.2 // the DIAL'S ONLY DOT SIZE — every mark that isn't a hairline
      // wears it: the pin and the lived day's bars are this dot dragged along a minute
      const STICK_W = 0.6 // the ink stick — a hair over a hairline: thin is what keeps it quiet
      // one HEIGHT rule for every run — the dots, their sticks and the bars all
      // ask this, so a minute can never sit at two heights in one frame
      const hOf = (s, m, hScale, liftEdge) => {
        let h = s.h * hScale
        if (liftEdge != null) h *= Math.max(0, Math.min(1, liftEdge - m))
        return h
      }
      // `scale` sizes the DOTS without touching where they sit — the preview's
      // arrival (see PREVIEW_IN_MS): they grow at their own place, never up to it
      const dotRun = (segs, { sparse = 1, alpha = 0.9, col = ink, hScale = 1, liftEdge = null, scale = 1 } = {}) => {
        if (!segs.length || scale <= 0.01) return
        const hAt = (s, m) => hOf(s, m, hScale, liftEdge)
        ctx.fillStyle = col
        ctx.globalAlpha = alpha
        ctx.beginPath()
        for (const s of segs)
          for (let m = Math.ceil(s.from - 1e-9); m < s.to - 1e-9; m += sparse) {
            const [dx, dy] = ptOf(m, hAt(s, m))
            const r = DOT_R * scale
            ctx.moveTo(dx + r, dy)
            ctx.arc(dx, dy, r, 0, TAU)
          }
        ctx.fill()
        ctx.globalAlpha = 1
      }
      // THE FULL BAR — the DEADLINE PIN's own weight: dot-thick, round-ended,
      // standing from the horizon to a minute's height, its caps doing the work
      // of the dots at both ends. The LIVED day wears it, and that is the whole
      // reading: what you have DONE is the solid thing on the dial, and what is
      // only promised — the hovered action, the trip home — is the light one.
      const barRun = (segs, { sparse = 1, alpha = 1, col = ink, hScale = 1, liftEdge = null } = {}) => {
        if (!segs.length) return
        ctx.beginPath()
        for (const s of segs)
          for (let m = Math.ceil(s.from - 1e-9); m < s.to - 1e-9; m += sparse) {
            const h = hOf(s, m, hScale, liftEdge)
            if (h <= 0) continue // a grounded minute is its dot on the ring, nothing more
            const [x1, y1] = ptOf(m, 0) // rooted ON the horizon
            const [x2, y2] = ptOf(m, h)
            ctx.moveTo(x1, y1)
            ctx.lineTo(x2, y2)
          }
        ctx.strokeStyle = col
        ctx.globalAlpha = alpha
        ctx.lineWidth = DOT_R * 2 // the pin's weight: a dot dragged up its minute
        ctx.lineCap = "round" // …and its round ends — the caps ARE the dots
        ctx.stroke()
        ctx.lineCap = "butt"
        ctx.lineWidth = 1
        ctx.globalAlpha = 1
      }
      // (THE LAST BAND is gone too, 2026-09-01 — the way home's paper backing
      //  became its own BARS: one per minute, dot-thick, hung from the ring to
      //  walk level, drawn in the way-home block below. Still nothing on the
      //  dial fills an area — but at a ~3px minute pitch a long way home is a
      //  close-set comb, which is the point: it should read as a wall of time.)
      // append a segment, merging into the last when it's the same height and butts
      // up against it — so a bridged gap never leaves a redundant vertical/dot
      const pushSeg = (arr, seg) => {
        const last = arr[arr.length - 1]
        if (last && Math.abs(last.to - seg.from) < 0.01 && last.h === seg.h) last.to = seg.to
        else arr.push(seg)
      }

      // THE YEAR'S SKY — the skill wheel as CONSTELLATIONS (shared drawSkillWheel,
      // so it can't drift from the styles test dial). Back ABOVE the world and the
      // night veil (2026-08-30, after a day under them): stars stay night-bright,
      // tiles never swallow the figures, and the layer matches the menu ring's —
      // the same element can't flip z-order across the open/close handoff.
      // Drawn FIRST among the dial's layers: the day's line, sun and moon ride
      // above the stars. SEQUENCED with the menu, never cross-faded: while the
      // menu is up or its ring is still easing home the sky stays out entirely
      // (two figures blending read as a smear). The frame the ring LANDS the
      // constellations simply take its place.
      if (menuTgt !== 1 && menuOpen01 <= 0.001)
        drawSkillWheel(ctx, {
          cx,
          cy,
          R,
          size,
          day: dispDay, // the eased sky-day — the wheel glides over the wake step with the sun
          sunAlt,
          moonIllum: moon.illum,
          // wedge lines keep the THEME ink (on the light theme they melt into the
          // night); the star DOTS ride the bright night ink, and the GLYPHS show
          // faintly in it too — a figure just visible behind its stars
          ink: themeInk,
          dotInk: nightInk,
          glyphInk: nightInk,
          progressOf: i => sim.skillProgress(STAT_NAMES[i]),
          shown: i => skillSeen.has(STAT_NAMES[i]) && levelA(STAT_NAMES[i]) <= 0.001, // one standing out is the ring's to draw
          w: L.w,
          h: L.h
        })

      // THE HORIZON IS 1440 DOTS IN TWO RINGS — one per minute of the DAY, not of
      // the face: the morning's 720 on the orbit radius, the afternoon's 720 set
      // inside it. No stroked ring anywhere; the dots ARE the horizon, and the
      // pair at any angle is that hour's morning and its afternoon. Every
      // whole-minute mark — the day's bars, the way home, the deadline pin — is
      // rooted on its own lap's ring through ptOf. The FREE-TIME stretch (below)
      // is this same grid lit up.
      const horizonDot = m => ptOf(m, 0) // day-minute m's place on its lap's ring
      ctx.fillStyle = ink
      ctx.globalAlpha = 0.25
      ctx.beginPath()
      for (let m = 0; m < DAY_MIN; m++) {
        const [dx, dy] = horizonDot(m)
        ctx.moveTo(dx + DOT_R, dy)
        ctx.arc(dx, dy, DOT_R, 0, TAU)
      }
      ctx.fill()
      ctx.globalAlpha = 1

      // the sun + moon at their day angle, wobbling about the orbit — both CLIPPED
      // to OUTSIDE the orbit ring (the horizon), so each is eclipsed (hidden) once
      // it dips below. Near a NEW moon (illum < ½) the moon crosses IN FRONT of the
      // sun; near FULL it sits behind. They only actually overlap at an eclipse.
      // Drawn UNDER the day's bands and lines, so they rise and set BEHIND the
      // activity — and each wears a GLOW: the sun its own tint (the stronger),
      // the moon a soft --surface halo (inside drawMoon).
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, L.w, L.h)
      ctx.arc(cx, cy, R, 0, TAU, true) // punch out the inside of the orbit → keep only outside
      ctx.clip("evenodd")
      const drawSunDot = () => {
        const gr = 26 // the glow's reach
        const g = ctx.createRadialGradient(sunPos.x, sunPos.y, 0, sunPos.x, sunPos.y, gr)
        g.addColorStop(0, `hsl(${sunDeg} 70% 55% / 0.6)`)
        g.addColorStop(1, `hsl(${sunDeg} 70% 55% / 0)`)
        ctx.globalAlpha = 1
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(sunPos.x, sunPos.y, gr, 0, TAU)
        ctx.fill()
        ctx.fillStyle = `hsl(${sunDeg} 70% 55%)`
        ctx.beginPath()
        ctx.arc(sunPos.x, sunPos.y, 9, 0, TAU) // the SUN OUTSIZES THE MOON (5) — clearly,
        // or the two read as the same body drawn twice
        ctx.fill()
        ctx.strokeStyle = ink // the --text outline, like the moon's
        ctx.lineWidth = 1
        ctx.stroke()
      }
      // the NIGHT surface for the moon's unlit side and halo (2026-08-31): the
      // THEME surface painted a near-new moon's dark side paper-bright on the
      // light theme — every phase read as full. The shadow must be night-dark.
      if (moon.illum < 0.5) {
        drawSunDot()
        drawMoon(ctx, moon, ink, 5, nightSurface)
      } else {
        drawMoon(ctx, moon, ink, 5, nightSurface)
        drawSunDot()
      }
      ctx.restore()

      // (SLEEP's faint baseline arc — and the stand-in horizon circle — are
      //  gone, 2026-08-30: the 720-dot minute ring above IS the horizon now.
      //  The day's line still lifts off it at 00:00.)

      // the LIVED day as contiguous plateaus over 0..now — logged runs, any gap
      // (an in-flight step) bridged at move height
      const litSegs = []
      {
        let cursor = dayWake
        for (const r of runs) {
          if (r.from - cursor > 0.01) pushSeg(litSegs, { from: cursor, to: r.from, h: H.move })
          pushSeg(litSegs, { from: r.from, to: r.to, h: r.h })
          cursor = r.to
        }
        // …and the tail up to NOW. A gap in a lived day is time you were out in
        // it, so it bridges at move height — but the SLEEP sweep is not that: it
        // is the night, and the night IS the horizon. Bridging it at h1 drew the
        // whole ring one level up, above the sleep plateau it should be joining.
        // …at the HEIGHT OF WHAT'S RUNNING: the gap between the last logged minute
        // and now is the action in flight, so in-place work (a gather, a craft, a
        // lesson) rides h3 while it happens rather than popping up when it lands.
        // A gap with nothing pending is time out in the world — move height.
        if (now - cursor > 0.01)
          pushSeg(litSegs, {
            from: cursor,
            to: now,
            h: ui.dayEnd ? H.sleep : ui.pending?.type ? actHeight(ui.pending.type) : H.move
          })
      }

      // the FORWARD preview continues the line ahead of now: the hovered action at
      // its own height, then the WAY HOME at move height — ink, or red once the
      // trip home can no longer beat the deadline.
      let cost = 0
      let previewH = H.move
      let ret = sim.returnCost() // reserve from where we stand (walk to the nearest rest spot)
      // A BOX OF THE MAKE ROWS, under the pointer — a craft, a build, a pot, a
      // take: work you stand still for, so its minutes preview at in-place
      // height exactly as a scout's do, and the way home is untouched — you
      // never leave the tile. The rows own the pointer ahead of the menu and the
      // world (grid.js's onPointerMove returns on them), so this branch leads the
      // chain: otherwise a menu focus left behind would keep answering for the
      // box you're on. (makeLayout is the last drawn frame's.)
      const makeOn = ui.pointer && makeLayout.find(it => it.id && inRect(ui.pointer, { left: it.x, top: it.y, w: it.w, h: it.h }))
      const makeItem = (makeOn && (ui.makes || []).flatMap(g => g.items).find(it => it.id === makeOn.id)) || null
      if (ui.pending) {
        // mid-move: the reserve was solved ONCE at the start, from the tile we're
        // walking to — replayed here, never re-solved per frame
        if (ui.pending.ret != null) ret = ui.pending.ret
      } else if (eatRow?.cost > 0) {
        cost = eatRow.cost // the bite's own minute, in place
        previewH = H.high
      } else if (makeItem?.cost > 0) {
        cost = makeItem.cost
        previewH = H.high
      } else if (ui.menu) {
        if (ui.skillHover?.action) {
          // a hovered learn/teach slot: a lesson's time rises with your level
          cost = ui.skillHover.action === "learn" ? sim.lessonCost(ui.skillHover.skill) : LESSON_COST
          previewH = H.high
        } else {
          // ANY focused button that costs minutes previews on the clock, exactly
          // like hovering a tile: its time ahead of now (in-place work rides high,
          // travel at move height), then the way home from where it would END
          const f = menuNodeById(ui.menu.focusId)
          if (f && !f.disabled && f.cost > 0) {
            cost = f.cost
            previewH = f.high ? H.high : H.move
            if (f.retFrom) ret = sim.returnFrom(f.retFrom)
          }
        }
      } else if (ui.hovered && ui.hoverSpot != null && eq(ui.hovered, sim.view().player) && ui.hoverSpot !== sim.spot()) {
        // another AREA of your own tile: the walk inside it, and the way home
        // from where it would leave you
        cost = sim.standCharge(ui.hoverSpot)
        ret = sim.standBack(ui.hoverSpot)
      } else if (ui.hovered && ui.hoverPath) {
        // …including a hover the reserve REFUSES. That case is the whole point of
        // the overtime warning and it used to be skipped here (`!hoverIllegal`),
        // which is why the red never appeared: every move you're ALLOWED to make
        // is one you can get home from, by construction — the reserve guarantees
        // it — so the only trip that can be late is one the rules won't let you
        // take. Showing it is how you learn where the edge is.
        // (the walk inside the target to a hovered AREA of it is part of the trip)
        cost = sim.pathCharge(ui.hoverPath) + sim.legCharge(ui.hoverPath, ui.hoverSpot ?? null)
        // priced off the ROUTE, not the destination: in the water the way home
        // depends on the bank you came in by (or on the raft being under you),
        // and a bare tile answers Infinity — which used to be drawn as a way
        // home of ZERO, throwing the reserve marker forward on every water hover
        ret = sim.retAfterPath(ui.hoverPath, ui.hoverSpot ?? null)
      } else if (ui.hovered && sim.isFrontier(ui.hovered) && sim.canScout(ui.hovered)) {
        // hovering a scoutable tile: you stand still to look, so home stays from HERE
        cost = sim.scoutChargeAt(ui.hovered)
        previewH = H.high
      }
      if (!isFinite(ret)) ret = 0
      if (!isFinite(cost)) cost = 0 // an area you can't stand on (out in the water, wading) has no walk to preview
      // the trip home can't beat a deadline — a HOVER warning only. Never during a
      // committed move: canMove already guarantees the reserve, so the mid-walk
      // inflight/ghost desync must not flash the clock red as you retrace home.
      // Nor ASLEEP: the hand sweeps on to 23:59 there (restSweep), so `now` runs
      // way past the deadline by design and every comparison to it would scream.
      // The day is over — there is no trip left to be late for.
      // EACH MARK ANSWERS FOR ITSELF (2026-09-10): blow the meal clock with the
      // budget still comfortable and only the MEAL mark reddens.
      const LATE = "#c0433a" // the dial's overtime ink — every mark and minute past a deadline
      const FULL = "#d9822b" // the end pin once food has moved it all it can today (EAT_CAP)
      const warn = !ui.pending && !ui.dayEnd
      const lands = now + cost + ret
      const endOver = warn && lands > end + 1e-9
      const mealOver = warn && lands > meal + 1e-9
      // …and the RED IS PER MINUTE, not per run (2026-09-10, was one flag
      // painting the whole way home): a previewed minute is late if it falls
      // past the nearer mark — the hovered action's own minutes included, which
      // is what a move onto a mountain spends its hour on. Split every previewed
      // run there and the red starts exactly at the mark it crosses.
      const splitRed = segs => {
        const early = []
        const late = []
        for (const s of segs) {
          if (!warn || s.to <= nearer) early.push(s)
          else if (s.from >= nearer) late.push(s)
          else early.push({ ...s, to: nearer }), late.push({ ...s, from: nearer })
        }
        return { early, late }
      }

      // THE JOURNEY IS THE GRID ITSELF (2026-09-01, was one stroked line): the
      // lived day is every minute's dot lifted to its action's height, the
      // minute under the hand rising as it burns. A hovered/focused action
      // continues the dots ahead of now at full density but lighter — spoken
      // for, not yet lived.
      const daySegs = litSegs.slice()
      if (cost > 0) pushSeg(daySegs, { from: now, to: now + cost, h: previewH })
      const arrive01 = previewArrive(cost > 0) // the preview's arrival, ticked once a frame
      // WAKING: the day that just ended SETTLES BACK into the horizon it is
      // about to become — its own dots, heights eased to nothing over WAKE_MS.
      // (The new day has no dots yet; without this the old ones simply vanished.)
      const fall = wakeCollapse()
      if (fall > 0 && lastSegs) {
        if (SHOW_DAY_LINE) {
          dotRun(lastSegs, { hScale: fall })
        }
      } else {
        if (SHOW_DAY_LINE) {
          dotRun(litSegs, { liftEdge: now })
          // the SPOKEN-FOR minutes ride BARE: dots at their height, no sticks under
          // them. A stick says the minute stands on the day; nothing has stood on
          // these yet, they are only claimed — hovered time floats, lived time is
          // planted. They GROW IN at full height (`scale`, never hScale). Whatever
          // part of them lands past the nearer mark is RED — the action itself can
          // blow the deadline long before the walk home starts.
          if (cost > 0) {
            const act = splitRed([{ from: now, to: now + cost, h: previewH }])
            dotRun(act.early, { alpha: 0.7, scale: arrive01 })
            dotRun(act.late, { alpha: 0.7, scale: arrive01, col: LATE })
          }
        }
        if (daySegs.length) lastSegs = daySegs.map(g => ({ ...g }))
      }
      // the way home — every minute of it — from where the preview leaves off
      if (SHOW_DAY_LINE && ret > 0) {
        const from0 = now + cost
        // THIN STICKS ON GROUNDED DOTS: the way back's dots SIT ON THE HORIZON —
        // nothing lifts until it is lived — and every minute is MARKED FOR
        // MOVEMENT by one hairline stick rising from its dot to walk level: a
        // fence you see the sky through, against the lived day's solid bars.
        // Promised time is light, done time is heavy. The minutes past the nearer
        // mark go red, and only those (2026-09-10, was the whole trip flipping on
        // one flag) — the fence crosses the deadline and changes colour where it
        // does. The final minute carries no stick — you're stepping home — so the
        // fence tapers into the lit slack at arrival, on to the pin's foot.
        const landAt = from0 + ret
        const back =
          ret > 1
            ? [
                { from: from0, to: landAt - 1, h: H.move },
                { from: landAt - 1, to: landAt, h: H.sleep }
              ]
            : [{ from: from0, to: landAt, h: H.sleep }]
        const way = splitRed(back)
        const fence = (segs, col) => {
          if (!segs.length) return
          ctx.beginPath()
          for (const s of segs) {
            if (s.h <= 0) continue // the arriving minute carries no stick — it lands as a dot
            for (let m = Math.ceil(s.from - 1e-9); m < s.to - 1e-9; m++) {
              const [x1, y1] = ptOf(m, 0) // standing ON its own grid dot, no gap
              const [x2, y2] = ptOf(m, s.h)
              ctx.moveTo(x1, y1)
              ctx.lineTo(x2, y2)
            }
          }
          ctx.lineCap = "butt" // square ends, like every stick
          ctx.strokeStyle = col
          ctx.globalAlpha = 1 // full ink, like every stick — only the DOTS carry a tint
          ctx.lineWidth = STICK_W
          ctx.stroke()
          ctx.lineWidth = 1
        }
        fence(way.early, ink)
        fence(way.late, LATE)
        // BOTH ENDS WEAR A DOT: the ring's own dot lit at the foot, and the dot the
        // stick CARRIES at walk level — the same dot-on-a-mark the lived day makes,
        // in the light weight, so the weight alone separates promised from done.
        // (Nothing lifts until it is lived still holds: these minutes are grounded,
        // and the carried dot is the height they WOULD stand at.)
        for (const [segs, col] of [[way.early, ink], [way.late, LATE]]) {
          dotRun(segs, { alpha: 0.8, col, hScale: 0 }) // the foot, on the ring
          dotRun(segs, { alpha: 0.8, col }) // …and the head, at walk level
        }
        // (the dot that marked where the way back LIFTS OFF is gone — the day's
        //  dots already say where you are; the one mark worth having is where
        //  you'd land. See the arrival pin below.)
      }
      // the FREE-TIME gap — from where you'd arrive home (the way-back's end) on
      // to the day's ALLOWANCE: the slack still yours. It LIGHTS UP the horizon's
      // own minute dots over its span (2026-08-31, was a dotted arc of its own —
      // the grid is the display now, the lit stretch the reading). It shrinks
      // as arrival creeps toward the end, and is gone once over.
      // THE ALLOWANCE IS WHAT DISCOVERY EARNED, and it does not move all day
      // (2026-09-10): it ran to the mixed deadline, so it stopped at the meal
      // clock and every bite APPEARED to hand you more time — when the time was
      // always there and eating only unlocked reaching it. Off `fed`, the few
      // minutes a meal genuinely adds sit past the lit run instead of extending
      // it, so the stretch stays the same reading from waking to sleep and the
      // gap out to the pin is exactly what food bought.
      const allowance = dayWake + dayBudget - sim.fed()
      const arrive = now + cost + ret
      if (SHOW_DAY_LINE && arrive < allowance - 1e-9) {
        const lit = m => m >= arrive - 0.5 && m <= allowance + 0.5 // minute m inside the slack
        ctx.fillStyle = ink
        ctx.globalAlpha = 0.85
        ctx.beginPath()
        for (let m = 0; m < DAY_MIN; m++) {
          if (!lit(m)) continue // each minute lights its OWN dot — the laps are separate
          const [dx, dy] = horizonDot(m)
          ctx.moveTo(dx + DOT_R, dy) // the same dot, lit — it IS the horizon's own
          ctx.arc(dx, dy, DOT_R, 0, TAU)
        }
        ctx.fill()
        ctx.globalAlpha = 1
      }
      // (the day's END wears no bold tick — the home label's hairline is its
      // marker now)
      // THE DAY RAY — the angle line's twin, contained: out of the dial's centre
      // at the day-of-year angle, stopping on the dial's outward base. Always
      // shown, at the angle line's own weight and ink.
      {
        const [dx, dy] = at(sunRad, R)
        ctx.strokeStyle = ink
        ctx.globalAlpha = 0.45
        ctx.lineWidth = 1.5
        ctx.setLineDash([])
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(dx, dy)
        ctx.stroke()
        ctx.globalAlpha = 1
      }
      // THE DAY-OF-YEAR MARKER (gated reveal): once your LORE is high enough, the
      // sun's meridian axis draws at its day-of-year angle, so you can read where you
      // are in the cycle even when the sun is down. Below the threshold it's hidden on
      // purpose — early on you don't know, and figuring it out is part of the game.
      const SUN_AXIS_LORE = 6
      if (sim.skillOf("lore") >= SUN_AXIS_LORE) {
        const [ax, ay] = at(sunRad, R - INTRADAY_AXIS)
        const [bx, by] = at(sunRad, R + INTRADAY_AXIS)
        ctx.strokeStyle = ink
        ctx.globalAlpha = 0.4
        ctx.lineWidth = 1
        ctx.setLineDash([3, 3])
        ctx.beginPath()
        ctx.moveTo(ax, ay)
        ctx.lineTo(bx, by)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.globalAlpha = 1
      }
      // THE DAY'S TWO MARKS, drawn at the same span so they can stack.
      // A mark's LAST POSSIBLE POST IS 23:59: midnight belongs to the next day —
      // the rest sweep stops at DAY_LAST and the sleep row is stamped with it,
      // so the marks stand where they do. (The budget runs to the full day; the
      // wrap keeps a whole-day mark on the AFTERNOON lap.) Both obey the lines' own noon rule for free (radOf
      // flips the height past 720), so an afternoon deadline hangs INWARD.
      const postOf = m => {
        const wrapped = ((m % DAY_MIN) + DAY_MIN) % DAY_MIN
        return Math.min(wrapped === 0 && m > 0 ? DAY_LAST : wrapped, DAY_LAST)
      }
      let mealShown = 0
      let endShown = 0
      // THE MEAL — the same mark as the pin, taken apart: one dot at each of the
      // dial's levels (horizon, walk, high, and the pin's own head). Where the
      // two deadlines fall on the same minute the dots sit exactly under the
      // pin's stick and its round caps, so the stack shows only the pin — the
      // marks agree by construction rather than by fudging one aside. It
      // reddens on its OWN clock: hunger can be blown with the budget still
      // comfortable, and then only this mark says so.
      {
        const shown = (mealShown = postOf(markSweep(mealMark, meal)))
        const ang = angleOf(shown)
        ctx.fillStyle = mealOver ? LATE : ink
        ctx.globalAlpha = 1
        ctx.beginPath()
        for (const h of [0, H.move, H.high, PIN_H * HU]) {
          const [dx, dy] = at(ang, radOf(shown, h))
          ctx.moveTo(dx + DOT_R, dy)
          ctx.arc(dx, dy, DOT_R, 0, TAU)
        }
        ctx.fill()
      }
      // THE DAY'S END — a PIN: a bare straight stick from the horizon up past the
      // tallest level. Full ink, no halo. It is A DOT DRAGGED: exactly the dots'
      // own width, ends rounded, so the pin is the dial's own mark stretched over
      // its minute rather than a rule ruled across it. (It wore a dot on
      // its far end; dropped 2026-08-10 — the bare stick is the mark.)
      //
      // (It was an outline triangle straddling the line, and before that the
      // arrival wore a tick of its own. Both gone: the dashed way home already
      // ends where you'd land, so the only thing left worth marking is when the
      // day runs out.)
      // …and OVERTIME is what it says when the trip home can no longer beat it:
      // the pin goes red, and the previewed minutes run red past it by exactly
      // how late you'd be. (The warning used to live on the arrival tick and the
      // lift-off dot; both are gone, so it belongs on the marks that remain —
      // a deadline is the thing being missed.)
      // …and FULL: once food has moved the end all it can today (EAT_CAP), the
      // pin turns orange — the bite you point at counted — so more food only
      // moves the meal.
      // Drawn LAST of the two, so a coincident meal hides under it.
      {
        const shown = (endShown = postOf(markSweep(endMark, end)))
        const ang = angleOf(shown)
        // the pin stands PAST the tallest level (2026-08-10, was move height —
        // it drowned among the lines it's meant to cap): half a step above
        // h3, so the deadline reads over everything the day can draw
        const [hx, hy] = at(ang, radOf(shown, PIN_H * HU)) // the head, at height (= H.high + half a step)
        const [fx, fy] = ptOf(shown, 0) // …the foot, on its own lap's ring
        const full = sim.fed() + (eatRow?.food || 0) >= EAT_CAP // …the bite you point at counted
        const mark = endOver ? LATE : full ? FULL : ink
        ctx.strokeStyle = mark
        ctx.fillStyle = mark
        ctx.globalAlpha = 1
        ctx.lineWidth = DOT_R * 2 // the dots' own thickness
        ctx.lineCap = "round" // …and their round ends
        ctx.beginPath()
        ctx.moveTo(fx, fy)
        ctx.lineTo(hx, hy)
        ctx.stroke()
        ctx.lineWidth = 1
        ctx.lineCap = "butt"
      }
      // THE DAY'S START — the same stick as the end pin, at the minute you woke
      {
        const [hx, hy] = at(angleOf(dayWake), radOf(dayWake, PIN_H * HU))
        const [fx, fy] = ptOf(dayWake, 0)
        ctx.strokeStyle = ink
        ctx.globalAlpha = 1
        ctx.lineWidth = DOT_R * 2
        ctx.lineCap = "round"
        ctx.beginPath()
        ctx.moveTo(fx, fy)
        ctx.lineTo(hx, hy)
        ctx.stroke()
        ctx.lineWidth = 1
        ctx.lineCap = "butt"
      }
      // A MARK GONE RED SAYS WHY: while the hovered action would land past a
      // deadline, a red box inside the dial names it — no time left, hungry.
      // It sits on the mark's own ray, always level: the mark's line
      // runs on inward at its angle to the box, which it meets dead centre, and
      // the box keeps three margins off the dial's inner edge on that side.
      const inner = R - LAP_GAP - PIN_H * HU // the dial's innermost reach (the afternoon pin's head)
      // ONE BOX AT A TIME: the gravest red mark speaks, by importance — the
      // day's end, then the meal
      for (const [over, min, text] of [
        [endOver, endShown, "no time left"],
        [mealOver, mealShown, "hungry"]
      ].filter(([over]) => over).slice(0, 1)) {
        const ang = angleOf(min)
        const ux = Math.abs(Math.sin(ang))
        const uy = Math.abs(Math.cos(ang))
        const line = [{ text, fill: LATE, color: surface }]
        const m = labelMeasure(ctx, line)
        const d = inner - CHROME_M * 3 - (ux * m.boxW + uy * m.boxH) / 2 // the box's centre, on the ray
        const edge = Math.min(ux > 1e-6 ? m.boxW / 2 / ux : Infinity, uy > 1e-6 ? m.boxH / 2 / uy : Infinity) // centre → the box's edge, along the ray
        const [sx, sy] = at(ang, radOf(min, min >= 720 ? PIN_H * HU : 0)) // the mark's inner end
        const [ex, ey] = at(ang, d + edge)
        ctx.strokeStyle = LATE
        ctx.globalAlpha = 1
        ctx.lineWidth = 2 // the box's own border
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(ex, ey)
        ctx.stroke()
        ctx.lineWidth = 1
        const [bx, by] = at(ang, d)
        panel(ctx, line, { left: bx - m.boxW / 2, top: by - m.boxH / 2 }, LATE)
      }
    }

    // the 12 skills on the SKILL WHEEL (skillWheel — same as the night sky), shown
    // while the menu is open: all visible, riding up/down over the year. Each glyph
    // sits on the wheel with its learn/teach sign just INWARD, reading as a little
    // triangle. Facing a figure: + (a lesson to take) or − (a level to give). A
    // learn slot is CLICKABLE (the lesson). Standing on land rings its favoured skill.
    function drawSkills() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
      // the ring rides the NIGHT pair (shadowed on purpose): wedges, dots, glyphs
      // and signs flip to the light ink after dark, and the hover fills invert to
      // the night surface — readable over the blackened, blurred world. By day
      // both are the theme colours, so this is a no-op there.
      const ink = nightInk
      const surface = nightSurface
      skillLayout = []
      // a FOCUSED SKILL pulls the ring away (2026-08-10): everything fades with
      // the focus ease — EXCEPT the chosen one, which is the SAME element
      // focused or not (2026-08-30): this loop draws it in every state, its
      // shape's centre/radius/spin and its glyph's size riding focus01 (see
      // isFoc below), so there is no handoff anywhere to seam. Fully focused
      // the loop still runs — for it alone; the faded others skip early.
      focusSpin = !!ui.menu?.skill // the focused shape turns on its own clock; keep frames coming
      // the ring's opacity floor is the SKY's own alpha, so the handoff is seamless
      // in both directions: on close the figures fade DOWN TO exactly what the
      // constellations will draw at (never dipping out and reappearing), and on open
      // the ring picks up AT the alpha the sky just cut out from. By day skyVis is 0
      // and this is a plain fade. Menu-only CHROME (dashed not-yet edges, the npc
      // shape, the +/− sign) still fades all the way out — the sky doesn't draw it.
      const skyVis = Math.max(0, -sunAlt) * (1 - 0.85 * moon.illum)
      // the pull TIMES the exits (2026-08-10): OPENING, the resting glyphs
      // clear out over the ease's first stretch so the chosen one (exempt from
      // the fade — isFoc below) is seen staying while they go. CLOSING, the
      // ring fades back in as one over the ease's last half, around the chosen
      // glyph that never left.
      const ringGone = focusTgt === 1 ? ringOut01 : 1 - ringIn01
      const fade = (skyVis + (1 - skyVis) * menuOpen01) * (1 - ringGone)
      const chrome = menuOpen01 * (1 - ringGone)
      const now = performance.now()
      const dt = skillRotT ? Math.min(64, now - skillRotT) : 16
      skillRotT = now
      const rotK = 1 - Math.exp(-dt / SKILL_ROT_TAU) // soft per-frame approach toward the target
      skillRotBusy = false
      const R = sunDialR
      const cx = sunCentre.x
      const cy = sunCentre.y
      const TAU = Math.PI * 2
      const iconR = size / 0.9 // wedge-hex (drawn at r·0.9) equals a full grid hex
      const ringR = iconR * 0.9 // your level ring (= the hex circumradius) — and the glyph's HIT radius
      const ringN = ringR // the figure's ring — the glyph's own size; the sign's HIT radius
      const bc = sim.boardHexOf(v.player)
      const faced = bc && sim.npcAt(bc)
      const npc = faced && eq(faced.pos, v.player) ? faced : null
      // frames keep coming only while an action sign is HOVERED — that's when the
      // ants march and the learn/teach previews breathe; otherwise the ring is still
      menuAnts = !!ui.menu && !!npc && !!ui.skillHover?.action
      ctx.textBaseline = "middle"
      // THE RING'S LIMIT, shown: the circle the dial reaches inside a skill
      // (ringLimR), thin and dashed while the menu is up — hidden for now
      const SHOW_RING_LIMIT = false
      if (SHOW_RING_LIMIT && menuOpen01 > 0.001) {
        ctx.save()
        ctx.strokeStyle = ink
        ctx.globalAlpha = 0.5 * menuOpen01
        ctx.lineWidth = 1
        ctx.setLineDash([4, 4])
        ctx.beginPath()
        ctx.arc(cx, cy, ringLimR, 0, TAU)
        ctx.stroke()
        ctx.restore()
      }
      // THE SWEEPING HORIZON — CLOSE ONLY (opening just raises the ring, no cut): a
      // clip circle grows from the dial's centre out to the ring (landed: EXACTLY the
      // sky drawer's horizon clip), so figures geometrically SET below it — the same
      // pixels the sky will draw, at the same alpha; the handoff can't pop for anyone,
      // half-risen included. The radius rides the close's LINEAR clock on its own
      // quart ease-out — NOT the already-eased menuOpen01 (composing two quarts made
      // the visible crossing a fast early burst): it clears the empty centre in the
      // quick start and spends the whole long settle crossing the figures' outer
      // band, landing on the ring exactly as the close ends.
      const clipping = menuTgt === 0 && menuOpen01 > 0.001
      const clipR = clipping ? R * easeOutQuart(Math.min(1, (now - menuT0) / MENU_MS)) : 0
      if (clipping) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(0, 0, L.w, L.h)
        ctx.arc(cx, cy, clipR, 0, TAU, true)
        ctx.clip("evenodd")
      }
      STAT_NAMES.forEach((s, i) => {
        // THE ONE ELEMENT (2026-08-30): the chosen glyph is never handed to a
        // foreground copy — this loop draws it in every state, and foc/gF below
        // morph its OWN shape out to the dial and back. (It used to be skipped
        // here while a second copy drew elsewhere; two draw paths can never
        // agree — position, rotation and alpha all jumped at the handoffs.)
        // isFoc holds through the close's whole run (closeRaw), not just
        // focus01's early-spent ease, so the element stays at full strength
        // until the exact frame the ring's own fade is back to full.
        const reveal = skillReveal(s, now)
        if (reveal <= 0) return // not met yet — no glyph, no hit
        if (reveal < 1) skillRotBusy = true // keep frames coming through the fade-in
        // a LEVEL GAINED: full strength and the hover's look while it stands out —
        // and with the menu shut, it is the only one drawn
        const lvA = levelA(s)
        if (!ui.menu && menuOpen01 <= 0.001 && lvA <= 0.001) return
        const isFoc = s === focusSkill && (focus01 > 0.001 || (focusTgt === 0 && closeRaw < 1))
        const foc = isFoc ? focus01 : 0 // this glyph's focus amount
        const fadeS = Math.max((isFoc ? 1 : fade) * reveal, lvA) // the element never fades: it never left
        const chromeS = (isFoc ? 1 : chrome) * reveal // …and its dashed edges stay readable while grown
        if (focus01 >= 0.999 && !isFoc) return // fully focused: the others are faded out — skip the work
        // the glyph rides the SAME rotating wheel as the night sky; ux/uy is its
        // OUTWARD unit (it moves, so it's read from the wheel, not a fixed angle)
        let { x: iconX, y: iconY, th, ux, uy } = skillWheel(i)
        // …and the pull NUDGES the resting glyphs slightly outward as they fade
        // (returning the same way — arriving INWARD): motion that says the
        // ring gives way, with no travel to watch — everything anchored to the
        // glyph shifts along. The focused one is exempt: it holds its seat.
        const push = (isFoc ? 0 : ringGone) * size * 0.5
        iconX += ux * push
        iconY += uy * push
        // wholly below the sweeping horizon — the clip would eat every pixel anyway
        if (clipping && Math.hypot(iconX - cx, iconY - cy) + iconR * 1.2 < clipR) return
        // rotation is the constellation's own tilt (−th) at rest, easing to upright (0)
        // while the pointer is on it — soft, slow, the shortest way round. On the frame
        // the menu opens it SNAPS to the tilt (skillRotInit), so it keeps whatever
        // rotation it had rather than spinning into place.
        // …and the OPEN RING STANDS ITS GLYPHS UP: as the menu opens, each
        // glyph's own tilt eases out, so the open menu shows every icon
        // upright. Closing leans them back into their constellation tilt.
        const rest = -th * (1 - menuOpen01)
        const target = ui.skillHover?.skill === s || lvA > 0.001 ? 0 : rest
        if (!skillRotInit) skillRot[i] = rest
        else {
          let d = target - skillRot[i]
          d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI // shortest way round
          if (Math.abs(d) > 0.002) {
            skillRot[i] += d * rotK
            skillRotBusy = true
          } else skillRot[i] = target
        }
        const spin = skillRot[i]
        // the learn/teach sign sits ON THE DIAL, clockwise of the glyph, at the
        // glyph's own radius — just far enough round that the figure's ring
        // TOUCHES yours (the chord between the centres is the two radii).
        // uxF/uyF is ITS outward unit (the wheel's, as ux/uy)
        const radS = Math.hypot(iconX - cx, iconY - cy)
        const gapA = 2 * Math.asin(Math.min(1, (ringR + ringN) / (2 * radS)))
        const thF = th + gapA
        const uxF = Math.sin(thF)
        const uyF = -Math.cos(thF)
        const numX = cx + uxF * radS
        const numY = cy + uyF * radS
        // …and the BEARING between the two centres, as a turn off each one's
        // outward: a quarter plus half the angle between them. Your growing
        // dot and its receiving dot both sit on it — the tangent point.
        const meet = Math.PI / 2 + gapA / 2
        const you = sim.skillOf(s)
        const them = npc ? sim.npcSkill(npc, s) : null
        const learn = npc && them > you // ← they outrank you: a lesson to take
        const teach = npc && you > them && them < SKILL_CAP // → you outrank them and they've room to grow (teaching lifts them past their nature now)
        // hover lights ONE section, never the whole icon: the glyph lights
        // YOUR shape, the sign lights the FIGURE's — the other stays ink at
        // half strength
        const action = learn ? "learn" : teach ? "teach" : null
        const glyphHover = ui.skillHover?.skill === s && ui.skillHover.kind === "info"
        // a stale action-hover (its button just vanished) must NOT light — gate on `action`
        const signHover = !!action && ui.skillHover?.skill === s && ui.skillHover.kind === "action"
        // the icon-hover amount — same time constant as the straighten, so the
        // shape fill fades in/out IN SYNC with the rotation
        // (a level standing out wears it too, until the menu opens on it)
        const hovOn = glyphHover || (lvA > 0.001 && !ui.menu)
        if (!skillRotInit) skillHovA[i] = hovOn ? 1 : 0
        else {
          const dH = (hovOn ? 1 : 0) - skillHovA[i]
          if (Math.abs(dH) > 0.01) {
            skillHovA[i] += dH * rotK
            skillRotBusy = true
          } else skillHovA[i] = hovOn ? 1 : 0
        }
        // the POLYGON'S PHASE: the shapes never do the constellation rotation (only
        // the glyph does) — they sit WHEEL-ANCHORED, phased so the vertex where the
        // GROWING edge starts is at the INWARD tangent point in the sky; opening,
        // the shape turns with the menu (openTurn below) so that dot faces the
        // figure's ring, clockwise on the dial (`meet`). Gaining an edge steps the target one
        // dot forward, giving one steps it back — eased, so the shape ROTATES to
        // the next dot.
        const prog = sim.skillProgress(s)
        const phTarget = Math.PI - (prog.filled / prog.sides) * TAU // vertex `filled` → inward
        if (!skillRotInit) skillPhase[i] = phTarget
        else {
          let dP = phTarget - skillPhase[i]
          dP = (((dP + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)) - Math.PI // shortest way round
          if (Math.abs(dP) > 0.002) {
            // only a DELIBERATE step — a lesson or a give landing under your
            // pointer — rotates to the next dot. Background steps (walk practice
            // committing a travel edge at the end of a go-home, say) SNAP silently:
            // no ghost pirouette on an unattended figure the moment a walk lands.
            if (ui.skillHover?.skill === s) {
              skillPhase[i] += dP * rotK
              skillRotBusy = true
            } else skillPhase[i] = phTarget
          } else skillPhase[i] = phTarget
        }
        // (icon hover fills the shape itself — see the fill just before the wedges)
        ctx.globalAlpha = 1
        // level dots: your level as N points evenly spaced around the icon's
        // circumscribed circle (radius = the hex's top/bottom points), point 0
        // pointing OUTWARD (toward the clock). N points read as a polygon —
        // 3 = triangle, 4 = square… Facing a figure, its level draws as a
        // dashed polygon on the NPC CIRCLE — its own ring, tangent to the
        // icon's just inward, with the sign at its centre.
        const dotR = size * (0.04 + 0.02 * menuOpen01) // eases to the sky's tinier stars at the teardrop
        // WHEEL-ANCHORED (rotated by the outward unit u), NEVER spun by the
        // constellation rotation: basis angle 0 = outward, π = inward — so the
        // phase that puts a vertex at π lands it exactly on the tangent point the
        // figure's shape touches. The sky uses the same basis, so menu and sky
        // shapes are always identical without any bridging.
        // `frac` places dot k round the turn (k/n by default — the level's arrival moves them)
        const dotPts = (n, ox, oy, off = 0, rad = ringR, bx = ux, by = uy, frac = k => k / n) => {
          const pts = []
          for (let k = 0; k < n; k++) {
            const ph = frac(k) * TAU + off
            const rx = bx * Math.cos(ph) - by * Math.sin(ph)
            const ry = bx * Math.sin(ph) + by * Math.cos(ph)
            pts.push([ox + rx * rad, oy + ry * rad])
          }
          return pts
        }
        // YOUR shape is the level's PROGRESS BAR: a dashed polygon of `sides`
        // edges (one more each level), the edges you've LEARNED drawn solid, the
        // current edge filled by `partial`, the rest dashed. A learn-hover LIGHTS
        // the next edge the lesson would complete — so you see it about to appear.
        // NO phase games: the polygon keeps the constellation's own orientation
        // (facing a figure included), so it always matches its sky twin exactly.
        const seg = (ax, ay, bx, by, dash, alpha, col) => {
          ctx.strokeStyle = col || ink
          ctx.setLineDash(dash || [])
          ctx.globalAlpha = alpha
          ctx.beginPath()
          ctx.moveTo(ax, ay)
          ctx.lineTo(bx, by)
          ctx.stroke()
        }
        // `growAt` DRIVES the growth instead of breathing it: a hovered lesson
        // pulses (0→1→0, "this is what you'd gain"), a lesson RUNNING passes its
        // own clock, so the edge fills once, forward, and lands exactly when the
        // minutes do — the transfer IS the animation. A driven fill draws at
        // `mul`, the landed edge's own alpha (the hover's preview stays at full 1
        // to stand out): the lesson's must not step in brightness at the handoff,
        // or the seam it exists to hide is exactly where it shows.
        // `flash` (0..1) CLOSES THE DASHES: the gap shrinks to nothing and the alpha
        // climbs to the solid edges' own, so a dashed ring is one bright unbroken
        // line at 1 and exactly itself at 0 — the same dashes closing and opening,
        // never a second stroke swapped in.
        const progressPoly = (pts, filled, partial, lit, mul, dashMul, growAt = null, flash = 0) => {
          const n = pts.length
          const dashPat = [3, 3 * (1 - flash)] // gap → 0 = solid
          const dashA = dashMul + (mul - dashMul) * flash
          const breath = () => (growAt != null ? growAt : (1 - Math.cos(performance.now() / 260)) / 2)
          const growA = growAt != null ? mul : 1 // driven: land-alpha. hovered: full.
          const HL = ink // the learn preview stays ink — its GROWTH (below) is what sets it apart
          if (n === 1) {
            // LEVEL 1 (and 0): the seed — there's always one dot to grow from. Its
            // single edge is a RING closing around the dot: solid for the earned
            // fraction, dashed the rest, the learn preview breathing it shut.
            const [sx2, sy2] = pts[0]
            const rr = dotR * 2.4
            const a0 = -Math.PI / 2 // grows from the top, clockwise
            const frac = Math.min(1, filled + partial)
            const arcSeg = (f0, f1, dash, alpha, col) => {
              if (f1 - f0 < 0.001) return
              ctx.strokeStyle = col || ink
              ctx.setLineDash(dash || [])
              ctx.globalAlpha = alpha
              ctx.beginPath()
              ctx.arc(sx2, sy2, rr, a0 + f0 * Math.PI * 2, a0 + f1 * Math.PI * 2)
              ctx.stroke()
            }
            if (lit) {
              const grow = breath()
              arcSeg(0, frac, null, mul)
              arcSeg(frac, frac + (1 - frac) * grow, null, growA, HL)
              arcSeg(frac + (1 - frac) * grow, 1, [3, 3], 0.5, HL)
            } else {
              arcSeg(0, frac, null, mul)
              arcSeg(frac, 1, dashPat, dashA)
            }
            ctx.strokeStyle = ink
            ctx.setLineDash([])
            return
          }
          for (let k = 0; k < n; k++) {
            let [ax, ay] = pts[k]
            let [bx, by] = pts[(k + 1) % n]
            if (n === 2) {
              // LEVEL 2: a two-dot LINE whose two edges share the segment — each
              // rides its own side (offset along its own travel normal, which
              // flips with direction), a doubled stroke instead of an overdraw
              const dxe = bx - ax
              const dye = by - ay
              const len = Math.hypot(dxe, dye) || 1
              const nx2 = (-dye / len) * 1.6
              const ny2 = (dxe / len) * 1.6
              ax += nx2
              ay += ny2
              bx += nx2
              by += ny2
            }
            const at = f => [ax + (bx - ax) * f, ay + (by - ay) * f]
            if (k < filled) seg(ax, ay, bx, by, null, mul) // learned — solid ink
            else if (k === filled && lit) {
              // the lesson completes THIS edge: keep what practice earned in ink, then
              // GROW the rest in colour (a breathing fill) so you watch the edge appear
              const grow = breath() // hovered: 0→1→0. Running: the lesson's own progress
              const [mx, my] = at(partial)
              if (partial > 0.001) seg(ax, ay, mx, my, null, mul) // already earned by practice
              const [gx, gy] = at(partial + (1 - partial) * grow)
              seg(mx, my, gx, gy, null, growA, HL) // the growing fill
              seg(gx, gy, bx, by, dashPat, 0.5, HL) // the not-yet-grown remainder, dashed
            } else if (k === filled && partial > 0.001) {
              const [mx, my] = at(partial)
              seg(ax, ay, mx, my, null, mul) // the current edge, solid up to its fill…
              seg(mx, my, bx, by, dashPat, dashA) // …dashed the rest
            } else seg(ax, ay, bx, by, dashPat, dashA) // still to learn — dashed
          }
          ctx.strokeStyle = ink // restore for the npc shape + dots that follow
          ctx.setLineDash([])
        }
        // THE LEVEL GOES WITH ITS GLYPH when focused: the SAME dotPts call is
        // the ring's shape AND the seat's — its centre glides with the glyph to
        // the top-right seat, both growing to SEAT_GROW of their ring size, and
        // the slow spin (focusSpinA — 0 at open, wrapped ≤ half a turn at close)
        // rides in ×gF on top of the wheel-anchored phase. At both ends of the
        // ease every vertex sits exactly where the resting ring puts it: one
        // element, no second shape to agree with.
        const gF = EASE.io(foc)
        const seat = isFoc ? topSeat() : null
        const grow = 1 + (SEAT_GROW - 1) * gF
        if (isFoc) {
          const nowF = performance.now()
          // …at the hover's pace as it opens, settling to the category's own — so
          // the turn you were watching doesn't lurch when the grow takes it over
          if (focusTgt === 1) focusSpinA += Math.min(64, focusSpinT ? nowF - focusSpinT : 16) * mix(HOVER_SPIN, FOCUS_SPIN, gF)
          focusSpinT = nowF
          hoverSpin[i] = 0 // the focused shape turns on focusSpinA alone; its hover spin waits at home
        } else if (!skillRotInit) hoverSpin[i] = 0
        else if ((glyphHover || lvA > 0.001) && !ui.menu?.skill) {
          const w = hoverSpin[i] + dt * HOVER_SPIN
          hoverSpin[i] = w > Math.PI ? w - TAU : w
          skillRotBusy = true
        } else if (hoverSpin[i] !== 0) {
          // home the SHORTEST way — the angle never sits more than half a turn out
          hoverSpin[i] += (0 - hoverSpin[i]) * rotK
          if (Math.abs(hoverSpin[i]) < 0.002) hoverSpin[i] = 0
          else skillRotBusy = true
        }
        // the spin the shape wears: the focused one rides focusSpinA (carried on
        // from the hover while opening, eased home ×gF while closing); the rest
        // wear their hover spin, scaled by the ring's open amount so the shape is
        // at rest again by the time the ring is the sky
        const spinS = isFoc ? focusSpinA * (focusTgt === 1 ? 1 : gF) : hoverSpin[i] * Math.max(menuOpen01, lvA)
        const shX = seat ? mix(iconX, seat.x, gF) : iconX
        const shY = seat ? mix(iconY, seat.y, gF) : iconY
        const shR = ringR * grow
        // the growing dot, inward in the sky → facing the figure's ring on the open
        // dial. A lone dot or a two-dot line with no figure's shape beside it stays
        // RADIAL instead.
        const radial = prog.sides <= 2 && !(npc && (them !== you || action))
        const openTurn = radial ? 0 : (meet - Math.PI) * menuOpen01
        // THE NEW DOT ARRIVING: the dots it had slide from their old spacing to the
        // new, and each new one comes out of the anchor dot (vertex 0) into its place
        const lvN = levelNote[s]
        const lvT = lvN ? Math.min(1, (now - lvN.t0) / LEVEL_MS) : 1
        const fromN = lvT < 1 && lvN.from < prog.sides ? lvN.from : 0
        const lvE = easeOutQuart(lvT)
        if (fromN) skillRotBusy = true
        const arrive = fromN ? k => mix(k < fromN ? k / fromN : 1, k / prog.sides, lvE) : undefined
        const mine = dotPts(prog.sides, shX, shY, skillPhase[i] + openTurn + spinS, shR, ux, uy, arrive)
        // icon hover FILLS the shape itself — a --surface backing rising with
        // skillHovA (the same clock as the straighten, so fill and rotation move
        // as one); the wedges, dots and glyph draw over it. Gated ×(1−gF): at
        // the seat the shape is a mark, not a hover cue.
        const hovA = skillHovA[i]
        if (hovA > 0.01 && mine.length >= 3) {
          ctx.fillStyle = surface
          ctx.globalAlpha = hovA * fadeS * (1 - gF)
          ctx.beginPath()
          mine.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
          ctx.closePath()
          ctx.fill()
        }
        ctx.strokeStyle = ink
        ctx.lineWidth = 0.75 + 0.25 * menuOpen01 // eases to the sky's thinner wedges at the teardrop
        // a TEACH hover HINTS at the loss: the fill breathes down by just under
        // half an edge — a hint, deliberately NOT the full −1, so the click's real
        // drop lands visibly BELOW anything the preview showed (a preview that
        // reaches the final state masks the very change it announces). From
        // MASTERY up nothing is lost, so nothing breathes.
        let pf = prog.filled
        let pp = prog.partial
        if (signHover && teach && you < MASTERY) {
          const drain = 0.45 * ((1 - Math.cos(performance.now() / 260)) / 2) // 0→0.45→0
          const eff = Math.max(0, prog.filled + prog.partial - drain)
          pf = Math.floor(eff)
          pp = eff - pf
        }
        // hover no longer dims the shape — the surface FILL is the hover cue, and
        // the wedges/dots ride it at full strength
        // A LESSON IN FLIGHT OWNS THIS SHAPE: its next edge fills with the lesson's
        // own clock, hover or no hover, and the pulse gives way to it — one edge,
        // one growth, handed to the rotation that carries it home.
        const lessonOn = ui.pending?.type === "learn" && ui.pending.skill === s
        const signFlash = lessonOn ? 1 - EASE.io(ui.pending.progress) : 0 // the click's own answer, decaying
        // the figure's shape is a PROGRESS shape like yours — the edges you've
        // taught drawn solid, the rest dashed — phased so its RECEIVING edge
        // grows toward your glyph: vertex `filled` turned `meet` COUNTER-clockwise
        // off its own outward (uxF/uyF), facing your growing dot across the gap.
        // An equal shape with no button to act on says nothing — skip it.
        const facing = npc && (them !== you || action)
        const tp = facing ? sim.npcProgress(npc, s) : null
        const theirs = facing ? dotPts(tp.sides, numX, numY, -meet - (tp.filled / tp.sides) * TAU, ringN, uxF, uyF) : null
        // weighing the exchange FILLS the figure's shape too — same surface
        // backing, and it goes down BEFORE EITHER SHAPE: between them it paints
        // over whatever of yours reaches into their circle, and at level 1 that
        // is half your seed ring — the growing preview the hover is there for.
        if (facing && signHover && theirs.length >= 3) {
          ctx.fillStyle = surface
          ctx.globalAlpha = chrome
          ctx.beginPath()
          theirs.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
          ctx.closePath()
          ctx.fill()
        }
        progressPoly(mine, pf, pp, lessonOn || (signHover && learn), fadeS, 0.35 * chromeS, lessonOn ? ui.pending.progress : null)
        // …the level just closed is still whole as the dot arrives: its edges past
        // the new fill stand solid and fade as the shape opens
        if (fromN && mine.length >= 2)
          for (let k = pf; k < mine.length; k++) {
            const [ax, ay] = mine[k]
            const [bx, by] = mine[(k + 1) % mine.length]
            seg(ax, ay, bx, by, null, fadeS * (1 - lvE))
          }
        if (facing) {
          // a teach hover breathes their next edge in (the mirror of your drain)
          // instead of pre-drawing the final state, so the click lands visibly.
          if (signHover || lessonOn) ctx.lineDashOffset = -((performance.now() / 40) % 6) // the ants — while weighing, and through the lesson
          const mulT = (signHover ? 1 : 0.95) * chrome // as present as the icons; full while weighing
          // THE CLICK LANDS ON THE BUTTON: the moment a lesson starts the figure's
          // ants close into one solid bright ring — the click answered where you
          // made it — and ease back to their dashed selves over the lesson. Held
          // bright at the top of the ease (io) so the answer registers first.
          progressPoly(theirs, tp.filled, tp.partial, signHover && teach, mulT, 0.35 * mulT, null, signFlash)
          ctx.lineDashOffset = 0
        }
        ctx.globalAlpha = fadeS // full-strength dots, hovered or not — the fill carries the hover
        ctx.fillStyle = ink
        for (const [k, [px, py]] of mine.entries()) {
          ctx.globalAlpha = fromN && k >= fromN ? fadeS * lvE : fadeS // an arriving dot comes in as it moves out
          ctx.beginPath()
          ctx.arc(px, py, dotR, 0, TAU)
          ctx.fill()
        }
        // the learn/teach BUTTON — a bare sign where the number used to sit; THIS
        // is the click target for the action (+ take a lesson / − give a level).
        // The glyph above stays reserved for info.
        if (action) {
          ctx.font = gameFont(Math.round(size * 0.95), 600)
          // …and the SIGN goes with the flash: it fades out under the click and
          // comes back as the ring reopens — the button answering, then resting.
          ctx.globalAlpha = chrome * (1 - signFlash)
          ctx.textAlign = "center"
          ctx.fillStyle = ink // plain text colour, hover changes nothing
          // OPTICALLY centred, not em-centred: `middle` puts the FONT's midline
          // on numY, and Source Code Pro hangs + and − well above it (both sit on
          // the math axis) — so the sign floated toward the top of the figure's
          // shape. Centre the glyph's own INK instead: same rule for both signs,
          // and independent of whatever face the game wears.
          inkCentred(ctx, learn ? "+" : "−", numX, numY)
          // the npc circle IS the hit area (tangent to the icon's — no overlap)
          if (ringGone <= 0.5) skillLayout.push({ skill: s, x: numX, y: numY, r: ringN, kind: "action", action })
        }
        // the glyph draws LAST — above the fill, the dots and the hairlines.
        // Only IT does the constellation rotation (rest −th, hover → upright);
        // the shape around it stays wheel-anchored. HOVERED it grows in place
        // — the same eased amount as the fill.
        // FOCUSED IT TRAVELS TO THE TOP-RIGHT SEAT (topSeat) with its level
        // shape, on the same mix, standing upright on the way and growing with
        // it to SEAT_GROW of its ring size. One element, no copy at either end.
        const gx = seat ? mix(iconX, seat.x, gF) : iconX
        const gy = seat ? mix(iconY, seat.y, gF) : iconY
        ctx.save()
        ctx.translate(gx, gy)
        const grow2 = 1 + 0.2 * hovA * (1 - gF) * (1 - lvA) // (standing out, it keeps the ring's size)
        ctx.scale(grow2, grow2)
        ctx.rotate(spin * (1 - gF))
        // 0.95 in the menu, easing to the sky's full-vis glyph at the teardrop
        // HOVERED, A GLYPH SPEAKS ITS NAME (2026-09-19): it swaps to its WORD
        // version wherever one is drawn — a glyph without one answers with its own
        // figure. THE DREAM GLYPH IS THE SLEEP BUTTON (2026-09-18): hovered while
        // the sleep gate passes it wears SLEEP's word instead — the sign that this
        // click lies you down — and its own word when it doesn't. (The gate, and
        // why it fails: ui.sleepBtn.)
        const sleeping = s === "dream" && glyphHover && ui.sleepBtn?.can
        drawIcon(ctx, sleeping ? "sleep" : SKILL_ICON[s], 0, 0, iconR * grow, ink, (0.95 + 0.05 * (1 - menuOpen01)) * fadeS, glyphHover && !isFoc ? "word" : undefined)
        ctx.restore()
        // the glyph is always an info target (hover → name, level + reference);
        // its level ring IS the hit area — but only on the SETTLED ring: a
        // mid-pull click on a fading glyph would focus a category half-gone.
        // FOCUSED, SETTLED AT ITS SEAT, it is a way back out, as the back icon is;
        // hovered there it keeps its own face (no word).
        if (ringGone <= 0.5) skillLayout.push({ skill: s, x: gx, y: gy, r: ringR, kind: "info" })
        else if (isFoc && focusTgt === 1 && focus01 > 0.5) skillLayout.push({ skill: s, x: gx, y: gy, r: ringR * grow, kind: "info" })
      })
      if (clipping) ctx.restore() // drop the sweeping horizon
      drawSkillTag() // the focused skill's name and level, top left
      drawBack() // …and the way back out, under the title
      skillRotInit = true // subsequent frames EASE from here (only the first snaps)
      ctx.textAlign = "left"
      ctx.globalAlpha = 1 // leave the context clean for whatever draws next
    }
    // (the HOVER CUES — the discovered tile's outline+wash and the fog peer —
    //  moved above the night veil, 2026-08-31, so they read after dark; see
    //  below the veil call)

    // home tile (base): bumped outline (inward, like every border), gate edge open
    if (v.isBase) {
      const hc0 = hexToPixel(L, 0, 0, size)
      const hcs = hexCorners(hc0.x, hc0.y, size * (1 - 1.5 / (Math.sqrt(3) * size)), o.startDeg)
      ctx.strokeStyle = ink
      ctx.globalAlpha = 0.45
      ctx.lineWidth = 1.5
      for (let d = 0; d < 6; d++) {
        if (d === sim.gateDir()) continue
        const [a, b] = disp().edgeCorners[d]
        ctx.beginPath()
        ctx.moveTo(hcs[a].x, hcs[a].y)
        ctx.lineTo(hcs[b].x, hcs[b].y)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }

    // THE ANGLE — the line drawn at setup, still where it was drawn. It runs out
    // of the home centre and clean off the edge of the world, at the home tile's
    // own weight, and it rides the NIGHT ink so it reads after dark exactly as it
    // did on the screen this one grew out of. Its INNER END is the gate's (see
    // rayFrom): behind a sealed wall the line never comes in at all.
    {
      const a0 = hexToPixel(L, 0, 0, size)
      const b0 = rayFrom || a0
      const rad = (sim.angle() * Math.PI) / 180
      const far = Math.hypot(L.w, L.h)
      ctx.beginPath()
      ctx.moveTo(b0.x, b0.y)
      ctx.lineTo(a0.x + Math.sin(rad) * far, a0.y - Math.cos(rad) * far)
      ctx.strokeStyle = nightInk
      ctx.globalAlpha = 0.45
      ctx.lineWidth = 1.5
      ctx.setLineDash([])
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    // the hover readout's geometry, laid out up-front so its leader FAN can be
    // drawn UNDER the hover trail; the box + text land later, on top. (The menu's
    // focus label has no trail to worry about, so it stays a plain cursorLabel.)
    let hoverLabel = null
    if (ui.pointer && !ui.menu && !ui.pending && ui.hovered) {
      const h = ui.hovered
      const hb = sim.boardHexOf(h)
      // the tile's global hex, and the area you'd stand on: the one aimed at,
      // or — too far out to pick one — the one the route lands you on
      const landOn = ui.hoverSpot ?? (ui.hoverPath && ui.hoverPath.length > 1 ? sim.spotAfter(ui.hoverPath) : null)
      const l2 = landOn != null ? `[${h[0]},${h[1]}]·${landOn}` : `[${h[0]},${h[1]}]`
      const homeTile = !!hb && hb[0] === 0 && hb[1] === 0 // any tile of the home board
      // the land card's content rides the hover — a block of the tile's own
      // facts beneath the cost readout (known ground only, no spoilers). It
      // also stands ALONE where no move can be priced (water, say), so every
      // discovered tile answers the pointer.
      const land = !eq(h, v.player) && sim.isDiscovered(h) ? sim.landAt(h) : null
      // a RIVER tile has no land facts (it's nobody's board) — it
      // still gets its name, or the water would be the one thing on the map the
      // pointer couldn't tell you anything about
      const river = !eq(h, v.player) && sim.isDiscovered(h) && sim.isRiver(h)
      // a CENTRE tile isn't land — it's the BOARD's tile: hovering one (once
      // discovered) reads as the board's overview plus who lives there, name
      // and npub. Home's own centre stays silent (that figure is you).
      const bh2 = !eq(h, v.player) && sim.isDiscovered(h) ? sim.boardHexOf(h) : null
      const fig = bh2 && sim.npcAt(bh2)
      const centreNpc = fig && eq(fig.pos, h) ? fig : null
      // the tile by NAME (a figure's tile) or TYPE (its biome); nothing where
      // nothing is known
      const name = centreNpc ? npcName(centreNpc.pubkey) : land ? land.biome : river ? "river" : homeTile && ui.hoverPath ? "home" : null
      let travel = null
      let scout = null
      const trip = ui.hoverPath ? sim.pathCharge(ui.hoverPath) + sim.legCharge(ui.hoverPath, ui.hoverSpot ?? null) : Infinity
      if (isFinite(trip)) travel = `${fmtTravel(trip)} travel` // crossing a river is just a move — and an area out in the water, wading, is no trip at all
      else if (sim.isFrontier(h) && sim.canScout(h)) scout = `${Math.round(sim.scoutChargeAt(h))}m scout`
      // no route, no scout — the pointer is aiming at KNOWN ground we can't
      // reach (far fog says nothing at all: not adjacent, not ours to judge)
      const noRoute = !eq(h, v.player) && !ui.hoverPath && !sim.isFrontier(h) && sim.isDiscovered(h)
      if (travel || scout || land || river || centreNpc) {
        const lines = []
        // the tile's ELEVATION is a single value in its own box, beside the
        // name — or beside the coords where no name is
        const val = land ? { text: String(land.elevation), alpha: 0.6 } : null
        const coords = { text: l2 }
        // [price] / [name][height] / [coords] — the price is the move or the
        // scout, red when it would cost past the time left; "unreachable" stands
        // in its place when known ground has no way there
        const price = travel || scout
        if (price) lines.push({ text: price, color: ui.hoverIllegal ? "#c0433a" : ink })
        else if (noRoute && (land || river)) lines.push({ text: "unreachable", color: "#c0433a" })
        // …the name behind its land's icon (a figure's name has none)
        const face = centreNpc ? null : landIconOf(land ? land.biome : river ? "river" : name === "home" ? "home" : null)
        const named = { ...(face ? { icon: face } : {}), text: name }
        if (name) lines.push(val ? { cells: [named, val] } : named)
        lines.push(!name && val ? { cells: [coords, val] } : coords)
        // the RIVER names itself, and says which of its two readings applies:
        // a dead end you back out of, or — with a boat moored there — the road
        if (river) for (const b of sim.boats()) if (eq(b.at, h)) lines.push({ text: `${b.kind} moored`, alpha: 0.9, small: true })
        // …and what you ever hunted or built there
        const hunted = sim.takenAt(h).filter(t => t.verb === "hunt").map(t => ({ text: t.res }))
        if (hunted.length) lines.push({ cells: [{ text: "hunted", alpha: 0.6 }, ...hunted] })
        if (sim.camps().some(c => eq(c, h))) lines.push({ cells: [{ text: "built", alpha: 0.6 }, { text: "camp" }] })
        // …and HOLDING A BUILDING, why it can't go down here, or what it takes
        if (ui.placing?.tris && eq(ui.placing.g, h))
          lines.push(
            ui.placing.why
              ? { cells: [{ text: ui.placing.what }, { text: ui.placing.why, color: "#c0433a" }] }
              : { cells: [{ text: ui.placing.what }, { text: fmtTravel(ui.placing.cost), alpha: 0.6 }] }
          )
        // (board CENTRES and home-board tiles both carried the whole board
        //  overview here — npub, main type, discovery share. Trimmed
        //  2026-08-10: a centre tile says its NAME and coords like any other;
        //  the deeper facts belong to the card when you're there.)
        hoverLabel = labelLayout(ctx, L, ui.pointer, lines, uiSize, false, playerClear())
      }
    }

    const shrinkAt = hexToPixel(L, v.player[0], v.player[1], size) // …what the closing tile covers
    // …and WHAT IT COVERS, asked once. The stack pass and the hover cues hide
    // behind the same test, so they leave and return on the very same frame.
    const underClose = (x, y) => !!closeR && Math.hypot(x - shrinkAt.x, y - shrinkAt.y) < closeR * 0.87
    // hover highlight — the tile under the pointer shows its INNER GRID (its
    // shore: the inner hex and the six spokes out to the corners; with areas,
    // the centre hex and the Y round it too) in hairlines of the night ink, no
    // wash, and the one you'd pick bolder. It draws ABOVE the world — stacks,
    // the player and the night veil — see drawHoverCue. EVERY discovered tile
    // gets it, route or none: deep water (no walkable neighbour to approach
    // from) has no hoverPath, and gating on one made it the odd tile out.
    // …and NOT UNDER THE CLOSING TILE (2026-09-10): the menu keeps whatever tile
    // was aimed before it opened — your own, since that click is what opens it —
    // so the cue landed on top of the shrinking hex for the whole close.
    const hoverAt = ui.hovered ? hexToPixel(L, ui.hovered[0], ui.hovered[1], size) : null
    const hoverLit = !!hoverAt && sim.isDiscovered(ui.hovered) && !underClose(hoverAt.x, hoverAt.y)
    // zoomed in far enough to pick AREAS (AREA_PX), the cue shows all ten
    const areaCue = hoverLit && areasOn()
    // committed walked route (solid ink line + per-leg arrowheads) + a dashed
    // hover preview in white, no border (drawn further down, above the night
    // veil). An illegal hover reads in a muted red inside a white contour and
    // ends in an X instead of an arrowhead. All of it — widths, dashes,
    // arrowheads and the X — is drawn at its 1x size times pathK.
    const hov = ui.hoverPath
    const bad = ui.hoverIllegal
    const HOV_WHITE = "#fff"
    const hovColor = bad ? "#c0433a" : HOV_WHITE
    // THE LATTICE OF THE TILE YOU'RE IN, and of the one you point at, on the
    // map: once a tile is wider than the dial, the menu's own rows come in
    // under the trails, on the lattice's switch — the triangles your feet
    // stand on, and the ones they'd stand on
    const latK = lat
    {
      if (latK > 0.002) {
        const lt = ui.pending?.ghostTile || v.player
        const tiles = ui.hovered && !eq(ui.hovered, lt) && sim.isDiscovered(ui.hovered) ? [lt, ui.hovered] : [lt] // found ground only, as the hover cue
        for (const t of tiles) {
          const lp = hexToPixel(L, t[0], t[1], size)
          latticeRows(ctx, lp.x, lp.y, size, o.startDeg, tileDress(t).rule ? "#000" : ink, 0.2 * latK)
        }
      }
    }
    // yesterday's walk, kept as a faint dashed ghost you can retrace back to where
    // you stood — drawn UNDER everything, no arrows, so it never competes.
    const ghost = sim.prevTrail()
    if (ghost && ghost.length >= 2) strokePath(ctx, L, size, ghost, ink, 1.5 * pathK, 0.16, [4 * pathK, 5 * pathK])
    // the way home: the shortest walk from where we stand to the home centre —
    // still UNTRAVELLED, so drawn lighter, with arrowheads pointing home
    // mid-move the way home runs from the WALKING player (the ghost), so the
    // trail tracks along and lands home with them rather than snapping at commit
    // the way-home trail: in transit it's the route pre-solved from the destination
    // (a fresh Dijkstra per frame is what used to make long walks stutter)
    const home = ui.pending ? ui.pending.homePath : sim.homePath()
    if (home && home.length >= 2) {
      strokePath(ctx, L, size, home, ink, 1.5 * pathK, 0.4)
      trailArrows(ctx, L, size, home, ink, 1.5 * pathK, 0.4, uiSize * pathK)
    }
    // the traveled trail: the full day's record, full black and a touch thicker
    strokePath(ctx, L, size, trail, ink, 2 * pathK, 1)
    trailArrows(ctx, L, size, trail, ink, 2 * pathK, 1, uiSize * pathK)
    // entry marker (ring) — only the home base centre
    if (v.isBase) {
      const e = hexToPixel(L, v.entry[0], v.entry[1], size)
      ctx.strokeStyle = ink
      ctx.beginPath()
      ctx.arc(e.x, e.y, 7 * zw, 0, Math.PI * 2)
      ctx.globalAlpha = 0.7
      ctx.lineWidth = 1.5 * zw
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    // ── the nested-cube grammar (reference sheet 2026-07-07) ────────────
    // Bold outlines (weight W), thin interiors (0.2·W). Levels concentric
    // with ALIGNED corners, in thirds: tile (R) ⊃ player (2R/3) ⊃ figure
    // (R/3). Thin radial segments connect consecutive levels' corners; the
    // innermost level carries the identity — the player's bold Y (arms R/3),
    // a figure's thin cube lines, or the bold-Y "seat" stub on an empty
    // resting tile. The tile ring is unfilled: its background is the tile.
    const W = playerWeight(uiSize) // a token's outline at 1:1…
    const WZ = W * zw // …and on the map, a share of its tile like everything there
    const hexPts = (x, y, r) => {
      const pts = []
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i + o.startDeg)
        pts.push([x + r * Math.cos(a), y + r * Math.sin(a)])
      }
      return pts
    }
    const boldHex = (x, y, r, fill, lw = WZ) => {
      const pts = hexPts(x, y, r)
      ctx.beginPath()
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])))
      ctx.closePath()
      if (fill) {
        ctx.fillStyle = surface
        ctx.fill()
      }
      ctx.strokeStyle = ink
      ctx.lineWidth = lw
      ctx.lineJoin = "round"
      ctx.stroke()
    }
    const thinSegs = (x, y, r1, r2, idxs = [0, 1, 2, 3, 4, 5], lw = WZ * 0.2) => {
      const a1 = hexPts(x, y, r1)
      const a2 = r2 > 0 ? hexPts(x, y, r2) : null
      ctx.strokeStyle = ink
      ctx.lineWidth = lw
      ctx.beginPath()
      for (const i of idxs) {
        ctx.moveTo(a1[i][0], a1[i][1])
        ctx.lineTo(a2 ? a2[i][0] : x, a2 ? a2[i][1] : y)
      }
      ctx.stroke()
    }
    const boldY = (x, y, len, invert = false, lw = WZ) => {
      const pts = hexPts(x, y, len)
      ctx.strokeStyle = ink
      ctx.lineWidth = lw
      ctx.lineCap = "round"
      ctx.beginPath()
      for (const i of invert ? [1, 3, 5] : [0, 2, 4]) {
        ctx.moveTo(x, y)
        ctx.lineTo(pts[i][0], pts[i][1])
      }
      ctx.stroke()
    }
    // one resting tile's full stack, by whether a figure sits in it (the
    // player stands OVER a seat, never in it)
    // The ring and the radials reach the TILE's edges at every zoom; `r` (the
    // tile's size by default) scales the middle — the seat's Y, or the resting
    // figure — and the weight of the radials and the middle with it. `seat`
    // off leaves the empty seat's Y out (home's middle has none).
    const drawStack = (x, y, hasNpc, r = size, seat = true) => {
      // (it draws in TRUE colours at any hour, 2026-08-31: the night veil lies
      //  over the whole world now, so a stack darkens with the ground it stands
      //  on for free — no per-stack alpha, no colour mixing, no reacting)
      const k = r / size
      boldHex(x, y, size, false, 0.5 * zw) // the special-tile ring — a hairline; background = the tile itself
      if (hasNpc) thinSegs(x, y, size, r / 3, undefined, WZ * 0.2 * k) // a seat with its figure in it: the radials stop short of it (the figure draws with you — seatedFigures)
      else {
        thinSegs(x, y, size, 0, undefined, WZ * 0.2 * k) // empty seat: thin radials from the tile's corners all the way in…
        if (seat) boldY(x, y, r / 3, true, WZ * k) // …and the seat stub — a FLOOR, so inverted
      }
    }

    const cubeTile = ui.pending?.ghostTile || v.player
    // the CURRENT tile — wherever you stand — wears a 1pt full-ink border,
    // laid OUTSIDE its hex so it covers nothing inside the tile
    {
      const cp0 = hexToPixel(L, cubeTile[0], cubeTile[1], size)
      const cs0 = hexCorners(cp0.x, cp0.y, size, o.startDeg)
      const hex0 = () => cs0.forEach((pt, k2) => (k2 ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, L.w, L.h)
      hex0()
      ctx.closePath()
      ctx.clip("evenodd")
      ctx.beginPath()
      hex0()
      ctx.closePath()
      ctx.strokeStyle = ink
      ctx.globalAlpha = 1
      ctx.lineWidth = 2 * zw // its outer half is the border
      ctx.lineJoin = "miter"
      ctx.stroke()
      ctx.restore()
    }
    if (closeR) {
      const hubC = hexToPixel(L, v.player[0], v.player[1], size)
      const rC = closeR
      const dressC = tileDress(v.player)
      // THE GROUND'S OWN PIXELS, laid again inside the tile — a hair proud of
      // its hex, so nothing that ran across it fringes out from under the edge:
      // the trail and the hover go under your tile, and the tile stays the map's
      if (ground) {
        const csG = hexCorners(hubC.x, hubC.y, rC + 1, o.startDeg)
        ctx.beginPath()
        csG.forEach((pt, k) => (k ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
        ctx.closePath()
        groundBlit(ctx, true)
      }
      // …and its EDGE, the faint ink line the menu's tile wears (a home cell's
      // black rule is the map's own, and already drawn)
      if (!dressC.rule) {
        const csC = hexCorners(hubC.x, hubC.y, rC, o.startDeg)
        ctx.beginPath()
        csC.forEach((ptC, kC) => (kC ? ctx.lineTo(ptC.x, ptC.y) : ctx.moveTo(ptC.x, ptC.y)))
        ctx.closePath()
        ctx.strokeStyle = ink
        ctx.globalAlpha = 0.35
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.globalAlpha = 1
      }
      // …and the BOATS that lie on this very tile — standing on the ground, they come too
      const listC = ui.pending?.boats || sim.boats()
      const wC = walkerOf(ui)
      for (const b of listC)
        if (eq(b.at, v.player)) {
          const rsC = raftSpot(b.at, b.shore, wC, raftK, boatRidden(b, listC, wC))
          const rpC = hexToPixel(L, rsC[0], rsC[1], size)
          drawBoat(ctx, b.kind, rpC.x, rpC.y, raftR, ink)
        }
      // …and EVERYTHING ELSE THAT STANDS OR LIES ON IT, drawn again over the ground just laid
      drawThings(v.player)
      // …and THE TILE'S OWN LINES: the hairline ring and the radials running
      // in from the corners at its radius, and the seat's mark AT 1:1 — the
      // Y stays the size and weight it has on the map, and the radials keep
      // their 1:1 hairline, however big the menu grows the tile. FURNITURE
      // ONLY: the player and the figure draw in the live foreground.
      const bhCC = sim.boardHexOf(v.player)
      if ((bhCC && eq(sim.centreOf(bhCC), v.player)) || sim.atRestSpot()) {
        // written out with module-scope primitives: this block paints at GROUND
        // level, long before drawStack's own const exists in the frame — calling
        // it here threw (the fourth TDZ of the day; see the roaming cup, the
        // dream's rows and the orbiting figure)
        const WC = W // the seat's lines at 1:1 (W is the token's own weight there)
        const ringC = hexCorners(hubC.x, hubC.y, rC, o.startDeg)
        ctx.beginPath() // the tile's hairline ring
        ringC.forEach((pt, k) => (k ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
        ctx.closePath()
        ctx.strokeStyle = ink
        ctx.globalAlpha = 1
        ctx.lineWidth = 0.5
        ctx.lineJoin = "round"
        ctx.stroke()
        ctx.lineWidth = WC * 0.2 // …the thin radials, corner to centre
        ctx.beginPath()
        for (const pt of ringC) {
          ctx.moveTo(pt.x, pt.y)
          ctx.lineTo(hubC.x, hubC.y)
        }
        ctx.stroke()
        if (!(bhCC && bhCC[0] === 0 && bhCC[1] === 0)) {
          const seatC = hexCorners(hubC.x, hubC.y, uiSize / 3, o.startDeg) // …and the seat's inverted Y, a third of a 1:1 tile (home's middle has none)
          ctx.lineWidth = WC
          ctx.lineCap = "round"
          ctx.beginPath()
          for (const i of [1, 3, 5]) {
            ctx.moveTo(hubC.x, hubC.y)
            ctx.lineTo(seatC[i].x, seatC[i].y)
          }
          ctx.stroke()
          ctx.lineCap = "butt"
        }
      }
    }
    for (const bc of sim.boards()) {
      const centre = sim.centreOf(bc)
      if (!sim.isDiscovered(centre)) continue
      const cp = hexToPixel(L, centre[0], centre[1], size)
      if (cp.x < -size * 2 || cp.x > L.w + size * 2 || cp.y < -size * 2 || cp.y > L.h + size * 2) continue
      // Stacks belong to the WORLD: drawn in true colours, the night veil (laid
      // over the whole world after the tokens) darkens them with the ground
      // they stand on — a figure across the map is swallowed by the dark, not a
      // beacon. The figures in them draw later, with you (seatedFigures).
      // EVERYTHING THE SHRINKING TILE COVERS IS HIDDEN (2026-08-10, widened
      // 2026-08-28): not just the tile you stand on — the hex is three tiles
      // across, so home's own stack, a camp's, any of them, would sit on top
      // of it while it comes down. Anything inside its footprint sits the
      // transition out and returns the frame it lands. Nothing scales.
      if (underClose(cp.x, cp.y)) continue // …the standalone figure draws you, above the shrinking tile
      // …and its middle SHRINKS AS THE RAFT DOES (seatK): the tile's own size
      // until the figure stands to it as at true scale, then down with the
      // figure to a quarter of its tile — the inverted Y, or the resting
      // figure; the ring and the radials stay out at the tile's edges
      drawStack(cp.x, cp.y, !!sim.npcAt(bc), size * seatK, !(bc[0] === 0 && bc[1] === 0)) // (home's middle: no seat's Y)
    }

    // (the figure — the player, wherever you stand and always mid-glide —
    //  draws just under the night veil, with the seated figures over it.)
    // (THE EYE moved above the night veil, 2026-08-31 — it is the lamp's own
    //  centre and the cursor's twin, a reading, and under the wash it went
    //  dim. See below the veil call.)
    // THE PLAYER ON THE MAP: the figure as placed in its window (fig), the
    // body under and the head over it, cropped to the window. WAKING, the
    // head's paper opens outward from its middle across the deadline pin's own
    // sweep, its outline and Y whole from the first frame: you wake INTO the
    // new day rather than being switched on.
    function riseAmt() {
      if (wakeT0 == null || !onBed) return 1
      if (riseKey !== wakeT0) (riseKey = wakeT0), (riseT0 = performance.now())
      const t = (performance.now() - riseT0) / RISE_MS
      return t >= 1 ? 1 : easeOutQuart(t)
    }
    function drawFigure() {
      const raw = wakeFillP()
      // ease-in-out quart: soft out of nothing, quick through the middle, soft
      // into being whole — never a linear wipe
      const p = raw >= 1 ? 1 : raw < 0.5 ? 8 * raw * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 4) / 2
      ctx.save()
      clipPoly(ctx, fig.clip)
      // GETTING UP OFF THE BED: the first RISE_MS after a wake at home, the
      // figure turns up from lying on the bed to standing where you are — the
      // same drawing, carried from the one pose to the other
      const rise = riseAmt()
      if (rise < 1) {
        const standX = fig.head.x
        const standY = fig.head.y + ((feetDrop(fig.tilt) - 1) * tokR) / 2
        const k = mix(bedLen / (BODY_FEET + 1) / tokR, 1, rise)
        ctx.translate(mix(bedMid.x, standX, rise), mix(bedMid.y, standY, rise))
        ctx.rotate((-Math.PI / 2) * (1 - rise))
        ctx.scale(k, k)
        ctx.translate(-standX, -standY)
      }
      // ITS SHADOWS, under it and in its window: by day the sun's, away from
      // it and longer toward the horizon, in the walls' own colour; by night
      // the moon's while it is up, fainter as it wanes, and the lamp's, thrown
      // opposite the eye's look, longer the farther you point (out to the
      // lamp's reach) and softer near its edge — the two coming in as the night falls
      const feetY = fig.head.y + feetDrop(fig.tilt) * tokR
      // …and each light that throws one SHADES THE FIGURE ITSELF: the way to
      // it is back up the shadow's lean, `strong` its share of the sun's shade
      const lights = []
      const shadow = (dx, dy, k, color, blur = 0, strong = 1) => {
        drawPlayerShadow(ctx, fig.head.x, feetY, tokR, tokW, { x: dx * k, y: dy * k }, color, fig.u < 1, blur)
        const len = Math.hypot(dx * k, 1, dy * k)
        if (strong * p > 0.004) lights.push({ to: [(-dx * k) / len, -1 / len, (-dy * k) / len], k: strong * p })
      }
      if (rise < 1) {
        // (no shadow while getting up)
      } else if (!isNight) shadow(-Math.sin(sunRad), Math.cos(sunRad), SHADOW_LEN * dayExtreme, `hsla(${sunDeg}, 55%, 32%, ${(0.65 * p).toFixed(3)})`)
      else {
        const fall = Math.min(1, -sunAlt / NIGHT_FALL)
        if (moon.isUp && moon.illum > 0)
          shadow(-Math.sin(moon.moonAngle), Math.cos(moon.moonAngle), SHADOW_LEN * (1 - Math.min(1, moon.alt)), `rgba(0,0,0,${(MOON_SHADOW * moon.illum * fall * p).toFixed(3)})`, 0, MOON_SHADE * moon.illum * fall)
        const look = eyeLook ? Math.hypot(eyeLook.x, eyeLook.y) : 0
        const far = ui.pointer ? Math.min(1, Math.hypot(ui.pointer.x - fig.head.x, ui.pointer.y - fig.head.y) / lampReach) : 0
        const lampLen = SHADOW_LEN * far
        const soft = Math.max(0, far * 2 - 1) ** 2
        if (look > 1e-3) shadow(-eyeLook.x / look, -eyeLook.y / look, lampLen, `rgba(0,0,0,${(LAMP_SHADOW * fall * p).toFixed(3)})`, LAMP_BLUR * soft * BODY_FEET * tokR, LAMP_SHADE * fall)
      }
      if (fig.u < 1) drawPlayerBody(ctx, fig.head.x, fig.head.y, tokR, ink, surface, tokW, 1, fig.tilt, lights) // closed down to the head: no body
      drawPlayer(ctx, fig.head.x, fig.head.y, tokR, ink, surface, tokW, p, 1, lights.length ? { V: figView(fig.tilt), lights, alone: fig.u >= 1 } : null)
      ctx.restore()
    }
    // THE BOARDS' MASTERS, each in its seat at its board's middle: the same
    // figure as yours — your size, but never bigger than the seat's own mark
    // (the hex and its cube lines, its size at 1x), your close-in to the lone
    // head at 1x, the body unfolding from above to the side as you zoom in —
    // SEATED, and drawn over you (while the lattice shows, by where each of you
    // stands). The sun's and the moon's shadows they cast too; the lamp is
    // yours. Each is { y, draw }: `y` the ground it sits on, on the screen.
    function seatedFigures() {
      const out = []
      for (const bc of sim.boards()) {
        if (!sim.npcAt(bc)) continue
        const centre = sim.centreOf(bc)
        if (!sim.isDiscovered(centre)) continue
        const C = hexToPixel(L, centre[0], centre[1], size)
        if (C.x < -size * 2 || C.x > L.w + size * 2 || C.y < -size * 2 || C.y > L.h + size * 2) continue
        if (underClose(C.x, C.y)) continue // (the shrinking tile's own, as the stacks)
        out.push({
          y: C.y,
          draw: () => {
            const rN = Math.min((size * seatK) / 3, tokR) // your size, never past the seat's mark's own (its size at 1x)…
            const wN = Math.min(WZ * seatK, tokW) // …and its line, likewise
            const fw = figWindow(C, C, SIT_FEET, rN, wN, o.startDeg) // (its mark sits the tiles' way, and its cup with it)
            const groundY = fw.head.y + feetDrop(fw.tilt, SIT_FEET) * rN
            ctx.save()
            clipPoly(ctx, fw.clip)
            const lights = []
            const shadow = (dx, dy, k, color, strong = 1) => {
              drawPlayerShadow(ctx, fw.head.x, groundY, rN, wN, { x: dx * k, y: dy * k }, color, fw.u < 1, 0, true)
              const len = Math.hypot(dx * k, 1, dy * k)
              if (strong > 0.004) lights.push({ to: [(-dx * k) / len, -1 / len, (-dy * k) / len], k: strong })
            }
            if (!isNight) shadow(-Math.sin(sunRad), Math.cos(sunRad), SHADOW_LEN * dayExtreme, `hsla(${sunDeg}, 55%, 32%, 0.65)`)
            else if (moon.isUp && moon.illum > 0) {
              const fall = Math.min(1, -sunAlt / NIGHT_FALL)
              shadow(-Math.sin(moon.moonAngle), Math.cos(moon.moonAngle), SHADOW_LEN * (1 - Math.min(1, moon.alt)), `rgba(0,0,0,${(MOON_SHADOW * moon.illum * fall).toFixed(3)})`, MOON_SHADE * moon.illum * fall)
            }
            if (fw.u < 1) drawJointedFigure(ctx, fw.head.x, fw.head.y, rN, ink, surface, wN, POSES.sit, SKELETON, 1, 1, figView(fw.tilt), BODY_ROUND, false, lights) // closed down to the head: no body
            boldHex(fw.head.x, fw.head.y, rN, true, wN) // the seat's own mark for a head: the hex…
            thinSegs(fw.head.x, fw.head.y, rN, 0, [0, 2, 4], wN * 0.2) // …and its thin cube lines
            ctx.restore()
          }
        })
      }
      return out
    }
    // YOU AND THEM GO UNDER THE NIGHT: the veil below lies over you as over the
    // world, and you stand in your own lamp's light — the things on your tile
    // under you, you, and the seated figures over you (while the lattice
    // shows, by where each stands: the standing pass).
    // …and while the MENU is up this same figure is drawn with the menu's
    // scene instead, over its tile's things and the blur (see the menu's tile);
    // through the close it draws here again, on its way back to the map's zoom
    // THE STANDING PASS: at 1x you, then the seated figures over you; while the
    // lattice shows, you, them and everything that stands on it (`standing`,
    // put by drawThings) by where each stands — the higher on the screen, the
    // farther back
    {
      const you = !ui.dayEnd && !ui.menu
      if (!latticeIn) {
        if (you) drawFigure()
        for (const f of seatedFigures()) f.draw()
      } else {
        if (you) standing.push({ y: fig.at.y, draw: drawFigure })
        standing.push(...seatedFigures())
        standing.sort((a, b) => a.y - b.y)
        for (const it of standing) it.draw()
      }
      ctx.globalAlpha = 1
    }
    // THE NIGHT VEIL — over the WHOLE world (2026-08-31): ground, trail,
    // stacks, figures and the player all drew above in their TRUE colours, and
    // the night is this ONE wash laid over the lot, the lamp's hole riding the
    // eye. Nothing world-side reacts to the light any more — being visible at
    // night simply means standing inside the lamp's reach. What must READ
    // after dark draws after it: the hover cues, the fan, the
    // clock, every label.
    const tVeil = perfNow()
    // (the menu has no eye in the world pass: its lamp stands where the figure does)
    mapLight(ctx, L, eye || (ui.menu ? fig.at : lightAt), size, {
      sunAlt,
      sunDeg,
      isNight,
      moon,
      douse: !!ui.dayEnd, // asleep, YOUR lamp is out — the dream does the seeing
      lampK: lampReach / (LAMP_R * size),
      // …and the world's own source, which douse never touches: the arrow's own
      // light, riding its tip. Before there is an arrow there is none.
      lights: arrow ? [{ x: arrow.tip.x, y: arrow.tip.y, r: TIP_R, core: TIP_CORE, e: TIP_E }] : [],
      // …AND NOTHING SHINES THROUGH A WALL — every light is asked, the lamp at
      // your eye included, and the answer comes straight off the sim's wall bits
      occlude
    })
    perfAdd("veil", tVeil)
    // the player's own frontier dots — DISCOVERY marks, full bright over the
    // veil at any hour, in the night ink: light points on the blackened unknown
    for (const k of dots) {
      const [q, r] = k.split(",").map(Number)
      const c = hexToPixel(L, q, r, size)
      frontierDot(ctx, c.x, c.y, nightInk, 1, 2.5 * zw)
    }
    // THE RAY AND WHAT CAME BACK DOWN IT, over the night and over you (standing
    // in the open doorway, the shaft crosses you). Both drew after the menu until 2026-09-09, up
    // with the title bar: the menu snapshots the world MID-FRAME, so a line drawn
    // later came out sharp over a blurred map — chrome, which neither of these
    // is. Here they are in the snapshot and go soft with the ground they belong
    // to. It costs them the two passes that follow the
    // menu: the whoosh now drags them with the map on the ride home, and the
    // day-change dip fades them with the world it is swapping. Both of those are
    // the world's own motion, and these are the world's own drawing.
    //
    // THE ANGLE LINE: the seed angle's ray out of the home centre (global
    // origin) and off past any screen edge — the same ray that seeds the gate,
    // and the one thing the whole world was cut from. It rides ABOVE the world
    // AND above the night (2026-09-05): under the ground it only showed through
    // fog, and the veil then swallowed what was left, so at the hour the world
    // opens on — night — it was all but gone. On the night ink at the weight it
    // was drawn at, so the picker's line, the sleep screen's and this one are
    // one line. Its inner end is the gate's — see rayFrom.
    {
      const rad = (sim.angle() * Math.PI) / 180
      const origin = hexToPixel(L, 0, 0, size)
      const len = 2 * (frame.w + frame.h) + Math.hypot(origin.x - frame.cx, origin.y - frame.cy) // safely past any screen edge, wherever home is
      const from = rayFrom || origin
      ctx.strokeStyle = nightInk
      ctx.globalAlpha = 0.45
      ctx.lineWidth = 1.5 * zw
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.lineTo(origin.x + Math.sin(rad) * len, origin.y - Math.cos(rad) * len)
      ctx.stroke()
      ctx.globalAlpha = 1
    }

    // …AND THE ARROW COMES BACK DOWN IT, AND STAYS. It rides the line home, head
    // first, out of wherever it went — gathering speed the whole way, the loose's
    // own flight run backwards — and strikes the wall. Then it drives ON through
    // the break, shortening from the flight's own 2.2 tiles to the ANGLE TILE'S
    // LENGTH, and there it stops: head at the far side of the doorstep, nock at
    // the wall it came through, spanning the doorway. There it is from that day —
    // the same one element, come to rest, drawn by this same block for good.
    // Its HEAD is the setup bow's exactly (0.32 × 0.2 of a tile at the shaft's own
    // weight) and it never shrinks: an arrow keeps its head. Head and weight are
    // PATH MARKS (pathK) and the shaft spans the doorway — each at most its 1x
    // size, the shaft shortening from its tail past that.
    // ABOVE the night, like home's own beacon — what the shot means has to read at
    // any hour. The pose is `arrow`, worked out with the veil: the light on its
    // tip was already punched out of the night by the time we get here. HELD at
    // the clock ring or thrown out past it (the doorway gone beyond), the arrow
    // draws there and the light stays in the doorway — the way home is pointed,
    // never lit.
    if (arrow) {
      const { tip: head, dir, len } = arrow.held || arrow
      const nock = { x: head.x - dir.x * len, y: head.y - dir.y * len }
      ctx.strokeStyle = nightInk
      ctx.globalAlpha = 1
      ctx.lineWidth = SHOT_W * pathK
      ctx.lineCap = "round" // a shaft has ends, not cuts
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.moveTo(nock.x, nock.y)
      ctx.lineTo(head.x, head.y)
      ctx.stroke()
      arrowTip(ctx, nock.x, nock.y, head.x, head.y, nightInk, uiSize * pathK * 0.32, uiSize * pathK * 0.2, SHOT_W * pathK)
      ctx.lineCap = "butt" // hand the context back clean
    }

    if (ui.thought && !ui.dayEnd && !ui.menu) onLayer("labels", () => drawThought(ctx, L, ui.thought, fig.head, tokR, ui.thoughtAway))
    // the HOLLOW BODY — one drawing for the sleeper, the dream's walker, and
    // the wake ride below (a function declaration so the dream block, later in
    // the frame, reaches it too)
    function ghostCube(gp, a) {
      const r2 = size * (2 / 3)
      const w2 = r2 * S3
      const h2 = r2 / 2
      ctx.strokeStyle = nightInk
      ctx.globalAlpha = a
      ctx.lineWidth = 1.5 * zw
      ctx.lineJoin = "round"
      ctx.lineCap = "round"
      ctx.beginPath()
      ctx.moveTo(gp.x, gp.y - r2)
      ctx.lineTo(gp.x + w2, gp.y - h2)
      ctx.lineTo(gp.x + w2, gp.y + h2)
      ctx.lineTo(gp.x, gp.y + r2)
      ctx.lineTo(gp.x - w2, gp.y + h2)
      ctx.lineTo(gp.x - w2, gp.y - h2)
      ctx.closePath()
      ctx.stroke()
      const ell = r2 / 2
      ctx.beginPath()
      ctx.moveTo(gp.x, gp.y)
      ctx.lineTo(gp.x + ell * S3, gp.y - ell / 2)
      ctx.moveTo(gp.x, gp.y)
      ctx.lineTo(gp.x - ell * S3, gp.y - ell / 2)
      ctx.moveTo(gp.x, gp.y)
      ctx.lineTo(gp.x, gp.y + ell)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    // WAKING, THE GHOST COMES HOME WITH YOU (2026-08-31): through the ride
    // back from wherever the dream left the camera — it plays during the night
    // sweep, straight off the wake click — the hollow body hangs PINNED to the
    // view's centre while the world slides under it, until home arrives and it
    // lands in the cube (the sleeper it merges with is the same drawing).
    // Drawn into the whoosh's feedback, so it smears behind itself: dragged.
    if (smearOn && camAnimating()) ghostCube({ x: frame.cx, y: frame.cy }, 0.6)
    // hovering a reachable (dotted) undiscovered tile — PEERING INTO THE FOG: a
    // soft glow pools in the cell (the fog's own soft language, no hard fill),
    // under the outline. Both ride the night ink, so the effect reads on the
    // blackened unknown after dark too (theme ink went invisible there).
    if (hoverAt && !sim.isDiscovered(ui.hovered) && dots.has(key(ui.hovered)) && !underClose(hoverAt.x, hoverAt.y)) {
      const c = hoverAt
      fogHover(ctx, c.x, c.y, size, o.startDeg, nightInk, true, 1.5 * zw)
      // …and the tile's own dot, back over the glow
      frontierDot(ctx, c.x, c.y, nightInk, 1, 2.5 * zw)
    }
    // the HOVER CUE, over the world, the player and the night alike
    if (hoverLit) drawHoverCue()
    // the hover preview follows the cursor: it runs tile-centre to tile-centre as
    // usual, but the LAST leg anchors where it enters the hovered tile (the edge
    // crossing) and finishes at the cursor rather than the tile's centre. Solid
    // white and ABOVE the night veil, with the hover cue — a reading, never washed.
    if (hov && hov.length >= 2) {
      const pts = hov.map(h => hexToPixel(L, h[0], h[1], size))
      let entry = pts[pts.length - 2] // fallback: the prior tile centre
      if (ui.pointer) {
        const last = pts[pts.length - 1]
        const prev = pts[pts.length - 2]
        entry = { x: (last.x + prev.x) / 2, y: (last.y + prev.y) / 2 } // the edge crossing
        pts[pts.length - 1] = entry
        pts.push({ x: ui.pointer.x, y: ui.pointer.y })
      }
      const tip = pts[pts.length - 1]
      const dash = [5 * pathK, 5 * pathK]
      // …and never over the menu's tile: open or closing, your tile stays the map's
      ctx.save()
      if (closeR) {
        ctx.beginPath()
        ctx.rect(0, 0, L.w, L.h)
        hexCorners(shrinkAt.x, shrinkAt.y, closeR + 1, o.startDeg).forEach((pt, k) => (k ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
        ctx.closePath()
        ctx.clip("evenodd")
      }
      if (bad) {
        // the refused trail: red inside a white contour, a pathK either side
        strokePixels(ctx, pts, HOV_WHITE, 4.5 * pathK, 1, dash)
        strokePixels(ctx, pts, hovColor, 2.5 * pathK, 1, dash)
        crossTip(ctx, tip.x, tip.y, HOV_WHITE, uiSize * pathK, 5 * pathK, 1)
        crossTip(ctx, tip.x, tip.y, hovColor, uiSize * pathK, 3 * pathK, 1)
      } else {
        strokePixels(ctx, pts, hovColor, 2.5 * pathK, 1, dash)
        arrowTip(ctx, entry.x, entry.y, tip.x, tip.y, hovColor, uiSize * pathK * 0.32, uiSize * pathK * 0.2, 2.5 * pathK)
      }
      ctx.restore()
    }
    function drawHoverCue() {
      const hcs = hexCorners(hoverAt.x, hoverAt.y, size, o.startDeg)
      const hin = hexCorners(hoverAt.x, hoverAt.y, size * TILE_INNER, o.startDeg)
      const segs = []
      const ring = pts => pts.forEach((p, k) => segs.push([p, pts[(k + 1) % pts.length]]))
      ring(hcs)
      ring(hin)
      hin.forEach((p, k) => segs.push([p, hcs[k]]))
      if (areaCue) {
        ring(hexCorners(hoverAt.x, hoverAt.y, size * CENTRE_IN, o.startDeg))
        for (let k = 1; k <= 3; k++) {
          const a = ((areaDeg(k) + 60) * Math.PI) / 180 // an arm of the Y, between diamond k and the next
          const at = r => ({ x: hoverAt.x + size * r * Math.cos(a), y: hoverAt.y + size * r * Math.sin(a) })
          segs.push([at(CENTRE_IN), at(TILE_INNER)])
        }
      }
      // the bold one: the area under the pointer, or zoomed out the tile itself
      const bold = areaCue && ui.hoverSpot != null ? areaPoly(hoverAt.x, hoverAt.y, size, ui.hoverSpot) : hcs
      // …and the hairlines leave out what it covers, so no line darkens twice
      const near = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 0.01
      const under = ([p, q]) => bold.some((b, k) => {
        const c = bold[(k + 1) % bold.length]
        return (near(p, b) && near(q, c)) || (near(p, c) && near(q, b))
      })
      // AS THE LATTICE COMES IN the cue turns from the night ink to black and
      // firms up, on the lattice's own amount: the areas' grid over the
      // triangles' — and the triangle under the pointer lights
      const cueInk = latK > 0.002 ? `color-mix(in srgb, #000 ${Math.round(latK * 100)}%, ${nightInk})` : nightInk
      if (latK > 0.002 && ui.hoverCorner && eq(ui.hoverCorner.g, ui.hovered)) {
        // a CORNER under the pointer: a circle on it, the place you'd stand
        const c = hexToPixel(L, ui.hovered[0] + ui.hoverCorner.c[0], ui.hovered[1] + ui.hoverCorner.c[1], size)
        ctx.fillStyle = "#000"
        ctx.globalAlpha = 0.35 * latK
        ctx.beginPath()
        ctx.arc(c.x, c.y, ((size * S3) / LATTICE) * 0.22, 0, Math.PI * 2)
        ctx.fill()
      } else if (latK > 0.002 && ui.hoverTri && eq(ui.hoverTri.g, ui.hovered)) {
        ctx.fillStyle = "#000"
        ctx.globalAlpha = 0.35 * latK
        ctx.beginPath()
        triCorners(ui.hoverTri.t).forEach(([q, r], k) => {
          const c = hexToPixel(L, ui.hovered[0] + q, ui.hovered[1] + r, size)
          k ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)
        })
        ctx.closePath()
        ctx.fill()
      }
      ctx.strokeStyle = cueInk
      ctx.globalAlpha = 0.75 + 0.25 * latK
      ctx.lineJoin = "round"
      ctx.beginPath()
      for (const sg of segs) if (!under(sg)) ctx.moveTo(sg[0].x, sg[0].y), ctx.lineTo(sg[1].x, sg[1].y)
      ctx.lineWidth = HOVER_THIN * (1 + 0.5 * latK)
      ctx.stroke()
      ctx.beginPath()
      bold.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
      ctx.closePath()
      ctx.lineWidth = HOVER_BOLD
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    // …and THE EYE, on top of the token AND the veil (it is the lamp's own
    // centre and the cursor's twin — a reading, never washed), awake and out
    // of the menu only (the menu's own world pass is cached, and a cached eye
    // is a dead one).
    eyeMoving = false
    if (!ui.dayEnd && !ui.menu && !ui.replay && !ui.browsing && riseAmt() >= 1) {
      const hd = fig.head // the eye rides the head
      const rBody = tokR // the head's own circumradius
      // the cursor's own size on the old lone head, scaling with the head (eyeK)
      const dotR = 3 * eyeK
      // ONE RULE EVERYWHERE (2026-08-28): half the body's radius is the eye's
      // CEILING, on the map exactly as in the menu — it follows the cursor
      // straight in, so a pointer at the middle meets it there and they merge,
      // and a far one only pulls it out to that limit. (It used to roam the
      // whole hex out here; the two behaved differently for no reason.)
      const rPin = rBody * 0.5
      let tx = 0
      let ty = 0
      if (ui.pointer) {
        const dx = ui.pointer.x - hd.x
        const dy = ui.pointer.y - hd.y
        const d = Math.hypot(dx, dy) || 1
        const k = Math.min(1, rPin / d)
        tx = (dx * k) / rBody
        ty = (dy * k) / rBody
      }
      // PINNED TO THE HEAD: only the LOOK eases — a quick, soft follow of the
      // cursor — while the eye rides the head exactly, so a walk, a pan or a
      // zoom never leaves it floating behind
      if (!eyeLook) eyeLook = { x: tx, y: ty }
      eyeLook.x += (tx - eyeLook.x) * 0.22
      eyeLook.y += (ty - eyeLook.y) * 0.22
      eyeMoving = Math.hypot(tx - eyeLook.x, ty - eyeLook.y) * rBody > 0.4
      eye = { x: fig.at.x + eyeLook.x * rBody, y: fig.at.y + eyeLook.y * rBody } // the lamp's point
      ctx.globalAlpha = 1
      ctx.beginPath()
      ctx.arc(hd.x + eyeLook.x * rBody, hd.y + eyeLook.y * rBody, dotR, 0, Math.PI * 2)
      ctx.fillStyle = ink
      ctx.fill()
      ctx.lineWidth = 1.5 * eyeK // …and its paper ring
      ctx.strokeStyle = surface
      ctx.stroke()
    } else (eye = null), (eyeLook = null)

    // THE HOVER FAN'S ONE LAYER (2026-08-10): the leader hairlines draw HERE —
    // above the whole world (ground, trail, stacks, home's opaque repaint, the
    // cubes) and below the chrome and the label boxes, which land at the end
    // of the frame. It used to draw before the stacks ("under the trail") and
    // every opaque thing painted later could bury it — home's centre did, then
    // its neighbours' fans crossing that tile did. One pass, one altitude,
    // no per-case re-lays.
    labelFan(ctx, hoverLabel)

    // ── THE DREAM'S VEIL (2026-08-10): memory is a narrow lantern. While a
    // lap plays, everything past a few tiles of the ghost sinks into a deep
    // indigo dark, and what remains wears a faint violet wash — the dream
    // grade without a live blur's cost (one gradient + two fills a frame).
    // Under the clock and all chrome; the bed/ghost draw later, inside it.
    if (ui.dayEnd && !ui.dayEnd.leaving && dreamP) {
      const at2 = dreamP.pos || dreamLast || v.player
      const gp3 = hexToPixel(L, at2[0], at2[1], size)
      const gV = ctx.createRadialGradient(gp3.x, gp3.y, size * 3.2, gp3.x, gp3.y, size * 7)
      gV.addColorStop(0, dreamDark(0))
      gV.addColorStop(1, dreamDark(0.9))
      ctx.fillStyle = gV
      ctx.fillRect(0, 0, L.w, L.h)
      ctx.fillStyle = dreamWash // the wash over what's left, in your own hue
      ctx.fillRect(0, 0, L.w, L.h)
      // THE LOOP'S SEAM, EVERYWHERE (2026-08-10): the world sinks with the
      // mark as the lap closes and rises with it as the next opens — in the
      // veil's own indigo, never a hard black.
      const SEAM_W = 0.02 // the seam's own share of the lap — a blink, not a dip
      const lpW = dreamLapPhase()
      // EASE-IN-OUT QUART on the seam (2026-08-28): the fade ran on raw phase,
      // which reads as a flat linear dip. Both ends are soft now and the middle
      // moves — the day closing and opening rather than a dimmer being slid.
      const easeQ = u => (u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2)
      const darkW = easeQ(
        Math.max(lpW > 1 - SEAM_W ? (lpW - (1 - SEAM_W)) / SEAM_W : 0, lpW < SEAM_W ? 1 - lpW / SEAM_W : 0)
      )
      if (darkW > 0.002) {
        ctx.globalAlpha = darkW
        ctx.fillStyle = dreamDark(1)
        ctx.fillRect(0, 0, L.w, L.h)
        ctx.globalAlpha = 1
      }
    }

    // the clock rides ABOVE the world — trail, tiles, cubes all draw under it.
    // Menu frames draw it AFTER the world-blur snapshot instead — drawing it
    // here too would leave its blurred ghost under the sharp redraw, reading
    // as a drop shadow
    if (!ui.menu) {
      const tClock = perfNow()
      drawClock()
      perfAdd("clock", tClock)
    }
    // on CLOSE the ring is still easing back down to the sky — keep drawing it
    // over the world until it settles (the TILE's own shrink moved up to the
    // ground, where it belongs — see closingTile)
    // …and while a LEVEL GAINED stands out, its element alone (levelNote)
    if (!ui.menu && (menuOpen01 > 0.001 || levelsShown())) {
      const tRing = perfNow()
      drawSkills()
      perfAdd("ring", tRing)
    }

    // the radial menu — laid out on the REAL hex grid (6 slots on the
    // player's neighbours; a folder fans onto outward cells, ≤3 then ≤5 = 8).
    // Z-order, lowest first: blurred map → menu → tile → player → npc (the
    // last three arrive together as the punched-out sharp redraw, ON TOP of
    // the menu — the player/figure stacking is already in the snapshot).
    menuLayout = null
    skillLayout = []
    if (ui.menu) {
      const P = v.player
      const hub = hexToPixel(L, P[0], P[1], size)

      // blur + dim the whole world. Cached on a stamp of everything under it: view
      // (camera/canvas/zoom/theme) AND world/time (an in-menu learn spends minutes —
      // sun, shadows and ground all move, and a stale backdrop would show the old
      // world). Rendered at QUARTER resolution — it's blurred anyway, so upscaling
      // it is visually lossless, and the filter cost drops ~16×. That makes it cheap
      // enough to rebuild on every glide frame, so the blurred world TRACKS the
      // camera and the zoom instead of freezing and snapping.
      // Canvas sizes are only reassigned when they actually differ — reassigning even
      // the same size reallocates the whole backing store (an allocation storm at 60fps).
      const cv = ctx.canvas
      const dpr = cv.width / L.w
      const blurStamp = [
        cv.width, cv.height, Math.round(cam.x), Math.round(cam.y), size.toFixed(2), surface, // …and the zoom: it springs in under the menu
        sim.worldStamp(), sim.day(), Math.round(sim.dayBudget() - sim.energy())
      ].join("|")
      if (!menuBlur) menuBlur = document.createElement("canvas")
      const BLUR_SCALE = 4 // backdrop downscale (device px) — blur radius scales to match
      const bw = Math.max(1, Math.round(cv.width / BLUR_SCALE))
      const bh = Math.max(1, Math.round(cv.height / BLUR_SCALE))
      if (menuBlur.width !== bw) menuBlur.width = bw
      if (menuBlur.height !== bh) menuBlur.height = bh
      if (menuBlurStamp !== blurStamp) {
        const tBlur = perfNow()
        const bx = menuBlur.getContext("2d") // BLURRED + dimmed backdrop, quarter-res
        bx.setTransform(1, 0, 0, 1, 0, 0)
        bx.clearRect(0, 0, bw, bh)
        bx.filter = `blur(${((6 * dpr) / BLUR_SCALE).toFixed(2)}px)` // ≙ blur(6px) CSS at full res
        bx.drawImage(cv, 0, 0, bw, bh)
        bx.filter = "none"
        bx.globalAlpha = 0.22
        bx.fillStyle = nightSurface // the dim wash inverts with the night
        bx.fillRect(0, 0, bw, bh)
        bx.globalAlpha = 1
        menuBlurStamp = blurStamp
        perfAdd("blur", tBlur)
      }
      // THE BLUR, BUT NOT YOUR TILE: the map is zoomed in around the tile you
      // stand on (the menu's zoom, set at the top of the frame), and that tile
      // — the map's own, laid again over the trail and the hover (see the
      // menu's tile) — stays sharp
      const hub0 = hexToPixel(L, P[0], P[1], size)
      const cs0 = hexCorners(hub0.x, hub0.y, size, o.startDeg)
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, L.w, L.h)
      cs0.forEach((pt, k) => (k ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
      ctx.closePath()
      ctx.clip("evenodd")
      ctx.drawImage(menuBlur, 0, 0, L.w, L.h) // upscale — blurry pixels, lossless to stretch
      ctx.restore()
      // THE MENU'S TILE IS YOUR OWN, on the zoomed map: the map itself springs
      // in around it, so no copy of it is drawn here. Over it only the menu's
      // own marks — the icon creator's cube LATTICE, rows of triangles laid
      // along all three ways of the sides — and, a shade firmer, the AREAS you
      // stand on: the shore's six edges, the centre hex and the Y that cuts
      // the ring round it into three diamonds — the areas going as a category
      // opens, with the mark itself, and the lattice staying, inside a skill too.
      {
        const spotsA = 1 - morphP
        const ruled = !!tileDress(P).rule // a home cell: the chart's black rule
        latticeRows(ctx, hub0.x, hub0.y, size, o.startDeg, ruled ? "#000" : ink, 0.2)
        if (spotsA > 0.002) {
          ctx.save()
          clipPoly(ctx, cs0)
          ctx.strokeStyle = ruled ? "#000" : ink
          ctx.lineWidth = 1
          // the areas: the shore's inner edge and its spokes, the centre hex,
          // and an arm of the Y out from each of its corners that face the
          // corners between DIRS 0–1, 2–3 and 4–5
          ctx.beginPath()
          const rim0 = hexCorners(hub0.x, hub0.y, size, o.startDeg)
          const in0 = hexCorners(hub0.x, hub0.y, size * TILE_INNER, o.startDeg)
          in0.forEach((pt, k) => (k ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
          ctx.closePath()
          in0.forEach((pt, k) => (ctx.moveTo(pt.x, pt.y), ctx.lineTo(rim0[k].x, rim0[k].y)))
          hexCorners(hub0.x, hub0.y, size * CENTRE_IN, o.startDeg).forEach((pt, k) => (k ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
          ctx.closePath()
          const f = o.f
          for (let m = 0; m < 3; m++) {
            const a = DIRS[2 * m]
            const b = DIRS[2 * m + 1]
            const q = (a.q + b.q) / 3 // the corner, a third of the way to the diagonal neighbour
            const r = (a.r + b.r) / 3
            const cx = size * (f[0] * q + f[1] * r)
            const cy = size * (f[2] * q + f[3] * r)
            ctx.moveTo(hub0.x + cx * CENTRE_IN, hub0.y + cy * CENTRE_IN)
            ctx.lineTo(hub0.x + cx * TILE_INNER, hub0.y + cy * TILE_INNER)
          }
          ctx.globalAlpha = 0.4 * spotsA
          ctx.stroke()
          ctx.restore()
        }
        menuTile = { x: hub0.x, y: hub0.y, r: size, deg: o.startDeg } // …exactly what's under the menu
        // (the faced FIGURE draws in the live foreground — drawFacedFigure —
        //  because this pass is CACHED while the menu sits idle: drawn here it
        //  never saw the cursor move.)
      }
      // …and YOU, standing in it: the map's own figure and its shadows, sharp
      // over the tile's marks and over the blur where you stand past its rim
      if (!ui.dayEnd) drawFigure()
      const tClock = perfNow()
      drawClock() // the clock stays sharp over the blurred, dimmed world
      perfAdd("clock", tClock)
      // (the skills ring + its label draw LAST, at the very end of the frame, so the
      //  whole static scene beneath them can be captured for the idle-hover cache)

      const pc = hub
      // THE FAN'S OWN GRID: the seats sit on the real grid's cells round your
      // tile, but at the view's own unit — the world's zoom leaves them be
      const fanAt = cell => {
        const q = hexToPixel(L, cell[0], cell[1], size)
        return { x: pc.x + (q.x - pc.x) / worldZoom, y: pc.y + (q.y - pc.y) / worldZoom }
      }
      // screen angle of a cell from the player: 0 at top, clockwise
      const ang = cell => {
        const q = fanAt(cell)
        return (Math.atan2(q.x - pc.x, -(q.y - pc.y)) + Math.PI * 2) % (Math.PI * 2)
      }
      const angDiff = (a, b) => {
        let d = Math.abs(a - b) % (Math.PI * 2)
        return d > Math.PI ? Math.PI * 2 - d : d
      }
      // THE SEATS GROW WITH THE LIST (2026-09-02): the six neighbours first,
      // then the next ring out, then the next — the grid fills as needed, and
      // the silhouette stays one shape because every outer ring touches the
      // filled ring inside it.
      // FROM THE TILE'S OUTER ROW (2026-09-14): ring 1 is under the menu's tile, so
      // the seats start on ring 2 and go out from there. `ang` is 0 at the top and
      // grows clockwise, so this order IS the fill order — first item at noon.
      // …and RING 2 IS TWO ROUNDS, not one: the six LEAP cells first — the tiles
      // your diagonal reaches, straight out across the edge two neighbours share —
      // then the six that sit between them. So a short list wears the leap's own
      // star and only a long one fills the gaps in.
      const leapCells = DIRS.map((_, d) => [
        P[0] + DIRS[d].q + DIRS[(d + 1) % 6].q,
        P[1] + DIRS[d].r + DIRS[(d + 1) % 6].r
      ])
      const isLeap = c => leapCells.some(x => eq(x, c))
      const byAng = cs => cs.sort((a, b) => ang(a) - ang(b))
      const ring2 = Hex.ring(P, 2)
      const rings = [
        byAng(ring2.filter(isLeap)),
        byAng(ring2.filter(c => !isLeap(c))),
        ...[3, 4].map(k => byAng(Hex.ring(P, k)))
      ]
      const used = new Set([key(P)])
      const cells = [] // { node, cell, child }
      const self = ui.menu.self || []
      const them = ui.menu.them || []
      // slots: skills pin to the DIRECT-left/right cells; the rest of self
      // fills the left side, them the right (full ring when nothing faces us)
      const cellX = cell => fanAt(cell).x
      const claim = (n, cell, child) => {
        if (!cell || used.has(key(cell))) return false
        cells.push({ node: n, cell, child })
        used.add(key(cell))
        return true
      }
      const pinnedCell = n =>
        n.slot === "W" ? [P[0] - 2, P[1]] : n.slot === "E" ? [P[0] + 2, P[1]] : null // one row OUT (2026-08-10, was ±1)
      for (const n of [...self, ...them]) if (n.slot) claim(n, pinnedCell(n))
      const free = side => {
        for (const ring of rings) {
          const open = ring.filter(c => !used.has(key(c)) && (side === 0 || Math.sign(cellX(c) - pc.x) === side))
          if (open.length) return open
        }
        return []
      }
      for (const n of them) if (!n.slot) claim(n, free(1)[0])
      // …and self takes the cells IN SEAT ORDER (see seatNodes): an empty seat
      // still spends its cell, so nothing shifts up into it, but it never joins
      // `cells` — so it draws nothing and the card's union notches around it.
      const side = them.length ? -1 : 0
      for (const n of seatNodes(ui.menu.skill, self)) {
        if (n?.slot) continue // pinned: it took its own cell above
        const cell = free(side)[0]
        if (!cell) break
        if (n) claim(n, cell)
        else used.add(key(cell))
      }

      // the open folder fans its children onto outward cells: the (≤3) ring-2
      // cells beyond its slot, then (≤5) ring-3 past those — 8 = two full rows.
      // Only cells that actually receive a child join the silhouette (snug fit).
      const open = cells.find(c => c.node.id === ui.menu.openId)
      let folderCells = null
      if (open && open.node.children?.length) {
        const r2 = Hex.neighbors(open.cell)
          .filter(c => Hex.distance(P, c) === 2 && !used.has(key(c)))
          .sort((a, b) => angDiff(ang(a), ang(open.cell)) - angDiff(ang(b), ang(open.cell)))
          .slice(0, 3)
        const r3 = []
        for (const c of r2)
          for (const n of Hex.neighbors(c))
            if (Hex.distance(P, n) === 3 && !r3.some(x => eq(x, n))) r3.push(n)
        r3.sort((a, b) => angDiff(ang(a), ang(open.cell)) - angDiff(ang(b), ang(open.cell)))
        const outCells = [...r2, ...r3.slice(0, 5)]
        folderCells = [open.cell]
        open.node.children.forEach((n, i) => {
          if (outCells[i] && claim(n, outCells[i], true)) folderCells.push(outCells[i])
        })
      }

      // background silhouettes — occupied cells as oversized hexes in ONE
      // path each (no seams), ~quarter-tile padding. The open folder's group
      // gets its own snug silhouette with a darker thin border around it.
      const silhouette = cellList => {
        ctx.beginPath()
        for (const cell of cellList) {
          const cp2 = fanAt(cell)
          const cs = hexCorners(cp2.x, cp2.y, uiSize, o.startDeg) // …flush to the hexes, no padding
          cs.forEach((pt, k2) => (k2 ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)))
          ctx.closePath()
        }
      }
      // rim trick: stroke the union path first (2px, half in half out), then
      // fill it — the fill covers the inner half and every internal edge, so
      // only a crisp ~1px outer border survives around the union
      // the silhouette card: drop shadow under the union, then a 1pt white
      // (surface) border — internal stroke edges vanish into the same-colour
      // fill, so only the outer boundary reads
      // THE FAN RIDES THE FOCUS EASE (2026-08-10): inside a category its hexes
      // fade UP with the pull; backing out, the ring's own nodes join the
      // all-at-once fade-in of the ease's last half. At rest this is 1.
      // ONLY INSIDE A SKILL (2026-08-28): the white card belongs to a
      // category's fan. On the ring there is no card at all — I had it fading
      // in on open, which is not what it's for.
      const fanA = ui.menu.skill ? focus01 : 0
      const rimmed = (cellList, mul = fanA) => {
        silhouette(cellList)
        ctx.save()
        ctx.shadowColor = "rgba(0,0,0,0.28)"
        ctx.shadowBlur = 12
        ctx.shadowOffsetY = 3
        ctx.fillStyle = surface
        ctx.globalAlpha = 0.97 * mul
        ctx.fill()
        ctx.restore()
        ctx.strokeStyle = surface
        ctx.globalAlpha = mul
        ctx.lineWidth = 1
        ctx.stroke()
      }
      ctx.save()
      // (the centre cell stays OUT of the card: it's the close tile's, drawn
      //  under the card — joined, the card's paper covered the close)
      rimmed(cells.filter(c => !c.child).map(c => c.cell))
      if (folderCells) rimmed(folderCells)
      ctx.restore()

      // THE LEAP LINES: a spoke from the middle out to every seat your diagonal
      // reaches, straight through the edge the two neighbours between share — the
      // move drawn as the menu's own frame. Under the hexes, so each ends beneath
      // the badge it arrives at.
      if (fanA > 0.002) {
        // …OFF THE TILE'S TIP, not its middle: a diagonal runs through a CORNER of
        // the hex you stand on, so the spoke starts exactly where the tile ends.
        const tipR = menuTile ? menuTile.r : uiSize
        ctx.save()
        ctx.strokeStyle = surface
        ctx.globalAlpha = fanA
        ctx.lineWidth = Math.max(1.5, uiSize * 0.07)
        ctx.lineCap = "round"
        ctx.beginPath()
        for (const c of cells) {
          if (c.child || !isLeap(c.cell)) continue
          const q2 = fanAt(c.cell)
          const dx = q2.x - hub.x
          const dy = q2.y - hub.y
          const d = Math.hypot(dx, dy) || 1
          ctx.moveTo(hub.x + (dx / d) * tipR, hub.y + (dy / d) * tipR)
          ctx.lineTo(q2.x, q2.y)
        }
        ctx.stroke()
        ctx.restore()
        ctx.globalAlpha = 1
      }
      // the item hexes. When a folder is open, the previous level (ring-1,
      // save the open folder itself) fades so focus falls on the new items.
      const dimPrev = ui.menu.openId != null
      const hits = []
      for (const c of cells) {
        const p = fanAt(c.cell)
        const open2 = c.node.id === ui.menu.openId
        const focus = c.node.id === ui.menu.focusId
        const on = !c.node.disabled
        const faded = dimPrev && !c.child && !open2
        const A = (faded ? 0.3 : 1) * fanA
        if (c.node.id === "goHome") {
          // GO HOME wears the HOME BOARD'S CENTRE TILE's exact dress — the empty
          // resting stack from the map: hairline tile ring, thin radials, the
          // inverted bold-Y seat waiting for you. The destination itself, verbatim.
          ctx.globalAlpha = A
          drawStack(p.x, p.y, false)
          ctx.globalAlpha = 1
          if (fanA > 0.5) hits.push({ id: c.node.id, node: c.node, x: p.x, y: p.y, r: uiSize * 0.82 })
          continue
        }
        // full tile-size hexes, on the fan's own grid (fanAt)
        const cs = hexCorners(p.x, p.y, uiSize, o.startDeg)
        ctx.beginPath()
        for (let k2 = 0; k2 < 6; k2++) (k2 ? ctx.lineTo : ctx.moveTo).call(ctx, cs[k2].x, cs[k2].y)
        ctx.closePath()
        ctx.fillStyle = open2 ? ink : surface
        ctx.globalAlpha = (on ? 1 : 0.6) * A
        ctx.fill()
        ctx.strokeStyle = ink
        ctx.globalAlpha = (on ? 1 : 0.4) * A // full black; states read via fade
        ctx.lineWidth = 0.2
        ctx.stroke()
        ctx.globalAlpha = 1
        // the glyph sits INSIDE its hex (2026-08-28, back off full size): with
        // the card flush to the hexes, a full-bleed glyph left no badge to read
        // — it's the hex that says "button", the glyph only says which.
        // …and a node may name the VERSION it wants (`label: "word"`); with none
        // it gets the group's default, as does a group without that label
        if (c.node.text) {
          // A NAMED HEX (2026-09-02): where a category's items would all wear
          // the same glyph — every recipe, every food — the hex carries the
          // item's NAME instead, small and centred, one word per line, sized
          // down until the widest word fits inside the hex.
          const words = String(c.node.text).split(" ")
          let px = Math.round(uiSize * 0.3)
          ctx.font = gameFont(px, 500)
          const widest = Math.max(...words.map(w => ctx.measureText(w).width))
          const room = uiSize * 1.4
          if (widest > room) {
            px = Math.max(6, Math.floor((px * room) / widest))
            ctx.font = gameFont(px, 500)
          }
          const lh = px * 1.15
          ctx.fillStyle = open2 ? surface : ink
          ctx.globalAlpha = (on ? 0.95 : 0.4) * A
          ctx.textAlign = "center"
          ctx.textBaseline = "middle"
          words.forEach((w, i) => ctx.fillText(w, p.x, p.y - ((words.length - 1) * lh) / 2 + i * lh))
          ctx.globalAlpha = 1
        } else drawIcon(ctx, c.node.icon, p.x, p.y, uiSize * 0.72, open2 ? surface : ink, (on ? 0.95 : 0.4) * A, c.node.label)
        if (c.node.badge != null) {
          const bx = p.x + uiSize * 0.5
          const by = p.y - uiSize * 0.5
          ctx.globalAlpha = A
          ctx.beginPath()
          ctx.arc(bx, by, uiSize * 0.28, 0, Math.PI * 2)
          ctx.fillStyle = ink
          ctx.fill()
          ctx.fillStyle = surface
          ctx.font = gameFont(Math.round(uiSize * 0.34))
          ctx.textAlign = "center"
          ctx.textBaseline = "middle"
          ctx.fillText(String(c.node.badge), bx, by)
          ctx.globalAlpha = 1
        }
        if (fanA > 0.5) hits.push({ id: c.node.id, node: c.node, x: p.x, y: p.y, r: uiSize * 0.82 })
      }

      // (the PUNCH-OUT is gone — 2026-08-10: the player is no longer baked
      //  sharp into the centre; the ROAMING CUP in the live foreground is the
      //  player now, wandering the spread tile after the cursor.)
      // (the focused node's label + the skill reference draw in drawMenuForeground,
      //  at the end of the frame — live on cached frames, and on top of the ring)
      menuLayout = { hits }
    }

    // the player card (your tile / the faced figure), a bare block top-right.
    // Menu open → it joins the live foreground (drawMenuForeground) instead, so it
    // sits above the ring and never bakes stale rows into the scene cache.
    if (!ui.menu) {
      // (the standing card is hover-only now — see the place name's corner)
      drawSideViews() // the pack chips + the corner rows, menu closed too
    }

    // on-screen QUICK BUTTONS, lower-right, menu closed — the day's commonest
    // THE TWO CORNER BUTTONS (2026-08-10): out of the menu and onto the
    // screen — SLEEP (or WAKE, while you're dreaming) on the lower LEFT, PLAY
    // on the lower RIGHT, each set midway between the clock's ring and its
    // corner along the diagonal. Always visible, one click, no menu.
    drawCornerBtns()
    function drawCornerBtns() {
      const size = uiSize // the view's own unit — the world's zoom never reaches it
    listBusy = false
    if (!ui.helpers?.length) listIn("helpers", false)
    if (!ui.days) listIn("days", false)
    if (!ui.logsOpen) listIn("logs", false)
    if (!ui.meOpen) listIn("me", false)
    if (!ui.games) listIn("angles", false)
    if (!ui.rowMenu) listIn("rowmenu", false)
    quickBtns = []
    quickAnimating = false
    onLayer("buttons", () => {
      const spot = sx => {
        const dx = (sx > 0 ? L.w : 0) - sunCentre.x
        const dy = L.h - sunCentre.y
        const d = Math.hypot(dx, dy) || 1
        const at = (sunDialR + d) / 2
        return { x: sunCentre.x + (dx / d) * at, y: sunCentre.y + (dy / d) * at }
      }
      const list = []
      if (ui.restBtn) list.push({ key: "rest", icon: "sleep", label: "sleep", side: -1 })
      // asleep, the SAME seat is the way out: wake simply replaces sleep —
      // PUNCHED OUT: its glyph is a hole in the hex, the dream showing through
      // …and PRESSED, it's gone (2026-09-09): the button leaves with the click
      // rather than standing there, live-looking, through the whole ride home.
      // (WAKE left the corner with sleep, 2026-09-18 — sleep is the DREAM GLYPH
      //  on the ring now, and wake its own button on that seat asleep: see
      //  THE DREAM, STANDING AS ITS OPEN CATEGORY)
      // mid-walk, the same seat offers STOP — cancel the rest of the route and
      // stand where you are (the sleep button is gated off while pending, so
      // the two never share the corner)
      if (ui.cancelBtn) list.push({ key: "cancel", icon: "close", label: "stop", side: -1 })
      if (ui.playBtn) list.push({ key: "play", icon: "play", label: "play", side: 1 })
      const nowQ = performance.now()
      for (const k of [...quickIn.keys()]) if (!list.some(b => b.key === k)) quickIn.delete(k) // gone → forget, so it pops again next time
      for (const b of list) {
        const { x: bx, y: by } = spot(b.side)
        // ARRIVAL (2026-08-10): each button fades in over its own clock with a
        // small size pop — a hair past full, then settling (easeOutBack).
        if (!quickIn.has(b.key)) quickIn.set(b.key, nowQ)
        const tQ = Math.min(1, (nowQ - quickIn.get(b.key)) / QUICK_MS)
        const c1 = 1.70158
        const c3 = c1 + 1
        const popQ = 0.72 + 0.28 * (1 + c3 * Math.pow(tQ - 1, 3) + c1 * Math.pow(tQ - 1, 2))
        const aQ = Math.min(1, tQ * 2)
        const hov = tQ > 0.5 && !!ui.pointer && Math.hypot(ui.pointer.x - bx, ui.pointer.y - by) <= size * 0.82
        ctx.save()
        ctx.translate(bx, by)
        ctx.scale(popQ, popQ)
        ctx.translate(-bx, -by)
        ctx.globalAlpha = aQ
        if (b.punch) {
          // PUNCHED OUT (2026-08-31): the icon is a HOLE in the hex — whatever
          // is behind (the dream) shows through the glyph itself. Composed on
          // a small sheet: destination-out on the live canvas would cut the
          // world away too.
          const pr = Math.ceil((size / 0.9) * 1.25)
          const dprB = (ctx.getTransform ? ctx.getTransform().a : 1) || 1
          const sideP = Math.ceil(pr * 2 * dprB)
          if (!punchCv || punchCv.width !== sideP) {
            punchCv = document.createElement("canvas")
            punchCv.width = punchCv.height = sideP
          }
          const pc2 = punchCv.getContext("2d")
          pc2.setTransform(dprB, 0, 0, dprB, pr * dprB, pr * dprB)
          pc2.clearRect(-pr, -pr, pr * 2, pr * 2)
          pc2.globalCompositeOperation = "source-over"
          fillHex(pc2, { x: 0, y: 0 }, size / 0.9, surface, 1, o.startDeg)
          pc2.globalCompositeOperation = "destination-out"
          drawIcon(pc2, b.icon, 0, 0, size / 0.9, "#000", 1)
          pc2.globalCompositeOperation = "source-over"
          ctx.globalAlpha = aQ
          ctx.drawImage(punchCv, bx - pr, by - pr, pr * 2, pr * 2)
        } else {
          fillHex(ctx, { x: bx, y: by }, size / 0.9, surface, aQ, o.startDeg)
          drawIcon(ctx, b.icon, bx, by, size / 0.9, ink, 0.95 * aQ)
        }
        if (hov) {
          const cs = hexCorners(bx, by, size, o.startDeg)
          ctx.beginPath()
          for (let k2 = 0; k2 < 6; k2++) (k2 ? ctx.lineTo : ctx.moveTo).call(ctx, cs[k2].x, cs[k2].y)
          ctx.closePath()
          ctx.strokeStyle = ink
          ctx.globalAlpha = 1
          ctx.lineWidth = 1.5
          ctx.stroke()
        }
        ctx.restore()
        ctx.globalAlpha = 1
        if (tQ > 0.5) quickBtns.push({ key: b.key, x: bx, y: by, r: size * 0.82 })
        if (hov) onLayer("labels", () => cursorLabel(ctx, L, ui.pointer, [{ text: b.label }], size, { outward: false, stroke: ink }))
        if (tQ < 1) quickAnimating = true
      }
    })
    }

    // THE DIP — a day being changed. The WORLD fades out and the new one fades in;
    // the bar, the corners, the labels and the cursor do not, because they are not
    // what changed. So it goes down here: over the map, the trail and the clock,
    // under everything you read and touch. (Through the world's own colour at
    // this hour, not the theme's paper — the map is what's dimming.)
    // THE WHOOSH PRINTS AND CAPTURES HERE — after the world, the clock and the
    // corner buttons, so the ride drags all of them (2026-09-05; it used to sit
    // right after the world and the readings stayed pinned and sharp while the
    // map tore past them). The BAR and its menus are below it and stay crisp:
    // chrome you are reading is never in motion.
    smearPass(ctx)

    if (ui.veil > 0.002) {
      ctx.fillStyle = nightSurface
      ctx.globalAlpha = Math.min(1, ui.veil)
      ctx.fillRect(0, 0, L.w, L.h)
      ctx.globalAlpha = 1
    }

    // THE TITLE BAR, flush in the top-left corner — the same boxes setup built
    // itself out of, each fact in its own: the title, the day, the time.
    // (The day clock proper lives on the sun dial; this is just the reading.)
    // Round to the whole minute FIRST, then split — otherwise a fractional
    // spend near the hour rounds the minutes to 60 while the hour lags (06:60).
    const total = Math.round(spent) // minutes since waking (the day begins at 00:00)
    const hr = Math.floor(total / 60)
    const mn = total % 60
    // …and the TIME cell is also the log's summary: the clock, then whatever
    // happened last, right after it. No label — the time IS the summary, and
    // clicking the bar unrolls the whole day underneath (drawLogs). Asleep, the
    // day has no more minutes to report, so the reading is simply "ended".
    const clock = `${String(hr).padStart(2, "0")}:${String(mn).padStart(2, "0")}`
    barClock = clock // …the days column shows this beside the day it belongs to
    // THE BAR IS ONE LINE (2026-08-10): [title][name][angle][day N][hh:mm][log
    // head]. The title drops the helpers straight DOWN again; the NAME drops
    // who you are (drawMe — it stood in the lower-left corner until 2026-09-02);
    // the angle cell is the one you chose, plain; the day cell drops the
    // played days — bare right-aligned numbers under the button (drawDays);
    // the clock still unrolls the log beneath itself. Replaying, the transport
    // takes the day cell's place: [title][name][angle][back][forward][play][exit][hh:mm].
    const logs = logLines()
    const here = sim.day()
    const dreamingBar = !!ui.dayEnd && !ui.dayEnd.leaving
    const head = ui.logsOpen && !dreamingBar ? logs[logs.length - 1] : null
    const cells = [{ text: TITLE, kind: "title", lit: !!ui.helpers?.length }]
    // WHO YOU ARE, then THE ANGLE YOU CHOSE — two boxes again (2026-09-04: the
    // angle is a menu now, it drops the games; they shared a box from 2026-09-02)
    if (ui.me) cells.push({ text: ui.me.name, kind: "me", lit: !!ui.meOpen })
    if (ui.angle != null) cells.push({ text: `${Math.round(ui.angle)}°`, kind: "angle", lit: !!ui.games })
    if (ui.replay) {
      cells.push({ text: "back", key: "back" }, { text: "forward", key: "forward" })
      cells.push({ text: ui.playing ? "stop" : "play", key: "play", lit: !!ui.playing })
      cells.push({ text: "exit", key: "exit" })
    } else if (!ui.days)
      // THE SELECTION IS THE TOGGLE (2026-08-28): closed, this cell IS the day
      // you're on — the only thing visible. OPEN, there is no cell up here at
      // all: the word "day" goes down onto the selected row in the column,
      // which is the thing you click to close again.
      cells.push({
        text: `day ${String(ui.browsing?.day ?? ui.today ?? here).padStart(String(ui.today ?? here).length, "0")}`,
        kind: "day"
      })
    // THE HOURS BOX GOES WITH THE DAY (2026-08-28): looking back with the day
    // list open, the clock leaves the bar and shows in place beside the day you
    // picked (see drawDays) — the reading belongs to that day, not to the top
    // of the screen. Closed, or on the live day, it rides the bar as always.
    if (!ui.days) cells.push({ text: clock, kind: "time", lit: !!ui.logsOpen && !ui.replay, dim: !!ui.replay })
    const last = logs[logs.length - 1]
    const nowF = performance.now()
    const live = !ui.replay && !ui.logDay && !dreamingBar
    // a new flash carries whatever of the last one is still showing, so a quick
    // second action rises from there instead of popping back to nothing
    const flashFrom = k => ({ k, text: "", t0: nowF, a0: logFlash ? logFlashAlpha(logFlash, nowF) : 0, endAt: null })
    const pv = live ? ui.pending : null
    if (pv) {
      const k = `${pv.type}|${pv.target}`
      if (!logFlash || logFlash.k !== k || logFlash.endAt != null) logFlash = flashFrom(k)
      logFlash.text = `${logWhere(pv.ghostTile || pv.target, pv.ghostSeg ? pv.ghostSeg.sTo : null)} ${pv.type}`
    } else if (logFlash && logFlash.endAt == null) logFlash.endAt = nowF // landed, or let go
    if (live && logSeen && last.i > logSeen.i && logSeen.day === here) {
      // an action with no wait lands the frame it starts
      if (!logFlash || logFlash.endAt !== nowF) logFlash = { ...flashFrom(null), endAt: nowF }
      logFlash.text = `${last.where} ${last.what}`
    }
    logSeen = { i: last.i, day: here }
    const flShow = !!logFlash && live && logFlashing()
    const flIn = flShow ? logFlashIn(logFlash, nowF) : 1
    const flA = flShow ? logFlash.a0 + (1 - logFlash.a0) * flIn : 1
    const flDy = flShow ? -(1 - flIn) * (1 - logFlash.a0) * uiSize * 0.5 : 0
    logHeadPending = !!head && !!pv
    if (logHeadPending) cells.push({ text: logFlash.text, fade: flA, dy: flDy })
    else if (head) cells.push({ text: `${head.where} ${head.what}`, kind: "head", i: head.i, lit: ui.logHover === head.i, fade: flA, dy: flDy })
    else if (flShow) cells.push({ text: logFlash.text, fade: flA * (1 - logFlashOut(logFlash, nowF)), dy: flDy })
    // DREAMING, the relived entry rides beside the running clock (which shows
    // the dream's own minute), fading in and out as the dream walks
    if (dreamingBar && dreamP) {
      const di2 = dreamRowIdx()
      const row = di2 != null ? logs.find(l => l.i === di2) : null
      if (row)
        cells.push({
          text: `${row.where} ${row.what}`,
          alpha: Math.max(0, Math.min(1, Math.min(dreamP.u, 1 - dreamP.u) * 6))
        })
    }
    logsRows = logs
    drawBar(cells)
    if (!ui.menu) {
      drawLogs(logsLeft, logsTop, logs) // menu open → these ride the live foreground instead
      drawHelpers(helpersLeft, helpersTop)
      drawDays(daysLeft, daysTop)
      drawMe(meLeft, meTop)
      drawAngles(anglesLeft, anglesTop)
    }
    // the hover info box + text — on the LABELS layer, so it clears the
    // corner buttons and anything else that arrives later
    onLayer("labels", () => labelBox(ctx, hoverLabel, theme("--text", "#eee")))

    // (helpers used to live bottom-left, then as a folder in the radial menu,
    //  where they read as moves in the game. They're a list under the TITLE now
    //  — drawHelpers, raised by the bar's name cell.)

    // (the logs strip lives in drawLogs, drawn by the menu's live foreground —
    //  it only shows while the menu is open)
    ctx.textAlign = "left"

    // (NIGHT dims only the MAP — it's applied right after the ground layer, above,
    // so the clock, menu, labels, trail and player all render over it and stay
    // crisp and interactive.)

    // the hovered item's readout. (The cursor DOT is drawn dead last — see the
    // end of the frame: it's the one thing that must never sit under anything.)
    if (!ui.menu)
      onLayer("labels", () => {
        drawItemLabel()
        drawGroundLabel()
        drawMakeLabel()
        drawSleepLabel()
      })

    // ── RESTING ────────────────────────────────────────────────────────
    // Not a screen laid over the game: the world stays put and the clock runs on
    // to midnight (restSweep, above), where the bar's reading becomes "ended".
    // The day's account is the LOG — its last line is the sleep — and the way
    // out is the wake button on the dream's ring seat, where sleep was pressed,
    // or either of the dream category's corner icons. The day banks on wake.
    dreamOn = false
    if (ui.dayEnd) {
      ctx.setLineDash([])
      const pt = ui.dayEnd.pointer
      if (ui.dayEnd.leaving) {
        // WAKING IS THE GHOST BECOMING YOU (2026-08-10): through the night's
        // sweep the hollow body on your tile turns real — first its OUTLINE
        // hardens from the dream's pale ink to full black, then the FILL grows
        // outward from the middle until the whole cube stands there, ready to
        // play. The day banks as it lands.
        const wp = hexToPixel(L, v.player[0], v.player[1], size)
        const night = restProgress() // 0 → 1 across the sweep
        const outl = Math.min(1, night / 0.35) // the outline hardens first…
        // …and the body does NOT come in here: the outline stands hollow for
        // the whole night, and the fill waits for the TURN itself — see the
        // waking fill, which runs on the deadline pin's own sweep.
        const fillP = 0
        const r2 = size * (2 / 3)
        const w2 = r2 * S3
        const h2 = r2 / 2
        const ell = r2 / 2
        const W2 = Math.max(1.5, size * 0.1) // the player's own outline weight
        // ONE OUTLINE, DRAWN LAST (2026-08-10): the growing body is FILL ONLY —
        // no second border of its own — so nothing ever doubles up or fights
        // the line. The outline hardens in place (pale dream line → full ink,
        // 1.5px → the cube's own weight) and the fill simply arrives beneath it.
        const hollow = (col, a, lw) => {
          if (a <= 0.002) return
          ctx.strokeStyle = col
          ctx.globalAlpha = a
          ctx.lineWidth = lw
          ctx.lineJoin = "round"
          ctx.lineCap = "round"
          ctx.beginPath()
          ctx.moveTo(wp.x, wp.y - r2)
          ctx.lineTo(wp.x + w2, wp.y - h2)
          ctx.lineTo(wp.x + w2, wp.y + h2)
          ctx.lineTo(wp.x, wp.y + r2)
          ctx.lineTo(wp.x - w2, wp.y + h2)
          ctx.lineTo(wp.x - w2, wp.y - h2)
          ctx.closePath()
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(wp.x, wp.y)
          ctx.lineTo(wp.x + ell * S3, wp.y - ell / 2)
          ctx.moveTo(wp.x, wp.y)
          ctx.lineTo(wp.x - ell * S3, wp.y - ell / 2)
          ctx.moveTo(wp.x, wp.y)
          ctx.lineTo(wp.x, wp.y + ell)
          ctx.stroke()
          ctx.globalAlpha = 1
        }
        // …the FILL first, under everything: the body's paper, opening out of
        // the middle, clipped to a growing circle. No stroke of any kind.
        if (fillP > 0.002) {
          ctx.save()
          ctx.beginPath()
          ctx.arc(wp.x, wp.y, r2 * 1.35 * fillP, 0, Math.PI * 2)
          ctx.clip()
          ctx.beginPath()
          ctx.moveTo(wp.x, wp.y - r2)
          ctx.lineTo(wp.x + w2, wp.y - h2)
          ctx.lineTo(wp.x + w2, wp.y + h2)
          ctx.lineTo(wp.x, wp.y + r2)
          ctx.lineTo(wp.x - w2, wp.y + h2)
          ctx.lineTo(wp.x - w2, wp.y - h2)
          ctx.closePath()
          ctx.fillStyle = surface
          ctx.globalAlpha = 1
          ctx.fill()
          ctx.restore()
        }
        // …and THE OUTLINE on top, the only line in the picture — or, at home,
        // the sleeper on the bed hardening from the dream's pale ink to full
        const lw2 = 1.5 + (W2 - 1.5) * outl
        if (onBed) {
          const lwB = Math.max(1, (bedLen / (BODY_FEET + 1)) * 0.3)
          if (outl < 1) drawLying(ctx, bedMid.x, bedMid.y, bedLen, nightInk, nightSurface, lwB, 0.6 * (1 - outl))
          if (outl > 0) drawLying(ctx, bedMid.x, bedMid.y, bedLen, ink, surface, lwB, outl)
        } else {
          hollow(nightInk, 0.5 * (1 - outl), lw2)
          hollow(ink, outl, lw2)
        }
        ctx.globalAlpha = 1
      } else if (dreamRows && dreamRows.length) {
        // THE DREAM (v2) — the day relived: the ghost re-walks every logged
        // move (the camera follows it — see the top of draw) and the ACTUAL
        // log rows light in step (drawLogs). No standing furniture: the BED
        // hides until you hover the ghost, and the dream stands as its open
        // category, with the wake button on its ring seat.
        dreamOn = true
        const pose = dreamP
        if (pose && pose.pos) dreamLast = [pose.pos[0], pose.pos[1]]
        // the hollow ghost — outline + Y only, night ink: a dream of the cube,
        // walking the day while the BED below stays put
        // ONE HOLLOW BODY, TWICE (2026-08-31): the same ghost cube (hoisted —
        // the wake ride borrows it too) draws the sleeper — left lying on
        // their own tile — and the DREAM'S WALKER, re-living the day along the
        // ghost's path (the dream glyph itself stands at the top-right seat).
        if (onBed) drawLying(ctx, bedMid.x, bedMid.y, bedLen, nightInk, nightSurface, Math.max(1, (bedLen / (BODY_FEET + 1)) * 0.3), 0.6) // the sleeper, home — lying on the bed
        else ghostCube(hexToPixel(L, v.player[0], v.player[1], size), 0.5) // the sleeper, home
        // …and the walker, wherever the dream is on its lap (the dark beat
        // between laps has no position — nothing walks in the dark)
        if (pose && pose.pos) ghostCube(hexToPixel(L, pose.pos[0], pose.pos[1], size), 0.7)
        // THE DREAM, STANDING AS ITS OPEN CATEGORY: asleep draws the dream skill
        // the way any open category stands — the glyph and its level shape at
        // the TOP-RIGHT SEAT, grown to SEAT_GROW and turning on the category's
        // slow clock; its tag (name · level) under your name and its word icon
        // under the title — and its own seat on the ring holds the WAKE button.
        // The ink is PINNED to the deep-night pair: the dream replays day and
        // night overhead, and none of it may flicker with the replayed sun.
        {
          const inkD = nightPair(ink, surface, -1, true).ink
          const seatD = skillPos(STAT_NAMES.indexOf("dream"), 1, menuR, 0) // the ring seat, turned with the wheel as the menu's glyph is
          const seatT = topSeat() // the category's corner
          // ITS OWN SHADOW (2026-08-10 — the disc is gone): canvas casts the
          // real silhouette of whatever is drawn, so every glyph, the polygon
          // and its dots throw an accurate blurred shape in the veil's indigo.
          // Set here and cleared after the wake button below.
          ctx.shadowColor = dreamDark(0.95)
          ctx.shadowBlur = uiSize * 0.5
          ctx.shadowOffsetX = 0
          ctx.shadowOffsetY = 0
          const prog = sim.skillProgress("dream")
          // THE LEVEL SHAPE about the glyph at the seat, the ring's own radius
          // × SEAT_GROW, turning slowly (26s a turn), phased from the wheel anchor
          const rr = uiSize * SEAT_GROW
          const n = Math.max(1, prog.sides)
          const phase =
            Math.PI - (prog.filled / n) * Math.PI * 2 + ((performance.now() / 26000) * Math.PI * 2) % (Math.PI * 2)
          const pts = []
          for (let k = 0; k < n; k++) {
            const ph = (k / n) * Math.PI * 2 + phase
            const rx = seatD.ux * Math.cos(ph) - seatD.uy * Math.sin(ph)
            const ry = seatD.ux * Math.sin(ph) + seatD.uy * Math.cos(ph)
            pts.push([seatT.x + rx * rr, seatT.y + ry * rr])
          }
          ctx.strokeStyle = inkD
          ctx.lineWidth = 1
          if (n >= 2)
            for (let k = 0; k < n; k++) {
              const [ax, ay] = pts[k]
              const [bx, by] = pts[(k + 1) % n]
              const done = k < prog.filled
              ctx.setLineDash(done ? [] : [3, 3])
              ctx.globalAlpha = done ? 0.85 : 0.35
              ctx.beginPath()
              ctx.moveTo(ax, ay)
              ctx.lineTo(bx, by)
              ctx.stroke()
            }
          ctx.setLineDash([])
          ctx.globalAlpha = 0.9
          ctx.fillStyle = inkD
          for (const [px2, py2] of pts) {
            ctx.beginPath()
            ctx.arc(px2, py2, uiSize * 0.06, 0, Math.PI * 2)
            ctx.fill()
          }
          // THE LOOP'S SEAM, IN THE MARK'S OWN COLOUR (2026-08-10): the glyph
          // holds its light through the lap, sinks to BLACK as the day closes,
          // and comes back to light as the next one opens — the only signal of
          // where the loop turns, and nothing else on screen moves for it.
          const SEAM = 0.02 // the share of the lap each half of the fade owns — a blink
          const lp = dreamLapPhase()
          const easeQ2 = u => (u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2)
          const dark = easeQ2(Math.max(lp > 1 - SEAM ? (lp - (1 - SEAM)) / SEAM : 0, lp < SEAM ? 1 - lp / SEAM : 0))
          // …the glyph at the seat, grown as a focused glyph grows
          const rGlyph = (uiSize / 0.9) * SEAT_GROW
          for (let sN = 0; sN < 3; sN++) drawIcon(ctx, SKILL_ICON.dream, seatT.x, seatT.y, rGlyph, inkD, 0.85)
          if (dark > 0.002) drawIcon(ctx, SKILL_ICON.dream, seatT.x, seatT.y, rGlyph, dreamDark(1), dark)
          // …the dream's WORD icon under the title, as wide as the title's box —
          // where an open category's way back stands
          let backD = null
          if (titleCellRect) {
            const w = titleCellRect.w
            const s = w / Math.sqrt(3) // the icon's hex radius: a pointy hex this wide
            backD = { left: titleCellRect.left, top: logsTop + CHROME_M, w, h: s * 2 }
            for (let sN = 0; sN < 3; sN++) drawIcon(ctx, SKILL_ICON.dream, backD.left + w / 2, backD.top + s, s / 0.9, inkD, 0.85, "word")
          }
          // …and THE WAKE BUTTON on the dream's ring seat, at the ring glyph's size
          for (let sN = 0; sN < 3; sN++) drawIcon(ctx, "wake", seatD.x, seatD.y, uiSize / 0.9, inkD, 0.85)
          ctx.shadowColor = "transparent"
          ctx.shadowBlur = 0
          ctx.globalAlpha = 1
          // the tag, in the category's own boxes, under your name
          labelBox(ctx, labelPanel(ctx, [skillRow("dream")], { left: meLeft, top: logsTop + CHROME_M }), themeInk)
          // ALL THREE ARE THE WAY OUT: the wake button, the glyph at the seat and
          // the word icon — pressed, the night runs and the day banks (wakeUp in
          // the controller); hovered, each says so. None takes a second press:
          // the wake sweep is the branch above, which draws none and arms no hit.
          wakeHits = [{ x: seatD.x, y: seatD.y, r: uiSize }, { x: seatT.x, y: seatT.y, r: uiSize * SEAT_GROW }]
          if (backD) wakeHits.push({ rect: backD })
          if (onWake(ui.pointer))
            onLayer("labels", () => cursorLabel(ctx, L, ui.pointer, [{ text: "wake up" }], uiSize, { outward: false, stroke: ink }))
        }
      }
    }

    // ── MENU FOREGROUND — the live layer, drawn LAST (on top of everything) ──
    // If the menu is settled, first snapshot the whole static scene beneath it, so
    // the NEXT frame hits the fast path above and skips the entire world+menu render.
    // Then the foreground (ring, labels, card, logs, dot) draws fresh — it's the
    // layer that animates and must track state instantly.
    if (ui.menu) {
      if (menuIdle) {
        if (!menuScene) menuScene = document.createElement("canvas")
        const cv3 = ctx.canvas
        if (menuScene.width !== cv3.width || menuScene.height !== cv3.height) {
          menuScene.width = cv3.width
          menuScene.height = cv3.height
        }
        const mctx = menuScene.getContext("2d")
        mctx.setTransform(1, 0, 0, 1, 0, 0)
        mctx.clearRect(0, 0, cv3.width, cv3.height)
        mctx.drawImage(cv3, 0, 0)
        menuSceneStamp = menuStamp
      }
      drawMenuForeground()
    }
    // THE CURSOR, DEAD LAST. Our dot IS the pointer — the OS one is hidden over
    // the whole window — so it has to sit above every box, tile and overlay,
    // including the bar, the lists and the sleeping screen. (Menu open: the
    // foreground drew it just now, above the ring; drawing it twice is harmless
    // but pointless, so that path owns it.)
    if (!ui.menu) onLayer("cursor", drawCursorDot)
  }

  return {
    draw,
    setFrame,
    sizeFor,
    pixelToHex,
    spotHit,
    triHit, // …and the triangle under a screen point (the sim's triOf)
    cornerHit, // …or the lattice corner it is on
    latticeOn,
    areasOn,
    hexToPixel,
    // the hover readout, exactly as the world draws it — setup borrows it so
    // its first tile answers the pointer the way every tile after it will
    cursorLabel,
    // the same boxes PINNED to a corner, with no fan: the UI's furniture
    panel,
    // what a stack of lines WOULD take, without drawing it — for laying chrome
    // out before the world it sits over
    measure: labelMeasure,
    orient: () => sim.orient(),
    camAnimating,
    menuAnimating,
    riverDrifting: () => currentShown, // the last frame showed a river's current — it wants frames to keep moving
    itemHit: p => itemLayout.find(it => p.x >= it.x && p.x < it.x + it.w && p.y >= it.y && p.y < it.y + it.h) || null,
    groundHit: p => groundLayout.find(it => p.x >= it.x && p.x < it.x + it.w && p.y >= it.y && p.y < it.y + it.h) || null,
    loadHit: p => inRect(p, loadRect), // …and the load under the pack, bottom left
    makeHit: p => makeLayout.find(it => p.x >= it.x && p.x < it.x + it.w && p.y >= it.y && p.y < it.y + it.h) || null, // …and what you can make, over it
    sleepHit: p => !!p && inRect(p, sleepRect), // …and the sleep box, over all of it
    panBy,
    setFreeCam,
    setPerf: on => {
      perf.on = !!on
      perf.sum = {}
      perf.frames = perf.worst = perf.builds = perf.gapSum = perf.gapN = perf.since = perf.lastAt = 0
      perf.shown = null
    },
    setCamHold,
    menuHit: p => {
      if (!menuLayout) return null
      for (const n of menuLayout.hits) if (Math.hypot(p.x - n.x, p.y - n.y) <= n.r) return n
      return null
    },
    // a skill slot on the clock ring under the pointer, or null. The glyph and
    // sign circles OVERLAP — take the nearest hit (distance normalised by each
    // target's radius), so crossing from one into the other switches hover at
    // the midline instead of the first-pushed target keeping it
    kitchenHit: p => kitchenLayout.find(n => inRect(p, n)) || null,
    timelineHit: p => timelineLayout.find(n => inRect(p, n)) || null,
    timelineNumHit: p => timelineNums.find(n => inRect(p, n)) || null, // a level's number → its level
    backHit: p => inRect(p, backRect), // a category's back icon
    // THE WHEEL ZOOMS THE MAP, menu down: about the pointer — the point under
    // it stays put while the world scales round it — within the map's reach.
    // 1x IS A DETENT: a zoom that crosses it stops on it, and from there the
    // wheel has to push ZOOM_SNAP_DY past it before it lets go. The camera
    // lets go (camHold) until the controller hands it back, at your next move.
    zoomMap: (p, dy) => {
      if (menuTgt !== 0 || menuVal !== 0) return
      const r = mapReach()
      let push = dy
      if (worldZoom === 1) {
        zoomSnapPush += dy
        if (Math.abs(zoomSnapPush) < ZOOM_SNAP_DY) return
        push = zoomSnapPush
      }
      zoomSnapPush = 0
      let z = Math.max(r.min, Math.min(r.max, worldZoom * Math.pow(ZOOM_RATE, -push)))
      if (worldZoom !== 1 && (worldZoom - 1) * (z - 1) <= 0) z = 1 // crossed (or reached) 1x: rest on it
      if (z === worldZoom) return
      setWorldZoom(z, { x: (p.x - frame.cx + cam.x) / worldZoom, y: (p.y - frame.cy + cam.y) / worldZoom })
      mapZoom = z
      zoomSeenAt = performance.now()
      camHold = true
      camFrom = null
      camTargetPos = { x: cam.x, y: cam.y }
      leash()
    },
    // …in to where the LATTICE shows fully, for a hand placing a building: a
    // glide from wherever the map's zoom is (nothing, when it's already there)
    // It starts from the zoom ON SCREEN — the menu's own, when it's chosen
    // there — so the menu's close lets go toward the glide, never back out to
    // the old map zoom first
    zoomToLattice: () => {
      const to = LAT_Z * 1.3
      if (mapZoom >= to) return
      mapZoom = worldZoom
      zoomGlide = { from: worldZoom, to, t0: performance.now() }
      camHold = false
    },
    zoomGliding: () => !!zoomGlide,
    latticeSwitching: () => !!latGo,
    stepping: () => !!stepFrom,
    // the fractional axial point under a screen point
    pointAt: (L, x, y, size) => {
      const b = sim.orient().b
      const px = (x - frame.cx + cam.x) / size
      const py = (y - frame.cy + cam.y) / size
      return [b[0] * px + b[1] * py, b[2] * px + b[3] * py]
    },
    // …and is the menu all the way down — its close landed? The map takes the
    // pointer back only then
    menuShut: () => menuTgt === 0 && menuVal === 0,
    // a LEVEL standing out over the closed game, under the pointer: its skill, or null
    // …and a click puts it away: it fades out where it stands
    dismissLevel: s => {
      if (levelNote[s] && levelNote[s].gone == null) levelNote[s].gone = performance.now()
    },
    levelHit: p => {
      for (const s of skillLayout) if (s.kind === "info" && levelA(s.skill) > 0.5 && Math.hypot(p.x - s.x, p.y - s.y) <= s.r) return s.skill
      return null
    },
    skillHit: p => {
      let best = null
      let bd = Infinity
      for (const s of skillLayout) {
        const d = Math.hypot(p.x - s.x, p.y - s.y) / s.r
        if (d <= 1 && d < bd) {
          bd = d
          best = s
        }
      }
      return best
    },
    // the on-screen quick button under the pointer (lower-right), if any → its key
    quickHit: p => {
      if (onWake(p)) return "wake"
      for (const b of quickBtns) if (Math.hypot(p.x - b.x, p.y - b.y) <= b.r) return b.key
      return null
    },
    // the bar's two halves: the NAME raises the helpers, the DATE onward unrolls
    // the day (the bar's time cell is that day's latest line)
    // IS THE POINTER ON CHROME? — any box in the bar or the corners, AND THE
    // MARGIN ROUND IT: the gap between two boxes, or a box and the screen's
    // edge, is nowhere. The world asks before it reads a tile under the pointer,
    // and before it takes a press: a hover readout for whatever happens to lie
    // beneath a box is a label about somewhere you are not pointing.
    chromeHit: p =>
      [...chromeBar, logsRect, helpersRect, meRect, packRect, wornRect, ...makeRects, loadRect, groundRect, sleepRect, raftRect, builtRect, rowMenuRect, placeRect, logRunRect, logRestoreRect, voiceRect].some(
        r => !!r && p.x >= r.left - CHROME_M && p.x <= r.left + r.w + CHROME_M && p.y >= r.top - CHROME_M && p.y <= r.top + r.h + CHROME_M
      ),
    voiceHit: p => inRect(p, voiceRect), // the inner voice's box, bottom centre
    thoughtFlips: p => !!thoughtDrawn && p.x <= thoughtDrawn.x !== thoughtDrawn.right, // the cursor crossed the head: the thought changes sides
    journalHit: p => journalLayout.find(n => inRect(p, n)) || null, // a name on lore's journal → its first's id
    dayHit: p => inRect(p, dayCellRect),
    barHit: p => barKeys.find(b => inRect(p, b))?.key || null,
    dayListHit: p => dayLayout.find(d => p.x >= d.x && p.x < d.x + d.w && p.y >= d.y && p.y < d.y + d.h) || null,
    daysClockHit: p => inRect(p, daysClockRect),
    // a row of the open log — its index in the day's own list, so the controller
    // can put the world back to just before it happened
    logRowHit: p => logLayout.find(r => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h) || null,
    // the replay button on the hovered row — its `i` is the entry it belongs to
    logRunHit: p => (inRect(p, logRunRect) ? logRunRect.i : null),
    // …and the restore button beside it
    logRestoreHit: p => (inRect(p, logRestoreRect) ? logRestoreRect.i : null),
    dotHit: p => !!intakeDot && Math.hypot(p.x - intakeDot.x, p.y - intakeDot.y) <= intakeDot.r, // the "dot" phase's mark
    // the dot's click: freeze the title label where it stands and set the
    // intake's motion going (the trip, the ring, the scan)
    intakeClick: p => {
      // our own cursor takes over at the edge's tip (the cursor's end); with no
      // edge on screen, at the click itself
      const st = pull
      const tip =
        st && intakeDot
          ? { x: intakeDot.x + (st.aim.x - intakeDot.x) * st.len, y: intakeDot.y + (st.aim.y - intakeDot.y) * st.len }
          : p
            ? { x: p.x, y: p.y }
            : { x: intakeDot?.x ?? 0, y: intakeDot?.y ?? 0 }
      const now = performance.now()
      reel = { cur: { ...tip }, aim: { ...tip }, q: 0, tether: 1, last: p ? { x: p.x, y: p.y } : null, moved: now, at: now }
      titleT0 = now
      intakeStage = 0
      stageAt = now
      stageBase = 0
      stageStarts = [0]
      frozenLabel = pullLabel ? { ...pullLabel, alpha: 1 } : null // the label stands as the click found it
    },
    intakeAnimating: () => intakeAnim,
    // the next part of the click's sequence, once the one playing has held at
    // its end; false when there is nothing to advance (the reel ends by itself)
    // …and the blast asks the signer: true ONCE, the frame after it begins
    intakeAskDue: () => {
      if (!askDue) return false
      askDue = false
      return true
    },
    // …and one part BACK (Escape), played again; false at the first (the dot is behind it)
    intakeBack: () => {
      if (!titleT0 || intakeStage === 0) return false
      intakeStage--
      stageBase = stageStarts[intakeStage]
      stageAt = performance.now()
      if (reel) reel.q = 0 // the reel lets go: it draws in again from wherever the hand rests
      if (intakeStage < BLAST_PART) (blastRealAt = 0), (askDue = false)
      keyedAt = 0 // the blast's own state goes with it: it plays fresh next time
      foundAt = 0
      return true
    },
    // the profile's landing → the box settled on the name and the angle cell in:
    // when the compass may open by itself (at once, with no click on this page)
    intakeSettleMs: () => {
      if (!titleT0) return 0
      const tb = intakeBlastAt()
      const left = tb === Infinity ? 0 : Math.max(0, tb + BLAST_MS + BOX_IN_MS - intakeSince()) // …the box may still be on its way in
      return left + FOUND_STILL_MS + FOUND_SHRINK_MS + MENU_IN_MS
    },
    // back to the dot (Escape): the intake's motion starts over at the next click
    intakeReset: () => {
      titleT0 = 0
      intakeStage = 0
      stageAt = 0
      stageBase = 0
      stageStarts = [0]
      blastRealAt = 0
      askDue = false
      reel = null
      frozenLabel = null
      pullLabel = null
      keyedAt = 0
      keyBreath = 1
      foundAt = 0
      foundBreath = 1
      pull = null
    },
    meHit: p => inRect(p, meCellRect), // your name on the bar — toggles who you are
    angleHit: p => inRect(p, angleCellRect), // the angle's cell — toggles the games
    angleNewHit: p => inRect(p, angleNewRect), // …NEW GAME, the first row under it
    angleGameHit: p => angleGameLayout.find(g => p.x >= g.x && p.x < g.x + g.w && p.y >= g.y && p.y < g.y + g.h) || null, // …a game on the shelf
    // the intake's geometry, for the angle picker: the home centre, a tile, the dial
    intakeGeom: () => (intakeDot ? { x: intakeDot.x, y: intakeDot.y, tile: intakeSize, dial: dialRadius(intakeSize) } : null),
    placeHit: p => inRect(p, placeRect),
    // …and the swap itself. Every cache keyed on the OLD sim's stamps has to go:
    // two sims can land on the same worldStamp by coincidence, and stale
    // ground tiles would be a picture of the wrong day.
    setSim: s => {
      if (!s || s === sim) return
      sim = s
      groundMemo = null
      menuScene = null
      menuSceneStamp = ""
      camTargetPos = null // …and the camera SNAPS to the new view rather than gliding across time
    },
    titleHit: p => inRect(p, titleCellRect),
    logsHit: p => inRect(p, logsBarRect),
    helperHit: p => helperLayout.find(h => p.x >= h.x && p.x < h.x + h.w && p.y >= h.y && p.y < h.y + h.h) || null,
    rowMenuHit: p => rowMenuLayout.find(r => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h) || null,
    rowMenuAnimating: () => rowMenuBusy,
    // is the pointer over the unrolled log, and how far can it still scroll?
    logsScrollHit: p => inRect(p, logsRect),
    logsMaxScroll: () => logsMaxScroll,
    restAnimating,
    eyeMoving: () => eyeMoving,
    // the zoom readout is FADING — the only stretch of it that needs frames:
    // held, it stands still, and the controller wakes a frame once the hold
    // ends (zoomHoldMs after the wheel's last change) to set the fade going
    zoomFading: () => {
      const age = performance.now() - zoomSeenAt
      return !!zoomSeenAt && age >= ZOOM_HOLD_MS && age < ZOOM_HOLD_MS + ZOOM_FADE_MS
    },
    zoomHoldMs: ZOOM_HOLD_MS,
    quickPopping,
    logFlashing,
    listsAnimating,
    wakeFilling,
    previewArriving, // the hover preview is still growing in — keep frames coming

    restMs: REST_MS, // the night sweep's length — the controller times the wake hand-off to it
    endSweeping,
    dreaming,
    // the day just ended: flatten what's on screen into the horizon — and arm
    // the wake WHOOSH: the camera's ride back to the player wears motion blur
    wake: () => {
      wakeT0 = performance.now()
      fillT0 = wakeT0
    },
    // …armed separately, AT THE WAKE CLICK (2026-08-31): the ride home plays
    // during the night sweep, before wake() lands the day — arming there
    // missed the whole movement. The whoosh covers exactly the camera glide.
    whoosh: () => smear(),
    waking,
    // the board is cleared and its gate's wall is gone from the world: ride to
    // the doorstep and put the setup arrow through it. Handed the gate the sim
    // just opened ({ k, side }) — LIVE only; replay opens it again on its own
    // scratch sim and never comes through the controller's dispatch
    gateShot: gate => {
      shotGate = { h: gate.k.split(",").map(Number), side: gate.side }
      shotT0 = performance.now()
    },
    gateShooting: shooting,
    // home wall edges just felled from afar ([{ far, home, side }]): fly an arrow
    // back down each one's line and break it — LIVE only, as the gate's shot
    crumbleShot: list => {
      crumbList = list
      crumbCam0 = { x: cam.x, y: cam.y }
      crumbT0 = performance.now()
    },
    crumbling
  }
}
