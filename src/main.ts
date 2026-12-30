import Phaser from "phaser";
import { PALETTE } from "./draw/palette";
import { PlayScene, type SceneBridge } from "./draw/PlayScene";
import {
  closeTopOverlay,
  createFlowState,
  getNextDifficulty,
  loadSettings,
  openOverlay,
  resetPlayFlow,
  resetSettings,
  resolveBrowserStorage,
  saveSettings,
  shouldTickSimulation,
  syncEndFlow,
  togglePauseOverlay,
  toggleSpeedMult,
  type FlowState,
  type GameSettings,
  type ScreenMode,
} from "./rules/settings";
import {
  chooseRootTrait,
  createDefaultSave,
  loadSave,
  MAX_CAMPAIGN_DAY,
  recordDayResult,
  setAssistActive,
  shouldOfferLossAssist,
  writeSave,
  type CampaignSave,
} from "./rules/save";
import { applyInput, createGame, getPublicState, stepGame } from "./rules/sim";
import { FIXED_HZ, type GameState, type RootTraitId } from "./rules/types";
import { MenuOverlay } from "./screens/MenuOverlay";
import { BriarAudio, type AudioEvent, type SceneId } from "./sound/audio";
import { recordTape } from "./taketurn-helpers.js";

const BUILD_VERSION = "0.2.0";

const systemReducedMotion =
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const storage = resolveBrowserStorage();
const loadedSettings = loadSettings(storage, systemReducedMotion);
let settings: GameSettings = loadedSettings.settings;
let settingsNotice: string | null = loadedSettings.notice;

const loadedSave = loadSave(storage);
let campaignSave: CampaignSave = loadedSave.save;
let saveNotice: string | null = loadedSave.notice;

const isTakeTurnBoot =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("taketurn") === "1";

let pendingHumanStart = false;
let currentRunIsHuman = false;
let flow: FlowState = isTakeTurnBoot ? resetPlayFlow() : createFlowState("title");
let state: GameState = createGame(1, 1, {
  difficulty: "normal",
  lossAssist: false,
  carriedTurf: 0,
  traits: [],
});
let booted = false;
let game: Phaser.Game | null = null;
let menuOverlay: MenuOverlay | null = null;
const audio = new BriarAudio();
audio.applySettings(settings);
let audioUnlockedOnce = false;
let lastDangerSent = -1;
let lastNonZeroMaster = settings.masterVolume > 0 ? settings.masterVolume : 80;
const heldActionKeys = new Set<string>();
const ACTION_GUARD_CODES = new Set(["Escape", "KeyP", "Enter", "Space", "KeyR"]);

function sceneIdForLevel(level: number): SceneId {
  if (level >= 6) return "finale";
  if (level >= 5) return "coldframe";
  if (level >= 3) return "patio";
  return "windowsill";
}

function unlockAudioOnce(): void {
  if (audioUnlockedOnce) return;
  audioUnlockedOnce = true;
  void audio.unlock().then(() => {
    audio.applySettings(settings);
    audio.setScene(flow.screen === "title" ? "title" : sceneIdForLevel(state.level));
    audio.setPaused(flow.screen === "pause" || flow.screen === "settings");
  });
}

function syncAudioScene(): void {
  const isPausedOverlay =
    flow.screen === "pause" ||
    flow.screen === "settings" ||
    flow.screen === "how-to-play" ||
    flow.screen === "day-select";
  audio.setPaused(isPausedOverlay);
  if (flow.screen === "title") {
    audio.setScene("title");
    audio.setDanger(0);
    lastDangerSent = 0;
  } else if (flow.screen === "play") {
    audio.setScene(sceneIdForLevel(state.level));
    lastDangerSent = 0;
  }
}

function handleToggleMute(): void {
  unlockAudioOnce();
  if (settings.masterVolume > 0) {
    lastNonZeroMaster = settings.masterVolume;
    updateSettings({ masterVolume: 0 });
  } else {
    updateSettings({ masterVolume: lastNonZeroMaster || 80 });
  }
}

