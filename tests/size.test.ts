import { describe, expect, it } from "vitest";
import { chooseRootTrait, createDefaultSave, recordDayResult } from "../src/rules/save";
import {
  applyInput,
  BRAMBLE_COST,
  createGame,
  dist,
  getRunnerCost,
  POD_COST,
  SAP_SNARE_COST,
  stepGame,
  THISTLE_COST,
  UPGRADE_COST,
} from "../src/rules/sim";
import type { GameState, RootTraitId } from "../src/rules/types";

interface StrategyProfile {
  name: string;
  usePod: boolean;
  useUpgrade: boolean;
  useBramble: boolean;
  useClocheCrack: boolean;
  useCopperStrip: boolean;
  useFinaleBloom: boolean;
  splitLanes: boolean;
  priorityPlots: string[];
}

function playWithStrategy(
  day: number,
  seed: number,
  strat: StrategyProfile,
  opts: { carriedTurf?: number; traits?: RootTraitId[] } = {},
): GameState {
  const s = createGame(seed, day, {
    carriedTurf: opts.carriedTurf ?? 0,
    traits: opts.traits ?? [],
  });

  for (let step = 0; step < 60 * 95 && !s.over; step++) {
    // Day 6 Final Bloom press
    if (s.finaleBloomReady && strat.useFinaleBloom) {
      applyInput(s, "move", [0, 0]);
      applyInput(s, "gale");
      stepGame(s);
      continue;
    }

    if (s.player.yankStakeId !== null || s.player.crackClocheId) {
      applyInput(s, "move", [0, 0]);
      stepGame(s);
      continue;
    }

    // 1. Stakes take priority (if the strategy moves across lanes or stays near its start zone)
    if (s.stakes.length > 0) {
      const st = s.stakes[0];
      const reachable = strat.splitLanes || Math.abs(st.z - 280) <= 130;
      if (reachable) {
        const dx = st.x - s.player.x;
        const dz = st.z - s.player.z;
        if (Math.hypot(dx, dz) <= 60) {
          applyInput(s, "move", [0, 0]);
          applyInput(s, "sprout");
        } else {
          applyInput(s, "move", [dx, dz]);
          if (s.player.dashCooldown <= 0 && Math.hypot(dx, dz) > 95) applyInput(s, "dash");
        }
        stepGame(s);
        continue;
      }
    }

    // 2. Crack Glass Cloches
    if (strat.useClocheCrack && s.cloches.length > 0) {
      const cl = s.cloches[0];
      const dx = cl.x - s.player.x;
      const dz = cl.z - s.player.z;
      if (Math.hypot(dx, dz) <= 60) {
        applyInput(s, "move", [0, 0]);
        applyInput(s, "sprout");
      } else {
        applyInput(s, "move", [dx, dz]);
        if (s.player.dashCooldown <= 0 && Math.hypot(dx, dz) > 95) applyInput(s, "dash");
      }
      stepGame(s);
      continue;
    }

    // 3. Fire Puffball Gale into enemy clusters (or to shatter cloches)
    if (s.player.galeCharge >= s.player.galeMax && s.enemies.length > 0) {
      const foe = s.enemies.reduce((best, e) => (e.progress > best.progress ? e : best), s.enemies[0]);
      const dx = foe.x - s.player.x;
      const dz = foe.z - s.player.z;
      if (Math.hypot(dx, dz) <= (s.windDraft.active ? 260 : 185)) {
        applyInput(s, "move", [0, 0]);
        applyInput(s, "gale");
      } else {
        applyInput(s, "move", [dx, dz]);
      }
      stepGame(s);
      continue;
    }

    // 4. Strip Copper Strips blocking roads
    if (strat.useCopperStrip && s.copperStrips.length > 0 && s.sap < 45) {
      const strip = s.copperStrips[0];
      const dx = strip.x - s.player.x;
      const dz = strip.z - s.player.z;
      if (Math.hypot(dx, dz) <= 55) {
        applyInput(s, "move", [0, 0]);
        applyInput(s, "sprout");
      } else {
        applyInput(s, "move", [dx, dz]);
      }
      stepGame(s);
      continue;
    }

    // 5. Build & upgrade beds according to strategy
    const desiredSlots = strat.priorityPlots
      .map((id) => s.plots.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p && p.unlocked && p.towerId === null && p.craterTimer <= 0));

    const nextSlot = desiredSlots[0];
    const permCount = s.towers.filter((t) => t.kind !== "nettle").length;
    const hasPod = s.towers.some((t) => t.kind === "pod");
    const hasBramble = s.towers.some((t) => t.kind === "bramble");
    const hasSap = s.towers.some((t) => t.kind === "sap");

    let desiredPlant: "thistle" | "sap" | "pod" | "bramble" = "thistle";
    let desiredCost = THISTLE_COST;
    if (strat.useBramble && day >= 4 && !hasBramble && permCount >= 1) {
      desiredPlant = "bramble";
      desiredCost = BRAMBLE_COST;
    } else if (strat.usePod && day >= 2 && !hasPod && permCount >= 1) {
      desiredPlant = "pod";
      desiredCost = POD_COST;
    } else if (!hasSap && permCount >= 1) {
      desiredPlant = "sap";
      desiredCost = SAP_SNARE_COST;
    } else if (strat.usePod && day >= 2 && permCount % 3 === 1) {
      desiredPlant = "pod";
      desiredCost = POD_COST;
    } else if (strat.useBramble && day >= 4 && permCount % 3 === 2) {
      desiredPlant = "bramble";
      desiredCost = BRAMBLE_COST;
    }

    const upgradeCandidate =
      strat.useUpgrade && day >= 3 && s.sap >= UPGRADE_COST && permCount >= 3
        ? s.towers.find((t) => t.kind !== "nettle" && (t.tier ?? 1) < 2 && !t.cloched)
        : undefined;

    if (upgradeCandidate && (permCount >= 5 || !nextSlot)) {
      const dx = upgradeCandidate.x - s.player.x;
      const dz = upgradeCandidate.z - s.player.z;
      if (Math.hypot(dx, dz) <= 60) {
        applyInput(s, "move", [0, 0]);
        applyInput(s, "upgrade");
      } else {
        applyInput(s, "move", [dx, dz]);
      }
    } else if (nextSlot && s.sap >= desiredCost) {
      const dx = nextSlot.x - s.player.x;
      const dz = nextSlot.z - s.player.z;
      if (Math.hypot(dx, dz) <= 58) {
        applyInput(s, "move", [0, 0]);
        applyInput(
          s,
          desiredPlant === "pod"
            ? "plant_pod"
            : desiredPlant === "bramble"
              ? "plant_bramble"
              : desiredPlant === "sap"
                ? "plant_sap"
                : "plant_thistle",
        );
      } else {
        applyInput(s, "move", [dx, dz]);
      }
    } else if (
      s.enemies.length > 0 &&
      s.runners.length < (day >= 4 ? 3 : 2) &&
      s.sap >= getRunnerCost(s) &&
      s.player.sproutCooldown <= 0
    ) {
      const anchor = s.towers.find((t) => t.kind === "bramble");
      const targetEnemy = s.enemies.reduce((best, e) => (e.progress < best.progress ? e : best), s.enemies[0]);
      const tx = anchor ? anchor.x : targetEnemy.x;
      const tz = anchor ? Math.min(495, Math.max(195, targetEnemy.z)) : targetEnemy.z;
      const roadPath = s.paths[targetEnemy.pathIndex] ?? s.paths[0];
      const pt = roadPath.points[0];
      const targetX = Math.max(180, Math.min(820, (tx + pt.x) * 0.5));
      const targetZ = roadPath.points[0].z;
      const dx = targetX - s.player.x;
      const dz = targetZ - s.player.z;
      if (dist(s.player.x, s.player.z, targetX, targetZ) <= 32) {
        applyInput(s, "move", [0, 0]);
        applyInput(s, "sprout");
      } else {
        applyInput(s, "move", [dx, dz]);
      }
    } else {
      // Wait near center slightly away from enemies
      const cx = 610;
      const cz = 345;
      const dx = cx - s.player.x;
      const dz = cz - s.player.z;
      if (Math.hypot(dx, dz) > 25) applyInput(s, "move", [dx, dz]);
      else applyInput(s, "move", [0, 0]);
    }

    stepGame(s);
  }
  return s;
}

