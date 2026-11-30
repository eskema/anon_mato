// A text door into the game, for a player that reads instead of looks — an LLM
// at a shell. Every call loads the save, does at most what it is told, writes
// the save back and prints what the player can now see and do. The save is the
// game's own (sim.serialize()), so the browser can replay it — `?watch` follows
// it live as it grows.
//
//   bun tools/play.mjs new [--angle 30] [--key <64 hex>]   a new world
//   bun tools/play.mjs look                                 what you see
//   bun tools/play.mjs do '<action json | [actions]>' [--why "…"]
//   bun tools/play.mjs journal                              every first the inner voice wrote
//   bun tools/play.mjs find <item>                          known tiles that yield it, nearest first
//   bun tools/play.mjs rules                                the brief
//   bun tools/play.mjs frontier [n]                         the fog left, grouped into regions, best value first
//   bun tools/play.mjs plan '<actions>'                     a dry run: the actions on a copy, nothing saved
//   bun tools/play.mjs map                                  the whole world drawn to agent/map.png
//   bun tools/play.mjs serve                                keep the game loaded: every other command, run
//                                                           while this is up, is answered by it (fast)
//
// Actions are the sim's own (see `look`): the dev helpers are refused.

import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync, statSync, readdirSync } from "node:fs"
import { deflateSync } from "node:zlib"
import { randomBytes } from "node:crypto"
import { createSim, worldKeyFor, RULES, STAT_NAMES, SPOT_C, SEED_ANGLE, RECIPES, BUILDS, PLANT_MIN, RAFT_NEEDS, RAFT_MIN, KAYAK_NEEDS, KAYAK_MIN, KAYAK_LEVEL, BRIDGE_NEEDS, BRIDGE_MIN, BIOME_YIELD, RESOURCES } from "../lib/sim.js"
import * as Hex from "../lib/hex.js"
import { voiceOf } from "../lib/lore.js"

const root = new URL("..", import.meta.url).pathname
const DIR = process.env.PLAY_DIR || root + "agent/"
const SAVE = DIR + "save.json"
const R = 6 // the map's radius around you
const PORT = Number(process.env.PLAY_PORT || 4399) // the served game's port
let SERVING = false
let cache = null // while serving: { sim, notes, mtime } — the loaded game, kept while the save on disk is the one it wrote

const DEV = new Set(["clearBoard", "clearMap", "stockPantry", "setSkill", "goHome"])
const GLYPH = { plain: ".", forest: "f", marsh: "m", beach: "b", water: "~", river: "=", mountain: "^", cliff: "|", peak: "A" }

// ── the save ────────────────────────────────────────────────────────
const readSave = () => JSON.parse(readFileSync(SAVE, "utf8"))
function writeSave(sim, notes) {
  mkdirSync(DIR, { recursive: true })
  const tmp = SAVE + ".tmp"
  writeFileSync(tmp, JSON.stringify({ ...sim.serialize(), notes }))
  renameSync(tmp, SAVE) // whole or not at all: the watcher never reads half a file
  if (SERVING) cache = { sim, notes, mtime: statSync(SAVE).mtimeMs }
}
const flat = save => [...(save.days || []).flatMap(d => d.actions), ...(save.today?.actions || [])]

async function load() {
  if (!existsSync(SAVE)) die("no game yet — `bun tools/play.mjs new`")
  if (cache && statSync(SAVE).mtimeMs === cache.mtime) return cache
  const loaded = await loadFresh()
  if (SERVING) cache = { ...loaded, mtime: statSync(SAVE).mtimeMs }
  return loaded
}
async function loadFresh() {
  const save = readSave()
  const w = save.world
  const world = { angle: w.angle, pubkey: w.pubkey, worldKey: w.worldKey }
  let sim = createSim(world)
  if (w.rules !== RULES) {
    // THE RULES MOVED: replay under these, keeping what they allow — as the game's own boot does
    let s = await sim.salvageProgressive(save, { chunk: 1e9 })
    if (!s.ok && s.prefix) {
      sim = createSim(world)
      s = await sim.hydrateProgressive(s.prefix, { chunk: 1e9 })
    }
    if (!s.ok) die(`the save is on rules ${w.rules} and would not move to ${RULES}: ${s.reason} — start a new one`)
    const kept = flat(sim.serialize()).length
    const notes = (save.notes || []).filter(x => x.n <= kept)
    writeSave(sim, notes)
    console.log(`(the rules moved from ${w.rules} to ${RULES}: ${kept} of ${flat(save).length} actions kept)\n`)
    return { sim, notes }
  }
  const r = await sim.hydrateProgressive(save, { chunk: 1e9 })
  if (!r.ok) die("the save would not replay: " + r.reason)
  return { sim, notes: save.notes || [] }
}
class Exit extends Error {}
function die(msg) {
  throw new Exit(msg)
}

