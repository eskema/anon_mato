// anon & mato — entry point. Boots the engine and shows THE screen.
//
// A stored save carries its world — straight into the game, replayed. No save
// means the game opens on its own first phases (2026-09-02 — setup is no
// longer a flow of its own): the dot, then the key, then the angle to come.
// "Reset everything" and "new game" reboot the page into the right phase.

import { createApp } from "./app.js"
import { HexGridScreen, savedWorld, prepareSim } from "./grid.js"
import { savedPubkey } from "./identity.js"
import { createSim, RULES } from "./sim.js"

const app = createApp(document.getElementById("stage"))

// ── the boot loader ─────────────────────────────────────────────────
// A save is pure log — reload replays it. That replay is chunked (see
// hydrateProgressive), and this overlay (painted by the browser before the
// module even runs) covers it. It is BLACK AND EMPTY (2026-09-04): a screen
// switch shows nothing at all, never a flash of paper with a spinner on it.
// onProgress only yields a frame per batch, so a long day can still paint.
const loadEl = document.getElementById("loading")
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()))
const showLoad = () => {
  if (!loadEl) return
  loadEl.style.display = "block"
  loadEl.style.opacity = "1"
}
const hideLoad = () => {
  if (!loadEl) return
  loadEl.style.opacity = "0"
  setTimeout(() => {
    loadEl.style.display = "none"
    if (moveEl) moveEl.remove()
  }, 300)
}
// THE ONE LOAD THAT SPEAKS: a save from older rules is replayed action by
// action under these ones, and that can take a long while. The overlay says
// what is being done and how far along it is — plain text on the black,
// repainted as the replay goes (`move`: see prepareSim).
let moveEl = null
let movePaint = 0
const count = n => n.toLocaleString("en-US")
const showMove = (done, total, move) => {
  if (!loadEl) return
  if (!moveEl) {
    moveEl = document.createElement("div")
    moveEl.style.cssText =
      "position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:24px;padding:24px;text-align:center;font:600 16px/24px var(--font);color:var(--surface)"
    moveEl.innerHTML = `<div></div><div style="opacity:0.55">Replaying your days under the new rules.</div><div></div>`
    loadEl.append(moveEl)
  }
  moveEl.children[0].textContent = `The rules changed, from ${move.from} to ${move.to}.`
  moveEl.children[2].textContent = `day ${count(move.day)} of ${count(move.days)} · ${count(done)} of ${count(total)} actions`
}
// …AND WHAT THE NEW RULES REFUSED IS SAID before the game opens: a save cut
// short (`move.cut`: the actions kept, and where it stopped) or one that could
// not be moved at all (`move.lost`). It waits for a click — the one control
// here, so the one box, and the overlay gives the pointer back for it.
const MOVE_CSS = `
  .moved { cursor: default; }
  .moved button {
    box-sizing: border-box; min-height: 24px; margin: 0; padding: 0 5px 2px;
    border: 2px solid var(--text); border-radius: 0;
    background: var(--surface); color: var(--text);
    font: 600 16px/18px var(--font); text-align: center; cursor: pointer;
  }
  .moved button:is(:hover, :focus-visible) { background: var(--text); color: var(--surface); outline: none; }
`
const showMoved = (total, move) =>
  new Promise(done => {
    showMove(total, total, move) // the screen is up, whatever was on it
    if (!moveEl) return done()
    moveEl.className = "moved"
    moveEl.innerHTML = `<style>${MOVE_CSS}</style><div style="max-width:52ch"></div><div style="max-width:52ch;opacity:0.55"></div><button>continue</button>`
    const [, head, held, button] = moveEl.children
    if (move.cut) {
      head.textContent = `The rules changed, from ${move.from} to ${move.to}, and the new ones refused part of this game.`
      held.textContent = `${count(move.cut.kept)} of ${count(total)} actions were kept. It stopped at ${move.cut.at}.`
    } else {
      head.textContent = `The rules changed, from ${move.from} to ${move.to}, and this game could not be replayed under the new ones. A new game starts.`
      held.textContent = `The reason given: ${move.lost}.`
    }
    button.onclick = () => {
      moveEl.remove()
      moveEl = null
      done()
    }
  })
const onProgress = async (done, total, move) => {
  if (move && (move.cut || move.lost)) return showMoved(total, move)
  if (move) {
    // reported every action: repaint a few times a second and let the rest run on
    const now = performance.now()
    if (done > 0 && done < total && now - movePaint < 100) return
    movePaint = now
    showMove(done, total, move)
  }
  await nextFrame()
}