const DAY_STRATEGIES: Record<number, StrategyProfile> = {
  1: {
    name: "Day 1 Sill (Thistle+Sap+Yank)",
    usePod: false,
    useUpgrade: false,
    useBramble: false,
    useClocheCrack: false,
    useCopperStrip: false,
    useFinaleBloom: false,
    splitLanes: false,
    priorityPlots: ["p3", "p2", "p1", "p5", "p6"],
  },
  2: {
    name: "Day 2 East Wing (+Snap-Pod+Copper)",
    usePod: true,
    useUpgrade: false,
    useBramble: false,
    useClocheCrack: false,
    useCopperStrip: true,
    useFinaleBloom: false,
    splitLanes: true,
    priorityPlots: ["p5", "p3", "p6", "p2", "p1", "p7", "p4"],
  },
  3: {
    name: "Day 3 Patio Trough (+Upgrades+Split Lanes)",
    usePod: true,
    useUpgrade: true,
    useBramble: false,
    useClocheCrack: false,
    useCopperStrip: true,
    useFinaleBloom: false,
    splitLanes: true,
    priorityPlots: ["u2", "l2", "u4", "l3", "l4", "u3", "u1", "l1"],
  },
  4: {
    name: "Day 4 Dusk Downpour (+Bramble+Cloche)",
    usePod: true,
    useUpgrade: true,
    useBramble: true,
    useClocheCrack: true,
    useCopperStrip: true,
    useFinaleBloom: false,
    splitLanes: true,
    priorityPlots: ["u2", "l2", "u4", "l3", "u3", "l4", "u1", "l1"],
  },
  5: {
    name: "Day 5 Cold-Frame (+3 Aisles+Anchor+Drafts)",
    usePod: true,
    useUpgrade: true,
    useBramble: true,
    useClocheCrack: true,
    useCopperStrip: true,
    useFinaleBloom: false,
    splitLanes: true,
    priorityPlots: ["a2", "b2", "a3", "b3", "c2", "c3", "a1", "b1", "c1"],
  },
  6: {
    name: "Day 6 Grand Trimming (+Boss Split+Final Bloom)",
    usePod: true,
    useUpgrade: true,
    useBramble: true,
    useClocheCrack: true,
    useCopperStrip: true,
    useFinaleBloom: true,
    splitLanes: true,
    priorityPlots: ["a2", "b2", "a3", "b3", "c2", "c3", "a1", "b1", "c1"],
  },
};

