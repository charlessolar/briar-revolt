export const SETTINGS_KEY = "briar-revolt-settings";
export const SETTINGS_VERSION = 1;

export type TextSize = "normal" | "large" | "xl";
export type Difficulty = "sharp" | "breeze";
export type ScreenMode =
  | "title"
  | "menu"
  | "day-select"
  | "how-to-play"
  | "play"
  | "pause"
  | "settings"
  | "win"
  | "loss";

export interface GameSettings {
  version: number;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  textSize: TextSize;
  reducedMotion: boolean;
  difficulty: Difficulty;
}

export interface KeyValueStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export interface SettingsLoadResult {
  settings: GameSettings;
  storageAvailable: boolean;
  corrupted: boolean;
  notice: string | null;
}

export interface SettingsSaveResult {
  ok: boolean;
  notice: string | null;
}

export interface KeyBindingEntry {
  id: string;
  action: string;
  keys: string;
  note: string;
}

export const KEY_BINDINGS: readonly KeyBindingEntry[] = [
  { id: "move", action: "Move Pip", keys: "WASD / Arrows", note: "Walk across the moss bed" },
  { id: "plant_thistle", action: "Bur Thistle", keys: "1", note: "Fast bur darts (30 sap)" },
  { id: "plant_sap", action: "Sap Snare", keys: "2", note: "Slowing resin splash (25 sap)" },
  { id: "plant_pod", action: "Snap-Pod", keys: "3", note: "Armor-piercing shot (45 sap, Day 2+)" },
  { id: "plant_bramble", action: "Creeping Bramble", keys: "4", note: "Line pierce & anchor (40 sap, Day 4+)" },
  { id: "upgrade", action: "Upgrade Bed", keys: "U", note: "Raise Tier-1 bed to Tier-2 (40 sap, Day 3+)" },
  { id: "reclaim", action: "Reclaim Bed", keys: "X", note: "Clear nearest bed (100% pre-wave, 75% in-wave)" },
  { id: "sprout", action: "Yank / Crack / Strip / Briar", keys: "E", note: "Yank Stake, Crack Cloche, Strip Copper, or Briar" },
  { id: "dash", action: "Seed-Dash", keys: "Shift / K", note: "Invuln burst; press Shift+E on gravel for a wider Dash-Briar" },
  { id: "gale", action: "Puffball Gale", keys: "Space", note: "At 100% wind: jam tools and sprout nettles" },
  { id: "target_mode", action: "Target Mode", keys: "T", note: "Toggle First or Lock on nearest weed" },
  { id: "speed", action: "Speed 1x / 2x", keys: "F", note: "Double simulation pace without changing rules" },
  { id: "pause", action: "Pause / Back", keys: "Esc / P", note: "Freeze garden or close current panel" },
  { id: "restart", action: "Retry Day", keys: "R", note: "Instant clean retry from step zero" },
  { id: "mute", action: "Mute Audio", keys: "M", note: "Toggle garden audio mute" },
];

export interface FlowState {
  screen: ScreenMode;
  panelStack: ScreenMode[];
  paused: boolean;
  speedMult: 1 | 2;
  returnFocusByPanel: Record<string, string>;
}

const VALID_TEXT_SIZES = new Set<TextSize>(["normal", "large", "xl"]);
const VALID_DIFFICULTIES = new Set<Difficulty>(["sharp", "breeze"]);

export function getKeyBindings(): readonly KeyBindingEntry[] {
  return KEY_BINDINGS;
}

export function getDefaultSettings(systemReducedMotion = false): GameSettings {
  return {
    version: SETTINGS_VERSION,
    masterVolume: 80,
    musicVolume: 60,
    sfxVolume: 85,
    textSize: "normal",
    reducedMotion: Boolean(systemReducedMotion),
    difficulty: "sharp",
  };
}

