# Playing anon & mato from the shell

You play one person in a hex world. There is no winning or losing: you live
day by day, find the land, gather, make things, build and learn. A good game
finds more, lasts longer and grows more skilled. Never get stuck.

## Commands

    bun tools/play.mjs look
    bun tools/play.mjs do '<action>' --why "one short line: what you're doing and why"
    bun tools/play.mjs do '[<action>, <action>, …]' --why "…"

    bun tools/play.mjs find wood     (known tiles that yield it, nearest first)
    bun tools/play.mjs journal       (everything the inner voice has written)

The first time you do each thing, or reach a moment (the gate, another board,
a figure, exhaustion), your inner voice writes it down: a `VOICE` block after
the action. The more lore you have, the more it notices.

A list runs in order and stops at the first refusal; the refusal says why.
Add `"try":true` to an action to skip it on a refusal instead of stopping.
Every call prints what you can now see. `--why` is shown to the person
watching, under the board, while those actions play. Write one for every call.

## Time is energy

- Everything costs **minutes**. "time left" is what you can still spend
  today: the least of your budget, the minutes until your next meal is due
  and the minutes until bed is due.
- **Tomorrow's budget is the number of tiles you've found** (plus one), up to
  a full day. Day one has one minute. Finding land is what makes the days
  longer.
- The day ends when you `rest` on a bed: home's centre `[0,0]` on its middle
  area (spot 0), or on a camp already standing. You can rest only after
  doing something that day.
- **You can never be stranded.** The sim refuses any action that would leave
  you without the minutes to walk back to a bed. "way home" is that reserve.
- A meal is due 3 hours after waking. Eating pushes it on by the food's own
  minutes. The day's end moves only when that push carries the meal past it,
  by what it goes past (up to 60 a day); while the meal is due before the
  end, eating moves the meal alone.

## Moving and finding

- `{"type":"scout","target":[q,r]}` reveals one fog tile **next to you**
  without moving. Scouting is cheap near home and gets dearer the farther
  the tile is from home.
- `{"type":"scoutAround"}` scouts every fog tile next to you that you can
  afford, cheapest first. It is written to the save as plain scouts.
- `{"type":"move","target":[q,r]}` walks to any **discovered** tile. It routes
  itself, including leaps, the diagonal jumps over dry land. Add `"spot":0` to
  end on the tile's middle.
- Ground prices differently: forest, marsh and mountains are slower, high
  ground much slower, and paths you've walked before get cheaper. A heavy
  pack slows every step.
- You start inside **home**, a walled board of 61 tiles. Its gate opens once
  every home tile is found and you stand on the doorstep. A kit of materials
  lies there when it opens. Every other wall edge of home looks out along its
  own line, through its middle, to the last tile of the map: finding that far
  tile fells the edge, opening a new way out, and leaves the same kit on its
  tile.
- Beyond the walls is the **river** ringing every board. You wade into water
  from a bank and can only leave the way you came, unless you build a
  **raft** (`{"type":"raft"}`, standing in water) or a **bridge**
  (`{"type":"bridge","to":[q,r]}`, standing in the river, to the far bank).
- Boats stay where you leave them, and you can build as many as you like.
  Wade onto a boat's tile to board it (the best one, if two lie there), and it
  comes along as you move over water. A raft step costs twice the water's
  price. The **kayak** (`{"type":"kayak"}`, standing in water, build 3:
  branches 4, leather 2, rope 1, 60 minutes) steps at the water's own price,
  feels deep water less, and halves the price of a scout made from it.
- Every board but home has a **figure** at its centre who can teach you
  skills (`{"type":"learn","skill":"…"}` beside them, about an hour per
  lesson). Twelve of them are masters.

## Things

- `{"type":"gather","item":"berries"}` / `{"type":"hunt","item":"fish"}`:
  what the tile you stand on yields (see HERE). Hunting needs its tool. A
  spot gets tired as you work it and grows back over days. Each yield sits
  in one area of its tile (an animal turns up somewhere else in that area each
  morning); a take walks you there first, and the walk is part of its minutes.
- What you drop lies where you stand on the tile, and `take` walks you to the
  nearest pile holding the thing first.