describe("AT-14 Size Test: continuous Days 1->6 campaign & new decision per day", () => {
  it("plays Days 1->6 continuously with save carryover and checks Day N-1 struggles on Day N", () => {
    let save = createDefaultSave();
    const summary: Array<{
      day: number;
      time: number;
      roots: number;
      newPlants: string[];
      note: string;
      won: boolean;
    }> = [];

    for (let day = 1; day <= 6; day++) {
      const strat = DAY_STRATEGIES[day];
      const run = playWithStrategy(day, 1, strat, {
        carriedTurf: save.claimedTurfCount,
        traits: save.chosenTraits,
      });

      summary.push({
        day,
        time: Math.round(run.time * 10) / 10,
        roots: run.roots,
        newPlants: run.unlockedPlants,
        note: run.chalkboardNote,
        won: run.won,
      });
      console.log(
        `[size] Day ${day}: won=${run.won} roots=${run.roots}/${run.maxRoots} time=${run.time.toFixed(1)}s left=${run.pendingSpawns.length + run.enemies.length} towers=${run.towers.length} uprooted=${run.towersUprooted} gales=${run.galesUsed} snips=${run.timesSnipped} upgrades=${run.upgradesUsed} clochesCracked=${run.clochesCracked}/${run.clochesShattered} rakes=${run.rakesSwept} bloom=${run.finaleBloomReady}`,
      );

      save = recordDayResult(save, {
        day,
        won: run.won,
        roots: run.roots,
        time: run.time,
        closeCallYanks: run.closeCallYanks,
        turfClaimed: run.turfUnlocked ? 1 : 0,
      });

      if (day === 2) save = chooseRootTrait(save, "copper_proof");
      if (day === 4) save = chooseRootTrait(save, "barbed_gust");
    }

    for (const s of summary) {
      expect(s.won, `Day ${s.day} should be winnable; roots=${s.roots}, time=${s.time}s`).toBe(true);
    }

    expect(save.completedDays).toEqual([1, 2, 3, 4, 5, 6]);
    expect(save.highestUnlockedDay).toBe(6);
    expect(save.claimedTurfCount).toBeGreaterThanOrEqual(1);
    expect(save.chosenTraits).toEqual(["copper_proof", "barbed_gust"]);

    // Verify Day N-1 strategy struggles (more leaks, slower, or fails) on Day N
    const day1OnDay2 = playWithStrategy(2, 1, DAY_STRATEGIES[1]);
    const day2Own = playWithStrategy(2, 1, DAY_STRATEGIES[2]);
    console.log(`[size] Cross Day1->2: won=${day1OnDay2.won} roots=${day1OnDay2.roots} vs Day2 own: won=${day2Own.won} roots=${day2Own.roots}`);
    expect(day1OnDay2.won ? day1OnDay2.roots : 0).toBeLessThan(day2Own.roots);

    const day2OnDay3 = playWithStrategy(3, 1, { ...DAY_STRATEGIES[2], splitLanes: false, priorityPlots: ["u2", "u4", "u3", "u1"] });
    const day3Own = playWithStrategy(3, 1, DAY_STRATEGIES[3]);
    console.log(`[size] Cross Day2->3: won=${day2OnDay3.won} roots=${day2OnDay3.roots} vs Day3 own: won=${day3Own.won} roots=${day3Own.roots}`);
    expect(day2OnDay3.won ? day2OnDay3.roots : 0).toBeLessThan(day3Own.roots);

    const day3OnDay4 = playWithStrategy(4, 1, { ...DAY_STRATEGIES[3], priorityPlots: ["u2", "l2", "u4", "l3"] });
    console.log(`[size] Cross Day3->4 (no Bramble/Cloche crack): won=${day3OnDay4.won} roots=${day3OnDay4.roots} cloches=${day3OnDay4.cloches.length}`);
    expect(day3OnDay4.won ? day3OnDay4.roots : 0).toBeLessThanOrEqual(summary[3].roots);

    // Day 5 strategy (no final Gale bloom press!) cannot finish Day 6 finale
    const noBloomOnDay6 = playWithStrategy(6, 1, { ...DAY_STRATEGIES[6], useFinaleBloom: false });
    console.log(`[size] Cross Day5->6 (no Final Bloom): won=${noBloomOnDay6.won} bloomReady=${noBloomOnDay6.finaleBloomReady} roots=${noBloomOnDay6.roots}`);
    expect(noBloomOnDay6.won).toBe(false);
    expect(noBloomOnDay6.finaleBloomReady || noBloomOnDay6.roots === 0).toBe(true);

    // Each day introduces a distinct chalkboard note & growing/new mechanics
    const notes = new Set(summary.map((x) => x.note));
    expect(notes.size).toBe(6);
  });
});
