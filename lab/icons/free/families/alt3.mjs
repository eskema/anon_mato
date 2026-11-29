// The shapes v3 tried and did not pick, kept so one can be swapped in. Each is
// a drawing from cand3/, where every candidate of the v3 round lives.
import { icons as L } from "../cand3/land.mjs"
import { icons as F } from "../cand3/forage.mjs"
import { icons as Q } from "../cand3/quarry.mjs"
import { icons as R3 } from "../cand3/r3.mjs"
import { icons as R4 } from "../cand3/r4.mjs"
import { icons as R6 } from "../cand3/r6.mjs"
export const family = "alt3"
const pick = (d, concept) => ({ concept, svg: d.svg })

export const icons = {
  "water, fans": pick(L.water_c, "v2's sea pattern in two bold rings. Read cold, people took it for loaves or baskets, so the waves went in instead"),
  "beach, v2 sea": pick(L.beach_a, "v2's own beach with everything larger: the starfish and the slab of sea"),
  "cliff, headland": pick(R3.cliff_h, "the ground climbs to a lip and stops. Read cold it came out as a rocky outcrop"),
  "plants, twisted leaf": pick(F.plants_a, "v2's own idea, larger: a leaf given half a turn. With the names in front of them readers kept giving it to herbs, and the lavender to plants"),
  "plants, tuft": pick(F.plants_b, "a tuft of long fibre leaves from one root. The boldest at 16px, but it loses v2's twist"),
  "nuts, one acorn": pick(F.nuts_e, "a single acorn, drawn nut in a scaled cup, with an oak leaf. The clearest acorn at 16px"),
  "herbs, leafier": pick(R3.herbs_c, "the lavender with two pairs of leaves down its stem. Read cold it was the only one called a herb, but with the names in front of them readers gave it to plants"),
  "herbs, sprig": pick(R3.herbs_d, "the herb as it is usually drawn: a curved stem with leaves in pairs. Read cold it came out as wheat"),
  "herbs, bundle": pick(F.herbs_b, "a lavender spike and a leafy sprig tied together"),
  "eggs, on straws": pick(F.eggs_a, "v2's own eggs, larger, on a few straws and no nest. At 16px they were taken for a beach"),
  "kelp, fan": pick(F.kelp_b, "the three straps fanned from one holdfast"),
  "fish, through": pick(Q.fish_a, "v2's own leap, larger: the tail still passing through the ripple"),
  "hare, gathered": pick(Q.hare_b, "the hare mid-bound, hind legs swung under: more compact, so a little clearer at 16px"),
  "eel, finned": pick(R3.eel_c, "a full S with a ragged fin along the back"),
  "rock, pile": pick(R4.rock_p, "three stones in a pile, one in each tone. Read cold it still came out as a stone hut"),
  "shard, rubble": pick(R6.shard_q, "three sharp-cornered chunks and two chips"),
  "shard, split lump": pick(Q.shard_a, "v2's own shard with a wider break. With the names in front of them, readers kept giving this one to the cliff or the crusher"),
  "rope, ring": pick(Q.rope_d, "the coil seen from above with its end left out. It looked like a snail"),
  "crusher, pounder": pick(R4.crusher_q, "a pounding stone stood on the rock it is splitting"),
}
