import type { RngState } from "./rng";

export const WORLD_W = 1280;
export const WORLD_H = 720;
export const FIXED_HZ = 60;
export const FIXED_DT = 1 / FIXED_HZ;

// Interior playable soil bounds inside the cedar planter frame (x: 110..1170, y: 120..568, 18px rim)
export const PLANTER_X_MIN = 110;
export const PLANTER_X_MAX = 1170;
export const PLANTER_Y_MIN = 120;
export const PLANTER_Y_MAX = 568;
export const SOIL_X_MIN = 128;
export const SOIL_X_MAX = 1152;
export const SOIL_Y_MIN = 138;
export const SOIL_Y_MAX = 550;

export interface Vec2 {
  x: number;
  z: number;
}

export type TowerKind = "thistle" | "sap" | "nettle" | "pod" | "bramble";
export type TargetMode = "first" | "lock";
export type EnemyKind = "shears" | "roller" | "sprayer" | "pruner" | "pruner_blade";
export type DifficultyMode = "normal" | "easy";
export type RootTraitId = "windborne" | "copper_proof" | "barbed_gust" | "deep_taproot";

export interface CreateGameOptions {
  difficulty?: DifficultyMode;
  lossAssist?: boolean;
  carriedTurf?: number;
  traits?: RootTraitId[];
}

export interface SoilPlot {
  id: string;
  x: number;
  z: number;
  lane: string;
  towerId: number | null;
  claimable: boolean;
  unlocked: boolean;
  craterTimer: number;
  cloched: boolean;
}

export interface Tower {
  id: number;
  kind: TowerKind;
  plotId: string | null;
  x: number;
  z: number;
  range: number;
  cooldown: number;
  maxCooldown: number;
  damage: number;
  cost: number;
  slowAmount: number;
  ttl: number | null; // null = permanent, number = temporary nettle
  targetId: number | null;
  targetMode: TargetMode;
  tier?: 1 | 2;
  cloched?: boolean;
  splashRadius?: number;
}

export interface BriarRunner {
  id: number;
  x: number;
  z: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  slowFactor: number;
  galeGranted: boolean;
  copperShield?: boolean;
  anchored?: boolean;
  shieldBrokenByIds?: number[];
}

export interface CopperStrip {
  id: number;
  x: number;
  z: number;
  radius: number;
}

export interface GlassCloche {
  id: number;
  plotId: string;
  x: number;
  z: number;
  crackProgress: number;
  maxCrack: number;
}

export interface PuddleZone {
  id: string;
  x: number;
  z: number;
  radius: number;
  rangeBonus: number;
}

export interface WindDraft {
  active: boolean;
  aisleZ: number;
  dirX: number;
  dirZ: number;
  phaseTimer: number;
  duration: number;
  cycle: number;
}

export interface WeedingRake {
  id: number;
  aisleZ: number;
  warnTime: number;
  maxWarn: number;
  sweepX: number;
  active: boolean;
  savedRunnerIds: number[];
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  lane: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  speed: number;
  waypointIndex: number;
  pathIndex: number;
  progress: number; // 0..1 along path
  jamTimer: number;
  slowTimer: number;
  armor: number;
  rootDamage: number;
  sapReward: number;
  sprayCooldown?: number;
  copperDropCooldown?: number;
  bossStakeCooldown?: number;
  bossClocheCooldown?: number;
}

export interface TrowelStake {
  id: number;
  plotId: string;
  x: number;
  z: number;
  timeLeft: number;
  maxTime: number;
}

export interface Projectile {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  targetId: number;
  damage: number;
  slowDuration: number;
  kind: "bur" | "sap" | "pod";
  armorPiercing?: boolean;
  splashRadius?: number;
  splashDamage?: number;
}

export interface WaveEntry {
  at: number; // seconds from level start
  kind: EnemyKind;
  pathIndex: number;
  count: number;
  gap: number;
}

export interface StakeSchedule {
  at: number;
  duration: number;
  lane?: string;
  plotId?: string;
}

export interface ClocheSchedule {
  at: number;
  plotId?: string;
}

export interface RakeSchedule {
  at: number;
  aisleZ: number;
  warnDuration?: number;
}

