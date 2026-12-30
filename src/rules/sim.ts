import { getBox } from "../data/boxes";
import { nextInt, nextRange, createRng } from "./rng";
import {
  FIXED_DT,
  SOIL_X_MAX,
  SOIL_X_MIN,
  SOIL_Y_MAX,
  SOIL_Y_MIN,
  WORLD_H,
  WORLD_W,
  type BriarRunner,
  type CreateGameOptions,
  type DifficultyMode,
  type Enemy,
  type EnemyKind,
  type GameState,
  type RootTraitId,
  type ShotPreview,
  type SoilPlot,
  type TargetMode,
  type Tower,
  type Vec2,
} from "./types";

// Economy & Combat Constants (DESIGN.md)
export const MAX_SAP = 200;
export const PASSIVE_SAP_RATE = 1.2;
export const TURF_SAP_BONUS = 0.35;
export const MAX_TURF_SAP_BONUS = 1.4;

export const THISTLE_COST = 30;
export const THISTLE_RANGE = 195;
export const THISTLE_COOLDOWN = 0.72;
export const THISTLE_DAMAGE = 20;
export const THISTLE_T2_DAMAGE = 14;
export const THISTLE_T2_COOLDOWN = 0.62;

export const SAP_SNARE_COST = 25;
export const SAP_RANGE = 175;
export const SAP_COOLDOWN = 1.05;
export const SAP_DAMAGE = 8;
export const SAP_T2_DAMAGE = 12;
export const SAP_SLOW_FACTOR = 0.42;
export const SAP_SLOW_DURATION = 2.2;
export const SAP_T2_SLOW_DURATION = 3.0;
export const SAP_SPLASH_RADIUS = 44;
export const SAP_T2_SPLASH_RADIUS = 58;

export const POD_COST = 45;
export const POD_RANGE = 225;
export const POD_COOLDOWN = 1.65;
export const POD_DAMAGE = 42;
export const POD_T2_DAMAGE = 58;
export const POD_T2_SPLASH_RADIUS = 55;
export const POD_T2_SPLASH_DAMAGE = 16;
export const POD_PROJ_SPEED = 620;

export const BRAMBLE_COST = 40;
export const BRAMBLE_RANGE = 230;
export const BRAMBLE_COOLDOWN = 1.15;
export const BRAMBLE_DAMAGE = 18;
export const BRAMBLE_T2_DAMAGE = 26;
export const BRAMBLE_T2_SLOW_DURATION = 1.5;
export const BRAMBLE_LINE_HALF_WIDTH = 26;
export const BRAMBLE_ANCHOR_RADIUS = 155;

export const UPGRADE_COST = 40;

export const NETTLE_RANGE = 145;
export const NETTLE_COOLDOWN = 0.6;
export const NETTLE_DAMAGE = 10;
export const NETTLE_TTL = 8.5;

export const RUNNER_COST = 12;
export const COPPER_PROOF_RUNNER_COST_PENALTY = 3;
export const RUNNER_RADIUS = 62;
export const DASH_RUNNER_RADIUS = 74;
export const RUNNER_TTL = 10.0;
export const WINDBORNE_RUNNER_TTL_PENALTY = 2.0;
export const RUNNER_SLOW_FACTOR = 0.42;
export const RESIN_BRIAR_SLOW_FACTOR = 0.55;
export const RUNNER_BOOST_RADIUS = 145;
export const RUNNER_BOOST_MULT = 1.2;
export const RUNNER_OVERLAP_DIST = 28;
export const SPROUT_COOLDOWN = 3.2;

export const DASH_DURATION = 0.22;
export const DASH_SPEED_MULT = 2.3;
export const DASH_COOLDOWN = 1.8;

export const PLOT_INTERACT_DIST = 72;
export const RECLAIM_DIST = 72;
export const RECLAIM_REFUND_RATE = 0.75;
export const STAKE_YANK_DIST = 78;
export const STAKE_YANK_BREAK_DIST = 98;
export const STAKE_YANK_DURATION = 0.45;
export const CLOSE_CALL_WINDOW = 1.4;
export const ROAD_SPROUT_DIST = 68;

export const SAFE_YANK_SAP = 8;
export const SAFE_YANK_GALE = 18;
export const CLOSE_CALL_SAP = 18;
export const CLOSE_CALL_GALE = 32;

export const CRATER_DURATION = 8.0;
export const TROWEL_SLAM_DIST = 52;
export const TROWEL_SLAM_GALE_PENALTY = 25;

export const SHEAR_BASE_HP = 84;
export const SHEAR_BASE_SPEED = 84;
export const SHEAR_SAP_REWARD = 8;
export const SHEAR_SNIP_DIST = 24;
export const SHEAR_KNOCKBACK = 45;
export const SHEAR_GALE_PENALTY = 18;
export const PLAYER_INVULN_DURATION = 0.8;

export const ROLLER_BASE_HP = 135;
export const ROLLER_ARMOR = 8;
export const ROLLER_SPEED = 52;
export const ROLLER_ROOT_DAMAGE = 2;
export const ROLLER_SAP_REWARD = 20;
export const COPPER_STRIP_RADIUS = 52;
export const COPPER_STRIP_DIST = 68;
export const COPPER_STRIP_SAP_REWARD = 8;
export const COPPER_DROP_INTERVAL = 2.6;

export const SPRAYER_BASE_HP = 92;
export const SPRAYER_SPEED = 64;
export const SPRAYER_ROOT_DAMAGE = 1;
export const SPRAYER_SAP_REWARD = 16;
export const SPRAYER_INTERVAL = 2.8;
export const SPRAYER_RADIUS = 125;

export const CLOCHE_CRACK_DIST = 78;
export const CLOCHE_CRACK_BREAK_DIST = 98;
export const CLOCHE_CRACK_DURATION = 0.6;
export const CLOCHE_BLOCK_RADIUS = 28;
export const CLOCHE_CRACK_GALE = 18;
export const CLOCHE_SHATTER_RADIUS = 115;
export const CLOCHE_SHATTER_DAMAGE = 18;

export const WIND_DRAFT_EXTRA_REACH = 120;
export const WIND_DRAFT_ACTIVE_DURATION = 5.0;
export const WIND_DRAFT_CALM_DURATION = 2.5;
const WIND_DRAFT_AISLES = [195, 345, 495] as const;

export const RAKE_WARN_DURATION = 2.2;
export const RAKE_BAND_HALF_WIDTH = 64;
export const RAKE_SWEEP_SPEED = 1280;

export const PRUNER_BASE_HP = 340;
export const PRUNER_ARMOR = 8;
export const PRUNER_SPEED = 38;
export const PRUNER_ROOT_DAMAGE = 3;
export const PRUNER_SAP_REWARD = 40;
export const PRUNER_STAKE_INTERVAL = 7.0;
export const PRUNER_CLOCHE_INTERVAL = 9.5;

export const PRUNER_BLADE_BASE_HP = 160;
export const PRUNER_BLADE_ARMOR = 4;
export const PRUNER_BLADE_SPEED = 56;
export const PRUNER_BLADE_ROOT_DAMAGE = 2;
export const PRUNER_BLADE_SAP_REWARD = 30;

export const EASY_BONUS_ROOTS = 2;
export const EASY_STAKE_BONUS = 1.5;
export const EASY_ENEMY_HP_MULT = 0.85;
export const LOSS_ASSIST_SAP = 25;

export const GALE_RADIUS = 235;
export const GALE_JAM_DURATION = 2.8;
export const GALE_DAMAGE = 14;
export const BARBED_GUST_DAMAGE = 24;
export const BARBED_GUST_JAM_PENALTY = 0.5;
export const GALE_KILL_BONUS = 7;
export const GALE_RUNNER_BONUS = 14;

export const BUR_PROJ_SPEED = 540;
export const SAP_PROJ_SPEED = 420;
export const TURF_SLOW_KILLS_REQUIRED = 2;

const PLAYER_PAD = 16;
const PLAYER_X_MIN = SOIL_X_MIN + PLAYER_PAD;
const PLAYER_X_MAX = SOIL_X_MAX - PLAYER_PAD;
const PLAYER_Z_MIN = SOIL_Y_MIN + PLAYER_PAD;
const PLAYER_Z_MAX = SOIL_Y_MAX - PLAYER_PAD;

export function hasTrait(state: Pick<GameState, "traits">, trait: RootTraitId): boolean {
  return state.traits.includes(trait);
}

export function getRunnerCost(state: Pick<GameState, "traits">): number {
  return RUNNER_COST + (hasTrait(state, "copper_proof") ? COPPER_PROOF_RUNNER_COST_PENALTY : 0);
}

export function getRunnerTtl(state: Pick<GameState, "traits">): number {
  return RUNNER_TTL - (hasTrait(state, "windborne") ? WINDBORNE_RUNNER_TTL_PENALTY : 0);
}

export function maxRunnersForLevel(level: number): number {
  return level >= 4 && level < 10 ? 3 : 2;
}

export function maxNettlesForLevel(level: number): number {
  return level >= 5 && level < 10 ? 4 : 2;
}

function maxNettlesForState(state: GameState): number {
  if (state.windDraft.active) return 4;
  if (state.windDraftEnabled) return 2;
  return maxNettlesForLevel(state.level);
}

export function getUnlockedPlantsForLevel(level: number): string[] {
  if (level >= 4 && level < 10) return ["thistle", "sap", "pod", "bramble", "upgrade"];
  if (level === 3) return ["thistle", "sap", "pod", "upgrade"];
  if (level === 2) return ["thistle", "sap", "pod"];
  return ["thistle", "sap"];
}

export function dist(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

export function pointToSegmentDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 0.0001) return dist(px, pz, ax, az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return dist(px, pz, ax + t * vx, az + t * vz);
}

function projectOntoSegment(px: number, pz: number, ax: number, az: number, dirX: number, dirZ: number): { along: number; perp: number } {
  const rx = px - ax;
  const rz = pz - az;
  const along = rx * dirX + rz * dirZ;
  const perp = Math.abs(rx * -dirZ + rz * dirX);
  return { along, perp };
}

export function distanceToPath(points: Vec2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const d = pointToSegmentDist(x, z, points[i].x, points[i].z, points[i + 1].x, points[i + 1].z);
    if (d < best) best = d;
  }
  return best;
}

export function distanceToRoad(state: GameState, x: number, z: number): number {
  let best = Infinity;
  for (const path of state.paths) {
    const d = distanceToPath(path.points, x, z);
    if (d < best) best = d;
  }
  return best;
}

function pathTotalLength(points: Vec2[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += dist(points[i].x, points[i].z, points[i + 1].x, points[i + 1].z);
  }
  return total || 1;
}

function clampPlayer(x: number, z: number): Vec2 {
  return {
    x: Math.max(PLAYER_X_MIN, Math.min(PLAYER_X_MAX, x)),
    z: Math.max(PLAYER_Z_MIN, Math.min(PLAYER_Z_MAX, z)),
  };
}

function emitEvent(state: GameState, type: GameState["events"][number]["type"], x?: number, z?: number): void {
  state.events.push({ type, x, z });
}

