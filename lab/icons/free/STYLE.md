# anon&mato — free vector icons: land types, forage, quarry

## The game

**anon&mato** is a hex-grid survival game about time. You wake at midnight
with a tiny budget of minutes and walk a fogged world of island boards
separated by rivers. You forage, hunt, craft, cook and build, then sleep. There
is no win and no lose. The look is ink on paper: hairline, monochrome,
geometric, quiet, a little astronomical (a sun-dial clock, a constellation
wheel of twelve skills). The ground is drawn like a survey map.

## What happened before, and what changes now

The designer drew ~20 icons by hand on a triangular lattice (see
`hand-all.png`: the eye, the basket, the boot, the hammer, the coin, the
sprout, the book, and kufic word-marks). A first attempt expanded that set to
every game element *on the lattice*. Their verdict: **"some results are
interesting but most are not."**

Now: **no lattice, no grid.** Any shape, placed however you want, circles,
lines at any angle. Only three sections: LAND TYPES, FORAGE, QUARRY.

"Interesting" doesn't mean more detail. It means one surprising, precise idea,
drawn with as few marks as possible, and still instantly recognised. The best
icon here is the one a player names at 24px and smiles at.

## The shared look (all three designers, so 31 icons are one family)

- **One ink on paper.** It must invert cleanly (the sheet shows both).
- **One pen.** Every line is class `s`: stroke 0.1 in the unit frame, round
  caps and joins. Never another weight, never your own colour or opacity.
- **Three tones, as in the user's hand set:** line (`s`) carries the drawing;
  solid (`f`) is the focal accent, usually one mass, rarely two; half-tone
  (`h`, a fine hatch) is for a secondary plane, a shadow or a texture. `p`
  (a paper fill) and `ps` (the pen in paper) cut into ink.
- **Construction.** Lean on geometry: circles, arcs, straight lines at any
  angle, tangents, concentric and radial arrangements. Use free curves
  (béziers) only where a living form truly needs them. Precise, not sketchy.
- **Frame.** The unit frame is x right, y DOWN. Draw inside a circle of
  radius ~0.85 centred at (0,0), centred by eye. There is no visible frame.
- **Economy.** About 3–8 marks. A strong silhouette at 24px that is still the
  same silhouette at 16px. Leave gaps of at least one pen between parts that
  must read apart.

## Toolkit

Your file is `families/<family>.mjs`:

```js
import { circle, line, arc, poly, path, polar, ngonPts } from "../fv.mjs"
export const family = "forage"
export const icons = {
  berries: {
    title: "berries",
    concept: "one line: the idea",
    svg: circle("f", -0.2, 0.2, 0.22) + circle("s", 0.25, 0.15, 0.2) + line(0, -0.6, -0.2, 0)
  }
}
```

`svg` is a string of SVG elements (or a function returning one) in the unit
frame. Helpers in `fv.mjs` are `circle(cls,cx,cy,r)`, `line(x1,y1,x2,y2,cls)`,
`arc(cls,cx,cy,r,a0,a1)` (degrees: 0 = right, 90 = down, clockwise when a1 >
a0), `arcD` (its path data), `poly(cls, points, closed)`, `path(cls, d)`,
`polar(cx,cy,r,a)` and `ngonPts(cx,cy,r,k,rot)`. Raw SVG is fine too, using
the classes `s f h p ps` only. Draw in order: later marks sit on top.

`cd <this dir> && node render.mjs <family>` prints a PNG path. **Read it.**
Each cell shows the icon large over a dashed r=0.85 guide, then 40/24/16 px on
paper and on ink. Use `node render.mjs <family> key key --big` for close-ups,
and `node render.mjs all` to see every family together.

Work only in your own family file (plus `scratch/` if you need it). Never edit
`fv.mjs`, `style.css.mjs`, `render.mjs`, `STYLE.md` or another family's file,
and never touch the game repo.

## The loop

Draft every icon, render, read the PNG, and judge it the way the user will.
Would a player name it at 24px? Is the idea interesting, or just the obvious
emoji? Is it clean, with the same pen and the same economy as its siblings?
Redraw from a new idea rather than polishing a dead one. Do at least three
full rounds. Halfway through, look at `node render.mjs all` to stay in step
with the other designers, who are drawing at the same time.

---

# VERSION 2 (current round) — read this too

The user's verdict on v1 (the files `families/land.mjs`, `forage.mjs`,
`quarry.mjs`): **"much better. i like it."** Then: *"give me another version,
keep it in the same similar style but come up with different shapes for
things. some are not quite there, so i'd like more iteration. you can add a
bit more detail, but keep it legible at small sizes."*

So v2 goes in NEW files: `families/land2.mjs`, `forage2.mjs`, `quarry2.mjs`
(`export const family = "land2"` …), with the SAME keys. **v1 files are
read-only. Never edit them.**

