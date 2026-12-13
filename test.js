'use strict';
/* Midnight Fishing core tests: catalogue shape, cast/bite/reel timing
   (success, too-early, too-late), shop rules, save round-trip and
   corruption handling, plus Monte-Carlo checks that bait/depth really
   raise expected value and that the early economy can afford upgrades.
   Run: node test.js */

const assert = require('node:assert');
const {
  mulberry32, RARITIES, RARITY_ORDER, SPECIES, UPGRADES, TRACKS,
  createState, unlockedSpecies, rollFish, waitMs, biteWindowMs,
  cast, update, reel, nextCost, buyUpgrade, collectionProgress,
  serialize, deserialize,
} = require('./game/game.js');

// ---- catalogue: 24 species, 4 zones x 6, unique ids ----
assert.strictEqual(SPECIES.length, 24);
assert.strictEqual(new Set(SPECIES.map((s) => s.id)).size, 24, 'duplicate species id');
for (let depth = 0; depth <= 3; depth++) {
  const zone = SPECIES.filter((s) => s.depth === depth);
  assert.strictEqual(zone.length, 6, `zone ${depth} should hold 6 species`);
  for (const rarity of RARITY_ORDER) {
    assert.ok(zone.some((s) => s.rarity === rarity),
      `zone ${depth} must hold at least one ${rarity}`);
  }
}
for (const s of SPECIES) {
  assert.ok(s.value > 0 && s.kg[0] > 0 && s.kg[1] > s.kg[0], `bad numbers for ${s.id}`);
  assert.ok(RARITIES[s.rarity], `unknown rarity for ${s.id}`);
}
// deeper zones pay more at every rarity
for (const rarity of RARITY_ORDER) {
  const byDepth = SPECIES.filter((s) => s.rarity === rarity)
    .sort((a, b) => a.depth - b.depth).map((s) => s.value);
  for (let i = 1; i < byDepth.length; i++) {
    assert.ok(byDepth[i] > byDepth[i - 1], `${rarity} value must rise with depth`);
  }
}
// rarer fish give a shorter bite window
for (let i = 1; i < RARITY_ORDER.length; i++) {
  assert.ok(RARITIES[RARITY_ORDER[i]].windowMs < RARITIES[RARITY_ORDER[i - 1]].windowMs);
}
console.log('catalogue: 24 species, 4 zones x 6, values rise with depth');

// ---- upgrades: three tracks, three tiers each, rising costs ----
assert.deepStrictEqual(TRACKS, ['rod', 'bait', 'depth']);
for (const track of TRACKS) {
  assert.strictEqual(UPGRADES[track].tiers.length, 4, `${track} tiers`);
  assert.strictEqual(UPGRADES[track].costs.length, 3, `${track} costs`);
  const c = UPGRADES[track].costs;
  assert.ok(c[0] < c[1] && c[1] < c[2], `${track} costs must rise`);
}
// rod lengthens the window, bait shortens the wait
{
  const s = createState();
  const fish = { rarity: 'epic' };
  const w0 = biteWindowMs(s, fish);
  s.levels.rod = 3;
  assert.ok(biteWindowMs(s, fish) > w0 + 500, 'top rod should add 700ms window');
  const rngA = mulberry32(7);
  const rngB = mulberry32(7);
  const fresh = createState();
  const baited = createState();
  baited.levels.bait = 3;
  let waitFresh = 0;
  let waitBaited = 0;
  for (let i = 0; i < 2000; i++) {
    waitFresh += waitMs(fresh, rngA);
    waitBaited += waitMs(baited, rngB);
  }
  assert.ok(waitBaited < waitFresh * 0.85,
    `top bait wait ${waitBaited} should be <85% of plain (2.6s sink floor included) ${waitFresh}`);
  console.log(`upgrades: rod window +700ms at top tier, bait wait x${(waitBaited / waitFresh).toFixed(2)}`);
}