function addGale(state: GameState, amount: number): void {
  const adjusted = amount > 0 && hasTrait(state, "windborne") ? amount * 1.25 : amount;
  state.player.galeCharge = Math.max(0, Math.min(state.player.galeMax, state.player.galeCharge + adjusted));
}

function knockbackPlayerFrom(state: GameState, fromX: number, fromZ: number, pushDist: number): void {
  let dx = state.player.x - fromX;
  let dz = state.player.z - fromZ;
  let d = Math.hypot(dx, dz);
  if (d < 0.001) {
    dx = -1;
    dz = 0;
    d = 1;
  }
  const clamped = clampPlayer(state.player.x + (dx / d) * pushDist, state.player.z + (dz / d) * pushDist);
  state.player.x = clamped.x;
  state.player.z = clamped.z;
}

function isEnemyInRunner(state: GameState, e: Enemy): boolean {
  for (const r of state.runners) {
    if (dist(e.x, e.z, r.x, r.z) <= r.radius) return true;
  }
  return false;
}

export function isRunnerAnchored(state: Pick<GameState, "towers">, runner: Pick<BriarRunner, "x" | "z">): boolean {
  return state.towers.some(
    (t) => t.kind === "bramble" && dist(runner.x, runner.z, t.x, t.z) <= BRAMBLE_ANCHOR_RADIUS,
  );
}

export function effectiveTowerRange(state: Pick<GameState, "puddles">, tower: Pick<Tower, "kind" | "x" | "z" | "range">): number {
  let range = tower.range;
  if (tower.kind === "sap" || tower.kind === "bramble") {
    for (const pud of state.puddles) {
      if (dist(tower.x, tower.z, pud.x, pud.z) <= pud.radius + 26) {
        range += pud.rangeBonus;
        break;
      }
    }
  }
  return range;
}

export function isInGaleReach(state: Pick<GameState, "player" | "windDraft">, tx: number, tz: number): boolean {
  const dx = tx - state.player.x;
  const dz = tz - state.player.z;
  const d = Math.hypot(dx, dz);
  if (d <= GALE_RADIUS) return true;
  if (state.windDraft.active && d <= GALE_RADIUS + WIND_DRAFT_EXTRA_REACH) {
    const dot = dx * state.windDraft.dirX + dz * state.windDraft.dirZ;
    return dot >= 0;
  }
  return false;
}

/** 65.03: Keep "still a valid target" separate from "which one is best". */
export function isValidTarget(tower: Pick<Tower, "x" | "z" | "range">, enemy: Pick<Enemy, "x" | "z" | "hp">): boolean {
  return enemy.hp > 0 && dist(tower.x, tower.z, enemy.x, enemy.z) <= tower.range;
}

export function pickBestTarget(tower: Tower, enemies: Enemy[], effectiveRange = tower.range): Enemy | null {
  const scoped = { x: tower.x, z: tower.z, range: effectiveRange };
  let best: Enemy | null = null;
  for (const e of enemies) {
    if (!isValidTarget(scoped, e)) continue;
    if (!best || e.progress > best.progress || (e.progress === best.progress && e.id < best.id)) {
      best = e;
    }
  }
  return best;
}

export function resolveTowerTarget(tower: Tower, enemies: Enemy[], effectiveRange = tower.range): Enemy | null {
  const scoped = { x: tower.x, z: tower.z, range: effectiveRange };
  if (tower.targetMode === "lock" && tower.targetId !== null) {
    const locked = enemies.find((e) => e.id === tower.targetId);
    if (locked && isValidTarget(scoped, locked)) return locked;
  }
  return pickBestTarget(tower, enemies, effectiveRange);
}

/**
 * 65.05: Simulate one standard Brass Shear walking along the nearest road path
 * and count the real shots a tower on `plotId` lands (including cooldown & flight time).
 */
export function estimatePlotShots(
  state: Pick<GameState, "paths" | "plots">,
  plotId: string,
  kind: "thistle" | "sap",
  protectedSeconds = 0,
): number {
  const plot = state.plots.find((p) => p.id === plotId);
  if (!plot || state.paths.length === 0) return 0;

  let path = state.paths[0];
  let bestD = Infinity;
  for (const candidate of state.paths) {
    const d = distanceToPath(candidate.points, plot.x, plot.z);
    if (d < bestD) {
      bestD = d;
      path = candidate;
    }
  }

  const pts = path.points;
  const range = kind === "thistle" ? THISTLE_RANGE : SAP_RANGE;
  const maxCooldown = kind === "thistle" ? THISTLE_COOLDOWN : SAP_COOLDOWN;
  const projSpeed = kind === "thistle" ? BUR_PROJ_SPEED : SAP_PROJ_SPEED;

  let ex = pts[0].x;
  let ez = pts[0].z;
  let wp = 1;
  let t = 0;
  let cooldown = 0;
  let landed = 0;
  const activeProjs: Array<{ x: number; z: number }> = [];

  for (let step = 0; step < 60 * 40 && wp < pts.length; step++) {
    t += FIXED_DT;
    let remaining = SHEAR_BASE_SPEED * FIXED_DT;
    while (remaining > 0 && wp < pts.length) {
      const target = pts[wp];
      const dx = target.x - ex;
      const dz = target.z - ez;
      const segDist = Math.hypot(dx, dz);
      if (segDist <= remaining) {
        ex = target.x;
        ez = target.z;
        remaining -= segDist;
        wp++;
      } else {
        ex += (dx / segDist) * remaining;
        ez += (dz / segDist) * remaining;
        remaining = 0;
      }
    }

    if (cooldown > 0) cooldown = Math.max(0, cooldown - FIXED_DT);
    if (t >= protectedSeconds && wp < pts.length && dist(plot.x, plot.z, ex, ez) <= range && cooldown <= 0) {
      cooldown = maxCooldown;
      activeProjs.push({ x: plot.x, z: plot.z });
    }

    for (let i = activeProjs.length - 1; i >= 0; i--) {
      const p = activeProjs[i];
      const dx = ex - p.x;
      const dz = ez - p.z;
      const d = Math.hypot(dx, dz);
      const stepDist = projSpeed * FIXED_DT;
      if (d <= stepDist + 14) {
        landed++;
        activeProjs.splice(i, 1);
      } else {
        p.x += (dx / d) * stepDist;
        p.z += (dz / d) * stepDist;
      }
    }
  }
  return landed;
}

function computeShotsByPlot(state: Pick<GameState, "paths" | "plots">): Record<string, ShotPreview> {
  const out: Record<string, ShotPreview> = {};
  for (const plot of state.plots) {
    out[plot.id] = {
      thistle: estimatePlotShots(state, plot.id, "thistle"),
      sap: estimatePlotShots(state, plot.id, "sap"),
    };
  }
  return out;
}

export function createGame(seed = 1, level = 1, opts?: CreateGameOptions): GameState {
  const box = getBox(level);
  const rng = createRng(seed * 9973 + box.level * 131);

  const difficulty: DifficultyMode = opts?.difficulty === "easy" ? "easy" : "normal";
  const lossAssist = opts?.lossAssist === true;
  const carriedTurf = Math.max(0, Math.min(4, Math.floor(opts?.carriedTurf ?? 0)));
  const traits: RootTraitId[] = Array.isArray(opts?.traits) ? opts.traits.slice() : [];

  const pendingSpawns: Array<{ at: number; kind: EnemyKind; pathIndex: number; speedMult: number }> = [];
  for (const wave of box.waves) {
    const waveOffset = nextRange(rng, -0.55, 0.55);
    const gapMult = nextRange(rng, 0.82, 1.18);
    const waveSpeedBase = nextRange(rng, 0.9, 1.12);
    for (let i = 0; i < wave.count; i++) {
      const jitter = nextRange(rng, -0.22, 0.22);
      const at = Math.max(0.5, wave.at + waveOffset + i * wave.gap * gapMult + jitter);
      const speedMult = waveSpeedBase * nextRange(rng, 0.94, 1.06);
      pendingSpawns.push({ at, kind: wave.kind, pathIndex: wave.pathIndex, speedMult });
    }
  }
  pendingSpawns.sort((a, b) => a.at - b.at);

  const easyStakeBonus = difficulty === "easy" ? EASY_STAKE_BONUS : 0;
  const pendingStakes = box.stakes
    .map((s) => ({
      at: Math.max(2.0, s.at + nextRange(rng, -1.1, 1.1)),
      duration: s.duration + easyStakeBonus,
      lane: s.lane,
      plotId: s.plotId,
    }))
    .sort((a, b) => a.at - b.at);

  const pendingCloches = (box.cloches ?? [])
    .map((c) => ({ at: c.at, plotId: c.plotId }))
    .sort((a, b) => a.at - b.at);

  const pendingRakes = (box.rakes ?? [])
    .map((r) => ({ at: r.at, aisleZ: r.aisleZ, warnDuration: r.warnDuration ?? RAKE_WARN_DURATION }))
    .sort((a, b) => a.at - b.at);

  let preUnlocked = 0;
  const plots: SoilPlot[] = box.plots.map((p) => {
    const isClaimable = Boolean(p.claimable);
    let unlocked = !isClaimable;
    if (isClaimable && preUnlocked < carriedTurf) {
      unlocked = true;
      preUnlocked++;
    }
    return {
      id: p.id,
      x: p.x,
      z: p.z,
      lane: p.lane,
      towerId: null,
      claimable: isClaimable,
      unlocked,
      craterTimer: 0,
      cloched: false,
    };
  });

  const paths = box.paths.map((p) => ({
    lane: p.lane,
    points: p.points.map((pt) => ({ ...pt })),
  }));

  const bonusRoots =
    (difficulty === "easy" ? EASY_BONUS_ROOTS : 0) + (traits.includes("deep_taproot") ? 1 : 0);
  const startRoots = box.startingRoots + bonusRoots;
  const startSap = box.startingSap + (lossAssist ? LOSS_ASSIST_SAP : 0);
  const playerSpeed = traits.includes("deep_taproot") ? 310 * 0.92 : 310;
  const windDraftEnabled = Boolean(box.windDraftEnabled);

  const state: GameState = {
    level: box.level,
    boxId: box.id,
    boxName: box.name,
    chalkboardNote: box.chalkboardNote ?? "",
    introLine: box.introLine ?? "",
    outroLine: box.outroLine ?? "",
    playableBounds: box.playableBounds
      ? { ...box.playableBounds }
      : { xMin: 150, xMax: 1130, yMin: 145, yMax: 565 },
    unlockedPlants: box.unlockedPlants ? box.unlockedPlants.slice() : getUnlockedPlantsForLevel(box.level),
    difficulty,
    lossAssist,
    carriedTurf,
    traits,
    seed,
    rng,
    step: 0,
    time: 0,
    sap: startSap,
    roots: startRoots,
    maxRoots: startRoots,
    over: false,
    won: false,
    killedBy: null,
    breachLane: "none",
    advice: "Plant a Bur Thistle [1] on a soil bed",
    lastYankLabel: "",
    player: {
      x: box.playerStart.x,
      z: box.playerStart.z,
      vx: 0,
      vz: 0,
      speed: playerSpeed,
      facingX: -1,
      facingZ: 0,
      galeCharge: box.startingGale ?? 0,
      galeMax: 100,
      sproutCooldown: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: -1,
      dashDirZ: 0,
      invulnTimer: 0,
      yankStakeId: null,
      yankProgress: 0,
      crackClocheId: null,
      crackProgress: 0,
      yankFlash: 0,
      galeFlash: 0,
      snipFlash: 0,
    },
    moveInput: { x: 0, z: 0 },
    paths,
    plots,
    goal: { ...box.goal },
    towers: [],
    runners: [],
    copperStrips: [],
    cloches: [],
    puddles: (box.puddles ?? []).map((p) => ({ ...p })),
    windDraft: windDraftEnabled
      ? {
          active: true,
          aisleZ: WIND_DRAFT_AISLES[1],
          dirX: 1,
          dirZ: 0,
          phaseTimer: WIND_DRAFT_ACTIVE_DURATION,
          duration: WIND_DRAFT_ACTIVE_DURATION,
          cycle: 0,
        }
      : {
          active: false,
          aisleZ: 345,
          dirX: 1,
          dirZ: 0,
          phaseTimer: 0,
          duration: 0,
          cycle: 0,
        },
    rakes: [],
    enemies: [],
    stakes: [],
    projectiles: [],
    pendingSpawns,
    pendingStakes,
    pendingCloches,
    pendingRakes,
    windDraftEnabled,
    hasFinaleBloom: Boolean(box.hasFinaleBloom),
    finaleBloomReady: false,
    bossPhase2: false,
    totalEnemies: pendingSpawns.length,
    defeatedEnemies: 0,
    turfSlowKills: 0,
    turfUnlocked: preUnlocked > 0,
    stakesYanked: 0,
    closeCallYanks: 0,
    trowelImpacts: 0,
    towersUprooted: 0,
    timesSnipped: 0,
    galesUsed: 0,
    runnersSprouted: 0,
    runnersBurned: 0,
    copperStripped: 0,
    clochesCracked: 0,
    clochesShattered: 0,
    sudsCleansed: 0,
    upgradesUsed: 0,
    rakesSwept: 0,
    runnersAnchoredSaved: 0,
    reclaimsUsed: 0,
    shotsByPlot: computeShotsByPlot({ paths, plots }),
    events: [],
    nextEntityId: 1,
  };

  updateAdvice(state);
  return state;
}

