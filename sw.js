// THE KEPT RULES — the browser's own copies of the game, one per rules number,
// so a save can keep playing on the rules it was played on after lib/ has
// moved on (the page's boot script decides which runs; see index.html).
//
// It does two things and nothing else:
//
//   WATCHES lib/ go by. Every file of lib/ a page loads is passed straight
//   through from the network — never answered from here — and a copy is held
//   aside for that page. When the page has booted it says which rules it is
//   (`{ rules, files }`), and the copies become that number's kept game.
//   Nothing is kept for a page that never says, and nothing for a load seen
//   only in part: a kept game is always one whole load of one rules number.
//
//   ANSWERS lib@<n>/. That address is rules n's kept game: the same files,
//   as they were. A file the kept game never loaded falls back to today's
//   (a stylesheet), except code, which is refused — a kept game never runs
//   a line of newer rules.
const NAME = "rules:" // the cache of rules n is NAME + n, its files under their lib/ addresses
const SCOPE = self.registration.scope
const LIB = SCOPE + "lib/"
const STALE = 5 * 60 * 1000 // a page that hasn't said its rules in this long never will

const held = new Map() // page (client id) → { at, files: path → { body, type }, work: [promises] }
const settled = new Map() // page → the rules number it said: what it loads later goes straight in

self.addEventListener("install", () => self.skipWaiting())

self.addEventListener("fetch", e => {
  const url = e.request.url.split(/[?#]/)[0]
  if (e.request.method !== "GET" || !url.startsWith(SCOPE)) return
  const rel = url.slice(SCOPE.length)
  const old = rel.match(/^lib@(\d+)\/(.+)$/)
  if (old) e.respondWith(kept(old[1], old[2]))
  else if (rel.startsWith("lib/") && e.clientId) e.respondWith(watch(e, rel.slice(4)))
})

async function watch(e, path) {
  const res = await fetch(e.request)
  if (res.ok && res.type === "basic") {
    const work = note(e.clientId, path, res.clone()).catch(() => {})
    const h = held.get(e.clientId)
    if (h) h.work.push(work)
    e.waitUntil(work)
  }
  return res
}

async function note(id, path, res) {
  const n = settled.get(id)
  if (n == null && !held.has(id)) {
    for (const [k, h] of held) if (Date.now() - h.at > STALE) held.delete(k)
    held.set(id, { at: Date.now(), files: new Map(), work: [] })
  }
  const file = { body: await res.blob(), type: res.headers.get("content-type") || "" }
  if (n != null) return put(await caches.open(NAME + n), path, file)
  const h = held.get(id)
  if (h) h.files.set(path, file)
}

const put = (cache, path, file) => cache.put(LIB + path, new Response(file.body, { headers: { "content-type": file.type } }))

self.addEventListener("message", e => {
  const { rules, files } = e.data || {}
  const id = e.source && e.source.id
  if (id && Number.isInteger(rules) && Array.isArray(files)) e.waitUntil(settle(id, rules, files).catch(() => {}))
})

// A page has booted on rules n, having loaded `files` of lib/. What was held for
// it replaces n's kept game — if all of it was seen. main.js goes in last: a
// kept game counts as there only once its main.js is.
async function settle(id, n, files) {
  const h = held.get(id)
  if (!h) return
  await Promise.all(h.work)
  held.delete(id)
  if (!h.files.has("main.js") || !files.every(f => h.files.has(f))) return
  await caches.delete(NAME + n)
  const cache = await caches.open(NAME + n)
  const rest = [...h.files].filter(([path]) => path !== "main.js")
  await Promise.all(rest.map(([path, file]) => put(cache, path, file)))
  await put(cache, "main.js", h.files.get("main.js"))
  settled.set(id, n)
}

async function kept(n, path) {
  const hit = await caches.match(LIB + path, { cacheName: NAME + n, ignoreVary: true })
  // answered bare, with no address of its own, so what it imports resolves
  // beside the lib@<n>/ address it was asked for — not beside lib/, where it was stored
  if (hit) return new Response(hit.body, { headers: { "content-type": hit.headers.get("content-type") || "text/javascript" } })
  return path.endsWith(".js") ? new Response("", { status: 404 }) : fetch(LIB + path)
}