- `{"type":"eat","item":"…"}`, `{"type":"drop","item":"…","n":1}`,
  `{"type":"take","item":"…","n":1}`
- `{"type":"craft","recipe":"…"}`: materials come off the ground at your feet
  first, then off your back.
- `{"type":"cook","pot":{"fish":1,"berries":2}}` only standing at a COOKING
  FIRE, which you build: `{"type":"build","what":"cooking fire"}` (build 1,
  three shards — break a rock into three — 15 minutes) on any land, home's
  tiles included. The bed is not a fire. Cooked food is worth three times its
  raw value and keeps longer. Each fire keeps its own fuel and burns charcoal,
  firewood or branches: a branch lasts two cooks, a firewood four, charcoal
  ten. Split a wood into four firewood with the axe
  (`{"type":"craft","recipe":"firewood"}`). Build a fire out where you hunt and
  the catch is a dish the same day.
- Rope shoes (`craft`, two rope and two cord): worn like the basket, they take
  a tenth off every step you take on foot (not a boat's).
- An edge (the cutter, the axe or the knife) digs roots and prises oysters.
  The knife (craft 3: a cutter, a branch and a cord) is an edge, and with it on
  you every cook and every craft takes three quarters of its time.
- A tool works only while EQUIPPED: a bare hand holds one, a belt (one rope)
  gives six. `{"type":"equip","item":"axe"}` equips one from your pack, putting
  away the one held longest when the slots are full; a tool you make or pick up
  takes a free slot by itself. What you wear weighs nothing: your equipped
  tools, your carrier and your shoes. The carrying pole (two baskets, a branch
  and a rope) replaces the basket with far more room.
- `{"type":"build","what":"larder"}` on a home tile: food you put down on it
  keeps twice as long. (Camps aren't in the game a person plays, so they're
  refused here; home is your one bed.)
- Buildings stand on triangles of their tile's lattice (a fire one, a rack two,
  a pit three, a larder four, a garden six, a weir four in a strip). Add
  `"tri":<0–383>` to a build to set it down by that triangle; without one it
  goes nearest the tile's middle. A tile holds one of each kind, never two on a
  triangle, and each works only what lies ON it (drop onto its triangles with
  `"tri"` on the drop). All but the weir go on home tiles:
  - charcoal pit (rock 3, branches 2): each wood left on it overnight is two
    charcoal by morning. Charcoal burns ten cooks, and the fire takes it first.
  - drying rack (build 1, branches 4, cord 2): fruit, berries, fish and hare lying on
    it dry on their own clock (fruit and fish three days, berries four, hare two, from
    when each went up) and don't spoil while they hang; taken down early, the drying
    is lost. Dried: worth what they were raw, keeping a month,
    still cookable.
  - tanning rack (branches 4, rope 1): every raw hare you cook with an edge (cutter,
    axe or knife) on you leaves its hide on the ground at the fire, where it rots in two days; a hide left two
    nights on the rack (where it doesn't rot) with a herb beside it becomes
    leather.
  - fish weir (rock 4, built standing in a river): two fish land on its tile
    every morning.
  - garden plot (build 2, branches 2), raised empty. Sow it standing on it
    with one fruit, plant or berries at hand: `{"type":"plant","item":"fruit"}`
    (5 minutes; sowing again replaces the crop). The tile then yields it;
    picking it trains farm, and farm sets how many picks it gives before it
    tires.

## The year

Day 1 is early spring. The last three months of every year, days 271–360,
are winter: berries, fruit and plants are gone, spots tire sooner and grow
back slower, and hunted places take twice as long to recover. Your budget
doesn't shrink, but food is what stretches a day past three hours, so winter
without stored food means short days. Lay food by in a larder before it comes.

Skills rise by doing: scout by scouting, travel by walking, craft by making,
and so on. Higher skills make those actions cheaper. `rules` lists the
recipes and yields as they stand in the code now.

## Reading `look`

The map is pointy-top hexes: row `r` on the left, `q` rising to the right.
The six neighbours of `[q,r]` are `[q±1,r]`, `[q,r-1]`, `[q+1,r-1]`,
`[q-1,r+1]` and `[q,r+1]`. GO lists known tiles beside fog that you could
walk to now, with the walk's cost and the way home from there.