function getPlayScene(): PlayScene | null {
  if (!game) return null;
  const s = game.scene.getScene("play");
  return s instanceof PlayScene ? s : null;
}

function dismissMenusToPlay(): void {
  flow = resetPlayFlow();
  const scene = getPlayScene();
  scene?.clearHeldKeys();
  scene?.resetViewState();
  menuOverlay?.releaseFreshKeyGuard();
  menuOverlay?.resetStoryBadge();
  menuOverlay?.sync();
  syncAudioScene();
}

function getCombinedNotice(): string | null {
  const parts: string[] = [];
  if (settingsNotice) parts.push(settingsNotice);
  if (saveNotice) parts.push(saveNotice);
  return parts.length > 0 ? parts.join(" ") : null;
}

function persistSave(next: CampaignSave): void {
  campaignSave = next;
  const saved = writeSave(storage, campaignSave);
  saveNotice = saved.notice;
}

function startHumanReset(seed: number, level: number): void {
  pendingHumanStart = true;
  tape.reset({ seed, level });
  dismissMenusToPlay();
}

function updateSettings(patch: Partial<GameSettings>): void {
  if (typeof patch.masterVolume === "number" && patch.masterVolume > 0) {
    lastNonZeroMaster = patch.masterVolume;
  }
  settings = { ...settings, ...patch };
  audio.applySettings(settings);
  const saved = saveSettings(storage, settings);
  settingsNotice = saved.notice;
  menuOverlay?.sync();
}

function handleOpenScreen(screen: ScreenMode, returnFocusId?: string): void {
  getPlayScene()?.clearHeldKeys();
  flow = openOverlay(flow, screen, returnFocusId);
  audio.setPaused(flow.screen !== "play" && flow.screen !== "title");
  menuOverlay?.sync();
}

function handleCloseTop(): void {
  const closed = closeTopOverlay(flow);
  flow = closed.flow;
  if (closed.restoredFocusId) {
    menuOverlay?.requestRestoreFocus(closed.restoredFocusId);
  }
  if (flow.screen === "play") {
    getPlayScene()?.clearHeldKeys();
    menuOverlay?.releaseFreshKeyGuard();
  }
  audio.setPaused(flow.screen !== "play" && flow.screen !== "title");
  menuOverlay?.sync();
}

function handleTogglePause(): void {
  const wasPlay = flow.screen === "play";
  if (wasPlay) {
    getPlayScene()?.clearHeldKeys();
    flow = togglePauseOverlay(flow);
  } else {
    const closed = closeTopOverlay(flow);
    flow = closed.flow;
    if (closed.restoredFocusId) menuOverlay?.requestRestoreFocus(closed.restoredFocusId);
    if (flow.screen === "play") {
      getPlayScene()?.clearHeldKeys();
      menuOverlay?.releaseFreshKeyGuard();
    }
  }
  audio.setPaused(flow.screen !== "play" && flow.screen !== "title");
  menuOverlay?.sync();
}

const tape = recordTape({
  version: BUILD_VERSION,
  stepsPerSecond: FIXED_HZ,
  levels: true,
  start: (seed: number, level: number) => {
    const useHumanOpts = pendingHumanStart && !isTakeTurnBoot;
    pendingHumanStart = false;
    currentRunIsHuman = useHumanOpts;
    const targetLevel = level || 1;
    if (useHumanOpts) {
      const simDifficulty = settings.difficulty === "breeze" ? "easy" : "normal";
      const useAssist = campaignSave.assistActive && shouldOfferLossAssist(campaignSave, targetLevel);
      state = createGame(seed || 1, targetLevel, {
        difficulty: simDifficulty,
        lossAssist: useAssist,
        carriedTurf: campaignSave.claimedTurfCount,
        traits: campaignSave.chosenTraits,
      });
    } else {
      // TakeTurn seeds & tapes always boot with clean deterministic defaults regardless of localStorage.
      state = createGame(seed || 1, targetLevel, {
        difficulty: "normal",
        lossAssist: false,
        carriedTurf: 0,
        traits: [],
      });
    }
    if (booted) {
      dismissMenusToPlay();
    }
  },
  input: (name: string, ...args: unknown[]) => {
    applyInput(state, name, args);
  },
  step: () => {
    stepGame(state);
  },
  state: () => getPublicState(state),
});