export function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function sanitizeSettings(
  raw: unknown,
  systemReducedMotion = false,
): { settings: GameSettings; valid: boolean } {
  const defaults = getDefaultSettings(systemReducedMotion);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { settings: defaults, valid: false };
  }
  const rec = raw as Record<string, unknown>;
  const versionOk = rec.version === undefined || rec.version === SETTINGS_VERSION;
  const masterOk = typeof rec.masterVolume === "number" && Number.isFinite(rec.masterVolume);
  const musicOk = typeof rec.musicVolume === "number" && Number.isFinite(rec.musicVolume);
  const sfxOk = typeof rec.sfxVolume === "number" && Number.isFinite(rec.sfxVolume);
  const textOk = typeof rec.textSize === "string" && VALID_TEXT_SIZES.has(rec.textSize as TextSize);
  const motionOk = typeof rec.reducedMotion === "boolean";
  const diffOk = typeof rec.difficulty === "string" && VALID_DIFFICULTIES.has(rec.difficulty as Difficulty);

  const settings: GameSettings = {
    version: SETTINGS_VERSION,
    masterVolume: clampVolume(rec.masterVolume, defaults.masterVolume),
    musicVolume: clampVolume(rec.musicVolume, defaults.musicVolume),
    sfxVolume: clampVolume(rec.sfxVolume, defaults.sfxVolume),
    textSize: textOk ? (rec.textSize as TextSize) : defaults.textSize,
    reducedMotion: motionOk ? (rec.reducedMotion as boolean) : defaults.reducedMotion,
    difficulty: diffOk ? (rec.difficulty as Difficulty) : defaults.difficulty,
  };

  return {
    settings,
    valid: versionOk && masterOk && musicOk && sfxOk && textOk && motionOk && diffOk,
  };
}