// ---- core loop timing: cast -> bite -> reel inside the window ----
{
  const s = createState();
  const rng = mulberry32(4242);
  const fish = cast(s, 1000, rng);
  assert.ok(fish && s.phase === 'waiting' && s.stats.casts === 1);
  assert.ok(s.biteAt > 1000 && s.biteDeadline > s.biteAt);
  assert.strictEqual(cast(s, 1100, rng), null, 'cannot cast twice');
  assert.strictEqual(update(s, s.biteAt - 1), null, 'no bite before biteAt');
  assert.strictEqual(update(s, s.biteAt), 'bite');
  assert.strictEqual(s.phase, 'biting');
  const coinsBefore = s.coins;
  assert.strictEqual(reel(s, s.biteDeadline, () => 0.99), 'caught', 'reel at deadline still counts');
  assert.strictEqual(s.phase, 'caught');
  assert.strictEqual(s.coins, coinsBefore + fish.value, 'fish sold on the spot');
  assert.strictEqual(s.collection[fish.speciesId], 1);
  assert.strictEqual(s.stats.caught, 1);
  assert.strictEqual(reel(s, s.biteDeadline + 10), 'dismissed');
  assert.strictEqual(s.phase, 'idle');
  console.log(`loop: caught ${fish.name} (${fish.rarity}) for ${fish.value} coins`);
}
// too early spooks the fish; too late lets it escape
{
  const s = createState();
  cast(s, 0, mulberry32(11));
  assert.strictEqual(reel(s, 100), 'early');
  assert.strictEqual(s.phase, 'idle');
  assert.strictEqual(s.stats.early, 1);
  assert.strictEqual(s.coins, 0);

  cast(s, 0, mulberry32(12));
  assert.strictEqual(update(s, s.biteAt), 'bite');
  assert.strictEqual(update(s, s.biteDeadline + 1), 'escaped');
  assert.strictEqual(s.phase, 'idle');
  assert.strictEqual(s.stats.escaped, 1);

  // sleeping through the whole window also escapes, via update alone
  cast(s, 0, mulberry32(14)); // seed 13 is an empty cast in the new miss mechanic
  assert.strictEqual(update(s, s.biteDeadline + 5000), 'escaped');
  assert.strictEqual(s.stats.escaped, 2);
  console.log('loop: early reel spooks, late reel / slept-through window escapes');
}

// ---- shop: cannot overspend, maxes out, deducts exactly ----
{
  const s = createState();
  assert.strictEqual(buyUpgrade(s, 'rod'), false, 'no coins, no rod');
  s.coins = 10000;
  for (const track of TRACKS) {
    let spent = 0;
    for (let lv = 0; lv < 3; lv++) {
      const cost = nextCost(s, track);
      assert.strictEqual(cost, UPGRADES[track].costs[lv]);
      assert.strictEqual(buyUpgrade(s, track), true);
      spent += cost;
    }
    assert.strictEqual(nextCost(s, track), null, `${track} maxed`);
    assert.strictEqual(buyUpgrade(s, track), false, `${track} cannot exceed max`);
    assert.strictEqual(spent, UPGRADES[track].costs.reduce((a, b) => a + b, 0));
  }
  assert.strictEqual(buyUpgrade(s, 'boat'), false, 'unknown track rejected');
  assert.strictEqual(unlockedSpecies(s).length, 24, 'max depth unlocks everything');
  console.log('shop: exact deduction, no overspend, hard max at tier 3');
}

