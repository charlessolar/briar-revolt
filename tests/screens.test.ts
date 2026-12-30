import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BOXES, getBox } from "../src/data/boxes";
import {
  chooseRootTrait,
  createDefaultSave,
  loadSave,
  recordDayResult,
  SAVE_KEY,
  setAssistActive,
  shouldOfferLossAssist,
  writeSave,
} from "../src/rules/save";
import {
  clampVolume,
  closeTopOverlay,
  createFlowState,
  getDefaultSettings,
  getDifficultyLabel,
  getKeyBindings,
  getNextDifficulty,
  getTextSizeMultiplier,
  loadSettings,
  openOverlay,
  resetPlayFlow,
  resetSettings,
  sanitizeSettings,
  saveSettings,
  SETTINGS_KEY,
  SETTINGS_VERSION,
  shouldTickSimulation,
  startPlayFlow,
  syncEndFlow,
  togglePauseOverlay,
  toggleSpeedMult,
  type KeyValueStorage,
} from "../src/rules/settings";
import { createGame, stepGame } from "../src/rules/sim";
import {
  buildDayEntries,
  CAMPAIGN_KEY_BINDINGS,
  getChosenTraitForDay,
  getContinueDay,
  getLossAssistUiState,
  getTraitCardsForDay,
  ROOT_TRAIT_CARDS,
  shouldPromptTraitChoice,
} from "../src/screens/MenuOverlay";

function createMemoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { dump: () => Record<string, string> } {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe("settings purity, persistence, and storage safety", () => {
  it("keeps src/rules/settings.ts free of Phaser, DOM imports, and Math.random", () => {
    const filePath = path.resolve(process.cwd(), "src/rules/settings.ts");
    const src = fs.readFileSync(filePath, "utf8");
    expect(src).not.toMatch(/from\s+["']phaser["']/i);
    expect(src).not.toMatch(/from\s+["']tone["']/i);
    expect(src).not.toMatch(/Math\.random\s*\(/);
    expect(src).not.toMatch(/\bdocument\b/);
    expect(src).not.toMatch(/\bwindow\b/);
  });

  it("loads defaults honoring system prefers-reduced-motion", () => {
    const store = createMemoryStorage();
    const normal = loadSettings(store, false);
    expect(normal.storageAvailable).toBe(true);
    expect(normal.corrupted).toBe(false);
    expect(normal.notice).toBeNull();
    expect(normal.settings).toEqual({
      version: SETTINGS_VERSION,
      masterVolume: 80,
      musicVolume: 60,
      sfxVolume: 85,
      textSize: "normal",
      reducedMotion: false,
      difficulty: "sharp",
    });

    const reduced = loadSettings(store, true);
    expect(reduced.settings.reducedMotion).toBe(true);
  });

  it("saves and reloads settings under key 'briar-revolt-settings' with sanitization", () => {
    const store = createMemoryStorage();
    const res = saveSettings(store, {
      version: SETTINGS_VERSION,
      masterVolume: 142,
      musicVolume: -12,
      sfxVolume: 44.6,
      textSize: "xl",
      reducedMotion: true,
      difficulty: "breeze",
    });
    expect(res.ok).toBe(true);
    expect(res.notice).toBeNull();
    expect(Object.keys(store.dump())).toEqual([SETTINGS_KEY]);

    const loaded = loadSettings(store, false);
    expect(loaded.corrupted).toBe(false);
    expect(loaded.settings).toEqual({
      version: SETTINGS_VERSION,
      masterVolume: 100,
      musicVolume: 0,
      sfxVolume: 45,
      textSize: "xl",
      reducedMotion: true,
      difficulty: "breeze",
    });

    const reset = resetSettings(store, false);
    expect(reset.ok).toBe(true);
    expect(reset.settings).toEqual(getDefaultSettings(false));
    expect(loadSettings(store, false).settings).toEqual(getDefaultSettings(false));
  });

  it("handles corrupted JSON, bad schema, and wrong version safely", () => {
    const badJsonStore = createMemoryStorage({ [SETTINGS_KEY]: "{not-valid-json" });
    const res1 = loadSettings(badJsonStore, false);
    expect(res1.corrupted).toBe(true);
    expect(res1.notice).toContain("could not be read");
    expect(res1.settings).toEqual(getDefaultSettings(false));
    expect(badJsonStore.getItem(SETTINGS_KEY)).toBeNull();

    const badSchemaStore = createMemoryStorage({
      [SETTINGS_KEY]: JSON.stringify({
        version: 99,
        masterVolume: "loud",
        musicVolume: Number.NaN,
        sfxVolume: 50,
        textSize: "huge",
        reducedMotion: "yes",
        difficulty: "impossible",
      }),
    });
    const res2 = loadSettings(badSchemaStore, true);
    expect(res2.corrupted).toBe(true);
    expect(res2.notice).toContain("damaged");
    expect(res2.settings.masterVolume).toBe(80);
    expect(res2.settings.musicVolume).toBe(60);
    expect(res2.settings.sfxVolume).toBe(50);
    expect(res2.settings.textSize).toBe("normal");
    expect(res2.settings.reducedMotion).toBe(true);
    expect(res2.settings.difficulty).toBe("sharp");

    expect(sanitizeSettings(null, false).valid).toBe(false);
    expect(sanitizeSettings([], true).valid).toBe(false);
    expect(clampVolume("x", 70)).toBe(70);
    expect(clampVolume(Number.POSITIVE_INFINITY, 70)).toBe(70);
  });

  it("handles blocked/missing storage without throwing", () => {
    const missing = loadSettings(null, false);
    expect(missing.storageAvailable).toBe(false);
    expect(missing.notice).toContain("no settings save");
    expect(saveSettings(null, getDefaultSettings()).ok).toBe(false);

    const throwingStore: KeyValueStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("Blocked");
      },
    };
    const loaded = loadSettings(throwingStore, false);
    expect(loaded.storageAvailable).toBe(false);
    expect(loaded.notice).toContain("no settings save");
    expect(saveSettings(throwingStore, getDefaultSettings()).ok).toBe(false);

    const throwRemoveOnly: KeyValueStorage = {
      getItem: () => "{broken",
      setItem: () => {},
      removeItem: () => {
        throw new Error("ReadOnly");
      },
    };
    const corruptedRes = loadSettings(throwRemoveOnly, false);
    expect(corruptedRes.corrupted).toBe(true);
  });

  it("exposes consistent text scale, difficulty labels, and single-source key bindings", () => {
    expect(getTextSizeMultiplier("normal")).toBe(1.0);
    expect(getTextSizeMultiplier("large")).toBeGreaterThan(1.0);
    expect(getTextSizeMultiplier("xl")).toBeGreaterThan(getTextSizeMultiplier("large"));
    expect(getDifficultyLabel("sharp")).toBe("Sharp Shears");
    expect(getDifficultyLabel("breeze")).toBe("Breeze");
    expect(getNextDifficulty("sharp")).toBe("breeze");
    expect(getNextDifficulty("breeze")).toBe("sharp");
    const keys = getKeyBindings();
    expect(keys.map((k) => k.keys)).toEqual([
      "WASD / Arrows",
      "1",
      "2",
      "3",
      "4",
      "U",
      "X",
      "E",
      "Shift / K",
      "Space",
      "T",
      "F",
      "Esc / P",
      "R",
      "M",
    ]);
    expect(keys.find((k) => k.id === "reclaim")?.note).toContain("100%");
    expect(keys.find((k) => k.id === "reclaim")?.note).toContain("75%");
    expect(keys.find((k) => k.id === "dash")?.note).toBe(
      "Invuln burst; press Shift+E on gravel for a wider Dash-Briar",
    );
    expect(keys.find((k) => k.id === "mute")?.action).toBe("Mute Audio");
    expect(keys.some((k) => k.id === "plant_thistle" && k.keys === "1")).toBe(true);
    expect(keys.some((k) => k.id === "gale" && k.keys === "Space")).toBe(true);
    expect(keys.some((k) => k.id === "pause" && k.keys === "Esc / P")).toBe(true);
  });
});

describe("experience flow, pause freeze, and clean restart", () => {
  it("keeps simulation frozen on Title, Pause, Settings, Win, and Loss", () => {
    const state = createGame(1, 1);

    let flow = createFlowState("title");
    expect(shouldTickSimulation(flow, state.over)).toBe(false);
    for (let i = 0; i < 60; i++) {
      if (shouldTickSimulation(flow, state.over)) stepGame(state);
    }
    expect(state.step).toBe(0);
    expect(state.time).toBe(0);

    // Entering play starts simulation immediately.
    flow = startPlayFlow(flow);
    expect(flow.screen).toBe("play");
    expect(flow.paused).toBe(false);
    expect(shouldTickSimulation(flow, state.over)).toBe(true);
    for (let i = 0; i < 15; i++) {
      if (shouldTickSimulation(flow, state.over)) stepGame(state);
    }
    expect(state.step).toBe(15);

    // Pause freezes simulation completely.
    flow = togglePauseOverlay(flow);
    expect(flow.screen).toBe("pause");
    expect(flow.paused).toBe(true);
    expect(shouldTickSimulation(flow, state.over)).toBe(false);
    const frozenStep = state.step;
    for (let i = 0; i < 120; i++) {
      if (shouldTickSimulation(flow, state.over)) stepGame(state);
    }
    expect(state.step).toBe(frozenStep);

    // Opening Settings from Pause keeps game frozen and restores focus target on Back.
    flow = openOverlay(flow, "settings", "pause-settings");
    expect(flow.screen).toBe("settings");
    expect(flow.paused).toBe(true);
    expect(shouldTickSimulation(flow, state.over)).toBe(false);

    const backToPause = closeTopOverlay(flow);
    expect(backToPause.restoredFocusId).toBe("pause-settings");
    expect(backToPause.flow.screen).toBe("pause");
    expect(backToPause.flow.paused).toBe(true);

    // Resuming from Pause restores active play.
    flow = togglePauseOverlay(backToPause.flow);
    expect(flow.screen).toBe("play");
    expect(flow.paused).toBe(false);
    expect(shouldTickSimulation(flow, state.over)).toBe(true);
  });

  it("handles speed toggle, overlay nesting from Title, and clean restart clearing menus", () => {
    let flow = createFlowState("title");
    flow = openOverlay(flow, "settings", "title-settings");
    expect(flow.screen).toBe("settings");
    expect(shouldTickSimulation(flow, false)).toBe(false);

    flow = togglePauseOverlay(flow); // acts as Back from Settings
    expect(flow.screen).toBe("title");
    expect(togglePauseOverlay(flow).screen).toBe("title"); // Esc on Title does not pause

    flow = openOverlay(flow, "play");
    flow = toggleSpeedMult(flow);
    expect(flow.speedMult).toBe(2);
    flow = toggleSpeedMult(flow);
    expect(flow.speedMult).toBe(1);

    flow = toggleSpeedMult(flow);
    flow = syncEndFlow(flow, true, false);
    expect(flow.screen).toBe("loss");
    expect(shouldTickSimulation(flow, true)).toBe(false);

    // Clean restart (R / Try Again / TakeTurn reset) clears menus, pause, and speed.
    const cleared = resetPlayFlow();
    expect(cleared).toEqual({
      screen: "play",
      panelStack: [],
      paused: false,
      speedMult: 1,
      returnFocusByPanel: {},
    });
    expect(shouldTickSimulation(cleared, false)).toBe(true);

    const winFlow = syncEndFlow(cleared, true, true);
    expect(winFlow.screen).toBe("win");
    expect(syncEndFlow(winFlow, false, false).screen).toBe("play");
    expect(closeTopOverlay(createFlowState("play")).restoredFocusId).toBeNull();
  });
});

describe("M3-T3 campaign save/load UI state, traits, assist, story, and TakeTurn wiring", () => {
  it("keeps MenuOverlay free of hardcoded hex colors and lists all campaign controls", () => {
    const menuSrc = fs.readFileSync(path.resolve(process.cwd(), "src/screens/MenuOverlay.ts"), "utf8");
    expect(menuSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(menuSrc).not.toMatch(/\brgba?\s*\(\s*\d/);

    const keyLabels = CAMPAIGN_KEY_BINDINGS.map((k) => k.keys);
    for (const required of ["WASD / Arrows", "1", "2", "3", "4", "U", "X", "E", "Shift / K", "Space", "T", "F", "Esc / P", "R", "M"]) {
      expect(keyLabels).toContain(required);
    }
  });

  it("derives all 6 Day Select entries without spoiling locked chalkboard notes", () => {
    const fresh = createDefaultSave();
    expect(getContinueDay(fresh)).toBe(1);
    const freshDays = buildDayEntries(fresh);
    expect(freshDays).toHaveLength(6);
    expect(freshDays[0]).toMatchObject({
      level: 1,
      name: "Day 1: Morning Sill",
      status: "OPEN",
      playable: true,
      chalkboardNote: "Trim by noon.",
      unlockCondition: "",
    });
    for (const locked of freshDays.slice(1)) {
      expect(locked.status).toBe("LOCKED");
      expect(locked.playable).toBe(false);
      expect(locked.chalkboardNote).toBe("");
      expect(locked.unlockCondition).toBe(`Complete Day ${locked.level - 1} to unlock`);
    }

    const store = createMemoryStorage();
    let mid = recordDayResult(fresh, { day: 1, won: true, roots: 4, time: 33.2, closeCallYanks: 1 });
    mid = recordDayResult(mid, { day: 2, won: true, roots: 5, time: 41.7, closeCallYanks: 2 });
    expect(writeSave(store, mid).ok).toBe(true);
    const reloaded = loadSave(store).save;
    expect(getContinueDay(reloaded)).toBe(3);

    const midDays = buildDayEntries(reloaded);
    expect(midDays[0].status).toBe("DONE");
    expect(midDays[0].bestStats?.bestRoots).toBe(4);
    expect(midDays[1].status).toBe("DONE");
    expect(midDays[2].status).toBe("OPEN");
    expect(midDays[2].chalkboardNote).toBe("Soap clears the sap.");
    expect(midDays[3].status).toBe("LOCKED");
    expect(midDays[3].chalkboardNote).toBe("");

    // Day 6 outro carries Arthur's final line cleanly.
    const day6 = getBox(6);
    expect(day6.outroLine).toBe("Keep the corner.");
    expect(BOXES.slice(0, 6).every((b) => Boolean(b.introLine && b.outroLine && b.chalkboardNote))).toBe(true);
  });

  it("wires Root Trait trade-off cards for Day 2 and Day 4 and applies choices cleanly", () => {
    expect(ROOT_TRAIT_CARDS).toHaveLength(4);
    for (const card of ROOT_TRAIT_CARDS) {
      expect(card.gain.length).toBeGreaterThan(5);
      expect(card.tradeOff.length).toBeGreaterThan(5);
    }

    const day2Cards = getTraitCardsForDay(2);
    const day4Cards = getTraitCardsForDay(4);
    expect(day2Cards?.map((c) => c.id)).toEqual(["windborne", "copper_proof"]);
    expect(day4Cards?.map((c) => c.id)).toEqual(["barbed_gust", "deep_taproot"]);
    expect(getTraitCardsForDay(1)).toBeNull();
    expect(getTraitCardsForDay(3)).toBeNull();

    let save = createDefaultSave();
    expect(shouldPromptTraitChoice(save, 2)).toBe(true);
    expect(getChosenTraitForDay(save, 2)).toBeNull();

    save = chooseRootTrait(save, "windborne");
    expect(shouldPromptTraitChoice(save, 2)).toBe(false);
    expect(getChosenTraitForDay(save, 2)).toBe("windborne");

    // Swapping within slot 1 replaces windborne cleanly and keeps slot 2 prompt active.
    save = chooseRootTrait(save, "copper_proof");
    expect(getChosenTraitForDay(save, 2)).toBe("copper_proof");
    expect(shouldPromptTraitChoice(save, 4)).toBe(true);

    save = chooseRootTrait(save, "deep_taproot");
    expect(shouldPromptTraitChoice(save, 4)).toBe(false);
    expect(getChosenTraitForDay(save, 4)).toBe("deep_taproot");
    expect(save.chosenTraits).toEqual(["copper_proof", "deep_taproot"]);

    const run = createGame(1, 5, {
      difficulty: "easy",
      carriedTurf: 2,
      traits: save.chosenTraits,
      lossAssist: false,
    });
    expect(run.traits).toEqual(["copper_proof", "deep_taproot"]);
    expect(run.roots).toBe(getBox(5).startingRoots + 2 + 1);
  });

  it("offers opt-in +25 Sap loss assist only after 2 consecutive losses and clears on win", () => {
    const store = createMemoryStorage();
    let save = createDefaultSave();
    expect(getLossAssistUiState(save, 3)).toEqual({ offered: false, active: false, losses: 0 });

    save = recordDayResult(save, { day: 3, won: false, roots: 0, time: 18, closeCallYanks: 0 });
    expect(getLossAssistUiState(save, 3)).toEqual({ offered: false, active: false, losses: 1 });

    save = recordDayResult(save, { day: 3, won: false, roots: 0, time: 20, closeCallYanks: 0 });
    expect(shouldOfferLossAssist(save, 3)).toBe(true);
    expect(getLossAssistUiState(save, 3)).toEqual({ offered: true, active: false, losses: 2 });

    save = setAssistActive(save, true);
    writeSave(store, save);
    const loaded = loadSave(store).save;
    expect(getLossAssistUiState(loaded, 3)).toEqual({ offered: true, active: true, losses: 2 });
    expect(store.dump()[SAVE_KEY]).toContain('"assistActive":true');

    const assistedRun = createGame(1, 3, {
      difficulty: "normal",
      lossAssist: loaded.assistActive && shouldOfferLossAssist(loaded, 3),
      carriedTurf: loaded.claimedTurfCount,
      traits: loaded.chosenTraits,
    });
    expect(assistedRun.sap).toBe(getBox(3).startingSap + 25);

    const toggledOff = setAssistActive(loaded, false);
    expect(getLossAssistUiState(toggledOff, 3).active).toBe(false);

    const won = recordDayResult(loaded, { day: 3, won: true, roots: 3, time: 45, closeCallYanks: 1 });
    expect(getLossAssistUiState(won, 3)).toEqual({ offered: false, active: false, losses: 0 });
  });

  it("exposes plant_pod, plant_bramble, upgrade, level max 14, and new about fields for TakeTurn", () => {
    const ttJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "taketurn.json"), "utf8")) as {
      keys: Record<string, { button?: string }>;
    };
    expect(ttJson.keys.plant_pod?.button).toBe("3");
    expect(ttJson.keys.plant_bramble?.button).toBe("4");
    expect(ttJson.keys.upgrade?.button).toBe("u");

    const mainSrc = fs.readFileSync(path.resolve(process.cwd(), "src/main.ts"), "utf8");
    expect(mainSrc).toContain("maximum: 14");
    for (const key of ["cloches", "copperStrips", "windDraft", "rakes", "finaleBloomReady", "bossPhase2"]) {
      expect(mainSrc).toContain(`${key}:`);
    }
    for (const action of ["plant_pod:", "plant_bramble:", "upgrade:"]) {
      expect(mainSrc).toContain(action);
    }
    expect(mainSrc).toContain("carriedTurf: 0");
    expect(mainSrc).toContain("lossAssist: false");
    expect(mainSrc).toContain("traits: []");
  });
});