export function resolveBrowserStorage(): KeyValueStorage | null {
  try {
    const holder = globalThis as { localStorage?: KeyValueStorage };
    return holder.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadSettings(
  storage: KeyValueStorage | null | undefined = resolveBrowserStorage(),
  systemReducedMotion = false,
): SettingsLoadResult {
  const defaults = getDefaultSettings(systemReducedMotion);
  if (!storage) {
    return {
      settings: defaults,
      storageAvailable: false,
      corrupted: false,
      notice: "This browser keeps no settings save.",
    };
  }

  let rawText: string | null;
  try {
    rawText = storage.getItem(SETTINGS_KEY);
  } catch {
    return {
      settings: defaults,
      storageAvailable: false,
      corrupted: false,
      notice: "This browser keeps no settings save.",
    };
  }

  if (rawText === null) {
    return {
      settings: defaults,
      storageAvailable: true,
      corrupted: false,
      notice: null,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    try {
      storage.removeItem?.(SETTINGS_KEY);
    } catch {
      // Ignore cleanup failures when storage is restricted.
    }
    return {
      settings: defaults,
      storageAvailable: true,
      corrupted: true,
      notice: "Saved settings could not be read. Using defaults.",
    };
  }

  const sanitized = sanitizeSettings(parsed, systemReducedMotion);
  if (!sanitized.valid) {
    return {
      settings: sanitized.settings,
      storageAvailable: true,
      corrupted: true,
      notice: "Saved settings looked damaged. Restored safe defaults.",
    };
  }

  return {
    settings: sanitized.settings,
    storageAvailable: true,
    corrupted: false,
    notice: null,
  };
}

export function saveSettings(
  storage: KeyValueStorage | null | undefined,
  settings: GameSettings,
): SettingsSaveResult {
  if (!storage) {
    return { ok: false, notice: "This browser keeps no settings save." };
  }
  const clean = sanitizeSettings(settings, settings.reducedMotion).settings;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(clean));
    return { ok: true, notice: null };
  } catch {
    return { ok: false, notice: "This browser keeps no settings save." };
  }
}

export function resetSettings(
  storage: KeyValueStorage | null | undefined,
  systemReducedMotion = false,
): { settings: GameSettings; ok: boolean; notice: string | null } {
  const settings = getDefaultSettings(systemReducedMotion);
  const saved = saveSettings(storage, settings);
  return { settings, ok: saved.ok, notice: saved.notice };
}

export function getTextSizeMultiplier(size: TextSize): number {
  if (size === "large") return 1.15;
  if (size === "xl") return 1.32;
  return 1.0;
}

export function getDifficultyLabel(difficulty: Difficulty): string {
  return difficulty === "breeze" ? "Breeze" : "Sharp Shears";
}

export function getNextDifficulty(difficulty: Difficulty): Difficulty {
  return difficulty === "sharp" ? "breeze" : "sharp";
}

export function createFlowState(initialScreen: ScreenMode = "title"): FlowState {
  if (initialScreen === "play") {
    return { screen: "play", panelStack: [], paused: false, speedMult: 1, returnFocusByPanel: {} };
  }
  return {
    screen: initialScreen,
    panelStack: [initialScreen],
    paused: initialScreen === "pause",
    speedMult: 1,
    returnFocusByPanel: {},
  };
}

export function resetPlayFlow(): FlowState {
  return {
    screen: "play",
    panelStack: [],
    paused: false,
    speedMult: 1,
    returnFocusByPanel: {},
  };
}

export function startPlayFlow(flow: FlowState): FlowState {
  return {
    screen: "play",
    panelStack: [],
    paused: false,
    speedMult: flow.speedMult,
    returnFocusByPanel: {},
  };
}

export function openOverlay(flow: FlowState, next: ScreenMode, returnFocusId?: string): FlowState {
  if (next === "play") return startPlayFlow(flow);
  const stack = [...flow.panelStack];
  if (stack[stack.length - 1] !== next) {
    stack.push(next);
  }
  const returnFocusByPanel = { ...flow.returnFocusByPanel };
  if (returnFocusId) {
    returnFocusByPanel[next] = returnFocusId;
  }
  return {
    ...flow,
    screen: next,
    panelStack: stack,
    paused: flow.paused || stack.includes("pause"),
    returnFocusByPanel,
  };
}

export function closeTopOverlay(flow: FlowState): { flow: FlowState; restoredFocusId: string | null } {
  if (flow.panelStack.length === 0) {
    return { flow, restoredFocusId: null };
  }
  const closing = flow.panelStack[flow.panelStack.length - 1];
  const remaining = flow.panelStack.slice(0, -1);
  const returnFocusByPanel = { ...flow.returnFocusByPanel };
  const restoredFocusId = returnFocusByPanel[closing] ?? null;
  delete returnFocusByPanel[closing];
  const nextScreen: ScreenMode = remaining.length > 0 ? remaining[remaining.length - 1] : "play";
  return {
    flow: {
      ...flow,
      screen: nextScreen,
      panelStack: remaining,
      paused: remaining.includes("pause"),
      returnFocusByPanel,
    },
    restoredFocusId,
  };
}

export function togglePauseOverlay(flow: FlowState): FlowState {
  if (flow.screen === "play") {
    return openOverlay(flow, "pause");
  }
  if (flow.screen === "pause") {
    return closeTopOverlay(flow).flow;
  }
  if (flow.screen === "settings" || flow.screen === "how-to-play" || flow.screen === "day-select" || flow.screen === "menu") {
    return closeTopOverlay(flow).flow;
  }
  return flow;
}

export function syncEndFlow(flow: FlowState, over: boolean, won: boolean): FlowState {
  if (over && flow.screen === "play") {
    const endScreen: ScreenMode = won ? "win" : "loss";
    return {
      ...flow,
      screen: endScreen,
      panelStack: [endScreen],
      paused: false,
    };
  }
  if (!over && (flow.screen === "win" || flow.screen === "loss")) {
    return startPlayFlow(flow);
  }
  return flow;
}

export function toggleSpeedMult(flow: FlowState): FlowState {
  return { ...flow, speedMult: flow.speedMult === 1 ? 2 : 1 };
}

export function shouldTickSimulation(flow: FlowState, simOver: boolean): boolean {
  if (simOver) return false;
  return flow.screen === "play" && !flow.paused;
}
