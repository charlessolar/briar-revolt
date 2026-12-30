import Phaser from "phaser";
import {
  getTextSizeMultiplier,
  type FlowState,
  type GameSettings,
} from "../rules/settings";
import {
  BRAMBLE_ANCHOR_RADIUS,
  BRAMBLE_COOLDOWN,
  BRAMBLE_COST,
  BRAMBLE_RANGE,
  CLOCHE_CRACK_DURATION,
  CLOSE_CALL_GALE,
  CLOSE_CALL_WINDOW,
  COPPER_STRIP_DIST,
  COPPER_STRIP_RADIUS,
  PLOT_INTERACT_DIST,
  POD_COOLDOWN,
  POD_COST,
  POD_PROJ_SPEED,
  POD_RANGE,
  RAKE_BAND_HALF_WIDTH,
  RUNNER_BOOST_RADIUS,
  SAFE_YANK_GALE,
  SAP_SNARE_COST,
  SHEAR_BASE_SPEED,
  SPRAYER_INTERVAL,
  SPRAYER_RADIUS,
  STAKE_YANK_DURATION,
  THISTLE_COST,
  THISTLE_RANGE,
  UPGRADE_COST,
  dist,
  distanceToPath,
  effectiveTowerRange,
  getRunnerCost,
  pointToSegmentDist,
} from "../rules/sim";
import {
  FIXED_DT,
  PLANTER_X_MAX,
  PLANTER_X_MIN,
  PLANTER_Y_MAX,
  PLANTER_Y_MIN,
  SOIL_X_MAX,
  SOIL_X_MIN,
  SOIL_Y_MAX,
  SOIL_Y_MIN,
  WORLD_H,
  WORLD_W,
  type GameState,
  type SoilPlot,
} from "../rules/types";
import type { AudioEvent } from "../sound/audio";
import { COLOR_NUM, getDayLight, LIGHT, PALETTE } from "./palette";
import {
  ensureBackdropTexture,
  ensureEntityTextures,
  ensureLightSheet,
  evictBackdropTextures,
  makeSeededRng,
  TEXTURE_KEYS,
} from "./textures";

export interface SceneBridge {
  getState: () => GameState;
  act: (name: string, ...args: unknown[]) => void;
  tick: () => void;
  restart: (seed?: number, level?: number) => void;
  getFlow?: () => FlowState;
  getSettings?: () => GameSettings;
  shouldTick?: () => boolean;
  onTogglePause?: () => void;
  onToggleSpeed?: () => void;
  onToggleMute?: () => void;
  onDangerUpdate?: (danger: number) => void;
  onRestart?: () => void;
  onEndState?: (over: boolean, won: boolean) => void;
  onSoundEvent?: (ev: AudioEvent) => void;
}

interface LearnedMoves {
  thistle: boolean;
  sap: boolean;
  runner: boolean;
  stake: boolean;
  cloche: boolean;
  copper: boolean;
  gale: boolean;
}

interface AmbientFluff {
  x: number;
  z: number;
  vx: number;
  vz: number;
  size: number;
  phase: number;
}

interface TrailPuff {
  x: number;
  z: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface FxParticle {
  active: boolean;
  kind: "pappus" | "dust" | "peat" | "glass";
  x: number;
  z: number;
  vx: number;
  vz: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
  scale: number;
  alpha: number;
  swirlCenter?: { x: number; z: number };
  swirlSpeed?: number;
}

interface ThornLanceVfx {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  life: number;
  maxLife: number;
  tier: number;
}

interface SplashRingVfx {
  x: number;
  z: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: number;
}

interface Row1ButtonSpec {
  id: string;
  label: string;
  action: () => void;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: string;
}

interface FinaleBloomItem {
  x: number;
  z: number;
  kind: "dandelion" | "thistle";
  scale: number;
  phase: number;
}

interface TumblingStake {
  active: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
}

interface FloatingStamp {
  active: boolean;
  x: number;
  z: number;
  text: string;
  color: string;
  border: string;
  life: number;
  maxLife: number;
}

interface GaleWaveVfx {
  active: boolean;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  life: number;
  maxLife: number;
}

interface RoadFluffScar {
  x: number;
  z: number;
  rot: number;
  scale: number;
}

interface UiButton {
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
}

const MAX_PARTICLES = 96;
const MAX_TUMBLING = 6;
const MAX_STAMPS = 6;
const MAX_SCARS = 28;
const HIT_STOP_DURATION = 0.06;

export class PlayScene extends Phaser.Scene {
  private bridge!: SceneBridge;

  // Layered drawing objects matching ART.md depth table
  private backdropImg: Phaser.GameObjects.Image | null = null;
  private lastBackdropKey = "";
  private lastBackdropSig = "";
  private currentLightLevel = -1;
  private lightImg: Phaser.GameObjects.Image | null = null;

  private gfxDecals!: Phaser.GameObjects.Graphics; // depth 36: static fluff scars
  private gfxRunners!: Phaser.GameObjects.Graphics; // depth 42: braided cords & coverage
  private gfxShadows!: Phaser.GameObjects.Graphics; // depth 50: contact shadows
  private gfxRoots!: Phaser.GameObjects.Graphics; // depth 62: Mother Dandelion taproots & crater arcs
  private gfxOverlays!: Phaser.GameObjects.Graphics; // depth 76: stakes rings, hp bars, sight lines
  private gfxVfx!: Phaser.GameObjects.Graphics; // depth 90: gale spiral ribbons, trowel rings, trails
  private gfxAtmos!: Phaser.GameObjects.Graphics; // depth 96: rain, wind drafts, twilight lantern pools
  private gfxHud!: Phaser.GameObjects.Graphics; // depth 100: HUD cards & buttons

  // Pooled sprite caches (zero per-frame Image allocations!)
  private runnerSprites: Phaser.GameObjects.Image[] = [];
  private plotSprites: Phaser.GameObjects.Image[] = [];
  private towerSprites: Phaser.GameObjects.Image[] = [];
  private clocheSprites: Phaser.GameObjects.Image[] = [];
  private enemySprites: Phaser.GameObjects.Image[] = [];
  private jamSprites: Phaser.GameObjects.Image[] = [];
  private stakeSprites: Phaser.GameObjects.Image[] = [];
  private trowelShadowSprites: Phaser.GameObjects.Image[] = [];
  private projSprites: Phaser.GameObjects.Image[] = [];
  private particleSprites: Phaser.GameObjects.Image[] = [];
  private tumbleSprites: Phaser.GameObjects.Image[] = [];
  private ambientSprites: Phaser.GameObjects.Image[] = [];
  private finaleBloomSprites: Phaser.GameObjects.Image[] = [];

  private dandelionSprite!: Phaser.GameObjects.Image;
  private pipCapeSprite!: Phaser.GameObjects.Image;
  private pipBodySprite!: Phaser.GameObjects.Image;
  private restingShearsSprite!: Phaser.GameObjects.Image;

  // Texts (HUD depth 102..105, stamps depth 92, world tags depth 101)
  private hudRow1!: Phaser.GameObjects.Text;
  private hudRow2!: Phaser.GameObjects.Text;
  private bossBarText!: Phaser.GameObjects.Text;
  private finaleBannerText!: Phaser.GameObjects.Text;
  private adviceText!: Phaser.GameObjects.Text;
  private previewText!: Phaser.GameObjects.Text;
  private btnLabels: Phaser.GameObjects.Text[] = [];
  private topSpeedLabel!: Phaser.GameObjects.Text;
  private topMuteLabel!: Phaser.GameObjects.Text;
  private topPauseLabel!: Phaser.GameObjects.Text;
  private craterLabels: Phaser.GameObjects.Text[] = [];
  private worldKeyTags: Phaser.GameObjects.Text[] = [];
  private stampTexts: Phaser.GameObjects.Text[] = [];

  // Visual state & VFX pools
  private buttons: UiButton[] = [];
  private row1Specs: Row1ButtonSpec[] = [];
  private currentRow1Sig = "";
  private refusalText = "";
  private refusalTimer = 0;
  private extraShotCache = new Map<string, { pod: number; bramble: number }>();
  private trail: TrailPuff[] = [];
  private ambientFluff: AmbientFluff[] = [];
  private particles: FxParticle[] = [];
  private nextParticleSlot = 0;
  private tumblingStakes: TumblingStake[] = [];
  private stamps: FloatingStamp[] = [];
  private roadScars: RoadFluffScar[] = [];
  private thornLances: ThornLanceVfx[] = [];
  private splashRings: SplashRingVfx[] = [];
  private lastTowerCooldown = new Map<number, number>();
  private lastPodProjs = new Map<number, { x: number; z: number; radius: number }>();
  private lastSprayerCooldown = new Map<number, number>();
  private finaleBlooms: FinaleBloomItem[] = [];
  private galeWave: GaleWaveVfx = { active: false, x: 0, z: 0, dirX: -1, dirZ: 0, life: 0, maxLife: 0.65 };
  private towerSpawnTimes = new Map<number, number>();
  private enemyDustAccum = new Map<number, number>();
  private fxRng = makeSeededRng(20261230);

  // Camera punch & visual-only hit-stop (never touches rules stepping!)
  private hitStopTimer = 0;
  private shakeTimer = 0;
  private shakeDuration = 0.2;
  private shakeMag = 0;
  private shakeApplied = false;

  // Input & loop bookkeeping
  private keysDown = new Set<string>();
  private lastMoveX = 0;
  private lastMoveZ = 0;
  private accumulator = 0;
  private animTime = 0;
  private ambientTime = 0;
  private speedMult = 1;
  private paused = false;
  private lastObservedStep = 0;
  private lastEventCount = 0;
  private lastOver = false;
  private learned: LearnedMoves = {
    thistle: false,
    sap: false,
    runner: false,
    stake: false,
    cloche: false,
    copper: false,
    gale: false,
  };

  constructor() {
    super("play");
  }

  init(data: { bridge?: SceneBridge }): void {
    if (data?.bridge) this.bridge = data.bridge;
    this.resetViewState();
    this.ambientFluff = Array.from({ length: 14 }, (_, i) => ({
      x: SOIL_X_MIN + ((i * 97 + 41) % (SOIL_X_MAX - SOIL_X_MIN)),
      z: SOIL_Y_MIN + ((i * 73 + 29) % (SOIL_Y_MAX - SOIL_Y_MIN)),
      vx: 10 + (i % 4) * 4,
      vz: -4 + (i % 3) * 4,
      size: 0.65 + (i % 3) * 0.22,
      phase: i * 0.9,
    }));
    const bloomRng = makeSeededRng(60606);
    this.finaleBlooms = Array.from({ length: 24 }, (_, i) => {
      const onRim = i < 10;
      const side = i % 4;
      let bx = SOIL_X_MIN + 30 + bloomRng() * (SOIL_X_MAX - SOIL_X_MIN - 60);
      let bz = SOIL_Y_MIN + 26 + bloomRng() * (SOIL_Y_MAX - SOIL_Y_MIN - 52);
      if (onRim) {
        if (side === 0) bz = PLANTER_Y_MIN + 8 + bloomRng() * 14;
        else if (side === 1) bz = PLANTER_Y_MAX - 16 + bloomRng() * 12;
        else if (side === 2) bx = PLANTER_X_MAX - 12 + bloomRng() * 10;
        else bx = PLANTER_X_MIN + 6 + bloomRng() * 10;
      }
      return {
        x: bx,
        z: bz,
        kind: i % 2 === 0 ? "dandelion" : "thistle",
        scale: onRim ? 0.5 + bloomRng() * 0.22 : 0.42 + bloomRng() * 0.34,
        phase: i * 0.65,
      };
    });
  }

  public resetViewState(): void {
    this.accumulator = 0;
    this.animTime = 0;
    this.keysDown.clear();
    this.lastMoveX = 0;
    this.lastMoveZ = 0;
    this.speedMult = 1;
    this.paused = false;
    this.trail = [];
    this.roadScars = [];
    this.thornLances = [];
    this.splashRings = [];
    this.lastTowerCooldown.clear();
    this.lastPodProjs.clear();
    this.lastSprayerCooldown.clear();
    this.currentRow1Sig = "";
    this.lastObservedStep = 0;
    this.lastEventCount = 0;
    this.lastOver = false;
    this.refusalText = "";
    this.refusalTimer = 0;
    this.extraShotCache.clear();
    this.hitStopTimer = 0;
    this.shakeTimer = 0;
    this.shakeDuration = 0.2;
    this.shakeMag = 0;
    this.shakeApplied = false;
    this.cameras?.main?.centerOn(WORLD_W / 2, WORLD_H / 2);
    this.galeWave.active = false;
    this.towerSpawnTimes.clear();
    this.enemyDustAccum.clear();
    this.fxRng = makeSeededRng(20261230);
    this.learned = {
      thistle: false,
      sap: false,
      runner: false,
      stake: false,
      cloche: false,
      copper: false,
      gale: false,
    };
    this.nextParticleSlot = 0;
    for (const p of this.particles) p.active = false;
    for (const ts of this.tumblingStakes) ts.active = false;
    for (const st of this.stamps) st.active = false;
  }

  public clearHeldKeys(): void {
    this.keysDown.clear();
    if (this.lastMoveX !== 0 || this.lastMoveZ !== 0) {
      this.lastMoveX = 0;
      this.lastMoveZ = 0;
      this.bridge.act("move", 0, 0);
    }
  }