function nearestEmptyPlot(state: GameState, maxDist: number): SoilPlot | null {
  let best: SoilPlot | null = null;
  let bestD = maxDist;
  for (const plot of state.plots) {
    if (!plot.unlocked || plot.towerId !== null || plot.craterTimer > 0) continue;
    const d = dist(state.player.x, state.player.z, plot.x, plot.z);
    if (d <= bestD) {
      bestD = d;
      best = plot;
    }
  }
  return best;
}

function nearestOccupiedPlot(state: GameState, maxDist: number): SoilPlot | null {
  let best: SoilPlot | null = null;
  let bestD = maxDist;
  for (const plot of state.plots) {
    if (plot.towerId === null) continue;
    const d = dist(state.player.x, state.player.z, plot.x, plot.z);
    if (d <= bestD) {
      bestD = d;
      best = plot;
    }
  }
  return best;
}

export function plantTower(state: GameState, kind: "thistle" | "sap" | "pod" | "bramble"): boolean {
  if (state.over) return false;
  if (kind === "pod" && state.level < 2) return false;
  if (kind === "bramble" && state.level < 4) return false;

  const cost =
    kind === "thistle"
      ? THISTLE_COST
      : kind === "sap"
        ? SAP_SNARE_COST
        : kind === "pod"
          ? POD_COST
          : BRAMBLE_COST;
  if (state.sap < cost) return false;

  const plot = nearestEmptyPlot(state, PLOT_INTERACT_DIST);
  if (!plot) return false;

  const id = state.nextEntityId++;
  let tower: Tower;
  if (kind === "thistle") {
    tower = {
      id,
      kind: "thistle",
      plotId: plot.id,
      x: plot.x,
      z: plot.z,
      range: THISTLE_RANGE,
      cooldown: 0.12,
      maxCooldown: THISTLE_COOLDOWN,
      damage: THISTLE_DAMAGE,
      cost: THISTLE_COST,
      slowAmount: 0,
      ttl: null,
      targetId: null,
      targetMode: "first",
      tier: 1,
      cloched: false,
    };
  } else if (kind === "sap") {
    tower = {
      id,
      kind: "sap",
      plotId: plot.id,
      x: plot.x,
      z: plot.z,
      range: SAP_RANGE,
      cooldown: 0.12,
      maxCooldown: SAP_COOLDOWN,
      damage: SAP_DAMAGE,
      cost: SAP_SNARE_COST,
      slowAmount: SAP_SLOW_FACTOR,
      ttl: null,
      targetId: null,
      targetMode: "first",
      tier: 1,
      cloched: false,
      splashRadius: SAP_SPLASH_RADIUS,
    };
  } else if (kind === "pod") {
    tower = {
      id,
      kind: "pod",
      plotId: plot.id,
      x: plot.x,
      z: plot.z,
      range: POD_RANGE,
      cooldown: 0.18,
      maxCooldown: POD_COOLDOWN,
      damage: POD_DAMAGE,
      cost: POD_COST,
      slowAmount: 0,
      ttl: null,
      targetId: null,
      targetMode: "first",
      tier: 1,
      cloched: false,
    };
  } else {
    tower = {
      id,
      kind: "bramble",
      plotId: plot.id,
      x: plot.x,
      z: plot.z,
      range: BRAMBLE_RANGE,
      cooldown: 0.16,
      maxCooldown: BRAMBLE_COOLDOWN,
      damage: BRAMBLE_DAMAGE,
      cost: BRAMBLE_COST,
      slowAmount: 0,
      ttl: null,
      targetId: null,
      targetMode: "first",
      tier: 1,
      cloched: false,
    };
  }

  state.sap -= cost;
  plot.towerId = id;
  state.towers.push(tower);
  emitEvent(state, "plant", plot.x, plot.z);
  return true;
}

export function upgradeTower(state: GameState): boolean {
  if (state.over) return false;
  if (state.level < 3) return false;
  if (state.sap < UPGRADE_COST) return false;

  let bestTower: Tower | null = null;
  let bestD = PLOT_INTERACT_DIST;
  for (const t of state.towers) {
    if (t.kind === "nettle" || (t.tier ?? 1) >= 2 || t.cloched) continue;
    if (t.plotId !== null && state.stakes.some((s) => s.plotId === t.plotId)) continue;
    const d = dist(state.player.x, state.player.z, t.x, t.z);
    if (d <= bestD) {
      bestD = d;
      bestTower = t;
    }
  }
  if (!bestTower) return false;

  state.sap -= UPGRADE_COST;
  bestTower.tier = 2;
  bestTower.cost += UPGRADE_COST;
  if (bestTower.kind === "thistle") {
    bestTower.damage = THISTLE_T2_DAMAGE;
    bestTower.maxCooldown = THISTLE_T2_COOLDOWN;
  } else if (bestTower.kind === "sap") {
    bestTower.damage = SAP_T2_DAMAGE;
    bestTower.splashRadius = SAP_T2_SPLASH_RADIUS;
  } else if (bestTower.kind === "pod") {
    bestTower.damage = POD_T2_DAMAGE;
    bestTower.splashRadius = POD_T2_SPLASH_RADIUS;
  } else if (bestTower.kind === "bramble") {
    bestTower.damage = BRAMBLE_T2_DAMAGE;
  }
  state.upgradesUsed++;
  emitEvent(state, "plant", bestTower.x, bestTower.z);
  return true;
}

export function reclaimTower(state: GameState): boolean {
  if (state.over) return false;
  const plot = nearestOccupiedPlot(state, RECLAIM_DIST);
  if (!plot || plot.towerId === null) return false;
  if (plot.cloched) return false;
  if (state.stakes.some((s) => s.plotId === plot.id)) return false;

  const tower = state.towers.find((t) => t.id === plot.towerId);
  if (!tower) return false;

  const noEnemiesSpawned =
    state.enemies.length === 0 &&
    state.defeatedEnemies === 0 &&
    state.roots === state.maxRoots &&
    state.pendingSpawns.length === state.totalEnemies;
  const refundRate = state.time < 1.2 && noEnemiesSpawned ? 1 : RECLAIM_REFUND_RATE;
  const refund = Math.floor(tower.cost * refundRate);
  state.sap = Math.min(MAX_SAP, state.sap + refund);
  state.towers = state.towers.filter((t) => t.id !== tower.id);
  plot.towerId = null;
  state.reclaimsUsed++;
  emitEvent(state, "reclaim", plot.x, plot.z);
  return true;
}

export function setTowerTargetMode(state: GameState, towerId?: number, mode?: TargetMode): boolean {
  if (state.over) return false;
  let tower: Tower | undefined;
  if (typeof towerId === "number" && Number.isFinite(towerId)) {
    tower = state.towers.find((t) => t.id === towerId);
  } else {
    const plot = nearestOccupiedPlot(state, RECLAIM_DIST);
    if (plot && plot.towerId !== null) {
      tower = state.towers.find((t) => t.id === plot.towerId);
    }
  }
  if (!tower) return false;
  tower.targetMode = mode ?? (tower.targetMode === "first" ? "lock" : "first");
  return true;
}

function isBlockedByCopperStrip(state: Pick<GameState, "copperStrips">, x: number, z: number): boolean {
  return state.copperStrips.some((strip) => dist(x, z, strip.x, strip.z) <= strip.radius);
}

function addCopperStrip(state: GameState, x: number, z: number): void {
  if (state.copperStrips.some((s) => dist(x, z, s.x, s.z) < 65)) return;
  if (state.copperStrips.length >= 8) {
    state.copperStrips.shift();
  }
  state.copperStrips.push({
    id: state.nextEntityId++,
    x,
    z,
    radius: COPPER_STRIP_RADIUS,
  });
}

function tryStripCopper(state: GameState): boolean {
  let closestIdx = -1;
  let closestD = COPPER_STRIP_DIST;
  for (let i = 0; i < state.copperStrips.length; i++) {
    const strip = state.copperStrips[i];
    const d = dist(state.player.x, state.player.z, strip.x, strip.z);
    if (d <= closestD) {
      closestD = d;
      closestIdx = i;
    }
  }
  if (closestIdx < 0) return false;
  const [strip] = state.copperStrips.splice(closestIdx, 1);
  state.sap = Math.min(MAX_SAP, state.sap + COPPER_STRIP_SAP_REWARD);
  state.copperStripped++;
  emitEvent(state, "reclaim", strip.x, strip.z);
  return true;
}