booted = true;

const bridge: SceneBridge = {
  getState: () => state,
  act: (name, ...args) => tape.act(name, ...args),
  tick: () => tape.tick(),
  restart: (seed = 1, level = 1) => {
    startHumanReset(seed, level);
  },
  getFlow: () => flow,
  getSettings: () => settings,
  shouldTick: () => shouldTickSimulation(flow, state.over),
  onTogglePause: handleTogglePause,
  onToggleSpeed: () => {
    flow = toggleSpeedMult(flow);
  },
  onRestart: () => {
    startHumanReset(state.seed, state.level);
  },
  onSoundEvent: (ev: AudioEvent) => {
    audio.playEvent(ev);
  },
  onDangerUpdate: (danger: number) => {
    if (flow.screen !== "play" || state.over) return;
    const quantized = Math.round(Math.max(0, Math.min(1, danger)) * 10) / 10;
    if (quantized !== lastDangerSent) {
      lastDangerSent = quantized;
      audio.setDanger(quantized);
    }
  },
  onToggleMute: handleToggleMute,
  onEndState: (over: boolean, won: boolean) => {
    const nextFlow = syncEndFlow(flow, over, won);
    if (nextFlow !== flow) {
      flow = nextFlow;
      if (over) {
        // Save campaign result BEFORE showing the Win/Loss screen (experience.md U55).
        if (currentRunIsHuman && !isTakeTurnBoot && state.level >= 1 && state.level <= MAX_CAMPAIGN_DAY) {
          persistSave(
            recordDayResult(campaignSave, {
              day: state.level,
              won,
              roots: state.roots,
              time: state.time,
              closeCallYanks: state.closeCallYanks,
              turfClaimed: state.turfUnlocked ? 1 : 0,
            }),
          );
        }
        if (won) audio.playWinFanfare(state.level >= 6);
        else audio.playLossSting();
        getPlayScene()?.clearHeldKeys();
        if (heldActionKeys.size > 0) menuOverlay?.armFreshKeyGuard();
        else menuOverlay?.releaseFreshKeyGuard();
      }
      menuOverlay?.sync();
    }
  },
};

const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "app",
  backgroundColor: PALETTE.sootIron,
  scale: {
    mode: Phaser.Scale.NONE,
    width: Math.floor(window.innerWidth * dpr()),
    height: Math.floor(window.innerHeight * dpr()),
    zoom: 1 / dpr(),
  },
  scene: [PlayScene],
});

game.scene.start("play", { bridge });

const appRoot = document.getElementById("app") ?? document.body;
menuOverlay = new MenuOverlay(appRoot, {
  getGameState: () => state,
  getFlow: () => flow,
  getSettings: () => settings,
  getSave: () => campaignSave,
  getNotice: getCombinedNotice,
  onStartPlay: (level = 1) => {
    startHumanReset(1, level);
  },
  onRestartDay: () => {
    startHumanReset(state.seed, state.level);
  },
  onNewCampaign: () => {
    persistSave(createDefaultSave());
    startHumanReset(1, 1);
  },
  onChooseTrait: (trait: RootTraitId) => {
    persistSave(chooseRootTrait(campaignSave, trait));
    menuOverlay?.sync();
  },
  onToggleAssist: () => {
    persistSave(setAssistActive(campaignSave, !campaignSave.assistActive));
    menuOverlay?.sync();
  },
  onOpenScreen: handleOpenScreen,
  onCloseTop: handleCloseTop,
  onResume: () => {
    if (flow.screen === "pause") {
      flow = closeTopOverlay(flow).flow;
    } else {
      flow = resetPlayFlow();
    }
    getPlayScene()?.clearHeldKeys();
    menuOverlay?.releaseFreshKeyGuard();
    menuOverlay?.sync();
    syncAudioScene();
  },
  onToggleMute: handleToggleMute,
  onUiClick: () => {
    unlockAudioOnce();
    audio.playEvent({ type: "ui_click" });
  },
  onGoTitle: () => {
    getPlayScene()?.clearHeldKeys();
    pendingHumanStart = false;
    tape.reset({ seed: 1, level: 1 });
    flow = createFlowState("title");
    getPlayScene()?.resetViewState();
    menuOverlay?.releaseFreshKeyGuard();
    menuOverlay?.sync();
    syncAudioScene();
  },
  onUpdateSettings: updateSettings,
  onResetSettings: () => {
    const res = resetSettings(storage, systemReducedMotion);
    settings = res.settings;
    audio.applySettings(settings);
    settingsNotice = res.notice;
    menuOverlay?.sync();
  },
  onCycleDifficulty: () => {
    updateSettings({ difficulty: getNextDifficulty(settings.difficulty) });
  },
});

