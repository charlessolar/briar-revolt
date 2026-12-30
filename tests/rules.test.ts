import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyInput,
  BARBED_GUST_DAMAGE,
  BRAMBLE_ANCHOR_RADIUS,
  BRAMBLE_COST,
  BRAMBLE_DAMAGE,
  BRAMBLE_T2_DAMAGE,
  BRAMBLE_T2_SLOW_DURATION,
  CLOCHE_CRACK_DURATION,
  CLOCHE_CRACK_GALE,
  CLOCHE_SHATTER_DAMAGE,
  CLOSE_CALL_GALE,
  CLOSE_CALL_SAP,
  COPPER_PROOF_RUNNER_COST_PENALTY,
  COPPER_STRIP_SAP_REWARD,
  CRATER_DURATION,
  createGame,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED_MULT,
  dashPlayer,
  dist,
  effectiveTowerRange,
  estimatePlotShots,
  GALE_DAMAGE,
  GALE_JAM_DURATION,
  GALE_KILL_BONUS,
  GALE_RUNNER_BONUS,
  getPublicState,
  getRunnerCost,
  isInGaleReach,
  isRunnerAnchored,
  LOSS_ASSIST_SAP,
  NETTLE_TTL,
  PASSIVE_SAP_RATE,
  plantTower,
  POD_COST,
  POD_DAMAGE,
  POD_T2_DAMAGE,
  POD_T2_SPLASH_DAMAGE,
  PRUNER_BASE_HP,
  PRUNER_BLADE_BASE_HP,
  reclaimTower,
  ROLLER_ARMOR,
  ROLLER_BASE_HP,
  ROLLER_SPEED,
  RUNNER_COST,
  RUNNER_RADIUS,
  RUNNER_SLOW_FACTOR,
  SAFE_YANK_GALE,
  SAFE_YANK_SAP,
  SAP_SNARE_COST,
  SAP_T2_DAMAGE,
  SAP_T2_SLOW_DURATION,
  SAP_T2_SPLASH_RADIUS,
  setTowerTargetMode,
  SHEAR_GALE_PENALTY,
  SHEAR_KNOCKBACK,
  SPRAYER_BASE_HP,
  SPRAYER_INTERVAL,
  SPROUT_COOLDOWN,
  STAKE_YANK_DURATION,
  stepGame,
  THISTLE_COST,
  THISTLE_T2_COOLDOWN,
  THISTLE_T2_DAMAGE,
  triggerGale,
  TURF_SAP_BONUS,
  UPGRADE_COST,
  upgradeTower,
  WINDBORNE_RUNNER_TTL_PENALTY,
  yankOrSprout,
} from "../src/rules/sim";
import { FIXED_DT, type Enemy, type GameState } from "../src/rules/types";

function advanceSeconds(state: GameState, seconds: number): void {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps && !state.over; i++) {
    stepGame(state);
  }
}

function makeShear(id: number, x: number, z: number, progress = 0.2, hp = 64, speed = 78): Enemy {
  return {
    id,
    kind: "shears",
    lane: "main-gravel",
    x,
    z,
    hp,
    maxHp: hp,
    speed,
    waypointIndex: 1,
    pathIndex: 0,
    progress,
    jamTimer: 0,
    slowTimer: 0,
    armor: 0,
    rootDamage: 1,
    sapReward: 11,
  };
}

function runSmartBot(seed: number): GameState {
  const s = createGame(seed, 1);
  const buildPlan: Array<{ id: string; kind: "thistle" | "sap" }> = [
    { id: "p3", kind: "thistle" },
    { id: "p2", kind: "sap" },
    { id: "p1", kind: "thistle" },
    { id: "p5", kind: "thistle" },
    { id: "p6", kind: "thistle" },
  ];

  for (let step = 0; step < 60 * 75 && !s.over; step++) {
    if (s.player.yankStakeId !== null) {
      applyInput(s, "move", [0, 0]);
    } else if (s.stakes.length > 0) {
      const st = s.stakes[0];
      const dx = st.x - s.player.x;
      const dz = st.z - s.player.z;
      if (Math.hypot(dx, dz) <= 58) {
        applyInput(s, "move", [0, 0]);
        applyInput(s, "sprout");
      } else {
        applyInput(s, "move", [dx, dz]);
        if (s.player.dashCooldown <= 0 && Math.hypot(dx, dz) > 100) applyInput(s, "dash");
      }
    } else if (s.player.galeCharge >= 100 && s.enemies.length >= 2) {
      const foe = s.enemies[0];
      const dx = foe.x - s.player.x;
      const dz = foe.z - s.player.z;
      if (Math.hypot(dx, dz) <= 170) applyInput(s, "gale");
      else applyInput(s, "move", [dx, dz]);
    } else {
      const nextPlot = buildPlan
        .map((bp) => ({ ...bp, plot: s.plots.find((p) => p.id === bp.id)! }))
        .find((x) => x.plot.unlocked && x.plot.towerId === null && x.plot.craterTimer <= 0);
      const cost = nextPlot?.kind === "sap" ? SAP_SNARE_COST : THISTLE_COST;
      if (nextPlot && s.sap >= cost) {
        const dx = nextPlot.plot.x - s.player.x;
        const dz = nextPlot.plot.z - s.player.z;
        if (Math.hypot(dx, dz) <= 55) {
          applyInput(s, "move", [0, 0]);
          applyInput(s, nextPlot.kind === "sap" ? "plant_sap" : "plant_thistle");
        } else {
          applyInput(s, "move", [dx, dz]);
        }
      } else if (s.enemies.length > 0 && s.runners.length < 2 && s.sap >= RUNNER_COST && s.player.sproutCooldown <= 0) {
        // Drop a Briar Runner near bend (390, 235) or (740, 235)
        const target = s.runners.length === 0 ? { x: 430, z: 235 } : { x: 740, z: 300 };
        const dx = target.x - s.player.x;
        const dz = target.z - s.player.z;
        if (Math.hypot(dx, dz) <= 25) {
          applyInput(s, "move", [0, 0]);
          applyInput(s, "sprout");
        } else {
          applyInput(s, "move", [dx, dz]);
        }
      } else {
        // Stay clear of moving shears
        const dx = 565 - s.player.x;
        const dz = 345 - s.player.z;
        if (Math.hypot(dx, dz) > 20) applyInput(s, "move", [dx, dz]);
        else applyInput(s, "move", [0, 0]);
      }
    }
    stepGame(s);
  }
  return s;
}