function tryDropRunner(state: GameState, maxDistFromRoad: number): boolean {
  const runnerCost = getRunnerCost(state);
  if (state.player.sproutCooldown > 0 || state.sap < runnerCost) return false;
  if (distanceToRoad(state, state.player.x, state.player.z) > maxDistFromRoad) return false;
  if (isBlockedByCopperStrip(state, state.player.x, state.player.z)) return false;

  for (const r of state.runners) {
    if (dist(state.player.x, state.player.z, r.x, r.z) < RUNNER_OVERLAP_DIST) return false;
  }

  const maxRunners = maxRunnersForLevel(state.level);
  while (state.runners.length >= maxRunners) {
    state.runners.shift();
  }

  const ttl = getRunnerTtl(state);
  state.sap -= runnerCost;
  state.player.sproutCooldown = SPROUT_COOLDOWN;
  state.runnersSprouted++;
  const empoweredByDash = state.player.dashTimer > 0 || state.player.dashCooldown >= DASH_COOLDOWN - 0.35;
  const runner: BriarRunner = {
    id: state.nextEntityId++,
    x: state.player.x,
    z: state.player.z,
    radius: empoweredByDash ? DASH_RUNNER_RADIUS : RUNNER_RADIUS,
    ttl,
    maxTtl: ttl,
    slowFactor: RUNNER_SLOW_FACTOR,
    galeGranted: false,
    copperShield: hasTrait(state, "copper_proof"),
    anchored: isRunnerAnchored(state, state.player),
    shieldBrokenByIds: [],
  };
  state.runners.push(runner);
  emitEvent(state, "runner", runner.x, runner.z);
  return true;
}

function clearActiveClocheHold(state: GameState): void {
  if (state.player.crackClocheId != null) {
    const cloche = state.cloches.find((c) => c.id === state.player.crackClocheId);
    if (cloche) cloche.crackProgress = 0;
    state.player.crackClocheId = null;
    state.player.crackProgress = 0;
  }
}

function cancelActiveHolds(state: GameState): void {
  if (state.player.yankStakeId !== null) {
    state.player.yankStakeId = null;
    state.player.yankProgress = 0;
    emitEvent(state, "yank_cancel", state.player.x, state.player.z);
  }
  clearActiveClocheHold(state);
}

export function dashPlayer(state: GameState): boolean {
  if (state.over) return false;
  if (state.player.dashCooldown > 0 || state.player.dashTimer > 0) return false;

  const mag = Math.hypot(state.moveInput.x, state.moveInput.z);
  const dx = mag > 0.05 ? state.moveInput.x / mag : state.player.facingX;
  const dz = mag > 0.05 ? state.moveInput.z / mag : state.player.facingZ;
  const norm = Math.hypot(dx, dz) || 1;

  state.player.dashDirX = dx / norm;
  state.player.dashDirZ = dz / norm;
  state.player.facingX = state.player.dashDirX;
  state.player.facingZ = state.player.dashDirZ;
  state.player.dashTimer = DASH_DURATION;
  state.player.dashCooldown = DASH_COOLDOWN;
  cancelActiveHolds(state);
  emitEvent(state, "dash", state.player.x, state.player.z);
  return true;
}

export function yankOrSprout(state: GameState): boolean {
  if (state.over) return false;

  // Priority 1: Stake Yank (<= 78px)
  let closestStakeId: number | null = null;
  let closestStakeDist = STAKE_YANK_DIST;
  for (const s of state.stakes) {
    const d = dist(state.player.x, state.player.z, s.x, s.z);
    if (d <= closestStakeDist) {
      closestStakeDist = d;
      closestStakeId = s.id;
    }
  }
  if (closestStakeId !== null) {
    clearActiveClocheHold(state);
    if (state.player.yankStakeId !== closestStakeId) {
      state.player.yankStakeId = closestStakeId;
      state.player.yankProgress = 0;
      emitEvent(state, "yank_start", state.player.x, state.player.z);
    }
    return true;
  }

  // Priority 2: Cloche Crack (<= 78px, 0.6s hold)
  let closestClocheId: number | null = null;
  let closestClocheDist = CLOCHE_CRACK_DIST;
  for (const c of state.cloches) {
    const d = dist(state.player.x, state.player.z, c.x, c.z);
    if (d <= closestClocheDist) {
      closestClocheDist = d;
      closestClocheId = c.id;
    }
  }
  if (closestClocheId !== null) {
    if (state.player.crackClocheId !== closestClocheId) {
      state.player.crackClocheId = closestClocheId;
      state.player.crackProgress = 0;
      emitEvent(state, "yank_start", state.player.x, state.player.z);
    }
    return true;
  }

  // Priority 3: Strip Copper Tape (<= 68px, instant, +8 sap)
  if (tryStripCopper(state)) {
    return true;
  }

  // Priority 4: Sprout Briar Runner on gravel road (<= 68px)
  return tryDropRunner(state, ROAD_SPROUT_DIST);
}

function unClochePlot(state: GameState, plotId: string): void {
  const plot = state.plots.find((p) => p.id === plotId);
  if (plot) {
    plot.cloched = false;
    if (plot.towerId !== null) {
      const tower = state.towers.find((t) => t.id === plot.towerId);
      if (tower) tower.cloched = false;
    }
  }
}

function killEnemy(state: GameState, enemy: Enemy, slowedByRunnerAtDeath: boolean): void {
  const idx = state.enemies.indexOf(enemy);
  if (idx < 0) return;
  state.enemies.splice(idx, 1);
  state.defeatedEnemies++;
  state.sap = Math.min(MAX_SAP, state.sap + enemy.sapReward);
  addGale(state, GALE_KILL_BONUS);
  emitEvent(state, "kill", enemy.x, enemy.z);

  if (slowedByRunnerAtDeath) {
    state.turfSlowKills++;
    if (!state.turfUnlocked && state.turfSlowKills >= TURF_SLOW_KILLS_REQUIRED) {
      let unlockedAny = false;
      for (const plot of state.plots) {
        if (plot.claimable && !plot.unlocked) {
          plot.unlocked = true;
          unlockedAny = true;
        }
      }
      if (unlockedAny) {
        state.turfUnlocked = true;
        emitEvent(state, "turf_unlock");
      }
    }
  }
}

function triggerBossPhase2(state: GameState, boss: Enemy): void {
  if (state.bossPhase2) return;
  const idx = state.enemies.indexOf(boss);
  if (idx < 0) return;
  state.bossPhase2 = true;
  state.enemies.splice(idx, 1);

  const hpMult = state.difficulty === "easy" ? EASY_ENEMY_HP_MULT : 1;
  const bladeHp = Math.round(PRUNER_BLADE_BASE_HP * hpMult);
  const topPathIndex = 0;
  const botPathIndex = Math.min(2, state.paths.length - 1);
  const clampedX = Math.max(SOIL_X_MIN + 20, Math.min(920, boss.x));

  for (const pathIndex of [topPathIndex, botPathIndex]) {
    const path = state.paths[pathIndex] ?? state.paths[0];
    const aisleZ = path.points[0].z;
    const totalLen = pathTotalLength(path.points);
    const walked = Math.max(0, clampedX - path.points[0].x);
    state.enemies.push({
      id: state.nextEntityId++,
      kind: "pruner_blade",
      lane: path.lane,
      x: clampedX,
      z: aisleZ,
      hp: bladeHp,
      maxHp: bladeHp,
      speed: PRUNER_BLADE_SPEED,
      waypointIndex: 1,
      pathIndex,
      progress: Math.min(0.85, walked / totalLen),
      jamTimer: 0,
      slowTimer: 0,
      armor: PRUNER_BLADE_ARMOR,
      rootDamage: PRUNER_BLADE_ROOT_DAMAGE,
      sapReward: PRUNER_BLADE_SAP_REWARD,
    });
  }
  state.totalEnemies += 1;
  emitEvent(state, "trowel_slam", boss.x, boss.z);
}

function applyDamageToEnemy(
  state: GameState,
  enemy: Enemy,
  rawDamage: number,
  options?: { armorPiercing?: boolean; wasSlowed?: boolean; slowDuration?: number },
): void {
  if (enemy.hp <= 0 || !state.enemies.includes(enemy)) return;
  const effectiveDamage = options?.armorPiercing ? rawDamage : Math.max(1, rawDamage - enemy.armor);
  enemy.hp -= effectiveDamage;
  if (options?.slowDuration && options.slowDuration > 0) {
    enemy.slowTimer = Math.max(enemy.slowTimer, options.slowDuration);
  }
  if (enemy.kind === "pruner" && !state.bossPhase2 && enemy.hp > 0 && enemy.hp <= enemy.maxHp * 0.5) {
    triggerBossPhase2(state, enemy);
    return;
  }
  if (enemy.hp <= 0) {
    if (enemy.kind === "pruner" && !state.bossPhase2) {
      triggerBossPhase2(state, enemy);
      return;
    }
    killEnemy(state, enemy, options?.wasSlowed ?? isEnemyInRunner(state, enemy));
  }
}

export function triggerGale(state: GameState): boolean {
  if (state.over) return false;
  if (state.player.galeCharge < state.player.galeMax) return false;

  // Day 6 Final Bloom Finale press!
  if (state.finaleBloomReady) {
    state.player.galeCharge = 0;
    state.player.galeFlash = 0.85;
    state.galesUsed++;
    state.finaleBloomReady = false;
    state.stakes = [];
    for (const c of state.cloches) {
      unClochePlot(state, c.plotId);
    }
    state.cloches = [];
    state.copperStrips = [];
    state.rakes = [];
    for (const plot of state.plots) {
      if (plot.claimable && !plot.unlocked) plot.unlocked = true;
    }
    state.turfUnlocked = true;
    state.over = true;
    state.won = true;
    state.killedBy = null;
    emitEvent(state, "gale", state.player.x, state.player.z);
    emitEvent(state, "win");
    updateAdvice(state);
    return true;
  }

  state.player.galeCharge = 0;
  state.player.galeFlash = 0.55;
  state.galesUsed++;
  emitEvent(state, "gale", state.player.x, state.player.z);

  const galeDamage = hasTrait(state, "barbed_gust") ? BARBED_GUST_DAMAGE : GALE_DAMAGE;
  const galeJam = GALE_JAM_DURATION - (hasTrait(state, "barbed_gust") ? BARBED_GUST_JAM_PENALTY : 0);

  // Damage & jam nearby tools (Gale does NOT yank Trowel Stakes!)
  const targets = state.enemies.slice();
  for (const enemy of targets) {
    if (isInGaleReach(state, enemy.x, enemy.z)) {
      const wasSlowed = isEnemyInRunner(state, enemy);
      enemy.jamTimer = Math.max(enemy.jamTimer, galeJam);
      applyDamageToEnemy(state, enemy, galeDamage, { armorPiercing: true, wasSlowed });
    }
  }

  // Shatter nearby Copper Strips
  for (let i = state.copperStrips.length - 1; i >= 0; i--) {
    const strip = state.copperStrips[i];
    if (isInGaleReach(state, strip.x, strip.z)) {
      state.copperStrips.splice(i, 1);
      state.copperStripped++;
    }
  }

  // Shatter nearby Glass Cloches (18 shard dmg to enemies within 115px)
  for (let i = state.cloches.length - 1; i >= 0; i--) {
    const cloche = state.cloches[i];
    if (isInGaleReach(state, cloche.x, cloche.z)) {
      state.cloches.splice(i, 1);
      unClochePlot(state, cloche.plotId);
      if (state.player.crackClocheId === cloche.id) {
        state.player.crackClocheId = null;
        state.player.crackProgress = 0;
      }
      state.clochesShattered++;
      emitEvent(state, "cloche_crack", cloche.x, cloche.z);
      const shardTargets = state.enemies.slice();
      for (const enemy of shardTargets) {
        if (dist(cloche.x, cloche.z, enemy.x, enemy.z) <= CLOCHE_SHATTER_RADIUS) {
          applyDamageToEnemy(state, enemy, CLOCHE_SHATTER_DAMAGE, {
            armorPiercing: true,
            wasSlowed: isEnemyInRunner(state, enemy),
          });
        }
      }
    }
  }

  // Sprout 2 instant Nettles respecting hard cap (2 normally, 4 during Day 5-6 Wind Drafts)
  const maxNettles = maxNettlesForState(state);
  const offsets: Vec2[] = [
    { x: -48, z: -32 },
    { x: 48, z: 32 },
  ];
  for (const off of offsets) {
    const activeNettles = state.towers.filter((t) => t.kind === "nettle");
    while (activeNettles.length >= maxNettles) {
      const oldest = activeNettles.shift()!;
      state.towers = state.towers.filter((t) => t.id !== oldest.id);
    }
    const pos = clampPlayer(state.player.x + off.x, state.player.z + off.z);
    state.towers.push({
      id: state.nextEntityId++,
      kind: "nettle",
      plotId: null,
      x: pos.x,
      z: pos.z,
      range: NETTLE_RANGE,
      cooldown: 0.1,
      maxCooldown: NETTLE_COOLDOWN,
      damage: NETTLE_DAMAGE,
      cost: 0,
      slowAmount: 0,
      ttl: NETTLE_TTL,
      targetId: null,
      targetMode: "first",
      tier: 1,
      cloched: false,
    });
  }
  return true;
}