  create(): void {
    ensureEntityTextures(this);

    const state = this.bridge.getState();
    this.lastBackdropSig = `${state.boxId}|${state.level}|${state.chalkboardNote}|${state.paths.length}`;
    this.lastBackdropKey = ensureBackdropTexture(this, state);
    this.backdropImg = this.add
      .image(WORLD_W / 2, WORLD_H / 2, this.lastBackdropKey)
      .setDisplaySize(WORLD_W, WORLD_H)
      .setDepth(0);

    this.gfxDecals = this.add.graphics().setDepth(36);
    this.gfxRunners = this.add.graphics().setDepth(42);
    this.gfxShadows = this.add.graphics().setDepth(50);
    this.gfxRoots = this.add.graphics().setDepth(62);
    this.gfxOverlays = this.add.graphics().setDepth(76);
    this.gfxVfx = this.add.graphics().setDepth(90);

    // Multiply lighting sheet (Layer 95 — crisp warm upper-left morning sun, strictly <= 0.36 alpha!)
    this.currentLightLevel = state.level;
    ensureLightSheet(this, state.level);
    const dayLight = getDayLight(state.level);
    this.lightImg = this.add
      .image(WORLD_W / 2, WORLD_H / 2, TEXTURE_KEYS.lightSheet)
      .setDisplaySize(WORLD_W + 40, WORLD_H + 40)
      .setDepth(95)
      .setBlendMode(Phaser.BlendModes.MULTIPLY)
      .setAlpha(Math.min(0.36, dayLight.alpha));

    this.gfxAtmos = this.add.graphics().setDepth(96);
    this.gfxHud = this.add.graphics().setDepth(100);

    // Reset sprite pool references for fresh scene instance
    this.runnerSprites = [];
    this.plotSprites = [];
    this.towerSprites = [];
    this.clocheSprites = [];
    this.enemySprites = [];
    this.jamSprites = [];
    this.stakeSprites = [];
    this.trowelShadowSprites = [];
    this.projSprites = [];
    this.particleSprites = [];
    this.tumbleSprites = [];
    this.ambientSprites = [];
    this.finaleBloomSprites = [];

    // Hero, Mother Dandelion & Day 6 Win vignette sprites
    this.dandelionSprite = this.add.image(state.goal.x, state.goal.z, TEXTURE_KEYS.dandelionCrown).setDepth(71);
    this.pipCapeSprite = this.add.image(state.player.x, state.player.z, TEXTURE_KEYS.pipCape).setOrigin(0.8, 0.5).setDepth(79);
    this.pipBodySprite = this.add.image(state.player.x, state.player.z, TEXTURE_KEYS.pipBody).setDepth(80);
    this.restingShearsSprite = this.add
      .image(996, 514, TEXTURE_KEYS.propRestingShears)
      .setDepth(78)
      .setVisible(false);

    for (let i = 0; i < this.finaleBlooms.length; i++) {
      this.finaleBloomSprites.push(
        this.add
          .image(0, 0, i % 2 === 0 ? TEXTURE_KEYS.dandelionCrown : TEXTURE_KEYS.propThistleBloom)
          .setDepth(81)
          .setVisible(false),
      );
    }

    // Pre-allocate pooled VFX buffers (feedback.md 20.05)
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      kind: "pappus",
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      rot: 0,
      vrot: 0,
      life: 0,
      maxLife: 1,
      scale: 1,
      alpha: 1,
    }));
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particleSprites.push(
        this.add.image(0, 0, TEXTURE_KEYS.pappusStar).setDepth(89).setVisible(false),
      );
    }

    this.tumblingStakes = Array.from({ length: MAX_TUMBLING }, () => ({
      active: false,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      rot: 0,
      vrot: 0,
      life: 0,
      maxLife: 0.7,
    }));
    for (let i = 0; i < MAX_TUMBLING; i++) {
      this.tumbleSprites.push(
        this.add.image(0, 0, TEXTURE_KEYS.propStake).setDepth(88).setVisible(false),
      );
    }

    for (let i = 0; i < this.ambientFluff.length; i++) {
      this.ambientSprites.push(
        this.add.image(0, 0, TEXTURE_KEYS.pappusStar).setDepth(87).setAlpha(0.45).setVisible(false),
      );
    }

    // Floating botanical stamps (Close-Call Yank, Turf Claimed)
    this.stamps = Array.from({ length: MAX_STAMPS }, () => ({
      active: false,
      x: 0,
      z: 0,
      text: "",
      color: PALETTE.fluffCream,
      border: PALETTE.alertRust,
      life: 0,
      maxLife: 1.25,
    }));
    this.stampTexts = Array.from({ length: MAX_STAMPS }, () =>
      this.add
        .text(0, 0, "", {
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "14px",
          fontStyle: "bold",
          color: PALETTE.fluffCream,
          backgroundColor: PALETTE.sootIron,
          padding: { x: 8, y: 4 },
          align: "center",
        })
        .setOrigin(0.5, 0.5)
        .setDepth(92)
        .setVisible(false),
    );

    // Top-Right HUD (x: 880..1264, y: 12..86) — Top-Left strictly empty!
    this.hudRow1 = this.add
      .text(1252, 21, "", {
        fontFamily: "Georgia, 'Times New Roman', serif",
        fontSize: "15px",
        fontStyle: "bold",
        color: PALETTE.fluffCream,
        align: "right",
      })
      .setOrigin(1, 0)
      .setDepth(104);

    this.hudRow2 = this.add
      .text(890, 65, "", {
        fontFamily: "Georgia, 'Times New Roman', serif",
        fontSize: "12px",
        color: PALETTE.chalkGravel,
        align: "left",
      })
      .setOrigin(0, 0.5)
      .setDepth(104);

    const makeTopBtnLabel = () =>
      this.add
        .text(0, 0, "", {
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "12px",
          fontStyle: "bold",
          color: PALETTE.fluffCream,
          align: "center",
        })
        .setOrigin(0.5, 0.5)
        .setDepth(104);
    this.topSpeedLabel = makeTopBtnLabel();
    this.topMuteLabel = makeTopBtnLabel();
    this.topPauseLabel = makeTopBtnLabel();

    // Master Pruner Boss HP Bar label (x: 880..1264, y: 90..116 — strictly clear of Top-Left & planter!)
    this.bossBarText = this.add
      .text(1072, 103, "", {
        fontFamily: "Georgia, 'Times New Roman', serif",
        fontSize: "12px",
        fontStyle: "bold",
        color: PALETTE.fluffCream,
        align: "center",
      })
      .setOrigin(0.5, 0.5)
      .setDepth(104)
      .setVisible(false);

    // Day 6 Interactive Final Bloom prompt pill above Pip
    this.finaleBannerText = this.add
      .text(0, 0, "[Space] FINAL PUFFBALL GALE — BLOOM THE GREENHOUSE!", {
        fontFamily: "Georgia, 'Times New Roman', serif",
        fontSize: "13px",
        fontStyle: "bold",
        color: PALETTE.sootIron,
        backgroundColor: PALETTE.bloomGold,
        padding: { x: 10, y: 5 },
        align: "center",
      })
      .setOrigin(0.5, 1)
      .setDepth(103)
      .setVisible(false);

    // Advice Pill (x: 836..1264, y: 572..598) — strictly below cedar frame
    this.adviceText = this.add
      .text(1050, 585, "", {
        fontFamily: "Georgia, 'Times New Roman', serif",
        fontSize: "13px",
        fontStyle: "italic",
        color: PALETTE.fluffCream,
        align: "center",
      })
      .setOrigin(0.5, 0.5)
      .setDepth(104);

    // Floating shot-count preview tag (65.05)
    this.previewText = this.add
      .text(0, 0, "", {
        fontFamily: "Georgia, 'Times New Roman', serif",
        fontSize: "13px",
        color: PALETTE.fluffCream,
        backgroundColor: PALETTE.sootIron,
        padding: { x: 7, y: 3 },
        align: "center",
      })
      .setOrigin(0.5, 1)
      .setDepth(101)
      .setVisible(false);

    // Bottom-Right 2-row action bar labels (up to 6 Row 1 + 3 Row 2 = 9 buttons)
    this.btnLabels = [];
    for (let i = 0; i < 9; i++) {
      const t = this.add
        .text(0, 0, "", {
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "13px",
          fontStyle: "bold",
          color: PALETTE.fluffCream,
          align: "center",
          lineSpacing: -1,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(104)
        .setVisible(false);
      this.btnLabels.push(t);
    }

    // Pool of plot labels (crater timer / locked turf progress)
    this.craterLabels = [];
    for (let i = 0; i < 12; i++) {
      const t = this.add
        .text(0, 0, "", {
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "13px",
          fontStyle: "bold",
          color: PALETTE.fluffCream,
          align: "center",
        })
        .setOrigin(0.5, 0.5)
        .setDepth(78)
        .setVisible(false);
      this.craterLabels.push(t);
    }

    // Teach-by-doing world key tags ([1], [2], [E], [Space])
    this.worldKeyTags = [];
    for (let i = 0; i < 4; i++) {
      const t = this.add
        .text(0, 0, "", {
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "13px",
          fontStyle: "bold",
          color: PALETTE.fluffCream,
          backgroundColor: PALETTE.sootIron,
          padding: { x: 6, y: 3 },
          align: "center",
        })
        .setOrigin(0.5, 0.5)
        .setDepth(102)
        .setVisible(false);
      this.worldKeyTags.push(t);
    }

    this.setupButtons();
    this.fit();
    this.scale.on("resize", this.fit, this);

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      const flow = this.bridge.getFlow?.();
      if (flow && flow.screen !== "play") return;
      const worldPt = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      for (const btn of this.buttons) {
        if (worldPt.x >= btn.x && worldPt.x <= btn.x + btn.w && worldPt.y >= btn.y && worldPt.y <= btn.y + btn.h) {
          btn.action();
          return;
        }
      }
      const s = this.bridge.getState();
      if (s.over) {
        this.triggerRestart();
      }
    });

    const preventCodes = new Set([
      "Space",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "ShiftLeft",
      "ShiftRight",
    ]);

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const flow = this.bridge.getFlow?.();
      if (flow && flow.screen !== "play") return;
      if (preventCodes.has(e.code)) e.preventDefault();
      if (e.repeat) return;

      this.keysDown.add(e.code);
      if (e.code === "KeyP" || e.code === "Escape") {
        if (this.bridge.onTogglePause) {
          this.bridge.onTogglePause();
          this.clearHeldKeys();
        } else {
          this.paused = !this.paused;
          if (this.paused) this.clearHeldKeys();
        }
        return;
      }
      if (e.code === "KeyF") {
        if (this.bridge.onToggleSpeed) this.bridge.onToggleSpeed();
        else this.speedMult = this.speedMult === 1 ? 2 : 1;
        return;
      }
      if (e.code === "KeyM") {
        this.bridge.onToggleMute?.();
        return;
      }
      if (e.code === "KeyR") {
        this.triggerRestart();
        return;
      }
      if (this.isPaused()) return;

      if (e.code === "Digit1") this.bridge.act("plant_thistle");
      else if (e.code === "Digit2") this.bridge.act("plant_sap");
      else if (e.code === "Digit3") this.bridge.act("plant_pod");
      else if (e.code === "Digit4") this.bridge.act("plant_bramble");
      else if (e.code === "KeyU") this.bridge.act("upgrade");
      else if (e.code === "KeyX") this.bridge.act("reclaim");
      else if (e.code === "KeyT") this.bridge.act("target_mode");
      else if (e.code === "KeyE") this.bridge.act("sprout");
      else if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyK") this.bridge.act("dash");
      else if (e.code === "Space") this.bridge.act("gale");
      this.syncMoveKeys();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keysDown.delete(e.code);
      const flow = this.bridge.getFlow?.();
      if (flow && flow.screen !== "play") return;
      this.syncMoveKeys();
    };

    const onBlur = () => this.clearHeldKeys();
    const onVisChange = () => {
      if (document.hidden) this.clearHeldKeys();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisChange);

    this.events.once("shutdown", () => {
      this.scale.off("resize", this.fit, this);
      this.input.removeAllListeners("pointerdown");
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisChange);
    });
  }

  private isPaused(): boolean {
    const flow = this.bridge.getFlow?.();
    if (flow) return flow.paused || flow.screen !== "play";
    return this.paused;
  }

  private getSpeedMult(): number {
    return this.bridge.getFlow?.().speedMult ?? this.speedMult;
  }

  private triggerRestart(): void {
    if (this.bridge.onRestart) {
      this.bridge.onRestart();
    } else {
      const s = this.bridge.getState();
      this.resetViewState();
      this.bridge.restart(s.seed, s.level);
    }
  }

  private getUnlockedList(s: GameState): string[] {
    if (Array.isArray(s.unlockedPlants) && s.unlockedPlants.length > 0) return s.unlockedPlants;
    if (s.level >= 4 && s.level < 10) return ["thistle", "sap", "pod", "bramble", "upgrade"];
    if (s.level === 3) return ["thistle", "sap", "pod", "upgrade"];
    if (s.level === 2) return ["thistle", "sap", "pod"];
    return ["thistle", "sap"];
  }

  private triggerRefusal(msg: string): void {
    this.refusalText = msg;
    this.refusalTimer = 1.4;
    this.bridge.onSoundEvent?.({ type: "refused" });
  }

  private triggerUiClick(): void {
    this.bridge.onSoundEvent?.({ type: "ui_click" });
  }

  private hasEmptyPlotNear(s: GameState): boolean {
    return s.plots.some(
      (p) =>
        p.unlocked &&
        p.towerId === null &&
        p.craterTimer <= 0 &&
        dist(s.player.x, s.player.z, p.x, p.z) <= PLOT_INTERACT_DIST,
    );
  }

  private canUpgradeTower(s: GameState, t: GameState["towers"][number]): boolean {
    return (
      t.kind !== "nettle" &&
      (t.tier ?? 1) < 2 &&
      !t.cloched &&
      !s.stakes.some((k) => k.plotId === t.plotId)
    );
  }

  private handlePlantButton(kind: "thistle" | "sap" | "pod" | "bramble", cost: number, actionName: string): void {
    if (this.isPaused()) return;
    const s = this.bridge.getState();
    if (s.over) return;
    if (s.sap < cost) {
      this.triggerRefusal(`Needs ${cost} sap`);
      return;
    }
    if (!this.hasEmptyPlotNear(s)) {
      this.triggerRefusal("Move near an empty bed");
      return;
    }
    this.triggerUiClick();
    this.bridge.act(actionName);
    void kind;
  }

  private estimateExtraPlotShots(s: GameState, plot: SoilPlot, kind: "pod" | "bramble"): number {
    if (s.paths.length === 0) return 0;
    let path = s.paths[0];
    let bestD = Infinity;
    for (const candidate of s.paths) {
      const d = distanceToPath(candidate.points, plot.x, plot.z);
      if (d < bestD) {
        bestD = d;
        path = candidate;
      }
    }
    const pts = path.points;
    const baseRange = kind === "pod" ? POD_RANGE : BRAMBLE_RANGE;
    const range = effectiveTowerRange(s, { kind, x: plot.x, z: plot.z, range: baseRange });
    const maxCooldown = kind === "pod" ? POD_COOLDOWN : BRAMBLE_COOLDOWN;
    const projSpeed = kind === "pod" ? POD_PROJ_SPEED : Infinity;

    let ex = pts[0].x;
    let ez = pts[0].z;
    let wp = 1;
    let cooldown = 0;
    let landed = 0;
    const activeProjs: Array<{ x: number; z: number }> = [];

    for (let step = 0; step < 60 * 40 && wp < pts.length; step++) {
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
      if (wp < pts.length && dist(plot.x, plot.z, ex, ez) <= range && cooldown <= 0) {
        cooldown = maxCooldown;
        if (projSpeed === Infinity) landed++;
        else activeProjs.push({ x: plot.x, z: plot.z });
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

  private getExtraPlotShots(s: GameState, plot: SoilPlot): { pod: number; bramble: number } {
    const key = `${s.boxId}|${s.level}|${plot.id}`;
    const cached = this.extraShotCache.get(key);
    if (cached) return cached;
    const computed = {
      pod: this.estimateExtraPlotShots(s, plot, "pod"),
      bramble: this.estimateExtraPlotShots(s, plot, "bramble"),
    };
    this.extraShotCache.set(key, computed);
    return computed;
  }

  private pruneEntityMaps(s: GameState): void {
    const liveTowerIds = new Set<number>();
    for (const t of s.towers) liveTowerIds.add(t.id);
    for (const id of this.towerSpawnTimes.keys()) {
      if (!liveTowerIds.has(id)) this.towerSpawnTimes.delete(id);
    }
    for (const id of this.lastTowerCooldown.keys()) {
      if (!liveTowerIds.has(id)) this.lastTowerCooldown.delete(id);
    }
    const liveEnemyIds = new Set<number>();
    for (const e of s.enemies) liveEnemyIds.add(e.id);
    for (const id of this.lastSprayerCooldown.keys()) {
      if (!liveEnemyIds.has(id)) this.lastSprayerCooldown.delete(id);
    }
    for (const id of this.enemyDustAccum.keys()) {
      if (!liveEnemyIds.has(id)) this.enemyDustAccum.delete(id);
    }
  }

  private fitLabelInWidth(label: Phaser.GameObjects.Text, maxWidth: number): void {
    label.setScale(1, 1);
    if (label.width > maxWidth && label.width > 0) {
      label.setScale(maxWidth / label.width, 1);
    }
  }

  private rebuildRow1Buttons(s: GameState): void {
    const unlocked = this.getUnlockedList(s);
    const sig = `${s.level}|${unlocked.join(",")}`;
    if (sig === this.currentRow1Sig && this.buttons.length > 0) return;
    this.currentRow1Sig = sig;

    const items: Array<{ id: string; label1: string; label2: string; action: () => void }> = [
      {
        id: "thistle",
        label1: `[1] Thistle ${THISTLE_COST}`,
        label2: `[1] Thistle\n${THISTLE_COST}`,
        action: () => this.handlePlantButton("thistle", THISTLE_COST, "plant_thistle"),
      },
      {
        id: "sap",
        label1: `[2] Sap ${SAP_SNARE_COST}`,
        label2: `[2] Sap\n${SAP_SNARE_COST}`,
        action: () => this.handlePlantButton("sap", SAP_SNARE_COST, "plant_sap"),
      },
    ];
    if (unlocked.includes("pod")) {
      items.push({
        id: "pod",
        label1: `[3] Pod ${POD_COST}`,
        label2: `[3] Pod\n${POD_COST}`,
        action: () => this.handlePlantButton("pod", POD_COST, "plant_pod"),
      });
    }
    if (unlocked.includes("bramble")) {
      items.push({
        id: "bramble",
        label1: `[4] Bramble ${BRAMBLE_COST}`,
        label2: `[4] Bramble\n${BRAMBLE_COST}`,
        action: () => this.handlePlantButton("bramble", BRAMBLE_COST, "plant_bramble"),
      });
    }
    if (unlocked.includes("upgrade")) {
      items.push({
        id: "upgrade",
        label1: `[U] Up ${UPGRADE_COST}`,
        label2: `[U] Up\n${UPGRADE_COST}`,
        action: () => {
          if (this.isPaused()) return;
          const st = this.bridge.getState();
          if (st.over) return;
          const upgradeable = st.towers.filter((t) => this.canUpgradeTower(st, t));
          if (upgradeable.length === 0) {
            this.triggerRefusal("No bed to upgrade");
            return;
          }
          if (st.sap < UPGRADE_COST) {
            this.triggerRefusal(`Needs ${UPGRADE_COST} sap`);
            return;
          }
          const near = upgradeable.some(
            (t) => dist(st.player.x, st.player.z, t.x, t.z) <= PLOT_INTERACT_DIST,
          );
          if (!near) {
            this.triggerRefusal("Move near a clear bed");
            return;
          }
          this.triggerUiClick();
          this.bridge.act("upgrade");
        },
      });
    }
    items.push({
      id: "reclaim",
      label1: `[X] Reclaim`,
      label2: `[X]\nReclaim`,
      action: () => {
        if (this.isPaused()) return;
        const st = this.bridge.getState();
        if (st.over) return;
        const anyTower = st.towers.some((t) => t.kind !== "nettle");
        if (!anyTower) {
          this.triggerRefusal("No bed to reclaim");
          return;
        }
        const nearClear = st.plots.some(
          (p) =>
            p.towerId !== null &&
            !p.cloched &&
            !st.stakes.some((k) => k.plotId === p.id) &&
            dist(st.player.x, st.player.z, p.x, p.z) <= PLOT_INTERACT_DIST,
        );
        if (!nearClear) {
          this.triggerRefusal("Move near a clear bed");
          return;
        }
        this.triggerUiClick();
        this.bridge.act("reclaim");
      },
    });

    const n = items.length;
    let widths: number[];
    let gap = 5;
    const fontSize = n === 3 ? "13px" : "12px";
    if (n === 3) {
      widths = [140, 136, 136];
      gap = 6;
    } else if (n === 4) {
      widths = [103, 102, 102, 102];
      gap = 5;
    } else if (n === 5) {
      widths = [82, 80, 80, 80, 82];
      gap = 5;
    } else {
      widths = [68, 66, 66, 74, 66, 69];
      gap = 3;
    }

    let cursorX = 838;
    this.row1Specs = items.map((it, idx) => {
      const w = widths[idx] ?? 66;
      const spec: Row1ButtonSpec = {
        id: it.id,
        label: n === 3 ? it.label1 : it.label2,
        action: it.action,
        x: cursorX,
        y: 604,
        w,
        h: 46,
        fontSize,
      };
      cursorX += w + gap;
      return spec;
    });

    const row2Buttons: UiButton[] = [
      {
        x: 838,
        y: 656,
        w: 136,
        h: 48,
        action: () => {
          if (this.isPaused()) return;
          const st = this.bridge.getState();
          if (st.over) return;
          const hasObj =
            st.stakes.length > 0 || st.cloches.length > 0 || st.copperStrips.length > 0;
          if (!hasObj) {
            const cost = getRunnerCost(st);
            if (st.player.sproutCooldown > 0) {
              this.triggerRefusal(`Briar cooling (${st.player.sproutCooldown.toFixed(1)}s)`);
              return;
            }
            if (st.sap < cost) {
              this.triggerRefusal(`Needs ${cost} sap`);
              return;
            }
          }
          this.triggerUiClick();
          this.bridge.act("sprout");
        },
      },
      {
        x: 980,
        y: 656,
        w: 126,
        h: 48,
        action: () => {
          if (this.isPaused()) return;
          const st = this.bridge.getState();
          if (st.over) return;
          if (st.player.dashCooldown > 0 || st.player.dashTimer > 0) {
            this.triggerRefusal("Dash cooling down");
            return;
          }
          this.triggerUiClick();
          this.bridge.act("dash");
        },
      },
      {
        x: 1112,
        y: 656,
        w: 150,
        h: 48,
        action: () => {
          if (this.isPaused()) return;
          const st = this.bridge.getState();
          if (st.over) return;
          if (!st.finaleBloomReady && st.player.galeCharge < st.player.galeMax) {
            this.triggerRefusal("Gale not full");
            return;
          }
          this.triggerUiClick();
          this.bridge.act("gale");
        },
      },
      {
        x: 1054,
        y: 44,
        w: 50,
        h: 40,
        action: () => {
          this.triggerUiClick();
          if (this.bridge.onToggleSpeed) this.bridge.onToggleSpeed();
          else this.speedMult = this.speedMult === 1 ? 2 : 1;
        },
      },
      {
        x: 1108,
        y: 44,
        w: 78,
        h: 40,
        action: () => {
          const wasMuted = (this.bridge.getSettings?.()?.masterVolume ?? 80) === 0;
          if (!wasMuted) this.triggerUiClick();
          this.bridge.onToggleMute?.();
          if (wasMuted) this.triggerUiClick();
        },
      },
      {
        x: 1190,
        y: 44,
        w: 66,
        h: 40,
        action: () => {
          this.triggerUiClick();
          if (this.bridge.onTogglePause) {
            this.bridge.onTogglePause();
            this.clearHeldKeys();
          } else {
            this.paused = !this.paused;
            if (this.paused) this.clearHeldKeys();
          }
        },
      },
    ];
    this.buttons = [
      ...this.row1Specs.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h, action: r.action })),
      ...row2Buttons,
    ];
  }

  private setupButtons(): void {
    this.currentRow1Sig = "";
    this.rebuildRow1Buttons(this.bridge.getState());
  }

  private syncMoveKeys(): void {
    const x =
      (this.keysDown.has("KeyD") || this.keysDown.has("ArrowRight") ? 1 : 0) -
      (this.keysDown.has("KeyA") || this.keysDown.has("ArrowLeft") ? 1 : 0);
    const z =
      (this.keysDown.has("KeyS") || this.keysDown.has("ArrowDown") ? 1 : 0) -
      (this.keysDown.has("KeyW") || this.keysDown.has("ArrowUp") ? 1 : 0);
    if (x !== this.lastMoveX || z !== this.lastMoveZ) {
      this.lastMoveX = x;
      this.lastMoveZ = z;
      this.bridge.act("move", x, z);
    }
  }

  private fit(): void {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    const zoom = Math.min(width / WORLD_W, height / WORLD_H);
    cam.setSize(width, height).setZoom(zoom).centerOn(WORLD_W / 2, WORLD_H / 2);
    const res = Math.min(2, Math.max(1, zoom));
    this.hudRow1?.setResolution(res);
    this.hudRow2?.setResolution(res);
    this.topSpeedLabel?.setResolution(res);
    this.topMuteLabel?.setResolution(res);
    this.topPauseLabel?.setResolution(res);
    this.bossBarText?.setResolution(res);
    this.finaleBannerText?.setResolution(res);
    this.adviceText?.setResolution(res);
    this.previewText?.setResolution(res);
    for (const lbl of this.btnLabels) lbl.setResolution(res);
    for (const lbl of this.craterLabels) lbl.setResolution(res);
    for (const lbl of this.worldKeyTags) lbl.setResolution(res);
    for (const lbl of this.stampTexts) lbl.setResolution(res);
  }

  private spawnParticle(cfg: Omit<FxParticle, "active">): void {
    const slot = this.particles[this.nextParticleSlot];
    this.nextParticleSlot = (this.nextParticleSlot + 1) % MAX_PARTICLES;
    slot.active = true;
    slot.kind = cfg.kind;
    slot.x = cfg.x;
    slot.z = cfg.z;
    slot.vx = cfg.vx;
    slot.vz = cfg.vz;
    slot.rot = cfg.rot;
    slot.vrot = cfg.vrot;
    slot.life = cfg.life;
    slot.maxLife = cfg.maxLife;
    slot.scale = cfg.scale;
    slot.alpha = cfg.alpha;
    slot.swirlCenter = cfg.swirlCenter;
    slot.swirlSpeed = cfg.swirlSpeed;
  }

  private spawnTumblingStake(x: number, z: number): void {
    const slot = this.tumblingStakes.find((t) => !t.active) ?? this.tumblingStakes[0];
    slot.active = true;
    slot.x = x;
    slot.z = z - 8;
    slot.vx = (this.fxRng() > 0.5 ? 1 : -1) * (95 + this.fxRng() * 45);
    slot.vz = -210 - this.fxRng() * 55;
    slot.rot = 0;
    slot.vrot = (slot.vx >= 0 ? 1 : -1) * 11;
    slot.life = 0.78;
    slot.maxLife = 0.78;
  }

  private spawnStamp(text: string, x: number, z: number, color: string, border: string): void {
    const slot = this.stamps.find((t) => !t.active) ?? this.stamps[0];
    slot.active = true;
    slot.x = Math.max(SOIL_X_MIN + 115, Math.min(SOIL_X_MAX - 115, x));
    slot.z = Math.max(SOIL_Y_MIN + 36, Math.min(SOIL_Y_MAX - 36, z));
    slot.text = text;
    slot.color = color;
    slot.border = border;
    slot.life = 1.45;
    slot.maxLife = 1.45;
  }

  private addRoadFluffScar(x: number, z: number): void {
    if (this.roadScars.length >= MAX_SCARS) this.roadScars.shift();
    this.roadScars.push({
      x: x + (this.fxRng() - 0.5) * 32,
      z: z + (this.fxRng() - 0.5) * 26,
      rot: this.fxRng() * Math.PI * 2,
      scale: 0.7 + this.fxRng() * 0.6,
    });
  }

  private handleSoundEvents(s: GameState, calm: boolean): boolean {
    let triggeredHitStop = false;
    if (s.events.length < this.lastEventCount) {
      this.lastEventCount = 0;
    }
    for (let i = this.lastEventCount; i < s.events.length; i++) {
      const ev = s.events[i];
      this.bridge.onSoundEvent?.(ev);
      const ex = ev.x ?? s.player.x;
      const ez = ev.z ?? s.player.z;

      if (ev.type === "gale") {
        // Determine blast heading (Pip's facing, defaulting left if neutral for dramatic showcase)
        const fMag = Math.hypot(s.player.facingX, s.player.facingZ);
        const dirX = fMag > 0.05 ? s.player.facingX / fMag : -1;
        const dirZ = fMag > 0.05 ? s.player.facingZ / fMag : 0;
        this.galeWave = { active: true, x: ex, z: ez, dirX, dirZ, life: 0.62, maxLife: 0.62 };

        if (!calm) {
          // 60ms visual-only hit-stop (never stacks; rules continue uninterrupted!)
          this.hitStopTimer = Math.max(this.hitStopTimer, HIT_STOP_DURATION);
          this.shakeTimer = Math.max(this.shakeTimer, 0.22);
          this.shakeDuration = 0.22;
          this.shakeMag = Math.max(this.shakeMag, 7);
          triggeredHitStop = true;

          // Swirling pappus seed burst
          for (let k = 0; k < 28; k++) {
            const ang = (k / 28) * Math.PI * 2 + this.fxRng() * 0.25;
            const spd = 120 + this.fxRng() * 190;
            this.spawnParticle({
              kind: "pappus",
              x: ex + Math.cos(ang) * 14,
              z: ez + Math.sin(ang) * 14,
              vx: Math.cos(ang) * spd + dirX * 95,
              vz: Math.sin(ang) * spd + dirZ * 65,
              rot: this.fxRng() * Math.PI * 2,
              vrot: (this.fxRng() - 0.5) * 9,
              life: 0.6 + this.fxRng() * 0.5,
              maxLife: 1.1,
              scale: 0.8 + this.fxRng() * 0.65,
              alpha: 0.95,
              swirlCenter: { x: ex, z: ez },
              swirlSpeed: (k % 2 === 0 ? 1 : -1) * (4.2 + this.fxRng() * 2.5),
            });
          }
          for (let k = 0; k < 4; k++) {
            this.addRoadFluffScar(ex + dirX * (20 + k * 24), ez + dirZ * (15 + k * 16));
          }
        }
      } else if (ev.type === "yank_close") {
        this.spawnStamp(`UNDER THE BLADE! +${CLOSE_CALL_GALE} GALE`, ex, ez - 36, PALETTE.brassGlint, PALETTE.alertRust);
        if (!calm) {
          this.spawnTumblingStake(ex, ez);
          this.shakeTimer = Math.max(this.shakeTimer, 0.14);
          this.shakeDuration = 0.14;
          this.shakeMag = Math.max(this.shakeMag, 4.5);
          for (let k = 0; k < 10; k++) {
            const ang = this.fxRng() * Math.PI * 2;
            this.spawnParticle({
              kind: k % 2 === 0 ? "pappus" : "dust",
              x: ex,
              z: ez,
              vx: Math.cos(ang) * (55 + this.fxRng() * 75),
              vz: Math.sin(ang) * (55 + this.fxRng() * 75),
              rot: ang,
              vrot: 4,
              life: 0.42 + this.fxRng() * 0.25,
              maxLife: 0.67,
              scale: 0.75 + this.fxRng() * 0.4,
              alpha: 0.9,
            });
          }
        }
      } else if (ev.type === "yank_ok") {
        this.spawnStamp(`STAKE YANKED! +${SAFE_YANK_GALE} GALE`, ex, ez - 34, PALETTE.fluffCream, PALETTE.mossBright);
        if (!calm) this.spawnTumblingStake(ex, ez);
      } else if (ev.type === "trowel_slam") {
        if (!calm) {
          this.shakeTimer = Math.max(this.shakeTimer, 0.2);
          this.shakeDuration = 0.2;
          this.shakeMag = Math.max(this.shakeMag, 6.5);
          for (let k = 0; k < 14; k++) {
            const ang = (k / 14) * Math.PI * 2 + this.fxRng() * 0.3;
            const spd = 75 + this.fxRng() * 110;
            this.spawnParticle({
              kind: k % 3 === 0 ? "dust" : "peat",
              x: ex,
              z: ez,
              vx: Math.cos(ang) * spd,
              vz: Math.sin(ang) * spd - 35,
              rot: this.fxRng() * Math.PI * 2,
              vrot: (this.fxRng() - 0.5) * 12,
              life: 0.48 + this.fxRng() * 0.25,
              maxLife: 0.73,
              scale: 0.75 + this.fxRng() * 0.55,
              alpha: 0.95,
            });
          }
        }
      } else if (ev.type === "snip" && !calm) {
        this.shakeTimer = Math.max(this.shakeTimer, 0.12);
        this.shakeDuration = 0.12;
        this.shakeMag = Math.max(this.shakeMag, 4.5);
        for (let k = 0; k < 8; k++) {
          const ang = this.fxRng() * Math.PI * 2;
          this.spawnParticle({
            kind: "pappus",
            x: ex,
            z: ez,
            vx: Math.cos(ang) * (50 + this.fxRng() * 65),
            vz: Math.sin(ang) * (50 + this.fxRng() * 65),
            rot: ang,
            vrot: 6,
            life: 0.38,
            maxLife: 0.38,
            scale: 0.7,
            alpha: 0.9,
          });
        }
      } else if (ev.type === "kill" && !calm) {
        for (let k = 0; k < 6; k++) {
          const ang = this.fxRng() * Math.PI * 2;
          this.spawnParticle({
            kind: "dust",
            x: ex,
            z: ez,
            vx: Math.cos(ang) * (40 + this.fxRng() * 55),
            vz: Math.sin(ang) * (40 + this.fxRng() * 55),
            rot: ang,
            vrot: 3,
            life: 0.32 + this.fxRng() * 0.18,
            maxLife: 0.5,
            scale: 0.65 + this.fxRng() * 0.4,
            alpha: 0.8,
          });
        }
      } else if (ev.type === "cloche_crack") {
        this.spawnStamp("CLOCHE CRACKED!", ex, ez - 36, PALETTE.glassTint, PALETTE.fluffCream);
        this.splashRings.push({
          x: ex,
          z: ez,
          maxRadius: 115,
          life: 0.36,
          maxLife: 0.36,
          color: COLOR_NUM.glassTint,
        });
        if (!calm) {
          this.shakeTimer = Math.max(this.shakeTimer, 0.14);
          this.shakeDuration = 0.14;
          this.shakeMag = Math.max(this.shakeMag, 4.0);
          for (let k = 0; k < 14; k++) {
            const ang = (k / 14) * Math.PI * 2 + this.fxRng() * 0.3;
            const spd = 70 + this.fxRng() * 130;
            this.spawnParticle({
              kind: "glass",
              x: ex,
              z: ez,
              vx: Math.cos(ang) * spd,
              vz: Math.sin(ang) * spd - 30,
              rot: this.fxRng() * Math.PI * 2,
              vrot: (this.fxRng() - 0.5) * 14,
              life: 0.45 + this.fxRng() * 0.25,
              maxLife: 0.7,
              scale: 0.7 + this.fxRng() * 0.55,
              alpha: 0.96,
            });
          }
        }
      } else if (ev.type === "turf_unlock") {
        this.spawnStamp("WILD TURF CLAIMED!", ex, ez - 36, PALETTE.mossLit, PALETTE.fluffCream);
      } else if (ev.type === "runner" && !calm) {
        this.addRoadFluffScar(ex, ez);
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          this.spawnParticle({
            kind: "pappus",
            x: ex + Math.cos(ang) * 18,
            z: ez + Math.sin(ang) * 18,
            vx: Math.cos(ang) * 42,
            vz: Math.sin(ang) * 42,
            rot: ang,
            vrot: 3,
            life: 0.45,
            maxLife: 0.45,
            scale: 0.65,
            alpha: 0.85,
          });
        }
      } else if (ev.type === "plant" && !calm) {
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2 + this.fxRng() * 0.4;
          this.spawnParticle({
            kind: "peat",
            x: ex,
            z: ez,
            vx: Math.cos(ang) * 48,
            vz: Math.sin(ang) * 48 - 20,
            rot: ang,
            vrot: 8,
            life: 0.32,
            maxLife: 0.32,
            scale: 0.7,
            alpha: 0.9,
          });
        }
      }
    }
    this.lastEventCount = s.events.length;
    return triggeredHitStop;
  }

  private stepVfx(dt: number, calm: boolean): void {
    if (this.galeWave.active) {
      this.galeWave.life -= dt;
      if (this.galeWave.life <= 0) this.galeWave.active = false;
    }

    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt;
      if (this.trail[i].life <= 0) this.trail.splice(i, 1);
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      if (p.swirlCenter && p.swirlSpeed && !calm) {
        const dx = p.x - p.swirlCenter.x;
        const dz = p.z - p.swirlCenter.z;
        const tangAngle = Math.atan2(dz, dx) + Math.PI / 2;
        p.vx += Math.cos(tangAngle) * p.swirlSpeed * 35 * dt;
        p.vz += Math.sin(tangAngle) * p.swirlSpeed * 35 * dt;
      }
      if (p.kind === "peat") {
        p.vz += 320 * dt;
      } else {
        p.vx *= Math.pow(0.28, dt);
        p.vz *= Math.pow(0.28, dt);
      }
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.rot += p.vrot * dt;
    }

    for (const ts of this.tumblingStakes) {
      if (!ts.active) continue;
      ts.life -= dt;
      if (ts.life <= 0) {
        ts.active = false;
        continue;
      }
      ts.vz += 540 * dt;
      ts.x += ts.vx * dt;
      ts.z += ts.vz * dt;
      ts.rot += ts.vrot * dt;
    }

    for (const st of this.stamps) {
      if (!st.active) continue;
      st.life -= dt;
      if (st.life <= 0) {
        st.active = false;
        continue;
      }
      st.z -= 22 * dt;
    }

    for (let i = this.thornLances.length - 1; i >= 0; i--) {
      this.thornLances[i].life -= dt;
      if (this.thornLances[i].life <= 0) this.thornLances.splice(i, 1);
    }

    for (let i = this.splashRings.length - 1; i >= 0; i--) {
      this.splashRings[i].life -= dt;
      if (this.splashRings[i].life <= 0) this.splashRings.splice(i, 1);
    }
  }

  private ensurePoolSize(
    pool: Phaser.GameObjects.Image[],
    needed: number,
    defaultKey: string,
    depth: number,
  ): void {
    while (pool.length < needed) {
      pool.push(this.add.image(0, 0, defaultKey).setDepth(depth).setVisible(false));
    }
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.1);
    const settings = this.bridge.getSettings?.();
    const calm = settings?.reducedMotion ?? false;
    const flow = this.bridge.getFlow?.();
    const shouldStep = this.bridge.shouldTick
      ? this.bridge.shouldTick()
      : !this.paused && !this.bridge.getState().over;

    if (!calm && flow?.screen === "title") {
      this.ambientTime += dt;
      for (const m of this.ambientFluff) {
        m.x += m.vx * dt;
        m.z += (m.vz + Math.sin(this.ambientTime * 1.4 + m.phase) * 6) * dt;
        if (m.x > SOIL_X_MAX - 8) m.x = SOIL_X_MIN + 8;
        if (m.z < SOIL_Y_MIN + 8) m.z = SOIL_Y_MAX - 8;
        if (m.z > SOIL_Y_MAX - 8) m.z = SOIL_Y_MIN + 8;
      }
    }

    // Always advance fixed rules uninterrupted — visual hit-stop only holds drawing!
    if (shouldStep) {
      this.accumulator += dt * this.getSpeedMult();
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 5) {
        this.bridge.tick();
        const st = this.bridge.getState();
        if (!calm && st.player.dashTimer > 0) {
          this.trail.push({
            x: st.player.x,
            z: st.player.z,
            life: 0.24,
            maxLife: 0.24,
            scale: 0.9 + this.fxRng() * 0.35,
          });
        }
        this.accumulator -= FIXED_DT;
        steps++;
      }
    } else {
      this.accumulator = 0;
    }

    if (this.refusalTimer > 0) {
      this.refusalTimer = Math.max(0, this.refusalTimer - dt);
      if (this.refusalTimer === 0) this.refusalText = "";
    }

    const s = this.bridge.getState();
    if (s.step === 0 && s.time === 0 && this.lastObservedStep > 0) {
      this.learned = {
        thistle: false,
        sap: false,
        runner: false,
        stake: false,
        cloche: false,
        copper: false,
        gale: false,
      };
      this.trail = [];
      this.roadScars = [];
      this.thornLances = [];
      this.splashRings = [];
      this.lastTowerCooldown.clear();
      this.lastPodProjs.clear();
      this.lastSprayerCooldown.clear();
      this.currentRow1Sig = "";
      this.refusalText = "";
      this.refusalTimer = 0;
      this.extraShotCache.clear();
      this.lastEventCount = 0;
      this.hitStopTimer = 0;
      this.shakeTimer = 0;
      this.shakeDuration = 0.2;
      this.shakeMag = 0;
      this.shakeApplied = false;
      this.cameras.main?.centerOn(WORLD_W / 2, WORLD_H / 2);
      this.galeWave.active = false;
      this.towerSpawnTimes.clear();
      this.enemyDustAccum.clear();
      for (const p of this.particles) p.active = false;
      for (const ts of this.tumblingStakes) ts.active = false;
      for (const st of this.stamps) st.active = false;
    }
    this.lastObservedStep = s.step;

    this.pruneEntityMaps(s);

    // Refresh static cached backdrop or lighting sheet only when day/box/note/paths change
    const backdropSig = `${s.boxId}|${s.level}|${s.chalkboardNote}|${s.paths.length}`;
    if (backdropSig !== this.lastBackdropSig && this.backdropImg) {
      const oldKey = this.lastBackdropKey;
      const nextKey = ensureBackdropTexture(this, s);
      this.lastBackdropSig = backdropSig;
      if (nextKey !== oldKey) {
        this.lastBackdropKey = nextKey;
        this.backdropImg.setTexture(nextKey).setDisplaySize(WORLD_W, WORLD_H);
        if (oldKey && this.textures.exists(oldKey)) {
          this.textures.remove(oldKey);
        }
        evictBackdropTextures(this, nextKey);
      }
    }
    if (s.level !== this.currentLightLevel && this.lightImg) {
      this.currentLightLevel = s.level;
      ensureLightSheet(this, s.level);
      const dayLight = getDayLight(s.level);
      this.lightImg.setAlpha(Math.min(0.36, dayLight.alpha));
    }

    if (s.towers.some((t) => t.kind === "thistle")) this.learned.thistle = true;
    if (s.towers.some((t) => t.kind === "sap")) this.learned.sap = true;
    if (s.runnersSprouted > 0) this.learned.runner = true;
    if (s.stakesYanked > 0) this.learned.stake = true;
    if (s.clochesCracked > 0) this.learned.cloche = true;
    if (s.copperStripped > 0) this.learned.copper = true;
    if (s.galesUsed > 0) this.learned.gale = true;

    const triggeredHitStop = this.handleSoundEvents(s, calm);

    if (!s.over && (!flow || flow.screen === "play")) {
      const leadProgress = s.enemies.reduce((b, e) => Math.max(b, e.progress), 0);
      const danger = Math.min(
        1,
        (s.stakes.length > 0 ? 0.55 : 0) + (leadProgress > 0.55 ? (leadProgress - 0.55) * 1.8 : 0),
      );
      this.bridge.onDangerUpdate?.(danger);
    }

    if (s.over !== this.lastOver) {
      this.lastOver = s.over;
      if (s.over) this.clearHeldKeys();
      this.bridge.onEndState?.(s.over, s.won);
    }

    // Visual hit-stop: draw the peak impact frame immediately, then hold visual clock for 60ms!
    if (this.hitStopTimer > 0 && !triggeredHitStop && !calm) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    if (shouldStep) {
      this.animTime += dt * this.getSpeedMult();
      this.stepVfx(dt, calm);

      // Periodic chalk dust puffs under marching unjammed Brass Shears
      if (!calm) {
        for (const e of s.enemies) {
          if (e.jamTimer > 0) continue;
          const acc = (this.enemyDustAccum.get(e.id) ?? 0) + dt;
          if (acc >= 0.26) {
            this.enemyDustAccum.set(e.id, 0);
            this.spawnParticle({
              kind: "dust",
              x: e.x - 4 + (this.fxRng() - 0.5) * 6,
              z: e.z + 10,
              vx: (this.fxRng() - 0.5) * 20,
              vz: -8 - this.fxRng() * 10,
              rot: this.fxRng() * Math.PI * 2,
              vrot: 2,
              life: 0.34,
              maxLife: 0.34,
              scale: 0.45 + this.fxRng() * 0.22,
              alpha: 0.55,
            });
          } else {
            this.enemyDustAccum.set(e.id, acc);
          }
        }
      }
    }

    // Brief subtle camera punch on Gale / Trowel Slam / Snip (disabled under reducedMotion)
    const cam = this.cameras.main;
    if (!calm && this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer / Math.max(0.01, this.shakeDuration);
      const ox = Math.sin(this.shakeTimer * 78) * this.shakeMag * decay;
      const oy = Math.cos(this.shakeTimer * 96) * this.shakeMag * 0.72 * decay;
      cam.centerOn(WORLD_W / 2 + ox, WORLD_H / 2 + oy);
      this.shakeApplied = true;
    } else if (this.shakeApplied) {
      cam.centerOn(WORLD_W / 2, WORLD_H / 2);
      this.shakeApplied = false;
    }

    this.drawWorld(s, calm);
  }

  private drawBraidedCord(
    g: Phaser.GameObjects.Graphics,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    alpha: number,
  ): void {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 6) return;
    const nx = -dz / len;
    const nz = dx / len;
    const segs = Math.max(8, Math.ceil(len / 10));

    // Subtle ground contact under braided root cord
    g.lineStyle(5, COLOR_NUM.sootIron, 0.32 * alpha);
    g.beginPath();
    g.moveTo(ax + 2, az + 3);
    g.lineTo(bx + 2, bz + 3);
    g.strokePath();

    // Strand A (mossBright)
    g.lineStyle(3.2, COLOR_NUM.mossBright, 0.92 * alpha);
    g.beginPath();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const wave = Math.sin(t * Math.PI * 6) * 3.4;
      const px = ax + dx * t + nx * wave;
      const pz = az + dz * t + nz * wave;
      if (i === 0) g.moveTo(px, pz);
      else g.lineTo(px, pz);
    }
    g.strokePath();

    // Strand B (fluffCream intertwined opposite phase)
    g.lineStyle(2.0, COLOR_NUM.fluffCream, 0.9 * alpha);
    g.beginPath();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const wave = -Math.sin(t * Math.PI * 6) * 3.4;
      const px = ax + dx * t + nx * wave;
      const pz = az + dz * t + nz * wave;
      if (i === 0) g.moveTo(px, pz);
      else g.lineTo(px, pz);
    }
    g.strokePath();
  }

  private drawGaleSpiralRibbons(
    g: Phaser.GameObjects.Graphics,
    gx: number,
    gz: number,
    dirX: number,
    dirZ: number,
    frac: number,
  ): void {
    const baseAngle = Math.atan2(dirZ, dirX);
    const fade = Math.max(0, 1 - frac * frac);
    const reach = 74 + frac * 164;

    // 4 sweeping opaque cream wind ribbons curling outward (no additive neon!)
    for (let r = 0; r < 4; r++) {
      const spread = (r - 1.5) * 0.42;
      const ang0 = baseAngle + spread;
      const steps = 16;
      const drawArc = () => {
        g.beginPath();
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const distR = 14 + t * reach;
          const curl = Math.sin(t * Math.PI * 1.65 + r) * (14 + t * 24) * (r % 2 === 0 ? 1 : -1);
          const a = ang0 + t * 0.35 * (r % 2 === 0 ? 1 : -1);
          const px = gx + Math.cos(a) * distR - Math.sin(a) * curl;
          const pz = gz + Math.sin(a) * distR + Math.cos(a) * curl;
          if (i === 0) g.moveTo(px, pz);
          else g.lineTo(px, pz);
        }
        g.strokePath();
      };
      g.lineStyle(9 * (1 - frac * 0.45), COLOR_NUM.sootIron, 0.35 * fade);
      drawArc();
      g.lineStyle(6 * (1 - frac * 0.45), COLOR_NUM.fluffCream, 0.92 * fade);
      drawArc();
    }

    // Crisp outer gust ring
    g.lineStyle(4.5 * fade + 1.5, COLOR_NUM.fluffCream, 0.78 * fade);
    g.strokeCircle(gx, gz, 64 + frac * 172);
    g.lineStyle(1.4, COLOR_NUM.sootIron, 0.28 * fade);
    g.strokeCircle(gx, gz, 67 + frac * 172);
  }

  private drawWorld(s: GameState, calm: boolean): void {
    const flow = this.bridge.getFlow?.();
    const settings = this.bridge.getSettings?.();
    const screen = flow?.screen ?? (s.over ? (s.won ? "win" : "loss") : this.paused ? "pause" : "play");
    const inPlay = screen === "play" && !s.over;
    const textScale = settings ? Math.min(1.28, getTextSizeMultiplier(settings.textSize)) : 1;
    this.hudRow1.setFontSize(Math.round(15 * textScale));
    this.hudRow2.setFontSize(Math.max(12, Math.round(12 * textScale)));
    this.adviceText.setFontSize(Math.round(13 * textScale));

    this.gfxDecals.clear();
    this.gfxRunners.clear();
    this.gfxShadows.clear();
    this.gfxRoots.clear();
    this.gfxOverlays.clear();
    this.gfxVfx.clear();
    this.gfxAtmos.clear();
    this.gfxHud.clear();

    this.rebuildRow1Buttons(s);

    // Depth 36: Persistent Wild Turf Overgrowth spilling neatly over box rim (carriedTurf + unlocked claimables)
    const unlockedClaimable = s.plots.filter((p) => p.claimable && p.unlocked).length;
    const overgrowthUnits = s.carriedTurf + unlockedClaimable + (s.won && (s.level === 6 || s.hasFinaleBloom) ? 6 : 0);
    const overgrowthCount = Math.min(28, 3 + overgrowthUnits * 3);
    const ovRng = makeSeededRng(19001 + s.level * 131);
    for (let i = 0; i < overgrowthCount; i++) {
      const side = i % 3; // top, bottom, right rim (keep left entry gates clean!)
      let ox = PLANTER_X_MIN + 60 + ovRng() * (PLANTER_X_MAX - PLANTER_X_MIN - 120);
      let oy = side === 0 ? PLANTER_Y_MIN + 4 : PLANTER_Y_MAX - 10;
      if (side === 2) {
        ox = PLANTER_X_MAX - 6;
        oy = PLANTER_Y_MIN + 40 + ovRng() * (PLANTER_Y_MAX - PLANTER_Y_MIN - 80);
      }
      // Keep clear of Day 2 top east-railing gate near x=1085
      if (s.level === 2 && side === 0 && Math.abs(ox - 1085) < 55) ox -= 95;
      const rad = 7 + ovRng() * 7;
      this.gfxDecals.fillStyle(COLOR_NUM.sootIron, 0.55);
      this.gfxDecals.fillCircle(ox + 2, oy + 2, rad + 1.4);
      this.gfxDecals.fillStyle(i % 2 === 0 ? COLOR_NUM.oliveMoss : COLOR_NUM.mossBright, 0.96);
      this.gfxDecals.fillCircle(ox, oy, rad);
      this.gfxDecals.fillStyle(COLOR_NUM.mossLit, 0.72);
      this.gfxDecals.fillCircle(ox - 2, oy - 2, rad * 0.52);
      if (i % 3 === 0) {
        this.gfxDecals.fillStyle(COLOR_NUM.plumThistle, 0.94);
        this.gfxDecals.fillCircle(ox + 3, oy - 2, 4.2);
        this.gfxDecals.fillStyle(COLOR_NUM.plumLit, 0.85);
        this.gfxDecals.fillCircle(ox + 2, oy - 3, 2.2);
      }
    }

    // Depth 36: Rain Puddles (Day 4 +35px range boost) with specular sheen & concentric rain ripples
    for (const pud of s.puddles) {
      this.gfxDecals.fillStyle(COLOR_NUM.sootIron, 0.45);
      this.gfxDecals.fillEllipse(pud.x, pud.z, pud.radius * 1.48, pud.radius * 0.96);
      this.gfxDecals.fillStyle(COLOR_NUM.puddleSlate, 0.62);
      this.gfxDecals.fillEllipse(pud.x, pud.z, pud.radius * 1.38, pud.radius * 0.88);
      this.gfxDecals.fillStyle(COLOR_NUM.glassTint, 0.25);
      this.gfxDecals.fillEllipse(pud.x - pud.radius * 0.16, pud.z - pud.radius * 0.12, pud.radius * 0.72, pud.radius * 0.34);
      this.gfxDecals.lineStyle(1.6, COLOR_NUM.sootIron, 0.75);
      this.gfxDecals.strokeEllipse(pud.x, pud.z, pud.radius * 1.38, pud.radius * 0.88);

      const ripPhase = calm ? 0.5 : (this.animTime * 0.9 + (pud.x % 17) * 0.13) % 1;
      const ripAlpha = calm ? 0.35 : (1 - ripPhase) * 0.55;
      this.gfxDecals.lineStyle(1.4, COLOR_NUM.fluffCream, ripAlpha);
      this.gfxDecals.strokeEllipse(pud.x + 8, pud.z + 2, 12 + ripPhase * 34, 7 + ripPhase * 18);
    }

    // Depth 36: Subtle persistent dandelion fluff specks settled on chalk gravel
    for (const scar of this.roadScars) {
      this.gfxDecals.fillStyle(COLOR_NUM.fluffCream, 0.72);
      this.gfxDecals.fillCircle(scar.x, scar.z, 2.2 * scar.scale);
      this.gfxDecals.fillCircle(scar.x + Math.cos(scar.rot) * 5, scar.z + Math.sin(scar.rot) * 5, 1.5 * scar.scale);
    }

    // Depth 36: Gleaming oxidized Copper Tape strips laid by Copper-Tape Rollers
    for (const strip of s.copperStrips) {
      const nearPip = dist(s.player.x, s.player.z, strip.x, strip.z) <= COPPER_STRIP_DIST;
      const sw = 54;
      const sh = 18;
      this.gfxDecals.fillStyle(COLOR_NUM.sootIron, 0.45);
      this.gfxDecals.fillRoundedRect(strip.x - sw / 2 + 2, strip.z - sh / 2 + 3, sw, sh, 3);
      this.gfxDecals.fillStyle(COLOR_NUM.copperBody, 0.95);
      this.gfxDecals.fillRoundedRect(strip.x - sw / 2, strip.z - sh / 2, sw, sh, 3);
      this.gfxDecals.fillStyle(COLOR_NUM.copperGlint, 0.72);
      this.gfxDecals.fillRect(strip.x - sw / 2 + 4, strip.z - sh / 2 + 3, sw - 12, 4);
      this.gfxDecals.fillStyle(COLOR_NUM.copperVerdigris, 0.78);
      this.gfxDecals.fillCircle(strip.x + 12, strip.z + 4, 4.2);
      this.gfxDecals.fillCircle(strip.x - 14, strip.z + 3, 3.2);
      this.gfxDecals.lineStyle(1.8, COLOR_NUM.sootIron, 0.92);
      this.gfxDecals.strokeRoundedRect(strip.x - sw / 2, strip.z - sh / 2, sw, sh, 3);
      if (nearPip && inPlay) {
        this.gfxRunners.lineStyle(2.2, COLOR_NUM.copperGlint, 0.85);
        this.gfxRunners.strokeCircle(strip.x, strip.z, COPPER_STRIP_RADIUS * 0.68);
      }
    }

    // Depth 37: Weeding Rake Warning Lane (telegraphed rust-iron danger band!)
    for (const rake of s.rakes) {
      if (!rake.active && rake.warnTime > 0) {
        const frac = Math.max(0, Math.min(1, rake.warnTime / Math.max(0.1, rake.maxWarn)));
        const pulseA = calm ? 0.24 : 0.16 + Math.sin(this.animTime * 16) * 0.08;
        const topY = rake.aisleZ - RAKE_BAND_HALF_WIDTH;
        const bandH = RAKE_BAND_HALF_WIDTH * 2;
        this.gfxRunners.fillStyle(COLOR_NUM.alertRust, pulseA);
        this.gfxRunners.fillRect(SOIL_X_MIN, topY, SOIL_X_MAX - SOIL_X_MIN, bandH);
        this.gfxRunners.lineStyle(2.5, COLOR_NUM.alertRust, 0.9);
        this.gfxRunners.lineBetween(SOIL_X_MIN, topY, SOIL_X_MAX, topY);
        this.gfxRunners.lineBetween(SOIL_X_MIN, topY + bandH, SOIL_X_MAX, topY + bandH);
        // Progress bar along top edge showing impending sweep
        this.gfxRunners.fillStyle(COLOR_NUM.brassGlint, 0.82);
        this.gfxRunners.fillRect(SOIL_X_MIN, topY, (SOIL_X_MAX - SOIL_X_MIN) * (1 - frac), 4);
        // Trembling iron rake head preview on left edge
        const jx = calm ? 0 : Math.sin(this.animTime * 42) * 2.5;
        this.gfxRunners.fillStyle(COLOR_NUM.ironBracket, 0.95);
        this.gfxRunners.fillRect(SOIL_X_MIN + 6 + jx, topY + 12, 10, bandH - 24);
        this.gfxRunners.lineStyle(2, COLOR_NUM.sootIron, 0.95);
        this.gfxRunners.strokeRect(SOIL_X_MIN + 6 + jx, topY + 12, 10, bandH - 24);
        for (let ty = topY + 18; ty < topY + bandH - 14; ty += 16) {
          this.gfxRunners.lineStyle(2.8, COLOR_NUM.alertRust, 1);
          this.gfxRunners.lineBetween(SOIL_X_MIN + 16 + jx, ty, SOIL_X_MIN + 30 + jx, ty);
        }
      }
    }

    // Coverage highlight & shot-count preview (65.05) when Pip stands near an empty unlocked plot
    let previewPlot = null as (typeof s.plots)[number] | null;
    let previewDist = PLOT_INTERACT_DIST;
    for (const p of s.plots) {
      if (!p.unlocked || p.towerId !== null || p.craterTimer > 0) continue;
      const d = dist(s.player.x, s.player.z, p.x, p.z);
      if (d <= previewDist) {
        previewDist = d;
        previewPlot = p;
      }
    }
    if (previewPlot && inPlay) {
      this.gfxRunners.fillStyle(COLOR_NUM.plumLit, 0.08);
      this.gfxRunners.fillCircle(previewPlot.x, previewPlot.z, THISTLE_RANGE);
      this.gfxRunners.lineStyle(2, COLOR_NUM.fluffCream, 0.52);
      this.gfxRunners.strokeCircle(previewPlot.x, previewPlot.z, THISTLE_RANGE);
      for (const path of s.paths) {
        for (let i = 0; i < path.points.length - 1; i++) {
          const a = path.points[i];
          const b = path.points[i + 1];
          const segLen = dist(a.x, a.z, b.x, b.z);
          const samples = Math.max(2, Math.ceil(segLen / 18));
          this.gfxRunners.lineStyle(6, COLOR_NUM.plumLit, 0.55);
          for (let k = 0; k < samples; k++) {
            const t0 = k / samples;
            const t1 = (k + 1) / samples;
            const mx = a.x + (b.x - a.x) * ((t0 + t1) / 2);
            const mz = a.z + (b.z - a.z) * ((t0 + t1) / 2);
            if (pointToSegmentDist(previewPlot.x, previewPlot.z, mx, mz, mx, mz) <= THISTLE_RANGE) {
              this.gfxRunners.lineBetween(
                a.x + (b.x - a.x) * t0,
                a.z + (b.z - a.z) * t0,
                a.x + (b.x - a.x) * t1,
                a.z + (b.z - a.z) * t1,
              );
            }
          }
        }
      }
      const preview = s.shotsByPlot[previewPlot.id] ?? { thistle: 0, sap: 0 };
      const unlocked = this.getUnlockedList(s);
      const hasPod = unlocked.includes("pod");
      const hasBramble = unlocked.includes("bramble");
      let text = `[1] ${preview.thistle} shots  |  [2] ${preview.sap} shots`;
      if (hasPod || hasBramble) {
        const extra = this.getExtraPlotShots(s, previewPlot);
        const parts: string[] = [];
        if (hasPod) {
          parts.push(`[3] Pod ${POD_COST}: ${extra.pod} shots`);
        }
        if (hasBramble) {
          parts.push(`[4] Bram ${BRAMBLE_COST}: ${extra.bramble} shots`);
        }
        text += `\n${parts.join("  |  ")}`;
      }
      const pxPreview = Math.max(SOIL_X_MIN + 115, Math.min(SOIL_X_MAX - 115, previewPlot.x));
      const pyPreview = Math.max(SOIL_Y_MIN + (hasPod || hasBramble ? 52 : 34), previewPlot.z - 36);
      this.previewText
        .setText(text)
        .setPosition(pxPreview, pyPreview)
        .setVisible(true);
    } else {
      this.previewText.setVisible(false);
    }

    // Depth 40..42: Briar Runners + braided root cords + Bramble anchor root lines + copper shield ward
    this.ensurePoolSize(this.runnerSprites, s.runners.length, TEXTURE_KEYS.briarPatch, 41);
    for (let i = 0; i < this.runnerSprites.length; i++) {
      const spr = this.runnerSprites[i];
      if (i >= s.runners.length) {
        spr.setVisible(false);
        continue;
      }
      const r = s.runners[i];
      const alpha = Math.max(0.38, r.ttl / r.maxTtl);
      spr
        .setPosition(r.x, r.z)
        .setDisplaySize(r.radius * 2.15, r.radius * 2.15)
        .setRotation((r.id * 1.13) % (Math.PI * 2))
        .setAlpha(alpha)
        .setVisible(true);

      this.gfxRunners.lineStyle(
        r.anchored ? 3.2 : 2.2,
        r.copperShield ? COLOR_NUM.copperGlint : r.galeGranted ? COLOR_NUM.mossBright : COLOR_NUM.fluffCream,
        0.78 * alpha,
      );
      this.gfxRunners.strokeCircle(r.x, r.z, r.radius);

      if (r.anchored) {
        // Hooked anchor pegs gripping gravel (safe from Weeding Rake!)
        for (let k = 0; k < 4; k++) {
          const ang = k * (Math.PI / 2) + Math.PI / 4;
          const ax = r.x + Math.cos(ang) * (r.radius - 4);
          const az = r.z + Math.sin(ang) * (r.radius - 4);
          this.gfxRunners.fillStyle(COLOR_NUM.mossLit, 0.95);
          this.gfxRunners.fillCircle(ax, az, 4.2);
          this.gfxRunners.lineStyle(1.6, COLOR_NUM.sootIron, 1);
          this.gfxRunners.strokeCircle(ax, az, 4.2);
        }
      }

      for (const t of s.towers) {
        if (t.kind === "nettle") continue;
        const d = dist(r.x, r.z, t.x, t.z);
        if (t.kind === "bramble" && d <= BRAMBLE_ANCHOR_RADIUS) {
          // Thick anchor root tether from Creeping Bramble to protected runner
          this.gfxRunners.lineStyle(6.0, COLOR_NUM.sootIron, 0.55 * alpha);
          this.gfxRunners.lineBetween(t.x, t.z, r.x, r.z);
          this.gfxRunners.lineStyle(3.4, COLOR_NUM.mossLit, 0.95 * alpha);
          this.gfxRunners.lineBetween(t.x, t.z, r.x, r.z);
        } else if (d <= RUNNER_BOOST_RADIUS) {
          this.drawBraidedCord(this.gfxRunners, r.x, r.z, t.x, t.z, alpha);
        }
      }
    }

    // Depth 50..62: Soil plots, shadows, crater countdown, and locked turf pocket (+ dark Turf pill!)
    this.ensurePoolSize(this.plotSprites, s.plots.length, TEXTURE_KEYS.plotPeat, 60);
    let labelIdx = 0;
    for (let i = 0; i < this.plotSprites.length; i++) {
      const spr = this.plotSprites[i];
      if (i >= s.plots.length) {
        spr.setVisible(false);
        continue;
      }
      const plot = s.plots[i];
      spr.setPosition(plot.x, plot.z).setVisible(true);
      if (plot.claimable && !plot.unlocked) {
        spr.setTexture(TEXTURE_KEYS.plotTurfLocked);
        if (labelIdx < this.craterLabels.length) {
          const lx = plot.x;
          const ly = plot.z + 36;
          // Dark high-contrast pill behind "Turf x/2" label (Phase 6 polish #2)
          this.gfxOverlays.fillStyle(COLOR_NUM.sootIron, 0.92);
          this.gfxOverlays.fillRoundedRect(lx - 40, ly - 11, 80, 22, 6);
          this.gfxOverlays.lineStyle(1.4, COLOR_NUM.chalkCurb, 0.9);
          this.gfxOverlays.strokeRoundedRect(lx - 40, ly - 11, 80, 22, 6);
          this.craterLabels[labelIdx++]
            .setText(`Turf ${s.turfSlowKills}/2`)
            .setPosition(lx, ly)
            .setColor(PALETTE.fluffCream)
            .setVisible(true);
        }
      } else if (plot.craterTimer > 0) {
        spr.setTexture(TEXTURE_KEYS.plotCrater);
        const frac = Math.max(0, plot.craterTimer / 8.0);
        this.gfxRoots.lineStyle(4, COLOR_NUM.alertRust, 0.95);
        this.gfxRoots.beginPath();
        this.gfxRoots.arc(plot.x, plot.z, 23, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
        this.gfxRoots.strokePath();
        if (labelIdx < this.craterLabels.length) {
          this.craterLabels[labelIdx++]
            .setText(`${Math.ceil(plot.craterTimer)}s`)
            .setPosition(plot.x, plot.z)
            .setColor(PALETTE.brassGlint)
            .setVisible(true);
        }
      } else {
        spr.setTexture(TEXTURE_KEYS.plotPeat);
      }
    }
    for (; labelIdx < this.craterLabels.length; labelIdx++) {
      this.craterLabels[labelIdx].setVisible(false);
    }

    // Mother Dandelion contact shadow + 5 visible spreading taproots (snap to stubs as roots 5 -> 0!)
    this.gfxShadows.fillStyle(COLOR_NUM.sootIron, LIGHT.shadowAlpha);
    this.gfxShadows.fillEllipse(
      s.goal.x + LIGHT.shadowDx + 2,
      s.goal.z + LIGHT.shadowDy + 4,
      78,
      62,
    );
    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI * 0.78 + i * (Math.PI * 0.39);
      const alive = i < s.roots;
      // Extended gnarled taproots to 50px (Phase 6 polish #2)
      const len = alive ? 50 : 18;
      const midAng = ang + (i % 2 === 0 ? 0.17 : -0.17);
      const mx = s.goal.x + Math.cos(midAng) * (len * 0.56);
      const mz = s.goal.z + Math.sin(midAng) * (len * 0.56);
      const ex = s.goal.x + Math.cos(ang) * len;
      const ez = s.goal.z + Math.sin(ang) * len;

      // Ground shadow under taproot
      this.gfxShadows.lineStyle(alive ? 7 : 5, COLOR_NUM.sootIron, 0.25);
      this.gfxShadows.beginPath();
      this.gfxShadows.moveTo(s.goal.x + 3, s.goal.z + 5);
      this.gfxShadows.lineTo(mx + 3, mz + 5);
      this.gfxShadows.lineTo(ex + 3, ez + 5);
      this.gfxShadows.strokePath();

      // Thick curling root ink outline
      this.gfxRoots.lineStyle(alive ? 8.5 : 6.5, COLOR_NUM.sootIron, 1);
      this.gfxRoots.beginPath();
      this.gfxRoots.moveTo(s.goal.x, s.goal.z);
      this.gfxRoots.lineTo(mx, mz);
      this.gfxRoots.lineTo(ex, ez);
      this.gfxRoots.strokePath();

      // Root fill (living bark/olive vs trimmed dark stub)
      this.gfxRoots.lineStyle(alive ? 5.2 : 3.6, alive ? COLOR_NUM.mossBright : COLOR_NUM.barkMid, 1);
      this.gfxRoots.beginPath();
      this.gfxRoots.moveTo(s.goal.x, s.goal.z);
      this.gfxRoots.lineTo(mx, mz);
      this.gfxRoots.lineTo(ex, ez);
      this.gfxRoots.strokePath();

      // Tiny fork rootlet if alive
      if (alive) {
        this.gfxRoots.lineStyle(2.6, COLOR_NUM.mossDark, 0.95);
        this.gfxRoots.lineBetween(mx, mz, mx + Math.cos(ang + 0.55) * 14, mz + Math.sin(ang + 0.55) * 14);
      } else {
        // Trimmed flat dark cut mark
        this.gfxRoots.fillStyle(COLOR_NUM.alertRust, 0.85);
        this.gfxRoots.fillCircle(ex, ez, 2.5);
      }
    }
    const goalSway = !calm ? Math.sin(this.animTime * 2.1 + this.ambientTime * 1.4) * 0.03 : 0;
    this.dandelionSprite
      .setPosition(s.goal.x, s.goal.z)
      .setRotation(goalSway)
      .setScale(0.95 + (s.roots / Math.max(1, s.maxRoots)) * 0.08);

    // Depth 70: Towers (Thistle, Sap Snare, Snap-Pod, Creeping Bramble, Nettle) + Tier-2 crown + thorn-lance
    this.ensurePoolSize(this.towerSprites, s.towers.length, TEXTURE_KEYS.towerThistle, 70);
    for (let i = 0; i < this.towerSprites.length; i++) {
      const spr = this.towerSprites[i];
      if (i >= s.towers.length) {
        spr.setVisible(false);
        continue;
      }
      const t = s.towers[i];
      if (!this.towerSpawnTimes.has(t.id)) {
        this.towerSpawnTimes.set(t.id, this.animTime);
      }
      const age = this.animTime - (this.towerSpawnTimes.get(t.id) ?? 0);
      const pop = !calm && age < 0.22 ? 0.55 + Math.sin((age / 0.22) * (Math.PI * 0.65)) * 0.55 : 1;

      // Detect Creeping Bramble attack firing to spawn brief piercing thorn-lance beam!
      const prevCd = this.lastTowerCooldown.get(t.id) ?? 0;
      if (t.kind === "bramble" && t.cooldown > prevCd + 0.3 && t.targetId !== null) {
        const foe = s.enemies.find((e) => e.id === t.targetId);
        if (foe) {
          const dx = foe.x - t.x;
          const dz = foe.z - t.z;
          const dlen = Math.hypot(dx, dz) || 1;
          const dirX = dx / dlen;
          const dirZ = dz / dlen;
          let maxLen = effectiveTowerRange(s, t);
          for (const cl of s.cloches) {
            const along = (cl.x - t.x) * dirX + (cl.z - t.z) * dirZ;
            const perp = Math.abs((cl.x - t.x) * -dirZ + (cl.z - t.z) * dirX);
            if (along > 0 && along < maxLen && perp <= 28) maxLen = along;
          }
          this.thornLances.push({
            ax: t.x,
            az: t.z,
            bx: t.x + dirX * maxLen,
            bz: t.z + dirZ * maxLen,
            life: 0.22,
            maxLife: 0.22,
            tier: t.tier ?? 1,
          });
        }
      }
      this.lastTowerCooldown.set(t.id, t.cooldown);

      // Contact shadow (+6, +8)
      this.gfxShadows.fillStyle(COLOR_NUM.sootIron, LIGHT.shadowAlpha);
      this.gfxShadows.fillEllipse(
        t.x + LIGHT.shadowDx,
        t.z + LIGHT.shadowDy + 4,
        t.kind === "nettle" ? 30 : t.tier === 2 ? 46 : 40,
        t.kind === "nettle" ? 20 : t.tier === 2 ? 32 : 28,
      );

      // Tier-2 Upgrade distinct botanical double-petal crown ring (cream + lit petal, NO brass!)
      if (t.tier === 2) {
        const crownCol = t.kind === "thistle" || t.kind === "pod" ? COLOR_NUM.plumLit : COLOR_NUM.mossLit;
        this.gfxRoots.lineStyle(4.2, COLOR_NUM.sootIron, 0.85);
        this.gfxRoots.strokeCircle(t.x, t.z, 27);
        this.gfxRoots.lineStyle(2.4, COLOR_NUM.fluffCream, 0.96);
        this.gfxRoots.strokeCircle(t.x, t.z, 27);
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + (calm ? 0 : this.animTime * 0.45);
          const rx = t.x + Math.cos(ang) * 28;
          const rz = t.z + Math.sin(ang) * 28;
          this.gfxRoots.fillStyle(k % 2 === 0 ? COLOR_NUM.fluffCream : crownCol, 0.96);
          this.gfxRoots.fillCircle(rx, rz, 4.2);
          this.gfxRoots.lineStyle(1.2, COLOR_NUM.sootIron, 0.95);
          this.gfxRoots.strokeCircle(rx, rz, 4.2);
        }
      }

      // Subtle puddle range-boost shimmer ring only on sap/bramble matching sim.ts proximity
      if (
        (t.kind === "sap" || t.kind === "bramble") &&
        s.puddles.some((pd) => dist(t.x, t.z, pd.x, pd.z) <= pd.radius + 26)
      ) {
        this.gfxRunners.lineStyle(1.6, COLOR_NUM.glassTint, 0.55);
        this.gfxRunners.strokeCircle(t.x, t.z, 31);
      }

      const texKey =
        t.kind === "thistle"
          ? TEXTURE_KEYS.towerThistle
          : t.kind === "sap"
            ? TEXTURE_KEYS.towerSap
            : t.kind === "pod"
              ? TEXTURE_KEYS.towerPod
              : t.kind === "bramble"
                ? TEXTURE_KEYS.towerBramble
                : TEXTURE_KEYS.towerNettle;
      const idleBreath = !calm ? Math.sin(this.animTime * 3.1 + t.id * 1.4) * 0.03 : 0;
      const fireKick =
        !calm && t.maxCooldown > 0 && t.cooldown / t.maxCooldown > 0.8 ? 0.14 : 0;
      const nettleAlpha = t.ttl !== null && t.ttl < 2 ? Math.max(0.32, t.ttl / 2) : 1;
      const nettleShrink = t.ttl !== null && t.ttl < 2 ? 0.72 + (t.ttl / 2) * 0.28 : 1;
      const tierBoost = t.tier === 2 ? 1.09 : 1;

      spr
        .setTexture(texKey)
        .setPosition(t.x, t.z - fireKick * 12)
        .setScale(
          (pop + idleBreath + fireKick) * nettleShrink * tierBoost,
          (pop - idleBreath + fireKick * 0.6) * nettleShrink * tierBoost,
        )
        .setAlpha(nettleAlpha)
        .setVisible(true);

      if (t.targetMode === "lock") {
        this.gfxOverlays.lineStyle(2, COLOR_NUM.brassGlint, 0.95);
        this.gfxOverlays.strokeRect(t.x - 24, t.z - 24, 48, 48);
      }

      if (t.targetId !== null) {
        const foe = s.enemies.find((e) => e.id === t.targetId);
        if (foe) {
          this.gfxOverlays.lineStyle(
            t.targetMode === "lock" ? 1.8 : 1.1,
            t.targetMode === "lock" ? COLOR_NUM.brassGlint : COLOR_NUM.fluffCream,
            0.38,
          );
          this.gfxOverlays.lineBetween(t.x, t.z, foe.x, foe.z);
        }
      }
    }

    // Active piercing Bramble thorn-lance VFX beams
    for (const lance of this.thornLances) {
      const a = Math.max(0, lance.life / lance.maxLife);
      this.gfxVfx.lineStyle(lance.tier >= 2 ? 10 * a + 2 : 7.5 * a + 1.5, COLOR_NUM.sootIron, 0.65 * a);
      this.gfxVfx.lineBetween(lance.ax, lance.az, lance.bx, lance.bz);
      this.gfxVfx.lineStyle(lance.tier >= 2 ? 5.5 * a + 1 : 4.2 * a + 1, COLOR_NUM.mossLit, 0.96 * a);
      this.gfxVfx.lineBetween(lance.ax, lance.az, lance.bx, lance.bz);
      this.gfxVfx.lineStyle(1.8 * a + 0.6, COLOR_NUM.fluffCream, 0.92 * a);
      this.gfxVfx.lineBetween(lance.ax, lance.az, lance.bx, lance.bz);
    }

    // Glass Cloches sealing beds + crack fissures + hold-[E] crack progress arc
    const renderedClochePlots = new Set<string>();
    const clocheEntries: Array<{ id: number; x: number; z: number; crackFrac: number }> = [];
    for (const cl of s.cloches) {
      renderedClochePlots.add(cl.plotId);
      clocheEntries.push({
        id: cl.id,
        x: cl.x,
        z: cl.z,
        crackFrac: Math.min(1, cl.crackProgress / Math.max(0.01, cl.maxCrack || CLOCHE_CRACK_DURATION)),
      });
    }
    for (const p of s.plots) {
      if (p.cloched && !renderedClochePlots.has(p.id)) {
        clocheEntries.push({ id: -1, x: p.x, z: p.z, crackFrac: 0 });
      }
    }
    this.ensurePoolSize(this.clocheSprites, clocheEntries.length, TEXTURE_KEYS.propCloche, 74);
    for (let i = 0; i < this.clocheSprites.length; i++) {
      const spr = this.clocheSprites[i];
      if (i >= clocheEntries.length) {
        spr.setVisible(false);
        continue;
      }
      const cl = clocheEntries[i];
      spr.setPosition(cl.x, cl.z - 4).setVisible(true);

      // Visible glass crack fissures & progress arc when Pip holds [E]
      if (cl.crackFrac > 0.02) {
        this.gfxOverlays.lineStyle(2.0, COLOR_NUM.sootIron, 0.85);
        this.gfxOverlays.lineBetween(cl.x - 4, cl.z - 20, cl.x + 2, cl.z - 6);
        if (cl.crackFrac > 0.35) {
          this.gfxOverlays.lineBetween(cl.x + 2, cl.z - 6, cl.x - 10, cl.z + 6);
        }
        if (cl.crackFrac > 0.65) {
          this.gfxOverlays.lineBetween(cl.x + 2, cl.z - 6, cl.x + 12, cl.z + 4);
        }
        this.gfxOverlays.lineStyle(5, COLOR_NUM.sootIron, 0.8);
        this.gfxOverlays.beginPath();
        this.gfxOverlays.arc(cl.x, cl.z, 34, -Math.PI / 2, -Math.PI / 2 + cl.crackFrac * Math.PI * 2);
        this.gfxOverlays.strokePath();
        this.gfxOverlays.lineStyle(3.2, COLOR_NUM.glassTint, 1);
        this.gfxOverlays.beginPath();
        this.gfxOverlays.arc(cl.x, cl.z, 34, -Math.PI / 2, -Math.PI / 2 + cl.crackFrac * Math.PI * 2);
        this.gfxOverlays.strokePath();
      }
    }

    // Enemies (Walking Brass Shears, Copper Rollers, Soap Sprayers + suds ring, Master Pruner P1 & twin P2!)
    this.ensurePoolSize(this.enemySprites, s.enemies.length, TEXTURE_KEYS.enemyShearsOpen, 72);
    this.ensurePoolSize(this.jamSprites, s.enemies.length, TEXTURE_KEYS.fluffJam, 75);
    for (let i = 0; i < this.enemySprites.length; i++) {
      const spr = this.enemySprites[i];
      const jamSpr = this.jamSprites[i];
      if (i >= s.enemies.length) {
        spr.setVisible(false);
        jamSpr.setVisible(false);
        continue;
      }
      const e = s.enemies[i];
      const jammed = e.jamTimer > 0;
      const openFrame = !jammed && Math.floor(this.animTime * 9 + e.id * 1.37) % 2 === 0;
      const bobY = !calm && !jammed ? Math.abs(Math.sin(this.animTime * 9 + e.id * 1.37)) * 3.2 : 0;

      const path = s.paths[e.pathIndex] ?? s.paths[0];
      const wp = path?.points[Math.min(e.waypointIndex, (path.points.length ?? 1) - 1)];
      const heading = wp && dist(e.x, e.z, wp.x, wp.z) > 1 ? Math.atan2(wp.z - e.z, wp.x - e.x) : 0;

      // Soap Sprayer translucent cleansing suds ring trigger & pulsing bubbles
      if (e.kind === "sprayer") {
        const scd = e.sprayCooldown ?? SPRAYER_INTERVAL;
        const prevScd = this.lastSprayerCooldown.get(e.id) ?? SPRAYER_INTERVAL;
        if (scd > prevScd + 0.8) {
          this.splashRings.push({
            x: e.x,
            z: e.z,
            maxRadius: SPRAYER_RADIUS,
            life: 0.45,
            maxLife: 0.45,
            color: COLOR_NUM.sudsWhite,
          });
        }
        this.lastSprayerCooldown.set(e.id, scd);
        if (scd < 0.7 || scd > SPRAYER_INTERVAL - 0.5) {
          this.gfxRunners.fillStyle(COLOR_NUM.sudsWhite, 0.14);
          this.gfxRunners.fillCircle(e.x, e.z, SPRAYER_RADIUS * 0.72);
          this.gfxRunners.lineStyle(1.8, COLOR_NUM.sudsWhite, 0.55);
          this.gfxRunners.strokeCircle(e.x, e.z, SPRAYER_RADIUS * 0.72);
        }
      }

      const isBoss = e.kind === "pruner";
      const isBlade = e.kind === "pruner_blade";
      this.gfxShadows.fillStyle(COLOR_NUM.sootIron, LIGHT.shadowAlpha);
      this.gfxShadows.fillEllipse(
        e.x + LIGHT.shadowDx,
        e.z + LIGHT.shadowDy + 4,
        isBoss ? 72 : isBlade ? 50 : 38,
        isBoss ? 36 : isBlade ? 26 : 22,
      );

      const texKey =
        e.kind === "roller"
          ? TEXTURE_KEYS.enemyRoller
          : e.kind === "sprayer"
            ? TEXTURE_KEYS.enemySprayer
            : isBoss
              ? openFrame
                ? TEXTURE_KEYS.enemyPrunerOpen
                : TEXTURE_KEYS.enemyPrunerClosed
              : isBlade
                ? TEXTURE_KEYS.enemyPrunerBlade
                : openFrame
                  ? TEXTURE_KEYS.enemyShearsOpen
                  : TEXTURE_KEYS.enemyShearsClosed;

      spr
        .setTexture(texKey)
        .setPosition(e.x, e.z - bobY)
        .setRotation(e.kind === "shears" || isBoss || isBlade ? heading : 0)
        .setScale(isBoss ? 1.05 : isBlade ? 1.0 : e.kind === "shears" ? 0.96 : 1)
        .setVisible(true);

      if (jammed) {
        jamSpr
          .setPosition(e.x + Math.cos(heading) * (isBoss ? 18 : 9), e.z + Math.sin(heading) * (isBoss ? 18 : 9) - bobY)
          .setRotation(heading * 0.3)
          .setScale(isBoss ? 1.35 : 1)
          .setVisible(true);
      } else {
        jamSpr.setVisible(false);
      }

      // Crisp HP bar + armor pips above enemy
      const barW = isBoss ? 68 : isBlade ? 48 : 38;
      const barY = isBoss ? e.z - 46 : e.z - 28;
      const hpFrac = Math.max(0, e.hp / e.maxHp);
      this.gfxOverlays.fillStyle(COLOR_NUM.sootIron, 0.92);
      this.gfxOverlays.fillRect(e.x - barW / 2, barY, barW, 6);
      this.gfxOverlays.fillStyle(
        jammed ? COLOR_NUM.fluffCream : e.slowTimer > 0 ? COLOR_NUM.mossBright : isBoss ? COLOR_NUM.antiqueBrass : COLOR_NUM.alertRust,
        1,
      );
      this.gfxOverlays.fillRect(e.x - barW / 2 + 1, barY + 1, (barW - 2) * hpFrac, 4);
      if (e.armor > 0) {
        const pipCount = Math.min(4, Math.max(1, Math.round(e.armor / 2)));
        for (let p = 0; p < pipCount; p++) {
          const pxPip = e.x - barW / 2 + 4 + p * 8;
          this.gfxOverlays.fillStyle(COLOR_NUM.ironGlint, 1);
          this.gfxOverlays.fillCircle(pxPip, barY - 4, 2.8);
          this.gfxOverlays.lineStyle(1, COLOR_NUM.sootIron, 1);
          this.gfxOverlays.strokeCircle(pxPip, barY - 4, 2.8);
        }
      }
    }

    // Active sweeping forged-iron Weeding Rake crossing the aisle
    for (const rake of s.rakes) {
      if (!rake.active) continue;
      const topY = rake.aisleZ - RAKE_BAND_HALF_WIDTH;
      const bandH = RAKE_BAND_HALF_WIDTH * 2;
      const rx = rake.sweepX;
      // Handle shaft trailing behind rake
      this.gfxVfx.lineStyle(10, COLOR_NUM.sootIron, 0.9);
      this.gfxVfx.lineBetween(rx, rake.aisleZ, rx - 150, rake.aisleZ);
      this.gfxVfx.lineStyle(6, COLOR_NUM.cedarTop, 1);
      this.gfxVfx.lineBetween(rx, rake.aisleZ, rx - 150, rake.aisleZ);
      // Heavy iron crossbar + sharp metal tines
      this.gfxVfx.fillStyle(COLOR_NUM.ironBracket, 1);
      this.gfxVfx.fillRect(rx - 7, topY + 6, 14, bandH - 12);
      this.gfxVfx.lineStyle(2.5, COLOR_NUM.sootIron, 1);
      this.gfxVfx.strokeRect(rx - 7, topY + 6, 14, bandH - 12);
      for (let ty = topY + 14; ty <= topY + bandH - 14; ty += 16) {
        this.gfxVfx.lineStyle(4, COLOR_NUM.sootIron, 1);
        this.gfxVfx.lineBetween(rx + 7, ty, rx + 26, ty);
        this.gfxVfx.lineStyle(2, COLOR_NUM.ironGlint, 1);
        this.gfxVfx.lineBetween(rx + 7, ty - 0.8, rx + 24, ty - 0.8);
      }
    }

    // Brass Target-Stakes + shrinking ring + giant Diving Trowel shadow + yank progress ring
    this.ensurePoolSize(this.stakeSprites, s.stakes.length, TEXTURE_KEYS.propStake, 73);
    this.ensurePoolSize(this.trowelShadowSprites, s.stakes.length, TEXTURE_KEYS.trowelShadow, 86);
    for (let i = 0; i < this.stakeSprites.length; i++) {
      const stSpr = this.stakeSprites[i];
      const shSpr = this.trowelShadowSprites[i];
      if (i >= s.stakes.length) {
        stSpr.setVisible(false);
        shSpr.setVisible(false);
        continue;
      }
      const stake = s.stakes[i];
      const frac = Math.max(0, stake.timeLeft / stake.maxTime);
      const isCloseCall = stake.timeLeft < CLOSE_CALL_WINDOW;
      const ringColor = isCloseCall ? COLOR_NUM.alertRust : COLOR_NUM.antiqueBrass;
      const urgentJit = !calm && isCloseCall ? Math.sin(this.animTime * 42 + stake.id) * 1.8 : 0;

      // Ground contact shadow under stake
      this.gfxShadows.fillStyle(COLOR_NUM.sootIron, LIGHT.shadowAlpha);
      this.gfxShadows.fillEllipse(stake.x + LIGHT.shadowDx, stake.z + LIGHT.shadowDy + 8, 22, 12);

      // Shrinking warning ring (antiqueBrass -> alertRust under 1.4s)
      const pulseW = isCloseCall ? 4.8 + Math.sin(this.animTime * 14) * 1.2 : 3.6;
      this.gfxOverlays.lineStyle(pulseW, ringColor, 0.95);
      this.gfxOverlays.strokeCircle(stake.x, stake.z, 22 + frac * 24);
      if (isCloseCall) {
        this.gfxOverlays.lineStyle(1.6, COLOR_NUM.fluffCream, 0.65);
        this.gfxOverlays.strokeCircle(stake.x, stake.z, 26 + frac * 24);
      }

      // Towering Diving Trowel silhouette shadow growing overhead from upper-right
      const dropEase = 1 - Math.pow(frac, 1.4);
      shSpr
        .setPosition(stake.x + (1 - dropEase) * 85 + 16, stake.z - (1 - dropEase) * 120 - 44)
        .setRotation(0.38)
        .setScale(0.62 + dropEase * 0.56)
        .setAlpha(0.24 + dropEase * 0.36)
        .setVisible(true);

      stSpr
        .setPosition(stake.x + urgentJit, stake.z - 14)
        .setScale(isCloseCall ? 1.06 : 1)
        .setVisible(true);

      // Active 0.45s Stake Yank ring
      if (s.player.yankStakeId === stake.id) {
        const yankFrac = Math.min(1, s.player.yankProgress / STAKE_YANK_DURATION);
        this.gfxOverlays.lineStyle(5, COLOR_NUM.fluffCream, 1);
        this.gfxOverlays.beginPath();
        this.gfxOverlays.arc(stake.x, stake.z, 40, -Math.PI / 2, -Math.PI / 2 + yankFrac * Math.PI * 2);
        this.gfxOverlays.strokePath();
      }
    }

    // Projectiles (bur, sap, chunky pod + splash ring on pod detonation)
    const alivePodIds = new Set<number>();
    this.ensurePoolSize(this.projSprites, s.projectiles.length, TEXTURE_KEYS.projBur, 79);
    for (let i = 0; i < this.projSprites.length; i++) {
      const spr = this.projSprites[i];
      if (i >= s.projectiles.length) {
        spr.setVisible(false);
        continue;
      }
      const p = s.projectiles[i];
      if (p.kind === "pod") {
        alivePodIds.add(p.id);
        this.lastPodProjs.set(p.id, { x: p.x, z: p.z, radius: p.splashRadius ?? 28 });
      }
      this.gfxShadows.fillStyle(COLOR_NUM.sootIron, 0.2);
      this.gfxShadows.fillCircle(p.x + 7, p.z + 9, p.kind === "pod" ? 8 : p.kind === "sap" ? 6 : 4);
      spr
        .setTexture(
          p.kind === "sap"
            ? TEXTURE_KEYS.projSap
            : p.kind === "pod"
              ? TEXTURE_KEYS.projPod
              : TEXTURE_KEYS.projBur,
        )
        .setPosition(p.x, p.z)
        .setRotation(Math.atan2(p.vz, p.vx))
        .setVisible(true);
    }
    for (const [podId, info] of this.lastPodProjs.entries()) {
      if (!alivePodIds.has(podId)) {
        this.splashRings.push({
          x: info.x,
          z: info.z,
          maxRadius: info.radius,
          life: 0.28,
          maxLife: 0.28,
          color: COLOR_NUM.plumLit,
        });
        this.lastPodProjs.delete(podId);
      }
    }

    // Expanding splash / suds / cloche-shatter rings
    for (const ring of this.splashRings) {
      const frac = 1 - Math.max(0, ring.life / ring.maxLife);
      const a = Math.max(0, 1 - frac);
      this.gfxVfx.lineStyle(3.2 * a + 1, ring.color, 0.78 * a);
      this.gfxVfx.strokeCircle(ring.x, ring.z, 12 + frac * ring.maxRadius);
    }

    // Seed-Dash fluff streaks (disabled under reducedMotion)
    if (!calm) {
      for (const puff of this.trail) {
        const a = Math.max(0, puff.life / puff.maxLife);
        this.gfxVfx.fillStyle(COLOR_NUM.sootIron, 0.22 * a);
        this.gfxVfx.fillCircle(puff.x + 2, puff.z + 3, 12 * a + 3);
        this.gfxVfx.fillStyle(COLOR_NUM.fluffCream, 0.72 * a);
        this.gfxVfx.fillCircle(puff.x, puff.z, (11 * a + 3) * puff.scale);
      }
    }

    // Pip Hero sprite: bob, velocity lean, leaf-cape flutter, yank brace, Gale puff/recoil!
    const px = s.player.x;
    const pz = s.player.z;
    const speed = Math.hypot(s.player.vx, s.player.vz);
    const moveDirX = speed > 5 ? s.player.vx / speed : s.player.facingX;
    const faceLeft = moveDirX < -0.15;
    const invulnActive = s.player.invulnTimer > 0;
    const invulnBlink = !calm && invulnActive && Math.floor(s.time * 18) % 2 === 0;
    const dashing = s.player.dashTimer > 0;
    const yanking = s.player.yankStakeId !== null;
    const cracking = s.player.crackClocheId !== null && s.player.crackClocheId !== undefined;
    const galing = s.player.galeFlash > 0;

    let pipBob = !calm ? Math.sin(this.animTime * (speed > 20 ? 11 : 4.2)) * (speed > 20 ? 3.2 : 1.7) : 0;
    let pipRot = !calm ? Math.max(-0.24, Math.min(0.24, s.player.vx * 0.0009)) : 0;
    let pipScaleX = 1;
    let pipScaleY = 1;
    let pipOffsetX = 0;

    if (dashing && !calm) {
      pipScaleX = 1.38;
      pipScaleY = 0.78;
      pipRot = faceLeft ? -0.26 : 0.26;
    } else if (yanking) {
      const stake = s.stakes.find((st) => st.id === s.player.yankStakeId);
      const leanSign = stake ? (stake.x >= px ? -1 : 1) : -1;
      pipRot = leanSign * 0.34;
      pipOffsetX = leanSign * (4 + (!calm ? Math.sin(this.animTime * 48) * 1.4 : 0));
      pipBob = 2;
      const yankFrac = Math.min(1, s.player.yankProgress / STAKE_YANK_DURATION);
      this.gfxOverlays.lineStyle(3, COLOR_NUM.fluffCream, 0.92);
      this.gfxOverlays.beginPath();
      this.gfxOverlays.arc(px, pz, 26, -Math.PI / 2, -Math.PI / 2 + yankFrac * Math.PI * 2);
      this.gfxOverlays.strokePath();
    } else if (cracking) {
      const cl = s.cloches.find((c) => c.id === s.player.crackClocheId);
      const leanSign = cl ? (cl.x >= px ? 1 : -1) : 1;
      pipRot = leanSign * 0.28;
      pipOffsetX = leanSign * (3 + (!calm ? Math.sin(this.animTime * 44) * 1.5 : 0));
      const crackFrac = Math.min(1, (s.player.crackProgress ?? 0) / CLOCHE_CRACK_DURATION);
      this.gfxOverlays.lineStyle(3.2, COLOR_NUM.glassTint, 0.95);
      this.gfxOverlays.beginPath();
      this.gfxOverlays.arc(px, pz, 26, -Math.PI / 2, -Math.PI / 2 + crackFrac * Math.PI * 2);
      this.gfxOverlays.strokePath();
    } else if (galing && !calm) {
      const gf = s.player.galeFlash / 0.55;
      pipScaleX = 1 + gf * 0.26;
      pipScaleY = 1 + gf * 0.22;
      pipOffsetX = -s.player.facingX * gf * 7;
    }

    const lift = dashing ? 6 : Math.max(0, -pipBob * 0.5);
    this.gfxShadows.fillStyle(COLOR_NUM.sootIron, dashing ? 0.22 : LIGHT.shadowAlpha);
    this.gfxShadows.fillEllipse(
      px + LIGHT.shadowDx + lift * 0.6,
      pz + LIGHT.shadowDy + 6 + lift * 0.5,
      dashing ? 36 : 28,
      dashing ? 15 : 14,
    );

    const capeFlip = faceLeft ? -1 : 1;
    const capeSway = !calm ? Math.sin(this.animTime * 9.5) * 0.14 : 0;
    this.pipCapeSprite
      .setPosition(px + pipOffsetX - capeFlip * 4, pz - 3 + pipBob)
      .setScale(capeFlip * (dashing ? 1.32 : 1), 1)
      .setRotation(pipRot * 0.8 + capeSway * capeFlip)
      .setVisible(true);

    this.pipBodySprite
      .setPosition(px + pipOffsetX, pz - 5 + pipBob)
      .setScale(faceLeft ? -pipScaleX : pipScaleX, pipScaleY)
      .setRotation(pipRot)
      .setTint(invulnBlink ? COLOR_NUM.alertRust : COLOR_NUM.whitePure)
      .setVisible(true);

    if (invulnActive && calm) {
      this.gfxOverlays.lineStyle(3, COLOR_NUM.alertRust, 0.9);
      this.gfxOverlays.strokeCircle(px, pz - 2, 21);
    }

    // Day 6 Interactive Final Bloom pulsing golden-cream ring + call-to-action banner
    if (s.finaleBloomReady && !s.over) {
      const pulseR = calm ? 46 : 40 + Math.sin(this.animTime * 7) * 8;
      this.gfxVfx.lineStyle(8, COLOR_NUM.sootIron, 0.38);
      this.gfxVfx.strokeCircle(px, pz - 4, pulseR);
      this.gfxVfx.lineStyle(4.5, COLOR_NUM.bloomGold, 0.95);
      this.gfxVfx.strokeCircle(px, pz - 4, pulseR);
      this.gfxVfx.lineStyle(2.0, COLOR_NUM.fluffCream, 0.98);
      this.gfxVfx.strokeCircle(px, pz - 4, pulseR + 9);
      const bx = Math.max(SOIL_X_MIN + 215, Math.min(SOIL_X_MAX - 215, px));
      const bz = Math.max(SOIL_Y_MIN + 46, pz - 54);
      this.finaleBannerText.setPosition(bx, bz).setVisible(true);
    } else {
      this.finaleBannerText.setVisible(false);
    }

    // Day 6 Victory Bloom burst + Arthur's shears resting peacefully beside a tiny watering can!
    const showFinaleWin = s.won && (s.level === 6 || s.hasFinaleBloom);
    this.restingShearsSprite.setVisible(showFinaleWin);
    for (let i = 0; i < this.finaleBloomSprites.length; i++) {
      const spr = this.finaleBloomSprites[i];
      if (!showFinaleWin) {
        spr.setVisible(false);
        continue;
      }
      const b = this.finaleBlooms[i];
      const sway = calm ? 0 : Math.sin(this.animTime * 2.2 + b.phase) * 0.08;
      spr.setPosition(b.x, b.z).setScale(b.scale).setRotation(sway).setVisible(true);
    }

    // Puffball Gale hand-inked spiral wind ribbons (no neon glow!)
    if (this.galeWave.active) {
      const frac = calm ? 0.65 : 1 - this.galeWave.life / this.galeWave.maxLife;
      if (calm) {
        this.gfxVfx.lineStyle(3, COLOR_NUM.fluffCream, 0.65);
        this.gfxVfx.strokeCircle(this.galeWave.x, this.galeWave.z, 165);
      } else {
        this.drawGaleSpiralRibbons(
          this.gfxVfx,
          this.galeWave.x,
          this.galeWave.z,
          this.galeWave.dirX,
          this.galeWave.dirZ,
          frac,
        );
      }
    } else if (s.player.galeFlash > 0) {
      const frac = calm ? 0.65 : 1 - s.player.galeFlash / 0.55;
      this.gfxVfx.lineStyle(calm ? 3 : 5, COLOR_NUM.fluffCream, calm ? 0.65 : Math.max(0, 1 - frac));
      this.gfxVfx.strokeCircle(px, pz, calm ? 160 : 45 + frac * 190);
    }

    // Pooled VFX particles (pappus stars, dust puffs, peat clods)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      const spr = this.particleSprites[i];
      if (!p.active) {
        spr.setVisible(false);
        continue;
      }
      const key =
        p.kind === "peat"
          ? TEXTURE_KEYS.peatChunk
          : p.kind === "dust"
            ? TEXTURE_KEYS.dustPuff
            : p.kind === "glass"
              ? TEXTURE_KEYS.glassShard
              : TEXTURE_KEYS.pappusStar;
      const frac = Math.max(0, p.life / p.maxLife);
      spr
        .setTexture(key)
        .setPosition(p.x, p.z)
        .setRotation(p.rot)
        .setScale(p.scale * (0.55 + frac * 0.45))
        .setAlpha(p.alpha * frac)
        .setVisible(true);
    }

    // Tumbling yanked brass stakes
    for (let i = 0; i < MAX_TUMBLING; i++) {
      const ts = this.tumblingStakes[i];
      const spr = this.tumbleSprites[i];
      if (!ts.active) {
        spr.setVisible(false);
        continue;
      }
      spr
        .setPosition(ts.x, ts.z)
        .setRotation(ts.rot)
        .setScale(0.95)
        .setAlpha(Math.min(1, (ts.life / ts.maxLife) * 1.4))
        .setVisible(true);
    }

    // Ambient dandelion fluff drifting on Title screen (disabled under reducedMotion)
    const showAmbient = !calm && screen === "title";
    for (let i = 0; i < this.ambientSprites.length; i++) {
      const spr = this.ambientSprites[i];
      if (!showAmbient) {
        spr.setVisible(false);
        continue;
      }
      const m = this.ambientFluff[i];
      spr
        .setPosition(m.x, m.z)
        .setScale(m.size)
        .setRotation(this.ambientTime * 0.6 + m.phase)
        .setAlpha(0.45)
        .setVisible(true);
    }

    // Floating botanical stamps
    for (let i = 0; i < MAX_STAMPS; i++) {
      const st = this.stamps[i];
      const lbl = this.stampTexts[i];
      if (!st.active) {
        lbl.setVisible(false);
        continue;
      }
      const a = Math.min(1, (st.life / st.maxLife) * 1.6);
      lbl
        .setText(st.text)
        .setPosition(st.x, st.z)
        .setColor(st.color)
        .setAlpha(a)
        .setVisible(true);
      this.gfxVfx.lineStyle(2, st.border === PALETTE.alertRust ? COLOR_NUM.alertRust : COLOR_NUM.mossBright, a);
      this.gfxVfx.strokeRoundedRect(
        st.x - lbl.width / 2 - 2,
        st.z - lbl.height / 2 - 2,
        lbl.width + 4,
        lbl.height + 4,
        4,
      );
    }

    // Teach-by-doing world key tags ([1], [2], [E], [Space])
    let tagIdx = 0;
    const placeTag = (text: string, x: number, y: number, borderColor: number) => {
      if (tagIdx >= this.worldKeyTags.length) return;
      const cx = Math.max(SOIL_X_MIN + 26, Math.min(SOIL_X_MAX - 26, x));
      const cy = Math.max(SOIL_Y_MIN + 18, Math.min(SOIL_Y_MAX - 18, y));
      const lbl = this.worldKeyTags[tagIdx++];
      lbl.setText(text).setPosition(cx, cy).setVisible(true);
      lbl.setColor(borderColor === COLOR_NUM.antiqueBrass ? PALETTE.brassGlint : PALETTE.fluffCream);
      this.gfxHud.lineStyle(2, borderColor, 0.95);
      this.gfxHud.strokeRoundedRect(cx - lbl.width / 2 - 2, cy - lbl.height / 2 - 2, lbl.width + 4, lbl.height + 4, 4);
    };

    if (inPlay) {
      const emptyPlots = s.plots.filter((p) => p.unlocked && p.towerId === null && p.craterTimer <= 0);
      emptyPlots.sort((a, b) => {
        if (a.id === "p3") return -1;
        if (b.id === "p3") return 1;
        return dist(px, pz, a.x, a.z) - dist(px, pz, b.x, b.z);
      });

      let usedPlotId: string | null = null;
      if (!this.learned.thistle && emptyPlots.length > 0 && s.sap >= THISTLE_COST) {
        const pt = emptyPlots[0];
        usedPlotId = pt.id;
        const offsetY = previewPlot?.id === pt.id ? 38 : -36;
        placeTag("[1]", pt.x, pt.z + offsetY, COLOR_NUM.chalkGravel);
      }
      if (!this.learned.sap && emptyPlots.length > 0 && s.sap >= SAP_SNARE_COST) {
        const pt = emptyPlots.find((p) => p.id !== usedPlotId) ?? emptyPlots[0];
        if (pt && (!previewPlot || previewPlot.id !== pt.id)) {
          placeTag("[2]", pt.x, pt.z - 36, COLOR_NUM.chalkGravel);
        }
      }
      if (s.stakes.length > 0 && !this.learned.stake) {
        const st = s.stakes[0];
        placeTag("[E]", st.x, st.z - 46, COLOR_NUM.antiqueBrass);
      } else if (s.cloches.length > 0 && !this.learned.cloche) {
        const cl = s.cloches[0];
        placeTag("[E]", cl.x, cl.z - 46, COLOR_NUM.glassTint);
      } else if (s.copperStrips.length > 0 && !this.learned.copper) {
        const cs = s.copperStrips[0];
        placeTag("[E]", cs.x, cs.z - 32, COLOR_NUM.copperGlint);
      } else if (
        !this.learned.runner &&
        s.towers.length > 0 &&
        s.enemies.length > 0 &&
        s.sap >= getRunnerCost(s)
      ) {
        const path0 = s.paths[0]?.points;
        const roadSpot = path0 && path0.length >= 3 ? path0[2] : { x: px, z: pz };
        placeTag("[E] Briar", roadSpot.x, roadSpot.z - 28, COLOR_NUM.chalkGravel);
      }
      if (s.level === 1 && s.time < 4.5 && s.towers.length === 0 && dist(px, pz, 565, 345) < 12) {
        placeTag("WASD / Arrows", px, pz - 42, COLOR_NUM.fluffCream);
      }
      if (!this.learned.gale && s.player.galeCharge >= s.player.galeMax && !s.finaleBloomReady) {
        placeTag("[Space]", px, pz - 38, COLOR_NUM.fluffCream);
      }
    }
    for (; tagIdx < this.worldKeyTags.length; tagIdx++) {
      this.worldKeyTags[tagIdx].setVisible(false);
    }

    // Layer 96: Atmospheric weather, Cold-Frame Wind Draft pollen streaks & Day 6 Twilight Lantern pools
    if (s.level === 4) {
      // Diagonal slanted rain streaks across the wet dusk trough
      this.gfxAtmos.lineStyle(1.4, COLOR_NUM.paperWarm, 0.24);
      const count = 24;
      for (let i = 0; i < count; i++) {
        const seedX = (i * 113 + 37) % (WORLD_W + 140);
        const seedY = (i * 89 + 19) % (WORLD_H + 140);
        const fall = calm ? 0 : (this.animTime * 480 + i * 33) % (WORLD_H + 140);
        const rx = ((seedX - fall * 0.26) % (WORLD_W + 140) + (WORLD_W + 140)) % (WORLD_W + 140) - 70;
        const ry = ((seedY + fall) % (WORLD_H + 140)) - 70;
        this.gfxAtmos.lineBetween(rx, ry, rx - 14, ry + 34);
      }
    }

    if (s.windDraft?.active) {
      // Animated sweeping cream pollen streaks down active windDraft.aisleZ
      const ay = s.windDraft.aisleZ;
      const dir = s.windDraft.dirX >= 0 ? 1 : -1;
      for (let i = 0; i < 6; i++) {
        const offsetY = (i - 2.5) * 18;
        const drift = calm ? i * 160 : (this.animTime * 460 + i * 170) % (SOIL_X_MAX - SOIL_X_MIN + 180);
        const baseX = dir > 0 ? SOIL_X_MIN - 90 + drift : SOIL_X_MAX + 90 - drift;
        const x0 = Math.max(SOIL_X_MIN, Math.min(SOIL_X_MAX, baseX));
        const x1 = Math.max(SOIL_X_MIN, Math.min(SOIL_X_MAX, baseX + dir * 92));
        if (Math.abs(x1 - x0) > 8) {
          this.gfxAtmos.lineStyle(3.2, COLOR_NUM.fluffCream, 0.42);
          this.gfxAtmos.lineBetween(x0, ay + offsetY, x1, ay + offsetY + Math.sin(i + this.animTime * 3) * 4);
          this.gfxAtmos.fillStyle(COLOR_NUM.fluffCream, 0.72);
          this.gfxAtmos.fillCircle(x1, ay + offsetY, 2.6);
        }
      }
    }

    if (s.level === 6) {
      // 4 Warm Amber Twilight Corner Lantern Pools pulsing softly on Box 3 corners
      const lanterns: Array<[number, number]> = [
        [PLANTER_X_MIN + 18, PLANTER_Y_MIN + 16],
        [PLANTER_X_MAX - 18, PLANTER_Y_MIN + 16],
        [PLANTER_X_MIN + 18, PLANTER_Y_MAX - 26],
        [PLANTER_X_MAX - 18, PLANTER_Y_MAX - 26],
      ];
      const glowPulse = calm ? 1 : 0.94 + Math.sin(this.animTime * 3.8) * 0.06;
      for (const [lx, ly] of lanterns) {
        this.gfxAtmos.fillStyle(COLOR_NUM.antiqueBrass, 0.14 * glowPulse);
        this.gfxAtmos.fillCircle(lx, ly, 92 * glowPulse);
        this.gfxAtmos.fillStyle(COLOR_NUM.brassGlint, 0.18 * glowPulse);
        this.gfxAtmos.fillCircle(lx, ly, 46 * glowPulse);
        this.gfxAtmos.fillStyle(COLOR_NUM.whitePure, 0.25);
        this.gfxAtmos.fillCircle(lx, ly, 11);
      }
    }

    // Keep Title screen uncluttered (zero persistent HUD cards on Title!)
    const showHud = screen !== "title";
    this.hudRow1.setVisible(showHud);
    this.hudRow2.setVisible(showHud);
    this.topSpeedLabel.setVisible(showHud);
    this.topMuteLabel.setVisible(showHud);
    this.topPauseLabel.setVisible(showHud);
    for (let i = 0; i < this.btnLabels.length; i++) {
      this.btnLabels[i].setVisible(showHud && i < this.row1Specs.length + 3);
    }
    if (!showHud) {
      this.adviceText.setVisible(false);
      this.previewText.setVisible(false);
      this.bossBarText.setVisible(false);
      return;
    }

    // Field-guide plate helper with crisp rule frame & corner ticks (ART.md 114.01)
    const drawPlate = (x: number, y: number, w: number, h: number, borderCol: number) => {
      this.gfxHud.fillStyle(COLOR_NUM.sootIron, 0.92);
      this.gfxHud.fillRoundedRect(x, y, w, h, 7);
      this.gfxHud.lineStyle(1.6, borderCol, 0.88);
      this.gfxHud.strokeRoundedRect(x, y, w, h, 7);
      this.gfxHud.lineStyle(1.1, COLOR_NUM.chalkCurb, 0.45);
      this.gfxHud.strokeRoundedRect(x + 3, y + 3, w - 6, h - 6, 4);
    };

    // Top-Right Status Card (x: 880..1264, y: 12..86) — strictly clear of Top-Left!
    drawPlate(880, 12, 384, 74, COLOR_NUM.chalkCurb);

    // 5 miniature Dandelion Root icons (art.md 17.03 shared emblem!)
    for (let i = 0; i < s.maxRoots; i++) {
      const rx = 898 + i * 20;
      const ry = 30;
      const alive = i < s.roots;
      this.gfxHud.fillStyle(alive ? COLOR_NUM.fluffCream : COLOR_NUM.mossDark, alive ? 1 : 0.7);
      this.gfxHud.fillCircle(rx, ry, 7);
      this.gfxHud.lineStyle(1.4, alive ? COLOR_NUM.sootIron : COLOR_NUM.hudDimStroke, 1);
      this.gfxHud.strokeCircle(rx, ry, 7);
      this.gfxHud.fillStyle(alive ? COLOR_NUM.dandelionHeart : COLOR_NUM.barkMid, 1);
      this.gfxHud.fillCircle(rx, ry, 2.8);
    }

    const toolsLeft = s.pendingSpawns.length + s.enemies.length;
    this.hudRow1.setText(`Sap: ${Math.floor(s.sap)}   Tools: ${toolsLeft}`);
    this.fitLabelInWidth(this.hudRow1, 224);
    this.hudRow2.setText(s.boxName);
    this.fitLabelInWidth(this.hudRow2, 158);

    // Compact Top-Right utility buttons inside plate (x: 1054..1256, y: 50..78)
    const isMuted = (settings?.masterVolume ?? 80) === 0;
    const topBtnFontPx = Math.max(12, Math.round(12 * textScale));
    const drawTopBtn = (
      x: number,
      w: number,
      label: Phaser.GameObjects.Text,
      text: string,
      activeFill: number,
      mutedTint = false,
    ) => {
      this.gfxHud.fillStyle(activeFill, mutedTint ? 0.72 : 0.92);
      this.gfxHud.fillRoundedRect(x, 51, w, 28, 4);
      this.gfxHud.lineStyle(1.3, COLOR_NUM.chalkCurb, 0.85);
      this.gfxHud.strokeRoundedRect(x, 51, w, 28, 4);
      label
        .setFontSize(`${topBtnFontPx}px`)
        .setText(text)
        .setPosition(x + w / 2, 65)
        .setColor(mutedTint ? PALETTE.hudMuted : PALETTE.fluffCream);
      this.fitLabelInWidth(label, w - 6);
    };
    drawTopBtn(1054, 50, this.topSpeedLabel, `[F] ${this.getSpeedMult()}x`, COLOR_NUM.cedarDark);
    drawTopBtn(
      1108,
      78,
      this.topMuteLabel,
      isMuted ? "[M] Muted" : "[M] Sound",
      isMuted ? COLOR_NUM.mossDark : COLOR_NUM.oliveMoss,
      isMuted,
    );
    drawTopBtn(
      1190,
      66,
      this.topPauseLabel,
      this.isPaused() ? "[P] Paused" : "[P] Pause",
      this.isPaused() ? COLOR_NUM.alertRust : COLOR_NUM.cedarDark,
    );

    // Master Pruner Boss HP Bar (x: 880..1264, y: 90..116 — strictly clear of Top-Left & planter!)
    const pruner = s.enemies.find((e) => e.kind === "pruner");
    const blades = s.enemies.filter((e) => e.kind === "pruner_blade");
    if (pruner) {
      drawPlate(880, 90, 384, 26, COLOR_NUM.antiqueBrass);
      const frac = Math.max(0, pruner.hp / Math.max(1, pruner.maxHp));
      this.gfxHud.fillStyle(COLOR_NUM.mossDark, 1);
      this.gfxHud.fillRoundedRect(888, 95, 368, 16, 4);
      this.gfxHud.fillStyle(COLOR_NUM.antiqueBrass, 0.96);
      this.gfxHud.fillRoundedRect(889, 96, Math.max(0, 366 * frac), 14, 3);
      this.bossBarText
        .setText(`Master Pruner  ${Math.ceil(pruner.hp)}/${pruner.maxHp}`)
        .setPosition(1072, 103)
        .setColor(frac > 0.5 ? PALETTE.sootIron : PALETTE.fluffCream)
        .setVisible(true);
    } else if (blades.length > 0) {
      drawPlate(880, 90, 384, 26, COLOR_NUM.alertRust);
      const b0 = blades[0];
      const b1 = blades[1];
      const f0 = Math.max(0, b0.hp / Math.max(1, b0.maxHp));
      this.gfxHud.fillStyle(COLOR_NUM.mossDark, 1);
      this.gfxHud.fillRoundedRect(888, 95, 180, 16, 3);
      this.gfxHud.fillStyle(COLOR_NUM.alertRust, 0.95);
      this.gfxHud.fillRoundedRect(889, 96, Math.max(0, 178 * f0), 14, 3);
      if (b1) {
        const f1 = Math.max(0, b1.hp / Math.max(1, b1.maxHp));
        this.gfxHud.fillStyle(COLOR_NUM.mossDark, 1);
        this.gfxHud.fillRoundedRect(1076, 95, 180, 16, 3);
        this.gfxHud.fillStyle(COLOR_NUM.alertRust, 0.95);
        this.gfxHud.fillRoundedRect(1077, 96, Math.max(0, 178 * f1), 14, 3);
      }
      this.bossBarText
        .setText(
          b1
            ? `Blade A ${Math.ceil(b0.hp)}   |   Blade B ${Math.ceil(b1.hp)}`
            : `Split Blade ${Math.ceil(b0.hp)}/${b0.maxHp}`,
        )
        .setPosition(1072, 103)
        .setColor(PALETTE.fluffCream)
        .setVisible(true);
    } else {
      this.bossBarText.setVisible(false);
    }

    // Advice Strip (x: 836..1264, y: 572..598) — strictly below y=568 planter lip
    const showRefusal = this.refusalTimer > 0 && Boolean(this.refusalText);
    if (showRefusal) {
      drawPlate(836, 572, 428, 26, COLOR_NUM.alertRust);
      this.adviceText.setText(this.refusalText).setColor(PALETTE.brassGlint).setVisible(true);
      this.fitLabelInWidth(this.adviceText, 412);
    } else if (s.advice && inPlay) {
      drawPlate(836, 572, 428, 26, COLOR_NUM.mossBright);
      this.adviceText.setText(s.advice).setColor(PALETTE.fluffCream).setVisible(true);
      this.fitLabelInWidth(this.adviceText, 412);
    } else {
      this.adviceText.setVisible(false);
    }

    // Bottom-Right Action Bar (x: 836..1264, y: 602..708) — dynamic unlocked Row 1 + Row 2
    drawPlate(836, 602, 428, 106, COLOR_NUM.cedarTop);

    const galePct = Math.floor(s.player.galeCharge);
    const galeReady = galePct >= s.player.galeMax;
    const pulse = !calm && (galeReady || s.finaleBloomReady) && Math.floor(s.time * 6) % 2 === 0;
    const hasUpgradeTarget = s.towers.some((t) => this.canUpgradeTower(s, t));
    const runnerCost = getRunnerCost(s);

    // Row 1: strictly unlocked plants/upgrade + Reclaim
    for (let i = 0; i < this.row1Specs.length; i++) {
      const spec = this.row1Specs[i];
      let active = false;
      let fill = COLOR_NUM.mossDark;
      if (spec.id === "thistle") {
        active = s.sap >= THISTLE_COST;
        fill = COLOR_NUM.plumThistle;
      } else if (spec.id === "sap") {
        active = s.sap >= SAP_SNARE_COST;
        fill = COLOR_NUM.mossBright;
      } else if (spec.id === "pod") {
        active = s.sap >= POD_COST;
        fill = COLOR_NUM.plumDark;
      } else if (spec.id === "bramble") {
        active = s.sap >= BRAMBLE_COST;
        fill = COLOR_NUM.oliveMoss;
      } else if (spec.id === "upgrade") {
        active = s.sap >= UPGRADE_COST && hasUpgradeTarget;
        fill = COLOR_NUM.mossLit;
      } else if (spec.id === "reclaim") {
        active = s.towers.some((t) => t.kind !== "nettle");
        fill = COLOR_NUM.cedarDark;
      }
      this.gfxHud.fillStyle(active ? fill : COLOR_NUM.mossDark, active ? 0.94 : 0.62);
      this.gfxHud.fillRoundedRect(spec.x, spec.y, spec.w, spec.h, 5);
      this.gfxHud.lineStyle(1.5, active ? COLOR_NUM.fluffCream : COLOR_NUM.hudDimStroke, 0.85);
      this.gfxHud.strokeRoundedRect(spec.x, spec.y, spec.w, spec.h, 5);
      const baseRow1Px = Math.max(12, parseInt(spec.fontSize, 10) || 12);
      const scaledRow1Px = Math.max(12, Math.round(baseRow1Px * textScale));
      this.btnLabels[i]
        .setFontSize(`${scaledRow1Px}px`)
        .setText(spec.label)
        .setPosition(spec.x + spec.w / 2, spec.y + spec.h / 2)
        .setColor(active ? PALETTE.fluffCream : PALETTE.hudMuted)
        .setVisible(true);
      this.fitLabelInWidth(this.btnLabels[i], spec.w - 4);
    }

    // Row 2: [E] action, [Shift/K] Dash, [Space] Gale / FINAL BLOOM!
    const row2Configs = [
      {
        label:
          s.stakes.length > 0
            ? `[E] Yank Stake`
            : s.cloches.length > 0
              ? `[E] Crack Cloche`
              : s.copperStrips.length > 0
                ? `[E] Strip Copper`
                : `[E] Briar ${runnerCost}`,
        active:
          s.stakes.length > 0 ||
          s.cloches.length > 0 ||
          s.copperStrips.length > 0 ||
          (s.sap >= runnerCost && s.player.sproutCooldown <= 0),
        fill: s.stakes.length > 0 ? COLOR_NUM.antiqueBrass : s.cloches.length > 0 ? COLOR_NUM.puddleSlate : COLOR_NUM.mossBright,
        darkText: s.stakes.length > 0,
      },
      {
        label: s.player.dashCooldown > 0 ? `Dash ${s.player.dashCooldown.toFixed(1)}s` : `[Shift/K] Dash`,
        active: s.player.dashCooldown <= 0 && s.player.dashTimer <= 0,
        fill: COLOR_NUM.oliveMoss,
        darkText: false,
      },
      {
        label: s.finaleBloomReady ? `[Space] BLOOM!` : `[Space] Gale ${galePct}%`,
        active: galeReady || s.finaleBloomReady,
        fill: s.finaleBloomReady
          ? pulse
            ? COLOR_NUM.fluffCream
            : COLOR_NUM.bloomGold
          : pulse || (calm && galeReady)
            ? COLOR_NUM.fluffCream
            : COLOR_NUM.mossBright,
        darkText: s.finaleBloomReady || pulse || (calm && galeReady),
      },
    ];

    const scaledRow2Px = Math.max(12, Math.round(13 * textScale));
    for (let j = 0; j < 3; j++) {
      const bIdx = this.row1Specs.length + j;
      const b = this.buttons[bIdx];
      const cfg = row2Configs[j];
      if (!b) continue;
      if (j === 2) {
        this.gfxHud.fillStyle(COLOR_NUM.mossDark, 1);
        this.gfxHud.fillRoundedRect(b.x, b.y, b.w, b.h, 5);
        this.gfxHud.fillStyle(cfg.fill, cfg.active ? 0.96 : 0.78);
        this.gfxHud.fillRoundedRect(
          b.x + 2,
          b.y + 2,
          Math.max(0, (b.w - 4) * (s.finaleBloomReady ? 1 : galePct / 100)),
          b.h - 4,
          4,
        );
        this.gfxHud.lineStyle(1.8, cfg.active ? COLOR_NUM.fluffCream : COLOR_NUM.chalkCurb, 0.92);
        this.gfxHud.strokeRoundedRect(b.x, b.y, b.w, b.h, 5);
      } else {
        this.gfxHud.fillStyle(cfg.active ? cfg.fill : COLOR_NUM.mossDark, cfg.active ? 0.92 : 0.62);
        this.gfxHud.fillRoundedRect(b.x, b.y, b.w, b.h, 5);
        this.gfxHud.lineStyle(1.5, cfg.active ? COLOR_NUM.fluffCream : COLOR_NUM.hudDimStroke, 0.85);
        this.gfxHud.strokeRoundedRect(b.x, b.y, b.w, b.h, 5);
      }
      this.btnLabels[bIdx]
        .setFontSize(`${scaledRow2Px}px`)
        .setText(cfg.label)
        .setPosition(b.x + b.w / 2, b.y + b.h / 2)
        .setColor(cfg.darkText ? PALETTE.sootIron : cfg.active ? PALETTE.fluffCream : PALETTE.hudMuted)
        .setVisible(true);
      this.fitLabelInWidth(this.btnLabels[bIdx], b.w - 6);
    }
  }
}