describe("Briar Revolt pure rules & anti-degeneracy v1", () => {
  it("keeps src/rules pure TypeScript with zero Phaser/DOM imports and zero Math.random()", () => {
    const rulesDir = path.resolve(process.cwd(), "src/rules");
    for (const file of fs.readdirSync(rulesDir)) {
      if (!file.endsWith(".ts")) continue;
      const raw = fs.readFileSync(path.join(rulesDir, file), "utf8");
      const content = raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(content).not.toMatch(/from\s+["']phaser["']/i);
      expect(content).not.toMatch(/from\s+["']\.\.\/draw/i);
      expect(content).not.toMatch(/\b(window|document|HTMLElement)\b/);
      expect(content).not.toMatch(/Math\.random\s*\(/);
    }
  });

  it("loses cleanly when doing nothing, with 1.2/s passive sap and zero passive Gale trickle", () => {
    const s = createGame(1, 1);
    const startSap = s.sap;
    expect(startSap).toBe(65);
    expect(s.roots).toBe(5);
    expect(s.player.galeCharge).toBe(0);

    // Advance 1 second with no spawns reaching goal yet
    advanceSeconds(s, 1);
    expect(s.sap).toBeCloseTo(startSap + PASSIVE_SAP_RATE, 2);
    expect(s.player.galeCharge).toBe(0);

    advanceSeconds(s, 45);
    expect(s.over).toBe(true);
    expect(s.won).toBe(false);
    expect(s.roots).toBe(0);
    expect(s.killedBy).toContain("no weeds planted");
  });

  it("loads exact Box 1 coordinates and all 4 isolated gray lab rooms (levels 11-14)", () => {
    const day1 = createGame(1, 1);
    expect(day1.goal).toEqual({ x: 1085, z: 435 });
    expect(day1.player.x).toBe(565);
    expect(day1.player.z).toBe(345);
    expect(day1.plots.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6", "t1"]);
    const t1 = day1.plots.find((p) => p.id === "t1")!;
    expect(t1.claimable).toBe(true);
    expect(t1.unlocked).toBe(false);

    const lab11 = createGame(1, 11);
    const lab12 = createGame(1, 12);
    const lab13 = createGame(1, 13);
    const lab14 = createGame(1, 14);
    expect(lab11.boxId).toBe("lab-runner-dash");
    expect(lab11.plots.some((p) => p.claimable)).toBe(true);
    expect(lab12.boxId).toBe("lab-bend-corner");
    expect(lab12.plots.some((p) => p.id === "p3") && lab12.plots.some((p) => p.id === "p4")).toBe(true);
    expect(lab13.boxId).toBe("lab-stake-yank");
    expect(lab13.pendingStakes.length).toBeGreaterThanOrEqual(2);
    expect(lab14.boxId).toBe("lab-gale-cluster");
    expect(lab14.player.galeCharge).toBe(100);
  });

  it("AT-02: caps Briar Runners (2, replacing oldest), non-stacking 42% slow, +10 Gale only on first enemy slow, +20% fire rate", () => {
    const s = createGame(1, 1);
    s.pendingSpawns = [];
    s.sap = 100;

    // Off-road refused
    s.player.x = 150;
    s.player.z = 160;
    expect(yankOrSprout(s)).toBe(false);

    // Drop runner #1 on gravel -> zero Gale until an enemy steps in!
    s.player.x = 250;
    s.player.z = 360;
    expect(yankOrSprout(s)).toBe(true);
    expect(s.runners.length).toBe(1);
    expect(s.runners[0].radius).toBe(RUNNER_RADIUS);
    expect(s.runners[0].slowFactor).toBe(RUNNER_SLOW_FACTOR);
    expect(s.player.sproutCooldown).toBeCloseTo(SPROUT_COOLDOWN, 2);
    expect(s.player.galeCharge).toBe(0);
    expect(s.sap).toBeCloseTo(100 - RUNNER_COST, 2);

    // Cooldown refuses immediate second runner
    s.player.x = 310;
    expect(yankOrSprout(s)).toBe(false);

    // Drop runner #2 (overlapping spot refused first!)
    s.player.sproutCooldown = 0;
    s.player.x = 255;
    expect(yankOrSprout(s)).toBe(false);
    s.player.x = 290;
    expect(yankOrSprout(s)).toBe(true);
    expect(s.runners.length).toBe(2);

    // Drop runner #3 past cap -> replaces oldest!
    s.player.sproutCooldown = 0;
    s.player.x = 520;
    s.player.z = 235;
    expect(yankOrSprout(s)).toBe(true);
    expect(s.runners.length).toBe(2);
    expect(Math.round(s.runners[0].x)).toBe(290);
    expect(Math.round(s.runners[1].x)).toBe(520);

    // Verify non-stacking 42% slow inside runner alone, stepping up to 55% Resin Briar synergy when Sap Snare also applies
    const foe = makeShear(900, 270, 360, 0.1, 200, 100);
    s.enemies.push(foe);
    s.player.x = 150;
    s.player.z = 160;
    const xBefore = foe.x;
    stepGame(s);
    const movedRunnerOnly = foe.x - xBefore;
    expect(movedRunnerOnly).toBeCloseTo(100 * (1 - 0.42) * FIXED_DT, 3);
    // Granted +10 Gale ONCE for the runner touched
    expect(s.player.galeCharge).toBe(GALE_RUNNER_BONUS);

    // Next step with Sap Snare slow active too -> 55% Resin Briar synergy, and no extra Gale
    foe.slowTimer = 5.0;
    const xBeforeSynergy = foe.x;
    const galeAfter = s.player.galeCharge;
    stepGame(s);
    expect(foe.x - xBeforeSynergy).toBeCloseTo(100 * (1 - 0.55) * FIXED_DT, 3);
    expect(s.player.galeCharge).toBe(galeAfter);

    // Verify +20% fire rate boost to bed within 145px
    const p1 = s.plots.find((p) => p.id === "p1")!;
    s.player.x = p1.x;
    s.player.z = p1.z;
    plantTower(s, "thistle");
    const tower = s.towers[0];
    tower.cooldown = 0.6;
    stepGame(s);
    expect(tower.cooldown).toBeCloseTo(0.6 - FIXED_DT * 1.2, 4);
  });

  it("unlocks Claimable Turf Pocket t1 only after 2 distinct enemies die slowed by Briar Runners", () => {
    const s = createGame(1, 1);
    s.pendingSpawns = [];
    const t1 = s.plots.find((p) => p.id === "t1")!;
    expect(t1.unlocked).toBe(false);

    // Cannot plant on locked t1
    s.player.x = t1.x;
    s.player.z = t1.z;
    expect(plantTower(s, "thistle")).toBe(false);

    // Place runner at (300, 360) and two low-HP shears inside it
    s.player.x = 300;
    s.player.z = 360;
    yankOrSprout(s);
    const e1 = makeShear(10, 300, 360, 0.1, 0, 78);
    const e2 = makeShear(11, 305, 360, 0.1, 0, 78);
    const keeper = makeShear(12, 130, 360, 0, 500, 0); // keeps match running while checking sap rate
    s.enemies.push(e1, e2, keeper);

    // First step kills both (both in runner!)
    stepGame(s);
    expect(s.turfSlowKills).toBe(2);
    expect(s.turfUnlocked).toBe(true);
    expect(t1.unlocked).toBe(true);

    // Passive sap rate now includes +0.35/s bonus
    const sapNow = s.sap;
    advanceSeconds(s, 1);
    expect(s.sap).toBeCloseTo(sapNow + PASSIVE_SAP_RATE + TURF_SAP_BONUS, 2);

    // Now Pip can plant on unlocked t1
    s.player.x = t1.x;
    s.player.z = t1.z;
    expect(plantTower(s, "thistle")).toBe(true);
    expect(s.player.galeCharge).toBe(GALE_KILL_BONUS * 2);
  });

  it("Seed-Dash bursts at 2.3x speed with i-frames, never steals sap passively, and empowers Shift+E Dash-Briar radius (74px)", () => {
    const s = createGame(1, 1);
    s.pendingSpawns = [];
    s.player.x = 300;
    s.player.z = 360; // directly on gravel
    s.sap = 40;
    applyInput(s, "move", [1, 0]);
    expect(dashPlayer(s)).toBe(true);
    expect(s.player.dashTimer).toBeCloseTo(DASH_DURATION, 3);
    expect(s.player.dashCooldown).toBeCloseTo(DASH_COOLDOWN, 3);
    expect(s.runners.length).toBe(0); // bare dash NEVER steals sap passively!
    expect(s.sap).toBe(40);

    // Cannot dash again while on cooldown
    expect(dashPlayer(s)).toBe(false);

    // Check burst speed & invulnerability to contact snip during dash
    s.enemies.push(makeShear(77, s.player.x + 8, s.player.z));
    const startX = s.player.x;
    stepGame(s);
    expect(s.player.x - startX).toBeCloseTo(s.player.speed * DASH_SPEED_MULT * FIXED_DT, 2);
    expect(s.timesSnipped).toBe(0);

    // Deliberate Shift+E combo while dashing drops an empowered 74px Dash-Briar Runner!
    expect(yankOrSprout(s)).toBe(true);
    expect(s.runners.length).toBe(1);
    expect(s.runners[0].radius).toBe(74);
    expect(s.sap).toBeCloseTo(40 - RUNNER_COST + 1.2 * FIXED_DT, 1);
    expect(s.player.sproutCooldown).toBeCloseTo(SPROUT_COOLDOWN, 2);
  });

  it("Brass Shears snip Pip within 24px (knockback 45px, -18 Gale, 0.8s invuln, interrupts yank)", () => {
    const s = createGame(1, 1);
    s.pendingSpawns = [];
    s.player.galeCharge = 50;
    const p2 = s.plots.find((p) => p.id === "p2")!;
    s.player.x = p2.x;
    s.player.z = p2.z;
    plantTower(s, "thistle");
    s.stakes.push({ id: 300, plotId: p2.id, x: p2.x, z: p2.z, timeLeft: 3.0, maxTime: 4.5 });
    expect(yankOrSprout(s)).toBe(true);
    expect(s.player.yankStakeId).toBe(300);

    // Place shears 10px to the left of Pip
    s.enemies.push(makeShear(50, s.player.x - 10, s.player.z));
    const beforeX = s.player.x;
    stepGame(s);
    expect(s.timesSnipped).toBe(1);
    expect(s.player.galeCharge).toBe(50 - SHEAR_GALE_PENALTY);
    expect(s.player.x - beforeX).toBeCloseTo(SHEAR_KNOCKBACK, 0);
    expect(s.player.invulnTimer).toBeGreaterThan(0.7);
    expect(s.player.yankStakeId).toBeNull(); // yank interrupted!

    // Jammed shears must NOT snip
    s.player.invulnTimer = 0;
    s.enemies[0].x = s.player.x;
    s.enemies[0].z = s.player.z;
    s.enemies[0].jamTimer = 2.0;
    stepGame(s);
    expect(s.timesSnipped).toBe(1);
  });

  it("AT-02 & AT-03b: 0.45s Stake Yank (safe vs Close-Call <1.4s), break >80px, and trowel slam 8s crater penalty", () => {
    // 1. Safe yank
    const s1 = createGame(1, 1);
    s1.pendingSpawns = [];
    s1.enemies.push(makeShear(901, 130, 360, 0, 500, 0));
    const p3 = s1.plots.find((p) => p3Id(p.id))!;
    s1.player.x = p3.x;
    s1.player.z = p3.z;
    plantTower(s1, "thistle");
    s1.sap = 0;
    s1.stakes.push({ id: 101, plotId: p3.id, x: p3.x, z: p3.z, timeLeft: 3.0, maxTime: 4.5 });
    expect(yankOrSprout(s1)).toBe(true);
    advanceSeconds(s1, STAKE_YANK_DURATION);
    expect(s1.stakes.length).toBe(0);
    expect(s1.stakesYanked).toBe(1);
    expect(s1.closeCallYanks).toBe(0);
    expect(s1.player.galeCharge).toBe(SAFE_YANK_GALE);
    expect(s1.sap).toBeGreaterThanOrEqual(SAFE_YANK_SAP);

    // 2. Close-call yank (< 1.4s remaining)
    const s2 = createGame(1, 1);
    s2.pendingSpawns = [];
    s2.enemies.push(makeShear(902, 130, 360, 0, 500, 0));
    s2.player.x = p3.x;
    s2.player.z = p3.z;
    plantTower(s2, "thistle");
    s2.sap = 0;
    s2.stakes.push({ id: 102, plotId: p3.id, x: p3.x, z: p3.z, timeLeft: 1.2, maxTime: 4.5 });
    expect(yankOrSprout(s2)).toBe(true);
    advanceSeconds(s2, STAKE_YANK_DURATION);
    expect(s2.stakesYanked).toBe(1);
    expect(s2.closeCallYanks).toBe(1);
    expect(s2.player.galeCharge).toBe(CLOSE_CALL_GALE);
    expect(s2.sap).toBeGreaterThanOrEqual(CLOSE_CALL_SAP);

    // 3. Moving > 80px interrupts yank tug
    const s3 = createGame(1, 1);
    s3.pendingSpawns = [];
    s3.enemies.push(makeShear(903, 130, 360, 0, 500, 0));
    s3.player.x = p3.x;
    s3.player.z = p3.z;
    plantTower(s3, "thistle");
    s3.stakes.push({ id: 103, plotId: p3.id, x: p3.x, z: p3.z, timeLeft: 3.0, maxTime: 4.5 });
    expect(yankOrSprout(s3)).toBe(true);
    s3.player.x += 108;
    stepGame(s3);
    expect(s3.player.yankStakeId).toBeNull();
    expect(s3.stakes.length).toBe(1);

    // 4. Un-yanked Trowel slams down: uproots bed, leaves 8s crater blocking planting, knocks Pip (-25 Gale) within 52px
    const s4 = createGame(1, 1);
    s4.pendingSpawns = [];
    s4.enemies.push(makeShear(904, 130, 360, 0, 500, 0));
    s4.player.galeCharge = 40;
    s4.player.x = p3.x + 20;
    s4.player.z = p3.z;
    plantTower(s4, "thistle");
    s4.stakes.push({ id: 104, plotId: p3.id, x: p3.x, z: p3.z, timeLeft: 0.25, maxTime: 4.5 });
    expect(yankOrSprout(s4)).toBe(true); // arrives too late (< 0.45s left)!
    advanceSeconds(s4, 0.3);
    expect(s4.trowelImpacts).toBe(1);
    expect(s4.towersUprooted).toBe(1);
    expect(s4.towers.length).toBe(0);
    expect(s4.player.galeCharge).toBe(15); // 40 - 25
    const craterPlot = s4.plots.find((p) => p.id === p3.id)!;
    expect(craterPlot.craterTimer).toBeGreaterThan(CRATER_DURATION - 0.5);
    s4.sap = 100;
    s4.player.x = p3.x;
    expect(plantTower(s4, "thistle")).toBe(false); // blocked by crater!
    advanceSeconds(s4, CRATER_DURATION + 0.1);
    expect(craterPlot.craterTimer).toBe(0);
    expect(plantTower(s4, "thistle")).toBe(true); // open again!
  });

  it("AT-03b: Puffball Gale jams shears 2.8s, deals 14 dmg, sprouts 2 Nettles (8.5s TTL, cap 2), does NOT yank stakes", () => {
    const s = createGame(1, 14); // Lab 14 starts at 100 Gale
    s.pendingSpawns = [];
    expect(s.player.galeCharge).toBe(100);

    // Add a stake on p1 and verify Gale does NOT yank it
    const p1 = s.plots[0];
    s.player.x = p1.x;
    s.player.z = p1.z;
    plantTower(s, "thistle");
    s.stakes.push({ id: 88, plotId: p1.id, x: p1.x, z: p1.z, timeLeft: 3.0, maxTime: 4.5 });

    s.player.x = 560;
    s.player.z = 345;
    const foe = makeShear(200, 620, 345, 0.2, 64, 0);
    const keeper = makeShear(201, 130, 345, 0, 5000, 0);
    s.enemies.push(foe, keeper);
    expect(triggerGale(s)).toBe(true);
    expect(s.player.galeCharge).toBe(0);
    expect(s.stakes.length).toBe(1); // NOT yanked!
    expect(foe.jamTimer).toBeCloseTo(GALE_JAM_DURATION, 2);
    expect(foe.hp).toBe(64 - GALE_DAMAGE);
    expect(s.towers.filter((t) => t.kind === "nettle").length).toBe(2);

    // Firing Gale again caps nettles at 2
    s.player.galeCharge = 100;
    triggerGale(s);
    expect(s.towers.filter((t) => t.kind === "nettle").length).toBe(2);

    // Nettles deal real damage and expire after 8.5s
    const hpAfterBlast = foe.hp;
    advanceSeconds(s, 2.0);
    expect(foe.hp).toBeLessThan(hpAfterBlast);
    advanceSeconds(s, NETTLE_TTL);
    expect(s.towers.filter((t) => t.kind === "nettle").length).toBe(0);
  });

  it("reclaims non-staked, non-cloched occupied beds for 100% pre-wave and 75% in-wave sap refund, refusing staked/cloched beds", () => {
    const s = createGame(1, 1);
    const p2 = s.plots.find((p) => p.id === "p2")!;
    s.player.x = p2.x;
    s.player.z = p2.z;
    s.sap = 50;
    expect(plantTower(s, "thistle")).toBe(true); // cost 30 -> 20 left

    // Refused when staked
    s.stakes.push({ id: 777, plotId: p2.id, x: p2.x, z: p2.z, timeLeft: 3.0, maxTime: 4.5 });
    expect(reclaimTower(s)).toBe(false);
    s.stakes = [];

    // Refused when cloched
    p2.cloched = true;
    expect(reclaimTower(s)).toBe(false);
    p2.cloched = false;

    // Pre-wave (t = 0, no enemies spawned) -> 100% of 30 = 30
    const beforePreWave = s.sap;
    expect(reclaimTower(s)).toBe(true);
    expect(s.sap).toBeCloseTo(beforePreWave + THISTLE_COST, 2);
    expect(p2.towerId).toBeNull();

    // After enemies spawn -> 75% of 30 = floor(22.5) = 22
    expect(plantTower(s, "thistle")).toBe(true);
    s.enemies.push(makeShear(778, 220, 360, 0.1, 84, 0));
    const beforeInWave = s.sap;
    expect(reclaimTower(s)).toBe(true);
    expect(s.sap).toBeCloseTo(beforeInWave + 22, 2);
    expect(p2.towerId).toBeNull();
  });

  it("65.03: targetMode 'first' switches when passed; 'lock' keeps original valid target; deterministic tie-break", () => {
    const s = createGame(1, 1);
    s.pendingSpawns = [];
    const p3 = s.plots.find((p) => p.id === "p3")!;
    s.player.x = p3.x;
    s.player.z = p3.z;
    plantTower(s, "thistle");
    const tower = s.towers[0];

    const e1 = makeShear(1, p3.x - 40, 235, 0.3, 200, 0);
    const e2 = makeShear(2, p3.x - 40, 235, 0.3, 200, 0); // identical pos -> id 1 wins tie
    e1.waypointIndex = 3;
    e2.waypointIndex = 3;
    s.enemies.push(e1, e2);
    stepGame(s);
    expect(tower.targetId).toBe(1);

    // Toggle to lock mode via helper & let e2 physically pass e1 on the road
    expect(setTowerTargetMode(s, tower.id, "lock")).toBe(true);
    e2.x = p3.x + 25;
    stepGame(s);
    expect(tower.targetId).toBe(1); // LOCKED target kept!

    // Switch back to "first" -> picks e2!
    applyInput(s, "target_mode");
    stepGame(s);
    expect(tower.targetId).toBe(2);
  });

  it("AT-05 (65.05): moving 1 Bur Thistle from outer plot p4 to double-bend p3 increases shots & flips leaks", () => {
    // 1. Static shot preview check (65.05) + protectedSeconds check
    const ref = createGame(1, 1);
    const shotsP3 = estimatePlotShots(ref, "p3", "thistle");
    const shotsP4 = estimatePlotShots(ref, "p4", "thistle");
    const shotsP3Protected = estimatePlotShots(ref, "p3", "thistle", 7.0);
    expect(shotsP3).toBeGreaterThan(shotsP4);
    expect(shotsP3Protected).toBeLessThan(shotsP3);

    // 2. Real fixed-budget simulation on identical wave: p3 vs p4 with 1 Bur Thistle
    const runSinglePlot = (plotId: "p3" | "p4") => {
      const st = createGame(1, 1);
      st.pendingStakes = [];
      st.pendingSpawns = [];
      // Tight pack of 4 shears with exact HP matching 3-4 thistle shots
      for (let i = 0; i < 4; i++) {
        st.pendingSpawns.push({ at: 0.5 + i * 1.1, kind: "shears", pathIndex: 0, speedMult: 1.0 });
      }
      const plot = st.plots.find((p) => p.id === plotId)!;
      st.player.x = plot.x;
      st.player.z = plot.z;
      expect(plantTower(st, "thistle")).toBe(true);
      st.player.x = 150;
      st.player.z = 500;
      advanceSeconds(st, 30);
      return { leaks: st.maxRoots - st.roots, defeated: st.defeatedEnemies };
    };

    const onP3 = runSinglePlot("p3");
    const onP4 = runSinglePlot("p4");
    expect(onP3.defeated).toBeGreaterThan(onP4.defeated);
    expect(onP3.leaks).toBeLessThan(onP4.leaks);
  });

  it("65.04: timetable spawns every due enemy in order even after a long step gap", () => {
    const a = createGame(7, 1);
    const b = createGame(7, 1);
    advanceSeconds(a, 10);
    // Advance b's clock directly and run 1 step
    b.time = 10 - FIXED_DT;
    stepGame(b);
    expect(b.enemies.length).toBe(a.enemies.length + a.defeatedEnemies);
    expect(b.pendingSpawns.length).toBe(a.pendingSpawns.length);
  });

  it("anti-degeneracy: ignoring stakes loses, spamming only runners or only sap loses, smart play wins", () => {
    // 1. Ignoring stakes (even with smart plant order, moving normally) loses Day 1
    const ignoreStakes = createGame(1, 1);
    const slots = ["p3", "p2", "p1", "p5"];
    for (let step = 0; step < 60 * 60 && !ignoreStakes.over; step++) {
      const open = slots
        .map((id) => ignoreStakes.plots.find((p) => p.id === id)!)
        .find((p) => p.towerId === null && p.craterTimer <= 0);
      if (open && ignoreStakes.sap >= THISTLE_COST) {
        const dx = open.x - ignoreStakes.player.x;
        const dz = open.z - ignoreStakes.player.z;
        if (Math.hypot(dx, dz) <= 55) {
          applyInput(ignoreStakes, "move", [0, 0]);
          plantTower(ignoreStakes, "thistle");
        } else {
          applyInput(ignoreStakes, "move", [dx, dz]);
        }
      } else {
        applyInput(ignoreStakes, "move", [0, 0]);
      }
      stepGame(ignoreStakes);
    }
    expect(ignoreStakes.trowelImpacts).toBeGreaterThan(0);

    // 2. Spamming only Briar Runners loses
    const onlyRunners = createGame(1, 1);
    for (let step = 0; step < 60 * 50 && !onlyRunners.over; step++) {
      onlyRunners.player.x = 390 + (step % 2) * 180;
      onlyRunners.player.z = 235;
      yankOrSprout(onlyRunners);
      stepGame(onlyRunners);
    }
    expect(onlyRunners.over).toBe(true);
    expect(onlyRunners.won).toBe(false);

    // 3. Spamming only Sap Snares loses
    const onlySap = createGame(1, 1);
    for (let step = 0; step < 60 * 60 && !onlySap.over; step++) {
      const open = slots
        .map((id) => onlySap.plots.find((p) => p.id === id)!)
        .find((p) => p.towerId === null && p.craterTimer <= 0);
      if (open && onlySap.sap >= SAP_SNARE_COST) {
        onlySap.player.x = open.x;
        onlySap.player.z = open.z;
        plantTower(onlySap, "sap");
      }
      stepGame(onlySap);
    }
    expect(onlySap.over).toBe(true);
    expect(onlySap.won).toBe(false);

    // 4. Smart play wins across seeds 1, 2, 3!
    const win1 = runSmartBot(1);
    const win2 = runSmartBot(2);
    const win3 = runSmartBot(3);
    expect(win1.over).toBe(true);
    expect(win1.won).toBe(true);
    expect(win1.roots).toBeGreaterThan(0);
    expect(win2.won).toBe(true);
    expect(win3.won).toBe(true);
    expect(ignoreStakes.won).toBe(false);
  });

  it("seed varies wave timing, speeds, and stake target plots; reset produces identical state", () => {
    const a = createGame(1, 1);
    const b = createGame(99, 1);
    expect(a.pendingSpawns[0].at).not.toBe(b.pendingSpawns[0].at);
    expect(a.pendingSpawns[0].speedMult).not.toBe(b.pendingSpawns[0].speedMult);

    const c = createGame(42, 1);
    const d = createGame(42, 1);
    advanceSeconds(c, 6);
    advanceSeconds(d, 6);
    expect(getPublicState(c)).toEqual(getPublicState(d));
    const pub = getPublicState(c);
    expect(pub.shotsByPlot.p3.thistle).toBeGreaterThan(pub.shotsByPlot.p4.thistle);
    expect(typeof pub.player.canDash).toBe("boolean");
    expect(typeof pub.player.dashing).toBe("boolean");
    expect(typeof pub.player.yanking).toBe("boolean");
    expect(typeof pub.turfUnlocked).toBe("boolean");
    expect(typeof pub.trowelImpacts).toBe("number");
    expect(typeof pub.closeCallYanks).toBe("number");
  });

  it("Sap Snare deals full resin damage to primary target, 50% splash damage + 42% slow within 44px, and skips enemies outside 44px", () => {
    const s = createGame(1, 1);
    s.pendingSpawns = [];
    s.pendingStakes = [];
    const p2 = s.plots.find((p) => p.id === "p2")!;
    s.player.x = p2.x;
    s.player.z = p2.z;
    expect(plantTower(s, "sap")).toBe(true);

    const primary = { ...makeShear(1, 520, 235, 0.35, 90, 0), waypointIndex: 3 };
    const nearNeighbor = { ...makeShear(2, 490, 235, 0.32, 90, 0), waypointIndex: 3 }; // 30px away (<= 44px)
    const farNeighbor = { ...makeShear(3, 450, 235, 0.28, 90, 0), waypointIndex: 3 }; // 70px away (> 44px)
    s.enemies.push(primary, nearNeighbor, farNeighbor);

    advanceSeconds(s, 0.65);
    expect(s.enemies[0].hp).toBe(82); // 90 - 8 primary resin dmg
    expect(s.enemies[0].slowTimer).toBeGreaterThan(0);
    expect(s.enemies[1].hp).toBe(86); // 90 - 4 (50% splash)
    expect(s.enemies[1].slowTimer).toBeGreaterThan(0);
    expect(s.enemies[2].hp).toBe(90); // untouched outside 44px
    expect(s.enemies[2].slowTimer).toBe(0);
  });

  it("loss always overrides win if both occur on the exact same step", () => {
    const s = createGame(1, 1);
    s.pendingSpawns = [];
    s.roots = 1;
    // One shear sitting right on the last waypoint reaches goal on this step
    s.enemies.push({
      ...makeShear(999, s.goal.x - 1, s.goal.z, 0.99, 10, 100),
      waypointIndex: s.paths[0].points.length - 1,
    });
    stepGame(s);
    expect(s.over).toBe(true);
    expect(s.won).toBe(false);
    expect(s.roots).toBe(0);
  });
});

describe("M3-T1 Expanding Systems, Days 2-6, Traits, Threats & Finale (AT-04, AT-04b, AT-04c, AT-06, AT-13)", () => {
  it("AT-04: expands box bounds, plot counts, unlocked plants, and chalkboard notes across Days 1-6", () => {
    const days = [1, 2, 3, 4, 5, 6].map((d) => createGame(1, d));
    const areas = days.map(
      (s) => (s.playableBounds.xMax - s.playableBounds.xMin) * (s.playableBounds.yMax - s.playableBounds.yMin),
    );
    expect(areas[1]).toBeGreaterThan(areas[0]);
    expect(areas[2]).toBeGreaterThan(areas[1]);
    expect(areas[4]).toBeGreaterThan(areas[2]);

    expect(days[0].plots.length).toBe(7); // 6 + t1
    expect(days[1].plots.length).toBe(8); // 7 + t1
    expect(days[2].plots.length).toBe(10); // 8 + t1, t2
    expect(days[3].puddles.length).toBe(2);
    expect(days[4].paths.length).toBe(3);
    expect(days[4].plots.length).toBe(11); // 9 + t1, t2
    expect(days[5].hasFinaleBloom).toBe(true);
    expect(days[5].outroLine).toBe("Keep the corner.");
    expect(new Set(days.map((d) => d.chalkboardNote)).size).toBe(6);

    // Day-gating of wild plants & upgrades
    days[0].sap = 200;
    days[0].player.x = days[0].plots[0].x;
    days[0].player.z = days[0].plots[0].z;
    expect(plantTower(days[0], "pod")).toBe(false);
    expect(plantTower(days[0], "bramble")).toBe(false);
    expect(plantTower(days[0], "thistle")).toBe(true);
    expect(upgradeTower(days[0])).toBe(false);

    days[1].sap = 200;
    days[1].player.x = days[1].plots[0].x;
    days[1].player.z = days[1].plots[0].z;
    expect(plantTower(days[1], "bramble")).toBe(false);
    expect(plantTower(days[1], "pod")).toBe(true);
    expect(upgradeTower(days[1])).toBe(false);

    days[2].sap = 200;
    days[2].player.x = days[2].plots[0].x;
    days[2].player.z = days[2].plots[0].z;
    expect(plantTower(days[2], "bramble")).toBe(false);
    expect(plantTower(days[2], "thistle")).toBe(true);
    expect(upgradeTower(days[2])).toBe(true);
  });

  it("applies Breeze easy mode, loss assist, and all 4 Root Traits with real trade-offs", () => {
    const normal = createGame(1, 2);
    const easy = createGame(1, 2, { difficulty: "easy", lossAssist: true });
    expect(easy.roots).toBe(normal.roots + 2);
    expect(easy.sap).toBe(normal.sap + LOSS_ASSIST_SAP);
    expect(easy.pendingStakes[0].duration).toBeCloseTo(normal.pendingStakes[0].duration + 1.5, 2);

    // Enemy HP reduced 15% on easy
    normal.pendingSpawns = [{ at: 0.01, kind: "roller", pathIndex: 0, speedMult: 1 }];
    easy.pendingSpawns = [{ at: 0.01, kind: "roller", pathIndex: 0, speedMult: 1 }];
    stepGame(normal);
    stepGame(easy);
    expect(normal.enemies[0].maxHp).toBe(ROLLER_BASE_HP);
    expect(easy.enemies[0].maxHp).toBe(Math.round(ROLLER_BASE_HP * 0.85));

    // windborne: +25% positive Gale, -2s runner TTL
    const wb = createGame(1, 2, { traits: ["windborne"] });
    wb.pendingSpawns = [];
    wb.sap = 100;
    wb.player.x = 300;
    wb.player.z = 355;
    expect(yankOrSprout(wb)).toBe(true);
    expect(wb.runners[0].maxTtl).toBe(10 - WINDBORNE_RUNNER_TTL_PENALTY);
    wb.player.x = 150;
    wb.player.z = 160;
    wb.enemies.push(makeShear(50, 300, 355, 0.1, 200, 0));
    stepGame(wb);
    expect(wb.player.galeCharge).toBeCloseTo(GALE_RUNNER_BONUS * 1.25, 2);

    // copper_proof: runner cost +3, shields 1 roller pass
    const cp = createGame(1, 2, { traits: ["copper_proof"] });
    expect(getRunnerCost(cp)).toBe(RUNNER_COST + COPPER_PROOF_RUNNER_COST_PENALTY);

    // barbed_gust: 24 Gale dmg, jam -0.5s
    const bg = createGame(1, 2, { traits: ["barbed_gust"] });
    bg.pendingSpawns = [];
    bg.player.galeCharge = 100;
    bg.player.x = 300;
    bg.player.z = 355;
    bg.enemies.push(makeShear(51, 330, 355, 0.2, 80, 0));
    expect(triggerGale(bg)).toBe(true);
    expect(bg.enemies[0].hp).toBe(80 - BARBED_GUST_DAMAGE);
    expect(bg.enemies[0].jamTimer).toBeCloseTo(GALE_JAM_DURATION - 0.5, 2);

    // deep_taproot: +1 max root, +20% close-call yank bonus, -8% Pip speed
    const dt = createGame(1, 2, { traits: ["deep_taproot"] });
    dt.pendingSpawns = [];
    dt.enemies.push(makeShear(52, 130, 355, 0, 500, 0));
    expect(dt.maxRoots).toBe(normal.maxRoots + 1);
    expect(dt.player.speed).toBeCloseTo(310 * 0.92, 2);
    const p1 = dt.plots[0];
    dt.player.x = p1.x;
    dt.player.z = p1.z;
    plantTower(dt, "thistle");
    dt.sap = 0;
    dt.stakes.push({ id: 901, plotId: p1.id, x: p1.x, z: p1.z, timeLeft: 1.1, maxTime: 4.5 });
    yankOrSprout(dt);
    advanceSeconds(dt, STAKE_YANK_DURATION);
    expect(dt.player.galeCharge).toBe(Math.round(CLOSE_CALL_GALE * 1.2));
    expect(dt.sap).toBeGreaterThanOrEqual(Math.round(CLOSE_CALL_SAP * 1.2));
  });

  it("AT-04b: Snap-Pod pierces armor, Bramble pierces lines & anchors runners against Rake, Upgrades [U], Puddles & Wind Drafts", () => {
    // 1. Snap-Pod ignores 8 armor vs Roller
    const sPod = createGame(1, 2);
    sPod.pendingSpawns = [];
    sPod.pendingStakes = [];
    sPod.sap = 120;
    const p1 = sPod.plots.find((p) => p.id === "p1")!;
    sPod.player.x = p1.x;
    sPod.player.z = p1.z;
    expect(plantTower(sPod, "pod")).toBe(true);
    expect(sPod.sap).toBe(120 - POD_COST);
    const roller: Enemy = {
      id: 700,
      kind: "roller",
      lane: "left-gate",
      x: 295,
      z: 355,
      hp: ROLLER_BASE_HP,
      maxHp: ROLLER_BASE_HP,
      speed: 0,
      waypointIndex: 1,
      pathIndex: 0,
      progress: 0.2,
      jamTimer: 0,
      slowTimer: 0,
      armor: ROLLER_ARMOR,
      rootDamage: 2,
      sapReward: 20,
    };
    sPod.enemies.push(roller);
    advanceSeconds(sPod, 0.5);
    expect(roller.hp).toBe(ROLLER_BASE_HP - POD_DAMAGE); // Full 42 dmg despite 8 armor!

    // 2. All 4 Tier-2 Upgrades [U]
    const sUp = createGame(1, 4);
    sUp.pendingSpawns = [];
    sUp.pendingStakes = [];
    sUp.pendingCloches = [];
    sUp.sap = 200;
    const uPlots = ["u1", "u2", "u3", "u4"].map((id) => sUp.plots.find((p) => p.id === id)!);
    const kinds: Array<"thistle" | "sap" | "pod" | "bramble"> = ["thistle", "sap", "pod", "bramble"];
    for (let i = 0; i < 4; i++) {
      sUp.player.x = uPlots[i].x;
      sUp.player.z = uPlots[i].z;
      expect(plantTower(sUp, kinds[i])).toBe(true);
      sUp.sap = 200;
      expect(upgradeTower(sUp)).toBe(true);
    }
    const [t2Thistle, t2Sap, t2Pod, t2Bramble] = sUp.towers;
    expect(t2Thistle.damage).toBe(THISTLE_T2_DAMAGE);
    expect(t2Thistle.maxCooldown).toBe(THISTLE_T2_COOLDOWN);
    expect(t2Sap.damage).toBe(SAP_T2_DAMAGE);
    expect(t2Sap.splashRadius).toBe(SAP_T2_SPLASH_RADIUS);
    expect(t2Pod.damage).toBe(POD_T2_DAMAGE);
    expect(t2Bramble.damage).toBe(BRAMBLE_T2_DAMAGE);
    expect(sUp.upgradesUsed).toBe(4);
    expect(UPGRADE_COST).toBe(40);

    // Confirm Twin Burs shoots 2 projectiles, Bramble T2 pierces + slows 1.5s, and Pod T2 splashes
    const dummyA = makeShear(801, uPlots[0].x, 195, 0.2, 200, 0);
    sUp.enemies.push(dummyA);
    t2Thistle.cooldown = 0;
    t2Sap.cooldown = 99;
    t2Pod.cooldown = 99;
    t2Bramble.cooldown = 99;
    stepGame(sUp);
    expect(sUp.projectiles.filter((p) => p.kind === "bur").length).toBe(2);

    // Confirm Sap T2 applies 3.0s slow & Puddle adds +35px range to Sap & Bramble only
    expect(effectiveTowerRange(sUp, t2Sap)).toBe(175 + 35); // u2 is inside pud1!
    expect(effectiveTowerRange(sUp, t2Thistle)).toBe(195); // unaffected by puddle
    t2Sap.cooldown = 0;
    t2Thistle.cooldown = 99;
    dummyA.x = uPlots[1].x;
    dummyA.z = 195;
    advanceSeconds(sUp, 0.5);
    expect(dummyA.slowTimer).toBeGreaterThan(2.5);
    expect(SAP_T2_SLOW_DURATION).toBe(3.0);

    // Confirm Pod T2 shatter splash hits nearby neighbor (primary is further along path x=665 > x=635)
    sUp.enemies = [];
    const pTarget = makeShear(802, uPlots[2].x, 195, 0.3, 200, 0);
    const pSplash = makeShear(803, uPlots[2].x - 30, 195, 0.25, 200, 0);
    sUp.enemies.push(pTarget, pSplash);
    t2Pod.cooldown = 0;
    t2Sap.cooldown = 99;
    advanceSeconds(sUp, 0.35);
    expect(pTarget.hp).toBe(200 - POD_T2_DAMAGE);
    expect(pSplash.hp).toBe(200 - POD_T2_SPLASH_DAMAGE);

    // 3. Creeping Bramble line pierce & anchoring against Day 5 Weeding Rake
    const sB = createGame(1, 5);
    sB.pendingSpawns = [];
    sB.pendingStakes = [];
    sB.pendingCloches = [];
    sB.pendingRakes = [];
    sB.sap = 200;
    const a2 = sB.plots.find((p) => p.id === "a2")!; // (545, 270)
    sB.player.x = a2.x;
    sB.player.z = a2.z;
    expect(plantTower(sB, "bramble")).toBe(true);
    expect(BRAMBLE_COST).toBe(40);
    const bramble = sB.towers[0];

    // Two enemies lined straight above a2 -> BOTH hit by piercing thorn-lance!
    const line1 = makeShear(901, a2.x, 195, 0.4, 100, 0);
    const line2 = makeShear(902, a2.x + 2, 165, 0.45, 100, 0);
    sB.enemies.push(line1, line2);
    bramble.cooldown = 0;
    stepGame(sB);
    expect(line1.hp).toBe(100 - BRAMBLE_DAMAGE);
    expect(line2.hp).toBe(100 - BRAMBLE_DAMAGE);

    // Also verify T2 Bramble applies 1.5s slow
    sB.player.x = a2.x;
    sB.player.z = a2.z;
    expect(upgradeTower(sB)).toBe(true);
    bramble.cooldown = 0;
    stepGame(sB);
    expect(line1.slowTimer).toBeCloseTo(BRAMBLE_T2_SLOW_DURATION, 2);

    // Place anchored runner (within 155px of a2) and unanchored runner (far away) -> sweep rake across aisleZ=195
    sB.runners = [
      { id: 1, x: a2.x, z: 195, radius: 62, ttl: 10, maxTtl: 10, slowFactor: 0.42, galeGranted: false },
      { id: 2, x: 240, z: 195, radius: 62, ttl: 10, maxTtl: 10, slowFactor: 0.42, galeGranted: false },
    ];
    expect(isRunnerAnchored(sB, sB.runners[0])).toBe(true);
    expect(isRunnerAnchored(sB, sB.runners[1])).toBe(false);
    expect(dist(sB.runners[0].x, sB.runners[0].z, bramble.x, bramble.z)).toBeLessThanOrEqual(BRAMBLE_ANCHOR_RADIUS);

    sB.rakes.push({ id: 50, aisleZ: 195, warnTime: 0.1, maxWarn: 2.2, sweepX: 128, active: false, savedRunnerIds: [] });
    advanceSeconds(sB, 1.3);
    expect(sB.rakesSwept).toBe(1);
    expect(sB.runners.map((r) => r.id)).toEqual([1]); // Anchored runner survived; unanchored swept!
    expect(sB.runnersAnchoredSaved).toBe(1);

    // 4. Cold-Frame Wind Draft extends downwind Gale reach by +120px to 355px and raises Nettle cap to 4
    expect(sB.windDraft.active).toBe(true);
    sB.player.x = 400;
    sB.player.z = 345;
    expect(isInGaleReach(sB, 720, 345)).toBe(true); // 320px downwind (<= 355px!)
    expect(isInGaleReach(sB, 80, 345)).toBe(false); // 320px upwind (> 235px!)
    sB.player.galeCharge = 100;
    triggerGale(sB);
    sB.player.galeCharge = 100;
    triggerGale(sB);
    expect(sB.towers.filter((t) => t.kind === "nettle").length).toBe(4);
  });

  it("AT-04c: Copper Rollers burn runners & drop blocking strips, Soap Sprayers cleanse suds, Glass Cloches seal/block/crack/shatter", () => {
    // 1. Copper Roller + copper_proof trait + strip [E] + block sprout
    const sR = createGame(1, 2, { traits: ["copper_proof"] });
    sR.pendingSpawns = [];
    sR.pendingStakes = [];
    sR.runners.push({
      id: 1,
      x: 300,
      z: 355,
      radius: 62,
      ttl: 10,
      maxTtl: 10,
      slowFactor: 0.42,
      galeGranted: false,
      copperShield: true,
      shieldBrokenByIds: [],
    });
    const r1: Enemy = {
      id: 20,
      kind: "roller",
      lane: "left-gate",
      x: 295,
      z: 355,
      hp: ROLLER_BASE_HP,
      maxHp: ROLLER_BASE_HP,
      speed: ROLLER_SPEED,
      waypointIndex: 1,
      pathIndex: 0,
      progress: 0.2,
      jamTimer: 0,
      slowTimer: 0,
      armor: ROLLER_ARMOR,
      rootDamage: 2,
      sapReward: 20,
    };
    sR.enemies.push(r1);
    stepGame(sR);
    expect(sR.runners.length).toBe(1); // Shield absorbed Roller #1!
    expect(sR.runners[0].copperShield).toBe(false);
    expect(sR.copperStrips.length).toBe(1);

    // Same roller overlapping next frame must NOT double-burn runner
    stepGame(sR);
    expect(sR.runners.length).toBe(1);

    // Second distinct roller burns the unshielded runner!
    const r2: Enemy = { ...r1, id: 21, x: 300 };
    sR.enemies.push(r2);
    stepGame(sR);
    expect(sR.runners.length).toBe(0);
    expect(sR.runnersBurned).toBe(1);

    // Cannot sprout new runner on copper strip; [E] strips copper for +8 sap!
    sR.player.x = 300;
    sR.player.z = 355;
    sR.sap = 50;
    expect(yankOrSprout(sR)).toBe(true); // strips copper instead of sprouting!
    expect(sR.copperStrips.length).toBe(0);
    expect(sR.copperStripped).toBe(1);
    expect(sR.sap).toBeGreaterThanOrEqual(50 + COPPER_STRIP_SAP_REWARD);

    // 2. Soap Sprayer cleanses slowTimer & halves/clears jamTimer within 125px
    const sSp = createGame(1, 3);
    sSp.pendingSpawns = [];
    sSp.pendingStakes = [];
    const sprayer: Enemy = {
      id: 30,
      kind: "sprayer",
      lane: "upper",
      x: 400,
      z: 225,
      hp: SPRAYER_BASE_HP,
      maxHp: SPRAYER_BASE_HP,
      speed: 0,
      waypointIndex: 1,
      pathIndex: 0,
      progress: 0.2,
      jamTimer: 0,
      slowTimer: 0,
      armor: 0,
      rootDamage: 1,
      sapReward: 16,
      sprayCooldown: 0.05,
    };
    const jammedShear = makeShear(31, 460, 225, 0.25, 84, 0);
    jammedShear.slowTimer = 3.0;
    jammedShear.jamTimer = 2.6;
    const farShear = makeShear(32, 620, 225, 0.4, 84, 0);
    farShear.slowTimer = 3.0;
    farShear.jamTimer = 2.6;
    sSp.enemies.push(sprayer, jammedShear, farShear);
    advanceSeconds(sSp, 0.15);
    expect(jammedShear.slowTimer).toBe(0);
    expect(jammedShear.jamTimer).toBeLessThan(2.0);
    expect(farShear.slowTimer).toBeGreaterThan(2.5);
    expect(sSp.sudsCleansed).toBeGreaterThanOrEqual(1);
    expect(SPRAYER_INTERVAL).toBe(2.8);

    // 3. Glass Cloche silences bed, blocks projectiles, cracks in 0.6s (+18 Gale), and shatters with Gale (18 dmg)
    const sCl = createGame(1, 4);
    sCl.pendingSpawns = [];
    sCl.pendingStakes = [];
    sCl.pendingCloches = [];
    sCl.sap = 200;
    const u2 = sCl.plots.find((p) => p.id === "u2")!;
    sCl.player.x = u2.x;
    sCl.player.z = u2.z;
    plantTower(sCl, "thistle");
    sCl.cloches.push({ id: 400, plotId: u2.id, x: u2.x, z: u2.z, crackProgress: 0, maxCrack: CLOCHE_CRACK_DURATION });
    u2.cloched = true;
    sCl.towers[0].cloched = true;
    const targetFoe = makeShear(401, u2.x + 20, 195, 0.3, 100, 0);
    sCl.enemies.push(targetFoe);

    // Silenced tower does not fire; passing projectile hits cloche and disappears
    sCl.projectiles.push({
      id: 402,
      x: u2.x - 10,
      z: u2.z,
      vx: 300,
      vz: 0,
      targetId: targetFoe.id,
      damage: 20,
      slowDuration: 0,
      kind: "bur",
    });
    advanceSeconds(sCl, 0.1);
    expect(sCl.projectiles.length).toBe(0);
    expect(sCl.towers[0].targetId).toBeNull();

    // Priority check: stake on same spot beats cloche crack on [E]
    sCl.stakes.push({ id: 403, plotId: u2.id, x: u2.x, z: u2.z, timeLeft: 4.0, maxTime: 4.0 });
    yankOrSprout(sCl);
    expect(sCl.player.yankStakeId).toBe(403);
    expect(sCl.player.crackClocheId).toBeNull();
    sCl.stakes = [];
    sCl.player.yankStakeId = null;

    // Now [E] cracks cloche in 0.6s for +18 Gale
    sCl.player.galeCharge = 0;
    expect(yankOrSprout(sCl)).toBe(true);
    expect(sCl.player.crackClocheId).toBe(400);
    advanceSeconds(sCl, CLOCHE_CRACK_DURATION + 0.05);
    expect(sCl.cloches.length).toBe(0);
    expect(sCl.clochesCracked).toBe(1);
    expect(sCl.player.galeCharge).toBe(CLOCHE_CRACK_GALE);
    expect(u2.cloched).toBe(false);
    expect(sCl.towers[0].cloched).toBe(false);

    // Shattering a cloche via Puffball Gale deals 18 glass shard dmg (+ Gale dmg) to enemies within 115px
    sCl.cloches.push({ id: 404, plotId: u2.id, x: u2.x, z: u2.z, crackProgress: 0, maxCrack: CLOCHE_CRACK_DURATION });
    u2.cloched = true;
    sCl.towers[0].cloched = true;
    targetFoe.hp = 100;
    sCl.player.galeCharge = 100;
    triggerGale(sCl);
    expect(sCl.cloches.length).toBe(0);
    expect(sCl.clochesShattered).toBe(1);
    expect(targetFoe.hp).toBe(100 - GALE_DAMAGE - CLOCHE_SHATTER_DAMAGE);
    expect(getPublicState(sCl).cloches).toEqual([]);
  });

  it("AT-06: dual-lane Action TD split proof on Day 3 — swapping alarmed lane forces hero routing; camper fails", () => {
    const runScenario = (alarmedLane: "upper" | "lower", mode: "camp_upper" | "follow_alarm") => {
      const s = createGame(1, 3);
      s.pendingSpawns = [];
      s.pendingStakes = [];
      s.sap = 200;
      const u2 = s.plots.find((p) => p.id === "u2")!;
      const l2 = s.plots.find((p) => p.id === "l2")!;
      s.player.x = u2.x;
      s.player.z = u2.z;
      plantTower(s, "thistle");
      s.player.x = l2.x;
      s.player.z = l2.z;
      plantTower(s, "thistle");

      // Alarmed lane gets a stake and a push (cannot be saved by standing at the opposite lane!)
      const stakedPlot = alarmedLane === "upper" ? u2 : l2;
      s.stakes.push({ id: 600, plotId: stakedPlot.id, x: stakedPlot.x, z: stakedPlot.z, timeLeft: 3.2, maxTime: 3.2 });
      s.enemies.push({
        ...makeShear(601, 128, alarmedLane === "upper" ? 225 : 465, 0, 84, 84),
        lane: alarmedLane,
        pathIndex: alarmedLane === "upper" ? 0 : 1,
        waypointIndex: 1,
      });

      // Camper stands frozen at upper lane stake spot
      s.player.x = u2.x;
      s.player.z = u2.z;

      for (let step = 0; step < 60 * 5 && !s.over; step++) {
        if (mode === "follow_alarm" && s.stakes.length > 0) {
          const st = s.stakes[0];
          const dx = st.x - s.player.x;
          const dz = st.z - s.player.z;
          if (Math.hypot(dx, dz) <= 60) {
            applyInput(s, "move", [0, 0]);
            applyInput(s, "sprout");
          } else {
            applyInput(s, "move", [dx, dz]);
            if (s.player.dashCooldown <= 0 && Math.hypot(dx, dz) > 85) applyInput(s, "dash");
          }
        } else {
          applyInput(s, "move", [0, 0]);
        }
        stepGame(s);
      }
      return { uprooted: s.towersUprooted, yanked: s.stakesYanked };
    };

    // Camper at upper lane loses the lower lane tower when lower breaks first!
    const campOnLower = runScenario("lower", "camp_upper");
    expect(campOnLower.uprooted).toBe(1);
    expect(campOnLower.yanked).toBe(0);

    // Active router saves EITHER lane when it breaks first!
    const routeUpper = runScenario("upper", "follow_alarm");
    const routeLower = runScenario("lower", "follow_alarm");
    expect(routeUpper.uprooted).toBe(0);
    expect(routeUpper.yanked).toBe(1);
    expect(routeLower.uprooted).toBe(0);
    expect(routeLower.yanked).toBe(1);
  });

  it("AT-13: Day 6 Master Pruner splits once into Twin Blades at <=50% HP and waits for Final Puffball Gale Bloom", () => {
    const s = createGame(1, 6);
    s.pendingSpawns = [];
    s.pendingStakes = [];
    s.pendingCloches = [];
    s.pendingRakes = [];

    // Spawn Phase 1 boss directly on center aisle
    s.pendingSpawns = [{ at: 0.01, kind: "pruner", pathIndex: 1, speedMult: 1 }];
    stepGame(s);
    expect(s.enemies.length).toBe(1);
    const boss = s.enemies[0];
    expect(boss.kind).toBe("pruner");
    expect(boss.maxHp).toBe(PRUNER_BASE_HP);
    expect(s.bossPhase2).toBe(false);

    // Drop boss HP to <= 50% via Snap-Pod hit -> triggers Phase 2 Twin Blades split ONCE!
    const a2 = s.plots.find((p) => p.id === "a2")!;
    s.player.x = a2.x;
    s.player.z = a2.z;
    s.sap = 100;
    expect(plantTower(s, "pod")).toBe(true);
    boss.x = a2.x;
    boss.z = 345;
    boss.hp = Math.ceil(PRUNER_BASE_HP * 0.5) + 10;
    advanceSeconds(s, 0.6);

    expect(s.bossPhase2).toBe(true);
    expect(s.enemies.length).toBe(2);
    expect(s.enemies.every((e) => e.kind === "pruner_blade")).toBe(true);
    expect(s.enemies.every((e) => e.maxHp === PRUNER_BLADE_BASE_HP)).toBe(true);
    expect(new Set(s.enemies.map((e) => e.pathIndex))).toEqual(new Set([0, 2]));

    // Defeat both blades -> does NOT end abruptly; charges Gale to 100% and sets finaleBloomReady!
    s.enemies[0].hp = 0;
    s.enemies[1].hp = 0;
    stepGame(s);
    expect(s.enemies.length).toBe(0);
    expect(s.over).toBe(false);
    expect(s.won).toBe(false);
    expect(s.finaleBloomReady).toBe(true);
    expect(s.player.galeCharge).toBe(100);
    expect(s.advice).toContain("final Puffball Gale");

    // Pressing Gale blooms the greenhouse and wins!
    expect(triggerGale(s)).toBe(true);
    expect(s.over).toBe(true);
    expect(s.won).toBe(true);
    expect(s.finaleBloomReady).toBe(false);
    expect(s.turfUnlocked).toBe(true);
    expect(getPublicState(s).bossPhase2).toBe(true);
  });

  it("clears cloche.crackProgress on dash, shear snip, and stake-priority preemption", () => {
    const setupClocheHold = () => {
      const s = createGame(1, 4);
      s.pendingSpawns = [];
      s.pendingStakes = [];
      s.pendingCloches = [];
      const u2 = s.plots.find((p) => p.id === "u2")!;
      s.player.x = u2.x;
      s.player.z = u2.z;
      plantTower(s, "thistle");
      const cloche = { id: 500, plotId: u2.id, x: u2.x, z: u2.z, crackProgress: 0, maxCrack: CLOCHE_CRACK_DURATION };
      s.cloches.push(cloche);
      u2.cloched = true;
      s.towers[0].cloched = true;
      s.enemies.push(makeShear(599, 130, 465, 0, 5000, 0));
      expect(yankOrSprout(s)).toBe(true);
      advanceSeconds(s, 0.2);
      expect(cloche.crackProgress).toBeGreaterThan(0);
      expect(s.over).toBe(false);
      return { s, cloche, u2 };
    };

    // Cancel via Seed-Dash
    const dashCase = setupClocheHold();
    expect(dashPlayer(dashCase.s)).toBe(true);
    expect(dashCase.cloche.crackProgress).toBe(0);
    expect(dashCase.s.player.crackClocheId).toBeNull();
    expect(dashCase.s.player.crackProgress).toBe(0);

    // Cancel via Brass Shear snip
    const snipCase = setupClocheHold();
    snipCase.s.enemies.push(makeShear(501, snipCase.u2.x - 10, snipCase.u2.z, 0.2, 84, 0));
    stepGame(snipCase.s);
    expect(snipCase.s.timesSnipped).toBe(1);
    expect(snipCase.cloche.crackProgress).toBe(0);
    expect(snipCase.s.player.crackClocheId).toBeNull();
    expect(snipCase.s.player.crackProgress).toBe(0);

    // Cancel via stake-priority preemption in yankOrSprout()
    const stakeCase = setupClocheHold();
    stakeCase.s.stakes.push({
      id: 502,
      plotId: stakeCase.u2.id,
      x: stakeCase.u2.x,
      z: stakeCase.u2.z,
      timeLeft: 4.0,
      maxTime: 4.0,
    });
    expect(yankOrSprout(stakeCase.s)).toBe(true);
    expect(stakeCase.s.player.yankStakeId).toBe(502);
    expect(stakeCase.cloche.crackProgress).toBe(0);
    expect(stakeCase.s.player.crackClocheId).toBeNull();
    expect(stakeCase.s.player.crackProgress).toBe(0);
  });

  it("refuses upgrading a bed that has an active Trowel Stake", () => {
    const s = createGame(1, 3);
    s.pendingSpawns = [];
    s.pendingStakes = [];
    const u1 = s.plots.find((p) => p.id === "u1")!;
    s.player.x = u1.x;
    s.player.z = u1.z;
    s.sap = 120;
    expect(plantTower(s, "thistle")).toBe(true);
    const tower = s.towers[0];
    s.stakes.push({ id: 610, plotId: u1.id, x: u1.x, z: u1.z, timeLeft: 3.5, maxTime: 4.5 });

    const sapBefore = s.sap;
    expect(upgradeTower(s)).toBe(false);
    expect(s.sap).toBe(sapBefore);
    expect(tower.tier).toBe(1);
    expect(s.upgradesUsed).toBe(0);
  });

  it("shows Day 2 Snap-Pod roller advice and Day 3 Upgrade advice when conditions hold", () => {
    // Day 2: Copper Roller active, no pod tower, sap >= POD_COST
    const d2 = createGame(1, 2);
    d2.pendingSpawns = [];
    d2.pendingStakes = [];
    d2.sap = POD_COST;
    d2.enemies.push({
      id: 710,
      kind: "roller",
      lane: "left-gate",
      x: 240,
      z: 355,
      hp: ROLLER_BASE_HP,
      maxHp: ROLLER_BASE_HP,
      speed: 0,
      waypointIndex: 1,
      pathIndex: 0,
      progress: 0.1,
      jamTimer: 0,
      slowTimer: 0,
      armor: ROLLER_ARMOR,
      rootDamage: 2,
      sapReward: 20,
    });
    stepGame(d2);
    expect(d2.advice).toBe("Copper Roller! Plant Snap-Pod [3] (45 sap) to pierce armor.");

    // Day 3: all unlocked plots filled, Tier-1 non-cloched non-staked bed exists, sap >= UPGRADE_COST
    const d3 = createGame(1, 3);
    d3.pendingSpawns = [];
    d3.pendingStakes = [];
    for (const plot of d3.plots) {
      if (!plot.unlocked) continue;
      d3.sap = 100;
      d3.player.x = plot.x;
      d3.player.z = plot.z;
      expect(plantTower(d3, "thistle")).toBe(true);
    }
    d3.sap = UPGRADE_COST;
    d3.enemies.push(makeShear(711, 130, 465, 0, 5000, 0));
    stepGame(d3);
    expect(d3.advice).toBe("Upgrade a Tier-1 bed [U] (40 sap) to hold twin lanes!");
  });
});

function p3Id(id: string): boolean {
  return id === "p3";
}