export function applyInput(state: GameState, name: string, args: unknown[] = []): void {
  if (name === "move") {
    const rawX = Number(args[0] ?? 0);
    const rawZ = Number(args[1] ?? 0);
    const mag = Math.hypot(rawX, rawZ);
    if (mag > 1) {
      state.moveInput.x = rawX / mag;
      state.moveInput.z = rawZ / mag;
    } else {
      state.moveInput.x = Number.isFinite(rawX) ? rawX : 0;
      state.moveInput.z = Number.isFinite(rawZ) ? rawZ : 0;
    }
    if (Math.hypot(state.moveInput.x, state.moveInput.z) > 0.05) {
      const m = Math.hypot(state.moveInput.x, state.moveInput.z);
      state.player.facingX = state.moveInput.x / m;
      state.player.facingZ = state.moveInput.z / m;
    }
  } else if (name === "plant_thistle") {
    plantTower(state, "thistle");
  } else if (name === "plant_sap") {
    plantTower(state, "sap");
  } else if (name === "plant_pod") {
    plantTower(state, "pod");
  } else if (name === "plant_bramble") {
    plantTower(state, "bramble");
  } else if (name === "upgrade") {
    upgradeTower(state);
  } else if (name === "sprout") {
    yankOrSprout(state);
  } else if (name === "dash") {
    dashPlayer(state);
  } else if (name === "reclaim") {
    reclaimTower(state);
  } else if (name === "target_mode") {
    const towerId = typeof args[0] === "number" ? args[0] : undefined;
    const mode = args[1] === "first" || args[1] === "lock" ? args[1] : undefined;
    setTowerTargetMode(state, towerId, mode);
  } else if (name === "gale") {
    triggerGale(state);
  }
}

function spawnEnemy(state: GameState, kind: EnemyKind, pathIndex: number, speedMult: number): void {
  const path = state.paths[pathIndex] ?? state.paths[0];
  const start = path.points[0];
  const hpMult = state.difficulty === "easy" ? EASY_ENEMY_HP_MULT : 1;

  let baseHp = SHEAR_BASE_HP;
  let baseSpeed = SHEAR_BASE_SPEED;
  let armor = 0;
  let rootDamage = 1;
  let sapReward = SHEAR_SAP_REWARD;

  if (kind === "roller") {
    baseHp = ROLLER_BASE_HP;
    baseSpeed = ROLLER_SPEED;
    armor = ROLLER_ARMOR;
    rootDamage = ROLLER_ROOT_DAMAGE;
    sapReward = ROLLER_SAP_REWARD;
  } else if (kind === "sprayer") {
    baseHp = SPRAYER_BASE_HP;
    baseSpeed = SPRAYER_SPEED;
    armor = 0;
    rootDamage = SPRAYER_ROOT_DAMAGE;
    sapReward = SPRAYER_SAP_REWARD;
  } else if (kind === "pruner") {
    baseHp = PRUNER_BASE_HP;
    baseSpeed = PRUNER_SPEED;
    armor = PRUNER_ARMOR;
    rootDamage = PRUNER_ROOT_DAMAGE;
    sapReward = PRUNER_SAP_REWARD;
  } else if (kind === "pruner_blade") {
    baseHp = PRUNER_BLADE_BASE_HP;
    baseSpeed = PRUNER_BLADE_SPEED;
    armor = PRUNER_BLADE_ARMOR;
    rootDamage = PRUNER_BLADE_ROOT_DAMAGE;
    sapReward = PRUNER_BLADE_SAP_REWARD;
  }

  const scaledHp = Math.max(1, Math.round(baseHp * hpMult));
  const enemy: Enemy = {
    id: state.nextEntityId++,
    kind,
    lane: path.lane,
    x: start.x,
    z: start.z,
    hp: scaledHp,
    maxHp: scaledHp,
    speed: baseSpeed * speedMult,
    waypointIndex: 1,
    pathIndex,
    progress: 0,
    jamTimer: 0,
    slowTimer: 0,
    armor,
    rootDamage,
    sapReward,
    sprayCooldown: kind === "sprayer" ? 1.2 : undefined,
    copperDropCooldown: kind === "roller" ? 1.8 : undefined,
    bossStakeCooldown: kind === "pruner" ? 4.5 : undefined,
    bossClocheCooldown: kind === "pruner" ? 6.5 : undefined,
  };
  state.enemies.push(enemy);
}

function spawnStake(state: GameState, duration: number, lane?: string, plotId?: string): void {
  const candidates = state.plots.filter(
    (p) => p.unlocked && p.towerId !== null && !p.cloched && !state.stakes.some((s) => s.plotId === p.id),
  );
  if (candidates.length === 0) return;

  let pool = candidates;
  if (plotId) {
    const exact = candidates.filter((p) => p.id === plotId);
    if (exact.length > 0) pool = exact;
  } else if (lane) {
    const laneMatches = candidates.filter((p) => p.lane.startsWith(lane) || lane.startsWith(p.lane));
    if (laneMatches.length > 0) pool = laneMatches;
  }

  const chosen = pool[nextInt(state.rng, 0, pool.length)];
  state.stakes.push({
    id: state.nextEntityId++,
    plotId: chosen.id,
    x: chosen.x,
    z: chosen.z,
    timeLeft: duration,
    maxTime: duration,
  });
}

function spawnCloche(state: GameState, plotId?: string): void {
  const candidates = state.plots.filter(
    (p) =>
      p.unlocked &&
      p.towerId !== null &&
      !p.cloched &&
      !state.stakes.some((s) => s.plotId === p.id) &&
      !state.cloches.some((c) => c.plotId === p.id),
  );
  if (candidates.length === 0) return;

  let chosen = plotId ? candidates.find((p) => p.id === plotId) : undefined;
  if (!chosen) {
    // Prefer higher-value beds (T2, Pod, Bramble)
    chosen = candidates.reduce((best, p) => {
      const tb = state.towers.find((t) => t.id === best.towerId);
      const tp = state.towers.find((t) => t.id === p.towerId);
      const scoreB = (tb?.tier ?? 1) * 10 + (tb?.kind === "pod" || tb?.kind === "bramble" ? 5 : 0);
      const scoreP = (tp?.tier ?? 1) * 10 + (tp?.kind === "pod" || tp?.kind === "bramble" ? 5 : 0);
      return scoreP > scoreB ? p : best;
    }, candidates[0]);
  }

  chosen.cloched = true;
  const tower = state.towers.find((t) => t.id === chosen!.towerId);
  if (tower) tower.cloched = true;
  state.cloches.push({
    id: state.nextEntityId++,
    plotId: chosen.id,
    x: chosen.x,
    z: chosen.z,
    crackProgress: 0,
    maxCrack: CLOCHE_CRACK_DURATION,
  });
}

function updateAdvice(state: GameState): void {
  if (state.over) {
    state.advice = state.won ? "Box reclaimed! Press R to play again" : "Mother Dandelion cut! Press R to retry";
    return;
  }
  if (state.finaleBloomReady) {
    state.advice = "Unleash the final Puffball Gale [Space] to bloom the greenhouse!";
    return;
  }
  if (state.stakes.length > 0) {
    const canFinishYank =
      state.player.yankStakeId !== null ||
      state.stakes.some((s) => s.timeLeft > STAKE_YANK_DURATION);
    if (!canFinishYank) {
      state.advice = "Trowel diving! Step clear of stake!";
      return;
    }
    const urgent = state.stakes.some((s) => s.timeLeft < CLOSE_CALL_WINDOW);
    state.advice = urgent
      ? "CLOSE CALL! Yank stake [E] now!"
      : "Yank brass stake [E] (0.45s tug; <1.4s = bonus)!";
    return;
  }
  if (state.cloches.length > 0) {
    state.advice = "Crack glass cloche [E] or shatter with Gale [Space]!";
    return;
  }
  if (state.rakes.length > 0) {
    state.advice = "Rake incoming! Anchor runners near Creeping Bramble [4]!";
    return;
  }
  const leadProgress = state.enemies.reduce((best, e) => Math.max(best, e.progress), 0);
  if (state.player.galeCharge >= state.player.galeMax && (state.enemies.length >= 3 || leadProgress >= 0.52)) {
    state.advice = state.windDraft.active
      ? "Wind draft active! Fire extended Gale [Space]!"
      : "Release Puffball Gale [Space] into the pack!";
    return;
  }
  if (
    state.level >= 2 &&
    state.unlockedPlants.includes("pod") &&
    state.enemies.some((e) => e.kind === "roller") &&
    !state.towers.some((t) => t.kind === "pod") &&
    state.sap >= POD_COST
  ) {
    state.advice = "Copper Roller! Plant Snap-Pod [3] (45 sap) to pierce armor.";
    return;
  }
  if (
    state.level >= 3 &&
    state.unlockedPlants.includes("upgrade") &&
    !state.plots.some((p) => p.unlocked && p.towerId === null && p.craterTimer <= 0) &&
    state.towers.some(
      (t) =>
        t.kind !== "nettle" &&
        (t.tier ?? 1) < 2 &&
        !t.cloched &&
        (t.plotId === null || !state.stakes.some((s) => s.plotId === t.plotId)),
    ) &&
    state.sap >= UPGRADE_COST
  ) {
    state.advice = "Upgrade a Tier-1 bed [U] (40 sap) to hold twin lanes!";
    return;
  }
  const permanentBeds = state.towers.filter((t) => t.kind !== "nettle").length;
  if (permanentBeds === 0 && state.sap >= THISTLE_COST) {
    state.advice = "Plant a Bur Thistle [1] on a bend bed";
    return;
  }
  if (permanentBeds === 1 && state.sap >= SAP_SNARE_COST) {
    state.advice = "Plant a Sap Snare [2] on the inner bend";
    return;
  }
  if (state.copperStrips.length > 0 && state.runners.length === 0) {
    state.advice = "Strip copper tape [E] to clear road for runners";
    return;
  }
  if (
    state.runners.length === 0 &&
    state.enemies.length > 0 &&
    state.player.sproutCooldown <= 0 &&
    state.sap >= getRunnerCost(state) &&
    (permanentBeds >= 3 || state.sap < THISTLE_COST)
  ) {
    state.advice = "Sprout a Briar Runner [E] on gravel (Shift+E wider!)";
    return;
  }
  state.advice = "";
}

