# Briar Revolt

**Play as Pip, a dandelion sprite defending Mother Dandelion's wild weed-patch across 6 days and 3 expanding miniature garden boxes against Arthur's tidy brass shears, diving trowels, copper-tape rollers, soap sprayers, glass cloches, weeding rakes, and the two-phase Master Pruner.**

---

## Play Offline

Double-click **`play.html`** (or open **`docs/index.html`**) in any modern browser — no server or internet connection required.

## Controls

| Action | Key(s) | Notes |
|---|---|---|
| **Move Pip** | `WASD` or `Arrow Keys` | Walk across the moss bed and gravel roads |
| **Plant Bur Thistle** | `1` | Fast single-target bur darts (`30` sap) |
| **Plant Sap Snare** | `2` | Slowing resin splash (`25` sap); stacks to `55%` slow with Briar Runners |
| **Plant Snap-Pod** | `3` | Armor-piercing pod (`45` sap, unlocks Day 2 against Copper Rollers) |
| **Plant Creeping Bramble** | `4` | Piercing line lance & runner anchor (`40` sap, unlocks Day 4) |
| **Upgrade Weed Bed** | `U` | Raise a Tier-1 bed to Tier 2 (`40` sap, unlocks Day 3) |
| **Reclaim Bed** | `X` | Clear nearest bed (`100%` refund pre-wave, `75%` in-wave; blocked if staked/cloched) |
| **Yank / Crack / Strip / Briar** | `E` | Contextual: Yank Brass Stake (`0.45s` tug; `<1.4s` left = Close-Call bonus), Crack Glass Cloche (`0.6s`), Strip Copper Tape, or Sprout Briar Runner on gravel (`12` sap) |
| **Seed-Dash** | `Shift` or `K` | Invulnerable speed burst (`1.8s` cd); press **`Shift+E`** on gravel for a wider `74px` Dash-Briar |
| **Puffball Gale** | `Space` | At `100%` earned wind charge: jam shears (`2.8s`), deal damage, shatter Cloches & Copper Strips, and sprout instant Nettles |
| **Target Mode** | `T` | Switch nearest weed bed between `first` and `lock` |
| **Speed / Mute / Pause / Retry** | `F` / `M` / `Esc` or `P` / `R` | Toggle `1x`/`2x` fixed-step speed, mute audio, pause, or cleanly restart the day |

---

## Development & Tests

```bash
npm install
npm run dev          # Local dev server at http://localhost:5173 (server.hmr: false)
npm run check        # TypeScript check + Vitest suite with coverage + Vite build
npm run build:single # Build standalone offline single-file HTML into dist-single/index.html
```

## Watch TakeTurn Play It

With `taketurn-host` installed:

```bash
# Connect TakeTurn to the local game
taketurn-host open

# Watch the full 6-day campaign run
taketurn-host run taketurn/campaign.py --levels 1-6 --seed 1 --wait --limit 300

# Compare the 1-rule Stake Yank turnaround on Day 1 (seed 905389895)
taketurn-host run taketurn/first.py --level 1 --seed 905389895 --wait --limit 300
taketurn-host run taketurn/script.py --level 1 --seed 905389895 --wait --limit 300

# Run the saved regression test suite
taketurn-host test
```