// ── what you see ────────────────────────────────────────────────────
const m = x => (x === Infinity ? "∞" : `${Math.round(x * 10) / 10}m`)
const at = g => `[${g[0]},${g[1]}]`

function look(sim) {
  const p = sim.view().player
  const out = []
  const tl = sim.timeLeft()
  out.push(
    `DAY ${sim.day()}  time left ${m(tl)}  (budget ${m(sim.energy())}, meal due in ${m(sim.hungerLeft())}, bed due in ${m(sim.sleepLeft())})  tomorrow's budget ${m(sim.nextBudget())}  tiles found ${sim.tilesFound()}`
  )
  const land = sim.landAt(p)
  const here = sim.typeNameAt(p)
  const where = sim.atBed() ? "at your BED (you may rest)" : sim.atRestSpot() ? "on a resting place, but not on its bed area" : ""
  out.push(
    `YOU ${at(p)} ${land ? `${land.biome} elev ${land.elevation}` : here}${sim.onWater() ? (sim.aboard() ? ` aboard the ${sim.riding()}` : " wading") : ""}  ${where}`
  )
  out.push(`way to the nearest bed (reserve) ${m(sim.returnCost())}`)
  const moored = sim.boats().filter(b => !(sim.aboard() && b.at[0] === p[0] && b.at[1] === p[1]))
  if (moored.length) out.push(`BOATS moored ${moored.map(b => `${b.kind} ${at(b.at)}`).join(" · ")}`)
  const board = sim.boardHexOf(p)
  if (board) {
    const found = sim.discovered().filter(t => Hex.equals(sim.boardHexOf(t) || [NaN], board)).length
    const isHome = board[0] === 0 && board[1] === 0
    out.push(`BOARD ${at(board)}${isHome ? " (home: walled; every scout here costs 1m flat)" : ""}  ${found}/${sim.tilesOf(board)} tiles found${isHome ? "" : `, its centre (where its figure stands) is ${at(sim.boardCentreOf(p))}`}`)
  }
  const gate = sim.view().tile.gate
  if (gate && !sim.view().tile.gateOpen)
    out.push(`GATE home's way out is the doorstep [${gate.k}]: it opens once every tile of home is found AND you stand on it`)

  // the pack and the ground
  const pack = sim.packDetail()
  out.push(
    `PACK ${pack.length ? pack.map(x => `${x.k}×${x.n}${x.spoilsIn != null ? ` (spoils ${m(x.spoilsIn)})` : ""}`).join(", ") : "empty"}  load ${Math.round(sim.loadOf() * 10) / 10}/${sim.carryCap()}`
  )
  const built = sim.workAt(sim.view().player) || (sim.larders().some(l => l[0] === sim.view().player[0] && l[1] === sim.view().player[1]) ? { what: "larder" } : null)
  if (built) out.push(`BUILT HERE ${built.what}${built.what === "garden plot" ? (built.plant ? ` (growing ${built.plant})` : " (empty: plant it)") : ""}${built.what === "cooking fire" ? ` (fuel for ${sim.fuel() || 0} more cook${sim.fuel() === 1 ? "" : "s"})` : ""}`)
  const works = sim.works()
  if (works.length) out.push(`YOUR WORKS ${works.map(w => `${w.what}${w.plant ? ` (${w.plant})` : ""}${w.what === "cooking fire" ? ` (fuel ${w.fuel || 0})` : ""} [${w.at}]`).join(" · ")}`)
  const pile = sim.stashHere()
  if (pile && pile.length) out.push(`ON THE GROUND ${pile.map(x => `${x.item}×${x.n}`).join(", ")}  (take {"type":"take","item":…,"n":…})`)
  const g = sim.gatherInfo()
  if (g)
    out.push(
      `HERE ${g.map(y => `${y.verb} ${y.res} ${y.ready ? `(${m(y.cost)})` : "(bare)"}${y.lacks ? ` needs ${y.lacks}` : ""}${y.full ? " pack full" : ""}`).join(" · ")}`
    )

  // skills that have moved
  const sk = STAT_NAMES.map(s => [s, sim.skillProgress(s)]).filter(([s, pr]) => sim.skillMet(s) || pr.level > 1)
  if (sk.length) out.push(`SKILLS ${sk.map(([s, pr]) => `${s} ${pr.level}${pr.filled ? `+${pr.filled}/${pr.sides}` : ""}`).join(", ")}`)

  // the figure of this board
  const bc = sim.boardHexOf(p)
  const npc = bc && sim.npcAt(bc)
  if (npc && sim.isDiscovered(npc.pos)) {
    const near = Hex.distance(p, npc.pos) <= 1
    out.push(`FIGURE at ${at(npc.pos)}${npc.mastery ? ` (master of ${npc.mastery})` : ""}${near ? " — beside you" : ""}`)
    if (near) {
      const l = sim.learnable()
      if (l.length) out.push(`  can teach you (a lesson is one edge, the +n/m under SKILLS; up to their level): ${l.map(x => `${x.skill} ${x.at}→${x.teacher} (${m(sim.lessonCost(x.skill))})`).join(", ")}`)
    }
  }

  out.push("", ...map(sim, p), "")

  // scouting: the adjacent fog
  const scouts = Hex.neighbors(p).filter(n => sim.isFrontier(n))
  out.push(
    `SCOUT (adjacent fog) ${scouts.length ? scouts.map(n => `${at(n)} ${sim.canScout(n) ? m(sim.scoutChargeAt(n)) : "too dear"}`).join(" · ") : "none"}`
  )

  // where to go: the edge of the known, and the places that matter
  const known = sim.discovered()
  // fog you could scout from there: not across a wall (either side of the edge)
  const shut = (g, n, d) => wallShut(sim, g, n, d)
  const fogNext = g => Hex.neighbors(g).filter((n, d) => sim.onMap(n) && !sim.isDiscovered(n) && !shut(g, n, d)).length
  const rows = []
  for (const t of known) {
    if (Hex.equals(t, p)) continue
    const f = fogNext(t)
    if (!f) continue
    if (!sim.canMove(t)) continue
    const path = sim.routeTo(t)
    if (!path) continue
    rows.push({ t, f, cost: sim.pathCharge(path), back: sim.retAfterPath(path) })
  }
  rows.sort((a, b) => a.cost - b.cost)
  // …and the cheapest fog anywhere on the edge of the known, by what it costs to scout
  const cheap = []
  for (const t of known) {
    if (!fogNext(t) || sim.navWater(t)) continue
    Hex.neighbors(t).forEach((n, d) => {
      if (sim.onMap(n) && !sim.isDiscovered(n) && !shut(t, n, d)) cheap.push({ n, from: t, price: sim.scoutChargeAt(n) })
    })
  }
  // ranked by the walk there AND the scout: a cheap tile an hour away isn't cheap
  const walkTo = new Map()
  const walk = t => {
    const k = `${t}`
    if (!walkTo.has(k)) {
      const path = Hex.equals(t, p) ? [p] : sim.routeTo(t)
      walkTo.set(k, path ? sim.pathCharge(path) : Infinity)
    }
    return walkTo.get(k)
  }
  cheap.sort((a, b) => a.price - b.price)
  cheap.splice(60) // routing every one of them is slow; the dearest scouts won't win anyway
  for (const c of cheap) c.walk = walk(c.from)
  cheap.sort((a, b) => a.walk + a.price - (b.walk + b.price))
  const seenFog = new Set()
  const cheapest = cheap.filter(c => !seenFog.has(`${c.n}`) && seenFog.add(`${c.n}`)).slice(0, 8)
  out.push(
    `GO (known tiles beside fog you can afford, cheapest first) ${rows.length ? rows.slice(0, 12).map(r => `${at(r.t)} ${m(r.cost)}, then ${m(r.back)} to a bed, fog ${r.f}`).join(" · ") : "none"}`
  )
  if (cheapest.length) out.push(`CHEAPEST FOG (walk there + scout, from where) ${cheapest.map(c => `${at(c.n)} ${m(c.walk)}+${m(c.price)} from ${at(c.from)}`).join(" · ")}`)
  const spots = [[[0, 0], "home"], ...sim.camps().map(c => [c, "camp"])]
  for (const [t, name] of spots)
    if (!Hex.equals(t, p)) {
      const path = sim.routeTo(t, name === "home" ? SPOT_C : null)
      out.push(`  ${name} ${at(t)}: ${path ? m(sim.pathCharge(path)) : "no known route"}${name === "home" ? ` — move {"type":"move","target":[0,0],"spot":0} to stand on its bed` : ""}`)
    }

  // everything else the sim would take right now
  const can = []
  if (sim.canAct({ type: "rest" })) can.push(`rest (ends the day)`)
  for (const e of sim.eatList()) if (sim.canAct({ type: "eat", item: e.k })) can.push(`eat ${e.k} (+${m(e.food)})`)
  for (const { k, n } of sim.pantry()) {
    const pot = { [k]: Math.min(n, 3) }
    const plan = sim.cookPlan(pot)
    if (plan) can.push(plan.why ? `(cook ${k}: ${plan.why})` : `cook ${JSON.stringify(pot)} (${m(plan.cost)})`)
  }
  for (const r of sim.craftList()) if (!r.why) can.push(`craft ${r.k} (${m(r.cost)})`)
  for (const b of sim.buildList()) if (!b.why && b.k !== "camp") can.push(`build ${b.k} (${m(b.cost)})`)
  for (const k of BUILDS["garden plot"].crops) if (sim.canAct({ type: "plant", item: k })) can.push(`plant ${k} ({"type":"plant","item":"${k}"}, ${m(PLANT_MIN)})`)
  if (sim.canAct({ type: "raft" })) can.push("raft")
  if (sim.canAct({ type: "kayak" })) can.push("kayak")
  if (sim.canEnter && sim.canEnter()) can.push("enter")
  const close = sim.craftList().filter(r => r.why && !/needs craft/.test(r.why)).slice(0, 4)
  out.push(`CAN ${can.length ? can.join(" · ") : "nothing else"}`)
  if (close.length) out.push(`  almost: ${close.map(r => `${r.k} (${r.why})`).join(" · ")}`)
  return out.join("\n")
}

