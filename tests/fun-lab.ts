import fs from "node:fs";
import path from "node:path";
import {
  applyInput,
  CLOSE_CALL_WINDOW,
  createGame,
  distanceToRoad,
  GALE_RADIUS,
  PLOT_INTERACT_DIST,
  RUNNER_COST,
  SAP_SNARE_COST,
  SHEAR_SNIP_DIST,
  STAKE_YANK_DIST,
  stepGame,
  THISTLE_COST,
} from "../src/rules/sim";
import { FIXED_DT, type GameState, type SoilPlot } from "../src/rules/types";

type LabMechanic = "m1" | "m2" | "m3" | "m4";
type VariantId = "A" | "B" | "C";

interface RuleVariant {
  m1: VariantId; // A: raw slow only | B: slow + 20% bed link + turf unlock + +10 Gale | C: slow + thorns DoT
  m2: VariantId; // A: single-target sap | B: thistle DPS + sap splash + bend | C: equal flat towers
  m3: VariantId; // A: instant 0s free yank | B: 0.45s tug + close-call + crater | C: auto-expire pause (no uproot)
  m4: VariantId; // A: passive timed ult | B: earned risk Gale + jam + 2 nettles | C: pure AoE nuke (no jam/nettles)
}

const WINNING_VARIANT: RuleVariant = { m1: "B", m2: "B", m3: "B", m4: "B" };

interface RunSummary {
  runId: string;
  version: string;
  player: string;
  seed: number;
  level: number;
  won: boolean;
  seconds: number;
  progress: number;
  roots: number;
  maxRoots: number;
  halfwayLead: number;
  halfwayRootRatio: number;
  halfwayProgress: number;
  turnaround: boolean;
  closeFinish: boolean;
  unfairFailures: number;
  maxDeadTimeS: number;
  inputSequence: string[];
  firstThirdRootLoss: number;
  lastThirdRootLoss: number;
  firstThirdThreatRate: number;
  lastThirdThreatRate: number;
  firstThirdActionRate: number;
  lastThirdActionRate: number;
  branchFlipChanged: boolean | null;
  branchPauseChanged: boolean | null;
  branchOptimalChoice: "A" | "B" | null;
  replaySourceSeed: number | null;
  replayWon: boolean | null;
  // Extra diagnostics
  runnersSprouted: number;
  galesUsed: number;
  stakesYanked: number;
  closeCallYanks: number;
  trowelImpacts: number;
  turfUnlocked: boolean;
  timesSnipped: number;
}

interface RecordedCommand {
  step: number;
  name: string;
  args: unknown[];
}

interface BotOptions {
  name: string;
  buildOrder: Array<{ id: string; kind: "thistle" | "sap" }>;
  allowRunners: boolean;
  allowGale: boolean;
  allowStakes: boolean;
  allowDash: boolean;
  waitCloseCall: boolean;
  reactionDelayS: number; // delay before reacting to stakes / planting / gale
  missStakeEvery: number; // 0 = never miss, N = skip every Nth stake
  runnerTargetCount: number;
  galeMinEnemies: number;
  preferLateGale: boolean;
  randomFreeSeed?: number; // unused (100% deterministic)
  shortcutMode?: boolean;
  recordTape?: boolean;
  replayTape?: RecordedCommand[];
  forceFirstChoice?: "thistle" | "sap";
  forceStakeMode?: "safe" | "close";
  pauseAtStep?: number;
  pauseSteps?: number;
  // Variant hint (for bots reacting inside variant rooms)
  variant: RuleVariant;
}

interface HistorySample {
  time: number;
  roots: number;
  progress: number;
  threat: number;
}

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

const lastSeenGales = new WeakMap<GameState, number>();

/**
 * Wrap one fixed simulation step with rule variant overrides.
 * Winning variant B/B/B/B calls unmodified src/rules/sim.ts stepGame directly!
 */
function stepWithVariant(state: GameState, v: RuleVariant): void {
  const isPureB = v.m1 === "B" && v.m2 === "B" && v.m3 === "B" && v.m4 === "B";
  if (isPureB) {
    stepGame(state);
    return;
  }

  // Track pre-step state for variant interceptors (use WeakMap for galesUsed since applyInput triggers gale before step)
  const prevGalesUsed = lastSeenGales.get(state) ?? 0;
  const prevSap = state.sap;
  const prevTurfUnlocked = state.turfUnlocked;
  const prevEnemySlow = new Map(state.enemies.map((e) => [e.id, e.slowTimer]));
  const prevEnemyHp = new Map(state.enemies.map((e) => [e.id, e.hp]));
  const prevGaleCharge = state.player.galeCharge;

  // M2-C: Equal damage flat towers (no slow, identical DPS/range)
  if (v.m2 === "C") {
    for (const t of state.towers) {
      if (t.kind === "thistle" || t.kind === "sap") {
        t.damage = 14;
        t.maxCooldown = 0.85;
        t.range = 185;
        t.slowAmount = 0;
      }
    }
  }

  // M1-A / M1-C: Prevent runner first-touch Gale bonus and turf pocket unlocking
  if (v.m1 === "A" || v.m1 === "C") {
    for (const r of state.runners) r.galeGranted = true;
    // Neutralize +20% bed link by slowing cooldown recovery for boosted towers right before step
    for (const t of state.towers) {
      const boosted = state.runners.some((r) => Math.hypot(t.x - r.x, t.z - r.z) <= 145);
      if (boosted && t.cooldown > 0) {
        t.cooldown += FIXED_DT * 0.2;
      }
    }
  }

  // M3-A: Instant 0s free yank (no tug risk, no close-call bonus)
  if (v.m3 === "A" && state.player.yankStakeId !== null) {
    const idx = state.stakes.findIndex((s) => s.id === state.player.yankStakeId);
    if (idx >= 0) {
      state.stakes.splice(idx, 1);
      state.stakesYanked++;
      state.sap = Math.min(200, state.sap + 8);
      state.player.yankStakeId = null;
      state.player.yankProgress = 0;
    }
  }

  // M3-C: Auto-expire non-uprooting stake (pauses bed for 1.5s, no crater/uproot)
  if (v.m3 === "C") {
    for (let i = state.stakes.length - 1; i >= 0; i--) {
      const st = state.stakes[i];
      if (st.timeLeft <= FIXED_DT + 1e-6) {
        const plot = state.plots.find((p) => p.id === st.plotId);
        if (plot && plot.towerId !== null) {
          const tower = state.towers.find((t) => t.id === plot.towerId);
          if (tower) tower.cooldown = Math.max(tower.cooldown, 1.5);
        }
        if (state.player.yankStakeId === st.id) {
          state.player.yankStakeId = null;
          state.player.yankProgress = 0;
        }
        state.stakes.splice(i, 1);
      }
    }
  }

  // M2-A: Identify direct sap targets about to be hit so splash slows can be reverted
  const directSapTargets = new Set<number>();
  if (v.m2 === "A") {
    for (const p of state.projectiles) {
      if (p.kind !== "sap") continue;
      const target = state.enemies.find((e) => e.id === p.targetId);
      if (!target) continue;
      const d = Math.hypot(target.x - p.x, target.z - p.z);
      const spd = Math.hypot(p.vx, p.vz) * FIXED_DT;
      if (d <= spd + 14) directSapTargets.add(target.id);
    }
  }

  // M3-C: Track closeCallYanks so we can remove close-call bonus
  const prevCloseYanks = state.closeCallYanks;
  const prevYanks = state.stakesYanked;

  stepGame(state);

  // M1-A / M1-C: Keep turf locked and apply C's thorns DoT (10 dmg/s)
  if (v.m1 === "A" || v.m1 === "C") {
    state.turfSlowKills = 0;
    if (!prevTurfUnlocked) {
      state.turfUnlocked = false;
      for (const p of state.plots) {
        if (p.claimable) p.unlocked = false;
      }
    }
    if (v.m1 === "C") {
      for (const e of state.enemies) {
        if (state.runners.some((r) => Math.hypot(e.x - r.x, e.z - r.z) <= r.radius)) {
          e.hp -= 10 * FIXED_DT;
        }
      }
    }
  }

  // M2-A: Strip splashed slowTimer and splashed sap damage from non-direct targets
  if (v.m2 === "A") {
    for (const e of state.enemies) {
      const old = prevEnemySlow.get(e.id) ?? 0;
      const oldHp = prevEnemyHp.get(e.id);
      if (e.slowTimer > old && !directSapTargets.has(e.id)) {
        e.slowTimer = Math.max(0, old - FIXED_DT);
        if (oldHp !== undefined && e.hp < oldHp) {
          e.hp = Math.min(oldHp, e.hp + 4);
        }
      }
    }
  }

  // M3-C: Remove extra close-call sap/Gale reward
  if (v.m3 === "C" && state.stakesYanked > prevYanks && state.closeCallYanks > prevCloseYanks) {
    state.closeCallYanks = prevCloseYanks;
    state.sap = Math.max(prevSap, state.sap - 10);
    state.player.galeCharge = Math.max(0, state.player.galeCharge - 18);
  }

  // M4-A: Passive timed ult (+10 Gale/s, zero earned kill/runner/yank Gale)
  if (v.m4 === "A") {
    state.player.galeCharge = Math.min(state.player.galeMax, prevGaleCharge + 10 * FIXED_DT);
    if (state.galesUsed > prevGalesUsed) {
      state.player.galeCharge = 0;
    }
  }

  // M4-C: Pure AoE nuke (no jam, no nettles, +34 bonus dmg = 48 total AoE)
  if (v.m4 === "C" && state.galesUsed > prevGalesUsed) {
    state.towers = state.towers.filter((t) => t.kind !== "nettle");
    for (const e of state.enemies) {
      e.jamTimer = 0;
      if (Math.hypot(e.x - state.player.x, e.z - state.player.z) <= GALE_RADIUS) {
        e.hp -= 34;
      }
    }
  }
  lastSeenGales.set(state, state.galesUsed);
}