// A world that has been LIVED has a log to replay, and that can take a moment —
// the overlay covers it. A brand-new world has nothing to replay, so it opens
// straight out of setup: no spinner, no flash of paper over the night, just the
// canvas easing from the screen you built into the world it became.
const bootGame = async world => {
  const fresh = !(world.day > 1)
  if (!fresh) {
    showLoad()
    await nextFrame() // let the overlay paint before the heavy replay
  }
  const sim = await prepareSim(world, onProgress)
  try {
    window.__sim = sim // dev handle: inspect reserve/exhaustion state from the console
  } catch {}
  if (fresh) app.fadeIn()
  app.setScreen(HexGridScreen({ ...world, sim }))
  hideLoad()
}
// No world yet: the game itself, on its first phases — the dot when there is
// no key, or straight to the key phase with a remembered one (a key is never
// asked for twice). The sim underneath is a placeholder the world will be
// built on.
const bootIntake = () => {
  hideLoad()
  const pubkey = savedPubkey()
  app.setScreen(HexGridScreen({ pubkey, sim: createSim({ pubkey }), phase: pubkey ? "key" : "dot" }))
}
// Boot AFTER window load: NIP-07 extensions inject window.nostr into the
// page late — booting at module time shows "no extension" to people who
// have one. (Modules run at DOM-ready; injection can trail until load.)
const boot = async () => {
  // NOTHING IS TYPED TWICE. Canvas takes whatever face is loaded the moment it
  // draws and never re-flows, so painting before Source Code Pro lands would
  // show a frame in the fallback and swap it a beat later. The face is preloaded
  // in the page head and blocking (`font-display: block`), and we hold the very
  // first paint until it's in — capped, so a font that never arrives (offline
  // cache miss, blocked request) delays the game by a moment instead of forever.
  if (document.fonts) {
    try {
      await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))])
    } catch {}
    document.fonts.ready.then(() => app.requestRender()) // …and if the cap won that race, redraw when it does land
  }
  if (WATCH) return bootWatch()
  const saved = savedWorld()
  saved ? bootGame(saved) : bootIntake()
}

// ?watch[=save url][&from=n][&pace=ms] — follow a save written elsewhere (an
// agent's, through tools/play.mjs) instead of the one in this browser: open at
// its first `from` actions (all of them by default), then play the rest, and
// everything it gains, as it comes. Nothing is stored.
const params = new URLSearchParams(location.search)
const WATCH = params.has("watch") ? { url: params.get("watch") || "agent/save.json", from: params.get("from"), pace: Number(params.get("pace") || 400) } : null
const prefixOf = (save, n) => {
  const days = []
  for (const d of save.days || []) {
    if (n < d.actions.length) return { ...save, days, today: { day: d.day, actions: d.actions.slice(0, n) } }
    days.push(d)
    n -= d.actions.length
  }
  return { ...save, days, today: { day: save.today.day, actions: save.today.actions.slice(0, n) } }
}
const bootWatch = async () => {
  let save
  try {
    save = await (await fetch(WATCH.url, { cache: "no-store" })).json()
  } catch {
    return say(`Nothing to watch at ${WATCH.url} yet. Reload once a game has started.`)
  }
  const w = save.world || {}
  if (w.rules !== RULES) return say(`That save is on rules ${w.rules}; this game is on ${RULES}.`)
  const total = (save.days || []).reduce((n, d) => n + d.actions.length, 0) + (save.today?.actions?.length || 0)
  const from = WATCH.from == null ? total : Math.max(0, Math.min(total, Number(WATCH.from) || 0))
  const world = { angle: w.angle, pubkey: w.pubkey ?? null, worldKey: w.worldKey ?? null }
  showLoad()
  await nextFrame()
  const sim = createSim(world)
  const r = await sim.hydrateProgressive(prefixOf(save, from), { onProgress })
  if (!r.ok) return say(`That save would not replay: ${r.reason}.`)
  try {
    window.__sim = sim
  } catch {}
  app.setScreen(HexGridScreen({ ...world, sim, watch: { url: WATCH.url, from, pace: WATCH.pace } }))
  hideLoad()
}
const say = text => {
  if (!loadEl) return
  loadEl.style.display = "block"
  loadEl.style.opacity = "1"
  loadEl.innerHTML = `<div style="position:absolute;inset:0;display:grid;place-content:center;padding:24px;text-align:center;font:600 16px/24px var(--font);color:var(--surface)">${text.replace(/</g, "&lt;")}</div>`
}
if (document.readyState === "complete") boot()
else window.addEventListener("load", boot, { once: true })