// A hex map around you, pointy-top: each row is one r, each tile two columns
// wide, shifted half a tile per row — so the six neighbours of a tile sit
// left/right of it and on the two diagonals above and below.
function map(sim, p) {
  const lines = []
  const homeC = [0, 0]
  const camps = sim.camps()
  const bc = sim.boardHexOf(p)
  const npc = bc && sim.npcAt(bc)
  for (let dr = -R; dr <= R; dr++) {
    let line = " ".repeat(Math.abs(dr))
    for (let dq = -R; dq <= R; dq++) {
      if (Math.abs(dq + dr) > R) continue
      const g = [p[0] + dq, p[1] + dr]
      let c
      if (dq === 0 && dr === 0) c = "@"
      else if (!sim.onMap(g)) c = " "
      else if (!sim.isDiscovered(g)) c = sim.isFrontier(g) ? "?" : "·"
      else if (Hex.equals(g, homeC)) c = "H"
      else if (camps.some(x => Hex.equals(x, g))) c = "C"
      else if (npc && Hex.equals(npc.pos, g)) c = "F"
      else c = GLYPH[sim.typeNameAt(g)] || "."
      line += c + " "
    }
    lines.push(`${String(p[1] + dr).padStart(4)} ${line}`)
  }
  lines.unshift(`MAP (r on the left; q rises to the right, ${R} tiles each way; @ you · H home · C camp · F figure · ? fog you could scout · · fog`)
  lines.push(`     ${Object.entries(GLYPH).map(([k, v]) => `${v} ${k}`).join(" · ")} · neighbours of [q,r]: [q±1,r] [q,r-1] [q+1,r-1] [q-1,r+1] [q,r+1]`)
  return lines
}

