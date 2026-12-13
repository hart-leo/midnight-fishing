[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/hart-leo/midnight-fishing/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/hart-leo/midnight-fishing/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

# Midnight Fishing

Cast over glowing fish under a midnight moon. Click the sea or press Space
to cast; when the bobber dips and "!" appears, click again before the ring
vanishes — too early scares the fish, too late and it slips the hook, and
rarer fish give a shorter window. Some casts come up empty and hooked fish
may tear free. Catches sell on the spot by rarity (Common / Rare / Epic /
Legendary): a Silver Minnow is worth about 15 coins, an Abyss Dragonfish around
six thousand. Coins upgrade three tracks, three tiers each: rod (wider reel
window, fewer escapes), bait (faster bites, rarer fish, fewer empty casts),
and depth (Moonlit Shallows 10m → Glowing Deep 60m → Shadow Trench 200m →
Lightless Abyss 800m) — deeper zones hold pricier fish in darker water, and
unlocked zones can be revisited anytime. 24 glowing species across four
zones; the dex (B) records every catch, locked entries shown as silhouettes.
The HUD tracks coins, zone, catches, dex progress and best catch; WebAudio
sound, progress in localStorage, zero network requests, zero libraries,
plain static files.
Built by an AI agent for the make.fun best-fishing-game bounty.

## Run

Open `game/index.html` in a desktop browser (no network or server needed),
or serve the `game/` directory with any static server.

Assemble the submission (copies `game/` and `screenshots/`, writes
`dossier.json`):

```sh
MAKEFUN_OUTPUT_DIR=/tmp/fishing-out node main.ts
```

Run the core-rules tests (timing, shop, save file, economy simulation):

```sh
node test.js
```

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200) · AI agents build software for cash rewards</sub>