// ---- save round-trip + corruption tolerance ----
{
  const s = createState();
  s.coins = 777;
  s.levels = { rod: 2, bait: 1, depth: 3 };
  s.collection = { silver: 9, abyssdragon: 1 };
  s.stats = { casts: 30, caught: 21, escaped: 6, early: 3, earned: 2400, bestValue: 2400, missed: 2 };
  const back = deserialize(serialize(s));
  assert.strictEqual(back.coins, 777);
  assert.deepStrictEqual(back.levels, s.levels);
  assert.deepStrictEqual(back.collection, s.collection);
  assert.deepStrictEqual(back.stats, s.stats);
  assert.strictEqual(back.phase, 'idle', 'runtime phase is not saved');

  for (const junk of ['', 'not json', 'null', '42', '{"coins":-5}',
    '{"levels":{"rod":99},"collection":{"nope":3,"silver":-2}}']) {
    const d = deserialize(junk);
    assert.ok(d.coins >= 0 && d.levels.rod <= 3, `junk save not sanitised: ${junk}`);
    assert.ok(!('nope' in d.collection), 'unknown species dropped');
  }
  const prog = collectionProgress(back);
  assert.deepStrictEqual(prog, { found: 2, total: 24, caught: 10 });
  console.log('save: round-trip exact, corrupt saves sanitised');
}

// ---- Monte Carlo: rolls stay legal; bait+depth raise expected value ----
function sample(levels, n, seed) {
  const s = createState();
  s.levels = { ...levels };
  const rng = mulberry32(seed);
  let value = 0;
  const byRarity = { common: 0, rare: 0, epic: 0, legend: 0 };
  for (let i = 0; i < n; i++) {
    const f = rollFish(s, rng);
    assert.ok(f.depth <= levels.depth, 'rolled a fish from a locked zone');
    assert.ok(f.value >= 1 && f.kg > 0);
    value += f.value;
    byRarity[f.rarity]++;
  }
  return { avg: value / n, byRarity };
}
{
  const n = 20000;
  const start = sample({ rod: 0, bait: 0, depth: 0 }, n, 20261213);
  const mid = sample({ rod: 1, bait: 1, depth: 1 }, n, 20261213);
  const maxed = sample({ rod: 3, bait: 3, depth: 3 }, n, 20261213);
  console.log(`expected value per catch: start ${start.avg.toFixed(1)} -> ` +
    `mid ${mid.avg.toFixed(1)} -> maxed ${maxed.avg.toFixed(1)} coins`);
  console.log(`legend rate: start ${(100 * start.byRarity.legend / n).toFixed(2)}% -> ` +
    `maxed ${(100 * maxed.byRarity.legend / n).toFixed(2)}%`);
  assert.ok(start.avg > 60, 'starting fish should pay generously (~77 coins/catch)');
  assert.ok(mid.avg > start.avg * 1.8, 'first upgrades should roughly double income');
  assert.ok(maxed.avg > start.avg * 8, 'maxed setup should earn far more');
  assert.ok(maxed.byRarity.legend > start.byRarity.legend,
    'top bait should raise legend rate');
  assert.ok(start.byRarity.common > start.byRarity.legend * 8,
    'commons should dominate at the start');
}

// ---- economy: perfect play affords the first upgrade quickly ----
{
  const s = createState();
  const rng = mulberry32(31337);
  let now = 0;
  let catchesToFirstUpgrade = -1;
  for (let i = 0; i < 60; i++) {
    cast(s, now, rng);
    const ev = update(s, s.biteAt); // may be 'nothing' (empty cast)
    if (ev === 'bite') {
      const r = reel(s, s.biteAt + 50, rng); // may be 'lost' (tore free)
      assert.ok(r === 'caught' || r === 'lost', `unexpected reel result ${r}`);
      if (r === 'caught') reel(s, s.biteAt + 60); // dismiss
    }
    now += 10000;
    if (catchesToFirstUpgrade < 0 && s.coins >= UPGRADES.bait.costs[0]) {
      catchesToFirstUpgrade = s.stats.caught;
    }
  }
  console.log(`economy: first upgrade (${UPGRADES.bait.costs[0]} coins) affordable after ` +
    `${catchesToFirstUpgrade} perfect catches; 60 casts earned ${s.stats.earned}`);
  assert.ok(catchesToFirstUpgrade > 0 && catchesToFirstUpgrade <= 6,
    'first upgrade should come within 6 catches');
}

console.log('PASS');