export function stepGame(state: GameState): void {
  if (state.over) return;

  state.step++;
  state.time += FIXED_DT;

  // Passive wild sap trickle (+0.35/s per carried or unlocked turf pocket, capped at +1.4/s). ZERO passive Gale!
  const unlockedClaimable = state.plots.filter((p) => p.claimable && p.unlocked).length;
  const effectiveTurf = Math.max(state.carriedTurf, unlockedClaimable);
  const turfBonus = Math.min(MAX_TURF_SAP_BONUS, effectiveTurf * TURF_SAP_BONUS);
  state.sap = Math.min(MAX_SAP, state.sap + (PASSIVE_SAP_RATE + turfBonus) * FIXED_DT);

  // Wind Draft shifting (Days 5-6)
  if (state.windDraftEnabled) {
    state.windDraft.phaseTimer -= FIXED_DT;
    if (state.windDraft.phaseTimer <= 0) {
      if (state.windDraft.active) {
        state.windDraft.active = false;
        state.windDraft.phaseTimer = WIND_DRAFT_CALM_DURATION;
        state.windDraft.duration = WIND_DRAFT_CALM_DURATION;
      } else {
        state.windDraft.cycle++;
        state.windDraft.active = true;
        state.windDraft.aisleZ = WIND_DRAFT_AISLES[state.windDraft.cycle % WIND_DRAFT_AISLES.length];
        state.windDraft.dirX = state.windDraft.cycle % 2 === 0 ? 1 : -1;
        state.windDraft.dirZ = 0;
        state.windDraft.phaseTimer = WIND_DRAFT_ACTIVE_DURATION;
        state.windDraft.duration = WIND_DRAFT_ACTIVE_DURATION;
      }
    }
  }

  // Player timers
  if (state.player.sproutCooldown > 0) state.player.sproutCooldown = Math.max(0, state.player.sproutCooldown - FIXED_DT);
  if (state.player.dashCooldown > 0) state.player.dashCooldown = Math.max(0, state.player.dashCooldown - FIXED_DT);
  if (state.player.invulnTimer > 0) state.player.invulnTimer = Math.max(0, state.player.invulnTimer - FIXED_DT);
  if (state.player.yankFlash > 0) state.player.yankFlash = Math.max(0, state.player.yankFlash - FIXED_DT);
  if (state.player.galeFlash > 0) state.player.galeFlash = Math.max(0, state.player.galeFlash - FIXED_DT);
  if (state.player.snipFlash > 0) state.player.snipFlash = Math.max(0, state.player.snipFlash - FIXED_DT);

  // Plot crater timers
  for (const plot of state.plots) {
    if (plot.craterTimer > 0) plot.craterTimer = Math.max(0, plot.craterTimer - FIXED_DT);
  }

  // Move player sprite (Seed-Dash overrides movement; planted feet during stake yank or cloche crack)
  if (state.player.dashTimer > 0) {
    state.player.dashTimer = Math.max(0, state.player.dashTimer - FIXED_DT);
    const dashSpeed = state.player.speed * DASH_SPEED_MULT;
    state.player.vx = state.player.dashDirX * dashSpeed;
    state.player.vz = state.player.dashDirZ * dashSpeed;
  } else if (state.player.yankStakeId !== null || state.player.crackClocheId) {
    state.player.vx = 0;
    state.player.vz = 0;
  } else {
    state.player.vx = state.moveInput.x * state.player.speed;
    state.player.vz = state.moveInput.z * state.player.speed;
  }
  const nextPos = clampPlayer(
    state.player.x + state.player.vx * FIXED_DT,
    state.player.z + state.player.vz * FIXED_DT,
  );
  state.player.x = nextPos.x;
  state.player.z = nextPos.z;

  // Spawn due enemies (65.04 timetable invariant: process all due in order)
  while (state.pendingSpawns.length > 0 && state.pendingSpawns[0].at <= state.time) {
    const next = state.pendingSpawns.shift()!;
    spawnEnemy(state, next.kind, next.pathIndex, next.speedMult);
  }

  // Spawn due trowel stakes
  while (state.pendingStakes.length > 0 && state.pendingStakes[0].at <= state.time) {
    const next = state.pendingStakes.shift()!;
    spawnStake(state, next.duration, next.lane, next.plotId);
  }

  // Spawn due glass cloches
  while (state.pendingCloches.length > 0 && state.pendingCloches[0].at <= state.time) {
    const next = state.pendingCloches.shift()!;
    spawnCloche(state, next.plotId);
  }

  // Spawn due weeding rakes
  while (state.pendingRakes.length > 0 && state.pendingRakes[0].at <= state.time) {
    const next = state.pendingRakes.shift()!;
    state.rakes.push({
      id: state.nextEntityId++,
      aisleZ: next.aisleZ,
      warnTime: next.warnDuration,
      maxWarn: next.warnDuration,
      sweepX: SOIL_X_MIN,
      active: false,
      savedRunnerIds: [],
    });
  }

  // Update weeding rakes
  for (let i = state.rakes.length - 1; i >= 0; i--) {
    const rake = state.rakes[i];
    if (!rake.active) {
      rake.warnTime -= FIXED_DT;
      if (rake.warnTime <= 0) {
        rake.active = true;
        rake.sweepX = SOIL_X_MIN;
        emitEvent(state, "trowel_slam", SOIL_X_MIN, rake.aisleZ);
      }
    } else {
      const prevX = rake.sweepX;
      rake.sweepX += RAKE_SWEEP_SPEED * FIXED_DT;
      for (let rIdx = state.runners.length - 1; rIdx >= 0; rIdx--) {
        const r = state.runners[rIdx];
        if (Math.abs(r.z - rake.aisleZ) <= RAKE_BAND_HALF_WIDTH && r.x >= prevX - 20 && r.x <= rake.sweepX + 20) {
          r.anchored = isRunnerAnchored(state, r);
          if (r.anchored) {
            if (!rake.savedRunnerIds.includes(r.id)) {
              rake.savedRunnerIds.push(r.id);
              state.runnersAnchoredSaved++;
            }
          } else {
            state.runners.splice(rIdx, 1);
            state.runnersBurned++;
          }
        }
      }
      if (rake.sweepX > SOIL_X_MAX + 40) {
        state.rakesSwept++;
        state.rakes.splice(i, 1);
      }
    }
  }

  // Update trowel stakes (slams resolve BEFORE yank completion on exact boundary step)
  for (let i = state.stakes.length - 1; i >= 0; i--) {
    const stake = state.stakes[i];
    stake.timeLeft -= FIXED_DT;
    if (stake.timeLeft <= 0) {
      state.trowelImpacts++;
      const plot = state.plots.find((p) => p.id === stake.plotId);
      if (plot) {
        if (plot.towerId !== null) {
          state.towers = state.towers.filter((t) => t.id !== plot.towerId);
          plot.towerId = null;
          state.towersUprooted++;
        }
        plot.craterTimer = CRATER_DURATION;
      }
      if (state.player.yankStakeId === stake.id) {
        state.player.yankStakeId = null;
        state.player.yankProgress = 0;
      }
      if (dist(state.player.x, state.player.z, stake.x, stake.z) <= TROWEL_SLAM_DIST) {
        addGale(state, -TROWEL_SLAM_GALE_PENALTY);
        knockbackPlayerFrom(state, stake.x, stake.z, SHEAR_KNOCKBACK);
        state.player.invulnTimer = Math.max(state.player.invulnTimer, PLAYER_INVULN_DURATION);
        state.player.snipFlash = 0.35;
      }
      emitEvent(state, "trowel_slam", stake.x, stake.z);
      state.stakes.splice(i, 1);
    }
  }

  // Advance active 0.45s Stake Yank tug
  if (state.player.yankStakeId !== null) {
    const stakeIdx = state.stakes.findIndex((s) => s.id === state.player.yankStakeId);
    if (stakeIdx < 0) {
      state.player.yankStakeId = null;
      state.player.yankProgress = 0;
    } else {
      const stake = state.stakes[stakeIdx];
      if (dist(state.player.x, state.player.z, stake.x, stake.z) > STAKE_YANK_BREAK_DIST) {
        state.player.yankStakeId = null;
        state.player.yankProgress = 0;
        emitEvent(state, "yank_cancel", state.player.x, state.player.z);
      } else {
        state.player.yankProgress += FIXED_DT;
        if (state.player.yankProgress >= STAKE_YANK_DURATION - 1e-6) {
          const isCloseCall = stake.timeLeft < CLOSE_CALL_WINDOW;
          state.stakes.splice(stakeIdx, 1);
          state.stakesYanked++;
          if (isCloseCall) {
            state.closeCallYanks++;
            const bonusMult = hasTrait(state, "deep_taproot") ? 1.2 : 1.0;
            state.sap = Math.min(MAX_SAP, state.sap + Math.round(CLOSE_CALL_SAP * bonusMult));
            addGale(state, Math.round(CLOSE_CALL_GALE * bonusMult));
            state.lastYankLabel = "Under the Blade!";
            emitEvent(state, "yank_close", stake.x, stake.z);
          } else {
            state.sap = Math.min(MAX_SAP, state.sap + SAFE_YANK_SAP);
            addGale(state, SAFE_YANK_GALE);
            state.lastYankLabel = "Stake Yanked!";
            emitEvent(state, "yank_ok", stake.x, stake.z);
          }
          state.player.yankFlash = 0.45;
          state.player.yankStakeId = null;
          state.player.yankProgress = 0;
        }
      }
    }
  }

  // Advance active 0.6s Glass Cloche crack
  if (state.player.crackClocheId) {
    const clocheIdx = state.cloches.findIndex((c) => c.id === state.player.crackClocheId);
    if (clocheIdx < 0) {
      state.player.crackClocheId = null;
      state.player.crackProgress = 0;
    } else {
      const cloche = state.cloches[clocheIdx];
      if (dist(state.player.x, state.player.z, cloche.x, cloche.z) > CLOCHE_CRACK_BREAK_DIST) {
        cloche.crackProgress = 0;
        state.player.crackClocheId = null;
        state.player.crackProgress = 0;
      } else {
        const nextProgress = (state.player.crackProgress ?? 0) + FIXED_DT;
        state.player.crackProgress = nextProgress;
        cloche.crackProgress = nextProgress;
        if (nextProgress >= cloche.maxCrack - 1e-6) {
          state.cloches.splice(clocheIdx, 1);
          unClochePlot(state, cloche.plotId);
          addGale(state, CLOCHE_CRACK_GALE);
          state.clochesCracked++;
          state.player.crackClocheId = null;
          state.player.crackProgress = 0;
          state.player.yankFlash = 0.35;
          emitEvent(state, "cloche_crack", cloche.x, cloche.z);
        }
      }
    }
  }

  // Update briar runners & refresh Bramble anchor state
  for (let i = state.runners.length - 1; i >= 0; i--) {
    const r = state.runners[i];
    r.ttl -= FIXED_DT;
    r.anchored = isRunnerAnchored(state, r);
    if (r.ttl <= 0) state.runners.splice(i, 1);
  }

  // Update enemies along path + non-stacking slow + roller/sprayer/boss behaviors + contact snip
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    if (!e) continue;
    if (e.hp <= 0) {
      if (e.kind === "pruner" && !state.bossPhase2) {
        triggerBossPhase2(state, e);
      } else {
        killEnemy(state, e, isEnemyInRunner(state, e));
      }
      continue;
    }

    if (e.jamTimer > 0) {
      e.jamTimer = Math.max(0, e.jamTimer - FIXED_DT);
      continue; // jammed tools cannot walk, spray, burn, or snip
    }

    if (e.slowTimer > 0) {
      e.slowTimer = Math.max(0, e.slowTimer - FIXED_DT);
    }

    // Soap Sprayer: cleanses slowTimer and halves/clears jamTimer on nearby tools every 2.8s
    if (e.kind === "sprayer") {
      e.sprayCooldown = (e.sprayCooldown ?? SPRAYER_INTERVAL) - FIXED_DT;
      if (e.sprayCooldown <= 0) {
        e.sprayCooldown = SPRAYER_INTERVAL;
        for (const ally of state.enemies) {
          if (dist(e.x, e.z, ally.x, ally.z) <= SPRAYER_RADIUS) {
            if (ally.slowTimer > 0 || ally.jamTimer > 0) {
              ally.slowTimer = 0;
              ally.jamTimer = ally.jamTimer <= 1.2 ? 0 : ally.jamTimer * 0.5;
              state.sudsCleansed++;
            }
          }
        }
      }
    }

    // Master Pruner Phase 1: drops stakes & cloches periodically
    if (e.kind === "pruner" && !state.bossPhase2) {
      e.bossStakeCooldown = (e.bossStakeCooldown ?? PRUNER_STAKE_INTERVAL) - FIXED_DT;
      if (e.bossStakeCooldown <= 0) {
        e.bossStakeCooldown = PRUNER_STAKE_INTERVAL;
        if (state.stakes.length < 2) {
          const easyBonus = state.difficulty === "easy" ? EASY_STAKE_BONUS : 0;
          spawnStake(state, 4.4 + easyBonus);
        }
      }
      e.bossClocheCooldown = (e.bossClocheCooldown ?? PRUNER_CLOCHE_INTERVAL) - FIXED_DT;
      if (e.bossClocheCooldown <= 0) {
        e.bossClocheCooldown = PRUNER_CLOCHE_INTERVAL;
        if (state.cloches.length < 2) {
          spawnCloche(state);
        }
      }
    }

    // Non-stacking 42% slow per source, with 55% Resin Briar synergy when BOTH Sap Snare and a Runner overlap
    const sapSlowed = e.slowTimer > 0;
    let inRunner = false;
    for (const r of state.runners) {
      if (dist(e.x, e.z, r.x, r.z) <= r.radius) {
        inRunner = true;
        if (!r.galeGranted) {
          r.galeGranted = true;
          addGale(state, GALE_RUNNER_BONUS);
        }
      }
    }
    const speedMult =
      sapSlowed && inRunner
        ? 1 - RESIN_BRIAR_SLOW_FACTOR
        : sapSlowed
          ? 1 - SAP_SLOW_FACTOR
          : inRunner
            ? 1 - RUNNER_SLOW_FACTOR
            : 1.0;

    const path = state.paths[e.pathIndex] ?? state.paths[0];
    const pts = path.points;
    let remaining = e.speed * speedMult * FIXED_DT;

    while (remaining > 0 && e.waypointIndex < pts.length) {
      const target = pts[e.waypointIndex];
      const dx = target.x - e.x;
      const dz = target.z - e.z;
      const segDist = Math.hypot(dx, dz);
      if (segDist <= remaining) {
        e.x = target.x;
        e.z = target.z;
        remaining -= segDist;
        e.waypointIndex++;
      } else {
        e.x += (dx / segDist) * remaining;
        e.z += (dz / segDist) * remaining;
        remaining = 0;
      }
    }

    // Compute progress 0..1
    let walked = 0;
    for (let w = 0; w < Math.min(e.waypointIndex - 1, pts.length - 1); w++) {
      walked += dist(pts[w].x, pts[w].z, pts[w + 1].x, pts[w + 1].z);
    }
    if (e.waypointIndex > 0 && e.waypointIndex < pts.length) {
      walked += dist(pts[e.waypointIndex - 1].x, pts[e.waypointIndex - 1].z, e.x, e.z);
    }
    e.progress = Math.min(1, walked / pathTotalLength(pts));

    // Copper-Tape Roller: burns non-shielded runners on contact & leaves copper strips
    if (e.kind === "roller") {
      for (let rIdx = state.runners.length - 1; rIdx >= 0; rIdx--) {
        const r = state.runners[rIdx];
        if (dist(e.x, e.z, r.x, r.z) <= r.radius * 0.72 + 18) {
          const brokenIds = r.shieldBrokenByIds ?? (r.shieldBrokenByIds = []);
          if (brokenIds.includes(e.id)) continue;
          if (r.copperShield) {
            r.copperShield = false;
            brokenIds.push(e.id);
            addCopperStrip(state, r.x, r.z);
          } else {
            addCopperStrip(state, r.x, r.z);
            state.runners.splice(rIdx, 1);
            state.runnersBurned++;
          }
        }
      }
      e.copperDropCooldown = (e.copperDropCooldown ?? COPPER_DROP_INTERVAL) - FIXED_DT;
      if (e.copperDropCooldown <= 0 && e.progress > 0.12 && e.progress < 0.88) {
        e.copperDropCooldown = COPPER_DROP_INTERVAL;
        addCopperStrip(state, e.x, e.z);
      }
    }

    // Contact hazard: Brass Shears, Rollers, and Master Pruner snip Pip within 24px
    if (
      (e.kind === "shears" || e.kind === "roller" || e.kind === "pruner" || e.kind === "pruner_blade") &&
      state.player.dashTimer <= 0 &&
      state.player.invulnTimer <= 0 &&
      dist(state.player.x, state.player.z, e.x, e.z) <= SHEAR_SNIP_DIST
    ) {
      state.timesSnipped++;
      addGale(state, -SHEAR_GALE_PENALTY);
      knockbackPlayerFrom(state, e.x, e.z, SHEAR_KNOCKBACK);
      state.player.invulnTimer = PLAYER_INVULN_DURATION;
      state.player.snipFlash = 0.35;
      cancelActiveHolds(state);
      emitEvent(state, "snip", state.player.x, state.player.z);
    }

    if (e.waypointIndex >= pts.length) {
      state.roots = Math.max(0, state.roots - e.rootDamage);
      state.breachLane = state.towersUprooted > 0 ? `${e.lane}:post-trowel` : e.lane;
      emitEvent(state, "leak", state.goal.x, state.goal.z);
      state.enemies.splice(i, 1);
    }
  }

  // Update towers & firing (65.03 targetMode: "first" | "lock")
  for (let i = state.towers.length - 1; i >= 0; i--) {
    const t = state.towers[i];
    if (t.ttl !== null) {
      t.ttl -= FIXED_DT;
      if (t.ttl <= 0) {
        state.towers.splice(i, 1);
        continue;
      }
    }

    // Glass Cloche silences tower completely
    if (t.cloched) {
      t.targetId = null;
      continue;
    }

    // Briar runner synergy: nearby runners within 145px boost fire rate by +20%
    const runnerBoost = state.runners.some((r) => dist(t.x, t.z, r.x, r.z) <= RUNNER_BOOST_RADIUS)
      ? RUNNER_BOOST_MULT
      : 1.0;
    if (t.cooldown > 0) {
      t.cooldown = Math.max(0, t.cooldown - FIXED_DT * runnerBoost);
    }

    const effRange = effectiveTowerRange(state, t);
    const chosen = resolveTowerTarget(t, state.enemies, effRange);
    t.targetId = chosen ? chosen.id : null;

    if (chosen && t.cooldown <= 0) {
      t.cooldown = t.maxCooldown;
      const dx = chosen.x - t.x;
      const dz = chosen.z - t.z;
      const len = Math.hypot(dx, dz) || 1;
      const dirX = dx / len;
      const dirZ = dz / len;

      if (t.kind === "bramble") {
        // Piercing thorn-lance straight line (230px + puddle bonus), shortened by any Glass Cloche
        let maxLen = effRange;
        for (const cloche of state.cloches) {
          const { along, perp } = projectOntoSegment(cloche.x, cloche.z, t.x, t.z, dirX, dirZ);
          if (along > 0 && along < maxLen && perp <= CLOCHE_BLOCK_RADIUS) {
            maxLen = along;
          }
        }
        const hitList = state.enemies.slice();
        for (const foe of hitList) {
          const { along, perp } = projectOntoSegment(foe.x, foe.z, t.x, t.z, dirX, dirZ);
          if (along >= 0 && along <= maxLen && perp <= BRAMBLE_LINE_HALF_WIDTH) {
            applyDamageToEnemy(state, foe, t.damage, {
              armorPiercing: false,
              wasSlowed: isEnemyInRunner(state, foe),
              slowDuration: (t.tier ?? 1) >= 2 ? BRAMBLE_T2_SLOW_DURATION : 0,
            });
          }
        }
      } else if (t.kind === "pod") {
        state.projectiles.push({
          id: state.nextEntityId++,
          x: t.x,
          z: t.z,
          vx: dirX * POD_PROJ_SPEED,
          vz: dirZ * POD_PROJ_SPEED,
          targetId: chosen.id,
          damage: t.damage,
          slowDuration: 0,
          kind: "pod",
          armorPiercing: true,
          splashRadius: (t.tier ?? 1) >= 2 ? POD_T2_SPLASH_RADIUS : undefined,
          splashDamage: (t.tier ?? 1) >= 2 ? POD_T2_SPLASH_DAMAGE : undefined,
        });
      } else if (t.kind === "thistle" && (t.tier ?? 1) >= 2) {
        // Twin Burs: fires 2 burs (14 dmg each)
        state.projectiles.push({
          id: state.nextEntityId++,
          x: t.x - dirZ * 6,
          z: t.z + dirX * 6,
          vx: dirX * BUR_PROJ_SPEED,
          vz: dirZ * BUR_PROJ_SPEED,
          targetId: chosen.id,
          damage: t.damage,
          slowDuration: 0,
          kind: "bur",
        });
        state.projectiles.push({
          id: state.nextEntityId++,
          x: t.x + dirZ * 6,
          z: t.z - dirX * 6,
          vx: dirX * BUR_PROJ_SPEED,
          vz: dirZ * BUR_PROJ_SPEED,
          targetId: chosen.id,
          damage: t.damage,
          slowDuration: 0,
          kind: "bur",
        });
      } else {
        const projSpeed = t.kind === "sap" ? SAP_PROJ_SPEED : BUR_PROJ_SPEED;
        const slowDuration =
          t.kind === "sap" ? ((t.tier ?? 1) >= 2 ? SAP_T2_SLOW_DURATION : SAP_SLOW_DURATION) : 0;
        state.projectiles.push({
          id: state.nextEntityId++,
          x: t.x,
          z: t.z,
          vx: dirX * projSpeed,
          vz: dirZ * projSpeed,
          targetId: chosen.id,
          damage: t.damage,
          slowDuration,
          kind: t.kind === "sap" ? "sap" : "bur",
          splashRadius: t.kind === "sap" ? (t.splashRadius ?? SAP_SPLASH_RADIUS) : undefined,
        });
      }
    }
  }

  // Update projectiles (blocked by Glass Cloches within 28px)
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    const target = state.enemies.find((e) => e.id === p.targetId);
    if (target) {
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const d = Math.hypot(dx, dz);
      const speed = Math.hypot(p.vx, p.vz);
      const stepDist = speed * FIXED_DT;
      if (d <= stepDist + 14) {
        if (p.kind === "sap") {
          const splashR = p.splashRadius ?? SAP_SPLASH_RADIUS;
          const hitList = state.enemies.filter((foe) => dist(foe.x, foe.z, target.x, target.z) <= splashR);
          for (const foe of hitList) {
            const wasSlowed = isEnemyInRunner(state, foe);
            const rawDmg = foe.id === target.id ? p.damage : Math.ceil(p.damage * 0.5);
            applyDamageToEnemy(state, foe, rawDmg, {
              armorPiercing: false,
              wasSlowed,
              slowDuration: p.slowDuration,
            });
          }
        } else if (p.kind === "pod") {
          const wasSlowed = isEnemyInRunner(state, target);
          applyDamageToEnemy(state, target, p.damage, {
            armorPiercing: true,
            wasSlowed,
          });
          if (p.splashRadius && p.splashDamage) {
            const splashHits = state.enemies.filter(
              (foe) => foe.id !== target.id && dist(foe.x, foe.z, target.x, target.z) <= p.splashRadius!,
            );
            for (const foe of splashHits) {
              applyDamageToEnemy(state, foe, p.splashDamage, {
                armorPiercing: false,
                wasSlowed: isEnemyInRunner(state, foe),
              });
            }
          }
        } else {
          const wasSlowed = isEnemyInRunner(state, target);
          applyDamageToEnemy(state, target, p.damage, {
            armorPiercing: Boolean(p.armorPiercing),
            wasSlowed,
          });
        }
        state.projectiles.splice(i, 1);
        continue;
      } else {
        p.vx = (dx / d) * speed;
        p.vz = (dz / d) * speed;
      }
    }

    p.x += p.vx * FIXED_DT;
    p.z += p.vz * FIXED_DT;

    // Glass Cloches intercept passing projectiles within 28px
    if (state.cloches.some((c) => dist(p.x, p.z, c.x, c.z) <= CLOCHE_BLOCK_RADIUS)) {
      state.projectiles.splice(i, 1);
      continue;
    }

    if (p.x < 0 || p.x > WORLD_W || p.z < 0 || p.z > WORLD_H || !target) {
      state.projectiles.splice(i, 1);
    }
  }

  // Check end conditions (loss ALWAYS takes priority over win on the same step)
  if (state.roots <= 0) {
    state.over = true;
    state.won = false;
    state.finaleBloomReady = false;
    if (state.towersUprooted > 0) {
      state.killedBy = "trowel uprooted a weed bed, letting shears cut Mother Dandelion";
    } else if (state.towers.length === 0) {
      state.killedBy = "no weeds planted; shears cut Mother Dandelion";
    } else {
      state.killedBy = "brass shears broke past defenses to Mother Dandelion";
    }
    emitEvent(state, "lose");
  } else if (state.pendingSpawns.length === 0 && state.enemies.length === 0) {
    if (state.hasFinaleBloom) {
      if (!state.finaleBloomReady) {
        state.finaleBloomReady = true;
        state.player.galeCharge = state.player.galeMax;
      }
    } else {
      state.over = true;
      state.won = true;
      state.killedBy = null;
      emitEvent(state, "win");
    }
  }

  updateAdvice(state);
}