window.addEventListener("pointerdown", () => {
  unlockAudioOnce();
}, { once: true });

window.addEventListener("keydown", (e: KeyboardEvent) => {
  unlockAudioOnce();
  if (ACTION_GUARD_CODES.has(e.code)) heldActionKeys.add(e.code);
  if (!menuOverlay) return;
  if (flow.screen !== "play") {
    const consumed = menuOverlay.handleKeyDown(e);
    if (consumed) {
      e.stopImmediatePropagation();
    }
  }
});

window.addEventListener("keyup", (e: KeyboardEvent) => {
  heldActionKeys.delete(e.code);
  if (heldActionKeys.size === 0) {
    menuOverlay?.releaseFreshKeyGuard();
  }
});

window.addEventListener("blur", () => {
  heldActionKeys.clear();
  menuOverlay?.releaseFreshKeyGuard();
  getPlayScene()?.clearHeldKeys();
});

document.addEventListener("visibilitychange", () => {
  audio.handleVisibilityChange(document.hidden);
  if (document.hidden) {
    getPlayScene()?.clearHeldKeys();
    if (!isTakeTurnBoot && flow.screen === "play" && !state.over) {
      flow = togglePauseOverlay(flow);
      menuOverlay?.sync();
    }
  }
});

window.addEventListener("resize", () => {
  if (!game) return;
  const ratio = dpr();
  game.scale.setZoom(1 / ratio);
  game.scale.resize(Math.floor(window.innerWidth * ratio), Math.floor(window.innerHeight * ratio));
});

const wrappedTools = {
  ...tape.tools,
  reset: {
    ...tape.tools.reset,
    args: {
      seed: { type: "number", default: 1 },
      level: { type: "number", default: 1, minimum: 1, maximum: 14 },
    },
    run: (args: { seed?: number; level?: number }) => {
      pendingHumanStart = false;
      tape.tools.reset.run(args);
      dismissMenusToPlay();
    },
  },
  play_tape: {
    ...tape.tools.play_tape,
    run: async (args: Parameters<typeof tape.tools.play_tape.run>[0]) => {
      pendingHumanStart = false;
      dismissMenusToPlay();
      const result = await tape.tools.play_tape.run(args);
      dismissMenusToPlay();
      return result;
    },
  },
};

