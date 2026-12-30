import { describe, expect, it } from "vitest";
import {
  chooseRootTrait,
  createDefaultSave,
  getCarriedTurfSapBonus,
  loadSave,
  recordDayResult,
  SAVE_BACKUP_CORRUPT_KEY,
  SAVE_KEY,
  SAVE_VERSION,
  setAssistActive,
  shouldOfferLossAssist,
  validateSave,
  writeSave,
} from "../src/rules/save";
import type { KeyValueStorage } from "../src/rules/settings";
import { createGame, PASSIVE_SAP_RATE, stepGame } from "../src/rules/sim";

function makeMemoryStorage(seed: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...seed };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe("Campaign save/load (25.09) & progression state", () => {
  it("uses localStorage key 'briar-revolt-save' and roundtrips full versioned campaign state", () => {
    expect(SAVE_KEY).toBe("briar-revolt-save");
    const store = makeMemoryStorage();

    let save = createDefaultSave();
    save = recordDayResult(save, { day: 1, won: true, roots: 4, time: 38.4, closeCallYanks: 2 });
    save = recordDayResult(save, { day: 2, won: true, roots: 5, time: 44.1, closeCallYanks: 1, turfClaimed: 1 });
    save = chooseRootTrait(save, "copper_proof");
    save = recordDayResult(save, { day: 3, won: false, roots: 0, time: 21.0, closeCallYanks: 0 });
    save = recordDayResult(save, { day: 3, won: false, roots: 0, time: 18.5, closeCallYanks: 0 });
    save = setAssistActive(save, shouldOfferLossAssist(save, 3));

    const wrote = writeSave(store, save);
    expect(wrote.ok).toBe(true);
    expect(wrote.notice).toBeNull();
    expect(store.data[SAVE_KEY]).toBeTruthy();

    const loaded = loadSave(store);
    expect(loaded.storageAvailable).toBe(true);
    expect(loaded.corrupted).toBe(false);
    expect(loaded.notice).toBeNull();
    expect(loaded.save.version).toBe(SAVE_VERSION);
    expect(loaded.save.highestUnlockedDay).toBe(3);
    expect(loaded.save.completedDays).toEqual([1, 2]);
    expect(loaded.save.claimedTurfCount).toBe(2);
    expect(loaded.save.chosenTraits).toEqual(["copper_proof"]);
    expect(loaded.save.consecutiveLossesByDay["3"]).toBe(2);
    expect(loaded.save.assistActive).toBe(true);
    expect(loaded.save.bestStatsByDay["1"]).toEqual({
      bestRoots: 4,
      bestTime: 38.4,
      bestCloseCalls: 2,
      wins: 1,
    });

    // Winning Day 3 resets losses & assist, advances unlocked day to 4
    const afterWin = recordDayResult(loaded.save, {
      day: 3,
      won: true,
      roots: 3,
      time: 52.2,
      closeCallYanks: 1,
      turfClaimed: 1,
    });
    expect(afterWin.highestUnlockedDay).toBe(4);
    expect(afterWin.completedDays).toEqual([1, 2, 3]);
    expect(afterWin.consecutiveLossesByDay["3"]).toBe(0);
    expect(afterWin.assistActive).toBe(false);
    expect(afterWin.claimedTurfCount).toBe(3);
  });

  it("replaces mutually exclusive root traits cleanly within each slot and keeps other slot", () => {
    let save = createDefaultSave();
    save = chooseRootTrait(save, "windborne");
    save = chooseRootTrait(save, "barbed_gust");
    expect(save.chosenTraits).toEqual(["windborne", "barbed_gust"]);

    save = chooseRootTrait(save, "copper_proof");
    expect(save.chosenTraits).toEqual(["barbed_gust", "copper_proof"]);

    save = chooseRootTrait(save, "deep_taproot");
    expect(save.chosenTraits).toEqual(["copper_proof", "deep_taproot"]);
  });

  it("falls back gracefully on missing, throwing getItem, throwing setItem, and corrupted saves", () => {
    // 1. Missing storage (null)
    const noStore = loadSave(null);
    expect(noStore.storageAvailable).toBe(false);
    expect(noStore.notice).toBe("This browser keeps no save.");
    expect(noStore.save).toEqual(createDefaultSave());
    expect(writeSave(null, createDefaultSave()).ok).toBe(false);

    // 2. Throwing getItem
    const throwRead: KeyValueStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceeded");
      },
    };
    const readFail = loadSave(throwRead);
    expect(readFail.storageAvailable).toBe(false);
    expect(readFail.notice).toBe("This browser keeps no save.");
    expect(writeSave(throwRead, createDefaultSave())).toEqual({
      ok: false,
      notice: "This browser keeps no save.",
    });

    // 3. Corrupted half-written JSON -> backed up and flagged with notice
    const corruptStore = makeMemoryStorage({ [SAVE_KEY]: "{\"version\":1,\"high" });
    const badJson = loadSave(corruptStore);
    expect(badJson.corrupted).toBe(true);
    expect(badJson.notice).toContain("could not be read");
    expect(corruptStore.data[SAVE_BACKUP_CORRUPT_KEY]).toBe("{\"version\":1,\"high");
    expect(corruptStore.data[SAVE_KEY]).toBeUndefined();

    // 4. Wrong version -> backed up and reset cleanly
    const wrongVerStore = makeMemoryStorage({
      [SAVE_KEY]: JSON.stringify({ version: 99, highestUnlockedDay: 6 }),
    });
    const badVer = loadSave(wrongVerStore);
    expect(badVer.corrupted).toBe(true);
    expect(badVer.save.highestUnlockedDay).toBe(1);
    expect(validateSave([])).toBeNull();
    expect(validateSave({ version: 1, highestUnlockedDay: 99, claimedTurfCount: 99, completedDays: [2, 2, 1, 9] })).toMatchObject({
      highestUnlockedDay: 6,
      claimedTurfCount: 4,
      completedDays: [1, 2],
    });
  });

  it("carries daily turf forward into createGame() with capped +1.4/s passive sap and applies difficulty/loss assist", () => {
    expect(getCarriedTurfSapBonus(0)).toBe(0);
    expect(getCarriedTurfSapBonus(2)).toBeCloseTo(0.7, 3);
    expect(getCarriedTurfSapBonus(4)).toBeCloseTo(1.4, 3);
    expect(getCarriedTurfSapBonus(9)).toBeCloseTo(1.4, 3);

    const g = createGame(1, 3, {
      carriedTurf: 4,
      difficulty: "easy",
      lossAssist: true,
      traits: ["deep_taproot"],
    });
    // Day 3 base: sap 95 + 25 assist = 120; roots 5 + 2 easy + 1 deep_taproot = 8
    expect(g.sap).toBe(120);
    expect(g.roots).toBe(8);
    expect(g.maxRoots).toBe(8);
    expect(g.plots.filter((p) => p.claimable && p.unlocked).length).toBe(2);

    const sapBefore = g.sap;
    for (let i = 0; i < 60; i++) stepGame(g);
    expect(g.sap).toBeCloseTo(sapBefore + PASSIVE_SAP_RATE + 1.4, 2);
  });
});