export function getPublicState(state: GameState) {
  return {
    level: state.level,
    boxId: state.boxId,
    boxName: state.boxName,
    chalkboardNote: state.chalkboardNote,
    introLine: state.introLine,
    outroLine: state.outroLine,
    unlockedPlants: state.unlockedPlants.slice(),
    difficulty: state.difficulty,
    lossAssist: state.lossAssist,
    carriedTurf: state.carriedTurf,
    traits: state.traits.slice(),
    time: Math.round(state.time * 100) / 100,
    sap: Math.floor(state.sap),
    roots: state.roots,
    maxRoots: state.maxRoots,
    progress: state.totalEnemies > 0 ? Math.round((state.defeatedEnemies / state.totalEnemies) * 100) / 100 : 0,
    enemiesLeft: state.pendingSpawns.length + state.enemies.length,
    breachLane: state.breachLane,
    advice: state.advice,
    turfUnlocked: state.turfUnlocked,
    turfSlowKills: state.turfSlowKills,
    trowelImpacts: state.trowelImpacts,
    closeCallYanks: state.closeCallYanks,
    stakesYanked: state.stakesYanked,
    towersUprooted: state.towersUprooted,
    galesUsed: state.galesUsed,
    runnersSprouted: state.runnersSprouted,
    runnersBurned: state.runnersBurned,
    copperStripped: state.copperStripped,
    clochesCracked: state.clochesCracked,
    clochesShattered: state.clochesShattered,
    sudsCleansed: state.sudsCleansed,
    upgradesUsed: state.upgradesUsed,
    rakesSwept: state.rakesSwept,
    runnersAnchoredSaved: state.runnersAnchoredSaved,
    timesSnipped: state.timesSnipped,
    reclaimsUsed: state.reclaimsUsed,
    bossPhase2: state.bossPhase2,
    finaleBloomReady: state.finaleBloomReady,
    shotsByPlot: state.shotsByPlot,
    player: {
      x: Math.round(state.player.x * 10) / 10,
      z: Math.round(state.player.z * 10) / 10,
      galeCharge: Math.floor(state.player.galeCharge),
      galeReady: state.player.galeCharge >= state.player.galeMax,
      canSprout: state.player.sproutCooldown <= 0 && state.sap >= getRunnerCost(state),
      sproutCooldown: Math.round(state.player.sproutCooldown * 100) / 100,
      canDash: state.player.dashCooldown <= 0 && state.player.dashTimer <= 0,
      dashing: state.player.dashTimer > 0,
      dashCooldown: Math.round(state.player.dashCooldown * 100) / 100,
      invulnerable: state.player.invulnTimer > 0 || state.player.dashTimer > 0,
      yanking: state.player.yankStakeId !== null,
      yankProgress: Math.round(state.player.yankProgress * 100) / 100,
      cracking: Boolean(state.player.crackClocheId),
      crackProgress: Math.round((state.player.crackProgress ?? 0) * 100) / 100,
      onRoad: distanceToRoad(state, state.player.x, state.player.z) <= ROAD_SPROUT_DIST,
    },
    plots: state.plots.map((p) => ({
      id: p.id,
      x: p.x,
      z: p.z,
      empty: p.towerId === null,
      claimable: p.claimable,
      unlocked: p.unlocked,
      craterTimer: Math.round(p.craterTimer * 10) / 10,
      cloched: p.cloched,
    })),
    towers: state.towers.map((t) => ({
      id: t.id,
      kind: t.kind,
      tier: t.tier ?? 1,
      cloched: Boolean(t.cloched),
      plotId: t.plotId,
      x: Math.round(t.x),
      z: Math.round(t.z),
      targetMode: t.targetMode,
      targetId: t.targetId,
      ttl: t.ttl === null ? null : Math.round(t.ttl * 10) / 10,
    })),
    runners: state.runners.map((r) => ({
      id: r.id,
      x: Math.round(r.x),
      z: Math.round(r.z),
      ttl: Math.round(r.ttl * 10) / 10,
      galeGranted: r.galeGranted,
      copperShield: Boolean(r.copperShield),
      anchored: Boolean(r.anchored),
    })),
    copperStrips: state.copperStrips.map((c) => ({
      id: c.id,
      x: Math.round(c.x),
      z: Math.round(c.z),
      radius: c.radius,
    })),
    cloches: state.cloches.map((c) => ({
      id: c.id,
      plotId: c.plotId,
      x: Math.round(c.x),
      z: Math.round(c.z),
      crackProgress: Math.round(c.crackProgress * 100) / 100,
      maxCrack: c.maxCrack,
    })),
    puddles: state.puddles.map((p) => ({
      id: p.id,
      x: p.x,
      z: p.z,
      radius: p.radius,
      rangeBonus: p.rangeBonus,
    })),
    windDraft: {
      active: state.windDraft.active,
      aisleZ: state.windDraft.aisleZ,
      dirX: state.windDraft.dirX,
      dirZ: state.windDraft.dirZ,
      phaseTimer: Math.round(state.windDraft.phaseTimer * 10) / 10,
    },
    rakes: state.rakes.map((r) => ({
      id: r.id,
      aisleZ: r.aisleZ,
      warnTime: Math.round(r.warnTime * 10) / 10,
      active: r.active,
      sweepX: Math.round(r.sweepX),
    })),
    enemies: state.enemies.map((e) => ({
      id: e.id,
      kind: e.kind,
      x: Math.round(e.x * 10) / 10,
      z: Math.round(e.z * 10) / 10,
      hp: Math.ceil(e.hp),
      maxHp: e.maxHp,
      progress: Math.round(e.progress * 100) / 100,
      jammed: e.jamTimer > 0,
      slowed: e.slowTimer > 0 || state.runners.some((r) => dist(e.x, e.z, r.x, r.z) <= r.radius),
    })),
    stakes: state.stakes.map((s) => ({
      id: s.id,
      plotId: s.plotId,
      x: s.x,
      z: s.z,
      timeLeft: Math.round(s.timeLeft * 10) / 10,
      maxTime: s.maxTime,
      closeCall: s.timeLeft < CLOSE_CALL_WINDOW,
    })),
    goal: { x: state.goal.x, z: state.goal.z },
    over: state.over,
    won: state.won,
    killedBy: state.killedBy,
  };
}