// Why the sim said no — its own reason is only "<type> rejected".
function why(sim, a) {
  const p = sim.view().player
  if (a.type === "scout") {
    if (!a.target) return "scout needs a target"
    if (sim.isDiscovered(a.target)) return "already discovered"
    if (!sim.isFrontier(a.target)) return "not adjacent fog (scouting reaches only the six tiles beside you, and not through a wall)"
    return `costs ${m(sim.scoutChargeAt(a.target))} + way home ${m(sim.returnCost())} > time left ${m(sim.timeLeft())}`
  }
  if (a.type === "move") {
    if (!a.target) return "move needs a target"
    if (!sim.isDiscovered(a.target)) return "you can only move onto discovered ground"
    const path = sim.routeTo(a.target, a.spot ?? null)
    if (!path) return "no route over known ground"
    return `costs ${m(sim.pathCharge(path))} + way home after ${m(sim.retAfterPath(path, a.spot ?? null))} > time left ${m(sim.timeLeft())}`
  }
  if (a.type === "rest") return sim.atRestSpot() ? `not on the bed area — move {"type":"move","target":[${p}],"spot":0}` : "rest only at home's centre or a camp, after doing something today"
  if (a.type === "gather" || a.type === "hunt") {
    const y = (sim.gatherInfo() || []).find(y => y.res === a.item)
    if (!y) return `this tile yields no ${a.item} (see HERE)`
    if (y.verb !== a.type) return `${a.item} is a ${y.verb}, not a ${a.type}`
    if (!y.ready) return `${a.item} here is bare for now`
    if (y.lacks) return `needs ${/^[aeiou]/.test(y.lacks) ? "an" : "a"} ${y.lacks}${y.lacks === "edge" ? " (a cutter, axe or knife)" : ""}`
    if (y.full) return "pack full"
    return `costs ${m(y.cost)} + way home > time left ${m(sim.timeLeft())}`
  }
  if (a.type === "cook") return sim.cookPlan(a.pot)?.why || "cook needs a pot of raw food, at a cooking fire"
  if (a.type === "take" && !(sim.stashHere() || []).some(x => x.item === a.item && x.n >= (a.n ?? 1))) return `there aren't ${a.n ?? 1} ${a.item} on the ground here`
  if (a.type === "take") return `too heavy: load ${Math.round(sim.loadOf() * 10) / 10}/${sim.carryCap()} — take fewer, or ferry it`
  if (a.type === "craft") return sim.craftList().find(r => r.k === a.recipe)?.why || "unknown recipe"
  if (a.type === "build") return sim.buildList().find(b => b.k === a.what)?.why || "unknown build"
  if (a.type === "plant") {
    const w = sim.workAt(sim.view().player)
    return w?.what !== "garden plot" ? "only on a garden plot" : !BUILDS["garden plot"].crops.includes(a.item) ? `plant one of ${BUILDS["garden plot"].crops.join(", ")}` : w.plant === a.item ? "already growing" : sim.shortOf({ [a.item]: 1 })[a.item] ? `needs 1 ${a.item}` : "not enough time left"
  }
  return "rejected"
}