- **Same style.** One ink, the pen `s`, solid `f`, hatch `h`, paper `p`/`ps`,
  geometric construction, nothing visible framing the icon, centred in r≈0.85.
- **Different shapes.** Every icon gets a new drawing, not a v1 tweak: a
  different shape, angle, pose, view or construction for the same thing. If an
  idea from v1 really was the best (land's one ground line, for example), you
  can keep the IDEA, but redraw its shapes.
- **A bit more detail.** There's a new THIN pen: class `t` (stroke 0.055), and
  `pt` (the thin pen in paper). Use it ONLY for interior detail (veins,
  scales, grain, ripples, texture lines). The icon must read with its thin
  lines removed: `s`, `f` and `h` carry the silhouette. About 4–12 marks.
- **Legible at small sizes.** Judge at 24px and 16px on paper and on ink.
  Detail can fade at 16px, but it must never muddy the silhouette.
- **More iteration.** For every key, sketch at least THREE different shapes
  side by side in a scratch module (`scratch/<you>/…`, not in `families/`),
  pick the best, then refine it. Do at least five full render→look→fix rounds
  on the family. Compare with v1 often: `node render.mjs land2 --vs land`
  puts each v1 icon beside its v2.

Known weak spots in v1 (from its director): kelp (flame-like ribbons), rope
(the strands merge at 16px), eel (a hooked stroke at 16px), crusher (a smooth
stone, nothing says "strike"), herbs (a plus sign), water vs river (differ only
by one line at 16px), peak (a near-twin of mountain plus a sparkle), oysters,
cord. Fruit, crabs, eggs, fish and plain are solid but conventional.

---

# VERSION 3 — v2 made to read small

The user's verdict on v2 (2026-11-14): *"i like v2 more in general except that
it reads worse at tiny sizes, but i like the uniqueness and the details it
has."* Liked as they are: v2's marsh, forest, fruit, roots and crabs. Preferred
from v1: the log (wood) and the branch.

So v3 (`families/land3.mjs`, `forage3.mjs`, `quarry3.mjs`) is v2 redrawn for
16 and 24px, not a new style. Those seven icons are imported from the v1/v2
files untouched, and so are mountain, peak and rock. The rest keep v2's
subject and its detail. `fv3.mjs` holds the helpers v1 and v2 each kept
privately.

## What goes wrong small, and the rule for it

At 16px one pixel is 0.125 of the unit frame; at 24px it is 0.083.

- **A gap under ~0.14 closes; a part under ~0.25 has no shape.** Fewer and
  larger parts. Let the subject fill the frame. Keep a prop only if it is big.
- **Hatch goes flat grey.** Use it only inside a pen outline or against solid
  ink, never as the tone of a large dome (it reads as thatch).
- **The thin pen on paper is fuzz.** Put detail *into* ink as paper cuts
  (`pt`, `ps`): it fades out cleanly instead of muddying the edge.
- **Stacked horizontals need room.** Three lines in 0.5 of height fuse (v2's
  river); give each band about 0.3.

Shapes that read as something else when small: a dome on a flat base is a
hut; a cube with dots is a die; leaves fanned from one point are a hemp leaf;
pointed pieces round a centre are foliage; a ring with a tail is a snail or a
Q; a blunt hatched oblong is a pine cone or a grub.

## Tools

`node look.mjs <spec …>` → `out/<name>.png`: each icon large, then its **true**
16 and 24px rasters enlarged with hard pixels, on paper and on ink. A spec is
a family (`land3`), a family with keys (`land2:marsh,forest`) or a module
(`cand3/land.mjs`). `--small --blind --shuffle <seed>` makes a numbered sheet
for a naming test. It leaves PNGs in `out/`; delete them when done.

`cand3/` holds every candidate of the round. `families/alt3.mjs` picks the
runners-up from it; `node gallery.mjs v3` shows them as the page's last
section, after the 31.

## How it was checked

Fresh readers who had seen nothing else were handed one numbered sheet each.
Two tests: **cold** (say what each icon is) and **matching** (assign the 31
names, each once). Single runs are noisy: the same drawing was called a
mountain peak in one run and a campfire in another, and one wrong guess in a
matching run pulls several others with it.

| | v2 | v3 |
| --- | --- | --- |
| matching, 24px | 29 / 31 | 31 / 31 |
| matching, 16px | 11 / 31 | 24 / 31 |
| cold, 24px | 12 / 31 | 23 / 31 |
| cold, 16px | 8 / 31 | 12 / 31 (first pass) |

The cold figures for v3 are from before the last two redraws (plants, shard).
Still failing cold in v3: roots (a clay pot, every time; it is v2's drawing
and one the user likes), crusher (a pine cone), herbs (a cattail), rock (a
hut in three readings of five; also v2's drawing). All four are matched
correctly at 24px once the names are shown.