if (import.meta.env.DEV) {
  const { connectTakeTurn } = await import("./taketurn-endpoint.js");
  connectTakeTurn({
    name: "Briar Revolt",
    version: BUILD_VERSION,
    staysAwake: true,
    round: 2,
    ready: () => true,
    letGo: () => {
      getPlayScene()?.clearHeldKeys();
      tape.act("move", 0, 0);
    },
    state: tape.state,
    about: {
      roots: { about: "Mother Dandelion root HP (0 = patch trimmed)", low: 2, show: true },
      sap: { about: "Wild sap currency for planting weeds and runners", show: true },
      "player.galeCharge": { about: "0 to 100 (zero passive trickle). Puffball Gale fires at 100" },
      "player.canDash": { about: "True when Seed-Dash is off cooldown" },
      "player.dashing": { about: "True during 0.22s invulnerable Seed-Dash" },
      "player.yanking": { about: "True while tugging a Brass Stake (0.45s)" },
      turfUnlocked: { about: "True once 2 enemies die slowed by Briar Runners, unlocking t1" },
      trowelImpacts: { about: "Count of un-yanked Trowel Stakes that slammed down into craters" },
      closeCallYanks: { about: "Count of Close-Call Stake Yanks (< 1.4s left)" },
      cloches: { about: "Active Glass Cloches sealing beds and blocking shots (crack [E] or shatter with Gale)" },
      copperStrips: { about: "Copper Strips dropped by Rollers blocking Briar Runners (strip [E] or shatter with Gale)" },
      windDraft: { about: "Active Wind Draft extending Gale reach downstream (+120px) and Nettle cap to 4 (Days 5-6)" },
      rakes: { about: "Warning or sweeping Weeding Rakes that clear unanchored Briar Runners (Days 5-6)" },
      finaleBloomReady: { about: "True on Day 6 once threats fall; trigger Puffball Gale [Space] to bloom the box and win" },
      bossPhase2: { about: "True once Master Pruner splits into dual outer-aisle blades at 50% HP" },
      shotsByPlot: { about: "65.05 real shot counts per plot against one standard shear" },
      enemiesLeft: { about: "Remaining gardener tools to defeat", losses: false },
      progress: { about: "0 to 1 share of tools defeated", show: true },
      breachLane: { about: "Lane where tools last reached Mother Dandelion" },
      advice: { about: "Current on-screen prompt shown to the player" },
    },
    actions: {
      move: {
        about: "Move Dandelion Sprite Pip. x and z from -1 to 1. Holds until changed",
        args: { x: "number", z: "number" },
        run: (a: { x: number; z: number }) => tape.act("move", a.x, a.z),
      },
      dash: {
        about: "Seed-Dash (0.22s burst at 2.3x speed, 1.8s cd, invuln; press Shift+E on gravel for a wider 74px Dash-Briar) [Shift/K]",
        run: () => tape.act("dash"),
      },
      plant_thistle: {
        about: "Plant a Bur Thistle (30 sap, 195px range) on nearest empty soil plot [1]",
        run: () => tape.act("plant_thistle"),
      },
      plant_sap: {
        about: "Plant a slowing Sap Snare (25 sap, 175px range, 42% slow splash) on nearest empty soil plot [2]",
        run: () => tape.act("plant_sap"),
      },
      plant_pod: {
        about: "Plant a Snap-Pod (45 sap, 225px range, armor-piercing shot) on nearest empty soil plot [3]",
        run: () => tape.act("plant_pod"),
      },
      plant_bramble: {
        about: "Plant a Creeping Bramble (40 sap, 230px line pierce, anchors nearby runners) on nearest empty soil plot [4]",
        run: () => tape.act("plant_bramble"),
      },
      upgrade: {
        about: "Upgrade nearest Tier 1 weed bed to Tier 2 (40 sap) [U]",
        run: () => tape.act("upgrade"),
      },
      reclaim: {
        about: "Reclaim nearest occupied bed for 75% sap refund (refused if staked or cloched) [X]",
        run: () => tape.act("reclaim"),
      },
      target_mode: {
        about: "Toggle nearest tower target mode between 'first' and 'lock' [T]",
        run: () => tape.act("target_mode"),
      },
      sprout: {
        about: "Yank a Brass Stake (0.45s), crack a Glass Cloche (0.6s), strip Copper, or Sprout a Briar Runner [E]",
        run: () => tape.act("sprout"),
      },
      gale: {
        about: "Unleash Puffball Gale at 100% charge (235px jam 2.8s, 14 dmg, nettles, shatter strips/cloches; Day 6 final bloom) [Space]",
        run: () => tape.act("gale"),
      },
    },
    tools: wrappedTools,
  });
}