// THE INNER VOICE: a first, as the game says it in its box
const say = n => {
  const v = voiceOf(n)
  return `VOICE ${v.head} (${v.when})${v.lines.length ? "\n  " + v.lines.join("\n  ") : ""}`
}

// ── the commands ────────────────────────────────────────────────────
// a list of actions run on `sim`: scoutAround expanded, `try` honoured, the
// dev helpers and camps refused — what each did, line by line
function runActs(sim, acts) {
  const lines = []
  let done = 0
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i]
    if (a && a.type === "scoutAround") {
      const p = sim.view().player
      const fog = Hex.neighbors(p).filter(n => sim.canScout(n)).sort((x, y) => sim.scoutChargeAt(x) - sim.scoutChargeAt(y))
      if (!fog.length) lines.push("scoutAround: nothing affordable here")
      acts.splice(i, 1, ...fog.map(target => ({ type: "scout", target, around: true })))
      i--
      continue
    }
    if (a && a.around) {
      delete a.around
      if (!sim.canScout(a.target)) continue // the earlier ones may have spent it
    }
    if (a && a.type === "build" && a.what === "camp") {
      lines.push("refused: camps aren't in the game a person plays — no building them here")
      break
    }
    if (!a || DEV.has(a.type)) {
      lines.push(`refused: ${a?.type} is a dev helper`)
      break
    }
    const e0 = sim.timeLeft()
    const d0 = sim.day()
    const tryIt = !!a.try // `try`: a refusal skips this one instead of ending the list
    delete a.try
    const r = sim.dispatch(a)
    if (!r.ok) {
      lines.push(`${tryIt ? "skipped" : "REFUSED"} ${JSON.stringify(a)}: ${r.reason === a.type + " rejected" ? why(sim, a) : r.reason}`)
      if (tryIt) continue
      break
    }
    done++
    lines.push(`ok ${JSON.stringify(a)}${sim.day() !== d0 ? ` — slept; day ${sim.day()}` : ` (${e0 >= sim.timeLeft() ? "−" + m(e0 - sim.timeLeft()) : "+" + m(sim.timeLeft() - e0)})`}`)
  }
  return { lines, done }
}
const parseActs = text => {
  let acts
  try {
    acts = JSON.parse(text)
  } catch {
    die("the action must be JSON, e.g. '{\"type\":\"scout\",\"target\":[1,0]}'")
  }
  return Array.isArray(acts) ? acts : [acts]
}

// THE FRONTIER: every fog tile beside found ground, grouped into AREAS (6×6
// blocks of the axial grid — the edge of the fog is one long ring, so it is cut
// into stretches you could sweep in a day), each priced by the sim's own
// costs from where you stand — the walk to its cheapest entry, the way home
// from there, and every scout of its edge — and ranked by tiles per minute
// a wall between a tile and its neighbour in direction d — a scout can't see through it
const wallShut = (sim, g, n, d) => ((sim.wallsAt(g) >> d) & 1) === 1 || ((sim.wallsAt(n) >> ((d + 3) % 6)) & 1) === 1

