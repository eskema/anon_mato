// The game, pure and headless.
//
// Everything anon & mato IS lives here: the world tree, energy, costs,
// discovery, the action log, day snapshots. No canvas, no DOM, no timers —
// this module runs in plain node (the tests do). Rendering and input live in
// render.js/grid.js and only ever call queries + dispatch.
//
// SPACE IS GLOBAL. Each depth level is one continuous lattice, and every tile
// on it — board land and river alike — keeps its state in ONE store per depth
// (the ground), keyed by its GLOBAL coordinate. Boards (one per parent hex) are
// ringed by rivers: the parent grid's edges and vertices as tiles of type
// `river`. The player, the entry and the trail live in global coordinates too;
// which board a tile falls in is a lookup, used for board-level things (the
// gate, clearing, biomes, the camera) and never as a frame. Crossing into
// another board is an ordinary step — nothing is translated, truncated or
// re-framed, ever.
//
// The action log is the design's centre of gravity: a day is a list of
// actions re-applied onto the day-start snapshot (the sim is deterministic).
// Live play and replay flow through the same dispatch/apply pair; the trusted
// reload (trustApply) re-applies the same runs without re-checking them.

import { DIRS, makeTile, childAt } from "./world.js"
import { netFor } from "./globe.js"
import * as Hex from "./hex.js"
import { sha256 } from "./vendor/sha256.js"
import { getPublicKey } from "./vendor/nostr-pure.js"

// ── tunables (the design is still settling — expect these to move) ──
export const RINGS = 4 // radius-4 hexagon = 61 tiles per board
export const SEED_ANGLE = 1 // the setup angle (dev fixture; later committed by the angle picker)
export const BASE_DEPTH = 1 // the parent lattice — one hex per board, the map view, gained later; depth 0 is the tile that holds it
export const MAX_DEPTH = 2 // the playing depth: the tiles inside the boards
export const SEED_MIN = 1 // day-one floor: one minute — the bare minimum to take a single action before anything is discovered
export const ENERGY_START = 60 // the home board's 60 discoverable tiles — the budget earned by clearing home (reference; the daily budget is dynamic)
export const FREE_CAP = 1440 // a full day (24h) — the dial's whole turn
// ── PLAYER ENERGY (RULES 42): the body's two base needs, on top of the budget ──
// You must SLEEP at least SLEEP_MIN a day: BED IS DUE WAKE_CAP after waking
// (RULES 52) — a due minute like the meal's, and the reserve prices every trip
// against the nearest of budget, meal and bed. Discovery itself is uncapped
// short of the full day: the budget runs to FREE_CAP, and so does what a meal
// can stretch a day to. What the discovered budget runs past WAKE_CAP moves
// the next wake later by as much (wakeNext) — the dial's end pin stands at bed
// or the budget, whichever comes first.
export const SLEEP_MIN = 360 // 6h asleep, at least (8h is the ideal, earned later)
export const WAKE_CAP = FREE_CAP - SLEEP_MIN // 18h — when bed is due, counted from waking
export const HUNGER_MAX = 180 // 3h from waking to the first meal — thereafter the food itself says how long
export const COST_BASE = 1 // the unit: the level base at the playing depth (MAX_DEPTH) — everything prices off 1
export const WEAR_FLOOR = 0.5 // a worn path bottoms out at half its terrain cost — never free
export const WEAR_STEP = 0.2 // each PRIOR traversal shaves this off the step multiplier, down to the floor
export const SCALE_RATIO = 6 // each level UP multiplies the base by this (1 inside a tile → 6 home interior → 36 outside)
export const MOVE_COST = 2 // moving onto a KNOWN tile costs this × the level base (one-way: 2 at the playing depth)
export const SCOUT_COST = 1 // SCOUT costs this × base — discovering is cheap; walking there is the commitment
export const LEAP = true // the leapfrog power move: jump the DIAGONAL — the tile beyond the edge
// two adjacent neighbours share — for ONE step's price (the landing tile's).
// BACK ON, DRY-FOOTED (2026-08-31, RULES 38) after a month off (RULES 30): a
// leap over a river is FORDING it, and a river must refuse that — so the
// move returns on BOARDS ONLY. No water anywhere in it — footing, flankers or
// landing (leapNeighbors) — which keeps every crossing bridge/raft business;
// fording as an EARNED ability stays open — see DESIGN.md, *Rivers*.
export const SCHEMA = 3 // save format version — the shape of the serialized object (3: world.worldKey)
export const RULES = 108 // replay-rules version (108: THE LARDER SALTS — salt lying on a larder is what it works by, as wood is a fire's: overnight each salt it takes salts LARDER_SALTS of the fish, hares and eels lying on it, and nothing salts by hand any more. THE POT SEASONS APART — its seasonings count against the cook level on their own, not among its kinds. A log that salted by hand, or cooked more kinds than its level with salt among them, no longer replays under 107; 107: BOATS — as many rafts as you build, and the KAYAK (KAYAK_NEEDS, build KAYAK_LEVEL, KAYAK_MIN): each boat moors where you leave it, wading onto its tile boards the best one there, and the one under you comes along over the water. Afloat in a kayak a step costs KAYAK_STEP× where a raft's costs RAFT_STEP×, a point of depth KAYAK_DEPTH× where it doubles, and a scout from it KAYAK_SCOUT of its price. A log that built a second raft or a kayak no longer replays under 106; 106: SIX HOURS ASLEEP — SLEEP_MIN drops from 8h to 6h, so bed falls due 18h after waking, and the wake is no longer chosen: every discovered minute past 18h moves the next wake later by as much, up to 06:00 at a full day of discovery (what food adds doesn't count). A log that ran past 16h or chose a wake no longer replays under 105; 105: SALT — the sea leaves salt on the beaches beside it (a water tile, never a river), taken from gather 4. It seasons the pot as one of its kinds, a unit a serving, and the meal keeps twice as long; a fish, a hare or an eel rubbed with it by hand keeps 30 days; a fish or a hare going up on a drying rack with salt lying there takes it, dries in half the time and comes down cured, keeping 60 days. A log that took or used salt no longer replays under 104; 104: A BELT FILLS ITS SLOTS — a belt coming into the pack puts the tools you carry into its free slots, in the order they sit in the pack. A log that made or took a belt with tools in the pack replays to more of them equipped; 103: TOOLS ARE EQUIPPED — a tool works, and weighs nothing, only while equipped: one in a bare hand, BELT_SLOTS with a belt on, where every tool you carried worked; EQUIP puts one from the pack into a slot, taking the place of the one held longest when they're full, and a tool that comes into the pack takes a free slot by itself. The belt holds no stone heads any more: it is the slots. A log that carried more tools than it had slots replays to a heavier pack and tools that don't work; 102: THE CRUSHER IS A TOOL — worn like the cutter and the piercer, so it weighs nothing on you (for crushing herbs and the like, when that comes). A log that carried one replays to a lighter pack; 101: THE PIERCER IS A TOOL — worn like the cutter, so it weighs nothing on you (for sewing hides, when that comes). A log that carried one replays to a lighter pack; 100: THE BED — home's middle tile has a bed for good, on the two triangles round its middle that sit lowest on the screen, and nothing is built over it. A log that built there no longer replays past it; 99: A BUILDING NEEDS CLEAR GROUND — it can't go down on triangles where anything lies, unless its own bill takes every unit of it, and a bill spends what lies on the building's own triangles first. A log that built over a pile it didn't use up no longer replays past it; 98: A BUILDING HAS A SHAPE AND A PLACE — it stands on lattice triangles of its own (SHAPE_TRIS: a fire one, a rack two, a pit three, a larder four, a garden six, a weir four in a strip), set down by the triangle a build names and walked to first, the walk in its minutes; a tile holds many, one of each kind, never two on a triangle, where it held one; and each works only what lies on it — a rack dries, a pit chars, a tanning rack tans, a larder keeps what lies on its own triangles, a weir lands its fish on itself and a garden's crop grows on the plot. A build that names no triangle stands on the first that fits nearest the tile's middle. A log that built anything replays to different ground; 97: THINGS HAVE THEIR PLACE ON A TILE — each yield sits in one area of its tile (a plant on a triangle of its own for good, an animal on another triangle of its area every morning; in water, on an edge you can wade to), and a take walks there first, the walk's minutes in its price, leaving you there; what you put down lies on the triangle you stand on (the wall's kit on its edge), and a take from the ground walks round the piles, nearest first. A log that gathered, hunted or took from the ground replays to a different budget; 96: THE RACK DRIES ON ITS OWN CLOCK — a fruit, berries, fish or hare lying on a drying rack's tile dries DRY_MIN of its kind after it went up (fruit and fish three days, berries four, hare two), dated the minute it finished, where it dried at the next sleep whatever its time; nothing hanging on a rack spoils, and one taken down before it's done loses the drying, its spoil clock picking up where it stopped. A log that used a rack replays to different piles; 95: A HIDE NEEDS AN EDGE — a raw hare cooked leaves its hide at the fire only when an edge (the cutter, an axe, the knife) is on you; with none, the hide is lost. A log that cooked hares without an edge replays with no hides from them; 94: THE COOKING FIRE — a pot goes on only at a COOKING FIRE, a build (build 1, three shards, fifteen minutes) on any land, home's tiles included; home's bed is a hearth no longer. Every fire keeps its own fuel: a new one starts cold and takes its first fuel with its first cook. A log that cooked at the bed no longer replays; 93: THE WALLS FALL EDGE BY EDGE — each outward wall edge of home looks out along its own line, through the middle of the edge, to the last tile of the map, and finding that tile fells that one edge (the gate's edge excepted, which opens its own way) where a home tile's whole wall fell at once; every edge felled so leaves the gate's kit on its tile. A log that found one of those far tiles replays with different walls down and new piles, so its later routes move; 92: THE GARDEN IS SOWN — the drying rack comes down to build 1, beside the raft; the garden plot goes up to build 2 and is raised EMPTY, one build for every crop, and a PLANT (five minutes, one of fruit, plants or berries off your feet or your back, training farm) sows it — sowing again over a crop replaces it. A log that built a garden naming its crop no longer replays; 91: AN EDGE, AND THE KNIFE — roots and oysters, and the fine tier's work, ask for any EDGE: the cutter or a tool that grew from it (the axes, the new knife), where they asked for the cutter itself, so an axe digs roots. The KNIFE (craft 3: a cutter, a branch and a cord) is an edge, and with it on you every cook and every craft takes three quarters of its time. No log before it made a knife, and every log that dug or prised did so with a cutter, so older logs replay as they did; 90: THE HIDE COMES OFF AT THE FIRE — a hare no longer leaves its hide on the hunt; every raw hare cooked leaves one on the ground at the hearth, where it rots in two days unless it lies on a tanning rack. A log that hunted hares under 89 replays to a lighter pack; 89: THE WORKS — five buildings that work what lies on their tile, every morning (workTheNight): the CHARCOAL PIT turns each wood left on it into two charcoal, a fuel of ten cooks the fire takes first; the DRYING RACK dries the fruit, berries, fish and hare left on it overnight, worth what they were raw and keeping a month; the TANNING RACK tans a hide left two nights beside a herb into leather; the FISH WEIR, built standing in a river, lands two fish on its tile; and the GARDEN PLOT, on a home tile, grows the fruit, plants or berries planted in it, picked as a gather that trains and is counted by FARM. And every HARE leaves a HIDE (moved to the fire in 90). A log that hunted a hare carries the hide, so it replays to a heavier pack; 88: THE END MOVES ONLY WHERE HUNGER PUSHES IT — a bite still pushes the meal clock by its full worth, but the day's end moves only by what that push carries hunger past it (hunger read no later than the end, so while the end comes first the two move together as before); while hunger is still short of the end, eating moves hunger alone. A log that ate before hunger reached the end replays to a shorter day; 87: FIREWOOD — a wood split with the axe makes four firewood (craft 1, five minutes), and the fire takes it before branches: a firewood burns for four cooks where a branch burns for two. No log before it split any, so older logs replay as they did; 86: THE BELT AND THE CARRYING POLE — a rope belt (craft 2) carries one of each stone head (cutter, piercer, crusher) at no weight; two baskets on a branch with a rope (craft 3) make the carrying pole, +10 room, which is worn as the basket is: baskets and poles are one kind now, the CARRIER, and you wear the roomiest. No log before them made either, so older logs replay as they did; 85: WHAT YOU WEAR ISN'T IN THE PACK — the best of each kind you carry (a tool, the basket, the shoes) weighs nothing toward the load; only spares and everything else do. A log that carried gear replays to cheaper steps and more room, so it replays to a different budget; 84: WOVEN SHOES — rope shoes (craft 2: two rope, two cord, an hour) are worn, as the basket is, and every step you take ON FOOT costs a tenth less, home included; the raft's steps keep their own price, and later shoes may ease one terrain more than another. No log before them made a pair, so every older log replays as it did — the number moves so an older game never opens a save that wears them; 83: THE YEAR BITES, AND HOME KEEPS — day 1 is early spring and the last three months of every year are winter (WINTER_FROM): berries, fruit and plants are gone, a spot gathered in winter tires a gather sooner and stays bare twice as long, and a hunt made in winter grows back twice as slowly. And the LARDER: a build on a home tile (build 2, wood and rock counted at your feet as the raft's are, an hour) where the food put down keeps twice as long. A log that reached winter replays to different spots and catches, so none of those replay; 82: THE GROUND HAS WEIGHT — a walk counts by what it walks on (WALK_WEIGHT): the side you cross weighs most, then the shore, the diamonds, the centre least, so half a straight crossing is paid at its two sides and half inside, a walk within a tile costs about half what it did, and a corner cut through a tile costs about four fifths of it where it was half. And a LEAP pays its own road (SPOT_LEAP): the tile it sets off from its way to the corner and over the rim, the tile it lands on the same, where it paid nothing of the first and the whole of the second. A log that moved replays to a different budget, so none of them replay; 81: HOME'S WALLS CRUMBLE FROM AFAR — every walled tile of the home board looks straight out from home's centre, through itself, to the last tile of the map on that line, and discovering that far tile fells every wall the home tile wears. A log that found one of those far tiles replays with home open there, so its later routes and reserves move; 80: THE AREAS ARE NUMBERED CLOCKWISE — 0 the centre, 1–3 the diamonds from the top (top, lower right, lower left), 4–9 the edges from the upper left (upper left, upper right, right, lower right, lower left, left), where the diamonds were 0–2, the centre 3 and the edges ran counter-clockwise from the right. A logged move's `spot` named the old numbers, so no log that picked an area replays; 79: WADING KEEPS TO THE SHORE, AND HOME IS SLEPT ON IN ITS MIDDLE — on foot in water you stand only on the edges whose side touches land, walking between them round the shore and never through the middle (a bridge joins its own edge to the rest, straight over); aboard the raft the whole tile is yours. Home's tile is slept on only from its centre area, so the way home and the reserve end there, a walk inside it short of the bed; a camp is slept on from any of its areas. A log that waded off the shore, walked across the water without a bridge, or slept on another area of home no longer replays, and every reserve near home moves; 78: YOU STAND ON AN AREA — a tile is ten areas (SPOT_C): six edges round its shore, three diamonds and a centre hex. A step over a side goes from that side's edge to the facing edge beyond; a leap goes from a centre to a centre, walking to the centre first; a move may end on any area of its target, or walk to another area of the tile you're on. A tile's minutes are its straight crossing, and every step pays each tile it crosses its share by the walks inside it (SPOT_WALK, SPOT_HOP): a straight run costs what it did, cutting a tile's corner from one edge to the next costs about half, and a walk pays its way out of the tile it sets off from where it used to pay the whole of the tile it ends on. A log that moved replays to a different budget, so none of them replay; 77: A SECOND OF A KIND IS CARRIED — a second tool of a kind, or a second basket, is no longer refused: of each kind you WEAR one, the best you carry, and only what you wear works, so a second basket adds no room and keeps nothing fresher; the rest are carried, weight and nothing else. A log that carried two baskets replays to a smaller pack, so none of them replay; 76: THE RAFT IS SLOW — every raft step, water to water, costs RAFT_STEP (2)× on top of depth and current, so a still river costs what flat ground does to walk and only the current beats it. A log that sailed replays to a different budget, so none of them replay; 75: DEEP WATER TAKES A WADER AND FLOATS THE RAFT — any board water, at any depth, is waded into from a bank and left only the way you came or over a bridge, as the shallows were, and the raft is raised on it and crosses it; each point of depth doubles a step on water (DEPTH_STEP), where it was the height base the travel skill eased. AND RIVERS RUN TO THE SEA — a raft step from one river tile to the next costs CURRENT_WITH (half) down the current and CURRENT_AGAINST (double) up it, the current running along the river to the nearest tile that touches the sea. A log that sailed a river or stood in water deeper than the shallows replays to a different budget, so none of them replay; 74: CRAFT LEVELS FASTER — a craft fills an edge every 5 crafts, where it took 20. A log that crafted replays to a higher craft and everything it unlocks; 73: THE RAFT IS A BUILD — making it trains build like any build and is written down as the first build, where it trained nothing and was a first of its own. A log that rafted replays to a higher build and a different lore, so none of them replay; 72: COOKING TAKES FROM THE GROUND — the pot and the fire's fuel come off the tile you stand on first, then off your back, as a craft's needs do, and the meals land on your back while they fit and still leave the way home, at your feet when they don't. A log that cooked on a pile, or cooked onto a full pack, replays to a different pack and pile; AND THE CLEARS COUNT AS ONE SCOUT — clear board and clear map scout the cheapest tile you could scout from where you stand first, priced, trained and written down as any scout is, and the rest comes free, where it all came free and wrote nothing. A log that cleared a board or the map replays to a shorter day and a higher scout and lore; 71: A FIGURE IS MET ONCE FOUND — the `figure` first waits until the figure's own tile is discovered, and is written after any action that leaves you beside one, a scout of it from beside included, where it was written on any step beside its tile, found or not. A log that stepped beside an unfound figure replays to that first later, so none of them replay; 70: A FIRST IS A VERB — the kinds are no longer firsts of their own (`gather:berries`, `craft:axe` and the rest): only the first time you do each verb, and the moments, are written down and train lore. Every log that took, made, ate, cooked, built, learned or taught more than one kind replays to a lower lore, so none of them replay; 69: THE FIRST EXHAUSTION — the first action that leaves no minutes left (timeLeft at zero) is a first of its own, `exhaustion`, and trains lore like any other. Every log that ran a day down replays to a higher lore, so none of them replay; 68: EVERY NIGHT TRAINS DREAM — each sleep is a practice of dream, six to an edge (PRACTICE_PER), so a week of nights fills one. Every log that slept replays to a higher dream, so none of them replay; 67: A FIRST TRAINS LORE — the first time you do a thing (a verb, a kind of thing, a moment) is written down in `noted`, and each one counts toward lore as one practice does toward its skill. Every log replays to a higher lore, so none of them replay; 66: WHAT A CRAFT MAKES LANDS AT YOUR FEET WHEN IT WON'T FIT — each unit made goes on your back while it fits and still leaves the way home at that load, and onto the tile you stand on when it doesn't, so a craft is never refused for room; its needs come off the ground first with no exceptions (64's swap of your own units for the ground's is gone). A log that crafted onto a full pack from a pile replays to a different pack and pile; 65: THE LAND RUNS ROUND THE GLOBE — a board's height blends with the board across each of its sides, and over a torn river that is now the globe's real neighbour, weighed as if it lay in the empty cell beyond, where the blend used to stop at the rim and leave the board's own base raw. Every rim board's land is a different one, so no old log replays; 64:A CRAFT WORKS WHAT LIES AT YOUR FEET — a recipe's needs come off the ground underfoot first and then off your back, as the raft's and the bridge's bills already did (the tool an upgrade replaces is still the one you hold). What it makes lands on your back, so a craft fed from the ground must fit the pack and prices the way home at the heavier load — and where it wouldn't, your own units go in place of the ground's, so the ground only ever helps. A log that crafted while standing on a pile of its own materials replays to a different pack and pile; 63: TWELVE IS KEPT — below MASTERY (12) a skill is a pool that edges move out of: a lesson now takes its edge FROM the teacher, who drains and can fall below their nature until taught back up, and teaching still costs you yours. At 12 or above nothing drains — a master teaches without losing, and so do you. Every log that learned from a figure below 12 replays against a teacher who ran lower, and every log that taught from 12 or above replays to a fuller shape, so none of them replay; 62: THE MASTERS SIT ON THE PENTAGONS — the twelve one-skill masters are dealt over the twelve pentagon boards instead of twelve boards drawn from all of them, so every log that learned from a figure replays against a different teacher; 61: THE STONE HEADS — the spear point is gone: a shard knaps into a cutter, a PIERCER or a CRUSHER (craft 2), and a head on a branch with a cord is a tool (craft 3) — the cutter an axe, the piercer a spear, the crusher the new HAMMER, which nothing takes yet. Every log that made a spear point replays to a refused craft, so none of them replay; 60: BRANCHES, AND THE LEVELS CLIMB IN STEPS — the forest floor yields `branches`, picked up by hand. The fire burns them (FUEL: a branch lasts FUEL_COOKS cooks, where a wood lasted ten), they are the tools' hafts — the axe, the snare and the spear take a branch where they took a small or a big stick, and both sticks are gone — the raft takes branches instead of wood, and the felled wall's kit leaves branches where it left wood. The recipes' levels climb: 1 turns raw matter into material (cord, shards), 2 works one material into a thing (cutter, spear point, rope, basket, net), 3 puts parts together (axe, snare, spear), 6 is the fine tier. Every log that cooked, crafted or rafted replays to a different pack, so none of them replay; 59: A SPOT TIRES AS YOU WORK IT — everything you GATHER (forage, wood, rock, metal) trades its regrow clock for a COUNT per tile and resource: your gather level is how many gathers a spot gives before it goes bare, then it is bare a day and every further gather doubles that (2, 4, 8… days, by the calendar), and each full day it sits back and untouched undoes one gather. Hunts keep their clocks. Plants no longer come back within the day, and rock and metal come back in one where they took half a year and a year, so a log that went back to a spot sooner than its count allows no longer replays; 58: THE WORLD IS THE KEY AND THE ANGLE — one world key, worldKeyFor(pubkey, angle), derives everything: the continents came from the pubkey alone (the same land at every angle) and the world key was rolled at random (the same angle never the same world twice). The board bases now come from the world key, and the pubkey no longer inscribes anything, so every world's land is a different one and no old log replays; 57: A WOOD BURNS FOR TEN COOKS — the fire takes COOK_WOOD off your back only when the last wood's WOOD_COOKS cooks are spent (`fuel`, log-derived and snapshotted, carried across days and hearths), where every cook used to burn one. Every log that cooked twice replays to a heavier pack, so no such log replays; 56: MATERIALS ARE WORKED BEFORE THEY ARE USED — a rock is a lump: broken, it is three SHARDS (`makes`: a recipe can yield more than one), a shard knapped to an edge is the CUTTER, a tool you hold, and knapped to a tip the SPEAR POINT. Wood is shaped with a tool on your back (`with`, held and not spent): a SMALL STICK with the cutter, two with the axe (`makes` by the tool held), a BIG STICK with the axe. The tools are made of the worked parts — the axe a cutter hafted on a small stick with cord, the snare a small stick and cord, the spear a point on a big stick with cord — and the fine tiers refuse without an edge held. Roots and oysters are forage that asks for the cutter itself, dug and prised rather than picked. Every log that made an axe, a snare or a spear replays to a different pack, so none of them replay; 55: CORD IS THE FIRST THING YOU MAKE — plants twist into `cord` (craft 1) and cord into `rope` (craft 2, nothing takes it yet), and every recipe that bound anything now asks for cord: the net and the basket are cord alone, the snare, axe and spear take one each, and the fine tiers with them. AND DEBRIS IS GONE — the one material with rules of its own, that no biome grew and that had to be HAULED to the water and left lying there, is no longer an item. The raft and the bridge are ordinary bills paid off your back (RAFT_NEEDS, BRIDGE_NEEDS), the bridge costs BRIDGE_MIN minutes like any other work, and a felled wall leaves a starting kit instead of a load: WALL_DROP, some of every material, enough to make your first things and no more. AND A TILE HOLDS MANY KINDS — the one-kind-per-cell pile is a map of kind → units, so a `take` names which kind it lifts (a bare one, as every older log wrote, takes the first the cell holds). Every log that crafted, rafted, bridged or cleared a board replays to a different pack, so none of them replay; 54: THE POT — a cook takes a POT (`pot`: raw kind → units) instead of one `item`: as many different ingredients as your cook level, up to COOK_SERVINGS of each over the skewers, and COOK_WOOD wood burnt with every cook. A meal takes one of each kind, so more of a thing makes more meals; a meal of several kinds is a DISH, a kind named by its own recipe, and the right mix is a COMBO worth more and keeping longer. The minutes are in the variety (COOK_KIND_MIN a further kind, COOK_SERVING_MIN a further serving). Every logged cook named an `item` and burnt nothing, so no log that cooked replays; 53: A TORN RIVER KEEPS ONE BANK — a river whose two boards lie apart on the flat map has its tiles on the bank nearer home (dealt first on a tie) and none on the other, whose border faces the void like a wall; no river is doubled any more, so the rim's water and every scout of it replay differently; 52: THE DAY IS THE WHOLE DAY — discovery is no longer capped at the waking window: the budget runs to FREE_CAP (24h), and so does what a meal can stretch a day to. Sleep stops being a ceiling and becomes a marker like the meal: BED IS DUE WAKE_CAP (16h) after waking, its own pin on the dial, and every affordability check prices against the nearest of budget, meal and bed. A mapped world wakes on 1440, not 960, and eats into a taller window, so old logs replay to different budgets; 51: THE WORLD IS A GLOBE LAID FLAT — seventy-two boards close into a sphere (60 hexagons and the 12 pentagons a hex grid must pay to close), cut along its rivers by the angle and laid on the parent lattice: an irregular rim instead of the radius-4 hexagon, home's pentagon across the gate, and a pentagon board is a hex board with one wedge lifted out — 51 tiles, five rivers, a bite of void you walk round. Every board edge has its river, the rim's included: a torn river's tiles exist on each bank as dead-end water, nothing beyond. The world's shape is a different one, so no old log replays; 50: A BITE IS A MINUTE — EAT_MIN goes 2 → 1, the baseline sitting for every raw food and every cooked kind alike: taking something off your back and eating it is a moment, not an errand, and at two minutes a 3-minute herb bought almost nothing. It is a FLOOR, not a flat price — a rich recipe may name a longer sitting of its own later. Every logged eat replays to a different budget and pushes the meal clock from a different minute; 49: THE DOOR OPENS UNDER YOUR FEET — a gated board no longer opens the instant its last tile is found. It opens when the board is CLEAR *and* you are STANDING ON THE DOORSTEP, the gate's own tile: knowing the way out and taking it are two different things, and the second one costs the walk across the board. Every old log that cleared a board from anywhere but the door replays with that gate still shut and the first step out through it refused, so no log that ever left home replays; the wall's debris lands on a different minute too, which moves every haul that followed it; 48: COOKED FOOD HAS A NAME — the one generic `meal` is gone and every food cooks into a KIND OF ITS OWN (`cooked fish`, `cooked berries`), worth COOK_MULT× its raw and wearing the raw's own face in capitals, so a 45-minute cooked hare and a 12-minute cooked kelp can finally be told apart in the pack. A meal's worth and its keeping are the kind's now, not the instance's, and it KEEPS TWICE ITS RAW'S SHELF and never under MEAL_SHELF_MIN (48h), so every old log that cooked replays to a differently named meal on a different spoilage clock; 47: A MEAL IS WORTH ITS OWN TIME — eating no longer RESTARTS the meal clock at a flat HUNGER_MAX; it PUSHES it on by the food's own nourishment (raw, never the ration-clipped eatBoost — a clipped push would strand you hungry with food on your back). Waking still sets the clock HUNGER_MAX out, so a foodless day is three hours as before, but a 3-minute herb now buys three minutes where it used to buy three hours, and a cooked hare buys forty-five. Every logged eat replays to a different meal clock, so any day that ate runs to a different length and no old log replays; 46: YOU START AT ONE — every skill of the PLAYER'S begins at level 1, whatever the key says, and THE CRUDE TIER COMES DOWN TO 1 WITH IT: a recipe's level is its own, not a rule about its tier, so bare hands can weave a basket or lash an axe on day one and only the fine tier still asks for 6. Nature is how gifted you are towards a skill, not what you are handed: it no longer pre-fills the edges of your first levels (baseLevel is gone, and with it the half-of-nature start), so every gate, cost, lesson and reserve prices against a lower start and no old log replays. The figures are untouched — they still sit AT their nature; 45: REST AND RESUME IS GONE — a day ends at a resting place (home or a camp) and the next starts there; the day-ender that woke you where you stood is scrapped, so any log that used it no longer replays; 44: ONE OF A KIND — you carry one tool of a kind: a fine tier is an UPGRADE that consumes the crude one (it sits in the recipe's needs), and crafting a second tool of a kind you already carry is refused, so a log that crafted a fine tool outright, or stacked two nets, no longer replays; 43: FORAGE & HUNT — every biome yields a SET (fruit, roots, berries, nuts, oysters, crabs, kelp and herbs join plants and eggs), a tile is a node for each of them on its own draw, and the regrow clock is per tile AND resource; fish, hare and eel are HUNTED with a tool of the kind on your back (net, snare, spear — the `hunt` action, which trains hunt); TOOLS NO LONGER WEAR — the axe's `uses` is gone and tools come in tiers by craft level, the fine tier lighter and quicker (`speed`); `gather` names its item (a bare one takes the first forage the tile has ready). Any old log that gathered replays to a different pack, a netted fish was a gather and is a hunt, and an axe that broke no longer does; 42: PLAYER ENERGY — the body joins the clock. SLEEP: at least SLEEP_MIN (8h) a day, so the waking window caps at WAKE_CAP (16h) instead of midnight — the budget and a meal's stretch both stop there. HUNGER: no more than HUNGER_MAX (3h) between meals — every affordability check prices against the lesser of the budget and the minutes until the next meal is due (timeLeft), so the reserve lands you at a rest spot before you'd go hungry; eating restarts the clock (and is reserve-guarded now, never refused for a small bite), and so does waking. A long day without food ends at three hours, so any old log that ran past that replays to a shorter day, and a fully-mapped world's day is 960, not 1440; 41: AN EDGE COSTS AN HOUR — a lesson's base goes 6 → 60 minutes (LESSON_COST; the +2/level drag stands, so level 15 is 90), and teaching, priced at the same base, goes with it. Every logged learn or teach replays to a different budget, and the reserve refuses lessons it used to allow; 40: THE WHEEL IS A COMPASS — heal and dream swap seats in STAT_NAMES so every skill faces its opposite across the wheel (scout↔dream, travel↔lore, gather↔heal). The order is not cosmetic: statsOf slices the 64 nibbles BY INDEX, so every key — the player's and every figure's — reads a different heal and dream than it used to, and the twelve master boards are dealt in the same order, so the board that mastered one now masters the other. Any log that learned or taught either skill replays against a different teacher; 39: YOU ARE THE MAKER — crafting stops being a commission bought from a biome-native figure and becomes a verb you perform ANYWHERE, home included: your own `craft` level against the recipe's, your own minutes, and it TRAINS craft like every other verb, so a log that walked to a specialist replays to a different pack and different skills. A recipe MAY still name a `site` biome it needs underfoot, but no crude one does — hand-work isn't pinned to terrain, and later making moves onto structures anyway; AND NOBODY STARTS AT ZERO — baseLevel floors at 1, so every skill exists for you from day one and old logs replay against different gates and costs; AND THE FIGURES' BAND — an NPC's nature is clamped to NPC_MIN..NPC_MAX (2..12), the place bonus lifts only to PLACE_CAP (11) so home ground alone never makes a master and they now sit AT it rather than half of it, so the learning ceiling moves 7 → 12 and every old lesson replays against a different teacher; twelve boards per world are drawn from the world key as guaranteed MASTERS, one per skill, so no world is a dead end in anything; and teaching now carries a figure ABOVE their nature to SKILL_CAP, which it never could before; AND A BOARD CENTRE IS NEVER WATER — isShallow was the one place that didn't exempt the centre, so a centre whose derived biome came up water (31% of them; 78% of games had at least one, some worlds nearly all 60) became a JETTY: navWater made stepsFrom refuse every exit but the way you came, and canMove priced the arrival with the wade-out reserve instead of landBack, so the figure standing there read as unreachable from any distance while every tile around them routed fine. Routes through and onto those centres now exist, so any old log near one replays differently; AND A CAMP NEEDS ONLY LAND — build's "real land underfoot" check read gatherResAt, which silently demanded a forage NODE as well, so camps that were impossible on ordinary ground now go up and the reserve eases earlier; 38: THE LEAP RETURNS, DRY-FOOTED — the diagonal power move is back on over dry land only (no water as footing, flanker or landing, so a river still can't be forded), and known-ground routes, reach and the reserve all shorten, so an old log's moves replay to different budgets; AND THE RAFT TAKES TIME — building it charges RAFT_MIN (30m, reserve-guarded; it was instant), so a log that rafted out replays to a shorter day; 37: FOOD IS TIME — eat (2m) turns a food's nourishment into extra waking minutes today (+60/day cap, midnight ceiling), cook (10m, at a hearth = any resting place) triples it into a meal; both consume dated instances, so any log that carried food replays to different budgets; 36: FISHING TAKES TACKLE — water yields fish only to a NET on your back, so a log that fished bare-handed no longer replays; 35: THE SHALLOWS ARE WATER YOU CAN STAND IN — board water at elevation 0 reads exactly like a river now (wade in from a bank, leave only that way or by bridge, build a boat there) and a raft crosses it, so reach, routes and the reserve all move; 33: THE HAUL — the felled wall leaves a pile of DEBRIS on the doorstep, and raft/bridge are paid for in loads of it dropped on the water (they were free), so an old log's crossing no longer replays; 32: SCOUTING PRICED IN STEPS — 1× home and its river ring, 2× the first shore, 3× beyond, so old days replay with different budgets (31 was a gentler ramp); 30: RIVERS — every seam is water: no river→river step, and leaving one is only back the way you came or over a BRIDGE, so old routes replay differently; 29: DROPS PERSIST — every tile is a storage cell keyed by GLOBAL coord, so an old save's home-local stash keys would read as the wrong tiles; 28: metal nodes 0.09→0.3 — the node layout shifts, so old gathers replay differently; and RULES 27's shape-is-the-level ladder) — bump on ANY change that alters what an old
// log replays to (costs, movement, gating); an older save is salvaged on boot,
// kept up to the first thing the new rules refuse (salvageProgressive)

// ── practice: learning by DOING ────────────────────────
// Every action of a kind counts toward the skill it exercises (a step trains
// travel, a scout trains scout). PRACTICE_BASE actions fill one EDGE of the
// skill's shape (fractions carry), the same edges a lesson fills — and a
// level L takes L edges, so the early levels come quick and the last take an
// age.
export const PRACTICE_BASE = 20
export const PRACTICE_SKILL = { move: "travel", scout: "scout", gather: "gather", hunt: "hunt", craft: "craft", build: "build", cook: "cook", first: "lore", sleep: "dream", farm: "farm" } // action kind → the skill it trains (`first`: every first time — see `noted`; `sleep`: every night).
// …and the kinds that take fewer than PRACTICE_BASE to an edge: a night's sleep
// is once a day where a scout is many, so dream fills an edge a WEEK of nights
export const PRACTICE_PER = { sleep: 6, craft: 5 } // …and a craft is slow work where a scout is quick: craft fills an edge every 5
// Moves only count on NOVEL ground — the first wear of a tile (RULES 26): exploration
// teaches; the commute doesn't. Scout/gather/build are inherently fresh work.

// ── elevation pricing ──────────────────────────────────
// Height works the legs EXPONENTIALLY: sea level (4) walks at 1×, each point
// above multiplies a step by the elevation base — the raw peak (15) is a
// ~27× wall you cannot simply stroll up. Trained legs flatten the curve:
// TRAVEL (the doing-grown skill) eases the base toward ELEV_STEP_FIT at 15,
// where the same peak costs ~2.9×. Beef up first, then climb.
export const ELEV_STEP = 1.35 // per elevation point above 4, untrained
export const ELEV_STEP_FIT = 1.1 // per point at travel 15
// …and depth works the other way: each point below the water's own 0 doubles a
// step on it. A raft's pole reaches the bottom of the shallows; past them
// you're paddling by hand. Training doesn't ease it — a better boat will.
export const DEPTH_STEP = 2
// THE RAFT IS SLOW: every step it takes, water to water, costs RAFT_STEP×,
// so it is a predictable road and never a comfortable one — a better boat is
// the way past it.
export const RAFT_STEP = 2
// RIVERS RUN TO THE SEA: a raft step from one river tile to the next costs
// CURRENT_WITH of its price down the current, CURRENT_AGAINST up it.
export const CURRENT_WITH = 0.5
export const CURRENT_AGAINST = 2
// THE TILE'S INSIDE (RULES 78), on the icon creator's lattice — eight rows of
// triangles from a tile's middle to each side. Its TEN AREAS are where you
// stand: the outer two rows are the SHORE, cut by the spokes to its corners
// into six EDGES, one per side; the inner two are the CENTRE hex; and the
// ring between is split by the cube's Y into three DIAMONDS, each behind two
// edges. A step over a side goes from that side's edge to the facing edge of
// the tile beyond; a LEAP goes from a tile's centre to the centre of the
// diagonal one; a day starts in the centre. Inside a tile you walk between
// areas that touch — an edge to the next round the shore, an edge to its
// diamond, diamond to diamond, a diamond to the centre — and the way from any
// area to any other is the cheapest such walk (SPOT_WALK, weighed by the
// ground it crosses — see WALK_WEIGHT), one table for every tile. A tile's
// minutes are its STRAIGHT CROSSING — over a side in,
// across, over the opposite side out — and every step pays each tile it
// crosses its own share of them.
// THE NUMBERS, clockwise on the pointy tile you play on: 0 is the centre; 1–3
// the diamonds — 1 the top, 2 the lower right, 3 the lower left; 4–9 the edges
// from the upper left round — 4 upper left, 5 upper right, 6 right, 7 lower
// right, 8 lower left, 9 left — so diamond n stands behind edges 2n+2 and 2n+3
export const SPOT_C = 0 // the centre hex
export const SPOT_E = 4 // …and from here the edges
export const SPOTS = 10
// side d's edge (d a DIRS index — counter-clockwise from the right), and back
export const edgeOf = d => SPOT_E + ((8 - d) % 6)
export const sideOf = s => (12 - s) % 6
// the diamond behind side d — the cube's top, right and left faces
export const diamondOf = d => Math.floor((edgeOf(d) - 2) / 2)
// an area's middle, as an offset in axial units (a side's neighbour is 1
// away): an edge's is 7/16 of the way to the neighbour beyond it — mid-shore,
// a row in from the side — a diamond's an eighth of the way to its diagonal
// (three eighths of the way to its corner), the centre's 0
const spotOffset = s => {
  if (s === SPOT_C) return [0, 0]
  if (s >= SPOT_E) return [(DIRS[sideOf(s)].q * 7) / 16, (DIRS[sideOf(s)].r * 7) / 16]
  const a = DIRS[sideOf(2 * s + 2)]
  const b = DIRS[sideOf(2 * s + 3)]
  return [(a.q + b.q) / 8, (a.r + b.r) / 8]
}
// …and where an area's middle sits, as a fractional axial point
export const spotAt = (g, s) => {
  if (s == null) return g
  const o = spotOffset(s)
  return [g[0] + o[0], g[1] + o[1]]
}
// THE TRIANGLES — where a thing is PINNED inside its tile, the lattice's own
// cells: a tile and a number, 0–383. The tile is six WEDGES, one under each
// side, numbered clockwise from the upper left in the edges' order (wedge k
// under edge SPOT_E + k); each wedge is LATTICE rows out from the middle, row
// r holding 2r + 1 triangles counted clockwise — alternately pointing in (to
// the middle) and out — so a triangle is wedge × 64 + row² + its place in the
// row, and the six round the middle point are 0, 64, 128, 192, 256 and 320.
// The areas are made of them: rows 0–1 the centre, 2–5 the diamond (wedges
// 2n−2 and 2n−1 are diamond n), 6–7 the wedge's own edge.
export const LATTICE = 8 // rows of triangles from a tile's middle to each side
export const TRIS = 6 * LATTICE * LATTICE
// wedge k's middle, and its two corners in clockwise order — as axial offsets
const wedgeOf = k => {
  const d = sideOf(SPOT_E + k)
  const a = DIRS[(d + 1) % 6]
  const m = DIRS[d]
  const b = DIRS[(d + 5) % 6]
  return { A: [(m.q + a.q) / 3, (m.r + a.r) / 3], B: [(m.q + b.q) / 3, (m.r + b.r) / 3] }
}
const WEDGES = Array.from({ length: 6 }, (_, k) => wedgeOf(k))
// a lattice point of a wedge: x rows out, y along the row (0 ≤ y ≤ x ≤ LATTICE)
const wedgePoint = (w, x, y) => [(x * w.A[0] + y * (w.B[0] - w.A[0])) / LATTICE, (x * w.A[1] + y * (w.B[1] - w.A[1])) / LATTICE]
// a triangle's wedge, row and place in the row
export const triParts = t => {
  const k = Math.floor(t / (LATTICE * LATTICE))
  const n = t - k * LATTICE * LATTICE
  const row = Math.floor(Math.sqrt(n))
  return { wedge: k, row, i: n - row * row }
}
// the area a triangle lies in (see SPOT_C)
export const triArea = t => {
  const { wedge, row } = triParts(t)
  if (row < 2) return SPOT_C
  if (row >= LATTICE - 2) return SPOT_E + wedge
  return Math.floor(wedge / 2) + 1
}
// a triangle's three corners, as axial offsets from its tile's middle
export const triCorners = t => {
  const { wedge, row, i } = triParts(t)
  const w = WEDGES[wedge]
  const j = i >> 1
  const pts = i % 2 === 0 ? [[row + 1, j], [row + 1, j + 1], [row, j]] : [[row, j], [row, j + 1], [row + 1, j + 1]]
  return pts.map(([x, y]) => wedgePoint(w, x, y))
}
// …its middle (the centroid), as a fractional axial point on tile g
export const triAt = (g, t) => {
  const [p, q, r] = triCorners(t)
  return [g[0] + (p[0] + q[0] + r[0]) / 3, g[1] + (p[1] + q[1] + r[1]) / 3]
}
// …and the other way: the tile and triangle a fractional axial point falls in
export const triOf = p => {
  const g = Hex.round(p[0], p[1])
  const v = [p[0] - g[0], p[1] - g[1]]
  // in each wedge's own terms (x rows out, y along); the wedge it lies in
  // has 0 ≤ y ≤ x — the one it fits best, on a line between two
  let best = null
  for (let k = 0; k < 6; k++) {
    const { A, B } = WEDGES[k]
    const e = [B[0] - A[0], B[1] - A[1]]
    const det = A[0] * e[1] - A[1] * e[0]
    const x = (LATTICE * (v[0] * e[1] - v[1] * e[0])) / det
    const y = (LATTICE * (A[0] * v[1] - A[1] * v[0])) / det
    const fit = Math.min(y, x - y)
    if (!best || fit > best.fit) best = { k, x, y, fit }
  }
  const x = Math.max(0, Math.min(LATTICE - 1e-9, best.x))
  const y = Math.max(0, Math.min(x, best.y))
  const row = Math.floor(x)
  const j = Math.min(row, Math.floor(y))
  const inward = x - row >= y - j || j === row // past the row's last in-pointing one there is none out
  const i = inward ? 2 * j : 2 * j + 1
  return [g, best.k * LATTICE * LATTICE + row * row + i]
}
// …each AREA's triangles, and its MIDDLE one (the nearest its middle): where a
// thing put down on an area with no triangle of its own named lies (RULES 97)
export const AREA_TRIS = Array.from({ length: SPOTS }, (_, a) => Array.from({ length: TRIS }, (_, t) => t).filter(t => triArea(t) === a))
export const AREA_MID = AREA_TRIS.map((ts, a) => {
  const m = spotAt([0, 0], a)
  const d = t => {
    const c = triAt([0, 0], t)
    return (c[0] - m[0]) ** 2 + (c[0] - m[0]) * (c[1] - m[1]) + (c[1] - m[1]) ** 2
  }
  return ts.reduce((x, y) => (d(y) < d(x) ? y : x))
})
// …and THE LATTICE'S CORNERS, where you may stand as well as on a triangle:
// a corner's key (its offset from the tile's middle, in 3·LATTICE-ths of an
// axial unit) → the triangles that meet there
export const cornerKey = ([q, r]) => `${Math.round(q * 3 * LATTICE)},${Math.round(r * 3 * LATTICE)}`
export const CORNER_TRIS = (() => {
  const m = new Map()
  for (let t = 0; t < TRIS; t++)
    for (const c of triCorners(t)) {
      const k = cornerKey(c)
      if (!m.has(k)) m.set(k, [])
      m.get(k).push(t)
    }
  return m
})()
// A BUILDING'S SHAPE (RULES 98): the lattice triangles it stands on, as they
// lie round a tile's middle — the first is its ANCHOR, the triangle it is set
// down by. It lands wherever the same shape fits inside one tile, never turned.
export const SHAPE_TRIS = {
  "cooking fire": [0], // one triangle
  "drying rack": [0, 2], // a diamond
  "tanning rack": [0, 2],
  "charcoal pit": [1, 2, 3], // three in a row
  larder: [0, 1, 2, 3], // a triangle twice the size
  "garden plot": [0, 64, 128, 192, 256, 320], // a small hex
  "fish weir": [4, 5, 6, 7] // four in a strip
}
// …the triangles building `what` covers set down by triangle `anchor`, or null
// where the shape won't fit inside the tile
export const footprintOf = (what, anchor) => {
  const sh = SHAPE_TRIS[what]
  if (!sh || !Number.isInteger(anchor) || anchor < 0 || anchor >= TRIS) return null
  const a0 = triAt([0, 0], sh[0])
  const c = triAt([0, 0], anchor)
  const out = []
  for (const t of sh) {
    const o = triAt([0, 0], t)
    const p = [c[0] + o[0] - a0[0], c[1] + o[1] - a0[1]]
    const [g, u] = triOf(p)
    const m = triAt(g, u)
    if (g[0] !== 0 || g[1] !== 0 || Math.abs(m[0] - p[0]) + Math.abs(m[1] - p[1]) > 1e-6) return null
    out.push(u)
  }
  return out
}
// …and THE PLACEMENT A HAND HOLDS over triangle `tri` (its tile's own): of the
// ways the shape covers that triangle, the one whose middle is nearest
// `point` (an offset from the tile's middle; the triangle's own by default) —
// its anchor, or null where none fits the tile
export const placeAround = (what, tri, point = null) => {
  const sh = SHAPE_TRIS[what]
  if (!sh || !Number.isInteger(tri) || tri < 0 || tri >= TRIS) return null
  const c = triAt([0, 0], tri)
  const want = point || c
  const a0 = triAt([0, 0], sh[0])
  let best = null
  for (const t of sh) {
    const o = triAt([0, 0], t)
    const [g, a] = triOf([c[0] - o[0] + a0[0], c[1] - o[1] + a0[1]])
    if (g[0] !== 0 || g[1] !== 0) continue
    const fp = footprintOf(what, a)
    if (!fp || !fp.includes(tri)) continue
    const m = fp.map(u => triAt([0, 0], u)).reduce((p, q) => [p[0] + q[0] / fp.length, p[1] + q[1] / fp.length], [0, 0])
    const d = (m[0] - want[0]) ** 2 + (m[0] - want[0]) * (m[1] - want[1]) + (m[1] - want[1]) ** 2
    if (!best || d < best.d) best = { a, d }
  }
  return best ? best.a : null
}
// THE BED (RULES 100): home's middle tile has one for good, on the two of the
// six triangles round the tile's middle that sit lowest on the screen — a
// small diamond just below the middle. Nothing is built over it.
export const BED_AT = [0, 0]
export const bedTris = o => {
  const y = t => {
    const c = triAt([0, 0], t)
    return o.f[2] * c[0] + o.f[3] * c[1]
  }
  return [0, 64, 128, 192, 256, 320].sort((a, b) => y(b) - y(a)).slice(0, 2).sort((a, b) => a - b)
}
// …and every anchor building `what` fits by, nearest the tile's middle first —
// where a build that names none (the logs before RULES 98) goes
const ANCHORS = Object.fromEntries(
  Object.keys(SHAPE_TRIS).map(what => {
    const far = t => {
      const fp = footprintOf(what, t)
      const c = fp.map(u => triAt([0, 0], u)).reduce((a, b) => [a[0] + b[0] / fp.length, a[1] + b[1] / fp.length], [0, 0])
      return c[0] * c[0] + c[0] * c[1] + c[1] * c[1]
    }
    const ok = Array.from({ length: TRIS }, (_, t) => t).filter(t => footprintOf(what, t))
    return [what, ok.sort((a, b) => far(a) - far(b) || a - b)]
  })
)
// WHAT THE GROUND WEIGHS (RULES 82): a walk's length counts by what it walks
// on. The SIDE you cross — where one tile's height meets the next — weighs
// the most; inside a tile the SHORE (the edges) weighs more than the
// DIAMONDS, and the CENTRE least. So half a straight crossing is paid at its
// two sides and half inside, moving about within a tile is cheap, and ducking
// into a neighbour to turn a corner pays two sides — worth it only onto much
// cheaper ground.
export const WALK_WEIGHT = { side: 12, edge: 2, diamond: 1.5, centre: 1 }
const weightOf = s => (s === SPOT_C ? WALK_WEIGHT.centre : s >= SPOT_E ? WALK_WEIGHT.edge : WALK_WEIGHT.diamond)
// THE WALKS: SPOT_WALK[a][b] is the cheapest walk inside a tile from area a
// to area b, SPOT_HOP what stepping over a side, facing edge to facing edge,
// takes of EACH tile, and SPOT_LEAP what a leap takes of each tile it sets
// off from and lands on — all as shares of a tile's straight crossing,
// measured between the areas' middles and weighed by WALK_WEIGHT
const SPOT_TABLE = (() => {
  const len = (q, r) => Math.hypot(Math.sqrt(3) * q + (Math.sqrt(3) / 2) * r, 1.5 * r)
  const W = Array.from({ length: SPOTS }, (_, i) => Array.from({ length: SPOTS }, (_, j) => (i === j ? 0 : Infinity)))
  const link = (i, j) => {
    const a = spotOffset(i)
    const b = spotOffset(j)
    W[i][j] = W[j][i] = (len(a[0] - b[0], a[1] - b[1]) * (weightOf(i) + weightOf(j))) / 2 // half on each area's ground
  }
  for (let d = 0; d < 6; d++) link(edgeOf(d), edgeOf((d + 1) % 6)), link(edgeOf(d), diamondOf(d))
  for (let k = 1; k <= 3; k++) link(k, (k % 3) + 1), link(k, SPOT_C)
  for (let k = 0; k < SPOTS; k++)
    for (let i = 0; i < SPOTS; i++) for (let j = 0; j < SPOTS; j++) W[i][j] = Math.min(W[i][j], W[i][k] + W[k][j])
  const hop = len(DIRS[0].q / 8, DIRS[0].r / 8) * WALK_WEIGHT.side // the two facing edges' middles, a row either side of the side
  const straight = W[edgeOf(0)][edgeOf(3)] + hop
  // a LEAP's own road through each of its two tiles: the middle to a corner
  // (a corner is a tile's radius out, 1 here) — a quarter of it in the centre
  // hex, half between the diamonds, a quarter on the shore — and over the
  // tile's rim there, a side's own share, as a step pays
  const corner = (WALK_WEIGHT.centre + 2 * WALK_WEIGHT.diamond + WALK_WEIGHT.edge) / 4
  return { walk: W.map(row => row.map(x => x / straight)), hop: hop / 2 / straight, leap: corner / straight + hop / 2 / straight }
})()
export const SPOT_WALK = SPOT_TABLE.walk
export const SPOT_HOP = SPOT_TABLE.hop
export const SPOT_LEAP = SPOT_TABLE.leap

const key = Hex.key
// a tile as ONE NUMBER, for the hot lookups (the sweeps' maps): no string to build
const tileNum = g => (g[0] + 32768) * 65536 + (g[1] + 32768)
const eq = Hex.equals

// ── tile types ───────────────────────────────────────
// Every hex can carry a stored type (sparse: the ground's types[globalKey] —
// ONE map per depth); absent = the derived terrain on a board, `river` between
// boards. A type's properties are cost MULTIPLIERS on the level base — the
// hook for pricing tile kinds (terrain, specials) differently. A river step
// costs 1 minute.
export const TILE_TYPES = {
  plain: { move: 1, scout: 1 },
  river: { move: 0.5, scout: 1 }, // step onto a river tile = 1 at depth 2
  // the derived biomes, PRICED (2026-07-06 — multipliers capped at 2×:
  // variance reads as flavour at 2×, as punishment beyond). Water takes a
  // wader from its bank at any depth, and its depth prices every step on it
  // (DEPTH_STEP).
  water: { move: 1, scout: 1 },
  beach: { move: 1, scout: 1 }, // easy ground, the water's edge
  marsh: { move: 2, scout: 1 }, // fertile but slow
  forest: { move: 1.5, scout: 1 }, // the timber belt
  mountain: { move: 2, scout: 2 }, // slow, hard to survey
  cliff: { move: 2, scout: 2 }, // the sheer faces
  peak: { move: 2, scout: 2 } // the deep grind (metal, later)
}

// ── terrain tunables (graduated from world.html 2026-07-06) ─────────
export const DETAIL = 0.4 // how hard the per-board subkeys tweak the base field
export const WATER_LEVEL = 4 // water below this, on the smoothed field
export const TARN_FLOOR = 9 // highland basins hold water only above this neighbourhood
export const TARN_DEPTH = 3 // …when carved at least this far below it
export const CLIFF_DROP = 5 // a mountain over a drop this sharp is a cliff
export const PEAK_NIBBLE = 15 // a peak is the subkey's own f on mountain ground

// Centre-out ring spiral: ring k starts at the "up" tile (0,−k) and walks
// clockwise — consecutive nibbles are (near-)adjacent tiles, so the key
// reads as a spiral inscription outward from home.
const SPIRAL_STEP = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]
export function spiralOrder(R = RINGS) {
  const out = [[0, 0]]
  for (let k = 1; k <= R; k++) {
    let q = 0
    let r = -k
    for (const [dq, dr] of SPIRAL_STEP) {
      for (let j = 0; j < k; j++) {
        out.push([q, r])
        q += dq
        r += dr
      }
    }
  }
  return out
}

// Reading order: rows top to bottom, left to right within a row (pointy-top:
// a row = constant r, left-to-right = ascending q) — the key reads like text.
export function readingOrder(R = RINGS) {
  const out = []
  for (let r = -R; r <= R; r++) {
    for (let q = Math.max(-R, -r - R); q <= Math.min(R, R - r); q++) out.push([q, r])
  }
  return out
}

// ── stats (any key → how good its bearer is at things) ──────────────
// One rule reads EVERY key the same way — the player's npub and each NPC's
// derived pubkey alike: 64 nibbles → 12 skills, each the rounded average of
// its contiguous 5–6-nibble slice (0..15).
// TWELVE skills — the 8 place-skills (biome-bound) plus 4 with no home land
// (hunt, cook, heal, dream). The 12 skills ARE the
// year's 12 CONSTELLATIONS: each 30-day month one rides the sky and its skill is
// IN SEASON. Order = the wheel's order; index = the month it rules.
// WHEEL ORDER — clockwise from the top (matches the skill wheel + the 12
// constellations). The pillars are contiguous ARCS, 4 each: TIME straddles the top
// (farm·trade·scout·travel), SPACE the right (gather·craft·hunt·cook), MIND the left
// (dream·lore·heal·build). scout sits at 12 o'clock. See DESIGN, *Skills*.
// EVERY SKILL FACES ITS OPPOSITE (2026-09-01, RULES 40): heal and dream swapped
// seats — same pillar, same arc, different order — so the six diameters each read
// as a pair. scout ↔ dream: the open eye against the closed one, waking against
// sleeping. travel ↔ lore: covering ground against knowing it. gather ↔ heal:
// taking from the world against mending. craft ↔ build, hunt ↔ farm, cook ↔ trade
// already sat right. The wheel is a compass now, not just an order.
export const STAT_NAMES = ["scout", "travel", "gather", "craft", "hunt", "cook", "dream", "lore", "heal", "build", "farm", "trade"]
export const SKY_SKILLS = STAT_NAMES // economy and sky are one and the same now
export const YEAR_DAYS = 360
export const MONTH_DAYS = 30 // 12 months × 30 = 360
export const SEASON_BOOST = 2 // the in-season skill's natural lift (display-only for now)

export function statsOf(hex64) {
  const out = {}
  const n = STAT_NAMES.length
  // partition the 64 nibbles into n contiguous groups (5–6 wide at n=12), each
  // skill the rounded average of its slice — covers the whole key, any n
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * 64) / n)
    const b = Math.floor(((i + 1) * 64) / n)
    let s = 0
    for (let j = a; j < b; j++) s += parseInt(hex64[j], 16)
    out[STAT_NAMES[i]] = Math.round(s / (b - a))
  }
  return out
}

// ── skills: nature vs nurture (settled 2026-07-06) ──────────────────
// The PLAYER STARTS AT ONE IN EVERYTHING (2026-09-05) — level 1 is the single
// seed dot, and everybody's is the same size. Your key's nature says how GIFTED
// you are towards a skill, not what you are handed: levels are not given, they
// are climbed, so nature no longer pre-fills the edges of your first ones (it
// used to start you at half of it). You can reach the cap of 15 in anything.
// An NPC is a different animal: its nature IS where it sits (see npcProgress)
// and its ceiling. Learned progress is STATE, replayed from the log; nature
// stays pure.
export const SKILL_CAP = 15
export const PLAYER_START = 1 // …where every skill of yours begins, whatever the key says
// LEARNING BY EDGES (2026-07-16; resynced 2026-07-24, RULES 27): a skill at
// level L IS an L-sided shape — the number and the vertices can never disagree.
// Climbing L→L+1 fills the L edges of your OWN shape; when it closes, the next
// polygon (one more vertex) appears. The ladder still steepens with height
// (≈L²/2 edges to reach L). BOTH sources fill the SAME edges: a LESSON
// completes one whole edge, PRACTICE (doing the skill) trickles fractions,
// and fractions carry. The degenerate lows are the design: level 1 is the
// single seed dot — there's always one dot to grow from — and level 2 a
// two-dot line; levels 0 and 1 each need just one edge, so early lessons land.
export const edgesForLevel = L => Math.max(1, L) // edges to advance from level L to L+1
// edges filled → levels gained above `base`, plus the leftover into the current
// level. Pure + exported so every reader derives the same nurture.
export const levelsFromEdges = (edges, base) => {
  let lvl = 0
  let rem = edges
  while (base + lvl < SKILL_CAP && rem >= edgesForLevel(base + lvl)) {
    rem -= edgesForLevel(base + lvl)
    lvl++
  }
  return { levels: lvl, rem } // rem = edges into the current level (0 .. edgesForLevel)
}
// AN EDGE COSTS AN HOUR: a lesson is a real sitting, not an errand — the one
// action you plan a day around. Its TIME rises with the level you're at, a
// small steady drag on top of the hour.
export const LESSON_COST = 60 // base minutes for a lesson (at level 0)
export const LESSON_STEP = 2 // + minutes per current level (level 15 → 90)
export const lessonTime = level => LESSON_COST + LESSON_STEP * level

// Place is part of nature — for the STATIONARY. An NPC's home biome raises
// its innate (and therefore its cap) in that biome's skill: every skill has
// a home terrain, every terrain breeds its kind of expert. The player gets
// no place bonus — you move; your nature is your key alone.
export const BIOME_SKILL = {
  water: "travel", // they know the ways across
  beach: "trade", // harbours and meetings
  marsh: "farm", // the fertile work
  plain: "gather", // the open forage
  forest: "craft", // timber hands
  mountain: "build", // stone sense
  cliff: "scout", // the vantage
  peak: "lore" // the summit sages
}
// Reference copy for the skill info panel — clicking a skill glyph opens this.
// `home` = the land that favours it, `flavour` = its character, `effect` = what
// it does mechanically ("—" until its mechanic lands). Edit freely as skills
// gain rules.
export const SKILL_INFO = {
  travel: { home: "water", flavour: "they know the ways across", effect: "flattens the climb — high ground costs less" },
  gather: { home: "plain", flavour: "the open forage", effect: "a spot gives as many gathers as your level before it goes bare; eases the forage — half the minutes at 15" },
  build: { home: "mountain", flavour: "stone sense", effect: "gates the builds" },
  craft: { home: "forest", flavour: "timber hands", effect: "gates the recipes — the fine tools open at 6" },
  trade: { home: "beach", flavour: "harbours and meetings", effect: "—" },
  scout: { home: "cliff", flavour: "the vantage", effect: "cheapens scouting — toward half price at level 15" },
  farm: { home: "marsh", flavour: "the fertile work", effect: "—" },
  lore: { home: "peak", flavour: "the summit sages", effect: "the inner voice — every first time is written down, and trains it; the more lore, the more it says" },
  // the 4 celestial skills — no home biome (placeholder flavour, tuned later)
  hunt: { home: "—", flavour: "the patient chase", effect: "eases the hunt — half the minutes at 15" },
  cook: { home: "—", flavour: "the warm hearth", effect: "eases cooking — half the minutes at 15" },
  heal: { home: "—", flavour: "the mending hand", effect: "—" },
  dream: { home: "—", flavour: "the far sight", effect: "—" }
}
export const PLACE_BONUS = 3
// THE FIGURES' BAND (2026-09-01). A figure's nature is squeezed into
// NPC_MIN..NPC_MAX: nobody in the world is born useless, and nobody is born a
// master of everything. NPC_MAX is therefore the LEARNING ceiling — a figure
// sits AT their nature (they've done this all their life; climbing from one
// is the player's growth arc, not theirs), so the best teacher alive can carry
// you to 12. The last three levels to SKILL_CAP are yours to GRIND, by doing
// the verb — not something anyone can hand you.
// Why a band at all: `statsOf` averages 5–6 nibbles, so natures collapse
// toward 7.5 and the tails all but vanish (2 of 720 pairs hit 15 on a sampled
// world). Clamping keeps the shape but makes the top reachable.
export const NPC_MIN = 2
export const NPC_MAX = 12
// …and the PLACE BONUS stops one short of it (2026-09-01). Home ground still
// lifts a figure in its biome's skill, but never all the way to the band's
// top: reaching NPC_MAX takes real nature, or the master guarantee. Without
// this, +3 carried every place-skill figure of nature ≥9 to the ceiling and
// 41% of all the 12s in a world came from the bonus alone — a level-12 figure
// stopped being notable (56% of them were one). The bonus can only ever LIFT:
// a figure already at NPC_MAX by nature keeps it.
export const PLACE_CAP = NPC_MAX - 1
// TWELVE IS KEPT: at MASTERY or above a skill no longer drains — a master
// teaches without losing, and so do you. Below it a skill is a pool: a lesson
// moves its edge out of the teacher, a teaching out of you.
export const MASTERY = NPC_MAX

// What each biome offers — a SET (RULES 43): its forage, what a tool can hunt
// there, and its material — and the river between the boards, which holds
// fish. Whether a given tile is a node for each entry is the per-resource draw
// in isNode; the peak grows nothing — carry food up. Salt is a beach's only
// where it touches the sea: a water tile beside it, never a river (yieldsAt).
export const BIOME_YIELD = {
  water: ["kelp", "fish", "eel"],
  beach: ["oysters", "crabs", "fish", "salt"],
  marsh: ["roots", "eel"],
  plain: ["fruit", "plants", "hare"],
  forest: ["berries", "nuts", "hare", "wood", "branches"],
  mountain: ["herbs", "rock"],
  cliff: ["eggs"],
  peak: ["metal"],
  river: ["fish"]
}

// ── the gather / craft / build layer ─────────────────────────────────
// RESOURCES: what a take costs (minutes, before the tool's speed and the
// skill's ease), what a unit weighs on your back, a HUNT's REGROW clock (how
// many world-minutes — 1440/day, sleep included — until the node yields
// again; what you gather has no clock, it tires as you work it — see
// bareDays), and a SHELF life: the raw harvest spoils and is lost after this many world-
// minutes (omit = keeps forever). Food rots; stone and metal don't. You can't
// hoard a harvest — you carry it back and use it, or lose it.
// `food` is NOURISHMENT IN MINUTES (RULES 37): what eating one raw unit adds
// to today's waking window. Cooking multiplies it (COOK_MULT) into a meal.
// `kcal` and `protein` (grams) are a unit's NUTRITION — SIMULATED: no rule reads
// them yet. The kitchen sums them into its readout, and that is all they do
// until a health system is wired to them.
// `hunt` names the tool KIND a resource can't be had without — that makes it
// a HUNT (the hunt action, trains hunt); the rest is FORAGE, taken by hand
// (the gather action, trains gather). `with` is a forage's own tool: the KINDS
// (any one of them, on your back) it can't be taken without — roots are dug
// and oysters prised with a cutter — and it stays a gather. `tool` is a kind
// that merely EASES the take (the axe on wood). `level` is the level of the
// take's own skill it can't be had below (salt: gather 4). `tag` is the pack
// chip's face where the first letter is already taken by something else.
export const RESOURCES = {
  // FORAGE — every biome has some (BIOME_YIELD), each with its own subtlety
  plants: { weight: 1, min: 3, shelf: 4320, food: 6, kcal: 40, protein: 3 }, // plain: the greens
  fruit: { weight: 1, min: 4, shelf: 4320, food: 8, kcal: 90, protein: 1, tag: "fr" }, // plain: the staple
  roots: { weight: 1, min: 5, shelf: 7200, food: 7, kcal: 110, protein: 2, with: ["edge"], tag: "ro" }, // marsh: slow to dig (with an edge — the cutter or what grew from it), keeps 5 days
  berries: { weight: 1, min: 2, shelf: 2880, food: 5, kcal: 50, protein: 1, tag: "be" }, // forest: quick, gone by the second night
  nuts: { weight: 1, min: 4, shelf: 43200, food: 7, kcal: 180, protein: 6, tag: "nu" }, // forest: the first food that KEEPS — trail food
  oysters: { weight: 1, min: 3, shelf: 1440, food: 8, kcal: 70, protein: 8, with: ["edge"] }, // beach: prised off with an edge — eat on the shore, or cook tonight
  crabs: { weight: 1, min: 5, shelf: 1440, food: 10, kcal: 90, protein: 16 }, // beach: the richer find
  kelp: { weight: 1, min: 2, shelf: 1440, food: 4, kcal: 30, protein: 2 }, // shallows: barely food — the wader's ration
  eggs: { weight: 1, min: 4, shelf: 5760, food: 9, kcal: 140, protein: 12 }, // cliff: 4 days
  herbs: { weight: 1, min: 4, shelf: 14400, food: 3, kcal: 10, protein: 1, tag: "he" }, // mountain: barely food; heal's ingredient later
  // SALT (RULES 105): the crust the sea leaves on its beach, from gather 4. Not
  // food, and it keeps for good: a `seasoning` goes into the pot, a unit a
  // serving, and the meal keeps `keeps`× as long; in a larder it salts the meat
  // and fish lying there overnight (RULES 108), and what dries on a rack with
  // salt lying there comes down cured.
  salt: { weight: 1, min: 3, level: 4, seasoning: true, keeps: 2, tag: "sa" },
  // HUNT — pays more, spoils in a day, and needs its tool
  fish: { weight: 2, min: 5, regrow: 1440, shelf: 1440, food: 12, kcal: 200, protein: 38, hunt: "net" }, // water, beach
  hare: { weight: 2, min: 6, regrow: 4320, shelf: 1440, food: 15, kcal: 320, protein: 50, hunt: "snare" }, // forest, plain — cooked raw with an edge on you, it leaves its hide at the fire (RULES 95)
  eel: { weight: 2, min: 6, regrow: 2880, shelf: 1440, food: 14, kcal: 280, protein: 34, hunt: "spear", tag: "el" }, // marsh, water
  // MATERIALS — keep for good; an axe on your back eases wood
  wood: { weight: 3, min: 6, tool: "axe" },
  branches: { weight: 2, min: 2, tag: "br" }, // forest floor, by hand: the fire's fuel and the tools' hafts
  rock: { weight: 5, min: 8 },
  // WORKED AT A BUILDING (RULES 89, 90): nothing forages these — a hare's hide
  // comes off at the fire it's cooked on (with an edge on you to skin it), and rots there in HIDE_SHELF unless
  // it lies on a tanning rack; charcoal comes out of the pit, leather off the rack
  charcoal: { weight: 1, tag: "cc" }, // the best fuel (FUELS), and the heat later work will want
  hide: { weight: 1, shelf: 2880, tag: "hd" }, // two days, anywhere but a tanning rack
  leather: { weight: 1, tag: "lt" }, // nothing takes it yet
  metal: { weight: 6, min: 10 },
  // (CORD and ROPE are MADE, not foraged, so they live in RECIPES with the rest
  //  of what your hands produce — their weight and face are written there.)
  // (COOKED FOOD lives here too — one kind per raw, generated from the table
  //  above the moment the cooking knobs are known. See MEAL_SHELF_MIN below.)
}
// FOOD IS TIME — the knobs. Eating spends EAT_MIN minutes and pushes the meal
// clock on by the food's nourishment, RAW and uncapped (RULES 47). The day's
// end moves only where that push carries hunger past it (RULES 88): hunger
// is read no later than the end (the two ride together while the end comes
// first), and what the pushed hunger overruns the end by joins today's waking
// window — at most EAT_CAP a day (a second wind, not a second day), and never
// past the full day (FREE_CAP).
// Cooking (at a COOKING FIRE, a build — RULES 94) turns raw food into meals worth
// COOK_MULT× their nourishment. THE POT (RULES 54): a cook takes `pot` — raw
// kind → units — and
//   kinds     as many DIFFERENT ingredients as your cook level (1 → 15)
//   units     up to COOK_SERVINGS of any one of them: skewers over the fire are
//             all there is today, and a bigger vessel will lift this
//   fuel      each of the FUELS burns for its own number of cooks: a fire
//             takes COOK_FUEL of the first one at hand (off the ground at your
//             feet, then your back) only when the last one's cooks are spent —
//             every fire keeps its own (its `fuel`), and a new one starts cold
//   minutes   COOK_MIN for the first ingredient, COOK_KIND_MIN for each further
//             kind, COOK_SERVING_MIN for each further serving (eased by the cook
//             skill, half at 15) — the time is in the VARIETY, so cooking surplus
//             is nearly free and the question becomes how to keep it
// ONE MINUTE IS THE BASELINE SITTING (RULES 50): a bite is a moment, not an
// errand — raw or cooked, taking something off your back and eating it costs
// the same single minute. A FLOOR rather than a flat price: a richer recipe may
// ask for a longer sitting of its own once a recipe is more than one
// ingredient; this is what everything else eats at.
export const EAT_MIN = 1
export const EAT_CAP = 60
export const COOK_MIN = 10
export const COOK_KIND_MIN = 5
export const COOK_SERVING_MIN = 2
export const COOK_SERVINGS = 3
export const FUELS = { charcoal: 10, firewood: 4, branches: 2 } // fuel → cooks it burns for, in the order the fire takes them
export const COOK_FUEL = 1
export const COOK_MULT = 3
export const KNIFE_EASE = 0.75 // a cook or a craft with the knife on you (RULES 91)
// COOKED FOOD HAS A NAME (RULES 48). A meal used to be ONE generic item carrying
// its worth per instance, so a 45-minute cooked hare and a 12-minute cooked kelp
// sat in the pack as the same grey chip — the whole point of cooking, invisible.
// Now the fire names what it made. One kind per raw food, generated from the raw
// and never hand-written:
//   worth   COOK_MULT× the raw's nourishment — on the KIND, so nothing has to
//           remember what an instance was cooked from
//   keeps   TWICE the raw's shelf, and never under MEAL_SHELF_MIN: the fire is
//           itself a preserving step, and it lifts every day-spoiler — fish,
//           hare, eel, kelp, oysters, crabs — to a clear two days.
//   weighs  1 — ≤ every raw food, so cooking never breaks the load-priced reserve
//   wears   the raw's own face in CAPITALS (`f` → `F`, `be` → `BE`)
// Nothing forages them (no BIOME_YIELD entry): the hearth is the only source.
// DRIED FOOD (RULES 89, 96): raw food lying on a drying rack's tile dries on
// its own clock — DRY_MIN of its kind from when it went up — and is worth what
// it was raw, weighing 1, keeping DRIED_SHELF. It doesn't spoil while it hangs.
// It is still raw to the fire, so it cooks (and makes dishes) like any raw food.
export const DRY_RAW = ["fruit", "berries", "fish", "hare"]
export const DRY_MIN = { fruit: 3 * 1440, berries: 4 * 1440, fish: 3 * 1440, hare: 2 * 1440 }
export const DRIED_SHELF = 43200 // 30 days
export const driedOf = raw => `dried ${raw}`
for (const raw of DRY_RAW)
  RESOURCES[driedOf(raw)] = {
    weight: 1,
    shelf: DRIED_SHELF,
    food: RESOURCES[raw].food,
    kcal: RESOURCES[raw].kcal,
    protein: RESOURCES[raw].protein,
    tag: "d" + (RESOURCES[raw].tag ?? raw[0]),
    dried: raw
  }
// SALTED MEAT AND FISH: a fish, a hare or an eel salted overnight in a larder
// (RULES 108, see workTheNight) keeps SALTED_SHELF, is worth what it was raw
// and weighs what it did. Like dried food it is still raw to the fire.
export const SALT_RAW = ["fish", "hare", "eel"]
export const SALTED_SHELF = 43200 // 30 days
export const saltedOf = raw => `salted ${raw}`
for (const raw of SALT_RAW)
  RESOURCES[saltedOf(raw)] = {
    weight: RESOURCES[raw].weight,
    shelf: SALTED_SHELF,
    food: RESOURCES[raw].food,
    kcal: RESOURCES[raw].kcal,
    protein: RESOURCES[raw].protein,
    tag: "s" + (RESOURCES[raw].tag ?? raw[0]),
    salted: raw
  }
// CURED (RULES 105): fish or hare that goes up on a drying rack with a salt
// lying on the rack takes that salt, dries in CURE_DRY of its kind's DRY_MIN,
// and comes down CURED — worth what it was raw, weighing 1, keeping CURED_SHELF.
export const CURE_RAW = ["fish", "hare"]
export const CURE_DRY = 0.5
export const CURED_SHELF = 2 * DRIED_SHELF // 60 days
export const curedOf = raw => `cured ${raw}`
// how long a unit on the rack takes to come down: its kind's time, less with salt on it
export const dryMinOf = (raw, i) => DRY_MIN[raw] * (i?.salt ? CURE_DRY : 1)
for (const raw of CURE_RAW)
  RESOURCES[curedOf(raw)] = {
    weight: 1,
    shelf: CURED_SHELF,
    food: RESOURCES[raw].food,
    kcal: RESOURCES[raw].kcal,
    protein: RESOURCES[raw].protein,
    tag: "c" + (RESOURCES[raw].tag ?? raw[0]),
    cured: raw
  }
export const MEAL_SHELF_MIN = 2880 // 48h — the floor under every meal
export const cookedOf = raw => `cooked ${raw}`
for (const raw of Object.keys(RESOURCES).filter(k => RESOURCES[k].food))
  RESOURCES[cookedOf(raw)] = {
    weight: 1,
    shelf: Math.max(MEAL_SHELF_MIN, RESOURCES[raw].shelf * 2),
    food: Math.round(RESOURCES[raw].food * COOK_MULT),
    kcal: RESOURCES[raw].kcal,
    protein: RESOURCES[raw].protein,
    tag: (RESOURCES[raw].tag ?? raw[0]).toUpperCase(), // (tagOf isn't declared yet — read the field itself)
    cooked: raw // what the fire was given — and the mark that says this one IS cooked
  }
// COMBOS: the mixes worth finding. A meal that holds EVERY kind a combo names
// (more besides is fine) is worth `time`× its minutes and keeps `keeps`× as
// long, and wears the combo's name and face. Where several fit, the one naming
// the most kinds wins, then the richer `time`.
export const COMBOS = [
  { name: "fruit salad", kinds: ["berries", "fruit"], time: 1.2, keeps: 1, tag: "FS" },
  { name: "trail mix", kinds: ["berries", "nuts"], time: 1.1, keeps: 2, tag: "TM" },
  { name: "omelette", kinds: ["eggs", "herbs"], time: 1.3, keeps: 1, tag: "OM" },
  { name: "herbed fish", kinds: ["fish", "herbs"], time: 1.25, keeps: 1, tag: "HF" },
  { name: "surf & turf", kinds: ["fish", "hare"], time: 1.3, keeps: 1, tag: "ST" },
  { name: "marsh pot", kinds: ["eel", "roots"], time: 1.25, keeps: 1.5, tag: "MP" },
  { name: "garden bowl", kinds: ["fruit", "nuts", "plants"], time: 1.3, keeps: 1, tag: "GB" },
  { name: "shore platter", kinds: ["crabs", "kelp", "oysters"], time: 1.4, keeps: 1, tag: "SH" },
  { name: "hunter's stew", kinds: ["hare", "herbs", "roots"], time: 1.5, keeps: 1.5, tag: "HS" }
]
export const comboOf = kinds => {
  let best = null
  for (const c of COMBOS) {
    if (!c.kinds.every(k => kinds.includes(k))) continue
    if (!best || c.kinds.length > best.kinds.length || (c.kinds.length === best.kinds.length && c.time > best.time)) best = c
  }
  return best
}
// A DISH — a meal of SEVERAL kinds — is a kind too, and its NAME IS ITS RECIPE:
// `cooked fish + herbs`, the raws in alphabetical order. Everything about it is
// read off that name and nothing else (RULES 48 holds: the worth is the kind's,
// an instance is still just a date), so a dish needs no table entry and no
// registering — dishDef works it out on first sight and remembers the answer:
//   worth   COOK_MULT× the summed nourishment, × its combo's `time`
//   keeps   as the SHORTEST-LIVED ingredient would cooked alone, × its combo's `keeps`,
//           × each seasoning's `keeps` (salt, RULES 105)
//   weighs  1, like every meal
//   wears   its combo's face — or, plain, its richest ingredient's capitals and
//           how many kinds went in (`F3`), with an `s` where it was seasoned
// A SEASONING is one of the pot's kinds but no food: it is worth nothing, and a
// dish is never seasoning alone.
export const potKind = k => (!!RESOURCES[k]?.food && !RESOURCES[k].cooked) || !!RESOURCES[k]?.seasoning
export const dishOf = kinds => (kinds.length === 1 ? cookedOf(kinds[0]) : `cooked ${[...kinds].sort().join(" + ")}`)
const DISHES = new Map()
export const dishDef = k => {
  if (DISHES.has(k)) return DISHES.get(k)
  let def = null
  const kinds = typeof k === "string" && k.startsWith("cooked ") ? k.slice(7).split(" + ") : []
  const foods = kinds.filter(x => !RESOURCES[x]?.seasoning)
  if (kinds.length > 1 && foods.length && kinds.every(potKind) && dishOf(kinds) === k && new Set(kinds).size === kinds.length) {
    const combo = comboOf(foods)
    const sum = f => foods.reduce((s, x) => s + RESOURCES[x][f], 0)
    const lead = foods.reduce((a, b) => (RESOURCES[b].food > RESOURCES[a].food ? b : a))
    const seasoned = kinds.reduce((m, x) => m * (RESOURCES[x].seasoning ? RESOURCES[x].keeps : 1), 1)
    def = {
      weight: 1,
      shelf: Math.round(Math.max(MEAL_SHELF_MIN, Math.min(...foods.map(x => RESOURCES[x].shelf)) * 2) * (combo?.keeps ?? 1) * seasoned),
      food: Math.round(sum("food") * COOK_MULT * (combo?.time ?? 1)),
      kcal: sum("kcal"),
      protein: sum("protein"),
      tag: (combo?.tag ?? RESOURCES[cookedOf(lead)].tag + (foods.length > 1 ? foods.length : "")) + (foods.length < kinds.length ? "s" : ""),
      cooked: kinds,
      combo: combo?.name ?? null
    }
  }
  DISHES.set(k, def)
  return def
}
// THE WATER'S TWO ANSWERS (DESIGN.md, *Rivers*): a raft is the cheap starter
// vehicle, a bridge the permanent, heavy work. Both are paid in ORDINARY
// MATERIALS off your back now — no special load to haul, no pile that has to be
// standing on the water first.
export const RAFT_NEEDS = { branches: 3, cord: 4 }
export const BRIDGE_NEEDS = { wood: 6, cord: 8 }
export const RAFT_MIN = 30 // minutes to lash the raft together (RULES 38)
// THE KAYAK (RULES 107): a skin stretched on a frame — the better boat the
// raft's slowness points to. Raised in the water like the raft, by a builder of
// KAYAK_LEVEL: a step afloat costs KAYAK_STEP× where the raft's costs
// RAFT_STEP×, each point of depth KAYAK_DEPTH× where the raft's doubles, and a
// scout made from it costs KAYAK_SCOUT of its price.
export const KAYAK_NEEDS = { branches: 4, leather: 2, rope: 1 }
export const KAYAK_MIN = 60
export const KAYAK_LEVEL = 3
export const KAYAK_STEP = 1
export const KAYAK_DEPTH = 1.5
export const KAYAK_SCOUT = 0.5
// THE BOATS, by kind: a step afloat, a point of depth, a scout made from it, and
// which is the better (`rank`) where two lie on one tile
export const BOATS = {
  raft: { step: RAFT_STEP, depth: DEPTH_STEP, scout: 1, rank: 1 },
  kayak: { step: KAYAK_STEP, depth: KAYAK_DEPTH, scout: KAYAK_SCOUT, rank: 2 }
}
export const BRIDGE_MIN = 90 // …and to span the water, a morning's work
// WHAT A FELLED WALL LEAVES on the doorstep: a starting kit, not a haul. Enough
// to make your first things and meet every material once; it does not last.
export const WALL_DROP = { cord: 8, branches: 4, rock: 2, metal: 1 }
// RECIPES: what CRAFT makes — a thing that is YOURS. It rides on your back,
// it can be spent or dropped, and what it changes is what YOU can do (carry
// more, cut faster, catch fish). That is the whole line against BUILDS below,
// which change what a PLACE is and stay there forever.
// You make it yourself: your own `craft` level against the recipe's `level`,
// your own minutes. (Until 2026-09-01 this was a commission you bought from a
// biome-native figure — see RULES 39.)
// YOU CAN MAKE IT ANYWHERE, unless the recipe says otherwise (2026-09-01).
// A recipe MAY declare a `site` — a biome that must be underfoot — and then it
// can only be made there (real land, so never home and never a board centre).
// Absent, which is every crude recipe today, means exactly what it says: any
// tile, home included. Weaving a basket by your own fire is not a thing the
// rules should forbid, and pinning hand-work to a biome only reads as arbitrary.
// `site` is here for the recipes that will earn it — a forge that wants the ore
// underfoot, a boatyard that wants a shore — and later most making moves onto
// STRUCTURES anyway (see VISION's kiln/larder/library), which is a better gate
// than terrain because you had to build it first.
// TOOLS COME IN TIERS AND DO NOT WEAR (RULES 43). A tool recipe names its KIND
// (`tool`) and its `speed` — the multiplier on the minutes of every take it
// serves; the best of a kind on your back is the one you WEAR (worn), and the
// only one that counts. The crude tier is heavy and slow, the fine tier (a
// higher craft level) light and quick: what you carry and how fast you work are
// the whole difference. The fine tier is an UPGRADE: the crude tool is among
// its needs and is consumed. Make as many of a kind as you like (RULES 77):
// you wear one, and the rest are carried — weight and nothing else.
// A recipe's `level` is ITS OWN, never a rule about the tier it belongs to. The
// levels climb in steps (RULES 60, 61): 1 turns raw matter into material (cord,
// shards), 2 works one material into a thing (the cutter, the piercer, the
// crusher, rope, the basket, the net), 3 puts parts together into the axe, the
// snare, the spear and the hammer, and 6 is the fine tier of the axe, the net,
// the snare and the spear.
// The axe is optional (wood comes by hand, slowly); net, snare and spear are
// required by what they hunt (RESOURCES[r].hunt).
// A TOOL YOU HOLD, NOT SPEND (RULES 56): `with` names the tool KINDS a recipe
// wants on your back — any one of them — and leaves them there. It is each
// recipe's own list: the fine tiers are worked with an edge, a cutter or the
// axe; what else a tool is good for, that recipe (or that forage) says.
// `makes` is how many a recipe yields: one unless it says, a number, or a map
// of held tool kind → yield when the tool decides it (the best held counts).
export const RECIPES = {
  // CORD FIRST. Plants twisted into something that holds — the cheapest thing
  // you can make and the one nearly everything else asks for, so a day's forage
  // turns into the stuff a day's making runs on. ROPE is cord doubled up: it
  // waits for the heavy work, and nothing takes it yet.
  cord: { needs: { plants: 2 }, min: 5, level: 1, weight: 1, tag: "cd" }, // "c" is the crab's
  rope: { needs: { cord: 3 }, min: 10, level: 2, weight: 2, tag: "rp" },
  // FIREWOOD: a wood split with the axe into four, each burning twice a branch's cooks
  firewood: { needs: { wood: 1 }, makes: 4, with: ["axe"], min: 5, level: 1, weight: 1, tag: "fw" },
  basket: { needs: { cord: 3 }, min: 10, level: 2, weight: 1, wear: "carrier", carry: 4, keeps: 1.5 }, // raises carry AND keeps food fresher — the first storage tech
  // STONE (RULES 56, 61). A rock is a lump: break it and it is three SHARDS. A
  // shard knapped to an edge is the CUTTER — what digs roots and prises oysters,
  // and an edge the fine tiers are worked with; to a point, the PIERCER; to a
  // blunt face, the CRUSHER. Each is a TOOL of its own (RULES 101, 102):
  // worn, it weighs nothing — the piercer for sewing hides, the crusher for
  // crushing herbs and the like, when those come; nothing asks for either yet.
  shard: { needs: { rock: 1 }, makes: 3, min: 2, level: 1, weight: 1, tag: "sh" }, // "s" is the snare's
  cutter: { needs: { shard: 1 }, min: 5, level: 2, weight: 1, tool: "cutter", speed: 1, edge: true, tag: "cu" },
  piercer: { needs: { shard: 1 }, min: 5, level: 2, weight: 1, tool: "piercer", speed: 1, tag: "pi" }, // "p" is the plants'
  crusher: { needs: { shard: 1 }, min: 5, level: 2, weight: 1, tool: "crusher", speed: 1, tag: "cr" },
  // BRANCHES ARE THE HAFTS (RULES 60, 61): a stone head on a branch with a cord
  // is a tool — the cutter an axe, the piercer a spear, the crusher a hammer —
  // and the snare is a branch and cord.
  axe: { needs: { cutter: 1, branches: 1, cord: 1 }, min: 12, level: 3, weight: 2, tool: "axe", speed: 0.5, edge: true },
  // THE KNIFE (RULES 91): the cutter on a short haft — an edge like the cutter
  // it was, and with it on you every cook and every craft takes KNIFE_EASE of its time
  knife: { needs: { cutter: 1, branches: 1, cord: 1 }, min: 10, level: 3, weight: 1, tool: "knife", speed: 1, edge: true, tag: "kn" },
  "fine axe": { needs: { axe: 1, wood: 1, rock: 1, cord: 1 }, min: 20, level: 6, weight: 1, tool: "axe", speed: 0.35, edge: true, tag: "A" },
  net: { needs: { cord: 2 }, min: 12, level: 2, weight: 2, tool: "net", speed: 1 }, // the tackle fish come out of the water to (RULES 36)
  "fine net": { needs: { net: 1, cord: 2, wood: 1 }, with: ["edge"], min: 20, level: 6, weight: 1, tool: "net", speed: 0.6, tag: "N" },
  snare: { needs: { cord: 1, branches: 1 }, min: 10, level: 3, weight: 2, tool: "snare", speed: 1 },
  "fine snare": { needs: { snare: 1, cord: 1, wood: 1 }, with: ["edge"], min: 18, level: 6, weight: 1, tool: "snare", speed: 0.6, tag: "S" },
  spear: { needs: { piercer: 1, branches: 1, cord: 1 }, min: 10, level: 3, weight: 3, tool: "spear", speed: 1, tag: "sp" },
  "fine spear": { needs: { spear: 1, wood: 1, cord: 1 }, with: ["edge"], min: 18, level: 6, weight: 2, tool: "spear", speed: 0.6, tag: "SP" },
  hammer: { needs: { crusher: 1, branches: 1, cord: 1 }, min: 10, level: 3, weight: 2, tool: "hammer", speed: 1, tag: "hm" }, // nothing takes a hammer yet
  // WOVEN (RULES 84): shoes are worn (`wear: "shoes"`) and ease the steps you
  // take ON FOOT — never the raft's. `step` is the factor: a number for every
  // tile, or a map of biome → factor (`default` for the rest) for shoes made for
  // a terrain. Rope shoes are the plain pair: a tenth off everywhere.
  "rope shoes": { needs: { rope: 2, cord: 2 }, min: 60, level: 2, weight: 1, wear: "shoes", step: 0.9, tag: "rs" },
  // THE BELT (RULES 86, 103): worn, it gives you BELT_SLOTS tools equipped, where a bare hand has one — at
  // no weight — a second of a head is baggage again.
  belt: { needs: { rope: 1 }, min: 10, level: 2, weight: 1, wear: "belt", tag: "bt" }, // worn, BELT_SLOTS tools equipped where a hand holds one (RULES 103)
  // THE CARRYING POLE: two baskets slung from a branch — an upgrade that takes
  // both, and the carrier you wear in their place (one carrier at a time)
  "carrying pole": { needs: { basket: 2, branches: 1, rope: 1 }, min: 20, level: 3, weight: 2, wear: "carrier", carry: 10, keeps: 1.5, tag: "cp" }
}
// an item's short face — what the kitchen wears it by: its tag, else its initial
export const tagOf = k => RESOURCES[k]?.tag ?? RECIPES[k]?.tag ?? dishDef(k)?.tag ?? k[0]
// …and everything a kind IS, wherever it is written down: the tables, or a dish's own name
export const defOf = k => RESOURCES[k] || RECIPES[k] || dishDef(k) || null
// BUILDS: what BUILD makes — a thing that becomes THE PLACE. Raised on the
// tile you stand on out of materials off your back, it has no weight, it
// can't be carried or spent, it only ever accumulates, and it changes what
// anyone standing there can do. The mirror of RECIPES above: craft is yours
// and mobile, build is the world's and sited.
// The camp becomes a RESTING PLACE: the reserve anchors to it and you can
// sleep there.
// THE LARDER is a store, not a bed: built on a HOME tile only (`home`), and
// the food lying on its tile keeps LARDER_KEEPS times as long. Salt lying on it
// is what it salts by (RULES 108, see workTheNight).
export const BUILDS = {
  camp: { needs: { wood: 3, plants: 2 }, min: 30, level: 2 },
  larder: { needs: { wood: 3, rock: 2 }, min: 60, level: 2, home: true, atHand: true }, // `atHand`: its bill counts what lies at your feet, spent first — it outweighs a pack, so it's ferried
  // THE WORKS (RULES 89): buildings that work what lies on their tile, every
  // morning — see sleep. One building to a tile; `home` ones on home's tiles,
  // `river` ones standing in a river.
  "charcoal pit": { needs: { rock: 3, branches: 2 }, min: 60, level: 2, home: true, atHand: true }, // wood left on it overnight → PIT_MAKES charcoal each
  "drying rack": { needs: { branches: 4, cord: 2 }, min: 30, level: 1, home: true, atHand: true }, // DRY_RAW food lying on it dries in DRY_MIN
  "cooking fire": { needs: { shard: 3 }, min: 15, level: 1, land: true, atHand: true }, // the ONLY place to cook (RULES 94): a ring of shards, on any land; each keeps its own fuel
  "tanning rack": { needs: { branches: 4, rope: 1 }, min: 30, level: 2, home: true, atHand: true }, // a hide on it TAN_NIGHTS nights, with a herb beside it → leather
  "fish weir": { needs: { rock: 4 }, min: 60, level: 2, river: true, atHand: true }, // WEIR_CATCH fish on its tile every morning
  "garden plot": { needs: { branches: 2 }, min: 30, level: 2, home: true, atHand: true, crops: ["fruit", "plants", "berries"] } // raised empty; a PLANT sows one of its crops, and the tile yields it, picked by farm
}
export const PIT_MAKES = 2
export const BELT_SLOTS = 6 // the tools equipped with a belt on (RULES 103); a bare hand holds one
export const PLANT_MIN = 5 // sowing a garden plot (RULES 92)
export const TAN_NIGHTS = 2
export const WEIR_CATCH = 2
export const LARDER_KEEPS = 2
export const LARDER_SALTS = 2 // the fish, hares and eels one salt salts in a larder
// THE YEAR BITES (RULES 83). Day 1 is early spring; the last three months of
// every year (from WINTER_FROM, the day of the year counted from 0) are winter.
// In winter some forage is gone (WINTER_GONE), a spot gathered that day gives
// WINTER_TIRE fewer gathers before it tires (never fewer than one) and stays
// bare WINTER_SLOW times as long, and a hunt made in winter grows back
// WINTER_SLOW times slower. The budget is untouched: only the surplus thins.
export const WINTER_FROM = 270
export const WINTER_GONE = ["berries", "fruit", "plants"]
export const WINTER_TIRE = 1
export const WINTER_SLOW = 2
export const winterOn = d => (((d - 1) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS >= WINTER_FROM
export const CARRY_BASE = 6 // hands and pockets — before skill and baskets
// A SPOT TIRES AS YOU WORK IT (RULES 59). What you GATHER keeps a count per
// tile and resource instead of a clock: your gather level is how many gathers
// a spot gives before it goes bare, then it is bare one day, and every further
// gather doubles that. Days by the calendar, so a bare day ends when you wake.
// Each full day a spot sits back and untouched undoes one gather: a spot you
// pace holds steady, one you strip every time it's back falls away fast.
// The days a spot stays bare after its `n`th gather on the count:
export const bareDays = (n, level) => (n < level ? 0 : 2 ** (n - level))
// forage-node rarity: the chance a matching biome tile is a NODE for its
// resource (deterministic per world+tile — see isNode). Plants are common
// forage; metal is a rare find. Combined with biome frequency, this makes
// some boards bare of a resource by design.
export const NODE_DENSITY = {
  plants: 0.55,
  fruit: 0.35,
  roots: 0.5,
  berries: 0.5,
  nuts: 0.25,
  oysters: 0.5,
  crabs: 0.3,
  kelp: 0.6,
  eggs: 0.35,
  herbs: 0.3,
  fish: 0.5,
  hare: 0.3,
  eel: 0.35,
  wood: 0.3,
  branches: 0.6,
  rock: 0.18,
  metal: 0.3,
  salt: 0.5 // of the beaches that touch the sea (RULES 105)
}
// (metal 0.09→0.3, 2026-07-24: peaks are already 1/16 of mountain ground — at 0.09 the
// whole world held ~8 metal nodes on 7 of 61 boards, functionally unfindable. At 0.3
// it is still the scarcest resource by far, but a determined climb can find it.)
// (the first six keep their salts, so the layouts of the original resources
// didn't move when the rest joined in RULES 43)
const RES_SALT = {
  plants: 1,
  fish: 2,
  eggs: 3,
  wood: 4,
  rock: 5,
  metal: 6,
  fruit: 7,
  roots: 8,
  berries: 9,
  nuts: 10,
  oysters: 11,
  crabs: 12,
  kelp: 13,
  herbs: 14,
  hare: 15,
  eel: 16,
  branches: 17,
  salt: 18
}

// Orientation alternates by depth; only the parity matters for topology.
export const orientOf = depth => (depth % 2 === 0 ? Hex.POINTY : Hex.FLAT)

// ── static topology (pure, shared by every level) ────
export const inBounds = (q, r) => Hex.length([q, r]) <= RINGS

// Sibling boards are pushed out one row: offsets are rotations of
// (2R+2, −(R+1)), which sit at the clean ±30/±90/±150° screen directions and
// leave EXACTLY one hex row between any two interiors — the river.
export const RIVER_RING = RINGS + 1 // a board's river ring (side rivers + corner confluences)
export const VIEW_RING = RINGS + 2 // …and the neighbours' facing rows just beyond
export const SUPER = (() => {
  const out = []
  let q = 2 * RINGS + 2
  let r = -(RINGS + 1)
  for (let i = 0; i < 6; i++) {
    out.push([q, r])
    const nq = -r
    const nr = q + r
    q = nq
    r = nr
  }
  return out
})()

// Which neighbouring board (0..5) owns hex h relative to a board at the
// origin — interiors only — or -1. (Board-relative helper for pure topology.)
export function superIndexOf(q, r) {
  for (let i = 0; i < 6; i++) {
    if (Hex.length([q - SUPER[i][0], r - SUPER[i][1]]) <= RINGS) return i
  }
  return -1
}

// The neighbour lobes an off-board hex sits at river distance from (a side
// river: one; a confluence or a neighbours' shared river: two). Board-relative.
export function riverLobesOf(h) {
  const out = []
  for (let i = 0; i < 6; i++) {
    if (Hex.distance(h, SUPER[i]) === RIVER_RING) out.push(i)
  }
  return out
}

// A river hex (relative to a board at the origin) belongs to no board and sits
// at river distance from ≥2 of the seven centres — parent edges and vertices.
export function isRiverHex(h) {
  if (Hex.length(h) > VIEW_RING) return false
  if (superIndexOf(h[0], h[1]) >= 0 || Hex.length(h) <= RINGS) return false
  const mine = Hex.length(h) === RIVER_RING ? 1 : 0
  return mine + riverLobesOf(h).length >= 2
}

// The gate EDGE: where the seed angle's ray exits the board's interior — the
// single side of the last interior tile (the doorstep) that the ray crosses
// into the river. Angle convention from the setup picker: 0° up, clockwise.
// Returns { k: doorstep hex key, side: DIR index, river: the river hex beyond }.
export function gateEdgeFor(angleDeg, parity = 0) {
  const o = orientOf(parity)
  const rad = (angleDeg * Math.PI) / 180
  const dx = Math.sin(rad)
  const dy = -Math.cos(rad) // canvas y grows downward
  const offRay = h => {
    const x = o.f[0] * h[0] + o.f[1] * h[1]
    const y = o.f[2] * h[0] + o.f[3] * h[1]
    return Math.abs(x * -dy + y * dx) // perpendicular distance to the ray
  }
  let door = [0, 0]
  for (let t = 0.5; t < RIVER_RING * 3; t += 0.05) {
    const h = Hex.round(o.b[0] * dx * t + o.b[1] * dy * t, o.b[2] * dx * t + o.b[3] * dy * t)
    if (Hex.length(h) <= RINGS) {
      door = h
      continue
    }
    if (Hex.length(h) !== RIVER_RING) break
    // grazed a corner and skipped the doorstep? re-anchor on the interior
    // neighbour of the river hex closest to the ray
    if (Hex.distance(door, h) !== 1) {
      door = Hex.neighbors(h)
        .filter(n => Hex.length(n) <= RINGS)
        .sort((a, b) => offRay(a) - offRay(b))[0]
    }
    const side = Hex.neighbors(door).findIndex(n => eq(n, h))
    return { k: key(door), side, river: h }
  }
  return { k: key([RINGS, 0]), side: 0, river: [RIVER_RING, 0] } // unreachable fallback
}

// Super index i → parent DIR index, per child-depth parity. The river obeys the
// parent grid, so the mapping matches each neighbour direction to the parent
// DIR at the same screen angle — exact matches at the pushed-out offsets.
export const SUPER_TO_PARENT_DIR = [0, 1].map(parity => {
  const child = orientOf(parity)
  const parent = orientOf(parity + 1)
  return SUPER.map(([sq, sr]) => {
    const sa = Hex.screenAngle(child, sq, sr)
    let best = 0
    let bd = Infinity
    for (let j = 0; j < 6; j++) {
      const pa = Hex.screenAngle(parent, DIRS[j].q, DIRS[j].r)
      const d = Math.abs(Math.atan2(Math.sin(sa - pa), Math.cos(sa - pa)))
      if (d < bd) {
        bd = d
        best = j
      }
    }
    return best
  })
})

// A pentagon board is a hex board with one 60° wedge lifted out, toward one
// neighbour direction: that edge's corner column and the side tiles after it,
// ring by ring (1+2+3+4 = 10 interior tiles) plus that edge's 5 river tiles.
// Its two cuts are one line on the globe; laid flat it is void you walk round.
// Keyed by SUPER index, board-local coords.
const flanksOf = u => {
  // the two corner directions either side of neighbour direction u
  const a = DIRS.findIndex((d, i) => {
    const e = DIRS[(i + 1) % 6]
    return RIVER_RING * (d.q + e.q) === u[0] && RIVER_RING * (d.r + e.r) === u[1]
  })
  return [DIRS[a], DIRS[(a + 1) % 6]]
}
export const BITE = SUPER.map(u => {
  const [da, db] = flanksOf(u)
  const out = new Set()
  for (let k = 1; k <= RIVER_RING; k++) {
    for (let j = 0; j < k; j++) out.add(key([k * da.q + j * (db.q - da.q), k * da.r + j * (db.r - da.r)]))
  }
  return out
})
export const BITE_TILES = RINGS * (RINGS + 1) / 2 // interior tiles a wedge takes: 10 of 61
// The river along one edge of a board: its 4 side tiles and the 2 confluence
// corners that end it (corners belong to both edges they join). Keyed by SUPER
// index, board-local coords.
export const EDGE_RIVER = SUPER.map(u => {
  const [da, db] = flanksOf(u)
  const out = new Set()
  for (let j = 0; j <= RIVER_RING; j++) out.add(key([RIVER_RING * da.q + j * (db.q - da.q), RIVER_RING * da.r + j * (db.r - da.r)]))
  return out
})

// The home's gate: a single EDGE of the doorstep tile, seeded by the angle.
// GATE_TILE is the river hex just beyond it; the parent-scale gate direction
// derives from that hex's lobe — used only by the locked base view's visuals.
export const GATE_EDGE = gateEdgeFor(SEED_ANGLE)
export const GATE_TILE = GATE_EDGE.river
export const GATE_DIR = SUPER_TO_PARENT_DIR[0][riverLobesOf(GATE_TILE)[0]]

// A full board's worth of hexes — discovering them all is what opens a gate.
export const BOARD_TILES = Hex.range(RINGS).length

// Interior border tiles that touch the river toward neighbour i (board-relative).
export const edgeTilesInto = i =>
  Hex.ring([0, 0], RINGS).filter(t =>
    Hex.neighbors(t).some(n => Hex.length(n) === RIVER_RING && isRiverHex(n) && riverLobesOf(n).includes(i))
  )

// Interior border tile at the centre of edge i — where entering from the
// parent lands you. Argmin of off-axis offset along the neighbour direction.
export const EDGE_CENTER = [0, 1].map(parity => {
  const o = orientOf(parity)
  return SUPER.map((s, i) => {
    const ang = Hex.screenAngle(o, s[0], s[1])
    const dirx = Math.cos(ang)
    const diry = Math.sin(ang)
    let best = null
    let bd = Infinity
    for (const t of edgeTilesInto(i)) {
      const x = o.f[0] * t[0] + o.f[1] * t[1]
      const y = o.f[2] * t[0] + o.f[3] * t[1]
      const perp = Math.abs(x * -diry + y * dirx)
      if (perp < bd) {
        bd = perp
        best = t
      }
    }
    return best
  })
})

// THE WORLD KEY IS THE KEY AND THE ANGLE: one seed for everything a world
// derives — its land, its texture, its people, its masters, its forage. The
// same key at the same angle is the same world again; another angle is a
// world as different as another key's.
export const worldKeyFor = (pubkey, angle) =>
  [...sha256(new TextEncoder().encode(`${pubkey}:${angle}`))].map(b => b.toString(16).padStart(2, "0")).join("")
const hex64Check = (v, name) => {
  if (v != null && !/^[0-9a-f]{64}$/.test(v)) throw new Error(name + " must be 64 lowercase hex chars")
}

// ── the sim instance ─────────────────────────────────
export function createSim({ angle = SEED_ANGLE, pubkey = null, worldKey = null } = {}) {
  // The world's one chosen input: the setup angle seeds where the gate falls
  // (and, later, everything social — hue, faction, season phase). Per
  // instance: every sim carries its own; the module-level GATE_* constants
  // remain the dev-default fixtures.
  const gateEdge = gateEdgeFor(angle)
  const gateDir = SUPER_TO_PARENT_DIR[0][riverLobesOf(gateEdge.river)[0]]

  // THE WORLD IS THE GLOBE LAID FLAT (RULES 51): seventy-two boards, cut along
  // their rivers by the angle and laid on the parent lattice, home at the
  // origin and its pentagon across the gate. A board's cell, its side count
  // and (for a pentagon) the parent DIR its wedge faces, all pure from the angle.
  const net = netFor(angle, gateDir)
  const boardInfo = c => net.boards.get(key(c))
  const biteOf = info => (info && info.gapDir != null ? BITE[SUPER_TO_PARENT_DIR[MAX_DEPTH % 2].indexOf(info.gapDir)] : null)
  // the river tiles a board has, board-local: every edge that carries a river
  // on the map (a torn river keeps one bank — see globe.js). Memoised per board.
  const riverCache = new Map()
  const riversOf = info => {
    let set = riverCache.get(info)
    if (!set) {
      set = new Set()
      SUPER.forEach((_, i) => {
        if ((info.rivers >> SUPER_TO_PARENT_DIR[MAX_DEPTH % 2][i]) & 1) for (const k2 of EDGE_RIVER[i]) set.add(k2)
      })
      riverCache.set(info, set)
    }
    return set
  }
  const tilesOf = c => (boardInfo(c)?.sides === 5 ? BOARD_TILES - BITE_TILES : BOARD_TILES) // what clearing a board takes

  // Identities: the PUBKEY is who you are — your nature, and what binds the
  // save. The WORLD KEY (worldKeyFor: the key and the angle) derives the whole
  // world. Both lazy and pure — nothing stored, replay-safe.
  hex64Check(pubkey, "pubkey")
  hex64Check(worldKey, "worldKey")
  const homeOutside = makeTile()
  const homeInside = childAt(homeOutside, "0,0")

  // THE GROUND — every tile's state, ONE store per depth, keyed by the tile's
  // GLOBAL coord on that depth's lattice: whether it's discovered, the walls on
  // its sides (6 bits), how worn in it is, and any stored type. Board land and
  // river file alike; no board is asked where a tile's state lives.
  const grounds = []
  const groundAt = d => grounds[d] || (grounds[d] = { discovered: new Set(), walls: {}, worn: {}, types: {} })
  groundAt(BASE_DEPTH).discovered.add("0,0") // the home (base) centre starts known; the rest is fog
  groundAt(0).discovered.add("0,0") // …and the home tile itself is known at the parent scale (we live in it)

  let energy = SEED_MIN // shared across levels; spent going out, refills only by resting home
  let fed = 0 // minutes EATEN into today's window (RULES 37) — the budget reads dayStart + fed, so the clock only ever runs forward
  let wakeAt = 0 // the minute of the day you woke: 00:00 until the budget outgrows WAKE_CAP, then later by what it runs past (see wakeNext)
  let mealAt = HUNGER_MAX // the minute of the day the next meal is DUE — waking sets it HUNGER_MAX out, and every bite pushes it on by its own nourishment

  // Discovery FEEDS the day: every interior tile you uncover — HOME INCLUDED —
  // ADDS a minute to the NEXT day's budget (the seed minute bootstraps day one,
  // so the very first tile you find already pays). Clearing the home board (its
  // 60 non-centre tiles) lifts you from the seed to 61; past the gate each
  // outside tile carries the budget onward toward the full day (FREE_CAP).
  // Derived from the discovery ratchets (never snapshotted, so replay-safe):
  // the board tiles found on the boards' lattice — rivers and centres earn
  // nothing.
  const tilesFound = () => {
    let n = 0
    for (const k of groundAt(MAX_DEPTH).discovered) {
      const geo = boardGeo(Hex.fromKey(k), MAX_DEPTH)
      if (geo && geo !== "river" && (geo.local[0] || geo.local[1])) n++
    }
    return n
  }
  const dailyBudget = () => Math.min(FREE_CAP, SEED_MIN + tilesFound())
  let learned = {} // skill → xp, grown by LESSON actions — nurture; replays from the log like everything else
  let given = {} // skill → EDGES taught away: teaching drains the shape a lesson fills (log-derived)
  let practiced = {} // action kind → count (a step, a scout…) — practice levels derive from it (log-derived)
  let taught = {} // npc board key → { skill → NET edges in }: +1 per edge you teach them, −1 per lesson they give below MASTERY (log-derived)
  let inventory = {} // resource/item → count on your back (log-derived, never serialized)
  let gatheredAt = {} // spot (tile|resource) → world-minute of its last take (a hunt's regrow clock; log-derived)
  let worked = {} // spot (tile|resource) → { n, day }: the gathers on its count and the day of the last (RULES 59; log-derived)
  let stash = {} // GLOBAL tile key → { [item]: [{at}] } — every tile is a storage cell, and holds as MANY KINDS as you put there (log-derived)
  // THE INNER VOICE (lore): the FIRST time you do a thing is written down — a
  // verb, or a moment (the open gate, another board, a figure). First id →
  // { day, at (the minute of the day), lore (your lore as it was written) }, in
  // the order they happened; each one trains lore as one practice trains its
  // skill (PRACTICE_SKILL.first). Log-derived, snapshotted with the day.
  let noted = {}
  let day = 1 // current day/expedition; energy spent = minutes since waking (00:00)
  let log = [] // this day's actions in order (replay re-applies them); banked + reset on sleep
  let logMeta = [] // per-entry minutes charged, index-aligned with log — display-only, derived, never saved
  let logAt = [] // …and where each entry left you, the tile and the area (see SPOT_C), the same way
  const history = [] // past days: { day, actions, start } (for future day-navigation)
  let todayDiscovered = [] // {d, key} first discovered TODAY (depth + global key) — replay re-fogs these (display-only)
  let todayReached = [] // {tile, i} edges first reached TODAY — same journal for the edge ratchet
  let todayWorn = [] // {d, key} tile traversals TODAY — rewound for the display replay
  let replayWorn = [] // …and the replay's own re-walk of them, undone at endReplay before the lived journal is put back
  let replaying = false // suppresses logging + day-boundary side effects while a replay re-applies
  let loadingTrust = false // true only during a trusted progressive reload (see hydrateProgressive)
  let dayStart = null // snapshot of where/how this day began (set at init and on every sleep)
  let dayGhost = null // the PREVIOUS day's full walked trail, kept so it can be shown as a faint ghost to retrace

  // Levels. Below the top everything is bookkeeping: `player` on a lower
  // level is the parent hex the level above lives in, `trail` its committed
  // parent-scale path (the reserve prices its legs). On the TOP level player /
  // entry / trail are GLOBAL lattice coordinates.
  const frame = (tile, hexKey, o) => ({
    tile, // the current/last board's world node (top) or this level's node
    key: hexKey, // hex key inside the parent tile (null for the root)
    isBase: false,
    entry: [0, 0],
    player: [0, 0],
    trail: [[0, 0]],
    cost: 0,
    ...o
  })

  const stack = [
    frame(homeOutside, null, { cost: COST_BASE * SCALE_RATIO ** MAX_DEPTH }),
    frame(homeInside, "0,0", { isBase: true, cost: COST_BASE * SCALE_RATIO ** (MAX_DEPTH - 1) })
  ]

  const view = () => stack[stack.length - 1]
  const depth = () => stack.length - 1
  const parity = () => depth() % 2
  const parentOf = () => stack[depth() - 1]
  const ground = () => groundAt(depth())

  // ── the global lattice ──────────────────────────────
  // Basis: parent hex c sits at global basis(c) = c.q·b0 + c.r·b1.
  const basisOf = (d = depth()) => {
    const tbl = SUPER_TO_PARENT_DIR[d % 2]
    return { b0: SUPER[tbl.indexOf(0)], b1: SUPER[tbl.indexOf(5)] }
  }
  const boardCentre = (c, d = depth()) => {
    const { b0, b1 } = basisOf(d)
    return [c[0] * b0[0] + c[1] * b1[0], c[0] * b0[1] + c[1] * b1[1]]
  }

  // Which board a global hex falls in — or that it's river — is PURE lattice
  // math per depth: memoised forever (the node lookup stays live below, since
  // children appear lazily). This is the hottest call in the sim — every wall
  // check, type lookup and neighbour walk lands here.
  const geoCache = new Map() // "depth:q,r" → { c, centre, local } | "river" | null
  function boardGeo(g, d = depth()) {
    const ck = d + ":" + key(g)
    const hit = geoCache.get(ck)
    if (hit !== undefined) return hit
    const { b0, b1 } = basisOf(d)
    const det = b0[0] * b1[1] - b1[0] * b0[1]
    const pf = [(g[0] * b1[1] - g[1] * b1[0]) / det, (g[1] * b0[0] - g[0] * b0[1]) / det]
    const pc = Hex.round(pf[0], pf[1])
    let out = null
    let banks = 0
    for (const c of [pc, ...Hex.neighbors(pc)]) {
      const info = boardInfo(c)
      if (!info) continue // boards exist only over the net
      const centre = boardCentre(c, d)
      const dist = Hex.distance(g, centre)
      if (dist > RIVER_RING) continue
      const local = [g[0] - centre[0], g[1] - centre[1]]
      const bite = biteOf(info)
      if (bite && bite.has(key(local))) continue // a pentagon's wedge: void, nobody's
      if (dist <= RINGS) {
        out = { c, centre, local }
        break
      }
      if (riversOf(info).has(key(local))) banks++ // on an edge of this board that carries its river
    }
    // a river tile is any board's: one bank is enough, and a torn river has only one
    if (!out && banks >= 1) out = "river"
    geoCache.set(ck, out)
    return out
  }

  // The board global hex g falls in: { c: parent hex, centre, local, node? } or null.
  function boardOf(g) {
    const geo = boardGeo(g)
    if (!geo || geo === "river") return null
    return { c: geo.c, centre: geo.centre, local: geo.local, node: parentOf().tile.children[key(geo.c)] }
  }

  // Is g a tile of the map at all? ANY global coordinate — unbounded, no
  // frames, no rings.
  function onMap(g) {
    if (depth() <= BASE_DEPTH) return depth() === BASE_DEPTH ? !!boardInfo(g) : Hex.length(g) <= RINGS
    return !!boardGeo(g)
  }

  const boardHexOf = g => boardOf(g)?.c ?? null
  const boardCentreOf = g => boardOf(g)?.centre ?? null

  // The tiles found on board c (its centre included).
  const foundOn = c => {
    const centre = boardCentre(c)
    let n = 0
    for (const l of Hex.range(RINGS)) {
      const g = [centre[0] + l[0], centre[1] + l[1]]
      const b = boardOf(g)
      if (b && eq(b.c, c) && isDiscovered(g)) n++
    }
    return n
  }

  // ── discovery journals (the ratchet never shrinks; the journal is what
  //    replay may re-fog, display-only) ────────────────
  function journalDiscover(k, d = depth()) {
    const found = groundAt(d).discovered
    if (found.has(k)) return
    if (!todayDiscovered.some(e => e.d === d && e.key === k)) todayDiscovered.push({ d, key: k })
    found.add(k)
    worldStamp++
    if (d === MAX_DEPTH) crumbleFrom(k)
    openGateIfDue() // …the last tile might be the one that lets you out — if you are standing on the door
  }
  // HOME'S WALLS CRUMBLE FROM AFAR, EDGE BY EDGE (RULES 81, 93). Every outward
  // wall edge of the home board looks straight out from home's centre, through
  // the middle of that edge, to the LAST tile of the map on that line — past any
  // void the line crosses on the way. Discovering that far tile fells that one
  // edge, for good, and the edge leaves the gate's kit (WALL_DROP) on its tile.
  // The gate's own edge is left to the gate. The world is static, so the far
  // tiles are worked out once: far key → the edges [home key, side] that look at it.
  let crumbleMap = null
  function crumbleTargets() {
    let reach = 0
    for (const bk of net.boards.keys()) reach = Math.max(reach, Hex.length(boardCentre(Hex.fromKey(bk), MAX_DEPTH)) + RIVER_RING)
    const map = new Map()
    for (const t of Hex.ring([0, 0], RINGS)) {
      for (let d = 0; d < 6; d++) {
        if (Hex.length([t[0] + DIRS[d].q, t[1] + DIRS[d].r]) <= RINGS) continue // an inner side: no wall
        if (key(t) === gateEdge.k && d === gateEdge.side) continue // the gate opens its own way
        const mq = t[0] + DIRS[d].q / 2
        const mr = t[1] + DIRS[d].r / 2
        const len = Hex.length([Math.round(mq * 2), Math.round(mr * 2)]) / 2 || 1
        let far = null
        // walk the ray out in quarter-tile steps; the nudge settles a line that runs along a tile edge
        for (let i = 0; ; i++) {
          const f = 1 + (i * 0.25) / len
          const g = Hex.round(mq * f + 1e-6, mr * f + 2e-6)
          if (Hex.length(g) > reach) break
          if (Hex.length(g) > RINGS + 1 && boardGeo(g, MAX_DEPTH)) far = g
        }
        if (!far) continue
        const fk = key(far)
        if (!map.has(fk)) map.set(fk, [])
        map.get(fk).push([key(t), d])
      }
    }
    return map
  }
  let crumbled = [] // the edges felled from afar, in order: { far, home, side } — transient, for the live shot
  function crumbleFrom(k) {
    const edges = (crumbleMap || (crumbleMap = crumbleTargets())).get(k)
    if (!edges) return
    const walls = groundAt(MAX_DEPTH).walls
    for (const [hk, d] of edges) {
      if (!((walls[hk] >> d) & 1)) continue
      walls[hk] &= ~(1 << d)
      dropKit(hk, d)
      crumbled.push({ far: Hex.fromKey(k), home: Hex.fromKey(hk), side: d })
    }
  }
  // A GATED BOARD OPENS UNDER YOUR FEET (RULES 49). Clearing it is no longer
  // enough on its own: the board must be fully discovered AND YOU MUST BE
  // STANDING ON THE DOORSTEP — the gate's own tile. Knowing the way out and
  // taking it are two different things, and the second one costs the walk over
  // there. It asks about the board you are ON, not the one just discovered, so
  // the two callers are the two ways the pair of facts can come true: you scout
  // the last tile while standing on the door, or you walk to the door with the
  // board already clear. A ratchet either way, like discovery itself — the gate
  // edge's wall bit clears for good.
  function openGateIfDue() {
    const b = boardOf(view().player)
    const tile = b && b.node
    if (!tile || !tile.gate || tile.gateOpen) return
    if (key(view().player) !== tile.gate.k) return
    if (foundOn(b.c) < tilesOf(b.c)) return
    tile.gateOpen = true
    note("gate", true)
    ground().walls[tile.gate.k] &= ~(1 << tile.gate.side)
    fellWall(tile.gate)
    worldStamp++ // the wall is the movement graph — and fellWall bumps nothing if a pile already lies there
  }
  // …AND THE WALL LEAVES A STARTING KIT: WALL_DROP, piled on the doorstep tile
  // it fell from — an ordinary stash cell from there on, taken like anything
  // else lying on the ground. It holds a raft's cord and branches.
  //
  // The pile is WORLD state, not log state, so it's planted in the day's START
  // snapshot too: a display rewind restores dayStart and re-applies the log, and
  // without this, scrubbing the day the wall fell would sweep the kit away
  // for good (the wall itself doesn't un-fall on a rewind either).
  function fellWall(gate) {
    const sk = gate.k
    if (stash[sk]) return // something already lies there — never overwrite a tile's own pile
    dropKit(sk, gate.side)
  }
  // one WALL_DROP onto the pile at tile key `sk`, beside whatever lies there,
  // and into the day's start snapshot with it (see above) — on the edge of
  // side `d`, the wall it fell from (RULES 97)
  function dropKit(sk, d) {
    const now = worldMin()
    const tri = AREA_MID[edgeOf(d)]
    for (const piles of [stash, dayStart && dayStart.stash].filter(Boolean)) {
      const s = piles[sk] || (piles[sk] = {})
      for (const [k, n] of Object.entries(WALL_DROP)) for (let i = 0; i < n; i++) (s[k] = s[k] || []).push({ at: now, tri })
    }
    worldStamp++
  }
  function journalReach(tile, i) {
    if (tile.reachedEdges.has(i)) return
    if (!todayReached.some(r => r.tile === tile && r.i === i)) todayReached.push({ tile, i })
    tile.reachedEdges.add(i)
  }
  // Walking a tile WEARS IT IN — a per-tile traversal count that cheapens it
  // next time (see wearFactor). A ratchet like the others. The display replay
  // rewinds today's wear and re-walks the day, so the re-walk must wear too —
  // a tile crossed twice in a day is cheaper the second time, live and
  // replayed alike; its increments go to replayWorn, undone at endReplay
  // before the lived journal is put back.
  function journalWorn(k, g) {
    const worn = ground().worn
    worn[k] = (worn[k] || 0) + 1
    ;(replaying ? replayWorn : todayWorn).push({ d: depth(), key: k })
    worldStamp++ // wear cheapens the tile — the reserve/route caches must re-price it
    wearBumps++ // …and only that: the movement GRAPH stands (see sweepMemo)
    if (rateMemo) rateMemo.delete(tileNum(g)), costMemo.delete(tileNum(g)) // …and every price but this tile's
  }

  // ── discovery lookups (global) ──────────────────────
  const isDiscovered = g => ground().discovered.has(key(g))

  // ── walls (per hex side, any hex) ───────────────────
  // THE WORLD'S WALL: the map ends where no tile exists, and every existing tile
  // (rivers included) WALLS its void-facing sides — so the whole map wears an
  // enclosure exactly like the home board's. Purely visual by construction:
  // steps and leaps into the void were never possible (onMap gates every
  // neighbour walk), so no replay changes. The world is static → cached per tile,
  // since wallBits rides the reach map's hot path.
  const edgeWalls = new Map()
  const edgeWallBits = g => {
    const k = key(g)
    let bits = edgeWalls.get(k)
    if (bits === undefined) {
      bits = 0
      for (let d = 0; d < 6; d++) {
        if (!onMap([g[0] + DIRS[d].q, g[1] + DIRS[d].r])) bits |= 1 << d
      }
      edgeWalls.set(k, bits)
    }
    return bits
  }
  function wallBits(g) {
    if (depth() <= BASE_DEPTH || !onMap(g)) return 0
    return (ground().walls[key(g)] || 0) | edgeWallBits(g)
  }

  // A wall on EITHER side of an edge blocks the step across it.
  const stepBlocked = (a, b, d) => ((wallBits(a) >> d) & 1) === 1 || ((wallBits(b) >> ((d + 3) % 6)) & 1) === 1

  // Neighbours the player can actually step between — global, wall-aware.
  // What you can SEE from a tile: wall-filtered adjacency, passability
  // irrelevant — you scout the sea from the shore, you just can't stand on it.
  function sightNeighbors(g) {
    const out = []
    for (let d = 0; d < 6; d++) {
      const n = [g[0] + DIRS[d].q, g[1] + DIRS[d].r]
      if (!onMap(n)) continue
      if (stepBlocked(g, n, d)) continue
      out.push(n)
    }
    return out
  }

  // A board CENTRE is not land (see landAt): it neither carries the derived
  // biome's multipliers nor its impassability — the board's own tile is
  // always plainly enterable, at base price.
  const isCentre = g => {
    const b = boardOf(g)
    return !!b && b.local[0] === 0 && b.local[1] === 0
  }
  // What you can STEP between: everything you can see. No ground refuses a
  // step — water takes a wader from its bank at any depth (RULES 75); what you
  // may do from inside it is stepsFrom's business.
  const walkNeighbors = sightNeighbors

  // ── RIVERS (RULES 30, 2026-08-03) ────────────────────────────────
  // THE ROW BETWEEN BOARDS IS RIVER. You can wade in from any shore, but the
  // water is not a road and not a crossing:
  //   • land → river   — always (it's just a step off the bank)
  //   • river → river  — NEVER. The river is not a path; each of its tiles
  //                      hangs off the land beside it, like a jetty.
  //   • river → land   — only back the way you came, or over a BRIDGE.
  // So reaching the next river tile means going back to land and stepping in
  // again, and reaching the far bank means building something. See DESIGN.md,
  // *Rivers*, for why. `stepsFrom` is the whole rule: every consumer of the movement graph
  // — routing, the reserve, retrace validation — goes through it.
  // A river is a tile TYPE: a map tile whose type reads `river`.
  // (memoised: the routing and reserve sweeps ask this of every tile they pop,
  // and the type walks the board geometry to answer. Position → water is fixed
  // for the life of the sim, so it's cached once per tile.)
  const riverMemo = new Map()
  const isRiver = g => {
    const k2 = tileNum(g)
    let r = riverMemo.get(k2)
    if (r === undefined) riverMemo.set(k2, (r = onMap(g) && typeNameAt(g) === "river"))
    return r
  }
  // a bridge is an unordered PAIR of tiles: the river tile it stands in and
  // the land tile it lands on. Log-derived, like every other bit of state.
  let bridges = new Set()
  const bridgeKey = (a, b) => [key(a), key(b)].sort().join("|")
  const hasBridge = (a, b) => bridges.has(bridgeKey(a, b))
  // THE BOATS — the raft first, the first real thing you spend timber and cord
  // on, and the kayak after it (RULES 107: as many of each as you build). A
  // boat LIVES ON THE WATER: moored at one water tile, and it only moves when
  // you're on it. Board it by stepping onto its tile from a bank; aboard, the
  // river stops being a dead end — you can navigate tile to tile and land on
  // ANY shore. Step onto land and the boat stays where you left it, which is
  // the whole game of owning them: knowing where each one is. Two on one tile,
  // you take the better (BOATS rank) and leave the other.
  let boats = [] // { at, kind, shore }: where each is moored, and the bank it lies against (null aboard, or never left) — log-derived
  let centred = false // you've stood on a board centre beyond home — it meets trade (log-derived)
  let spot = SPOT_C // which of the ten areas of the tile under you you stand on (SPOT_C; log-derived)
  // the best boat moored on tile g, or null — and its kind
  const boatAt = g => {
    let b = null
    for (const x of boats) if (eq(x.at, g) && (!b || BOATS[x.kind].rank > BOATS[b.kind].rank)) b = x
    return b
  }
  const kindAt = g => (boats.length ? boatAt(g)?.kind || null : null)
  // …the better of two kinds (either may be null)
  const better = (a, b) => (!a ? b || null : !b ? a : BOATS[b].rank > BOATS[a].rank ? b : a)
  const riding = () => kindAt(view().player) // the kind of boat under you, or null
  const aboard = () => !!riding()
  // a node's mark in the routing sweeps: afloat, and in what (see reachMap)
  const BOAT_MARK = { raft: 0.25, kayak: 0.5 }
  const markOf = k => (k ? BOAT_MARK[k] : 0)
  // NAVIGABLE WATER (RULES 75): every river tile and all the water on a board,
  // at any depth. A raft draws nothing, so the whole of it is road — the depth
  // only makes it slow (DEPTH_STEP).
  //
  // AND ON FOOT IT IS ALL ONE KIND: you can wade into any of it and stand there,
  // and from it the only ways out are the bank you came in by and a bridge.
  // That is what makes water a PLACE and not just an obstacle — you stand in it
  // to see across it, to fish it, and to BUILD on it, which is where the raft
  // comes from.
  // A BOARD CENTRE IS NEVER WATER: its derived biome can come up water like any
  // tile's, but it is the board's own tile, and every rule reads it as plain
  // ground (stepCostAt, scoutCostAt and landAt exempt it too).
  // (Memoised beside isRiver: the routing sweeps ask it of every tile they
  // touch, and terrain is fixed for the life of the sim.)
  const boardWaterMemo = new Map()
  const isBoardWater = g => {
    const k2 = tileNum(g)
    let r = boardWaterMemo.get(k2)
    if (r === undefined) boardWaterMemo.set(k2, (r = !isCentre(g) && !isRiver(g) && typeNameAt(g) === "water"))
    return r
  }
  const navMemo = new Map()
  const navWater = g => {
    const k2 = tileNum(g)
    let r = navMemo.get(k2)
    if (r === undefined) navMemo.set(k2, (r = isRiver(g) || isBoardWater(g)))
    return r
  }
  // THE CURRENT (RULES 75): RIVERS RUN TO THE SEA. A river tile's FLOW is how
  // many river tiles lie between it and the nearest one touching the sea
  // (board water below the waterline), counted along the river, and the
  // current runs down that count. Where a river touches the sea it has no
  // current, and neither has the sea; a river that never reaches it stands
  // still. Worked out one river system at a time, the first time any tile of
  // it is asked.
  const flowMemo = new Map()
  const isSea = g => isBoardWater(g) && smoothedAt(g) < WATER_LEVEL
  function flowAt(g) {
    if (!isRiver(g)) return null
    const k0 = key(g)
    if (flowMemo.has(k0)) return flowMemo.get(k0)
    const sys = [g] // every river tile this one joins
    const seen = new Set([k0])
    for (let i = 0; i < sys.length; i++)
      for (const n of sightNeighbors(sys[i]))
        if (isRiver(n) && !seen.has(key(n))) {
          seen.add(key(n))
          sys.push(n)
        }
    const dist = new Map() // …counted out from its mouths, a ring at a time
    let ring = sys.filter(t => Hex.neighbors(t).some(isSea))
    for (const t of ring) dist.set(key(t), 0)
    for (let d = 1; ring.length; d++) {
      const next = []
      for (const t of ring)
        for (const n of sightNeighbors(t))
          if (isRiver(n) && !dist.has(key(n))) {
            dist.set(key(n), d)
            next.push(n)
          }
      ring = next
    }
    for (const t of sys) flowMemo.set(key(t), dist.get(key(t)) ?? Infinity)
    return flowMemo.get(k0)
  }
  // what a boat of `kind` does to a step from a to b: only a boat steps from
  // water to water, and every such step costs its kind's step×; from one river
  // tile to the next it rides or fights the current as well
  const boatFactor = (kind, a, b) => {
    if (!a || !navWater(a) || !navWater(b)) return 1
    const k = BOATS[kind || "raft"].step
    if (!isRiver(a) || !isRiver(b)) return k
    const fa = flowAt(a)
    const fb = flowAt(b)
    if (fa === fb || fa === Infinity || fb === Infinity) return k
    return k * (fb < fa ? CURRENT_WITH : CURRENT_AGAINST)
  }
  // …and to the depth of tile g under it: the tile's price doubles a point
  // (DEPTH_STEP, in its cost); a boat that rides deep water better takes its
  // own base instead
  const deepMemo = new Map()
  const boatDeep = (kind, g) => {
    if (!kind || BOATS[kind].depth === DEPTH_STEP) return 1
    const k2 = tileNum(g)
    let d = deepMemo.get(k2)
    if (d === undefined) deepMemo.set(k2, (d = hasTerrain && boardOf(g) && !freeAt(g) && typeNameAt(g) === "water" ? Math.max(0, -elevationAt(g)) : 0))
    return d ? Math.pow(BOATS[kind].depth / DEPTH_STEP, d) : 1
  }
  // A STEP AND THE AREAS (see SPOT_C): from area `s` on tile `a` onto tile `b`,
  // the share of a's minutes and of b's it takes, and the area it lands on. A
  // plain step walks to the edge of the side it leaves by and over it, onto
  // the facing edge; a leap walks to the centre — a leap only ever sets off
  // from there — and is one step onto the landing, into its centre.
  const DIR_AT = (() => {
    const t = new Int8Array(9).fill(-1)
    DIRS.forEach((d, i) => (t[(d.q + 1) * 3 + d.r + 1] = i))
    return t
  })()
  const dirOf = (a, b) => {
    const dq = b[0] - a[0]
    const dr = b[1] - a[1]
    return dq < -1 || dq > 1 || dr < -1 || dr > 1 ? -1 : DIR_AT[(dq + 1) * 3 + dr + 1]
  }
  // WADING KEEPS TO THE SHORE: on foot in water you stand only on the edges
  // whose side touches land, and walk between them round the shore, never
  // through the middle — the diamonds and the centre are out in the stream,
  // and so is an edge that faces more water. A BRIDGE is the one way across:
  // it joins its own edge to every other you can stand on, straight over.
  // Aboard a boat the whole tile is yours (SPOT_WALK).
  const wadeMemo = new Map()
  let wadeFor = null // the bridges it was worked out with
  let wadeN = -1
  function wadeWalk(t) {
    if (wadeFor !== bridges || wadeN !== bridges.size) (wadeMemo.clear(), (wadeFor = bridges), (wadeN = bridges.size))
    const k = key(t)
    let W = wadeMemo.get(k)
    if (W) return W
    const nb = d => [t[0] + DIRS[d].q, t[1] + DIRS[d].r]
    const land = DIRS.map((_, d) => onMap(nb(d)) && !navWater(nb(d)))
    W = SPOT_WALK.map((row, i) => row.map((_, j) => (i === j ? 0 : Infinity)))
    const link = (d, e) => (W[edgeOf(d)][edgeOf(e)] = W[edgeOf(e)][edgeOf(d)] = SPOT_WALK[edgeOf(d)][edgeOf(e)])
    for (let d = 0; d < 6; d++) if (land[d] && land[(d + 1) % 6]) link(d, (d + 1) % 6)
    for (let d = 0; d < 6; d++) if (land[d] && hasBridge(t, nb(d))) for (let e = 0; e < 6; e++) if (land[e] && e !== d) link(d, e)
    for (let m = 0; m < SPOTS; m++)
      for (let i = 0; i < SPOTS; i++) for (let j = 0; j < SPOTS; j++) W[i][j] = Math.min(W[i][j], W[i][m] + W[m][j])
    wadeMemo.set(k, W)
    return W
  }
  // the walks inside tile `t`, afloat or on foot
  const walkOn = (t, afloat) => (!afloat && navWater(t) ? wadeWalk(t) : SPOT_WALK)
  const stepShares = (a, s, b, afloat = false) => {
    const W = walkOn(a, afloat)
    const d = dirOf(a, b)
    if (d < 0) return [W[s][SPOT_C] + SPOT_LEAP, SPOT_LEAP, SPOT_C]
    return [W[s][edgeOf(d)] + SPOT_HOP, SPOT_HOP, edgeOf((d + 3) % 6)]
  }
  // …priced at `rate` (a tile's charge or its cost), the boat's own factor on
  // top: [price, landing spot]. `afloat`: the kind of boat under you on `a`
  // (null on foot). A step water to water is a boat's; every other is on
  // foot, and the shoes ease each tile's share of it by that tile's stride.
  const stepOut = (a, s, b, rate, afloat = null) => {
    const [sa, sb, ns] = stepShares(a, s, b, afloat)
    if (a && navWater(a) && navWater(b))
      return [((sa ? rate(a) * sa * boatDeep(afloat, a) : 0) + rate(b) * sb * boatDeep(afloat, b)) * boatFactor(afloat, a, b), ns]
    return [(sa ? rate(a) * sa * strideAt(a) : 0) + rate(b) * sb * strideAt(b), ns]
  }
  const nodeKey = (g, s) => tileNum(g) * 16 + s // a tile and the area on it, as one number
  // the spot a route sets off from when none is given: yours if it starts where
  // you stand, else the centre
  const spotFrom = g => (eq(g, view().player) ? spot : SPOT_C)
  // Everywhere a plain step can land from `g`, given the tile you arrived
  // from. Only leaving the water is restricted, so land is unchanged.
  function stepsFrom(g, from) {
    if (kindAt(g)) return walkNeighbors(g) // aboard: navigate the water, land anywhere
    const ns = walkNeighbors(g)
    if (!navWater(g)) return ns
    // ON FOOT, IN THE WATER — river or board water alike: it is a jetty, not a
    // path. Back to the bank you waded in from, or over a bridge, and that is
    // all. (Which is what makes standing there worth something: you can look
    // across, and you can BUILD — a boat is raised from the water you're in.)
    return ns.filter(n => !navWater(n) && ((from && eq(n, from)) || hasBridge(g, n)))
  }

  // Leap targets: the six DIAGONALS (g + DIRS[i] + DIRS[i+1]) — the tile that
  // sits directly beyond the edge shared by two adjacent neighbours. The leap
  // rides that edge like a road: out through the vertex between the two
  // flankers, along their shared edge, in through the far vertex. Legal when
  // both flanking tiles are discovered walkable ground and no wall touches
  // the corridor (the two edges at each vertex, and the ridden edge itself —
  // so a gate still funnels single-file steps, never leaps). The flankers are
  // jumped OVER — never stood on, never charged; the leap prices as ONE step
  // onto the landing, so routing prefers it wherever the ground is known.
  // Chains naturally: each leap is one edge of the move graph.
  // BOARDS ONLY (RULES 38): the whole move rides DRY land — footing, both
  // flankers and the landing. A river flanker is exactly the ford RULES 30
  // refuses, board water is water too, and water footing belongs to the
  // jetty/raft rules (stepsFrom) — a leap must never bypass them.
  function leapNeighbors(g) {
    if (!LEAP) return []
    if (navWater(g)) return [] // no leaping out of the water
    const out = []
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6
      const A = [g[0] + DIRS[i].q, g[1] + DIRS[i].r]
      const B = [g[0] + DIRS[j].q, g[1] + DIRS[j].r]
      if (!onMap(A) || !onMap(B)) continue
      if (!isDiscovered(A) || !isDiscovered(B)) continue // you leap over KNOWN ground
      const t = [g[0] + DIRS[i].q + DIRS[j].q, g[1] + DIRS[i].r + DIRS[j].r]
      if (!onMap(t)) continue
      if (stepBlocked(g, A, i) || stepBlocked(g, B, j)) continue // walls pinch the exit vertex
      if (stepBlocked(A, B, (i + 2) % 6)) continue // a wall along the ridden edge
      if (stepBlocked(A, t, j) || stepBlocked(B, t, i)) continue // walls pinch the entry vertex
      // no leaping over (or onto) water — straits are for rafts and bridges
      if (navWater(A) || navWater(B) || navWater(t)) continue
      out.push(t)
    }
    return out
  }

  // Everywhere one MOVE action can land from g: plain steps + leaps. This is
  // the movement graph — routing, the reserve and retrace validation all
  // derive from it, so the power move flows through every affordability check.
  // `from` is the tile you arrived on g from; it only matters in the water
  // (see stepsFrom), where the way out is the way you came in.
  const moveNeighbors = (g, from) => [...stepsFrom(g, from), ...leapNeighbors(g)]
  // …and the same, worked out ONCE PER TILE: the sweeps visit a tile once for
  // every area of it, and its walls, its water and its leaps are the same for
  // all ten — and the same for every sweep until the world changes in any way
  // but WEAR (wear re-prices a tile, it moves no wall, no water and no ground
  // found), so the lists are kept per worldStamp less the wear in it. On foot
  // in the water the way out is the bank you came in by, so there they are
  // kept per bank. A tile's CHARGE and COST are kept the same way, keyed as
  // well on what a step itself can change — the depth, the travel skill
  // walking trains, the load — and a tile worn drops its own (journalWorn).
  let nbFor = -1
  let nbWalk = null
  let nbMove = null
  let nbFound = null
  let nbLinks = null
  let rateFor = ""
  let rateMemo = null
  let costMemo = null
  function sweepMemo() {
    const graph = worldStamp - wearBumps
    if (nbFor !== graph) (nbFor = graph), (nbWalk = new Map()), (nbMove = new Map()), (nbFound = new Map()), (nbLinks = new Map())
    const priced = graph + ":" + depth() + ":" + skillOf("travel") + ":" + loadFactor()
    if (rateFor !== priced) (rateFor = priced), (rateMemo = new Map()), (costMemo = new Map())
    const walk = nbWalk
    const move = nbMove
    const found = nbFound
    const links = nbLinks
    const rates = rateMemo
    const costs = costMemo
    // the same lists as LINKS, for the router's own loop: each neighbour with
    // its number and the side it lies across (−1, a leap)
    const linked = (k, g, list) => {
      let r = links.get(k)
      if (!r) links.set(k, (r = list.map(t => ({ t, num: tileNum(t), dir: dirOf(g, t) }))))
      return r
    }
    const memo = {
      found: g => {
        const k = tileNum(g)
        let r = found.get(k)
        if (r === undefined) found.set(k, (r = isDiscovered(g)))
        return r
      },
      walk: g => {
        const k = tileNum(g)
        let r = walk.get(k)
        if (!r) walk.set(k, (r = walkNeighbors(g)))
        return r
      },
      move: (g, from) => {
        const k = navWater(g) && !kindAt(g) ? tileNum(g) + "|" + (from ? tileNum(from) : "") : tileNum(g)
        let r = move.get(k)
        if (!r) move.set(k, (r = moveNeighbors(g, from)))
        return r
      },
      walkLinks: g => linked("w" + tileNum(g), g, memo.walk(g)),
      moveLinks: (g, from) => {
        const k = navWater(g) && !kindAt(g) ? tileNum(g) + "|" + (from ? tileNum(from) : "") : tileNum(g)
        return linked(k, g, memo.move(g, from))
      },
      // a tile's charge, and its cost, each asked once
      rate: g => {
        const k = tileNum(g)
        let r = rates.get(k)
        if (r === undefined) rates.set(k, (r = stepChargeAt(g)))
        return r
      },
      cost: g => {
        const k = tileNum(g)
        let r = costs.get(k)
        if (r === undefined) costs.set(k, (r = stepCostAt(g)))
        return r
      }
    }
    return memo
  }

  // Frontier = the player's OWN undiscovered VISIBLE neighbours. Scouting
  // stays adjacent-only — no leap-scouting, the sea counts (you see it fine).
  // Seeing FURTHER (viewing past the next row) is deliberately NOT a free
  // consequence of the scout stat; it is a tech to be earned/learned later
  // (see VISION.md — a Mind-pillar unlock), not something you have from day one.
  const isFrontier = g => !isDiscovered(g) && onMap(g) && sightNeighbors(view().player).some(n => eq(n, g))

  // Routing is one Dijkstra sweep from the player over DISCOVERED ground —
  // one graph, boards and rivers alike — minimising lexicographically:
  //   1. CHARGE (what you actually pay — free safe ground beats cheap ground)
  //   2. COST (time on the road, so free-ground ties still take the short way)
  //   3. LEAPS (a leap that saves nothing is just showing off — walk instead)
  // Cached per (world, player); routeTo unwinds prev pointers, canMove reads
  // the charge. See reachMap below (after the cost helpers it depends on).
  const ROUTE_CMP = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]

  // `want`: the area of the target to end on (none: wherever the route lands)
  function routeTo(target, want = null) {
    if (eq(target, view().player)) return [target]
    const m = reachMap()
    const end = reachAt(target, want)
    if (!end) return null
    // unwind the NODE chain (hex + afloat), keeping just the hexes
    const path = [end.at]
    for (let n = end.prev; n; n = m.get(n).prev) path.unshift(m.get(n).at)
    return path
  }

  // ── terrain (two-octave world field, both from the WORLD KEY, pure) ─────
  // BASE: one nibble per board on the PARENT grid, interpolated between board
  // centres so the macro field is continuous across rivers — the continents —
  // torn rivers included: a board on the rim blends with its globe neighbour.
  // DETAIL: per-board SHA-256 streams that tweak the base ±7.5·DETAIL — the
  // texture. Everything below is a pure function of (worldKey, position),
  // cached.
  const utf8 = s => new TextEncoder().encode(s)
  const hexOf = bytes => [...bytes].map(b => b.toString(16).padStart(2, "0")).join("")
  const unitXY = g => ({ x: Math.sqrt(3) * (g[0] + g[1] / 2), y: 1.5 * g[1] })
  const boardBase = new Map() // parent "q,r" → 0..15 (that board's base nibble)
  if (worldKey) for (const ck of net.boards.keys()) boardBase.set(ck, parseInt(hexOf(sha256(utf8(worldKey + ":base:" + ck)))[0], 16))
  const hasTerrain = !!worldKey
  const PITCH = Math.hypot(
    unitXY(boardCentre([1, 0])).x - unitXY(boardCentre([0, 0])).x,
    unitXY(boardCentre([1, 0])).y - unitXY(boardCentre([0, 0])).y
  )
  const streamCache = new Map() // parent "q,r" → 64 hex chars (the board's subkey)
  const streamOf = ck => {
    let s = streamCache.get(ck)
    if (!s) {
      s = hexOf(sha256(utf8(worldKey + ":board:" + ck)))
      streamCache.set(ck, s)
    }
    return s
  }
  const localIdx = new Map(readingOrder(RINGS).map((t, i) => [key(t), i]))
  // a board-interior tile's detail nibble — 7.5 (no tweak) without a world key
  const localNibble = b => (worldKey ? parseInt(streamOf(key(b.c))[localIdx.get(key(b.local))], 16) : 7.5)

  // ── people (every board keeps a figure; its childkey IS its identity) ──
  // The board's subkey (streamOf) doubles as a secret key: getPublicKey of it makes
  // each NPC a REAL derivable nostr identity — anyone can recompute your
  // world's people (puppets of the world, by design). Stats read from that
  // pubkey with the same rule as the player's. Home has no NPC — the player
  // is home's figure. Placement: the board's centre, for now.
  const hexToBytes = s => Uint8Array.from({ length: 32 }, (_, i) => parseInt(s.slice(2 * i, 2 * i + 2), 16))
  // ONE MASTER PER SKILL, ON THE PENTAGONS. Even inside the band, the top is
  // rare enough that a world can hold NO teacher at all for some skill — a
  // dead end you can't see or fix. So the twelve pentagon boards are each
  // raised to NPC_MAX in ONE skill, dealt from the world key: every world can
  // carry you to the band's top in everything, and finding who is the game.
  // Derived from the key, never stored — replay-safe.
  let masterMap = null
  const masterSkillAt = c => {
    if (!worldKey) return null
    if (!masterMap) {
      const boards = net.order.filter(t => (t[0] || t[1]) && boardInfo(t)?.sides === 5).map(t => t.slice()) // the pentagons, in crossing order from home
      let s = ""
      for (let i = 0; s.length < 4 * boards.length; i++) s += hexOf(sha256(utf8(worldKey + ":masters:" + i)))
      // Fisher-Yates off that stream, then the pentagons take the skills in
      // wheel order — a shuffle, so no board can be master of two
      for (let i = boards.length - 1, j = 0; i > 0; i--, j++) {
        const k2 = parseInt(s.slice(j * 4, j * 4 + 4), 16) % (i + 1)
        ;[boards[i], boards[k2]] = [boards[k2], boards[i]]
      }
      masterMap = new Map(STAT_NAMES.map((sk, i) => [key(boards[i]), sk]))
    }
    return masterMap.get(key(c)) || null
  }
  const npcCache = new Map()
  function npcAt(c) {
    if (!worldKey || !boardInfo(c)) return null
    if (c[0] === 0 && c[1] === 0) return null // home is the player's own board
    const ck = key(c)
    let npc = npcCache.get(ck)
    if (npc === undefined) {
      let seed = hexToBytes(streamOf(ck))
      let pk = null
      for (let guard = 0; guard < 8 && !pk; guard++) {
        try {
          pk = getPublicKey(seed)
        } catch {
          seed = sha256(seed) // ~2^-128 per try; deterministic fallback
        }
      }
      if (pk) {
        const pos = boardCentre(c)
        const stats = statsOf(pk)
        // squeeze their nature into the figures' band (NPC_MIN..NPC_MAX)…
        for (const s of STAT_NAMES) stats[s] = Math.max(NPC_MIN, Math.min(NPC_MAX, stats[s]))
        // …then the place bonus: their home ground raises its skill's nature,
        // but only to PLACE_CAP — one short of the band's top, so home ground
        // alone never makes a master. Math.max keeps it a LIFT: a figure
        // already at NPC_MAX by nature is not dragged down to PLACE_CAP.
        const homeSkill = BIOME_SKILL[biomeAt(pos)]
        if (homeSkill) stats[homeSkill] = Math.max(stats[homeSkill], Math.min(PLACE_CAP, stats[homeSkill] + PLACE_BONUS))
        // …and last, the master guarantee — this board's one anointed skill
        const mastery = masterSkillAt(c)
        if (mastery) stats[mastery] = NPC_MAX
        npc = { board: c.slice(), pubkey: pk, pos, stats, place: homeSkill || null, mastery: mastery || null }
      } else npc = null
      npcCache.set(ck, npc)
    }
    return npc
  }
  // combined height of an INTERIOR tile (base field ± subkey tweak)
  const combinedCache = new Map()
  function combinedAt(g) {
    const gk = key(g)
    let v = combinedCache.get(gk)
    if (v !== undefined) return v
    const b = boardGeo(g)
    if (!b || b === "river") {
      // river: the mean of its interior flanks — fields cross the water
      let s = 0
      let n = 0
      for (const d of DIRS) {
        const ng = [g[0] + d.q, g[1] + d.r]
        const nb = boardGeo(ng)
        if (nb && nb !== "river") {
          s += combinedAt(ng)
          n++
        }
      }
      v = n ? s / n : 7.5
    } else {
      const p = unitXY(g)
      let sum = 0
      let wsum = 0
      // the board itself (-1), then the cell over each side. Over a torn river
      // that cell is empty: the globe's real neighbour stands in, weighed from
      // there as if it lay on the map — the field runs on round the globe.
      const across = boardInfo(b.c).across
      for (let dir = -1; dir < 6; dir++) {
        const c = dir < 0 ? b.c : Hex.neighbor(b.c, dir)
        const bb = boardBase.get(key(c)) ?? (dir >= 0 && across[dir] ? boardBase.get(key(across[dir])) : undefined)
        if (bb === undefined) continue
        const cu = unitXY(boardCentre(c))
        const d = Math.hypot(p.x - cu.x, p.y - cu.y)
        if (d >= PITCH) continue
        const w = 1 - d / PITCH
        sum += w * bb
        wsum += w
      }
      const base = wsum ? sum / wsum : 7.5
      v = Math.max(0, Math.min(15, base + (localNibble(b) - 7.5) * DETAIL))
    }
    combinedCache.set(gk, v)
    return v
  }
  const smoothedAt = g => {
    let s = 2 * combinedAt(g)
    let n = 2
    for (const d of DIRS) {
      const ng = [g[0] + d.q, g[1] + d.r]
      if (onMap(ng)) {
        s += combinedAt(ng)
        n++
      }
    }
    return s / n
  }
  // the terrain-relevant neighbour: straight across a river if one intervenes
  // (the lattice's own geometry — terrain lies under any stored type)
  const acrossT = (g, d) => {
    let n = [g[0] + DIRS[d].q, g[1] + DIRS[d].r]
    let geo = boardGeo(n)
    if (geo === "river") {
      n = [n[0] + DIRS[d].q, n[1] + DIRS[d].r]
      geo = boardGeo(n)
    }
    return geo && geo !== "river" ? n : null
  }
  // base class: mountain (raw spikes), water (smoothed lowlands + highland
  // tarns — basins carved below a high neighbourhood), else plain
  const baseClassCache = new Map()
  function baseClassAt(g) {
    const gk = key(g)
    let v = baseClassCache.get(gk)
    if (v) return v
    const raw = combinedAt(g)
    let s = 0
    let n = 0
    for (let d = 0; d < 6; d++) {
      const ng = acrossT(g, d)
      if (!ng) continue
      s += combinedAt(ng)
      n++
    }
    const nbrAvg = n ? s / n : raw
    const tarn = nbrAvg >= TARN_FLOOR && raw <= nbrAvg - TARN_DEPTH
    v = tarn ? "water" : raw >= 12 ? "mountain" : smoothedAt(g) < WATER_LEVEL ? "water" : "plain"
    baseClassCache.set(gk, v)
    return v
  }
  // full biome: the neighbour grammar on top of the base class
  const biomeCache = new Map()
  function biomeAt(g) {
    const gk = key(g)
    let v = biomeCache.get(gk)
    if (v) return v
    const b = baseClassAt(g)
    let water = 0
    let mountain = 0
    let minNbr = 15
    for (let d = 0; d < 6; d++) {
      const ng = acrossT(g, d)
      if (!ng) continue
      const nb = baseClassAt(ng)
      if (nb === "water") water++
      if (nb === "mountain") mountain++
      minNbr = Math.min(minNbr, combinedAt(ng))
    }
    v = b
    if (b === "mountain") {
      v = localNibble(boardGeo(g)) === PEAK_NIBBLE ? "peak" : water || combinedAt(g) - minNbr >= CLIFF_DROP ? "cliff" : "mountain"
    } else if (b === "plain") {
      v = water >= 2 ? "marsh" : water ? "beach" : mountain ? "forest" : "plain"
    } else if (b === "water") {
      // the HOME board never holds open water: it must stay fully walkable
      // or the gate could never open (clear = discover all 61). Water there
      // reads as marsh — wet ground. Neighbour grammar still sees the water
      // base, so shores ring it naturally.
      const bg = boardGeo(g)
      if (bg && bg !== "river" && bg.c[0] === 0 && bg.c[1] === 0) v = "marsh"
    }
    biomeCache.set(gk, v)
    return v
  }

  // ── costs ────────────────────────────────────────────
  const stepCost = () => view().cost * MOVE_COST // move onto a known tile
  const scoutCost = () => view().cost * SCOUT_COST // reveal an adjacent tile, staying put
  // Resolve a hex's type NAME: the ground's stored sparse map first (keyed by
  // GLOBAL coord), then the derived terrain on a board, else `river` — what
  // lies between the boards. typeOf feeds costs; the renderer reads the name
  // for the land's look.
  const typeNameAt = g => {
    const stored = ground().types[key(g)]
    if (stored) return stored
    return boardOf(g) ? (hasTerrain ? biomeAt(g) : "plain") : "river"
  }
  const typeOf = g => TILE_TYPES[typeNameAt(g)]

  // ── skills in effect (nature + nurture) ─────────────────────────────
  // The player: starts at ONE in everything and learns to the full cap of 15 —
  // the key says how gifted, never where you begin. An NPC sits AT its nature,
  // which is also its ceiling (taught later).
  // edges filled by PRACTICE (doing the skill): PRACTICE_BASE actions = one edge,
  // or a kind's own PRACTICE_PER
  const practiceEdges = skill => {
    let n = 0
    for (const k in PRACTICE_SKILL) if (PRACTICE_SKILL[k] === skill) n += (practiced[k] || 0) / (PRACTICE_PER[k] || PRACTICE_BASE)
    return n
  }
  // total edges filled above nature — whole edges from LESSONS (each = 1) plus
  // fractions from PRACTICE, on the one shared shape
  const edgesOf = skill => (learned[skill] || 0) + practiceEdges(skill)
  // the LIVE progress of a skill, from ONE total-edge currency counted from
  // level 0: PLAYER_START pre-fills the edges below it, lessons/practice add
  // more, teaching drains — and the drain digs into that start like anything
  // else. No infinite well at the base: an empty shape gives up the level, all
  // the way down. The renderer draws `sides` dashed edges, `filled` of them
  // solid, the current one `partial` full.
  const skillProgress = skill => {
    if (!STAT_NAMES.includes(skill)) return { level: 0, sides: 1, filled: 0, partial: 0 }
    const base = PLAYER_START
    let prefill = 0 // the edges nature already climbed for you (levels 0..base)
    for (let l = 0; l < base; l++) prefill += edgesForLevel(l)
    const total = Math.max(0, prefill + edgesOf(skill) - (given[skill] || 0))
    const { levels, rem } = levelsFromEdges(total, 0)
    const level = Math.min(SKILL_CAP, levels)
    const sides = edgesForLevel(level) // edges of the level currently filling
    return {
      level,
      sides,
      filled: level >= SKILL_CAP ? sides : Math.min(sides, Math.floor(rem)),
      partial: level >= SKILL_CAP ? 0 : rem - Math.floor(rem)
    }
  }
  // a skill you've MET: practised once, or taught by a figure (heal, farm and
  // trade have no practice, so a lesson is the only way in). Travel is met
  // with the first step, craft and build with the first thing you pick up,
  // cook with the first food you gather or hunt, dream with the first
  // exhaustion, trade with the first board centre beyond home — their glyphs
  // are where they're done, so they can't wait to be practised.
  const pickedUp = () => !!(noted.take || noted.gather || noted.hunt)
  const pickedFood = () => Object.keys(gatheredAt).some(k => RESOURCES[k.slice(k.lastIndexOf("|") + 1)]?.food > 0)
  const skillMet = skill =>
    (skill === "travel" && !!noted.move) ||
    ((skill === "craft" || skill === "build") && pickedUp()) ||
    (skill === "cook" && pickedFood()) ||
    (skill === "dream" && !!noted.exhaustion) ||
    (skill === "trade" && centred) ||
    (learned[skill] || 0) > 0 ||
    Object.keys(PRACTICE_SKILL).some(k => PRACTICE_SKILL[k] === skill && (practiced[k] || 0) > 0)
  // nature + LEARNED/PRACTICED (edges) − TAUGHT away. Floored at 0, capped at 15.
  const skillOf = skill => (STAT_NAMES.includes(skill) ? skillProgress(skill).level : 0)
  // AN NPC SITS AT ITS NATURE. They've done this all their life — climbing from
  // one is the PLAYER's growth arc, not theirs. So their nature (banded NPC_MIN..NPC_MAX) is where they
  // begin, and the best of them can carry you to NPC_MAX.
  // TEACHING still lifts them, now ABOVE their nature toward SKILL_CAP: you
  // give up your own hard-won edges to raise a figure past what they were born
  // with. That can't leak levels back to you — `teach` demands you already
  // outrank them — so the last three levels stay something you GRIND, never
  // something you're handed. The transfer is EDGE FOR EDGE, both ways: taught[]
  // is the net of edges handed in and lessons taken out below MASTERY, on ONE
  // total-edge currency counted from level 0 like yours — their nature
  // pre-fills it, and a drain digs into it until you teach them back up.
  const npcProgress = (npc, skill) => {
    const nature = npc.stats[skill]
    let prefill = 0 // the edges their nature already climbed (levels 0..nature)
    for (let l = 0; l < nature; l++) prefill += edgesForLevel(l)
    const net = (taught[key(npc.board)] || {})[skill] || 0
    const { levels, rem } = levelsFromEdges(Math.max(0, prefill + net), 0)
    const level = Math.min(SKILL_CAP, levels)
    const sides = edgesForLevel(level)
    return {
      level,
      sides,
      filled: level >= SKILL_CAP ? sides : Math.min(sides, Math.floor(rem)),
      partial: level >= SKILL_CAP ? 0 : rem - Math.floor(rem)
    }
  }
  const npcSkill = (npc, skill) => npcProgress(npc, skill).level
  // write a first down — once, ever. One that comes of WORLD state a rewind
  // doesn't re-run (the gate, which never un-falls) is planted in the day's
  // start too, as the wall's kit is, or scrubbing that day would lose it.
  const note = (id, world = false) => {
    if (noted[id]) return
    noted[id] = { day, at: minuteOfDay(), lore: skillOf("lore") }
    practiced.first = (practiced.first || 0) + 1
    if (world && dayStart) {
      dayStart.noted = { ...(dayStart.noted || {}), [id]: noted[id] }
      dayStart.practiced = { ...(dayStart.practiced || {}), first: ((dayStart.practiced || {}).first || 0) + 1 }
    }
  }
  // the teacher at hand: the current board's figure, when within a step
  const teacherNear = () => {
    const b = boardHexOf(view().player)
    const npc = b && npcAt(b)
    return npc && Hex.distance(view().player, npc.pos) <= 1 ? npc : null
  }
  // the board's dominant biome — a figure's LAND TYPE, which decides what
  // they can craft. Tally the 60 interior tiles, most-common wins.
  const mainTypeOf = c => {
    if (!hasTerrain) return null
    const c0 = boardCentre(c)
    const tally = {}
    const bite = biteOf(boardInfo(c))
    for (const t of readingOrder(RINGS)) {
      if (!t[0] && !t[1]) continue
      if (bite && bite.has(key(t))) continue
      const b2 = typeNameAt([c0[0] + t[0], c0[1] + t[1]])
      tally[b2] = (tally[b2] || 0) + 1
    }
    return Object.keys(tally).sort((x, y) => tally[y] - tally[x])[0]
  }
  // what the nearby teacher can still teach: skills where they outrank you
  const learnable = () => {
    const npc = teacherNear()
    if (!npc) return []
    return STAT_NAMES.filter(s => npcSkill(npc, s) > skillOf(s)).map(s => ({
      skill: s,
      at: skillOf(s),
      teacher: npcSkill(npc, s)
    }))
  }

  // ── height: elevation ────────────────────────────────
  // A tile's height as the game states and prices it — ONE number, land and
  // water alike. Beach pins to the waterline: a beach can't sit higher than
  // the water it edges, so it reads WATER_LEVEL (4) whatever the field says.
  // WATER runs from 0 down: 0 at the shore … −4 at the floor, off the smoothed
  // field the water rule and the water's shading already read.
  const elevationAt = g => {
    const t = typeNameAt(g)
    return t === "water" ? waterElevationAt(g) : t === "beach" ? WATER_LEVEL : Math.round(combinedAt(g))
  }
  const waterElevationAt = g => {
    const glob = 0 - Math.max(0, Math.min(WATER_LEVEL, WATER_LEVEL - Math.round(smoothedAt(g))))
    // …but an ISOLATED pond has no sea to be level with, so the global measure is
    // meaningless for it: a mountain tarn sits far ABOVE the waterline, clamps to
    // 0, and every pond in the world reads dead flat. Measure a lone pool against
    // its OWN RIM instead — how far it lies below the land ringing it — at 2/3
    // weight, so a pond reads as a modest dip and the deepest tints stay with the
    // real sea floor. Connected water (any water neighbour) is untouched.
    if (Hex.neighbors(g).some(nb => typeNameAt(nb) === "water")) return glob
    let s = 0
    let n = 0
    for (const nb of Hex.neighbors(g)) {
      const t = typeNameAt(nb)
      if (!t || t === "water") continue
      s += combinedAt(nb)
      n++
    }
    if (!n) return glob
    // A pool only EXISTS because it sits well below its rim (a tarn needs
    // TARN_DEPTH), so the drop is never small — POND_RIM discounts that baseline
    // and only the excess counts. Most ponds land at 0 (a puddle), the deeper
    // cuts at −1, the rare sink at −2. Unrounded heights, so the gradation is
    // real rather than quantised into one bucket.
    const POND_RIM = 3
    return 0 - Math.max(0, Math.min(WATER_LEVEL, Math.round(s / n - combinedAt(g) - POND_RIM)))
  }
  // …and height works the legs EXPONENTIALLY, on top of the biome
  // multiplier: sea level (4) walks at 1×; each point above multiplies the
  // step by the elevation base — ~27× at the raw peak, a wall until the legs
  // are trained. TRAVEL (grown by walking — practice) eases the base from
  // ELEV_STEP toward ELEV_STEP_FIT at 15. Water mirrors it downward: each point
  // below its own 0 doubles a step on it (DEPTH_STEP), wading or aboard, and
  // the legs don't ease it. Rivers and unterrained boards carry no height: 1×.
  const heightFactor = g => {
    if (!hasTerrain || !boardOf(g)) return 1
    if (typeNameAt(g) === "water") return Math.pow(DEPTH_STEP, -elevationAt(g))
    const base = ELEV_STEP - (ELEV_STEP - ELEV_STEP_FIT) * (skillOf("travel") / SKILL_CAP)
    return Math.pow(base, Math.max(0, elevationAt(g) - WATER_LEVEL))
  }
  // ── the pack on your back ──────────────────────────
  // The minute of the day: what the day began with, plus what you've eaten
  // into it, minus what's left — so eating never turns the clock back.
  const minuteOfDay = () => wakeAt + (dayStart ? dayStart.energy : SEED_MIN) + fed - energy
  // World-minutes since day one (1440/day — the sleep hours pass too): the
  // regrow and spoilage clocks tick against this. Monotonic — a rest jumps
  // the day (1440) by more than any energy refill (≤60) can pull it back.
  const worldMin = () => (day - 1) * 1440 + minuteOfDay()
  // THE MEAL CLOCK (RULES 42): a minute of the day the next meal falls due.
  // Waking sets it HUNGER_MAX out — the body's own starting reserve — and from
  // there EVERY BITE PUSHES IT ON BY WHAT THE FOOD IS WORTH (RULES 47; it used
  // to restart the whole three hours whatever you ate, so a 3-minute herb
  // bought the same day a cooked hare did). What you can still spend today is
  // the lesser of the budget and the minutes until then — every affordability
  // check prices against timeLeft, so the reserve lands you at a resting
  // place before you'd go hungry, exactly as it does before the budget runs out.
  const mealDue = () => mealAt
  const hungerLeft = () => mealDue() - minuteOfDay()
  // BED IS DUE (RULES 52): WAKE_CAP after waking, the same kind of due minute
  // as the meal's — nothing pushes it, so it stands 18h past the wake
  const bedDue = () => wakeAt + WAKE_CAP
  // THE WAKE MOVES (RULES 106): a discovered budget longer than WAKE_CAP
  // can't all be spent awake — bed binds first — so every minute it runs past
  // 18h moves the next wake later by as much, up to SLEEP_MIN (06:00 at a full
  // day). Only discovery counts: what food adds to a day is not in the budget.
  const wakeNext = () => Math.max(0, Math.min(SLEEP_MIN, dailyBudget() - WAKE_CAP))
  const sleepLeft = () => bedDue() - minuteOfDay()
  const timeLeft = () => Math.min(energy, hungerLeft(), sleepLeft())
  const itemWeight = k => defOf(k)?.weight ?? 0
  const itemDef = k => defOf(k) || {}
  // ── the pack, as dated INSTANCES ────────────────────
  // inventory[k] is an ARRAY of { at } (world-minute made) — nothing else: what
  // a thing weighs, is worth and keeps for all belong to its KIND. Spoilage is a
  // DERIVED view: an instance older than
  // its shelf life (times the preserve factor of your storage) is gone —
  // it neither counts nor weighs. All log-derived, snapshot-restored.
  // WORN (RULES 77, 103): the tools you have EQUIPPED (below), and of each
  // kind you put on — the carrier, the shoes, the belt — ONE, the best you
  // carry (the most room, or `step`, the first on a tie); only what you wear
  // works: its tool, its room, its keeping, its stride. The rest are carried.
  // Raw counts, not fresh ones: nothing you wear spoils, and the keeping below
  // reads this, so it can't go through freshOf.
  // the best of a kind, lowest first: a tool by its speed, a carrier by the most room, shoes by their stride
  const bestBy = r => r.speed ?? (r.carry ? -r.carry : null) ?? (typeof r.step === "object" ? r.step.default : r.step) ?? 1
  // EQUIPPED TOOLS (RULES 103): a tool works only while EQUIPPED — in your
  // hand, the one slot you have, or on a belt, BELT_SLOTS in all — and only an
  // equipped tool weighs nothing; one in the pack is baggage. `equipped` runs
  // in equip order, the longest-held first: equipping into full slots puts
  // that one away. A tool coming into the pack takes a free slot by itself.
  let equipped = []
  const have = k => (inventory[k]?.length || 0) > 0
  const toolSlots = () => (have("belt") ? BELT_SLOTS : 1)
  const isTool = k => !!RECIPES[k]?.tool
  const syncEquipped = () => {
    equipped = equipped.filter(have)
    if (equipped.length > toolSlots()) equipped = equipped.slice(-toolSlots()) // the belt came off: the hand keeps the last
  }
  const equipFree = k => {
    syncEquipped()
    if (isTool(k) && have(k) && !equipped.includes(k) && equipped.length < toolSlots()) equipped.push(k)
  }
  // a tool coming into the pack takes a free slot; a BELT coming in fills its
  // free slots with the tools in the pack, in pack order (RULES 104)
  const onArrive = k => {
    if (isTool(k)) equipFree(k)
    else if (k === "belt") for (const t in inventory) equipFree(t)
  }
  const worn = () => {
    const by = {}
    for (const k in RECIPES) {
      const kind = RECIPES[k].tool ? null : RECIPES[k].wear // (a tool is worn only equipped)
      if (!kind || !have(k)) continue
      if (!by[kind] || bestBy(RECIPES[k]) < bestBy(RECIPES[by[kind]])) by[kind] = k
    }
    return [...equipped.filter(have), ...Object.values(by)]
  }
  const preserveFactor = () => Math.max(1, ...worn().map(k => RECIPES[k].keeps || 1))
  const shelfOf = k => {
    const s = itemDef(k).shelf
    return s ? s * preserveFactor() : Infinity
  }
  const freshOf = k => {
    const arr = inventory[k]
    if (!arr) return []
    const now = worldMin()
    const life = shelfOf(k)
    return life === Infinity ? arr : arr.filter(i => now - i.at < life)
  }
  const countOf = k => freshOf(k).length
  // THE DRYING RACK (RULES 96), at every action boundary and each morning: a
  // DRY_RAW unit lying on a rack's tile gets its clock (`dry`, the minute it
  // went up — the first boundary that finds it there), and one that has hung
  // DRY_MIN of its kind comes down as its dried kind, dated the minute it finished.
  // A fish or a hare that goes up with a salt lying on the rack takes one (`salt`),
  // hangs CURE_DRY of that and comes down cured (RULES 105)
  const dryTheRacks = () => {
    const now = worldMin()
    for (const w of works) {
      if (w.what !== "drying rack") continue
      const s = stash[stashKeyAt(w.at)]
      if (!s) continue
      for (const raw of DRY_RAW) {
        if (!s[raw]) continue
        const keep = []
        for (const i of s[raw]) {
          if (!onWork(w, i)) {
            delete i.dry // off the rack: no clock
            delete i.salt // …and the salt it took is lost with it
            keep.push(i)
            continue
          }
          if (i.dry == null) {
            i.dry = now
            // going up with a salt lying on the rack, a fish or a hare takes it (RULES 105)
            const salt = CURE_RAW.includes(raw) && (s.salt || []).find(x => onWork(w, x))
            if (salt) {
              s.salt.splice(s.salt.indexOf(salt), 1)
              if (!s.salt.length) delete s.salt
              i.salt = true
            }
          }
          const done = i.dry + dryMinOf(raw, i)
          const out = i.salt ? curedOf(raw) : driedOf(raw)
          if (done <= now) (s[out] = s[out] || []).push({ at: done, tri: triOfInst(i) })
          else keep.push(i)
        }
        if (keep.length) s[raw] = keep
        else delete s[raw]
      }
    }
  }
  // spoilage is IRREVERSIBLE: prune expired instances at every action
  // boundary (before any preserve factor can change), so gaining a basket
  // later never un-rots food already lost. Costs nothing — freshOf already
  // excluded them; this just makes the removal permanent. Deterministic:
  // worldMin is monotonic, so the same actions prune the same instances.
  const pruneSpoiled = () => {
    dryTheRacks()
    const now = worldMin()
    for (const k of Object.keys(inventory)) {
      const life = shelfOf(k)
      if (life === Infinity) continue
      inventory[k] = inventory[k].filter(i => now - i.at < life)
      if (!inventory[k].length) delete inventory[k]
    }
    // a stash keeps time too — but it's a plain cell, no preserve factor
    // (that's a CARRIED basket's trick), so stashed food rots at base shelf
    for (const sk of Object.keys(stash)) {
      for (const k of Object.keys(stash[sk])) {
        const here = works.filter(w => key(w.at) === sk)
        const on = (what, i) => here.some(w => w.what === what && onWork(w, i))
        const shelf = itemDef(k).shelf // the RAW shelf — food on a larder keeps longer
        if (!shelf) continue // …and no shelf at all means it keeps forever (wood, rock, cord)
        stash[sk][k] = stash[sk][k].filter(
          i =>
            (k === "hide" && on("tanning rack", i)) || // a hide on the rack waits for its tanning
            (DRY_RAW.includes(k) && on("drying rack", i)) || // …and food on a drying rack, for its drying
            now - i.at < shelf * (on("larder", i) || larders.some(l => key(l) === sk && !here.some(w => w.what === "larder")) ? LARDER_KEEPS : 1)
        )
        if (!stash[sk][k].length) delete stash[sk][k]
      }
      if (!Object.keys(stash[sk]).length) delete stash[sk]
    }
  }
  // THE LOAD is what the pack holds. What you WEAR — the best of each kind, the
  // one that works: a tool, the basket, the shoes — rides on you, not in it, and
  // weighs nothing toward it (RULES 85); a spare of a kind is baggage like any other.
  // An equipped TOOL is worn this way (RULES 103); one in the pack is not.
  const loadOf = () => {
    let s = 0
    for (const k in inventory) s += itemWeight(k) * countOf(k)
    for (const k of worn()) s -= itemWeight(k)
    return s
  }
  // capacity: hands + the gather skill + the basket you wear
  const carryCap = () => CARRY_BASE + skillOf("gather") + worn().reduce((s, k) => s + (RECIPES[k].carry || 0), 0)
  // the LOAD slows every step, linearly up to 2× at a full pack — through
  // the reserve, a heavy pack literally shortens how far you can go
  const loadFactor = () => 1 + Math.min(1, loadOf() / Math.max(1, carryCap()))
  // centres price at BASE: no biome multiplier, no height — the board's own
  // tile always costs one plain step (scouting one likewise skips the terrain
  // multiplier; the scout-skill discount still applies)
  // how many times you've walked ONTO this tile, and the discount that earns:
  // each prior traversal shaves WEAR_STEP off the multiplier, down to WEAR_FLOOR
  const wornAt = g => ground().worn[key(g)] || 0
  const wearFactor = g => Math.max(WEAR_FLOOR, 1 - WEAR_STEP * wornAt(g))
  const stepCostAt = g => (isCentre(g) ? stepCost() : stepCost() * typeOf(g).move * heightFactor(g) * wearFactor(g)) * loadFactor()
  // DISCOVERY IS PRICED PER RING OF TILES (RULES 32, 2026-08-03 — supersedes
  // both the smooth ramp of RULES 31 and a per-BOARD step, neither of which
  // bit). One literal hex ring outward, one more multiple:
  //
  //   ring ≤ 5  (home, and the river ringing it)   1×
  //   ring 6    (the first shore)                  2×
  //   ring 7                                       3×
  //   …and so on, a step per ring, uncapped.
  //
  // The daily budget IS your discovered tile count, so cheap scouting compounds
  // — every tile revealed buys more revealing tomorrow, and exploration ran
  // away with the game. Making distance dear is what makes SETTLING and working
  // your surroundings the better move; the scout SKILL (below) is what wins the
  // range back later, so the ladder reads: stay close, get good, then go far.
  //
  // (A cap at 3× was tried and REVERTED, 2026-08-04 — the ramp is deliberate.
  // What it costs is measured in DESIGN.md: sailing pays it hardest, since the
  // ring is distance from the world's origin and the river winds outward, so a
  // day afloat spends most of itself revealing the water ahead of the boat.)
  const scoutTierAt = g => Math.max(1, Hex.length(g) - RIVER_RING + 1)
  // the first stat that bites: scout level discounts scouting — at 15,
  // half price. Learned levels replay from the log, so charges stay exact.
  // (a boat under you prices it by its kind's `scout` — the kayak's half, RULES 107)
  const scoutCostAt = g =>
    scoutCost() * (isCentre(g) ? 1 : typeOf(g).scout) * scoutTierAt(g) * (1 - skillOf("scout") / 30) * (boats.length && riding() ? BOATS[riding()].scout : 1)
  // The safe umbrella covers safe board INTERIORS only — the river sits outside
  // the walls, so steps/scouts targeting it charge even while based at home.
  const freeAt = g => !!boardOf(g)?.node?.safe
  // Home is no longer free: every step/scout inside a safe board counts a flat
  // COST_BASE (1), tile by tile, so clearing home spans several days. Outside,
  // biome multipliers still apply.
  const stepChargeAt = g => (freeAt(g) ? COST_BASE : stepCostAt(g))
  // THE STRIDE: what the shoes you wear do to a step ON FOOT across tile `g`
  // (1 barefoot). Read per step priced, so the worn pair is memoised on the
  // world stamp — every pack change bumps it.
  let strideMemo = null
  const strideAt = g => {
    if (strideMemo?.stamp !== worldStamp) {
      const w = worn().find(k => RECIPES[k].wear === "shoes")
      strideMemo = { stamp: worldStamp, step: w ? RECIPES[w].step : 1 }
    }
    const st = strideMemo.step
    return typeof st === "object" ? (st[typeNameAt(g)] ?? st.default ?? 1) : st
  }
  const scoutChargeAt = g => (freeAt(g) ? COST_BASE : scoutCostAt(g))
  // THE BOATS ALONG A ROUTE: walk it as the move will — the boat under you comes
  // along over the water and stays where you step ashore; wading onto a tile
  // where one is moored puts you aboard the best there. `on[i]`: the kind under
  // you at path[i] (null on foot); `at[j]`: where boats[j] lies at the end.
  function rideAlong(path) {
    const at = boats.map(b => b.at)
    if (!at.length) return { on: path.map(() => null), at }
    const best = g => {
      let r = -1
      for (let j = 0; j < at.length; j++) if (eq(at[j], g) && (r < 0 || BOATS[boats[j].kind].rank > BOATS[boats[r].kind].rank)) r = j
      return r
    }
    let r = best(path[0])
    const on = [r >= 0 ? boats[r].kind : null]
    for (let i = 1; i < path.length; i++) {
      if (r >= 0 && navWater(path[i])) at[r] = path[i]
      r = navWater(path[i]) ? best(path[i]) : -1
      on.push(r >= 0 ? boats[r].kind : null)
    }
    return { on, at }
  }
  // a route's steps from spot `s0` (spotFrom by default) — each step's price at
  // `rate`, and the spot it stands on at every tile of it; a boat's steps
  // priced as its kind's, the boat carried along the water as the move carries it
  const pathSteps = (path, s0, rate = stepChargeAt) => {
    const prices = []
    const spots = [s0 ?? spotFrom(path[0])]
    const { on } = rideAlong(path)
    for (let i = 1; i < path.length; i++) {
      const [p, ns] = stepOut(path[i - 1], spots[i - 1], path[i], rate, on[i - 1])
      prices.push(p)
      spots.push(ns)
    }
    return { prices, spots, end: spots[spots.length - 1] }
  }
  const sum = a => a.reduce((x, y) => x + y, 0)
  const pathCost = (path, s0) => sum(pathSteps(path, s0, stepCostAt).prices)
  const pathCharge = (path, s0) => sum(pathSteps(path, s0).prices)
  const spotAfter = (path, s0) => pathSteps(path, s0).end

  // ── resting places & the reserve (the EXACT way to safety) ──────────
  // The world's list of places a day can end and restart from. The home
  // centre is entry ONE; future built rest spots (camps, waystations…) push
  // here. The loop stays closed: you can only continue while at least one
  // resting place is still affordably reachable — that's what makes a saved
  // state always a safe state.
  const restSpots = [[0, 0]]
  const larders = [] // the home tiles a larder stands on (log-derived, snapshot-restored)
  const works = [] // the other buildings: { what, at, plant? } (RULES 89; log-derived, snapshot-restored)
  // a tile holds MANY buildings, one of each kind (RULES 98): the one of kind
  // `what` on tile g — or, naming none, the first there
  const workAt = (g, what = null) => works.find(w => eq(w.at, g) && (!what || w.what === what)) || null
  const fireAt = g => workAt(g, "cooking fire")
  const gardenAt = g => workAt(g, "garden plot")
  // does a unit lying on its tile lie ON building w — on one of its triangles?
  // (a building from before they had any covers its whole tile)
  const onWork = (w, i) => !w.tris || w.tris.includes(triOfInst(i))

  // The reserve is the true cheapest cost of walking from a position to the
  // NEAREST resting place over discovered ground — one multi-source Dijkstra
  // seeded at every rest spot (edge weight = the charge of the tile stepped
  // onto, going spot-ward), cached until the world or the spot list changes.
  // This makes never-strandable LITERAL: at energy == reserve the trip to
  // safety is affordable to the minute, every minute.
  let worldStamp = 0 // bumped on discovery/wall changes — invalidates the map
  let wearBumps = 0 // …the share of those bumps that were wear alone (see sweepMemo)
  let reserveCache = { stamp: -1, spots: 0, map: null }

  // The way home, swept BACKWARDS from every resting place over SPOTS (a tile
  // and where in it you stand, nodeKey): `dist` is seeded with the spots that
  // are already home (cost 0) and `q` with the same, as [d, tile, spot], and
  // the sweep relaxes outward — each step into (cur, sc) from every spot of
  // the tile it comes from. Split out so the map can be grown a second time
  // from new seeds — the boats (see reserveMap).
  function sweepHome(dist, q) {
    const nb = sweepMemo()
    const up = i => {
      for (let p; i && q[(p = (i - 1) >> 1)][0] > q[i][0]; i = p) [q[p], q[i]] = [q[i], q[p]]
    }
    const down = () => {
      for (let i = 0; ; ) {
        let m = i
        const l = 2 * i + 1
        if (l < q.length && q[l][0] < q[m][0]) m = l
        if (l + 1 < q.length && q[l + 1][0] < q[m][0]) m = l + 1
        if (m === i) break
        ;[q[m], q[i]] = [q[i], q[m]]
        i = m
      }
    }
    while (q.length) {
      const [d, cur, sc] = q[0]
      const last = q.pop()
      if (q.length) {
        q[0] = last
        down()
      }
      if (d > (dist.get(nodeKey(cur, sc)) ?? Infinity)) continue
      // THE WAY HOME CROSSES WATER ONLY ON A BRIDGE. Passing `null` for the
      // tile-you-came-from is what says so: a river tile then offers only its
      // bridged banks, never the wade-back-out edge (that one depends on how
      // you got in, which a sweep from home can't know — the call sites price
      // it with returnVia instead).
      for (const n of nb.move(cur, null)) {
        if (!nb.found(n)) continue // the way home runs over known ground
        // the step from n onto cur, priced as stepOut prices it from each area
        // of n — where it lands is the step's own, whatever area it set off from
        const dir = dirOf(n, cur)
        if ((dir < 0 ? SPOT_C : edgeOf((dir + 3) % 6)) !== sc) continue
        const W = walkOn(n, false)
        const ra = nb.rate(n)
        const rb = nb.rate(cur)
        const sb = dir < 0 ? SPOT_LEAP : SPOT_HOP
        // water to water is a boat's step; any other is on foot, eased tile by tile by the shoes
        const boatStep = navWater(n) && navWater(cur)
        const bk = boatStep ? better(kindAt(n), kindAt(cur)) : null
        const f = boatStep ? boatFactor(bk, n, cur) : 1
        const fa = boatStep ? f * boatDeep(bk, n) : strideAt(n)
        const fb = boatStep ? f * boatDeep(bk, cur) : strideAt(cur)
        for (let s = 0; s < SPOTS; s++) {
          const sa = dir < 0 ? W[s][SPOT_C] + SPOT_LEAP : W[s][edgeOf(dir)] + SPOT_HOP
          const nd = d + (sa ? ra * sa * fa : 0) + rb * sb * fb
          const nk = nodeKey(n, s)
          if (nd < (dist.get(nk) ?? Infinity)) {
            dist.set(nk, nd)
            q.push([nd, n, s])
            up(q.length - 1)
          }
        }
      }
    }
    return dist
  }
  // THE HEADS OF THE SWEEP — where a day may end. Home is slept on only in its
  // middle (SPOT_C), so each of its other areas is home at the walk there; a
  // camp is slept on from any of its areas. Cheapest first, as the heap wants.
  const restHeads = () =>
    restSpots
      .flatMap((t, i) => Array.from({ length: SPOTS }, (_, s) => [i ? 0 : legPrice(t, s, SPOT_C, false), t, s]))
      .sort((x, y) => x[0] - y[0])
  // …and whether you stand on one now
  const atBed = () => {
    const p = view().player
    return eq(p, restSpots[0]) ? spot === SPOT_C : restSpots.some(sp => eq(sp, p))
  }

  // THE WAY HOME ON FOOT — rest spots only, walking and bridges. This is the
  // map the water route reads (riverReserve), so it must never itself depend on
  // the boats: pricing a sail home off a shore whose own way home is that same
  // sail would be counting the one boat twice.
  let reserveBaseCache = { stamp: -1, spots: 0, map: null }
  function reserveBase() {
    if (reserveBaseCache.stamp === worldStamp && reserveBaseCache.spots === restSpots.length) return reserveBaseCache.map
    const heads = restHeads()
    const map = sweepHome(new Map(heads.map(([d, t, s]) => [nodeKey(t, s), d])), heads)
    reserveBaseCache = { stamp: worldStamp, spots: restSpots.length, map }
    return map
  }
  // …AND THE WAY HOME WITH THE BOATS. Ashore on the far side, the walk home runs
  // back to the water, boards a boat where it's moored, punts to a shore that
  // knows the way, and walks from there — so each boat's tile is another SOURCE
  // for the sweep, priced at what the water route costs from it in that boat.
  // Without this the whole far bank reads as unreachable-from-home and the
  // reserve refuses to let you off at all: you could sail anywhere and land nowhere.
  function reserveMap() {
    if (reserveCache.stamp === worldStamp && reserveCache.spots === restSpots.length) return reserveCache.map
    const base = reserveBase()
    let map = base
    if (boats.length) {
      const heads = []
      for (const b of boats) {
        if (!isDiscovered(b.at) || boatAt(b.at) !== b) continue // the best boat on a tile speaks for it
        for (let s = 0; s < SPOTS; s++) {
          const w = riverReserve(b.at, s, b.kind)
          if (w < Infinity && w < (base.get(nodeKey(b.at, s)) ?? Infinity)) heads.push([w, b.at, s])
        }
      }
      if (heads.length) {
        map = new Map(base)
        for (const [w, t, s] of heads) map.set(nodeKey(t, s), w)
        sweepHome(map, heads)
      }
    }
    reserveCache = { stamp: worldStamp, spots: restSpots.length, map }
    return map
  }

  // THE WAY HOME BY WATER. Aboard a boat the river is a network again, so the
  // reserve from a river tile is: navigate to the cheapest tile with a landable
  // bank, step ashore, then walk. A Dijkstra over the WATER only (rivers, lakes
  // and the sea), riding the current, reading the land reserve at every shore
  // it touches. The boat travels with you, which is exactly why this is allowed
  // to cross — priced as its `kind` (the best moored at `from` by default).
  const raftCache = new Map() // nodeKey + mark → reserve by water, per sweep stamp
  let raftCacheStamp = -1
  function riverReserve(from, s0 = spotFrom(from), kind = kindAt(from) || "raft") {
    if (raftCacheStamp !== worldStamp) (raftCache.clear(), (raftCacheStamp = worldStamp))
    const fk = nodeKey(from, s0)
    const memo = raftCache.get(fk + markOf(kind))
    if (memo !== undefined) return memo
    const land = reserveBase() // the walking map — see reserveBase on why not the raft's
    const dist = new Map([[fk, 0]])
    const q = [[0, from, s0]] // min-heap on [0], lazy deletion
    const up = i => {
      for (let p; i && q[(p = (i - 1) >> 1)][0] > q[i][0]; i = p) [q[p], q[i]] = [q[i], q[p]]
    }
    const pop = () => {
      const top = q[0]
      const last = q.pop()
      if (q.length) {
        q[0] = last
        for (let i = 0; ; ) {
          let m = i
          const l = 2 * i + 1
          if (l < q.length && q[l][0] < q[m][0]) m = l
          if (l + 1 < q.length && q[l + 1][0] < q[m][0]) m = l + 1
          if (m === i) break
          ;[q[m], q[i]] = [q[i], q[m]]
          i = m
        }
      }
      return top
    }
    let best = Infinity
    const nb = sweepMemo()
    while (q.length) {
      const [d, cur, s] = pop()
      if (d > (dist.get(nodeKey(cur, s)) ?? Infinity) || d >= best) continue
      for (const n of nb.walk(cur)) {
        if (!isDiscovered(n)) continue
        const [p, ns] = stepOut(cur, s, n, nb.rate, kind)
        if (navWater(n)) {
          const nd = d + p
          if (nd < (dist.get(nodeKey(n, ns)) ?? Infinity)) {
            dist.set(nodeKey(n, ns), nd)
            q.push([nd, n, ns])
            up(q.length - 1)
          }
        } else {
          const home = land.get(nodeKey(n, ns)) // a shore that knows the way home
          if (home != null) best = Math.min(best, d + p + home)
        }
      }
    }
    raftCache.set(fk + markOf(kind), best)
    return best
  }

  // Standing IN a river you are not on the way home — you're off it, in the
  // water. The reserve is the step back onto a bank you may use (the one you
  // waded in from, or one a bridge reaches) plus the way home from there. With
  // a boat under you, it's the water route instead.
  //
  // `afloat` says which boat would be under you AT g (null: none) — and callers that
  // price a HYPOTHETICAL arrival (canMove, viaValid, retAfterPath) must pass
  // what their own route says, explicitly. The default is the LIVE rule (g is
  // where you stand), and it is WRONG for a hypothetical: it reads aboard()
  // off the current player, so pricing a route that steps OFF the raft onto
  // land and wades into other water answered with the sail-away reserve for a
  // tile you'd reach raftless. That undercount let a move commit whose true
  // wade-out reserve exceeded the energy left — the stranding of 2026-08-31
  // (lab/stranded-save.json, day 24: aboard at [-7,-8], landed [-4,-10] with
  // 23.9 energy against a 39.4 reserve).
  // `s` is the spot you'd stand on at g (spotFrom by default) — the same rule
  // as `afloat`: a hypothetical arrival passes its own route's landing spot.
  const returnVia = (g, from, afloat = better(kindAt(g), aboard() && navWater(g) ? riding() : null), s = spotFrom(g)) => {
    if (afloat) return riverReserve(g, s, afloat)
    let best = Infinity
    for (const n of stepsFrom(g, from)) {
      const [p, ns] = stepOut(g, s, n, stepChargeAt)
      const d = reserveMap().get(nodeKey(n, ns))
      if (d != null) best = Math.min(best, p + d)
    }
    return best
  }
  // …so a river tile has no reserve of its own: ask returnVia, which needs to
  // know which bank you'd be leaving by.
  const returnFrom = (pos, s = spotFrom(pos)) => (navWater(pos) ? Infinity : reserveMap().get(nodeKey(pos, s)) ?? Infinity)
  // THE RESERVE FROM A LAND ARRIVAL (2026-08-10, generalised the same day: the
  // first cut only priced routes whose FINAL step came off the raft, so a
  // target one tile further inland was refused all over again). A route that
  // rides a boat takes its MOORING with it, and the standing reserveMap —
  // boats seeded where they float TODAY — can neither see the new mooring nor
  // be trusted about the old one. So a land target is priced two ways, cheaper wins:
  //   • the WALK home — reserveMap when the route leaves the boats alone,
  //     reserveBase (boat-free) when it moves one;
  //   • the RETRACE — walk the just-arrived route back to the last tile of it
  //     a boat lies on, board it, and sail home (riverReserve). An upper bound
  //     (a cheaper walk to the mooring may exist), but always executable —
  //     and exactly the way home the far bank actually has.
  function landBack(target, path, sEnd = Array.isArray(path) ? spotAfter(path) : spotFrom(target)) {
    const ride = boats.length && Array.isArray(path) ? rideAlong(path) : null
    const moved = !!ride && ride.at.some((t, k) => !eq(t, boats[k].at))
    const walk = moved ? reserveBase().get(nodeKey(target, sEnd)) ?? Infinity : returnFrom(target, sEnd)
    if (!ride) return walk
    let j = -1
    let rk = null
    for (let i = path.length - 1; i >= 0 && j < 0; i--)
      for (let k = 0; k < boats.length; k++)
        if (eq(ride.at[k], path[i])) {
          j = i
          rk = better(rk, boats[k].kind)
        }
    if (j < 0) return walk // the route never comes by a boat — the walk map already knows best
    let rev = 0
    let s = sEnd
    for (let i = path.length - 2; i >= j; i--) {
      const [p, ns] = stepOut(path[i + 1], s, path[i], stepChargeAt)
      rev += p
      s = ns
    }
    return Math.min(walk, rev + riverReserve(path[j], s, rk))
  }
  // the tile you stepped onto the current one from — the way back out of the water
  const cameFrom = () => {
    const t = view().trail
    return t.length > 1 ? t[t.length - 2] : null
  }
  // The reserve to walk back to the nearest rest spot — now that home costs, this
  // prices the walk to the home centre from inside home too. In the water it
  // prices the wade back out first (returnVia, by the bank you came in from).
  const returnCost = () => {
    const p = view().player
    return navWater(p) ? returnVia(p, cameFrom()) : returnFrom(p)
  }
  // A WALK INSIDE ONE TILE, from area `from` to area `to` (SPOT_WALK) at the
  // tile's own `rate` — the boat's on top, `afloat` (its kind)
  const legPrice = (t, from, to, afloat, rate = stepChargeAt) =>
    from === to ? 0 : rate(t) * walkOn(t, afloat)[from][to] * (afloat ? BOATS[afloat].step * boatDeep(afloat, t) : strideAt(t))
  // …the one you'd take inside the tile you're on, and the way home from the
  // area it leaves you on
  const standCharge = s2 => legPrice(view().player, spot, s2, riding())
  const standBack = s2 => {
    const p = view().player
    return navWater(p) ? returnVia(p, cameFrom(), undefined, s2) : returnFrom(p, s2)
  }
  const isSpot = s2 => Number.isInteger(s2) && s2 >= 0 && s2 < SPOTS
  const canStand = s2 => isSpot(s2) && s2 !== spot && standCharge(s2) + standBack(s2) <= timeLeft()
  // …and the walk a move takes inside its last tile, from the area the route
  // lands on to `want` (none: no walk)
  const legCharge = (path, want = null) =>
    want == null ? 0 : legPrice(path[path.length - 1], spotAfter(path), want, aboardAfter(path))
  // Which boat would be under you at the END of this route (null: none)? You
  // board one by stepping onto its tile and it comes along over water
  // (rideAlong; mirrors reachMap's own afloat rule — see BOAT_MARK).
  const aboardAfter = path => {
    if (!boats.length) return null
    const { on } = rideAlong(path)
    return on[on.length - 1]
  }
  // THE RESERVE AFTER ARRIVING BY THIS ROUTE. A tile alone can't answer it in the
  // water: the way out depends on the bank you came in by (returnVia) or on
  // having a boat under you (riverReserve) — which is exactly what the ROUTE
  // knows and a bare coordinate doesn't. Everything that previews a trip (the
  // clock's hover line, the in-flight walk) prices it through here, or a water
  // destination reads as Infinity and gets drawn as a way home of ZERO — the
  // reserve marker jumping forward as if the trip home were free.
  // `want` is the area the move ends on in its last tile (none: the one the
  // route lands on)
  const retAfterPath = (path, want = null) => {
    if (!Array.isArray(path) || !path.length) return Infinity
    const end = path[path.length - 1]
    const sEnd = want ?? spotAfter(path)
    if (!navWater(end)) return landBack(end, path, sEnd) // a route that rode a boat prices home through its new mooring
    const on = aboardAfter(path)
    if (on) return riverReserve(end, sEnd, on)
    // the route ends in water WITHOUT a boat — price the wade, never the sail
    return returnVia(end, path.length > 1 ? path[path.length - 2] : cameFrom(), null, sEnd)
  }

  // The way home: the shortest walk from the player to a rest spot, read off the
  // reserve map by greedily stepping to the neighbour nearest home. [player, …,
  // home]; null if home isn't reachable over known ground (or we're already there).
  function homePath() {
    // the reach map already routes shortest from the player over known ground —
    // the way home is just the route to the home centre (nearest rest spot)
    const p = routeTo(restSpots[0], SPOT_C) // …into its middle, where you sleep
    return p && p.length > 1 ? p : null
  }
  // The way home from an ARBITRARY tile (the walking player's ghost mid-move):
  // a small Dijkstra from src to the home centre over discovered ground, so the
  // way-home trail can track the player and land with them instead of snapping.
  // Display-only; never mutates state.
  function homePathFrom(src, from = null, s0 = spotFrom(src)) {
    const home = restSpots[0]
    if (eq(src, home)) return null
    // NODES, not tiles: a hex, the spot on it, and whether you're afloat on it
    // and in what (BOAT_MARK) — the same states the router sweeps, see reachMap.
    const srcOn = kindAt(src)
    const srcNode = nodeKey(src, s0) + markOf(srcOn)
    const dist = new Map([[srcNode, 0]])
    const seen = new Map([[srcNode, { at: src, on: srcOn, s: s0 }]]) // node → { hex, afloat, spot }
    const prev = new Map()
    const q = [[0, srcNode]]
    const up = i => {
      for (let p; i && q[(p = (i - 1) >> 1)][0] > q[i][0]; i = p) [q[p], q[i]] = [q[i], q[p]]
    }
    const pop = () => {
      const top = q[0]
      const last = q.pop()
      if (q.length) {
        q[0] = last
        for (let i = 0; ; ) {
          let m = i
          const l = 2 * i + 1
          if (l < q.length && q[l][0] < q[m][0]) m = l
          if (l + 1 < q.length && q[l + 1][0] < q[m][0]) m = l + 1
          if (m === i) break
          ;[q[m], q[i]] = [q[i], q[m]]
          i = m
        }
      }
      return top
    }
    let reached = null // the home node the sweep got to first
    const nb = sweepMemo()
    while (q.length) {
      const [d, node] = pop()
      const info = seen.get(node)
      if (d > (dist.get(node) ?? Infinity)) continue
      if (eq(info.at, home)) {
        // home is reached in its middle — from any other area of it, the walk there first
        if (info.s === SPOT_C) {
          reached = node
          break
        }
        const nk = nodeKey(home, SPOT_C)
        const nd = d + legPrice(home, info.s, SPOT_C, false)
        if (nd < (dist.get(nk) ?? Infinity)) {
          dist.set(nk, nd)
          seen.set(nk, { at: home, on: null, s: SPOT_C })
          prev.set(nk, node)
          q.push([nd, nk])
          up(q.length - 1)
        }
        continue
      }
      // leaving the water: only by the bank you came in from (or a bridge) —
      // for the FIRST tile that's the step that put us here. ABOARD (the raft is
      // moored where we stand, or came along with us) the whole river is open,
      // exactly as the router sees it — a way home that sails two tiles is a way
      // home, and this is the trail that draws it.
      const pv = prev.get(node)
      const cameBy = pv ? seen.get(pv).at : eq(info.at, src) ? from : null
      for (const n of info.on ? nb.walk(info.at) : nb.move(info.at, cameBy)) {
        if (!isDiscovered(n)) continue
        const nOn = navWater(n) ? better(info.on, kindAt(n)) : null
        const [p, ns] = stepOut(info.at, info.s, n, nb.rate, info.on)
        const nk = nodeKey(n, ns) + markOf(nOn)
        const nd = d + p
        if (nd < (dist.get(nk) ?? Infinity)) {
          dist.set(nk, nd)
          seen.set(nk, { at: n, on: nOn, s: ns })
          prev.set(nk, node)
          q.push([nd, nk])
          up(q.length - 1)
        }
      }
    }
    if (!reached) return null
    const path = []
    for (let cur = reached; cur; cur = prev.get(cur)) {
      const at = seen.get(cur).at
      if (!path.length || !eq(path[0], at)) path.unshift(at) // the walk to home's middle is no step
      if (cur === srcNode) break
    }
    return path.length > 1 ? path : null
  }

  // ── affordability / validity ─────────────────────────
  // The route map behind routeTo/canMove: one Dijkstra sweep from the player
  // over discovered ground, minimising (charge, cost, leaps) — see ROUTE_CMP.
  // Every entry: { charge, cost, leaps, prev, at, prevAt, on, s } for one NODE —
  // a hex, the spot on it (`s`, nodeKey) and the boat you're afloat in on it
  // (`on`, its kind, BOAT_MARK), since the spot prices the next step and the
  // boat changes what it can do. `prev` is the node you came from; `at`/`prevAt`
  // are the plain hexes, which is what routes are made of.
  let reachCache = { stamp: -1, from: "", map: null }
  function reachMap() {
    const fk = nodeKey(view().player, spot) + markOf(riding())
    if (reachCache.stamp === worldStamp && reachCache.from === fk) return reachCache.map
    // the sweep starts where you stand — and if that's IN the water, the only
    // way out is the bank you waded in from. That entry is kept BESIDE the
    // graph, not in the start node's `prev`: routeTo unwinds prev to build a
    // path, so a start node pointing at a real tile makes it walk in circles.
    const start = view().player
    const entry = cameFrom()
    const best = new Map([[fk, { charge: 0, cost: 0, leaps: 0, prev: null, at: start, prevAt: entry, on: riding(), s: spot }]])
    const price = new Map() // per-tile { charge, cost, water } for this sweep (null: not found)
    const sw = sweepMemo() // …and its neighbours, the same way
    // a tile's discovery, step price and water are sweep-stable — one record,
    // asked once, each tile gets relaxed from many sides (the hottest lines)
    const priceOf = (g, num = tileNum(g)) => {
      let pr = price.get(num)
      if (pr === undefined) {
        pr = sw.found(g) ? { c: sw.rate(g), k: sw.cost(g), w: navWater(g), s: strideAt(g) } : null
        price.set(num, pr)
      }
      return pr
    }
    // min-heap of [charge, cost, leaps, pos] under ROUTE_CMP, lazy deletion
    const q = [[0, 0, 0, fk]]
    const up = i => {
      for (let p; i && ROUTE_CMP(q[(p = (i - 1) >> 1)], q[i]) > 0; i = p) [q[p], q[i]] = [q[i], q[p]]
    }
    const down = () => {
      for (let i = 0; ; ) {
        let m = i
        const l = 2 * i + 1
        if (l < q.length && ROUTE_CMP(q[l], q[m]) < 0) m = l
        if (l + 1 < q.length && ROUTE_CMP(q[l + 1], q[m]) < 0) m = l + 1
        if (m === i) break
        ;[q[m], q[i]] = [q[i], q[m]]
        i = m
      }
    }
    while (q.length) {
      const top = q[0]
      const last = q.pop()
      if (q.length) {
        q[0] = last
        down()
      }
      const node = top[3]
      const b = best.get(node)
      if (ROUTE_CMP(top, [b.charge, b.cost, b.leaps]) > 0) continue // stale heap entry
      const cur = b.at
      // ON FOOT or ABOARD — the sweep carries both, because a boat changes
      // what a step can do. Aboard, every neighbour is open (the boat comes
      // along on the water, and moors when you step ashore); on foot, the water
      // is the dead end stepsFrom describes.
      const ns = b.on ? sw.walkLinks(cur) : sw.moveLinks(cur, eq(cur, start) ? entry : b.prevAt)
      const ci = priceOf(cur)
      const pc0 = ci ? ci.c : stepChargeAt(cur) // where you stand prices the way out of it
      const pc1 = ci ? ci.k : stepCostAt(cur)
      const curWater = ci ? ci.w : navWater(cur)
      const sc = ci ? ci.s : strideAt(cur) // the shoes' share where you stand
      const W = walkOn(cur, b.on) // the walks inside it, afloat or on foot
      const row = W[b.s]
      for (const { t: n, num, dir } of ns) {
        const pr = priceOf(n, num)
        if (!pr) continue // routes run over known ground only
        // you're aboard on the far side of this step if it lands on water and
        // either you were already aboard or a boat is moored right there (the
        // better of the two)
        const nWater = pr.w
        const nOn = nWater ? better(b.on, kindAt(n)) : null
        // the step's share of each tile, and where it lands — stepShares, laid
        // out here for the hottest loop there is: a step out over the side
        // toward n onto its facing edge, or a leap from the middle to the middle
        const sa = dir < 0 ? row[SPOT_C] + SPOT_LEAP : row[edgeOf(dir)] + SPOT_HOP
        const sb = dir < 0 ? SPOT_LEAP : SPOT_HOP
        const ns2 = dir < 0 ? SPOT_C : edgeOf((dir + 3) % 6)
        const nn = num * 16 + ns2 + markOf(nOn) // nodeKey(n, ns2)
        // afloat, the boat's price is the step's, not the tile's — off the memo;
        // on foot, the shoes ease each tile's share by its own stride
        const boatStep = curWater && nWater
        const f = boatStep ? boatFactor(b.on, cur, n) : 1
        const fa = boatStep ? f * boatDeep(b.on, cur) : sc
        const fb = boatStep ? f * boatDeep(b.on, n) : pr.s
        const e0 = top[0] + pc0 * sa * fa + pr.c * sb * fb
        const e1 = top[1] + pc1 * sa * fa + pr.k * sb * fb
        const e2 = top[2] + (dir < 0 ? 1 : 0)
        const ob = best.get(nn)
        if (!ob || (e0 - ob.charge || e1 - ob.cost || e2 - ob.leaps) < 0) {
          best.set(nn, { charge: e0, cost: e1, leaps: e2, prev: node, at: n, prevAt: cur, on: nOn, s: ns2 })
          q.push([e0, e1, e2, nn])
          up(q.length - 1)
        }
      }
    }
    reachCache = { stamp: worldStamp, from: fk, map: best }
    return best
  }
  // the route behind an entry of that map, as plain hexes
  const pathOf = e => {
    const m = reachMap()
    const path = [e.at]
    for (let n = e.prev; n; n = m.get(n).prev) path.unshift(m.get(n).at)
    return path
  }
  // …and the reserve you'd be left with on arriving by it. In the water it is
  // priced by how you'd be there: afloat, the way home BY WATER (a boat is
  // under you); on foot, the step back onto the bank you'd have come from — the
  // map says you'd arrive BOATLESS, so price the wade, never the sail. A LAND
  // arrival prices home off the route itself (landBack): a route that rides a
  // boat moves its mooring, and the way back is through where it ends up, not
  // through today's reserveMap.
  // `end` is the area you'd stand on at the last (the one the route lands on,
  // or the one a final walk takes you to).
  const backAfter = (t, e, end = e.s) =>
    navWater(t) ? (e.on ? riverReserve(t, end, e.on) : returnVia(t, e.prevAt, null, end)) : landBack(t, pathOf(e), end)
  // …what arriving by an entry costs in all — the route, and the walk inside
  // the target from the area it lands on to `want` — as [charge, cost, leaps]
  const arrival = (t, e, want) =>
    want == null
      ? [e.charge, e.cost, e.leaps]
      : [e.charge + legPrice(t, e.s, want, e.on), e.cost + legPrice(t, e.s, want, e.on, stepCostAt), e.leaps]
  // …a tile's readings in that map — each area you could land on it, afloat or
  // on foot — best first, counting the walk to `want`, among those whose way
  // home still fits the day (none fits: the one that comes closest, its trip
  // and way home together, so a route past the limit is the one it was just
  // short of it). Aboard, water goes by water, the boat along, whenever that
  // way and the way home by water fit.
  const reachAt = (t, want = null) => {
    const m = reachMap()
    const es = []
    for (let s = 0; s < SPOTS; s++)
      for (const mark of [0, BOAT_MARK.raft, BOAT_MARK.kayak]) {
        const e = m.get(nodeKey(t, s) + mark)
        if (e) es.push(e)
      }
    if (es.length < 2) return es[0] || null
    const bestOf = list => list.reduce((x, y) => (ROUTE_CMP(arrival(t, y, want), arrival(t, x, want)) < 0 ? y : x))
    const total = new Map(es.map(e => [e, arrival(t, e, want)[0] + backAfter(t, e, want ?? e.s)]))
    const fit = es.filter(e => total.get(e) <= timeLeft())
    if (aboard()) {
      const wet = fit.filter(e => e.on)
      if (wet.length) return bestOf(wet)
    }
    if (fit.length) return bestOf(fit)
    const near = es.reduce((x, y) => (total.get(y) < total.get(x) ? y : x))
    return isFinite(total.get(near)) ? near : bestOf(es)
  }

  // The ONE rule: you may go anywhere you can afford to reach AND still walk home
  // from — cost there + the reserve back within the time left. No position state,
  // no "exhausted" lock; when only homeward steps fit the budget, this alone
  // leaves them as the only legal moves. Never-strandable, and tight. `want`
  // is the area of the target to end on; on your own tile it is a walk inside it.
  function canMove(target, want = null) {
    if (!Array.isArray(target) || !onMap(target) || !isDiscovered(target)) return false
    if (want != null && !isSpot(want)) return false
    if (eq(target, view().player)) return want != null && canStand(want)
    const e = reachAt(target, want)
    if (!e) return false
    return arrival(target, e, want)[0] + backAfter(target, e, want ?? e.s) <= timeLeft()
  }

  const canScout = target => isFrontier(target) && scoutChargeAt(target) + returnCost() <= timeLeft()

  // Reserve needed to get home AFTER entering the tile under the player.
  function enterReturn() {
    const b = boardOf(view().player)
    const child = b && b.node && b.node.children[key(b.local)]
    if (child && child.safe) return 0
    let c = 0
    for (let j = 0; j < stack.length; j++) {
      c += (stack[j].trail.length - 1) * (stack[j].cost * MOVE_COST)
      if (j > BASE_DEPTH) c += stack[j - 1].cost * MOVE_COST
    }
    c += view().cost * MOVE_COST // climbing back out of the tile we enter
    return c
  }

  const canEnter = () =>
    depth() < MAX_DEPTH && !!boardOf(view().player) && !eq(view().player, view().entry) && enterReturn() <= timeLeft()

  // Undiscovered tiles adjacent to WHERE YOU SIT that you can afford to scout.
  function reachableDots() {
    const dots = new Set()
    for (const n of sightNeighbors(view().player)) {
      if (!isDiscovered(n) && canScout(n)) dots.add(key(n))
    }
    return dots
  }

  // A caller-supplied route (a walk back over your own steps, or any routed path)
  // is valid when it starts at the player, steps only between walkable neighbours
  // over discovered ground, and leaves the reserve intact — replay re-validates
  // it like a live click.
  // (`want`: the area of the target the move ends on, after a walk inside it)
  function viaValid(via, target, want = null) {
    if (!Array.isArray(via) || via.length < 2) return false
    if (want != null && !isSpot(want)) return false
    if (!eq(via[0], view().player) || !eq(via[via.length - 1], target)) return false
    // walk the route the way the move itself will, carrying the boat along the
    // water: what a step may do depends on where the boats are BY THEN
    const { on } = rideAlong(via)
    for (let i = 1; i < via.length; i++) {
      if (!isDiscovered(via[i])) return false
      const here = via[i - 1]
      const from = i > 1 ? via[i - 2] : cameFrom()
      const ok = on[i - 1] ? walkNeighbors(here).some(n => eq(n, via[i])) : moveNeighbors(here, from).some(n => eq(n, via[i]))
      if (!ok) return false
    }
    const afloatAtEnd = on[on.length - 1]
    const sEnd = want ?? spotAfter(via)
    const back = navWater(target)
      ? afloatAtEnd
        ? riverReserve(target, sEnd, afloatAtEnd)
        : returnVia(target, via[via.length - 2], null, sEnd) // the via ends boatless — price the wade, never the sail
      : landBack(target, via, sEnd) // a route that rode a boat prices home through its new mooring
    if (pathCharge(via) + legCharge(via, want) + back > timeLeft()) return false
    return true
  }

  // ── mutations (internal — only apply/dispatch reach these) ──────
  // Entering a different board is part of an ordinary step: the parent trail
  // extends/retraces, the parent tile becomes discovered, the bookkeeping
  // (current board node, camera anchor) follows. The global trail is untouched.
  function parentStep(c) {
    const parent = parentOf()
    journalDiscover(key(c), depth() - 1) // stepping into it discovers it at the parent scale
    if (c[0] || c[1]) note("board") // …and the first board that isn't home
    parent.trail.push(c) // full record at the parent scale too — no elastic erase
    parent.player = c.slice()
    const top = view()
    top.tile = childAt(parent.tile, key(c))
    top.key = key(c)
  }

  // one step of a move onto g, at the price the route was priced at before
  // the first step (the move prices the whole route up front, so what the walk
  // wears on the way never reprices it), landing on `lands`
  function stepOnto(g, price, lands) {
    const v = view()
    // THE BOAT COMES ALONG ON THE WATER, and is left behind on land: navigating
    // water → water carries the one under you; stepping ashore moors it where
    // you set off from, against the bank you stepped onto.
    const bt = boats.length ? boatAt(v.player) : null
    if (bt) {
      if (navWater(g)) {
        bt.at = g.slice()
        bt.shore = null
        worldStamp++ // where the boats are moored IS the movement graph — re-price everything
      } else bt.shore = g.slice()
    }
    v.trail.push(g) // the trail is a full record of the day's walk — backtracking appends, never erases
    energy -= price // each tile its share at its own rate — flat COST_BASE inside a safe board, biome cost outside; a boat's step its own
    v.player = g
    spot = lands
    const b = boardOf(g)
    if (b && !eq(b.c, parentOf().player)) parentStep(b.c)
    // this traversal paid full (charged above); the wear cheapens the NEXT one.
    // Home is flat (freeAt) and centres are rest spots — neither wears.
    // ONLY NOVEL GROUND TRAINS TRAVEL (RULES 26): the step practices the skill
    // only when it lands on wear-eligible ground being worn for the FIRST time —
    // exploration teaches; the daily commute over your own trails, home's flat
    // paths and the rivers teach nothing. (Moving is the commonest action —
    // ungated it outgrew every other skill.) The display replay wears as it
    // re-walks (journalWorn), so this gate reads the same on both paths.
    if (b && !freeAt(g) && !isCentre(g)) {
      if (!wornAt(g)) practiced.move = (practiced.move || 0) + 1 // novel — the step trains travel
      journalWorn(key(g), g)
    }
    if (b && isCentre(g) && (b.c[0] || b.c[1])) centred = true // a centre that isn't home's
    markReachedEdges()
    openGateIfDue() // …and arriving on the doorstep of a board you have cleared opens it
  }

  // Standing beside the river reaches those edges — a permanent ratchet.
  function markReachedEdges() {
    const b = boardOf(view().player)
    if (!b || !b.node) return
    for (const d of DIRS) {
      const n = [b.local[0] + d.q, b.local[1] + d.r]
      if (Hex.length(n) === RIVER_RING && isRiverHex(n)) {
        const lobes = riverLobesOf(n)
        if (lobes.length === 1) journalReach(b.node, lobes[0])
      }
    }
  }

  // Bank the day just walked as the ghost trail — the full breadcrumb, captured
  // before a day-advance resets it, so the next day can show it faintly to retrace.
  const bankGhost = () => {
    dayGhost = view().trail.map(t => t.slice())
  }

  // Rest — a deliberate action at the centre special tile: refill, bank the
  // day, start the next.
  function doRest() {
    bankGhost()
    const v = view()
    energy = dailyBudget()
    v.trail = [v.player.slice()]
    sleep()
  }

  // Scout: reveal an adjacent undiscovered tile without moving — board land
  // and river alike, one ground, same action, same rates.
  function doScout(target) {
    energy -= scoutChargeAt(target)
    practiced.scout = (practiced.scout || 0) + 1 // the scout trains scouting — counted AFTER pricing
    journalDiscover(key(target))
  }
  // THE CLEARS COUNT AS ONE SCOUT (RULES 72): the cheapest tile you could scout
  // from where you stand is scouted first, priced, trained and written down as
  // any scout is, so what a scout sets going still happens (day one's minute
  // runs out and the dream is met). Nothing left to scout, nothing is counted.
  function firstScout() {
    const first = sightNeighbors(view().player)
      .filter(canScout)
      .sort((p, q) => scoutChargeAt(p) - scoutChargeAt(q))[0]
    if (!first) return
    note("scout")
    doScout(first)
  }

  // ── gather / craft / build ──────────────────────────
  // What the tile under your feet yields: its biome's SET (BIOME_YIELD).
  // Centres, roads and anything off-board give nothing — and NEITHER does the
  // home board: its tiles are the identity/minimap, not land (same rule as
  // landAt), so their hidden terrain is never surfaced as a harvest. You
  // gather out in the real world, past the river.
  // ── forage NODES: not every biome tile yields. Whether a tile is a node
  // for each of its biome's resources is a DETERMINISTIC draw from the world key + coord —
  // the same world always forages the same, replay-safe. Density per
  // resource sets the rarity (plants common, metal a rare find). Biome
  // frequency × node density is the scarcity: some boards are bare of a
  // given resource by design; reach (camps) covers the gaps, not a floor.
  // A keyless dev world yields everywhere (keeps keyless play/tests simple).
  const nodeSeed = worldKey ? parseInt(worldKey.slice(0, 8), 16) >>> 0 : 0
  const isNode = (g, res) => {
    if (!worldKey) return true
    let x =
      (nodeSeed ^ Math.imul(g[0] | 0, 374761393) ^ Math.imul(g[1] | 0, 668265263) ^ Math.imul(RES_SALT[res], 2246822519)) | 0
    x = Math.imul(x ^ (x >>> 15), 2246822519)
    x = Math.imul(x ^ (x >>> 13), 3266489917)
    x = (x ^ (x >>> 16)) >>> 0
    return x / 4294967296 < NODE_DENSITY[res]
  }
  // a tile's own throw of the dice for `xs`, 0..1 — the world's, so every visit agrees
  const placeRand = (g, ...xs) => {
    let x = (nodeSeed ^ Math.imul(g[0] | 0, 374761393) ^ Math.imul(g[1] | 0, 668265263)) | 0
    for (const v of xs) {
      x = Math.imul(x ^ (v | 0), 2246822519)
      x = Math.imul(x ^ (x >>> 13), 3266489917)
      x ^= x >>> 16
    }
    return (x >>> 0) / 4294967296
  }
  // WHERE A YIELD IS ON ITS TILE (RULES 97): a plant has a triangle of its own
  // for good; an animal keeps to one area but turns up on another triangle of
  // it every morning. In water both keep to the edges you can wade to (a side
  // with land beside it), when there are any. { area, tri }
  const yieldPlace = (g, res) => {
    const garden = gardenAt(g)
    if (garden && garden.tris && garden.plant === res) return { area: triArea(garden.tris[0]), tri: garden.tris[0] } // a sown crop grows on its plot
    const wade = navWater(g) ? DIRS.map((_, d) => d).filter(d => { const n = [g[0] + DIRS[d].q, g[1] + DIRS[d].r]; return onMap(n) && !navWater(n) }).map(edgeOf) : []
    const areas = wade.length ? wade : AREA_TRIS.map((_, a) => a)
    const salt = RES_SALT[res] ?? 0
    if (RESOURCES[res]?.hunt) {
      const area = areas[Math.floor(placeRand(g, salt, 1) * areas.length)]
      const ts = AREA_TRIS[area]
      return { area, tri: ts[Math.floor(placeRand(g, salt, 2, day) * ts.length)] }
    }
    const ts = areas.flatMap(a => AREA_TRIS[a])
    const tri = ts[Math.floor(placeRand(g, salt, 3) * ts.length)]
    return { area: triArea(tri), tri }
  }
  // REAL LAND UNDERFOOT — the biome of the tile you're on, or null if it
  // isn't land at all: off-board (river), a board CENTRE (the board's own tile,
  // not land), or anywhere on HOME (its tiles are the identity/minimap — each
  // one refers to a whole board). The same three rules the public `landAt`
  // query applies, without building the whole fact card. Everything that has
  // to happen SOMEWHERE reads this: gathering, crafting (the recipe's biome)
  // and building.
  // WHERE A BUILD MAY STAND, or why not: a larder on any home tile (its centre
  // included), one to a tile; anything else on real land off home, one camp to a
  // tile. (RULES 39: real land was gatherResAt, which silently demanded a forage
  // NODE too — camps were pinned to nodes, never the intent.)
  const onHome = g => {
    const b = boardOf(g)
    return !!b && b.c[0] === 0 && b.c[1] === 0
  }
  const buildSiteWhy = (b, g, what = null, tris = null) => {
    // one of each kind to a tile (RULES 98) — and no two on one triangle
    const kind = what ? !!workAt(g, what) || (what === "larder" && larders.some(l => eq(l, g)) && !workAt(g, "larder")) : false
    const under =
      !!tris &&
      (works.some(w => eq(w.at, g) && (!w.tris || w.tris.some(t => tris.includes(t)))) ||
        (eq(g, BED_AT) && bedTris(orientOf(depth())).some(t => tris.includes(t)))) // the bed is a building too
    // A BUILDING NEEDS CLEAR GROUND (RULES 99): nothing may lie on its
    // triangles — unless its own bill takes all of it, which it spends first
    const s = tris && stash[stashKeyAt(g)]
    const cluttered = !!s && Object.keys(s).some(k => s[k].filter(i => tris.includes(triOfInst(i))).length > ((what && BUILDS[what]?.needs[k]) || 0))
    const taken = kind ? "there's one here already" : under ? "something stands there" : cluttered ? "the ground there isn't clear" : null
    if (b.home) return !onHome(g) ? "only at home" : taken
    if (b.river) return !isRiver(g) ? "only standing in a river" : taken
    if (b.land) return !(onHome(g) || (landTypeAt(g) && landTypeAt(g) !== "water")) ? "only on land" : taken
    if (!landTypeAt(g)) return "only on real land"
    if (freeAt(g) || restSpots.some(s => eq(s, g))) return "you already rest here"
    return null
  }
  // WHERE A BUILD STANDS (RULES 98): the footprint set down by the anchor it
  // names — or, naming none (the logs before), the first that fits free
  // nearest the tile's middle — on the tile you stand on
  const buildTris = a => {
    const g = view().player
    if (a.tri != null) return footprintOf(a.what, a.tri)
    for (const t of ANCHORS[a.what] || []) {
      const fp = footprintOf(a.what, t)
      if (!buildSiteWhy(BUILDS[a.what], g, a.what, fp)) return fp
    }
    return null
  }
  const landTypeAt = g => {
    const b = boardOf(g)
    if (!b || isCentre(g)) return null
    if (b.c[0] === 0 && b.c[1] === 0) return null // home is the minimap, not land
    return typeNameAt(g)
  }
  // ── streams ─────────────────────────────────────────
  // A STREAM runs along tile EDGES, corner to corner, from a board's highest
  // mountain tile down to its river — through every lake on the board lower
  // than where it rises, highest first: it runs into a lake and on out of it
  // from anywhere on the shore. It is at least STREAM_MIN edges long, taking
  // a detour where the way down is shorter. It goes downhill: every point of
  // height it has to climb costs STREAM_UPHILL steps, so it climbs only when
  // there is no way round, and otherwise takes the shortest way. It runs only
  // between two dry tiles of its board, and never over itself. A board with
  // no mountain has no stream. Home has no elevation: its stream runs from the
  // centre to the doorstep and meets the river at the gate. Pure from the
  // world — derived, never stored. A corner is the three tiles around it; an
  // edge the two.
  const STREAM_UPHILL = 8
  const STREAM_MIN = 3
  const cornerKey = ts => ts.map(key).sort().join("|")
  const edgeKey = (a, b) => [key(a), key(b)].sort().join("|")
  const cornersOf = t => DIRS.map((d, i) => [t, [t[0] + d.q, t[1] + d.r], [t[0] + DIRS[(i + 1) % 6].q, t[1] + DIRS[(i + 1) % 6].r]])
  const brookCache = new Map()
  const brookOf = c => {
    const ck = depth() + ":" + key(c)
    let out = brookCache.get(ck)
    if (out) return out
    out = { edges: new Set() }
    brookCache.set(ck, out)
    if (depth() <= BASE_DEPTH || !boardInfo(c)) return out
    const centre = boardCentre(c)
    const home = !c[0] && !c[1]
    const mine = t => {
      const b = boardOf(t)
      return !!b && eq(b.c, c)
    }
    const isLake = t => mine(t) && !isCentre(t) && typeNameAt(t) === "water"
    const dry = t => mine(t) && !isLake(t)
    const tiles = Hex.range(RINGS).map(l => [centre[0] + l[0], centre[1] + l[1]]).filter(mine)
    // where it may rise: home's centre, or the board's mountains, highest first
    const srcs = home
      ? [centre]
      : hasTerrain
        ? tiles.filter(t => !isCentre(t) && ["mountain", "peak", "cliff"].includes(typeNameAt(t))).sort((a, b) => combinedAt(b) - combinedAt(a))
        : []
    // the board's lakes: its water tiles, joined where they touch
    const lakes = []
    const inLake = new Set()
    for (const t of tiles) {
      if (!isLake(t) || inLake.has(key(t))) continue
      const lake = new Set([key(t)])
      inLake.add(key(t))
      for (const q of lake) // a Set's loop takes in what it gains on the way
        for (const n of Hex.neighbors(Hex.fromKey(q)))
          if (isLake(n) && !inLake.has(key(n))) {
            inLake.add(key(n))
            lake.add(key(n))
          }
      lakes.push(lake)
    }
    // home's stream is the gate's: it ends on the doorstep, at the river past it
    const door = home ? [centre[0] + Hex.fromKey(gateEdge.k)[0], centre[1] + Hex.fromKey(gateEdge.k)[1]] : null
    const gateRiver = door ? [door[0] + DIRS[gateEdge.side].q, door[1] + DIRS[gateEdge.side].r] : null
    const heightOf = ts => {
      if (home) return 0
      const own = ts.filter(mine)
      return own.reduce((a, t) => a + combinedAt(t), 0) / (own.length || 1)
    }
    const real = ts => ts.every(onMap)
    const atMouth = ts => ts.some(isRiver) && (!home || ts.some(t => eq(t, door)))
    // One leg, Dijkstra over (corner, edges so far up to STREAM_MIN): from the
    // `from` corners to the first corner `arrived` accepts, never into a corner
    // of an earlier leg or back over its own way. Returns the corners.
    const leg = (from, arrived, count0, used) => {
      const dist = new Map()
      const prev = new Map()
      const tilesAt = new Map()
      const open = []
      const sk = (k, n) => k + "#" + n
      for (const ts of from) {
        const k = cornerKey(ts)
        const s0 = sk(k, count0)
        dist.set(s0, 0)
        tilesAt.set(s0, ts)
        open.push(s0)
      }
      const done = new Set()
      while (open.length) {
        open.sort((a, b) => dist.get(a) - dist.get(b) || (a < b ? -1 : 1))
        const s0 = open.shift()
        if (done.has(s0)) continue
        done.add(s0)
        const ts = tilesAt.get(s0)
        const n0 = +s0.slice(s0.lastIndexOf("#") + 1)
        if (arrived(ts, n0)) {
          const path = []
          for (let x = s0; x; x = prev.get(x)) path.unshift(tilesAt.get(x))
          return path
        }
        const onWay = new Set()
        for (let x = s0; x; x = prev.get(x)) onWay.add(cornerKey(tilesAt.get(x)))
        const h = heightOf(ts)
        for (let i = 0; i < 3; i++) {
          const [a, b, far] = [ts[i], ts[(i + 1) % 3], ts[(i + 2) % 3]]
          if (!dry(a) || !dry(b)) continue // it runs between two dry tiles
          const nts = [a, b, [a[0] + b[0] - far[0], a[1] + b[1] - far[1]]] // across edge a–b
          const nk = cornerKey(nts)
          if (!real(nts) || used.has(nk) || onWay.has(nk)) continue
          const ns = sk(nk, Math.min(STREAM_MIN, n0 + 1))
          if (done.has(ns)) continue
          let step = 1 + STREAM_UPHILL * Math.max(0, heightOf(nts) - h)
          if (home && atMouth(nts) && !nts.some(t => eq(t, gateRiver))) step += 0.5 // the gate's own edge, where it can
          const nd = dist.get(s0) + step
          if (dist.has(ns) && dist.get(ns) <= nd) continue
          dist.set(ns, nd)
          prev.set(ns, s0)
          tilesAt.set(ns, nts)
          open.push(ns)
        }
      }
      return null
    }
    // the whole run from one source: into each lower lake in turn, then out
    // to the river — a lake it can't reach, or couldn't get back out of to
    // the river (a pocket against the void), is passed by
    const shoreOf = lake => {
      const out2 = []
      for (const lk of lake) for (const ts of cornersOf(Hex.fromKey(lk))) if (real(ts)) out2.push(ts)
      return out2
    }
    const run = src => {
      const used = new Set()
      const legs = []
      let from = cornersOf(src).filter(real)
      let count = 0
      const toMouth = (ts, n) => n >= STREAM_MIN && atMouth(ts)
      const take = path => {
        legs.push(path)
        for (const ts of path) used.add(cornerKey(ts))
        count = Math.min(STREAM_MIN, count + path.length - 1)
      }
      const lower = lakes
        .map(lake => ({ lake, h: [...lake].reduce((a, lk) => a + combinedAt(Hex.fromKey(lk)), 0) / lake.size }))
        .filter(l => l.h < combinedAt(src))
        .sort((a, b) => b.h - a.h)
      for (const { lake } of lower) {
        const path = leg(from, ts => ts.some(t => lake.has(key(t))), count, used)
        if (!path) continue
        // …and out again from anywhere on its shore, where the way in arrived too
        const used2 = new Set(used)
        for (const ts of path) used2.add(cornerKey(ts))
        const from2 = [path[path.length - 1], ...shoreOf(lake).filter(ts => !used2.has(cornerKey(ts)))]
        if (!leg(from2, toMouth, Math.min(STREAM_MIN, count + path.length - 1), used2)) continue
        take(path)
        from = from2
      }
      const last = leg(from, toMouth, count, used)
      if (!last) return null
      take(last)
      return legs
    }
    let legs = null
    for (const src of srcs) if ((legs = run(src))) break
    if (!legs) return out
    for (const path of legs)
      for (let i = 1; i < path.length; i++) {
        const [x, y] = path[i].filter(t => path[i - 1].some(u => eq(u, t)))
        out.edges.add(edgeKey(x, y))
      }
    return out
  }
  // which of a tile's six sides carry its board's stream, as DIR bits
  const streamBits = g => {
    const b = boardOf(g)
    if (!b) return 0
    const { edges } = brookOf(b.c)
    let bits = 0
    if (edges.size) for (let d = 0; d < 6; d++) if (edges.has(edgeKey(g, [g[0] + DIRS[d].q, g[1] + DIRS[d].r]))) bits |= 1 << d
    return bits
  }

  // ── forage & hunt (RULES 43) ────────────────────────
  // What this tile actually offers: the entries of its biome's set it is a
  // node for. FORAGE is taken by hand (gather); a HUNT needs a tool of the
  // kind the resource names on your back (hunt). Both are one TAKE: the
  // resource's minutes × the tool's speed × the verb's skill ease.
  const yieldsAt = g => {
    const garden = gardenAt(g) // a garden plot grows what was planted in it, and nothing else (RULES 89)
    if (garden) return !garden.plant || (winterOn(day) && WINTER_GONE.includes(garden.plant)) ? [] : [garden.plant] // sown, and not in winter
    const land = isRiver(g) ? "river" : landTypeAt(g)
    if (!land) return []
    const set = BIOME_YIELD[land] || []
    // a stream along one of its sides brings the fish in
    const all = !set.includes("fish") && streamBits(g) ? [...set, "fish"] : set
    return all.filter(res => isNode(g, res) && !(winterOn(day) && WINTER_GONE.includes(res)) && (res !== "salt" || bySea(g)))
  }
  // a tile with a water tile beside it — the sea or a lake, never a river (salt's ground)
  const bySea = g => DIRS.some(d => isBoardWater([g[0] + d.q, g[1] + d.r]))
  const verbOf = res => (RESOURCES[res]?.hunt ? "hunt" : "gather")
  // the tool of a KIND you wear — the best on your back, the lowest `speed` — or null
  const bestTool = kind => {
    let best = null
    for (const k in RECIPES) {
      const r = RECIPES[k]
      if (r.tool === kind && equipped.includes(k) && countOf(k) > 0 && (!best || r.speed < best.speed)) best = r // only an equipped one works (RULES 103)
    }
    return best
  }
  const toolSpeed = kind => (kind ? (bestTool(kind)?.speed ?? 1) : 1)
  // …and the KEY of the first tool of a kind on your back, by recipe order — the
  // crude one before the fine, so an upgrade takes the tool it replaces
  const carriedTool = kind => Object.keys(RECIPES).find(k => RECIPES[k].tool === kind && countOf(k) > 0) || null
  // any one of these tool KINDS on your back (a recipe's or a forage's `with`)
  // AN EDGE (RULES 91) is any tool that carries the cutter's blade: the cutter,
  // the axes, the knife — a `with: ["edge"]` asks for any of them
  const holdsEdge = () => equipped.some(k => RECIPES[k]?.edge && countOf(k) > 0)
  const holdsAny = kinds => !kinds || kinds.some(k => (k === "edge" ? holdsEdge() : !!bestTool(k)))
  // the knife eases the hand-work: cooking and crafting take KNIFE_EASE of their time with it on you
  const knifeEase = () => (bestTool("knife") ? KNIFE_EASE : 1)
  const craftMin = r => r.min * knifeEase()
  // what a recipe yields with the tools on your back: its number, or — where
  // the tool decides (`makes` a map of kind → yield) — the best held kind's;
  // holding none, the least it lists, which is what the bill promises
  const yieldOf = r => {
    if (typeof r.makes !== "object") return r.makes || 1
    const held = Object.keys(r.makes).filter(k => bestTool(k)).map(k => r.makes[k])
    return held.length ? Math.max(...held) : Math.min(...Object.values(r.makes))
  }
  // the tool a take can't happen without, when you haven't got one: a hunt's
  // tackle, or the tool a forage names (`with` — the first of them, by name)
  const lacksGear = res => {
    const d = RESOURCES[res]
    if (d?.hunt && !bestTool(d.hunt)) return d.hunt
    if (d?.with && !holdsAny(d.with)) return d.with[0]
    return null
  }
  // the level a take can't happen below, when yours is short of it — of the
  // take's own skill (salt: gather 4) — or null
  const lacksLevel = res => {
    const lv = RESOURCES[res]?.level
    return lv && skillOf(verbOf(res)) < lv ? lv : null
  }
  // the skill a take trains and is eased by: its verb's — farm in a garden plot
  const takeSkillAt = (g, res) => (gardenAt(g) ? "farm" : verbOf(res))
  const takeCostAt = (g, res) => {
    if (!yieldsAt(g).includes(res)) return Infinity
    const d = RESOURCES[res]
    return d.min * toolSpeed(d.hunt || d.tool) * (1 - skillOf(takeSkillAt(g, res)) / 30)
  }
  // each resource is its own spot on a tile — picking the berries leaves the
  // nuts alone. A hunt comes back on its regrow clock; what you gather TIRES
  // (bareDays): it's back on the day its count allows, and the count it stands
  // at is its gathers less one for every full day it has sat back untouched.
  const regrowKey = (g, res) => key(g) + "|" + res
  // a spot worked in winter tires sooner and stays bare longer
  const backDay = w => {
    const cold = winterOn(w.day)
    return w.day + bareDays(w.n, Math.max(1, skillOf(w.farm ? "farm" : "gather") - (cold ? WINTER_TIRE : 0))) * (cold ? WINTER_SLOW : 1) // a garden's count is its farmer's
  }
  // …and a hunt made in winter grows back slower: its clock runs from the minute it was taken
  const huntRegrow = (res, at) => RESOURCES[res].regrow * (winterOn(Math.floor(at / 1440) + 1) ? WINTER_SLOW : 1)
  const spotCount = (g, res) => {
    const w = worked[regrowKey(g, res)]
    return w ? Math.max(0, w.n - Math.max(0, day - Math.max(backDay(w), w.day + 1))) : 0
  }
  const takeReadyAt = (g, res) => {
    if (verbOf(res) === "hunt") {
      const at = gatheredAt[regrowKey(g, res)]
      return at == null || worldMin() - at >= huntRegrow(res, at)
    }
    const w = worked[regrowKey(g, res)]
    return !w || day >= backDay(w)
  }
  // how far a picked yield is on its way back, 0..1 — null if never picked. A
  // gathered spot runs from the take to the morning of the day it's back.
  const regrowProgress = (g, res) => {
    const at = gatheredAt[regrowKey(g, res)]
    if (at == null) return null
    if (verbOf(res) === "hunt") return (worldMin() - at) / huntRegrow(res, at)
    const w = worked[regrowKey(g, res)]
    const back = w ? (backDay(w) - 1) * 1440 : at
    return back <= at ? 1 : (worldMin() - at) / (back - at)
  }
  // FOOD IS TIME (RULES 37) — the nourishment of a kind, and what an eat of
  // `f` minutes would ACTUALLY add today: clipped by the daily ration cap and
  // by the day itself (the window can never outgrow the full day).
  const foodOf = k => itemDef(k).food || 0
  // what a bite of `f` adds to today's window: the end moves only by what the
  // pushed hunger overruns it by, hunger read no later than the end (RULES 88)
  const eatBoostOf = f => {
    const window = (dayStart ? dayStart.energy : SEED_MIN) + fed
    const gap = Math.max(0, wakeAt + window - mealAt) // hunger short of the end
    return Math.max(0, Math.min(f - gap, EAT_CAP - fed, FREE_CAP - window))
  }
  // THE POT (RULES 54): what a cook would make of `pot` ({ raw kind: units }) and
  // the first reason it can't — one reading for the kitchen's readout and the
  // cook action's own gate, so the two cannot disagree. null = not a pot at all.
  // A MEAL TAKES ONE OF EACH KIND: serving j is every kind the pot holds at
  // least j of, so 2 fish + 1 herbs is one `cooked fish + herbs` and one
  // `cooked fish` — more of a thing makes MORE MEALS, never a bigger one, and
  // every meal is a kind of its own with its worth on the kind.
  const cookPlan = pot => {
    const kinds = Object.keys(pot || {})
      .filter(k => pot[k] > 0)
      .sort()
    if (!kinds.length) return null
    if (!kinds.every(k => Number.isInteger(pot[k]) && potKind(k))) return null // fire on RAW matter only, and what seasons it
    const foods = kinds.filter(k => !RESOURCES[k].seasoning)
    if (!foods.length) return null // …and never on seasoning alone
    const servings = Math.max(...foods.map(k => pot[k])) // a SEASONING goes into a serving a unit (RULES 105): never more of it than there are servings
    const meals = []
    for (let j = 1; j <= servings; j++) {
      const k = dishOf(kinds.filter(x => pot[x] >= j))
      const m = meals.find(x => x.k === k)
      if (m) m.n++
      else meals.push({ k, n: 1 })
    }
    const cost =
      (COOK_MIN + COOK_KIND_MIN * (kinds.length - 1) + COOK_SERVING_MIN * (servings - 1)) * (1 - skillOf("cook") / 30) * knifeEase() // eased like gathering — half at 15 — and by the knife
    const fire = fireAt(view().player) // THE FIRE YOU COOK AT (RULES 94): a built cooking fire, and only that
    const fuel = fire?.fuel || 0 // …the cooks left on what's burning on it
    const burn = fuel > 0 ? 0 : COOK_FUEL // the fire wants fuel only once the last one's cooks are spent
    const fuelKind = burn ? Object.keys(FUELS).find(k => atHand(k) >= burn) || null : null // the first fuel at hand
    // THE BILL, read as a craft's is (RULES 72): the pot and the fire's fuel come
    // off the ground at your feet first, then off your back. `offPack` is kind →
    // units off your back.
    const g = view().player
    const needs = Object.fromEntries(kinds.map(k => [k, pot[k]]))
    if (fuelKind) needs[fuelKind] = burn
    const offPack = {}
    let off = 0
    for (const k in needs) {
      offPack[k] = Math.max(0, needs[k] - pileAt(g, k))
      off += offPack[k] * itemWeight(k)
    }
    const short = kinds.filter(k => atHand(k) < pot[k])
    // THE MEALS LAND ON YOUR BACK WHILE THEY FIT — and still leave the way home
    // at that load — AND AT YOUR FEET WHEN THEY DON'T: `kept` is how many of
    // them you end up carrying, in the order they're listed
    const units = meals.flatMap(m => Array(m.n).fill(m.k))
    const load = loadOf()
    const base = returnCost() / loadFactor()
    let after = load - off
    let kept = 0
    while (kept < units.length) {
      const a = after + itemWeight(units[kept])
      const cap = carryCap()
      if (a > load && (a > cap || cost + base * (1 + Math.min(1, a / Math.max(1, cap))) > timeLeft())) break
      after = a
      kept++
    }
    const why = !fire
      ? "only at a cooking fire"
      : Math.max(foods.length, kinds.length - foods.length) > skillOf("cook") // the foods and the seasonings each count against the level on their own (RULES 108)
        ? `needs cook ${Math.max(foods.length, kinds.length - foods.length)}`
        : servings > COOK_SERVINGS
          ? `skewers take ${COOK_SERVINGS} of a kind`
          : kinds.some(k => pot[k] > servings)
            ? `more ${kinds.find(k => pot[k] > servings)} than food`
            : short.length
              ? `needs ${short.map(k => `${pot[k] - atHand(k)} more ${k}`).join(" · ")}`
              : burn && !fuelKind
                ? `needs ${burn} ${Object.keys(FUELS).join(" or ")}`
                : kept < units.length && !stashKeyAt(g)
                  ? "pack full"
                  : cost + returnCost() > timeLeft()
                    ? "not enough time left"
                    : null
    return { kinds, servings, meals: meals.map(m => ({ ...m, ...itemDef(m.k) })), cost, burn, fuelKind, fuel, needs, offPack, kept, why }
  }
  const consume = (k, n) => {
    const drop = new Set(
      freshOf(k)
        .sort((a, b) => a.at - b.at)
        .slice(0, n)
    )
    inventory[k] = (inventory[k] || []).filter(x => !drop.has(x))
    if (!inventory[k].length) delete inventory[k]
  }
  const addItem = k => {
    ;(inventory[k] = inventory[k] || []).push({ at: worldMin() })
    onArrive(k)
  }
  // pull the OLDEST fresh instance of k off your back (keeps its age/wear),
  // returning it — for stashing or discarding
  // WHERE A UNIT LIES ON ITS TILE (RULES 97): its triangle — the centre's
  // middle for one put down before things lay anywhere in particular
  const triOfInst = i => i.tri ?? AREA_MID[SPOT_C]
  // A TAKE WALKS ROUND THE PILES: `n` of `k` from the tile underfoot, the
  // nearest pile holding it first, then the next nearest from there —
  // { from: [[tri, count]], cost, end } (the area it leaves you on), or null
  // when there aren't n or a pile can't be reached
  const takePlan = (k, n) => {
    const sk = stashKeyAt(view().player)
    const arr = (sk && stash[sk] && stash[sk][k]) || []
    if (!Number.isInteger(n) || n < 1 || arr.length < n) return null
    const left = new Map()
    for (const i of arr) left.set(triOfInst(i), (left.get(triOfInst(i)) || 0) + 1)
    let at = spot
    let cost = 0
    let need = n
    const from = []
    while (need > 0) {
      let best = null
      for (const [t, c] of left) {
        const w = triArea(t) === at ? 0 : legPrice(view().player, at, triArea(t), riding())
        if (!best || w < best.w || (w === best.w && t < best.t)) best = { t, c, w }
      }
      if (!isFinite(best.w)) return null
      cost += best.w
      at = triArea(best.t)
      from.push([best.t, Math.min(need, best.c)])
      need -= Math.min(need, best.c)
      left.delete(best.t)
    }
    return { from, cost, end: at }
  }
  const takeInstance = k => {
    const fresh = freshOf(k).sort((a, b) => a.at - b.at)
    if (!fresh.length) return null
    const inst = fresh[0]
    inventory[k] = inventory[k].filter(x => x !== inst)
    if (!inventory[k].length) delete inventory[k]
    return inst
  }
  // WHAT YOU PUT DOWN STAYS PUT (RULES 29, 2026-08-02 — supersedes "dropping
  // outside loses it for good"). Every tile is a storage cell: drop something
  // and it lies there, on that exact tile, until someone picks it up. Keyed by
  // GLOBAL coord, so it works the same on a board, on a river, anywhere — which
  // is what ferrying a bill needs (carry materials to a river tile, leave them,
  // come back with more). A cell holds as many kinds as you put there.
  const stashKeyAt = g => (onMap(g) ? key(g) : null)
  // how many of `item` lie on the tile underfoot, and spending them.
  // A BILL OF MATERIALS FOR WORK DONE ON THE SPOT (raft, bridge). It counts what
  // you CARRY and what LIES AT YOUR FEET alike: a raft's bill outweighs a base
  // pack, so you ferry it to the water over several trips and build from the heap
  // you made there. Spent ground-first, so the load you just put down goes before
  // the one still on your back.
  const atHand = k => countOf(k) + pileAt(view().player, k)
  const hasAll = needs => Object.keys(needs).every(k => atHand(k) >= needs[k])
  // (`first`: the triangles whose ground goes first — a building's own, RULES 99)
  const spendAll = (needs, first = null) => {
    for (const k in needs) {
      const fromGround = Math.min(needs[k], pileAt(view().player, k))
      if (fromGround) spendPile(view().player, k, fromGround, first)
      if (needs[k] > fromGround) consume(k, needs[k] - fromGround)
    }
  }
  // …and what's still missing, kind → how many short (empty = you have it all)
  const shortOf = needs => {
    const out = {}
    for (const k in needs) if (atHand(k) < needs[k]) out[k] = needs[k] - atHand(k)
    return out
  }
  // A CRAFT'S BILL (RULES 64, 66), read once for the action's gate and for the
  // menu's list, so the two cannot disagree. Its needs come off the GROUND
  // first and then off your back, as atHand counts them — except the tool an
  // upgrade replaces, which is always the one you hold. `offPack` is kind →
  // units off your back, `short` what is still missing.
  // WHAT IT MAKES LANDS ON YOUR BACK WHILE IT FITS — and still leaves the way
  // home at that load, priced as a take's is — AND AT YOUR FEET WHEN IT DOESN'T:
  // `kept` is how many of the yield you end up carrying. So a craft is never
  // refused for room, and the ground only ever helps: `late` is the day running
  // out at the load you already carry, and `full` only a tile that can hold nothing.
  const craftBill = r => {
    const g = view().player
    const have = r.tool ? carriedTool(r.tool) : null
    const offPack = {}
    const short = {}
    let off = 0
    for (const k in r.needs) {
      offPack[k] = k === have ? r.needs[k] : Math.max(0, r.needs[k] - pileAt(g, k))
      if (countOf(k) < offPack[k]) short[k] = offPack[k] - countOf(k)
      off += offPack[k] * itemWeight(k)
    }
    const load = loadOf()
    const base = returnCost() / loadFactor()
    const n = yieldOf(r)
    let after = load - off
    let kept = 0
    // a basket makes its own room — the first, worn, when you wear none yet
    const cap = carryCap() + (r.carry && !worn().some(w => RECIPES[w] === r) ? r.carry : 0)
    while (kept < n) {
      const a = after + (r.weight || 0)
      if (a > load && (a > cap || craftMin(r) + base * (1 + Math.min(1, a / Math.max(1, cap))) > timeLeft())) break
      after = a
      kept++
    }
    return { offPack, short, kept, full: kept < n && !stashKeyAt(g), late: craftMin(r) + returnCost() > timeLeft() }
  }
  const pileAt = (g, item) => {
    const sk = stashKeyAt(g)
    const s = sk && stash[sk]
    return (s && s[item] && s[item].length) || 0
  }
  const spendPile = (g, item, n, first = null) => {
    const sk = stashKeyAt(g)
    const s = sk && stash[sk]
    if (!s || !s[item]) return
    if (first) s[item] = [...s[item].filter(i => first.includes(triOfInst(i))), ...s[item].filter(i => !first.includes(triOfInst(i)))] // those triangles' first, oldest first within each
    s[item].splice(0, n)
    if (!s[item].length) delete s[item]
    if (!Object.keys(s).length) delete stash[sk]
  }
  // A TAKE (gather or hunt) is legal when the tile offers the resource, the
  // verb matches (fish are never picked up by hand), it's back, the tool
  // is there for a hunt, the pack has room, and the reserve survives the
  // HEAVIER pack: the way home is re-priced at the post-pickup load (the load
  // factor scales every charged step uniformly, so the scaling is exact — and
  // conservative over the safe board's flat stretch).
  // A TAKE WALKS TO ITS YIELD FIRST (RULES 97): from your area to the one the
  // yield is in, at the tile's own pace — 0 where you already stand
  const takeWalk = res => {
    const a = yieldPlace(view().player, res).area
    return a === spot ? 0 : standCharge(a)
  }
  const canTake = (res, verb) => {
    const g = view().player
    if (!res || verbOf(res) !== verb || !yieldsAt(g).includes(res)) return false
    if (!takeReadyAt(g, res)) return false
    if (lacksGear(res)) return false // no tool, no catch
    if (lacksLevel(res)) return false // …and none below its level
    const w = RESOURCES[res].weight
    if (loadOf() + w > carryCap()) return false // the pack is full
    const post = 1 + Math.min(1, (loadOf() + w) / Math.max(1, carryCap()))
    const a = yieldPlace(g, res).area
    const back = a === spot ? returnCost() : standBack(a)
    return takeWalk(res) + takeCostAt(g, res) + (back / loadFactor()) * post <= timeLeft()
  }
  // a `gather` that names nothing (the logs before RULES 43) takes the first
  // forage the tile has ready
  const defaultTake = () => yieldsAt(view().player).find(res => verbOf(res) === "gather" && canTake(res, "gather")) || null
  function doTake(res, verb) {
    const g = view().player
    const at = yieldPlace(g, res).area
    if (at !== spot) {
      energy -= standCharge(at)
      spot = at
    }
    energy -= takeCostAt(g, res)
    const garden = !!gardenAt(g)
    if (verb === "gather") worked[regrowKey(g, res)] = { n: spotCount(g, res) + 1, day, ...(garden ? { farm: true } : {}) } // the spot's count as it stands, plus this one
    const skill = takeSkillAt(g, res)
    practiced[skill] = (practiced[skill] || 0) + 1 // the take trains its verb — farm in a garden
    addItem(res)
    gatheredAt[regrowKey(g, res)] = worldMin() // a hunt's regrow clock starts now (and a gathered spot's ring runs from here)
    worldStamp++ // the pack changed: step costs, reserve and reach all move
  }

  // Descend into the tile under the player. (Not reachable in normal play
  // while the game lives at MAX_DEPTH — kept sane for the future.)
  function doEnter() {
    const b = boardOf(view().player)
    if (!b) return
    const child = childAt(childAt(parentOf().tile, key(b.c)), key(b.local))
    stack.push(frame(child, key(b.local), { cost: view().cost / SCALE_RATIO }))
    const cv = view()
    const centre = boardCentre([0, 0]) // the new level anchors its own plane
    const start = EDGE_CENTER[parity()][0]
    cv.entry = [centre[0] + start[0], centre[1] + start[1]]
    cv.player = cv.entry.slice()
    cv.trail = [cv.entry.slice()]
    spot = SPOT_C
    journalDiscover(key(cv.entry))
  }

  // Our own safe space: the walled home board with its angle-seeded gate.
  function doEnterHome() {
    const v = view()
    const child = childAt(v.tile, key(v.player))
    child.safe = true
    stack.push(
      frame(child, key(v.player), {
        cost: v.cost / SCALE_RATIO,
        entry: [0, 0],
        player: [0, 0],
        trail: [[0, 0]]
      })
    )
    spot = SPOT_C
    // Home sits at the global origin, so its board coords ARE global ones.
    const home = ground()
    home.discovered.add(key([0, 0])) // the centre special tile starts known (pre-day; not journaled)
    // Seal the board: every border hex walls its outward sides — including
    // the gate edge (the doorstep side the seed angle exits through), which
    // starts CLOSED. openGateIfDue clears that one bit when the board is
    // cleared. Walls are plain per-hex-side data; nothing here is home-only.
    if (!child.gate) {
      for (const t of Hex.ring([0, 0], RINGS)) {
        let bits = 0
        for (let d = 0; d < 6; d++) {
          if (Hex.length([t[0] + DIRS[d].q, t[1] + DIRS[d].r]) > RINGS) bits |= 1 << d
        }
        home.walls[key(t)] = bits
      }
      child.gate = { k: gateEdge.k, side: gateEdge.side }
    }
    worldStamp++
  }

  // Sleep: bank the day's actions (with the day-start snapshot they replay
  // from), advance the day, snapshot the new day's start.
  function sleep() {
    practiced.sleep = (practiced.sleep || 0) + 1 // every night trains dream — before the new day's start is taken
    if (log.length) history.push({ day, actions: log, start: dayStart })
    wakeAt = wakeNext() // the new day's budget past WAKE_CAP sets how late you wake
    day++
    fed = 0 // the second wind was today's — a new day starts on its own budget
    mealAt = wakeAt + HUNGER_MAX // …and wakes with the meal clock fresh
    log = []
    logMeta = []
    logAt = []
    todayDiscovered = []
    todayReached = []
    todayWorn = []
    spot = SPOT_C // a day starts in the middle of its tile
    workTheNight()
    dryTheRacks() // …and the morning finds down whatever finished drying in the night
    dayStart = snap()
  }
  // THE WORKS AT DAWN (RULES 89): every building works what lies on its tile
  // overnight, and the morning finds it done — dated the minute you wake.
  //   charcoal pit  each wood → PIT_MAKES charcoal
  //   tanning rack  each hide counts a night; at TAN_NIGHTS, with a herb
  //                 beside it, the two become a leather
  //   fish weir     WEIR_CATCH fish land on its tile
  //   larder        each fish, hare and eel on it comes up salted, a salt lying
  //                 on it taken for every LARDER_SALTS of them (RULES 108)
  function workTheNight() {
    const now = (day - 1) * 1440 + wakeAt
    const fresh = (k, arr) => {
      const life = itemDef(k).shelf
      return life ? arr.filter(i => now - i.at < life) : arr
    }
    for (const w of works) {
      const sk = stashKeyAt(w.at)
      if (!sk) continue
      const s = stash[sk] || (stash[sk] = {})
      const put = (k, n, tri = AREA_MID[SPOT_C]) => {
        for (let i = 0; i < n; i++) (s[k] = s[k] || []).push({ at: now, tri })
      }
      // (each works only what lies ON it — on its own triangles, RULES 98)
      if (w.what === "charcoal pit" && s.wood) {
        const on = s.wood.filter(i => onWork(w, i))
        for (const wd of on) put("charcoal", PIT_MAKES, triOfInst(wd)) // each wood's charcoal where the wood lay
        s.wood = s.wood.filter(i => !on.includes(i))
        if (!s.wood.length) delete s.wood
      } else if (w.what === "tanning rack" && s.hide) {
        const hung = s.hide.filter(i => onWork(w, i))
        for (const h of hung) h.nights = (h.nights || 0) + 1
        const herbs = s.herbs ? fresh("herbs", s.herbs).filter(i => onWork(w, i)) : []
        const ready = hung.filter(h => h.nights >= TAN_NIGHTS)
        const tanned = Math.min(ready.length, herbs.length)
        if (tanned) {
          const gone = new Set([...ready.slice(0, tanned), ...herbs.slice(0, tanned)])
          s.hide = s.hide.filter(h => !gone.has(h))
          if (s.herbs) s.herbs = s.herbs.filter(h => !gone.has(h))
          for (const h of ready.slice(0, tanned)) put("leather", 1, triOfInst(h)) // where its hide hung
        }
        if (!s.hide.length) delete s.hide
        if (s.herbs && !s.herbs.length) delete s.herbs
      } else if (w.what === "fish weir") put("fish", WEIR_CATCH, w.tris ? w.tris[0] : undefined) // onto the weir
      else if (w.what === "larder") {
        // SALT IS ITS FUEL, as wood is a fire's: a salt it takes salts
        // LARDER_SALTS, and what one still has in it (`salts`) waits for the next
        for (const raw of SALT_RAW) {
          if (!s[raw]) continue
          const life = itemDef(raw).shelf * LARDER_KEEPS
          const keep = []
          for (const i of s[raw]) {
            if (!onWork(w, i) || now - i.at >= life) {
              keep.push(i)
              continue
            }
            if (!w.salts) {
              const salt = (s.salt || []).find(x => onWork(w, x))
              if (!salt) {
                keep.push(i)
                continue
              }
              s.salt.splice(s.salt.indexOf(salt), 1)
              if (!s.salt.length) delete s.salt
              w.salts = LARDER_SALTS
            }
            w.salts--
            put(saltedOf(raw), 1, triOfInst(i)) // where it lay
          }
          if (keep.length) s[raw] = keep
          else delete s[raw]
        }
      }
      if (!Object.keys(s).length) delete stash[sk]
    }
  }

  // "Go home": collapse to the base, rest inside the home safe space, new day.
  // (A reliable way home regardless of energy — a gated ability later.)
  function goHomeRun() {
    bankGhost() // remember today's wander before we collapse home
    while (stack.length > BASE_DEPTH + 1) stack.pop()
    const base = view()
    base.player = base.entry.slice()
    base.trail = [base.entry.slice()]
    energy = dailyBudget()
    doEnterHome()
    sleep()
  }

  // ── snapshots (how a day's start is remembered) ──────
  const snap = () => ({
    energy,
    fed,
    wakeAt,
    mealAt,
    day,
    learned: { ...learned },
    given: { ...given },
    practiced: { ...practiced },
    noted: { ...noted },
    inventory: Object.fromEntries(Object.entries(inventory).map(([k, arr]) => [k, arr.map(i => ({ ...i }))])),
    stash: Object.fromEntries(
      Object.entries(stash).map(([sk, s]) => [sk, Object.fromEntries(Object.entries(s).map(([k, arr]) => [k, arr.map(i => ({ ...i }))]))])
    ),
    bridges: [...bridges],
    boats: boats.map(b => ({ at: b.at.slice(), kind: b.kind, shore: b.shore ? b.shore.slice() : null })),
    spot,
    centred,
    gatheredAt: { ...gatheredAt },
    equipped: equipped.slice(),
    worked: Object.fromEntries(Object.entries(worked).map(([k, w]) => [k, { ...w }])),
    camps: restSpots.slice(1).map(c => c.slice()),
    larders: larders.map(c => c.slice()),
    works: works.map(w => ({ ...w, at: w.at.slice() })),
    taught: Object.fromEntries(Object.entries(taught).map(([bk, sk]) => [bk, { ...sk }])),
    frames: stack.slice(1).map(f => ({
      key: f.key,
      isBase: f.isBase,
      entry: f.entry.slice(),
      player: f.player.slice(),
      trail: f.trail.map(t => t.slice()),
      cost: f.cost
    }))
  })

  function restore(s) {
    energy = s.energy
    fed = s.fed || 0
    wakeAt = s.wakeAt || 0
    mealAt = s.mealAt ?? wakeAt + HUNGER_MAX
    day = s.day
    learned = { ...(s.learned || {}) }
    given = { ...(s.given || {}) }
    practiced = { ...(s.practiced || {}) }
    noted = { ...(s.noted || {}) }
    inventory = Object.fromEntries(Object.entries(s.inventory || {}).map(([k, arr]) => [k, arr.map(i => ({ ...i }))]))
    stash = Object.fromEntries(
      Object.entries(s.stash || {}).map(([sk, st]) => [
        sk,
        // an OLD one-kind cell ({ item, arr }) reads as the single-kind map it was
        st.arr ? { [st.item]: st.arr.map(i => ({ ...i })) } : Object.fromEntries(Object.entries(st).map(([k, arr]) => [k, arr.map(i => ({ ...i }))]))
      ])
    )
    bridges = new Set(s.bridges || [])
    // (a snapshot from before RULES 107 kept the one raft as raft/raftShore)
    boats = s.boats
      ? s.boats.map(b => ({ at: b.at.slice(), kind: b.kind, shore: b.shore ? b.shore.slice() : null }))
      : s.raft
        ? [{ at: s.raft.slice(), kind: "raft", shore: s.raftShore ? s.raftShore.slice() : null }]
        : []
    spot = s.spot ?? SPOT_C
    centred = !!s.centred
    gatheredAt = { ...(s.gatheredAt || {}) }
    equipped = (s.equipped || []).slice()
    worked = Object.fromEntries(Object.entries(s.worked || {}).map(([k, w]) => [k, { ...w }]))
    restSpots.length = 1
    for (const c of s.camps || []) restSpots.push(c.slice())
    larders.length = 0
    for (const c of s.larders || []) larders.push(c.slice())
    works.length = 0
    for (const w of s.works || []) works.push({ ...w, at: w.at.slice() })
    taught = Object.fromEntries(Object.entries(s.taught || {}).map(([bk, sk]) => [bk, { ...sk }]))
    stack.length = 1
    for (const fs of s.frames) {
      const parent = stack[stack.length - 1]
      stack.push(
        frame(childAt(parent.tile, fs.key), fs.key, {
          isBase: fs.isBase,
          entry: fs.entry.slice(),
          player: fs.player.slice(),
          trail: fs.trail.map(t => t.slice()),
          cost: fs.cost
        })
      )
    }
  }

  // ── replay (display rewind; the ratchets never shrink for real) ──
  function beginReplay() {
    replaying = true
    replayWorn = [] // the re-walk's own wear, undone at endReplay
    for (const e of todayDiscovered) groundAt(e.d).discovered.delete(e.key)
    for (const r of todayReached) r.tile.reachedEdges.delete(r.i)
    for (const w of todayWorn) groundAt(w.d).worn[w.key] = (groundAt(w.d).worn[w.key] || 0) - 1 // rewind today's wear
    worldStamp++ // the rewind changed the walkable world under the caches
    restore(dayStart)
  }
  function endReplay() {
    for (const e of todayDiscovered) groundAt(e.d).discovered.add(e.key) // permanent
    for (const r of todayReached) r.tile.reachedEdges.add(r.i)
    for (const w of replayWorn) groundAt(w.d).worn[w.key] = (groundAt(w.d).worn[w.key] || 0) - 1 // undo the re-walk's wear, however far it got…
    replayWorn = []
    for (const w of todayWorn) groundAt(w.d).worn[w.key] = (groundAt(w.d).worn[w.key] || 0) + 1 // …and put the lived day's back
    worldStamp++
    replaying = false
  }

  // ── actions ──────────────────────────────────────────
  const ACTIONS = {
    move: {
      // legality is purely the reserve — reach + the way home within the budget.
      // With a `spot`, the move ends on that area of its target, walking there
      // inside it from where the route lands — on your own tile, that walk is
      // the whole move (standCharge).
      can: a =>
        a.spot != null && eq(a.target, view().player)
          ? canStand(a.spot)
          : a.via
            ? viaValid(a.via, a.target, a.spot ?? null)
            : canMove(a.target, a.spot ?? null),
      run: a => {
        if (a.spot != null && eq(a.target, view().player)) {
          energy -= standCharge(a.spot)
          spot = a.spot
          return
        }
        const path = a.via || routeTo(a.target, a.spot ?? null)
        // On a trusted reload, stamp the resolved route back onto the action so
        // it's recorded in the save — a via-move replays without routing, which
        // is what keeps load LINEAR. Legacy (via-less) saves self-heal here.
        if (loadingTrust && !a.via) a.via = path
        // priced whole before the first step, exactly as the route was offered
        const { prices, spots } = pathSteps(path, spot)
        const leg = legCharge(path, a.spot ?? null) // …the walk inside the last tile with it
        prices.forEach((p, i) => stepOnto(path[i + 1], p, spots[i + 1]))
        if (a.spot != null) (energy -= leg), (spot = a.spot)
      }
    },
    scout: { can: a => canScout(a.target), run: a => doScout(a.target) },
    // BUILD A RAFT on the water you're standing in — as many as you like (RULES
    // 107), each moored where you leave it. This is the first real bill you pay
    // in materials: not a crossing, a VEHICLE. It moors where you leave it and
    // only moves under you (see stepsFrom).
    //
    // PAID IN MATERIALS (RAFT_NEEDS), what you carry and what lies on this tile
    // alike — a bill heavier than your pack is ferried here over several trips
    // (see atHand) — AND IN MINUTES (RULES 38): lashing it together takes RAFT_MIN, guarded by the
    // reserve like every other timed work: the way home (still on foot — the
    // raft doesn't exist until the minutes are spent) must survive the spend.
    raft: {
      can: () =>
        navWater(view().player) &&
        hasAll(RAFT_NEEDS) &&
        RAFT_MIN + returnCost() <= timeLeft(),
      run: () => {
        energy -= RAFT_MIN
        spendAll(RAFT_NEEDS)
        practiced.build = (practiced.build || 0) + 1 // the raft is a build, and trains it
        boats.push({ at: view().player.slice(), kind: "raft", shore: null })
        worldStamp++
      }
    },
    // BUILD A KAYAK (RULES 107) the same way: in the water, the bill at hand,
    // the minutes guarded by the way home on foot — and a builder of KAYAK_LEVEL.
    kayak: {
      can: () =>
        navWater(view().player) &&
        skillOf("build") >= KAYAK_LEVEL &&
        hasAll(KAYAK_NEEDS) &&
        KAYAK_MIN + returnCost() <= timeLeft(),
      run: () => {
        energy -= KAYAK_MIN
        spendAll(KAYAK_NEEDS)
        practiced.build = (practiced.build || 0) + 1
        boats.push({ at: view().player.slice(), kind: "kayak", shore: null })
        worldStamp++
      }
    },
    // BRIDGE the river you're standing in, to a LAND tile beside it — you pick
    // which one, and that choice is the crossing (permanent, both ways). A
    // bridge never lands on water: the far end is always a board tile. Timber
    // and cord off your back, and a morning's work — the heavy, permanent
    // answer to the raft. (No UI raises one yet; the rule and its price are here.)
    bridge: {
      can: a => {
        const p = view().player
        if (!isRiver(p) || !a.to || !onMap(a.to)) return false
        if (navWater(a.to) || !isDiscovered(a.to)) return false // land only — never water — and land you've seen
        if (!walkNeighbors(p).some(n => eq(n, a.to))) return false // adjacent, unwalled, walkable
        if (!cameFrom()) return false // you build it standing in the water, having waded in
        if (!hasAll(BRIDGE_NEEDS)) return false // the timber and the cord, on your back
        if (BRIDGE_MIN + returnCost() > timeLeft()) return false // …and a morning to spend on it
        return !hasBridge(p, a.to)
      },
      // A BRIDGE SPANS THE WATER: it joins the bank you waded in from to the
      // bank you chose, over the tile you're standing in. Both ends are
      // recorded, or crossing would be one-way — you'd get to the far side and
      // find the river offering only the way you'd just come.
      run: a => {
        const p = view().player
        energy -= BRIDGE_MIN
        spendAll(BRIDGE_NEEDS)
        bridges.add(bridgeKey(p, a.to))
        bridges.add(bridgeKey(p, cameFrom()))
        worldStamp++
      }
    },
    // DROP an item off your back onto the tile underfoot — one, or `n` of the
    // kind at once (oldest first). It STAYS there — any tile, anywhere — and
    // `take` picks it back up. A tile holds AS MANY KINDS as you put on it.
    // Free and instant.
    drop: {
      // NOTHING IS EVER LOST. A drop that has nowhere to land is REFUSED, so
      // the thing stays on your back — it never leaves the pack unless a tile
      // takes it. (This is what "dropping outside discards it" used to do
      // instead, and what made a drop on the home centre vanish: the centre
      // wasn't a cell, so the item came off your back and went nowhere.)
      can: a => {
        const n = a.n ?? 1
        if (!a.item || !Number.isInteger(n) || n < 1 || countOf(a.item) < n) return false
        return !!stashKeyAt(view().player) // this ground can hold anything, and any number of kinds
      },
      run: a => {
        const sk = stashKeyAt(view().player)
        if (!sk) return // can() has already vouched for it; belt and braces
        // ON THE TRIANGLE YOU STAND ON (RULES 97) — one of your area's, or its middle
        const tri = Number.isInteger(a.tri) && a.tri >= 0 && a.tri < TRIS && triArea(a.tri) === spot ? a.tri : AREA_MID[spot]
        for (let i = 0; i < (a.n ?? 1); i++) {
          const inst = takeInstance(a.item)
          if (!inst) break
          inst.tri = tri
          const s = stash[sk] || (stash[sk] = {})
          ;(s[a.item] = s[a.item] || []).push(inst)
        }
        worldStamp++ // the pack and the tile both changed
      }
    },
    // TAKE one item back from the stash cell underfoot, if it fits the pack.
    // EQUIP (RULES 103): a tool from your pack into a slot — into full slots it
    // takes the place of the one held longest
    equip: {
      can: a => isTool(a.item) && have(a.item) && !equipped.includes(a.item),
      run: a => {
        syncEquipped()
        if (equipped.length >= toolSlots()) equipped.shift()
        equipped.push(a.item)
        worldStamp++ // the load changed
      }
    },
    take: {
      // a pile holds MANY KINDS now, so a take names one — and a bare take (every
      // log written before it did) means the first kind the cell holds. `n` takes
      // that many of it at once; one unless it says.
      can: a => {
        const sk = stashKeyAt(view().player)
        const s = sk && stash[sk]
        if (!s) return false
        const k = (a && a.item) || Object.keys(s)[0]
        const n = (a && a.n) ?? 1
        if (!k || !s[k] || !Number.isInteger(n) || n < 1 || s[k].length < n) return false
        if (loadOf() + itemWeight(k) * n > carryCap()) return false
        // …and the walk round the piles, with the way home from where it ends
        const plan = takePlan(k, n)
        return !!plan && plan.cost + (plan.end === spot ? returnCost() : standBack(plan.end)) <= timeLeft()
      },
      run: a => {
        const sk = stashKeyAt(view().player)
        const s = stash[sk]
        const k = (a && a.item) || Object.keys(s)[0]
        const plan = takePlan(k, (a && a.n) ?? 1)
        energy -= plan.cost
        spot = plan.end
        const picked = []
        for (const [t, c] of plan.from) {
          let left = c
          s[k] = s[k].filter(i => (left > 0 && triOfInst(i) === t ? (picked.push(i), left--, false) : true)) // oldest out first
        }
        for (const inst of picked) {
          delete inst.tri
          // down off a drying rack before it's done: the drying is lost, and its
          // spoil clock picks up where it stopped when it went up
          if (inst.dry != null) {
            inst.at += worldMin() - inst.dry
            delete inst.dry
            delete inst.salt // …and so is the salt it took
          }
          ;(inventory[k] = inventory[k] || []).push(inst)
        }
        onArrive(k) // a tool picked up takes a free slot; a belt fills its slots
        if (!s[k].length) delete s[k]
        if (!Object.keys(s).length) delete stash[sk]
        worldStamp++
      }
    },
    // FORAGE by hand, or HUNT with a tool — one take, two verbs, each training
    // its own skill (RULES 43). A gather without an item is a pre-43 log entry.
    gather: { can: a => canTake(a.item || defaultTake(), "gather"), run: a => doTake(a.item || defaultTake(), "gather") },
    hunt: { can: a => canTake(a.item, "hunt"), run: a => doTake(a.item, "hunt") },
    // EAT — food is time (RULES 37). A minute (EAT_MIN) to sit and eat the OLDEST
    // fresh instance. Where that pushes hunger past the day's end, the overrun
    // joins today's waking window (fed, see eatBoostOf), so energy grows, the
    // budget line grows with it, and the clock still only runs forward. AND IT
    // PUSHES THE MEAL CLOCK ON BY ITS OWN NOURISHMENT
    // (RULES 47, was a flat HUNGER_MAX restart): what a food is worth is what
    // it buys you — herbs hold hunger off for three minutes, a cooked hare for
    // forty-five, and nothing hands you a whole three hours for a scrap. The
    // push is the RAW nourishment, never the eatBoost: that one is clipped by
    // the day's ration cap, and pushing by a clipped nothing would strand you
    // hungry with food in the pack. A bite is always worth the sitting, so
    // `can` is the plain reserve guard — the way home must still fit what's
    // left once the sitting is paid and the nourishment banked. The sitting
    // itself is never held to the meal clock: eating is what pushes it.
    eat: {
      can: a => {
        if (!a.item || !countOf(a.item)) return false
        return EAT_MIN - eatBoostOf(foodOf(a.item)) + returnCost() <= energy
      },
      run: a => {
        takeInstance(a.item)
        const food = foodOf(a.item) // what it is WORTH — cooked or raw, the kind says
        const boost = eatBoostOf(food) // …and what of that today's window can still take
        energy -= EAT_MIN
        fed += boost
        energy += boost
        mealAt += food // the clock goes on by the food's own minutes, uncapped
        worldStamp++ // the pack got lighter: step costs, reserve and reach all move
      }
    },
    // COOK — fire on matter, AT A HEARTH (any resting place: the home centre
    // or a camp — a fire you rest by). The POT goes on (`a.pot`, raw kind →
    // units; see cookPlan) and comes off as MEALS, each a kind of its own that
    // carries its worth and its keeping (RULES 48). A FUEL BURNS FOR ITS FUELS
    // COOKS (RULES 57, 60, 87): the fire takes one only when the last one's cooks are
    // spent, and every cook spends one of them. The pot and the fuel come off the
    // ground at your feet first, then off your back, and the meals land on your
    // back while they fit, at your feet when they don't (RULES 72, see cookPlan).
    // Costs minutes eased by the cook skill, and trains it — one cook, one
    // practice, however full the pot — the first SPACE-pillar transform.
    cook: {
      can: a => {
        const plan = cookPlan(a.pot)
        return !!plan && !plan.why
      },
      run: a => {
        const plan = cookPlan(a.pot) // read, like the meals, BEFORE anything is spent
        const g = view().player
        energy -= plan.cost
        practiced.cook = (practiced.cook || 0) + 1
        for (const k in plan.needs) {
          if (plan.needs[k] > plan.offPack[k]) spendPile(g, k, plan.needs[k] - plan.offPack[k])
          if (plan.offPack[k]) consume(k, plan.offPack[k])
        }
        const fire = fireAt(g)
        if (plan.burn) fire.fuel = (fire.fuel || 0) + FUELS[plan.fuelKind]
        fire.fuel -= 1
        // every raw hare in the pot leaves its hide at the fire — if an edge is on you to skin it (RULES 95)
        if (a.pot.hare > 0 && holdsEdge()) {
          const s = stash[stashKeyAt(g)] || (stash[stashKeyAt(g)] = {})
          for (let i = 0; i < a.pot.hare; i++) (s.hide = s.hide || []).push({ at: worldMin(), tri: AREA_MID[spot] })
        }
        // the instance is just a date — on your back while it fits, put down where you stand when it doesn't
        let i = 0
        for (const m of plan.meals)
          for (let j = 0; j < m.n; j++, i++) {
            if (i < plan.kept) addItem(m.k)
            else {
              const s = stash[stashKeyAt(g)] || (stash[stashKeyAt(g)] = {})
              ;(s[m.k] = s[m.k] || []).push({ at: worldMin(), tri: AREA_MID[spot] })
            }
          }
        worldStamp++ // the pot became meals — the load changed, so the caches must re-price
      }
    },
    // craft: YOU make it, anywhere (RULES 39) — home and the board centres
    // included. Your own craft level against the recipe's, your own minutes,
    // and the materials off the ground at your feet and then off your back;
    // what it makes lands on your back while it fits, at your feet when it
    // doesn't (RULES 64, 66 — see craftBill). It trains craft like every other
    // verb you perform. Only a recipe that names a `site` asks anything of the
    // ground under you.
    craft: {
      can: a => {
        const r = RECIPES[a.recipe]
        if (!r) return false
        if (skillOf("craft") < r.level) return false
        if (r.site && landTypeAt(view().player) !== r.site) return false // this one wants its ground
        const b = craftBill(r)
        if (Object.keys(b.short).length) return false
        if (!holdsAny(r.with)) return false // the tool it is worked with, held and not spent (RULES 56)
        return !b.full && !b.late
      },
      run: a => {
        const r = RECIPES[a.recipe]
        const g = view().player
        const b = craftBill(r) // read, like the yield, BEFORE anything is spent
        const n = yieldOf(r)
        energy -= craftMin(r)
        for (const k in r.needs) {
          if (r.needs[k] > b.offPack[k]) spendPile(g, k, r.needs[k] - b.offPack[k])
          if (b.offPack[k]) consume(k, b.offPack[k])
        }
        for (let i = 0; i < b.kept; i++) addItem(a.recipe)
        if (n > b.kept) {
          // …and what your back has no room for is put down where you stand
          const sk = stashKeyAt(g)
          const s = stash[sk] || (stash[sk] = {})
          for (let i = b.kept; i < n; i++) (s[a.recipe] = s[a.recipe] || []).push({ at: worldMin(), tri: AREA_MID[spot] })
        }
        practiced.craft = (practiced.craft || 0) + 1 // making trains the maker
        worldStamp++
      }
    },
    // PLANT (RULES 92): sow one of a garden plot's crops in the plot underfoot,
    // off the ground at your feet first, then your back — the tile then yields
    // it, and a sowing over another crop replaces it. Trains farm.
    plant: {
      can: a => {
        const g = view().player
        const garden = gardenAt(g)
        if (!garden || !BUILDS["garden plot"].crops.includes(a.item) || garden.plant === a.item) return false
        if (atHand(a.item) < 1) return false
        return PLANT_MIN + returnCost() <= timeLeft()
      },
      run: a => {
        const g = view().player
        energy -= PLANT_MIN
        if (pileAt(g, a.item) > 0) spendPile(g, a.item, 1)
        else consume(a.item, 1)
        gardenAt(g).plant = a.item
        practiced.farm = (practiced.farm || 0) + 1
        worldStamp++
      }
    },
    // build: raise a structure on the tile underfoot. The camp joins the
    // RESTING PLACES — the reserve anchors to it, and the day can end there.
    build: {
      // set down by its anchor triangle `tri` (RULES 98), walking to its area first
      can: a => {
        const b = BUILDS[a.what]
        if (!b || skillOf("build") < b.level) return false
        const shaped = !!SHAPE_TRIS[a.what]
        const tris = shaped ? buildTris(a) : null
        if (shaped && !tris) return false
        if (buildSiteWhy(b, view().player, a.what, tris)) return false
        const needs = b.needs
        if (b.atHand ? !hasAll(needs) : Object.keys(needs).some(k => countOf(k) < needs[k])) return false
        const at = tris ? triArea(tris[0]) : spot
        const walk = at === spot ? 0 : standCharge(at)
        return walk + b.min + (at === spot ? returnCost() : standBack(at)) <= timeLeft()
      },
      run: a => {
        const b = BUILDS[a.what]
        const needs = b.needs
        const tris = SHAPE_TRIS[a.what] ? buildTris(a) : null
        const at = tris ? triArea(tris[0]) : spot
        if (at !== spot) {
          energy -= standCharge(at)
          spot = at
        }
        energy -= b.min
        if (b.atHand) spendAll(needs, tris) // what lies on its own triangles first
        else for (const k in needs) consume(k, needs[k])
        if (a.what === "larder") larders.push(view().player.slice())
        if (b.home || b.river || b.land) works.push({ what: a.what, at: view().player.slice(), tris, ...(a.what === "cooking fire" ? { fuel: 0 } : {}) })
        else restSpots.push(view().player.slice())
        practiced.build = (practiced.build || 0) + 1
        worldStamp++ // a new resting place: the reserve eases at once (a larder changes the pack)
      }
    },
    // A lesson: lessonTime(your level) minutes within a step of a teacher who
    // currently outranks you in that skill — one whole edge. Your level stops at
    // the teacher's: nobody teaches past what they know.
    learn: {
      can: a => {
        if (!STAT_NAMES.includes(a.skill)) return false
        const npc = teacherNear()
        if (!npc || npcSkill(npc, a.skill) <= skillOf(a.skill)) return false
        return lessonTime(skillOf(a.skill)) + returnCost() <= timeLeft()
      },
      run: a => {
        // one lesson fills one whole edge; its TIME rises with your level. The
        // teacher gate (can) stops you the moment you match their level, so a
        // lesson never carries you past what they knew. Below MASTERY the edge
        // is THEIRS, moved: the teacher drains by one.
        const npc = teacherNear()
        if (npcSkill(npc, a.skill) < MASTERY) {
          const bk = key(npc.board)
          taught[bk] = { ...(taught[bk] || {}), [a.skill]: ((taught[bk] || {})[a.skill] || 0) - 1 } // −1 edge OUT of their shape
        }
        energy -= lessonTime(skillOf(a.skill))
        learned[a.skill] = (learned[a.skill] || 0) + 1
      }
    },
    // Teaching: the mirror of a lesson. LESSON_COST minutes beside a figure you
    // OUTRANK in a skill — ONE EDGE moves from your shape to theirs: yours drains
    // by one (an empty shape gives up the level itself) unless you're at MASTERY
    // or above, where it's kept and only copied; theirs fills by one and
    // completes a level only when its shape closes. It now carries them ABOVE
    // their nature, all the way to SKILL_CAP — the end-game gift, and the only
    // way anyone in the world passes NPC_MAX. Selective by design: you give up
    // your own progress to lift theirs, and since you must outrank them first,
    // it can never hand you back a level you didn't grind yourself.
    teach: {
      can: a => {
        if (!STAT_NAMES.includes(a.skill)) return false
        const npc = teacherNear()
        if (!npc) return false
        if (skillOf(a.skill) <= npcSkill(npc, a.skill)) return false // must currently outrank them
        if (npcSkill(npc, a.skill) >= SKILL_CAP) return false // nothing left to give them
        return LESSON_COST + returnCost() <= timeLeft()
      },
      run: a => {
        const npc = teacherNear()
        energy -= LESSON_COST
        const bk = key(npc.board)
        taught[bk] = { ...(taught[bk] || {}), [a.skill]: ((taught[bk] || {})[a.skill] || 0) + 1 } // +1 edge INTO their shape
        if (skillOf(a.skill) < MASTERY) given[a.skill] = (given[a.skill] || 0) + 1 // −1 edge OUT of yours — the same edge, moved
      }
    },
    enter: { can: () => canEnter(), run: () => doEnter() },
    rest: {
      // any RESTING PLACE ends the day: the home centre, or a built camp —
      // but only after a day that HAPPENED (2026-08-10): with an empty log
      // there is nothing to sleep off and nothing to dream, and resting would
      // just burn the day for a fresh budget. Do something first.
      can: () => log.length > 0 && atBed(), // home only in its middle (SPOT_C)
      run: () => doRest()
    },
    // Dev helper: reveal the whole current board at once — exactly as if every
    // hex had been scouted, so the gate condition applies normally: cleared from
    // anywhere but the doorstep, the board still waits for the walk. It counts
    // as ONE SCOUT, as clear map does (see firstScout); the rest comes free.
    // Logged, so replay reproduces it.
    clearBoard: {
      can: () => !!boardOf(view().player),
      run: () => {
        firstScout()
        const b = boardOf(view().player)
        const bite = biteOf(boardInfo(b.c))
        for (const h of Hex.range(RINGS)) if (!bite || !bite.has(key(h))) journalDiscover(key([b.centre[0] + h[0], b.centre[1] + h[1]]))
      }
    },
    // The whole-map sibling of clearBoard: every board of the parent field
    // (interior + its standing at the parent scale) and every river between
    // them. It counts as ONE SCOUT too (see firstScout); the rest comes free.
    clearMap: {
      can: () => true,
      run: () => {
        firstScout()
        let R = 0
        for (const { c: ph } of net.boards.values()) {
          journalDiscover(key(ph), depth() - 1)
          const centre = boardCentre(ph)
          const bite = biteOf(boardInfo(ph))
          for (const h of Hex.range(RINGS)) if (!bite || !bite.has(key(h))) journalDiscover(key([centre[0] + h[0], centre[1] + h[1]]))
          R = Math.max(R, Hex.length(centre))
        }
        for (const g of Hex.range(R + RINGS + 2)) if (isRiver(g)) journalDiscover(key(g))
      }
    },
    // Dev helper: one unit of every raw food, and the fuel for a fire, straight
    // onto your back whatever it weighs — so the kitchen can be looked at without
    // a week's foraging. AT A HEARTH ONLY: a pack that far over doubles every
    // step, and out in the world that could price the way home out of reach.
    // Free and logged, like the clears.
    stockPantry: {
      can: () => restSpots.some(s => eq(s, view().player)),
      run: () => {
        for (const k in RESOURCES) if (RESOURCES[k].food > 0 && !RESOURCES[k].cooked && !RESOURCES[k].dried && !RESOURCES[k].salted && !RESOURCES[k].cured) addItem(k)
        for (let i = 0; i < COOK_FUEL; i++) addItem("branches")
        worldStamp++ // the pack changed: step costs, reserve and reach all move
      }
    },
    // Dev helper: stand a skill AT a level (PLAYER_START..SKILL_CAP), its shape
    // empty — the level's first edge still to earn. What practice and teaching
    // had moved is wiped with it, so the level lands exactly. Free and logged,
    // like the clears.
    setSkill: {
      can: a => STAT_NAMES.includes(a.skill) && Number.isInteger(a.level) && a.level >= PLAYER_START && a.level <= SKILL_CAP,
      run: a => {
        let edges = 0
        for (let l = PLAYER_START; l < a.level; l++) edges += edgesForLevel(l)
        for (const k in PRACTICE_SKILL) if (PRACTICE_SKILL[k] === a.skill) delete practiced[k]
        delete given[a.skill]
        learned[a.skill] = edges
        worldStamp++ // every cost a skill eases re-prices
      }
    },
    goHome: { can: () => true, run: () => goHomeRun() }
  }

  // WHAT AN ACTION DOES FOR THE FIRST TIME: its verb, whatever it does it to.
  // The dev helpers are not things you do, and write nothing of their own
  // (a clear's one scout writes the scout's).
  const FIRST_VERB = { move: "move", scout: "scout", gather: "gather", hunt: "hunt", eat: "eat", cook: "cook", craft: "craft", build: "build", drop: "drop", take: "take", learn: "learn", teach: "teach", raft: "build", kayak: "build", bridge: "bridge", rest: "sleep", goHome: "sleep" }
  const noteFirsts = a => {
    if (FIRST_VERB[a.type]) note(FIRST_VERB[a.type])
  }
  // …and what an action leaves you in: no minutes left, or beside a figure
  // whose tile you've found (stepped up to or scouted from beside)
  const noteAfter = () => {
    syncEquipped() // a tool dropped or used up leaves its slot
    dryTheRacks() // what the action set on a rack starts its clock, and what finished in it comes down
    if (timeLeft() <= 0) note("exhaustion")
    const npc = teacherNear()
    if (npc && isDiscovered(npc.pos)) note("figure")
  }

  // Validate + mutate, no logging — replay re-applies banked actions with this.
  function apply(action) {
    const h = ACTIONS[action.type]
    if (!h) return { ok: false, reason: "unknown action " + action.type }
    pruneSpoiled()
    if (!h.can(action)) return { ok: false, reason: action.type + " rejected" }
    noteFirsts(action)
    h.run(action)
    noteAfter()
    return { ok: true }
  }

  // Every state-changing action is recorded — including the day-enders (rest,
  // goHome): pushed BEFORE running, they bank themselves as their
  // day's last entry, which is what lets a save replay ACROSS days.
  const LOGGED = new Set([
    "equip",
    "move",
    "scout",
    "bridge",
    "raft",
    "kayak",
    "gather",
    "hunt",
    "eat",
    "cook",
    "craft",
    "build",
    "plant",
    "drop",
    "take",
    "learn",
    "teach",
    "enter",
    "clearBoard",
    "clearMap",
    "setSkill",
    "stockPantry",
    "rest",
    "goHome"
  ])

  // Validate + log + mutate — the one door live play goes through. The entry
  // is pushed BEFORE running so a day-ending move banks itself with its day.
  function dispatch(action) {
    if (replaying) return { ok: false, reason: "replaying" }
    const h = ACTIONS[action.type]
    if (!h) return { ok: false, reason: "unknown action " + action.type }
    pruneSpoiled()
    if (!h.can(action)) return { ok: false, reason: action.type + " rejected" }
    if (LOGGED.has(action.type)) log.push(action)
    const e0 = energy
    const f0 = fed
    noteFirsts(action)
    h.run(action)
    noteAfter()
    // display-only metadata: what the entry charged, index-aligned with the
    // log. DERIVED, never serialized — replay is the source of truth. (A
    // day-ender empties the log as it runs, so it never gets a meta row.)
    // Measured as the SPENT-TODAY delta — charge minus any window growth — so
    // an eat reads as its sitting minutes, not as negative time.
    if (log.length && log[log.length - 1] === action) logMeta.push(e0 - energy + (fed - f0)), logAt.push({ at: view().player.slice(), spot })
    return { ok: true }
  }

  // ── persistence (the save IS the log — see DESIGN.md) ───────────────
  // Plain-JSON, no world state: banked day logs + today's partial log, plus
  // the version stamps that gate whether a replay still means what it meant.
  const serialize = () => ({
    app: "anon & mato",
    schema: SCHEMA,
    world: { angle, pubkey, worldKey, rings: RINGS, rules: RULES },
    days: history.map(h => ({ day: h.day, actions: h.actions })),
    today: { day, actions: log.slice() }
  })

  // The gate every load passes: a fresh sim, and version/world stamps that
  // still mean what the log meant. Returns a rejection, or null to proceed.
  // `anyRules` lets an older RULES stamp through — the salvage's own door.
  function hydrateGate(save, { anyRules = false } = {}) {
    if (day !== 1 || log.length || history.length) return { ok: false, reason: "hydrate needs a fresh sim" }
    if (!save || save.schema !== SCHEMA) return { ok: false, reason: "schema mismatch" }
    const w = save.world || {}
    if (!anyRules && w.rules !== RULES) return { ok: false, reason: "rules mismatch" }
    if (w.angle !== angle || w.rings !== RINGS) return { ok: false, reason: "world mismatch" }
    if ((w.pubkey ?? null) !== pubkey) return { ok: false, reason: "identity mismatch" }
    if ((w.worldKey ?? null) !== worldKey) return { ok: false, reason: "world-key mismatch" }
    return null
  }

  // Rebuild a save by re-dispatching every action from day 1 on a FRESH sim —
  // full validation, the reference path (tests, and the strict fallback). Any
  // rejection means the save no longer replays under current rules.
  function hydrate(save) {
    const bad = hydrateGate(save)
    if (bad) return bad
    for (const d of save.days || []) {
      for (const a of d.actions) {
        const r = dispatch(a)
        if (!r.ok) return { ok: false, reason: `day ${d.day}: ${r.reason}` }
      }
    }
    if (save.today && save.today.day !== day) return { ok: false, reason: "day drift — truncated save?" }
    for (const a of save.today?.actions || []) {
      const r = dispatch(a)
      if (!r.ok) return { ok: false, reason: `today: ${r.reason}` }
    }
    return { ok: true }
  }

  // Apply a banked action WITHOUT re-deciding it. The log is already known-good
  // (it was validated when played, and hydrateGate rejects any rules drift), so
  // on reload we re-APPLY history instead of re-ROUTING it — no per-action
  // Dijkstra, so load stays linear in day count. Same run() as live play, so
  // the resulting state is identical; only the redundant `can` check is skipped.
  function trustApply(action) {
    const h = ACTIONS[action.type]
    if (!h) return { ok: false, reason: "unknown action " + action.type }
    pruneSpoiled()
    if (LOGGED.has(action.type)) log.push(action)
    const e0 = energy
    const f0 = fed
    try {
      noteFirsts(action)
      h.run(action)
      noteAfter()
    } catch (e) {
      return { ok: false, reason: `${action.type} threw: ${e && e.message}` }
    }
    if (log.length && log[log.length - 1] === action) logMeta.push(e0 - energy + (fed - f0)), logAt.push({ at: view().player.slice(), spot })
    return { ok: true }
  }

  // The reload the game actually boots through: trusted (fast) replay, chunked
  // so the browser can paint a progress bar between batches. `onProgress(done,
  // total)` is awaited every `chunk` actions — the caller updates the loader and
  // yields a frame. Purity kept: no timers/DOM here; the caller owns the yield.
  async function hydrateProgressive(save, { onProgress = null, chunk = 60 } = {}) {
    const bad = hydrateGate(save)
    if (bad) return bad
    const total = (save.days || []).reduce((n, d) => n + d.actions.length, 0) + (save.today?.actions?.length || 0)
    let done = 0
    loadingTrust = true
    try {
      for (const d of save.days || []) {
        for (const a of d.actions) {
          const r = trustApply(a)
          if (!r.ok) return { ok: false, reason: `day ${d.day}: ${r.reason}` }
          if (++done % chunk === 0 && onProgress) await onProgress(done, total)
        }
      }
      if (save.today && save.today.day !== day) return { ok: false, reason: "day drift — truncated save?" }
      for (const a of save.today?.actions || []) {
        const r = trustApply(a)
        if (!r.ok) return { ok: false, reason: `today: ${r.reason}` }
        if (++done % chunk === 0 && onProgress) await onProgress(done, total)
      }
    } finally {
      loadingTrust = false
    }
    if (onProgress) await onProgress(total, total)
    return { ok: true }
  }

  // A RULES BUMP IS SALVAGED, NOT RESET. A log stamped with other rules is
  // re-dispatched under these ones — every action validated as if played now,
  // every walk re-routed (its stamped `via` was the old rules' road) — and kept
  // up to the first action they refuse; that one and everything after it are
  // dropped. Every other stamp (schema, world, identity) still has to match.
  // Returns { ok: true, kept, total, cut } — `cut` says what ended it, null when
  // the whole log stood — or, when an action THREW part-way and left the sim
  // poisoned, { ok: false, reason, prefix }: the save of what was kept, for a
  // fresh sim to load.
  async function salvageProgressive(save, { onProgress = null, chunk = 20 } = {}) {
    const bad = hydrateGate(save, { anyRules: true })
    if (bad) return bad
    const runs = [...(save.days || []), ...(save.today ? [{ ...save.today, isToday: true }] : [])]
    const total = runs.reduce((n, d) => n + d.actions.length, 0)
    const kept = [] // { day, actions } as they stood, the last one the day it stopped in
    let done = 0
    const end = async cut => {
      if (onProgress) await onProgress(total, total)
      return { ok: true, kept: done, total, cut }
    }
    for (const d of runs) {
      if (d.isToday && d.day !== day) return end(`day ${d.day}: the days before it ended elsewhere`)
      const acts = []
      kept.push({ day: d.day, actions: acts })
      for (const a0 of d.actions) {
        const { via, ...a } = a0
        let r
        try {
          r = dispatch(a)
        } catch (e) {
          const today = kept.pop()
          return { ok: false, reason: `day ${d.day}: ${a.type} threw: ${e && e.message}`, prefix: { ...save, world: { ...save.world, rules: RULES }, days: kept, today } }
        }
        if (!r.ok) return end(`day ${d.day}: ${r.reason}`)
        acts.push(a)
        if (++done % chunk === 0 && onProgress) await onProgress(done, total, d.day) // …and the day it is in
      }
    }
    return end(null)
  }

  // The YEAR'S CONSTELLATION — which of the 12 sky-skills rules the current month
  // (0..11), and its natural boost. Pure functions of the day counter, so they
  // replay for free and need no state.
  const seasonIndex = () => Math.floor((((day - 1) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS / MONTH_DAYS)
  const seasonSkill = () => SKY_SKILLS[seasonIndex()]
  const seasonBoost = skill => (skill === seasonSkill() ? SEASON_BOOST : 0)
  const yearFrac = () => ((((day - 1) % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS) / YEAR_DAYS

  // The game opens inside the home safe space (the default view), and the
  // first day starts there. Home sits at the global origin.
  doEnterHome()
  dayStart = snap()

  return {
    // state
    view,
    depth,
    parentOf,
    root: () => stack[0].tile,
    ground: (d = depth()) => groundAt(d), // a depth's tile store: { discovered, walls, worn, types }, keyed by global coord
    energy: () => energy,
    timeLeft, // what you can still spend today: the budget, or the minutes until the next meal is due — whichever is less (RULES 42)
    hungerLeft, // minutes until the next meal is due
    mealDue, // …as a minute of the day (the clock's deadline pin binds to it)
    sleepLeft, // minutes until bed is due
    wakeAt: () => wakeAt, // the minute of the day you woke
    bedDue, // …as a minute of the day: WAKE_CAP after waking — the dial's third mark; nothing pushes it yet
    dayBudget: () => (dayStart ? dayStart.energy : SEED_MIN) + fed, // today's full window — what it began with plus what you've eaten into it
    nextBudget: () => dailyBudget(), // what the NEXT rest will grant (tiles found, floored & capped)
    tilesFound: () => tilesFound(), // discovered tiles (home included) feeding the budget
    day: () => day,
    seasonIndex, // 0..11 — which constellation/skill rules this month
    seasonSkill, // the skill in season now
    seasonBoost, // its natural lift (0 for out-of-season skills)
    yearFrac, // 0..1 progress around the year — turns the night sky
    angle: () => angle,
    pubkey: () => pubkey,
    worldKey: () => worldKey,
    heightAt: g => (hasTerrain ? combinedAt(g) : null), // 0..15 combined field — the renderer shades by it
    smoothAt: g => (hasTerrain ? smoothedAt(g) : null), // the smoothed field — water's shading reads from this
    // the board's MAIN land type — the most common biome across its 60 land
    // tiles (the centre isn't land); the trait the overviews report
    boardMainType: mainTypeOf,
    // a land tile's own facts (biome, elevation, its costs, what it yields) —
    // the inspected side of the menu, parallel to a figure's stats.
    // The board CENTRE is NOT land: a board is 60 land tiles + 1 centre — the
    // centre is the BOARD's own tile (its type and info are the board's), so
    // it gets no per-tile land facts. (Future candidate: the centre only
    // becomes available once the 60 around it are cleared.)
    // HOME tiles aren't land either: home is the identity/minimap — each tile
    // refers to a whole BOARD, so it shows no derived land type of its own.
    landAt: g => {
      const b = boardOf(g)
      if (!hasTerrain || !b) return null
      if (b.local[0] === 0 && b.local[1] === 0) return null // the centre is the board's tile, not land
      if (b.c[0] === 0 && b.c[1] === 0) return null // home tiles are the minimap, not land
      const biome = typeNameAt(g)
      const t = TILE_TYPES[biome] || TILE_TYPES.plain
      return {
        biome,
        elevation: elevationAt(g), // water's runs from 0 (the shore) down to −4 (the floor)
        move: Math.round(t.move * heightFactor(g) * 100) / 100, // the EFFECTIVE multiplier a step here pays
        scout: t.scout,
        // what the biome OFFERS (a tile's own nodes you learn by standing there)
        yields: (BIOME_YIELD[biome] || []).map(r => (RESOURCES[r].hunt ? `${r} (${RESOURCES[r].hunt})` : r)).join(" · ") || "—"
      }
    },
    npcAt,
    playerStats: () => (pubkey ? statsOf(pubkey) : null),
    skillOf,
    skillProgress, // { level, sides, filled, partial } — the shape the renderer fills
    skillMet, // practised or taught at least once — the menu shows only these
    lessonCost: skill => lessonTime(skillOf(skill)), // minutes the NEXT lesson costs (rises with level)
    npcSkill,
    npcProgress,
    learnable,
    // EVERYTHING YOU COULD MAKE IS LISTED — the menu's own rule (a category
    // that hides its contents can't teach them), so this returns every recipe
    // in the game with the FIRST reason it's out of reach, or null when it
    // isn't: `{ k, site, level, needs, offPack, short, cost, why }`. The menu
    // greys a row and prints its `why`; `cost` is the eased minutes for the
    // clock's estimate. `site` is null for a recipe you can make anywhere (the
    // crude tier, all of it) — the menu says "anywhere" rather than naming a
    // biome. `makes` is the yield with the tools you hold (a rock breaks into
    // three shards). `offPack` and `short` are the bill's own reading
    // (craftBill): what comes off your back once the ground has given what it
    // has, and what is still missing.
    craftList: () => {
      const here = landTypeAt(view().player)
      const aOrAn = k => `${/^[aeiou]/.test(k) ? "an" : "a"} ${k}`
      return Object.keys(RECIPES).map(k => {
        const r = RECIPES[k]
        const b = craftBill(r)
        const short = Object.keys(b.short)
        const why =
          skillOf("craft") < r.level
            ? `needs craft ${r.level}`
            : r.site && here !== r.site
              ? `only on ${r.site} land`
              : short.length
                ? `needs ${short.map(n => `${b.short[n]} more ${n}`).join(" · ")}`
                : !holdsAny(r.with)
                  ? `needs ${r.with.map(aOrAn).join(" or ")}`
                  : b.full
                    ? "pack full"
                    : b.late
                      ? "not enough time left"
                      : null
        return { k, site: r.site || null, level: r.level, needs: { ...r.needs }, offPack: b.offPack, short: b.short, makes: yieldOf(r), cost: craftMin(r), why }
      })
    },
    // …and the same for BUILDS: what could be raised, and why not here.
    buildList: () => {
      const g = view().player
      return Object.keys(BUILDS).map(k => {
        const b = BUILDS[k]
        const needs = b.needs
        const have = n => (b.atHand ? atHand(n) : countOf(n))
        const short = Object.keys(needs).filter(n => have(n) < needs[n])
        const site = SHAPE_TRIS[k] ? null : buildSiteWhy(b, g) // a placed one's site is the placing hand's to judge (RULES 98)
        const why =
          skillOf("build") < b.level
            ? `needs build ${b.level}`
            : site
              ? site
              : short.length
                  ? `needs ${short.map(n => `${needs[n] - have(n)} more ${n}`).join(" · ")}`
                  : b.min + returnCost() > timeLeft()
                    ? "not enough time left"
                    : null
        return { k, level: b.level, needs: { ...needs }, cost: b.min, why }
      })
    },
    gateDir: () => gateDir,
    typeNameAt,
    log: () => log,
    logMeta: () => logMeta,
    logAt: () => logAt, // where each entry left you: { at, spot }
    history: () => history,
    replaying: () => replaying,
    orient: () => orientOf(depth()),
    worldStamp: () => worldStamp, // display cache key: bumps only when the walkable world changes
    // the pack & the works
    // FRESH counts only (spoiled instances are gone), plus per-item detail
    // for the pack card: how many, and the soonest spoil (world-min from now)
    inventory: () => {
      const out = {}
      for (const k in inventory) {
        const n = countOf(k)
        if (n > 0) out[k] = n
      }
      return out
    },
    // FOOD IS TIME — what the menu lists. eatList: every edible kind on your
    // back with what a bite would ADD today (oldest instance's nourishment,
    // clipped by the caps). pantry: every RAW food on your back or at your feet, in the table's
    // own order (so a kitchen seat never moves), with how many — what the fire
    // could still do something with. cookPlan: what a pot of them would make.
    eatList: () =>
      Object.keys(inventory)
        .map(k => {
          const f = countOf(k) ? foodOf(k) : 0
          return f > 0 ? { k, food: eatBoostOf(f), meal: f, cost: EAT_MIN } : null // food: what it adds to today; meal: how far it pushes the meal clock
        })
        .filter(Boolean),
    pantry: () =>
      Object.keys(RESOURCES)
        .filter(k => potKind(k) && atHand(k) > 0) // the fire takes raw matter, never its own work — and the salt that seasons it
        .map(k => ({ k, n: atHand(k) })),
    cookPlan,
    fuel: () => fireAt(view().player)?.fuel || 0, // cooks left on what's burning on the fire you stand at
    atFire: () => !!fireAt(view().player), // standing at a cooking fire — the only place a pot goes on (RULES 94)
    fed: () => fed,
    packDetail: () => {
      const now = worldMin()
      return Object.keys(inventory)
        .map(k => {
          const fresh = freshOf(k)
          if (!fresh.length) return null
          const life = shelfOf(k)
          const spoilsIn = life === Infinity ? null : Math.max(0, Math.round(life - (now - Math.min(...fresh.map(i => i.at)))))
          return { k, n: fresh.length, spoilsIn }
        })
        .filter(Boolean)
    },
    loadOf,
    carryCap,
    worn, // the item keys you wear, one per kind (RULES 77)
    works: () => works.map(w => ({ ...w, at: w.at.slice() })), // the buildings that work their tile: { what, at, plant? }
    workAt: (g, what = null) => workAt(g, what), // the building of kind `what` on tile g (the first there, naming none)
    crumbled: () => crumbled.length, // how many edges have fallen from afar so far (the live shot reads what one action adds)
    crumbledSince: n => crumbled.slice(n).map(c => ({ far: c.far.slice(), home: c.home.slice(), side: c.side })),
    preserve: () => preserveFactor(), // the shelf-life multiplier your storage grants
    // RIVERS: is this tile water, what does a bridge here reach, and which
    // land could one be built to from where you stand (the far bank included —
    // that's the point of building it)
    isRiver,
    navWater, // …or any board water: everything you may wade into and a boat may navigate
    flowAt, // a river tile's distance to the sea along the river — the current runs down it; null off the river
    inRiver: () => isRiver(view().player),
    onWater: () => navWater(view().player), // river OR board water — where you're in the water
    // the boats: { at, kind, shore } — where each is moored, and the bank it lies
    // against (the land you last stepped off it onto, or null)
    boats: () => boats.map(b => ({ at: b.at.slice(), kind: b.kind, shore: b.shore ? b.shore.slice() : null })),
    boatsAtDayStart: () =>
      dayStart
        ? (dayStart.boats || (dayStart.raft ? [{ at: dayStart.raft, kind: "raft", shore: dayStart.raftShore }] : [])).map(b => ({
            at: b.at.slice(),
            kind: b.kind,
            shore: b.shore ? b.shore.slice() : null
          }))
        : [], // …and as today began
    aboard, // …whether you're standing in one
    riding, // …and its kind (null on foot)
    // THE BUILDS ON THE WATER, as the menu needs them: what a raft or a kayak
    // here would take and what's actually lying underfoot. null on dry land —
    // the only place the question means nothing.
    shortOf: needs => shortOf(needs), // kind → how many short of a bill, what lies at your feet counted
    raftPlan: () => {
      const p = view().player
      if (!navWater(p)) return null
      return { needs: { ...RAFT_NEEDS }, short: shortOf(RAFT_NEEDS), here: boats.some(b => b.kind === "raft" && eq(b.at, p)) }
    },
    kayakPlan: () => {
      const p = view().player
      if (!navWater(p)) return null
      return { needs: { ...KAYAK_NEEDS }, short: shortOf(KAYAK_NEEDS), level: KAYAK_LEVEL, here: boats.some(b => b.kind === "kayak" && eq(b.at, p)) }
    },
    hasBridge: (a, b) => hasBridge(a, b),
    bridges: () => [...bridges].map(bk => bk.split("|").map(k2 => k2.split(",").map(Number))),
    bridgeTargets: () => {
      const p = view().player
      if (!isRiver(p)) return []
      return walkNeighbors(p).filter(n => !navWater(n) && isDiscovered(n) && !hasBridge(p, n))
    },
    // storage: the stash on the tile underfoot (a home tile is a cell), plus
    // every stashed cell for the map — { item, n }
    canStash: () => !!stashKeyAt(view().player),
    notes: () => Object.entries(noted).map(([id, n]) => ({ id, ...n })), // every first, in the order it happened: { id, day, at, lore }
    // …as a LIST, one entry per kind lying here, in the order they were put down
    stashHere: () => {
      const sk = stashKeyAt(view().player)
      const s = sk && stash[sk]
      return s ? Object.keys(s).map(k => ({ item: k, n: s[k].length })) : null
    },
    // a take's walk round the piles here (see takePlan) — where it ends up, for the figure
    takePlan: (k, n = 1) => takePlan(k, n),
    // the tools equipped, longest-held first, and how many slots you have (RULES 103)
    equipped: () => equipped.filter(have),
    toolSlots,
    // every pile in the world — `at` is the GLOBAL tile it lies on, `piles`
    // each triangle of it that holds something (RULES 97): { tri, n }
    stashes: () =>
      Object.entries(stash).map(([sk, s]) => ({
        at: sk.split(",").map(Number),
        piles: (() => {
          const by = new Map()
          const kinds = new Map() // …and, by triangle, how many of each kind lie there
          for (const [k, arr] of Object.entries(s))
            for (const i of arr) {
              const t = triOfInst(i)
              by.set(t, (by.get(t) || 0) + 1)
              if (!kinds.has(t)) kinds.set(t, {})
              kinds.get(t)[k] = (kinds.get(t)[k] || 0) + 1
            }
          // each pile: its triangle, how many things, and the kind most of them are
          return [...by].map(([tri, n]) => ({ tri, n, item: Object.entries(kinds.get(tri)).reduce((a, b) => (b[1] > a[1] ? b : a))[0] }))
        })(),
        kinds: Object.keys(s).map(k => ({ item: k, n: s[k].length })),
        n: Object.values(s).reduce((a, arr) => a + arr.length, 0)
      })),
    camps: () => restSpots.slice(1).map(c => c.slice()),
    // A DRYING RACK's tile: how far its food has got — the least-dried unit's
    // share of its time, 0..1 — or 1 when all that's left there is dry; null
    // where no rack stands, or nothing dries or has dried on it
    // …per pile, now that a rack holds only what lies on it: the pile on
    // triangle `tri` of tile g, when that triangle is a rack's
    dryingAt: (g, tri = null) => {
      const sk = stashKeyAt(g)
      const rack = works.find(w => w.what === "drying rack" && eq(w.at, g) && (tri == null || !w.tris || w.tris.includes(tri)))
      const s = sk && rack && stash[sk]
      if (!s) return null
      const here = i => onWork(rack, i) && (tri == null || triOfInst(i) === tri)
      const now = worldMin()
      let least = null
      for (const raw of DRY_RAW)
        for (const i of (s[raw] || []).filter(here)) {
          const p = i.dry == null ? 0 : Math.min(1, (now - i.dry) / dryMinOf(raw, i))
          least = least == null ? p : Math.min(least, p)
        }
      if (least != null) return least
      return DRY_RAW.some(raw => (s[driedOf(raw)] || []).some(here) || (s[curedOf(raw)] || []).some(here)) ? 1 : null
    },
    // EVERY BUILDING, for the map (RULES 98): { what, at, tris } — tris null
    // for one from before buildings had a shape
    buildings: () => works.map(w => ({ what: w.what, at: w.at.slice(), tris: w.tris ? w.tris.slice() : null })),
    // …and THE BED, on home's middle tile (RULES 100): { at, tris }
    bed: () => ({ at: BED_AT.slice(), tris: bedTris(orientOf(depth())) }),
    // …and a building of kind `what` set down by triangle `tri` of tile g, as
    // the placing hand sees it before you go: the triangles it would cover and
    // why it can't stand there, if it can't — the site, the bill (what you
    // carry and what lies on that tile), and the time, the walk there included
    buildCheck: (what, g, tri) => {
      const b = BUILDS[what]
      const tris = footprintOf(what, tri)
      if (!b || !tris) return { tris, why: "it won't fit there" }
      if (skillOf("build") < b.level) return { tris, why: `needs build ${b.level}` }
      const site = buildSiteWhy(b, g, what, tris)
      if (site) return { tris, why: site }
      const short = Object.keys(b.needs).filter(k => countOf(k) + (b.atHand ? pileAt(g, k) : 0) < b.needs[k])
      if (short.length) return { tris, why: `needs ${short.map(k => `${b.needs[k] - countOf(k) - (b.atHand ? pileAt(g, k) : 0)} more ${k}`).join(" · ")}` }
      const at = triArea(tris[0])
      let cost
      let back
      if (eq(g, view().player)) {
        cost = at === spot ? 0 : standCharge(at)
        back = at === spot ? returnCost() : standBack(at)
      } else {
        const path = routeTo(g, at)
        if (!path) return { tris, why: "no way there" }
        cost = pathCharge(path, spot) + legCharge(path, at)
        back = retAfterPath(path, at)
      }
      return { tris, why: cost + b.min + back > timeLeft() ? "not enough time left" : null, cost: cost + b.min }
    },
    larders: () => larders.map(c => c.slice()), // the home tiles a larder stands on
    winter: () => winterOn(day), // is it winter today (the last three months of the year)
    atRestSpot: () => restSpots.some(s => eq(s, view().player)),
    atBed, // …and on the area of it you may sleep on: home's middle, or any of a camp
    // WHAT THE TILE UNDERFOOT OFFERS, one row per yield — the ground row and
    // its hover labels read this: the verb (gather/hunt), the tool a hunt
    // wants, the eased minutes, and every reason it can't be taken right now.
    // null where nothing grows.
    gatherInfo: () => {
      const g = view().player
      const list = yieldsAt(g).map(res => ({
        res,
        verb: verbOf(res),
        tool: RESOURCES[res].hunt || null,
        place: yieldPlace(g, res), // where on the tile it is: { area, tri } (RULES 97)
        walk: takeWalk(res), // …the walk there from where you stand
        cost: takeWalk(res) + takeCostAt(g, res), // …and the take with that walk in it
        ready: takeReadyAt(g, res),
        regrow: regrowProgress(g, res), // how far it has grown back since you took it, 0..1 (1 and past: back) — null where never taken
        full: loadOf() + RESOURCES[res].weight > carryCap(),
        lacks: lacksGear(res), // the tool this hunt needs and you haven't got
        below: lacksLevel(res) // …the level of its skill it needs and you haven't reached
      }))
      return list.length ? list : null
    },
    // every yield of a tile: { res, verb, tool, ready } — the raw list
    yieldsAt: g => yieldsAt(g).map(res => ({ res, verb: verbOf(res), tool: RESOURCES[res].hunt || null, ready: takeReadyAt(g, res) })),
    // a tile's forage at a glance, or null if nothing grows there: the first
    // yield, whether ANY of them is ready, and the slowest way back among the
    // ones you've picked (0..1). The map's gather mark reads this.
    gatherStateAt: g => {
      const ys = yieldsAt(g)
      if (!ys.length) return null
      let progress = 1
      for (const res of ys) {
        const p = regrowProgress(g, res)
        if (p != null) progress = Math.min(progress, p)
      }
      return { res: ys[0], ready: ys.some(res => takeReadyAt(g, res)), progress: Math.max(0, Math.min(1, progress)) }
    },
    // the regrow ring for ONE tile — { ready, progress } for the slowest of the
    // yields you've picked there, else null. Per-tile so the renderer can bake
    // it with the ground instead of sweeping every gathered tile each frame.
    regrowRingAt: g => {
      let progress = null
      for (const res of yieldsAt(g)) {
        const p = regrowProgress(g, res)
        if (p != null && (progress == null || p < progress)) progress = p
      }
      if (progress == null) return null
      return { ready: progress >= 1, progress: Math.max(0, Math.min(1, progress)) }
    },
    // every yield ever taken on ONE tile, gathered or hunted — [{ res, verb }].
    // The scout map's hover reads it.
    takenAt: g => yieldsAt(g).filter(res => gatheredAt[regrowKey(g, res)] != null).map(res => ({ res, verb: verbOf(res) })),
    canAct: a => !!ACTIONS[a.type] && !replaying && !!ACTIONS[a.type].can(a),
    // rules queries (all coordinates GLOBAL)
    onMap, // is this a tile of the map at all (board land or river)?
    boardHexOf,
    boardCentreOf,
    centreOf: c => boardCentre(c), // parent hex → its board's global centre (minimap detail)
    boards: () => net.order.map(c => c.slice()), // every board's parent cell, in crossing order from home
    boardInfo: c => boardInfo(c) || null, // { c, sides, gapDir, hops } — a pentagon's gapDir is the parent DIR its wedge faces
    tilesOf, // interior tiles a board has: 61, or 51 for a pentagon
    mapReach: () => Math.max(...net.order.map(c => Hex.length(boardCentre(c)))), // the farthest board centre, in tiles
    isDiscovered,
    discovered: () => [...ground().discovered].map(Hex.fromKey), // every tile found on this depth's lattice
    foundOn, // parent hex → the tiles found on that board (its centre included)
    isFrontier,
    canMove,
    canScout,
    canEnter,
    routeTo,
    pathCost, // (path, spot it sets off from — yours if it starts where you stand, else the centre)
    pathCharge, // …the same
    stepCharges: (path, s0) => pathSteps(path, s0).prices, // each step's own charge along a route, in order
    spotsAlong: (path, s0) => pathSteps(path, s0).spots, // …and the spot it stands on at each of its tiles
    spotAfter, // the area a route lands you on (see SPOT_C)
    spot: () => spot, // which area of your tile you stand on (SPOT_C)
    canStand, // could you walk to this other area of your tile (a move with `spot`)…
    standCharge, // …what it charges…
    standBack, // …and the way home from it
    legCharge, // (path, area) — what a move's walk inside its last tile, to that area, charges
    stepCost,
    stepCostAt,
    wornAt: g => wornAt(g), // times you've walked onto a tile (drives its wear discount)
    wearFactor: g => wearFactor(g), // the current step-cost multiplier from wear (1 → WEAR_FLOOR)
    scoutCost,
    scoutCostAt,
    scoutChargeAt,
    returnCost,
    returnFrom,
    // …and the reserve from a RIVER tile, which has none of its own: give the
    // bank you'd be leaving by (the one you waded in from, or a bridged one).
    // The UI hovering a river tile should ask this, with the route's last land
    // tile — returnFrom alone reads Infinity there, by design.
    returnVia,
    // …and the ready-made answer for a whole ROUTE: the reserve you'd be left
    // with on arriving by it, water and raft included. Preview code wants this
    // one, never returnFrom on the destination alone.
    retAfterPath,
    homePath,
    homePathFrom: (src, from = null, s0) => homePathFrom(src, from, s0 ?? spotFrom(src)), // the way home from a given tile and spot (the ghost mid-move)
    prevTrail: () => dayGhost, // yesterday's full walked trail (the ghost), or null
    wallsAt: wallBits,
    streamAt: streamBits, // which sides of a tile its board's stream runs along, as DIR bits
    reachableDots,
    // actions
    dispatch,
    apply,
    beginReplay,
    endReplay,
    // persistence
    serialize,
    hydrate,
    hydrateProgressive,
    salvageProgressive
  }
}