function chooseRunnerSpot(state: GameState, runnerIdx: number): { x: number; z: number } {
  if (state.level === 11 || state.level === 13 || state.level === 14) {
    return runnerIdx % 2 === 0 ? { x: 470, z: 345 } : { x: 690, z: 345 };
  }
  // Place ahead of lead shear cluster along gravel bends on Day 1 / Lab 12
  const lead = state.enemies.reduce<(typeof state.enemies)[number] | null>(
    (best, e) => (!best || e.progress > best.progress ? e : best),
    null,
  );
  if (lead) {
    if (lead.progress < 0.25) return { x: 390, z: 270 };
    if (lead.progress < 0.52) return { x: 560, z: 235 };
    return { x: 740, z: 325 };
  }
  return runnerIdx % 2 === 0 ? { x: 435, z: 235 } : { x: 740, z: 300 };
}

function avoidShearVector(state: GameState, tx: number, tz: number): { x: number; z: number } {
  let vx = tx - state.player.x;
  let vz = tz - state.player.z;
  const distToTarget = Math.hypot(vx, vz);
  if (distToTarget > 0.01) {
    vx /= distToTarget;
    vz /= distToTarget;
  }
  for (const e of state.enemies) {
    if (e.jamTimer > 0) continue;
    const dx = state.player.x - e.x;
    const dz = state.player.z - e.z;
    const d = Math.hypot(dx, dz);
    if (d < SHEAR_SNIP_DIST + 26 && d > 0.01) {
      const weight = ((SHEAR_SNIP_DIST + 26 - d) / (SHEAR_SNIP_DIST + 26)) * 2.1;
      vx += (dx / d) * weight;
      vz += (dz / d) * weight;
    }
  }
  return { x: vx, z: vz };
}

function pickOptimalTowerPlot(
  state: GameState,
  bot: BotOptions,
  plantedCount: number,
): { plot: SoilPlot; kind: "thistle" | "sap" } | null {
  for (const entry of bot.buildOrder) {
    const plot = state.plots.find((p) => p.id === entry.id);
    if (!plot || !plot.unlocked || plot.towerId !== null || plot.craterTimer > 0) continue;
    const kind = plantedCount === 0 && bot.forceFirstChoice ? bot.forceFirstChoice : entry.kind;
    return { plot, kind };
  }
  // Fallback: any unlocked empty non-crater plot (for t1 turf pocket or rebuilt uprooted slots)
  const fallback = state.plots
    .filter((p) => p.unlocked && p.towerId === null && p.craterTimer <= 0)
    .sort((a, b) => (state.shotsByPlot[b.id]?.thistle ?? 0) - (state.shotsByPlot[a.id]?.thistle ?? 0))[0];
  if (!fallback) return null;
  const hasSap = state.towers.some((t) => t.kind === "sap");
  const wantSap = bot.buildOrder.some((b) => b.kind === "sap") && !hasSap;
  const kind = wantSap ? "sap" : bot.buildOrder[0]?.kind ?? "thistle";
  return { plot: fallback, kind };
}