function frontier(sim, n = 12) {
  const fog = new Map()
  for (const t of sim.discovered())
    Hex.neighbors(t).forEach((f, d) => { if (!sim.isDiscovered(f) && sim.onMap(f) && !wallShut(sim, t, f, d)) fog.set(f.join(","), f) })
  const blocks = new Map()
  for (const f of fog.values()) {
    const bk = `${Math.floor(f[0] / 6)},${Math.floor(f[1] / 6)}`
    if (!blocks.has(bk)) blocks.set(bk, [])
    blocks.get(bk).push(f)
  }
  const regions = [...blocks.values()]
  const rows = []
  for (const tiles of regions) {
    let best = null
    const entries = new Set()
    for (const f of tiles) Hex.neighbors(f).forEach((e, d) => { if (sim.isDiscovered(e) && !wallShut(sim, e, f, (d + 3) % 6)) entries.add(e.join(",")) })
    for (const ek of entries) {
      const e = ek.split(",").map(Number)
      const path = sim.routeTo(e)
      const walk = path ? sim.pathCharge(path) : sim.view().player.join(",") === ek ? 0 : Infinity
      if (walk === Infinity) continue
      if (!best || walk < best.walk) best = { e, walk, path }
    }
    if (!best) continue
    const scouts = tiles.reduce((a, f) => a + sim.scoutChargeAt(f), 0)
    const back = best.path ? sim.retAfterPath(best.path) : sim.returnCost() // the way home from the entry, priced as the move there would leave you
    const cost = best.walk + (back === Infinity ? best.walk : back) + scouts + tiles.length // + a minute's walking a tile (back ∞: the entry is water — the walk out stands in)
    rows.push({ n: tiles.length, entry: best.e, walk: best.walk, back, scouts, rate: tiles.length / cost })
  }
  rows.sort((a, b) => b.rate - a.rate)
  const total = rows.reduce((a, r) => a + r.n, 0)
  return [
    `FRONTIER ${rows.length} regions, ${total} fog tiles at the edge (best value first: tiles per minute, the round trip and every scout counted)`,
    ...rows.slice(0, n).map(
      r => `  ${String(r.n).padStart(3)} fog · enter at ${at(r.entry)} · walk ${m(r.walk)}, back ${m(r.back)} · scouts ${m(r.scouts)} (${m(r.scouts / r.n)} each) · ${(r.rate * 60).toFixed(1)} tiles/hour`
    )
  ].join("\n")
}

// WHAT YOU KNOW, DRAWN: every tile you've found as a hex in its biome's colour,
// and the fog at its edge — nothing past it, which is no more than the game
// shows a player — with home, you, the figures and the ready food on top.
// Pointy-top, as `look` draws it.
const COLOUR = { plain: [196, 206, 140], forest: [74, 122, 70], marsh: [110, 130, 96], beach: [222, 204, 150], water: [70, 120, 180], river: [90, 150, 210], mountain: [150, 140, 130], cliff: [120, 110, 104], peak: [235, 235, 235] }
const FOOD_DOT = { fish: [40, 80, 220], hare: [150, 90, 40], fruit: [240, 140, 30], eel: [20, 160, 160] }
function drawMap(sim, file) {
  const S = 5 // hex radius in pixels
  const fogEdge = new Set()
  for (const t of sim.discovered()) for (const f of Hex.neighbors(t)) if (!sim.isDiscovered(f) && sim.onMap(f)) fogEdge.add(f.join(","))
  const tiles = [...sim.discovered(), ...[...fogEdge].map(k => k.split(",").map(Number))]
  const px = h => [S * Math.sqrt(3) * (h[0] + h[1] / 2), S * 1.5 * h[1]]
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const h of tiles) {
    const [x, y] = px(h)
    x0 = Math.min(x0, x), y0 = Math.min(y0, y), x1 = Math.max(x1, x), y1 = Math.max(y1, y)
  }
  const W = Math.ceil(x1 - x0 + 4 * S), H = Math.ceil(y1 - y0 + 4 * S)
  const img = Buffer.alloc(W * H * 3, 24)
  const put = (x, y, c) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return
    const i = (y * W + x) * 3
    img[i] = c[0], img[i + 1] = c[1], img[i + 2] = c[2]
  }
  const disc = (cx, cy, r, c) => {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) put(x, y, c)
  }
  const at = h => {
    const [x, y] = px(h)
    return [x - x0 + 2 * S, y - y0 + 2 * S]
  }
  for (const h of tiles) {
    const [x, y] = at(h)
    const found = sim.isDiscovered(h)
    const c = found ? COLOUR[sim.isRiver(h) ? "river" : sim.typeNameAt(h)] || [200, 200, 200] : [96, 96, 104]
    disc(x, y, S * 0.95, c)
  }
  for (const t of sim.discovered()) {
    const ready = sim.yieldsAt(t).filter(y => y.ready && FOOD_DOT[y.res])
    ready.forEach((y, i) => {
      const [x, yy] = at(t)
      disc(x - S * 0.45 + i * S * 0.45, yy, S * 0.28, FOOD_DOT[y.res])
    })
  }
  for (const b of sim.boards()) {
    const c = sim.centreOf ? sim.centreOf(b) : null
    if (c && sim.isDiscovered(c)) {
      const [x, y] = at(c)
      disc(x, y, S * 0.6, [250, 220, 40])
    }
  }
  const [hx, hy] = at([0, 0])
  disc(hx, hy, S * 1.1, [255, 255, 255])
  const [mx, my] = at(sim.view().player)
  disc(mx, my, S * 0.9, [230, 30, 30])
  // a PNG: 8-bit RGB, filter 0 on every row
  const raw = Buffer.alloc((W * 3 + 1) * H)
  for (let y = 0; y < H; y++) img.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3)
  const crc = buf => {
    let c = ~0
    for (const b of buf) {
      c ^= b
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
    }
    return ~c >>> 0
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data])
    const c = Buffer.alloc(4)
    c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(W, 0), ihdr.writeUInt32BE(H, 4), ihdr[8] = 8, ihdr[9] = 2
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]))
  return `${file} (${W}×${H}): grey = the fog at the edge of what you've found, coloured = found land by biome, blue = water and river, white = home, red = you, yellow = a figure you've found, dots = ready food (blue fish, brown hare, orange fruit, teal eel)`
}