export interface PlotDefinition {
  id: string;
  x: number;
  z: number;
  lane: string;
  claimable?: boolean;
}

export interface PlayableBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface BoxDefinition {
  level: number;
  id: string;
  name: string;
  chalkboardNote?: string;
  introLine?: string;
  outroLine?: string;
  playableBounds?: PlayableBounds;
  unlockedPlants?: string[];
  paths: Array<{ lane: string; points: Vec2[] }>;
  plots: PlotDefinition[];
  goal: Vec2;
  playerStart: Vec2;
  startingSap: number;
  startingRoots: number;
  startingGale?: number;
  waves: WaveEntry[];
  stakes: StakeSchedule[];
  puddles?: PuddleZone[];
  cloches?: ClocheSchedule[];
  rakes?: RakeSchedule[];
  windDraftEnabled?: boolean;
  hasFinaleBloom?: boolean;
}

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  facingX: number;
  facingZ: number;
  galeCharge: number; // 0..100
  galeMax: number;
  sproutCooldown: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirZ: number;
  invulnTimer: number;
  yankStakeId: number | null;
  yankProgress: number; // 0..0.45
  crackClocheId?: number | null;
  crackProgress?: number; // 0..0.6
  yankFlash: number;
  galeFlash: number;
  snipFlash: number;
}

export interface ShotPreview {
  thistle: number;
  sap: number;
}

export interface SoundEvent {
  type:
    | "plant"
    | "reclaim"
    | "runner"
    | "dash"
    | "yank_start"
    | "yank_ok"
    | "yank_close"
    | "yank_cancel"
    | "trowel_slam"
    | "cloche_crack"
    | "snip"
    | "gale"
    | "turf_unlock"
    | "kill"
    | "leak"
    | "win"
    | "lose";
  x?: number;
  z?: number;
}

export interface GameState {
  level: number;
  boxId: string;
  boxName: string;
  chalkboardNote: string;
  introLine: string;
  outroLine: string;
  playableBounds: PlayableBounds;
  unlockedPlants: string[];
  difficulty: DifficultyMode;
  lossAssist: boolean;
  carriedTurf: number;
  traits: RootTraitId[];
  seed: number;
  rng: RngState;
  step: number;
  time: number;
  sap: number;
  roots: number;
  maxRoots: number;
  over: boolean;
  won: boolean;
  killedBy: string | null;
  breachLane: string;
  advice: string;
  lastYankLabel: string;
  player: PlayerState;
  moveInput: Vec2;
  paths: Array<{ lane: string; points: Vec2[] }>;
  plots: SoilPlot[];
  goal: Vec2;
  towers: Tower[];
  runners: BriarRunner[];
  copperStrips: CopperStrip[];
  cloches: GlassCloche[];
  puddles: PuddleZone[];
  windDraft: WindDraft;
  rakes: WeedingRake[];
  enemies: Enemy[];
  stakes: TrowelStake[];
  projectiles: Projectile[];
  pendingSpawns: Array<{ at: number; kind: EnemyKind; pathIndex: number; speedMult: number }>;
  pendingStakes: Array<{ at: number; duration: number; lane?: string; plotId?: string }>;
  pendingCloches: Array<{ at: number; plotId?: string }>;
  pendingRakes: Array<{ at: number; aisleZ: number; warnDuration: number }>;
  windDraftEnabled: boolean;
  hasFinaleBloom: boolean;
  finaleBloomReady: boolean;
  bossPhase2: boolean;
  totalEnemies: number;
  defeatedEnemies: number;
  turfSlowKills: number;
  turfUnlocked: boolean;
  stakesYanked: number;
  closeCallYanks: number;
  trowelImpacts: number;
  towersUprooted: number;
  timesSnipped: number;
  galesUsed: number;
  runnersSprouted: number;
  runnersBurned: number;
  copperStripped: number;
  clochesCracked: number;
  clochesShattered: number;
  sudsCleansed: number;
  upgradesUsed: number;
  rakesSwept: number;
  runnersAnchoredSaved: number;
  reclaimsUsed: number;
  shotsByPlot: Record<string, ShotPreview>;
  events: SoundEvent[];
  nextEntityId: number;
}