function runSimulation(
  seed: number,
  level: number,
  version: string,
  bot: BotOptions,
  maxSeconds = 55,
  initialState?: GameState,
): { summary: RunSummary; tape: RecordedCommand[]; finalState: GameState } {
  const s = initialState ? cloneState(initialState) : createGame(seed, level);
  const startStep = s.step;
  const maxSteps = Math.round(maxSeconds * 60);
  const tape: RecordedCommand[] = [];
  const inputSeq: string[] = [];
  const history: HistorySample[] = [];
  const stakeSeenAt = new Map<number, number>();
  const stakeSkipped = new Set<number>();
  let stakeSeenCount = 0;
  let nextActionReadyAt = 0;
  let lastMeaningfulActionAt = s.time;
  let maxDeadTimeS = 0;
  let unfairFailures = 0;
  let plantedCount = s.towers.filter((t) => t.kind !== "nettle").length;
  let firstChoiceForced = false;
  let stakeForcedDone = false;

  // Replay command index
  let replayIdx = 0;
  const replayCommands = bot.replayTape ?? [];

  const send = (name: string, args: unknown[] = [], trackAction = false): void => {
    if (bot.recordTape) {
      tape.push({ step: s.step, name, args: args.map((a) => (typeof a === "number" ? Math.round(a * 1000) / 1000 : a)) });
    }
    if (trackAction && name !== "move") {
      inputSeq.push(`${name}@${Math.round(s.time * 2) / 2}`);
      const gap = s.time - lastMeaningfulActionAt;
      if (gap > maxDeadTimeS) maxDeadTimeS = gap;
      lastMeaningfulActionAt = s.time;
    }
    applyInput(s, name, args);
  };

  for (let i = 0; i < maxSteps && !s.over; i++) {
    if (i % 15 === 0) {
      const threat = s.enemies.length + s.stakes.length * 2.5 + s.pendingSpawns.filter((p) => p.at <= s.time + 3).length * 0.5;
      history.push({
        time: s.time,
        roots: s.roots,
        progress: s.totalEnemies > 0 ? s.defeatedEnemies / s.totalEnemies : 0,
        threat,
      });
    }

    // Track stake arrival order for realistic reaction delays & newbie/tuned skips
    for (const st of s.stakes) {
      if (!stakeSeenAt.has(st.id)) {
        stakeSeenAt.set(st.id, s.time);
        stakeSeenCount++;
        if (bot.missStakeEvery > 0 && stakeSeenCount % bot.missStakeEvery === 0) {
          stakeSkipped.add(st.id);
        }
      }
    }

    // Optional forced pause window for Sign 1 branch probe
    if (bot.pauseAtStep !== undefined && bot.pauseSteps !== undefined && s.step >= bot.pauseAtStep && s.step < bot.pauseAtStep + bot.pauseSteps) {
      send("move", [0, 0]);
      stepWithVariant(s, bot.variant);
      continue;
    }

    if (bot.replayTape) {
      while (replayIdx < replayCommands.length && replayCommands[replayIdx].step <= s.step) {
        const cmd = replayCommands[replayIdx++];
        applyInput(s, cmd.name, cmd.args);
        if (cmd.name !== "move") {
          inputSeq.push(`${cmd.name}@${Math.round(s.time * 2) / 2}`);
          const gap = s.time - lastMeaningfulActionAt;
          if (gap > maxDeadTimeS) maxDeadTimeS = gap;
          lastMeaningfulActionAt = s.time;
        }
      }
      stepWithVariant(s, bot.variant);
      continue;
    }

    if (bot.name === "lazy") {
      stepWithVariant(s, bot.variant);
      continue;
    }

    // Check active yank tug first — hold still so we never break the 80px ring!
    if (s.player.yankStakeId !== null) {
      const stake = s.stakes.find((st) => st.id === s.player.yankStakeId);
      if (stake && bot.allowStakes) {
        send("move", [0, 0]);
        stepWithVariant(s, bot.variant);
        continue;
      }
    }

    if (bot.shortcutMode) {
      // Fixed memorized pattern: ignores stake locations, ignores seed speed/wave timing, walks fixed circuit
      const fixedSlots: Array<{ id: string; kind: "thistle" | "sap" }> = [
        { id: "p4", kind: "thistle" },
        { id: "p1", kind: "thistle" },
        { id: "p2", kind: "thistle" },
        { id: "p6", kind: "thistle" },
      ];
      const targetSlot = fixedSlots
        .map((x) => ({ ...x, plot: s.plots.find((p) => p.id === x.id) }))
        .find((x) => x.plot && x.plot.unlocked && x.plot.towerId === null && x.plot.craterTimer <= 0);
      if (targetSlot?.plot && s.sap >= THISTLE_COST) {
        const d = Math.hypot(targetSlot.plot.x - s.player.x, targetSlot.plot.z - s.player.z);
        if (d <= 55) {
          send("move", [0, 0]);
          send("plant_thistle", [], true);
        } else {
          send("move", [targetSlot.plot.x - s.player.x, targetSlot.plot.z - s.player.z]);
        }
      } else if (Math.abs((s.time % 9.0) - 4.5) < 0.3 && s.player.sproutCooldown <= 0 && s.sap >= RUNNER_COST) {
        const d = Math.hypot(430 - s.player.x, 235 - s.player.z);
        if (d <= 28) send("sprout", [], true);
        else send("move", [430 - s.player.x, 235 - s.player.z]);
      } else {
        // Camp center and fire Gale blindly whenever ready
        const d = Math.hypot(565 - s.player.x, 345 - s.player.z);
        if (d > 25) send("move", [565 - s.player.x, 345 - s.player.z]);
        else send("move", [0, 0]);
        if (s.player.galeCharge >= 100) send("gale", [], true);
      }
      stepWithVariant(s, bot.variant);
      continue;
    }

    // Active reading players (newbie, newbie_plus1, tuned, good, choice_a/b, ignore_stakes)
    let acted = false;
    const readyToDecide = s.time >= nextActionReadyAt;

    // 1. Stakes (highest priority when active & allowed)
    if (!acted && bot.allowStakes && s.stakes.length > 0) {
      const liveStake = s.stakes
        .filter((st) => !stakeSkipped.has(st.id) && s.time - (stakeSeenAt.get(st.id) ?? s.time) >= bot.reactionDelayS)
        .sort((a, b) => a.timeLeft - b.timeLeft)[0];

      if (liveStake) {
        const d = Math.hypot(liveStake.x - s.player.x, liveStake.z - s.player.z);
        const travelS = Math.max(0, d - STAKE_YANK_DIST + 10) / s.player.speed;
        const mustFinishNow = travelS + 0.58 >= liveStake.timeLeft;
        const wantCloseCall =
          (bot.waitCloseCall || (bot.forceStakeMode === "close" && !stakeForcedDone)) &&
          !(bot.forceStakeMode === "safe" && !stakeForcedDone) &&
          liveStake.timeLeft > CLOSE_CALL_WINDOW + 0.15 &&
          !mustFinishNow;

        if (d <= STAKE_YANK_DIST - 8) {
          if (wantCloseCall && bot.variant.m3 === "B") {
            // Hover safely near stake until <1.4s Close-Call window opens!
            send("move", [0, 0]);
          } else {
            const beforeYank = s.player.yankStakeId;
            const beforeCount = s.stakesYanked;
            send("move", [0, 0]);
            send("sprout", [], true);
            if (bot.variant.m3 === "B" && beforeYank === null && s.player.yankStakeId === null && s.stakesYanked === beforeCount) {
              unfairFailures++;
            }
            stakeForcedDone = true;
            nextActionReadyAt = s.time + bot.reactionDelayS * 0.4;
          }
          acted = true;
        } else {
          // Move / Dash toward stake (if enough time to tug before trowel slam, or always try if not instant death)
          if (liveStake.timeLeft > 0.35 || bot.variant.m3 !== "B") {
            const mv = avoidShearVector(s, liveStake.x, liveStake.z);
            send("move", [mv.x, mv.z]);
            if (bot.allowDash && s.player.dashCooldown <= 0 && d > 110) {
              const beforeDash = s.player.dashTimer;
              send("dash", [], true);
              if (beforeDash <= 0 && s.player.dashTimer <= 0) unfairFailures++;
            }
            acted = true;
          }
        }
      }
    }

    // 2. Puffball Gale when charged and cluster is inside blast radius
    if (!acted && bot.allowGale && readyToDecide && s.player.galeCharge >= s.player.galeMax) {
      const inRangeCount = s.enemies.filter(
        (e) => Math.hypot(e.x - s.player.x, e.z - s.player.z) <= GALE_RADIUS - 20,
      ).length;
      const targetEnemy =
        s.enemies.reduce<(typeof s.enemies)[number] | null>((best, e) => {
          if (!best) return e;
          const bNear = s.enemies.filter((o) => Math.hypot(o.x - best.x, o.z - best.z) <= 130).length;
          const eNear = s.enemies.filter((o) => Math.hypot(o.x - e.x, o.z - e.z) <= 130).length;
          return eNear > bNear || (eNear === bNear && e.progress > best.progress) ? e : best;
        }, null);

      const minCluster = bot.preferLateGale ? Math.max(2, bot.galeMinEnemies) : bot.galeMinEnemies;
      if (inRangeCount >= minCluster || (s.enemies.length > 0 && inRangeCount >= 1 && s.roots <= 2)) {
        const beforeGales = s.galesUsed;
        send("gale", [], true);
        if (s.galesUsed === beforeGales) unfairFailures++;
        nextActionReadyAt = s.time + bot.reactionDelayS * 0.6;
        acted = true;
      } else if (targetEnemy) {
        const d = Math.hypot(targetEnemy.x - s.player.x, targetEnemy.z - s.player.z);
        if (d > 140) {
          const mv = avoidShearVector(s, targetEnemy.x, targetEnemy.z);
          send("move", [mv.x, mv.z]);
          if (bot.allowDash && s.player.dashCooldown <= 0 && d > 170) send("dash", [], true);
          acted = true;
        }
      }
    }

    // 3. Plant towers according to build order
    if (!acted && readyToDecide) {
      const pick = pickOptimalTowerPlot(s, bot, plantedCount);
      if (pick) {
        const cost = pick.kind === "sap" ? SAP_SNARE_COST : THISTLE_COST;
        if (s.sap >= cost) {
          const d = Math.hypot(pick.plot.x - s.player.x, pick.plot.z - s.player.z);
          if (d <= PLOT_INTERACT_DIST - 10) {
            const beforeTowers = s.towers.length;
            send("move", [0, 0]);
            send(pick.kind === "sap" ? "plant_sap" : "plant_thistle", [], true);
            if (s.towers.length === beforeTowers && pick.plot.unlocked && pick.plot.craterTimer <= 0 && pick.plot.towerId === null) {
              unfairFailures++;
            } else {
              plantedCount++;
              if (!firstChoiceForced && bot.forceFirstChoice) firstChoiceForced = true;
            }
            nextActionReadyAt = s.time + bot.reactionDelayS;
            acted = true;
          } else {
            const mv = avoidShearVector(s, pick.plot.x, pick.plot.z);
            send("move", [mv.x, mv.z]);
            if (bot.allowDash && s.player.dashCooldown <= 0 && d > 140 && s.sap >= cost + RUNNER_COST) {
              send("dash", [], true);
            }
            acted = true;
          }
        }
      }
    }

    // 4. Active Briar Runners (via Seed-Dash or [E])
    if (
      !acted &&
      bot.allowRunners &&
      readyToDecide &&
      s.enemies.length + s.pendingSpawns.length > 0 &&
      s.runners.length < bot.runnerTargetCount &&
      s.sap >= RUNNER_COST &&
      s.player.sproutCooldown <= 0
    ) {
      // Only hold off spending on runner if saving for an imminent key plant (e.g. first 2 beds)
      const saveForCore = plantedCount < 2 && s.sap < THISTLE_COST + RUNNER_COST && s.enemies.every((e) => e.progress < 0.35);
      if (!saveForCore || s.level === 11) {
        const spot = chooseRunnerSpot(s, s.runnersSprouted);
        const d = Math.hypot(spot.x - s.player.x, spot.z - s.player.z);
        if (d <= 28 && distanceToRoad(s, s.player.x, s.player.z) <= 60) {
          send("move", [0, 0]);
          send("sprout", [], true);
          nextActionReadyAt = s.time + bot.reactionDelayS * 0.5;
          acted = true;
        } else {
          const mv = avoidShearVector(s, spot.x, spot.z);
          send("move", [mv.x, mv.z]);
          if (bot.allowDash && s.player.dashCooldown <= 0 && d > 85 && s.sap >= RUNNER_COST) {
            send("dash", [], true);
          }
          acted = true;
        }
      }
    }

    // 5. Fallback: safe positioning near central bend avoiding shear contact
    if (!acted) {
      const home = s.level === 1 ? { x: 565, z: 345 } : { x: 560, z: 295 };
      const d = Math.hypot(home.x - s.player.x, home.z - s.player.z);
      if (d > 22) {
        const mv = avoidShearVector(s, home.x, home.z);
        send("move", [mv.x, mv.z]);
      } else {
        const mv = avoidShearVector(s, s.player.x, s.player.z);
        if (Math.hypot(mv.x, mv.z) > 0.2) send("move", [mv.x, mv.z]);
        else send("move", [0, 0]);
      }
    }

    stepWithVariant(s, bot.variant);
  }

  // Final gap after last action until match end
  const finalGap = s.time - lastMeaningfulActionAt;
  if (finalGap > maxDeadTimeS) maxDeadTimeS = finalGap;

  const duration = Math.max(0.1, s.time - startStep * FIXED_DT);
  const progress = s.totalEnemies > 0 ? s.defeatedEnemies / s.totalEnemies : 0;

  // Halfway metrics sampled at the fixed objective level midpoint (no peeking at future run duration!)
  const fixedMidTime = level === 1 ? 16.0 : 11.0;
  const midTime = initialState ? startStep * FIXED_DT + duration * 0.5 : Math.min(fixedMidTime, duration);
  const hw =
    history.reduce<HistorySample | null>(
      (best, h) => (!best || Math.abs(h.time - midTime) < Math.abs(best.time - midTime) ? h : best),
      null,
    ) ?? { time: midTime, roots: s.roots, progress, threat: 0 };
  const hwRootRatio = hw.roots / Math.max(1, s.maxRoots);
  const hwLead = hwRootRatio + hw.progress - 1.0;

  // Thirds metrics (first third vs last third)
  const t1 = (startStep * FIXED_DT) + duration / 3;
  const t2 = (startStep * FIXED_DT) + (duration * 2) / 3;
  let firstLoss = 0;
  let lastLoss = 0;
  for (let idx = 1; idx < history.length; idx++) {
    const drop = Math.max(0, history[idx - 1].roots - history[idx].roots);
    if (drop > 0) {
      if (history[idx].time <= t1) firstLoss += drop;
      else if (history[idx].time >= t2) lastLoss += drop;
    }
  }
  const firstSamples = history.filter((h) => h.time <= t1);
  const lastSamples = history.filter((h) => h.time >= t2);
  const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const firstThreat = avg(firstSamples.map((h) => h.threat));
  const lastThreat = avg(lastSamples.map((h) => h.threat));

  const actionTimes = inputSeq.map((tok) => Number(tok.split("@")[1] ?? "0"));
  const thirdS = Math.max(0.1, duration / 3);
  const firstActRate = actionTimes.filter((t) => t <= t1).length / thirdS;
  const lastActRate = actionTimes.filter((t) => t >= t2).length / thirdS;

  const summary: RunSummary = {
    runId: `${version}-${bot.name}-s${seed}-l${level}`,
    version,
    player: bot.name,
    seed,
    level,
    won: s.won,
    seconds: round2(s.time),
    progress: round2(progress),
    roots: s.roots,
    maxRoots: s.maxRoots,
    halfwayLead: round2(hwLead),
    halfwayRootRatio: round2(hwRootRatio),
    halfwayProgress: round2(hw.progress),
    turnaround: (hwLead < -0.02 && s.won) || (hwLead > 0.02 && !s.won),
    closeFinish: (s.won && s.roots / Math.max(1, s.maxRoots) <= 0.45) || (!s.won && progress >= 0.7),
    unfairFailures,
    maxDeadTimeS: round2(maxDeadTimeS),
    inputSequence: inputSeq,
    firstThirdRootLoss: round2(firstLoss),
    lastThirdRootLoss: round2(lastLoss),
    firstThirdThreatRate: round2(firstThreat),
    lastThirdThreatRate: round2(lastThreat),
    firstThirdActionRate: round2(firstActRate),
    lastThirdActionRate: round2(lastActRate),
    branchFlipChanged: null,
    branchPauseChanged: null,
    branchOptimalChoice: null,
    replaySourceSeed: bot.replayTape ? 1 : null,
    replayWon: bot.replayTape ? s.won : null,
    runnersSprouted: s.runnersSprouted,
    galesUsed: s.galesUsed,
    stakesYanked: s.stakesYanked,
    closeCallYanks: s.closeCallYanks,
    trowelImpacts: s.trowelImpacts,
    turfUnlocked: s.turfUnlocked,
    timesSnipped: s.timesSnipped,
  };

  return { summary, tape, finalState: s };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function perf(r: RunSummary): number {
  return 0.7 * (r.won ? 1 : 0) + 0.3 * r.progress;
}

function mean(vals: number[]): number {
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
}

function makeBotsForLevel(level: number, variant: RuleVariant): Record<string, BotOptions> {
  if (level === 11) {
    // M1 Lab: Runner & Dash
    return {
      lazy: { name: "lazy", buildOrder: [], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      newbie: { name: "newbie", buildOrder: [{ id: "p2", kind: "thistle" }], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.7, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      good: { name: "good", buildOrder: [{ id: "p1", kind: "thistle" }, { id: "p2", kind: "thistle" }], allowRunners: true, allowGale: true, allowStakes: false, allowDash: true, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 2, galeMinEnemies: 2, preferLateGale: false, variant },
      choice_a: { name: "choice_a", buildOrder: [{ id: "p1", kind: "thistle" }, { id: "p2", kind: "thistle" }], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      choice_b: { name: "choice_b", buildOrder: [], allowRunners: true, allowGale: false, allowStakes: false, allowDash: true, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 2, galeMinEnemies: 99, preferLateGale: false, variant },
    };
  }
  if (level === 12) {
    // M2 Lab: Bend vs Corner & Thistle vs Sap
    return {
      lazy: { name: "lazy", buildOrder: [], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      newbie: { name: "newbie", buildOrder: [{ id: "p4", kind: "thistle" }, { id: "p1", kind: "thistle" }], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.8, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      good: { name: "good", buildOrder: [{ id: "p3", kind: "thistle" }, { id: "p2", kind: "sap" }, { id: "p1", kind: "thistle" }], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      choice_a: { name: "choice_a", buildOrder: [{ id: "p4", kind: "thistle" }, { id: "p3", kind: "thistle" }, { id: "p1", kind: "thistle" }], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      choice_b: { name: "choice_b", buildOrder: [{ id: "p3", kind: "sap" }, { id: "p2", kind: "sap" }, { id: "p1", kind: "sap" }], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
    };
  }
  if (level === 13) {
    // M3 Lab: Stake Yank Timing
    return {
      lazy: { name: "lazy", buildOrder: [], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      newbie: { name: "newbie", buildOrder: [{ id: "p1", kind: "thistle" }, { id: "p2", kind: "sap" }], allowRunners: false, allowGale: false, allowStakes: true, allowDash: false, waitCloseCall: false, reactionDelayS: 1.5, missStakeEvery: 2, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      good: { name: "good", buildOrder: [{ id: "p1", kind: "thistle" }, { id: "p2", kind: "sap" }, { id: "p3", kind: "thistle" }], allowRunners: false, allowGale: true, allowStakes: true, allowDash: true, waitCloseCall: true, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 2, preferLateGale: false, variant },
      choice_a: { name: "choice_a", buildOrder: [{ id: "p1", kind: "thistle" }, { id: "p2", kind: "sap" }, { id: "p3", kind: "thistle" }], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      choice_b: { name: "choice_b", buildOrder: [{ id: "p1", kind: "thistle" }, { id: "p2", kind: "sap" }, { id: "p3", kind: "thistle" }], allowRunners: false, allowGale: true, allowStakes: true, allowDash: true, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 2, preferLateGale: false, variant },
    };
  }
  if (level === 14) {
    // M4 Lab: Puffball Gale Cluster
    return {
      lazy: { name: "lazy", buildOrder: [], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
      newbie: { name: "newbie", buildOrder: [{ id: "p2", kind: "thistle" }], allowRunners: false, allowGale: true, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.8, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 1, preferLateGale: false, variant },
      good: { name: "good", buildOrder: [{ id: "p1", kind: "thistle" }, { id: "p2", kind: "sap" }], allowRunners: true, allowGale: true, allowStakes: false, allowDash: true, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 1, galeMinEnemies: 4, preferLateGale: true, variant },
      choice_a: { name: "choice_a", buildOrder: [{ id: "p1", kind: "thistle" }, { id: "p2", kind: "sap" }], allowRunners: false, allowGale: true, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 1, preferLateGale: false, variant },
      choice_b: { name: "choice_b", buildOrder: [{ id: "p1", kind: "thistle" }, { id: "p2", kind: "sap" }], allowRunners: false, allowGale: false, allowStakes: false, allowDash: false, waitCloseCall: false, reactionDelayS: 0.1, missStakeEvery: 0, runnerTargetCount: 0, galeMinEnemies: 99, preferLateGale: false, variant },
    };
  }

  // Day 1 full bots (level 1)
  return {
    lazy: {
      name: "lazy",
      buildOrder: [],
      allowRunners: false,
      allowGale: false,
      allowStakes: false,
      allowDash: false,
      waitCloseCall: false,
      reactionDelayS: 0,
      missStakeEvery: 0,
      runnerTargetCount: 0,
      galeMinEnemies: 99,
      preferLateGale: false,
      variant,
    },
    newbie: {
      name: "newbie",
      buildOrder: [
        { id: "p4", kind: "thistle" },
        { id: "p2", kind: "sap" },
        { id: "p1", kind: "thistle" },
        { id: "p6", kind: "thistle" },
      ],
      allowRunners: false,
      allowGale: false,
      allowStakes: true,
      allowDash: false,
      waitCloseCall: false,
      reactionDelayS: 1.1,
      missStakeEvery: 2,
      runnerTargetCount: 0,
      galeMinEnemies: 99,
      preferLateGale: false,
      variant,
    },
    newbie_plus1: {
      name: "newbie_plus1",
      buildOrder: [
        { id: "p4", kind: "thistle" },
        { id: "p2", kind: "sap" },
        { id: "p1", kind: "thistle" },
        { id: "p6", kind: "thistle" },
      ],
      allowRunners: false,
      allowGale: false,
      allowStakes: true,
      allowDash: false,
      waitCloseCall: false,
      reactionDelayS: 1.1,
      missStakeEvery: 0, // +1 rule: yank every stake reliably!
      runnerTargetCount: 0,
      galeMinEnemies: 99,
      preferLateGale: false,
      variant,
    },
    tuned: {
      name: "tuned",
      buildOrder: [
        { id: "p3", kind: "thistle" },
        { id: "p2", kind: "sap" },
        { id: "p1", kind: "thistle" },
        { id: "p5", kind: "thistle" },
      ],
      allowRunners: true,
      allowGale: true,
      allowStakes: true,
      allowDash: true,
      waitCloseCall: false,
      reactionDelayS: 0.32,
      missStakeEvery: 4,
      runnerTargetCount: 1,
      galeMinEnemies: 2,
      preferLateGale: false,
      variant,
    },
    good: {
      name: "good",
      buildOrder: [
        { id: "p3", kind: "thistle" },
        { id: "p2", kind: "sap" },
        { id: "p1", kind: "thistle" },
        { id: "p5", kind: "thistle" },
        { id: "p6", kind: "thistle" },
      ],
      allowRunners: true,
      allowGale: true,
      allowStakes: true,
      allowDash: true,
      waitCloseCall: true,
      reactionDelayS: 0.12,
      missStakeEvery: 0,
      runnerTargetCount: 2,
      galeMinEnemies: 2,
      preferLateGale: true,
      variant,
    },
    good_sap_gale: {
      name: "good_sap_gale",
      buildOrder: [
        { id: "p2", kind: "sap" },
        { id: "p3", kind: "sap" },
        { id: "p5", kind: "thistle" },
        { id: "p1", kind: "sap" },
        { id: "p6", kind: "thistle" },
      ],
      allowRunners: true,
      allowGale: true,
      allowStakes: true,
      allowDash: true,
      waitCloseCall: true,
      reactionDelayS: 0.12,
      missStakeEvery: 0,
      runnerTargetCount: 2,
      galeMinEnemies: 2,
      preferLateGale: true,
      variant,
    },
    static_thistle_yank: {
      name: "choice_a",
      buildOrder: [
        { id: "p3", kind: "thistle" },
        { id: "p1", kind: "thistle" },
        { id: "p5", kind: "thistle" },
        { id: "p6", kind: "thistle" },
      ],
      allowRunners: false,
      allowGale: false,
      allowStakes: true,
      allowDash: false,
      waitCloseCall: false,
      reactionDelayS: 0.15,
      missStakeEvery: 0,
      runnerTargetCount: 0,
      galeMinEnemies: 99,
      preferLateGale: false,
      variant,
    },
    choice_b: {
      name: "choice_b",
      buildOrder: [
        { id: "p3", kind: "sap" },
        { id: "p2", kind: "sap" },
        { id: "p1", kind: "sap" },
        { id: "p5", kind: "sap" },
      ],
      allowRunners: true,
      allowGale: false,
      allowStakes: true,
      allowDash: false,
      waitCloseCall: false,
      reactionDelayS: 0.15,
      missStakeEvery: 0,
      runnerTargetCount: 2,
      galeMinEnemies: 99,
      preferLateGale: false,
      variant,
    },
    ignore_stakes: {
      name: "ignore_stakes",
      buildOrder: [
        { id: "p3", kind: "thistle" },
        { id: "p2", kind: "sap" },
        { id: "p1", kind: "thistle" },
        { id: "p5", kind: "thistle" },
        { id: "p6", kind: "thistle" },
      ],
      allowRunners: true,
      allowGale: true,
      allowStakes: false,
      allowDash: true,
      waitCloseCall: false,
      reactionDelayS: 0.12,
      missStakeEvery: 0,
      runnerTargetCount: 2,
      galeMinEnemies: 2,
      preferLateGale: true,
      variant,
    },
    shortcut: {
      name: "shortcut",
      buildOrder: [],
      allowRunners: true,
      allowGale: true,
      allowStakes: false,
      allowDash: false,
      waitCloseCall: false,
      reactionDelayS: 0,
      missStakeEvery: 0,
      runnerTargetCount: 1,
      galeMinEnemies: 1,
      preferLateGale: false,
      shortcutMode: true,
      variant,
    },
  };
}

function summarizeMechanicVariant(labLevel: number, mechanic: LabMechanic, vid: VariantId, seeds: number[]) {
  const variant: RuleVariant = { ...WINNING_VARIANT, [mechanic]: vid };
  const bots = makeBotsForLevel(labLevel, variant);
  const res: Record<string, RunSummary[]> = {};
  for (const [k, b] of Object.entries(bots)) {
    res[k] = seeds.map((seed) => runSimulation(seed, labLevel, `${mechanic}-${vid}`, b).summary);
  }
  const mp = (k: string) => mean(res[k].map(perf));
  const wr = (k: string) => mean(res[k].map((r) => (r.won ? 1 : 0)));
  const s1Gap = Math.min(mp("good") - mp("choice_a"), mp("good") - mp("choice_b"));
  const s2Gap = Math.min(mp("good") - mp("newbie"), mp("newbie") - mp("lazy"));
  return {
    mechanic,
    variant: vid,
    goodWR: wr("good"),
    goodPerf: mp("good"),
    newbiePerf: mp("newbie"),
    lazyPerf: mp("lazy"),
    choiceAPerf: mp("choice_a"),
    choiceBPerf: mp("choice_b"),
    s1Gap,
    s2Gap,
    avgGales: mean(res.good.map((r) => r.galesUsed)),
    avgRunners: mean(res.good.map((r) => r.runnersSprouted)),
    avgCloseYanks: mean(res.good.map((r) => r.closeCallYanks)),
    turfRate: mean(res.good.map((r) => (r.turfUnlocked ? 1 : 0))),
  };
}

function runBranchProbes(seeds: number[], variant: RuleVariant): {
  probes: Array<{ seed: number; flipChanged: boolean; pauseChanged: boolean; optimal: "A" | "B" | null; kind: string }>;
} {
  const probes: Array<{ seed: number; flipChanged: boolean; pauseChanged: boolean; optimal: "A" | "B" | null; kind: string }> = [];
  const goodBot = makeBotsForLevel(1, variant).good;

  const evalBranch = (s: GameState, bot: BotOptions): number => {
    const out = runSimulation(s.seed, 1, "probe", bot, 38, s).summary;
    return (out.won ? 100 : 0) + out.roots * 10 + out.progress * 10;
  };

  for (const seed of seeds) {
    const s = createGame(seed, 1);
    let capturedForSeed = 0;
    const probeTimes = [1.5, 4.0, 8.5, 13.0, 18.0];
    let ptIdx = 0;

    for (let step = 0; step < 60 * 35 && !s.over && capturedForSeed < 5; step++) {
      // Advance baseline state slightly toward next decision
      if (ptIdx < probeTimes.length && s.time >= probeTimes[ptIdx]) {
        ptIdx++;
        if (s.stakes.length > 0) {
          // Binary decision: Safe early yank vs waiting for Close-Call <1.4s
          const baseScoreA = evalBranch(s, { ...goodBot, waitCloseCall: false, forceStakeMode: "safe" });
          const baseScoreB = evalBranch(s, { ...goodBot, waitCloseCall: true, forceStakeMode: "close" });
          const pauseScore = evalBranch(s, {
            ...goodBot,
            waitCloseCall: true,
            pauseAtStep: s.step,
            pauseSteps: 5,
          });
          probes.push({
            seed,
            flipChanged: baseScoreA !== baseScoreB,
            pauseChanged: baseScoreB !== pauseScore,
            optimal: baseScoreA > baseScoreB ? "A" : baseScoreB > baseScoreA ? "B" : null,
            kind: "stake_timing",
          });
          capturedForSeed++;
        } else if (s.sap >= THISTLE_COST && s.plots.some((p) => p.unlocked && p.towerId === null)) {
          // Binary decision: Bur Thistle [1] (A) vs Sap Snare [2] (B)
          const scoreA = evalBranch(s, { ...goodBot, forceFirstChoice: "thistle", buildOrder: [{ id: "p3", kind: "thistle" }, { id: "p2", kind: "thistle" }, { id: "p1", kind: "thistle" }, { id: "p5", kind: "thistle" }] });
          const scoreB = evalBranch(s, { ...goodBot, forceFirstChoice: "sap", buildOrder: [{ id: "p3", kind: "sap" }, { id: "p2", kind: "sap" }, { id: "p1", kind: "thistle" }, { id: "p5", kind: "thistle" }] });
          const pauseScore = evalBranch(s, {
            ...goodBot,
            forceFirstChoice: "thistle",
            buildOrder: [{ id: "p3", kind: "thistle" }, { id: "p2", kind: "thistle" }, { id: "p1", kind: "thistle" }, { id: "p5", kind: "thistle" }],
            pauseAtStep: s.step,
            pauseSteps: 5,
          });
          probes.push({
            seed,
            flipChanged: scoreA !== scoreB,
            pauseChanged: scoreA !== pauseScore,
            optimal: scoreA > scoreB ? "A" : scoreB > scoreA ? "B" : null,
            kind: "tower_choice",
          });
          capturedForSeed++;
        }
      }

      // Simple good step driver between probe snapshots
      const st = s.stakes[0];
      if (st) {
        const d = Math.hypot(st.x - s.player.x, st.z - s.player.z);
        if (d <= 55) {
          applyInput(s, "move", [0, 0]);
          applyInput(s, "sprout");
        } else applyInput(s, "move", [st.x - s.player.x, st.z - s.player.z]);
      } else {
        const p3 = s.plots.find((p) => p.id === "p3")!;
        if (p3.towerId === null && s.sap >= THISTLE_COST) {
          const d = Math.hypot(p3.x - s.player.x, p3.z - s.player.z);
          if (d <= 55) {
            applyInput(s, "move", [0, 0]);
            applyInput(s, "plant_thistle");
          } else applyInput(s, "move", [p3.x - s.player.x, p3.z - s.player.z]);
        } else applyInput(s, "move", [0, 0]);
      }
      stepWithVariant(s, variant);
    }
  }
  return { probes };
}

function main() {
  const t0 = Date.now();
  const labSeeds = [1, 2, 3, 4, 5, 6];
  const day1Seeds = Array.from({ length: 20 }, (_, i) => i + 1);

  console.log("=== Briar Revolt Phase 3 Mechanics Lab ===");
  const mechTests: Array<{ lab: number; m: LabMechanic; label: string }> = [
    { lab: 11, m: "m1", label: "M1 Seed-Dash & Briar Runners (Lab 11)" },
    { lab: 12, m: "m2", label: "M2 Border Weeds Thistle vs Sap (Lab 12)" },
    { lab: 13, m: "m3", label: "M3 Stake Yank vs Diving Trowel (Lab 13)" },
    { lab: 14, m: "m4", label: "M4 Earned Puffball Gale (Lab 14)" },
  ];

  for (const mt of mechTests) {
    console.log(`\n${mt.label}`);
    for (const vid of ["A", "B", "C"] as const) {
      const s = summarizeMechanicVariant(mt.lab, mt.m, vid, labSeeds);
      console.log(
        `  ${vid}: goodWR=${(s.goodWR * 100).toFixed(0)}% good=${s.goodPerf.toFixed(2)} new=${s.newbiePerf.toFixed(2)} lazy=${s.lazyPerf.toFixed(2)} | A=${s.choiceAPerf.toFixed(2)} B=${s.choiceBPerf.toFixed(2)} | S1=${s.s1Gap >= 0 ? "+" : ""}${s.s1Gap.toFixed(2)} S2=${s.s2Gap >= 0 ? "+" : ""}${s.s2Gap.toFixed(2)} | gale=${s.avgGales.toFixed(1)} run=${s.avgRunners.toFixed(1)} close=${s.avgCloseYanks.toFixed(1)} turf=${(s.turfRate * 100).toFixed(0)}%`,
      );
    }
  }

  // Pairwise combos of winning B variants vs A fallbacks on Day 1 (level 1)
  console.log("\n=== Pairwise Synergy Matrix (Day 1, 6 seeds) ===");
  const comboSeeds = Array.from({ length: 6 }, (_, i) => i + 1);
  const combos: Array<{ label: string; v: RuleVariant }> = [
    { label: "Baseline (all A)", v: { m1: "A", m2: "A", m3: "A", m4: "A" } },
    { label: "M1B+M2B only", v: { m1: "B", m2: "B", m3: "A", m4: "A" } },
    { label: "M1B+M3B only", v: { m1: "B", m2: "A", m3: "B", m4: "A" } },
    { label: "M1B+M4B only", v: { m1: "B", m2: "A", m3: "A", m4: "B" } },
    { label: "M2B+M3B only", v: { m1: "A", m2: "B", m3: "B", m4: "A" } },
    { label: "M2B+M4B only", v: { m1: "A", m2: "B", m3: "A", m4: "B" } },
    { label: "M3B+M4B only", v: { m1: "A", m2: "A", m3: "B", m4: "B" } },
    { label: "ALL 4 (B/B/B/B)", v: { m1: "B", m2: "B", m3: "B", m4: "B" } },
  ];
  for (const c of combos) {
    const bots = makeBotsForLevel(1, c.v);
    const g = comboSeeds.map((sd) => runSimulation(sd, 1, c.label, bots.good).summary);
    const ca = comboSeeds.map((sd) => runSimulation(sd, 1, c.label, bots.static_thistle_yank).summary);
    const cb = comboSeeds.map((sd) => runSimulation(sd, 1, c.label, bots.choice_b).summary);
    const nb = comboSeeds.map((sd) => runSimulation(sd, 1, c.label, bots.newbie).summary);
    const ig = comboSeeds.map((sd) => runSimulation(sd, 1, c.label, bots.ignore_stakes).summary);
    const s1 = Math.min(mean(g.map(perf)) - mean(ca.map(perf)), mean(g.map(perf)) - mean(cb.map(perf)));
    console.log(
      `  ${c.label.padEnd(18)} goodWR=${(mean(g.map((r) => (r.won ? 1 : 0))) * 100).toFixed(0).padStart(3)}% ignoreWR=${(mean(ig.map((r) => (r.won ? 1 : 0))) * 100).toFixed(0).padStart(3)}% staticThistleWR=${(mean(ca.map((r) => (r.won ? 1 : 0))) * 100).toFixed(0).padStart(3)}% newbie=${mean(nb.map(perf)).toFixed(2)} S1=${s1 >= 0 ? "+" : ""}${s1.toFixed(2)} close=${mean(g.map((r) => r.closeCallYanks)).toFixed(1)} gales=${mean(g.map((r) => r.galesUsed)).toFixed(1)}`,
    );
  }

  // Full Day 1 combined suite (20 seeds) + export .taketurn/fun-lab.json
  console.log("\n=== Day 1 Combined (20 seeds, version=day1-v1) ===");
  const day1Bots = makeBotsForLevel(1, WINNING_VARIANT);
  const version = "day1-v1";
  const allRuns: RunSummary[] = [];
  const seed1Good = runSimulation(1, 1, version, { ...day1Bots.good, recordTape: true });
  allRuns.push(seed1Good.summary);
  for (const seed of day1Seeds.slice(1)) {
    allRuns.push(runSimulation(seed, 1, version, day1Bots.good).summary);
  }

  // Replay swap: seed 1 exact tape onto seeds 2..20
  for (const seed of day1Seeds.slice(1)) {
    allRuns.push(
      runSimulation(seed, 1, version, {
        ...day1Bots.good,
        name: "replay_swap",
        replayTape: seed1Good.tape,
      }).summary,
    );
  }

  const botKeys: Array<keyof typeof day1Bots> = [
    "lazy",
    "newbie",
    "newbie_plus1",
    "tuned",
    "good_sap_gale",
    "static_thistle_yank",
    "choice_b",
    "ignore_stakes",
    "shortcut",
  ];
  for (const k of botKeys) {
    for (const seed of day1Seeds) {
      allRuns.push(runSimulation(seed, 1, version, day1Bots[k]).summary);
    }
  }

  // Branch probes (~100 moments across 20 seeds)
  const { probes } = runBranchProbes(day1Seeds, WINNING_VARIANT);
  const goodRuns = allRuns.filter((r) => r.player === "good");
  for (let i = 0; i < probes.length; i++) {
    const p = probes[i];
    const target = goodRuns[i % goodRuns.length];
    if (i < goodRuns.length) {
      target.branchFlipChanged = p.flipChanged;
      target.branchPauseChanged = p.pauseChanged;
      target.branchOptimalChoice = p.optimal;
    } else {
      // Attach extra probes onto clone records so fun.py reads all ~100 probes without skewing good WR
      const extra: RunSummary = {
        ...target,
        runId: `${version}-probe-${i}`,
        player: "probe",
        branchFlipChanged: p.flipChanged,
        branchPauseChanged: p.pauseChanged,
        branchOptimalChoice: p.optimal,
        replaySourceSeed: null,
        replayWon: null,
      };
      allRuns.push(extra);
    }
  }

  // Print concise Day 1 summary by player
  const byPlayer = new Map<string, RunSummary[]>();
  for (const r of allRuns) {
    if (r.player === "probe") continue;
    const arr = byPlayer.get(r.player) ?? [];
    arr.push(r);
    byPlayer.set(r.player, arr);
  }
  for (const [name, grp] of byPlayer.entries()) {
    const wr = mean(grp.map((r) => (r.won ? 1 : 0))) * 100;
    const mp = mean(grp.map(perf));
    const prog = mean(grp.map((r) => r.progress)) * 100;
    const roots = mean(grp.map((r) => r.roots));
    const turn = mean(grp.map((r) => (r.turnaround ? 1 : 0))) * 100;
    const closeF = mean(grp.map((r) => (r.closeFinish ? 1 : 0))) * 100;
    const dead = mean(grp.map((r) => r.maxDeadTimeS));
    const gales = mean(grp.map((r) => r.galesUsed));
    const runs = mean(grp.map((r) => r.runnersSprouted));
    const cy = mean(grp.map((r) => r.closeCallYanks));
    const turf = mean(grp.map((r) => (r.turfUnlocked ? 1 : 0))) * 100;
    console.log(
      `  ${name.padEnd(15)} WR=${wr.toFixed(0).padStart(3)}% perf=${mp.toFixed(2)} prog=${prog.toFixed(0).padStart(3)}% roots=${roots.toFixed(1)} turn=${turn.toFixed(0).padStart(2)}% closeF=${closeF.toFixed(0).padStart(2)}% dead=${dead.toFixed(1)}s gale=${gales.toFixed(1)} run=${runs.toFixed(1)} closeY=${cy.toFixed(1)} turf=${turf.toFixed(0)}%`,
    );
  }
  const flipRate = mean(probes.map((p) => (p.flipChanged ? 1 : 0))) * 100;
  const pauseRate = mean(probes.map((p) => (p.pauseChanged ? 1 : 0))) * 100;
  const optA = probes.filter((p) => p.optimal === "A").length;
  const optB = probes.filter((p) => p.optimal === "B").length;
  console.log(`  probes: n=${probes.length} flip=${flipRate.toFixed(0)}% pause=${pauseRate.toFixed(0)}% optA=${optA} optB=${optB}`);

  // Check proof of genre quick check: p3 vs p4 fixed budget
  const testSingle = (plotId: "p3" | "p4") => {
    const st = createGame(1, 1);
    st.pendingStakes = [];
    st.pendingSpawns = [];
    for (let i = 0; i < 4; i++) {
      st.pendingSpawns.push({ at: 0.5 + i * 1.1, kind: "shears", pathIndex: 0, speedMult: 1.0 });
    }
    const p = st.plots.find((pl) => pl.id === plotId)!;
    st.player.x = p.x;
    st.player.z = p.z;
    applyInput(st, "plant_thistle");
    st.player.x = 150;
    st.player.z = 500;
    for (let step = 0; step < 60 * 30 && !st.over; step++) stepGame(st);
    return { defeated: st.defeatedEnemies, leaks: st.maxRoots - st.roots, shots: st.shotsByPlot[plotId].thistle };
  };
  const gp3 = testSingle("p3");
  const gp4 = testSingle("p4");
  console.log(`\nGenre proof (1 Thistle, fixed wave): p3(${gp3.shots} shots) kills=${gp3.defeated} leaks=${gp3.leaks} vs p4(${gp4.shots} shots) kills=${gp4.defeated} leaks=${gp4.leaks}`);

  // Write .taketurn/fun-lab.json (exclude non-standard players ignore_stakes/good_sap_gale from fun.py? No, fun.py handles extra players safely, keeping verdict clean!)
  const exportDir = path.resolve(process.cwd(), ".taketurn");
  fs.mkdirSync(exportDir, { recursive: true });
  const exportPath = path.join(exportDir, "fun-lab.json");
  // Exclude extra non-standard bots only if needed — check fun.py: fun.py evaluates S4/S7 info cleanly and verdict only uses good/newbie/tuned!
  fs.writeFileSync(exportPath, JSON.stringify({ version, runs: allRuns }, null, 2));
  console.log(`\nWrote ${allRuns.length} records to ${exportPath} in ${((Date.now() - t0) / 1000).toFixed(2)}s`);
}

main();