async function run(args) {
const flag = (name, dflt = null) => {
  const i = args.indexOf("--" + name)
  return i >= 0 ? args[i + 1] : dflt
}
const cmd = args[0]

if (cmd === "new") {
  const angle = Number(flag("angle", SEED_ANGLE))
  const pubkey = (flag("key") || randomBytes(32).toString("hex")).toLowerCase()
  const sim = createSim({ angle, pubkey, worldKey: worldKeyFor(pubkey, angle) })
  writeSave(sim, [])
  console.log(`a new world: angle ${angle}, key ${pubkey.slice(0, 8)}…\n`)
  console.log(look(sim))
} else if (cmd === "look") {
  const { sim } = await load()
  console.log(look(sim))
} else if (cmd === "do") {
  const { sim, notes } = await load()
  const acts = parseActs(args[1])
  const heard = sim.notes().length
  const text = flag("why")
  if (text) notes.push({ n: flat(sim.serialize()).length, day: sim.day(), text })
  const res = runActs(sim, acts)
  for (const l of res.lines) console.log(l)
  const done = res.done
  if (done || text) writeSave(sim, notes)
  const firsts = sim.notes().slice(heard)
  if (firsts.length) console.log("\n" + firsts.map(say).join("\n"))
  console.log("")
  console.log(look(sim))
} else if (cmd === "journal") {
  // every first the voice has written, oldest first — lore's journal
  const { sim } = await load()
  const all = sim.notes()
  console.log(all.length ? all.map(say).join("\n") : "nothing written yet")
} else if (cmd === "find") {
  // known tiles that yield a thing, nearest first by the walk there
  const { sim } = await load()
  const want = args[1]
  if (!want) die("find what? e.g. `find wood`")
  const rows = []
  for (const t of sim.discovered()) {
    const y = sim.yieldsAt(t).find(y => y.res === want)
    if (!y) continue
    const path = sim.routeTo(t)
    rows.push({ t, ready: y.ready, cost: path ? sim.pathCharge(path) : Infinity })
  }
  rows.sort((a, b) => a.cost - b.cost)
  console.log(rows.length ? rows.slice(0, 15).map(r => `${at(r.t)} ${r.cost === Infinity ? "no route" : m(r.cost)}${r.ready ? "" : " (bare)"}`).join("\n") : `no known tile yields ${want}`)
} else if (cmd === "frontier") {
  const { sim } = await load()
  console.log(frontier(sim, Number(args[1]) || 12))
} else if (cmd === "plan") {
  // A DRY RUN: the same actions on a copy of the game, nothing saved
  const { sim } = await load()
  const copy = createSim({ angle: sim.angle(), pubkey: sim.pubkey(), worldKey: sim.worldKey() })
  const r = await copy.hydrateProgressive(sim.serialize(), { chunk: 1e9 })
  if (!r.ok) die("could not copy the game: " + r.reason)
  const t0 = copy.tilesFound()
  const d0 = copy.day()
  const res = runActs(copy, parseActs(args[1]))
  for (const l of res.lines) console.log(l)
  console.log(`\nPLAN (nothing saved): ${copy.tilesFound() - t0} tiles found · ${copy.day() !== d0 ? `day ${copy.day()} · ` : ""}time left ${m(copy.timeLeft())} · way home ${m(copy.returnCost())} · at ${at(copy.view().player)} · pack ${copy.packDetail().map(x => `${x.k}×${x.n}`).join(", ") || "empty"}`)
} else if (cmd === "map") {
  const { sim } = await load()
  console.log(drawMap(sim, DIR + "map.png"))
} else if (cmd === "rules") {
  console.log(readFileSync(root + "tools/play.md", "utf8"))
  // …and the tables as the code has them now
  const needs = o => Object.entries(o || {}).map(([k, n]) => `${k}×${n}`).join(" + ")
  console.log("## Recipes (craft level · needs · held tool · minutes)\n")
  for (const [k, r] of Object.entries(RECIPES)) console.log(`- ${k}: craft ${r.level} · ${needs(r.needs)}${r.with ? ` · with ${[].concat(r.with).join("/")}` : ""} · ${r.min}m${r.site ? ` · on ${r.site}` : ""}`)
  console.log("\n## Builds\n")
  for (const [k, b] of Object.entries(BUILDS)) console.log(`- ${k}: build ${b.level} · ${needs(b.needs)}${b.crops ? ` · then plant one of ${b.crops.join("/")}` : ""} · ${b.min}m${b.home ? " · on a home tile" : b.river ? " · standing in a river" : ""}`)
  console.log(`- raft: ${needs(RAFT_NEEDS)} · ${RAFT_MIN}m · standing in water\n- kayak: build ${KAYAK_LEVEL} · ${needs(KAYAK_NEEDS)} · ${KAYAK_MIN}m · standing in water\n- bridge: ${needs(BRIDGE_NEEDS)} · ${BRIDGE_MIN}m`)
  console.log("\n## What the land yields\n")
  for (const [b, ys] of Object.entries(BIOME_YIELD)) console.log(`- ${b}: ${ys.join(", ")}`)
  console.log("\n## Resources (weight · minutes to take · food minutes · tool)\n")
  for (const [k, r] of Object.entries(RESOURCES)) if (!r.cooked) console.log(`- ${k}: ${r.weight} · ${r.min}m${r.food ? ` · food ${r.food}` : ""}${r.hunt ? ` · hunt with ${r.hunt}` : ""}${r.with ? ` · with ${r.with.join("/")}` : ""}${r.tool ? ` · eased by ${r.tool}` : ""}`)
} else {
  console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(0, 18).join("\n"))
}
}

// ── serving, and the door every command comes in by ─────────────────
const argv = process.argv.slice(2)
if (argv[0] === "serve") {
  SERVING = true
  await load().catch(e => console.log(e.message))
  let busy = Promise.resolve()
  // the game's code as loaded: once lib/ moves on, this copy would write saves
  // on rules it no longer has, so it steps aside and the caller runs fresh
  const UI = new Set(["render.js", "grid.js", "glmap.js", "main.js", "guide.js"]) // drawing, not rules: no save changes with these
  const libStamp = () => readdirSync(root + "lib").filter(f => f.endsWith(".js") && !UI.has(f)).map(f => statSync(root + "lib/" + f).mtimeMs).join(",")
  const loadedLib = libStamp()
  Bun.serve({
    hostname: "127.0.0.1",
    port: PORT,
    async fetch(req) {
      if (libStamp() !== loadedLib) {
        setTimeout(() => process.exit(0), 50)
        return new Response("lib moved", { status: 503 })
      }
      const args = await req.json()
      // one command at a time, its printing caught for the caller
      const out = []
      const job = busy.then(async () => {
        const log = console.log
        console.log = (...x) => out.push(x.join(" "))
        try {
          await run(args)
        } catch (e) {
          out.push(e instanceof Exit ? e.message : "error: " + (e.stack || e))
        } finally {
          console.log = log
        }
      })
      busy = job.catch(() => {})
      await job
      return new Response(out.join("\n"))
    }
  })
  console.log(`serving the game on 127.0.0.1:${PORT} — other commands now come here`)
} else {
  // a served game answers if it's up; otherwise this process loads the save itself
  let text = null
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/`, { method: "POST", body: JSON.stringify(argv) })
    if (r.ok) text = await r.text()
  } catch {}
  if (text !== null) console.log(text)
  else
    try {
      await run(argv)
    } catch (e) {
      console.log(e instanceof Exit ? e.message : e.stack || e)
      process.exit(1)
    }
}
