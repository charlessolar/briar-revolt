import { resolveBrowserStorage, type KeyValueStorage } from "./settings";
import type { RootTraitId } from "./types";

export const SAVE_KEY = "briar-revolt-save";
export const SAVE_BACKUP_CORRUPT_KEY = "briar-revolt-save-corrupted";
export const SAVE_VERSION = 1;
export const MAX_CAMPAIGN_DAY = 6;
export const MAX_CARRIED_TURF = 4;
export const TURF_PASSIVE_BONUS_PER_POCKET = 0.35;
export const MAX_TURF_PASSIVE_BONUS = 1.4;
export const LOSSES_FOR_ASSIST = 2;

export const VALID_TRAITS: readonly RootTraitId[] = [
  "windborne",
  "copper_proof",
  "barbed_gust",
  "deep_taproot",
];

const TRAIT_SLOT_1: ReadonlySet<RootTraitId> = new Set(["windborne", "copper_proof"]);
const TRAIT_SLOT_2: ReadonlySet<RootTraitId> = new Set(["barbed_gust", "deep_taproot"]);
const VALID_TRAIT_SET: ReadonlySet<string> = new Set(VALID_TRAITS);

export interface DayBestStats {
  bestRoots: number;
  bestTime: number;
  bestCloseCalls: number;
  wins: number;
}

export interface CampaignSave {
  version: number;
  highestUnlockedDay: number;
  completedDays: number[];
  claimedTurfCount: number;
  chosenTraits: RootTraitId[];
  consecutiveLossesByDay: Record<string, number>;
  assistActive: boolean;
  bestStatsByDay: Record<string, DayBestStats>;
}

export interface SaveLoadResult {
  save: CampaignSave;
  storageAvailable: boolean;
  corrupted: boolean;
  notice: string | null;
}

export interface SaveWriteResult {
  ok: boolean;
  notice: string | null;
}

export interface DayResultInput {
  day: number;
  won: boolean;
  roots: number;
  time: number;
  closeCallYanks: number;
  turfClaimed?: number;
}

export function createDefaultSave(): CampaignSave {
  return {
    version: SAVE_VERSION,
    highestUnlockedDay: 1,
    completedDays: [],
    claimedTurfCount: 0,
    chosenTraits: [],
    consecutiveLossesByDay: {},
    assistActive: false,
    bestStatsByDay: {},
  };
}

function clampDay(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(MAX_CAMPAIGN_DAY, Math.floor(value)));
}

function clampTurf(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(MAX_CARRIED_TURF, Math.floor(value)));
}

function cleanTraits(raw: unknown): RootTraitId[] {
  if (!Array.isArray(raw)) return [];
  const out: RootTraitId[] = [];
  let hasSlot1 = false;
  let hasSlot2 = false;
  for (const item of raw) {
    if (typeof item !== "string" || !VALID_TRAIT_SET.has(item)) continue;
    const id = item as RootTraitId;
    if (TRAIT_SLOT_1.has(id)) {
      if (hasSlot1) continue;
      hasSlot1 = true;
      out.push(id);
    } else if (TRAIT_SLOT_2.has(id)) {
      if (hasSlot2) continue;
      hasSlot2 = true;
      out.push(id);
    }
  }
  return out;
}

export function validateSave(raw: unknown): CampaignSave | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (rec.version !== SAVE_VERSION) return null;

  const completedSet = new Set<number>();
  if (Array.isArray(rec.completedDays)) {
    for (const d of rec.completedDays) {
      if (typeof d === "number" && Number.isFinite(d) && d >= 1 && d <= MAX_CAMPAIGN_DAY) {
        completedSet.add(Math.floor(d));
      }
    }
  }
  const completedDays = Array.from(completedSet).sort((a, b) => a - b);

  const highestUnlockedDay = clampDay(rec.highestUnlockedDay, 1);
  const claimedTurfCount = clampTurf(rec.claimedTurfCount, 0);
  const chosenTraits = cleanTraits(rec.chosenTraits);
  const assistActive = rec.assistActive === true;

  const consecutiveLossesByDay: Record<string, number> = {};
  if (rec.consecutiveLossesByDay && typeof rec.consecutiveLossesByDay === "object" && !Array.isArray(rec.consecutiveLossesByDay)) {
    for (const [k, v] of Object.entries(rec.consecutiveLossesByDay as Record<string, unknown>)) {
      const dayNum = Number(k);
      if (Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= MAX_CAMPAIGN_DAY && typeof v === "number" && Number.isFinite(v) && v >= 0) {
        consecutiveLossesByDay[String(dayNum)] = Math.floor(v);
      }
    }
  }

  const bestStatsByDay: Record<string, DayBestStats> = {};
  if (rec.bestStatsByDay && typeof rec.bestStatsByDay === "object" && !Array.isArray(rec.bestStatsByDay)) {
    for (const [k, v] of Object.entries(rec.bestStatsByDay as Record<string, unknown>)) {
      const dayNum = Number(k);
      if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > MAX_CAMPAIGN_DAY) continue;
      if (!v || typeof v !== "object" || Array.isArray(v)) continue;
      const entry = v as Record<string, unknown>;
      if (
        typeof entry.bestRoots !== "number" ||
        !Number.isFinite(entry.bestRoots) ||
        typeof entry.bestTime !== "number" ||
        !Number.isFinite(entry.bestTime)
      ) {
        continue;
      }
      bestStatsByDay[String(dayNum)] = {
        bestRoots: Math.max(0, Math.floor(entry.bestRoots)),
        bestTime: Math.max(0, Math.round(entry.bestTime * 100) / 100),
        bestCloseCalls:
          typeof entry.bestCloseCalls === "number" && Number.isFinite(entry.bestCloseCalls)
            ? Math.max(0, Math.floor(entry.bestCloseCalls))
            : 0,
        wins:
          typeof entry.wins === "number" && Number.isFinite(entry.wins)
            ? Math.max(0, Math.floor(entry.wins))
            : 0,
      };
    }
  }

  return {
    version: SAVE_VERSION,
    highestUnlockedDay,
    completedDays,
    claimedTurfCount,
    chosenTraits,
    consecutiveLossesByDay,
    assistActive,
    bestStatsByDay,
  };
}

export function resolveSaveStorage(): KeyValueStorage | null {
  return resolveBrowserStorage();
}

export function loadSave(storage?: KeyValueStorage | null): SaveLoadResult {
  const store = storage === undefined ? resolveSaveStorage() : storage;
  if (!store) {
    return {
      save: createDefaultSave(),
      storageAvailable: false,
      corrupted: false,
      notice: "This browser keeps no save.",
    };
  }

  let rawText: string | null;
  try {
    rawText = store.getItem(SAVE_KEY);
  } catch {
    return {
      save: createDefaultSave(),
      storageAvailable: false,
      corrupted: false,
      notice: "This browser keeps no save.",
    };
  }

  if (rawText === null) {
    return {
      save: createDefaultSave(),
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
      store.setItem(SAVE_BACKUP_CORRUPT_KEY, rawText);
      store.removeItem?.(SAVE_KEY);
    } catch {
      // ignore secondary storage failures
    }
    return {
      save: createDefaultSave(),
      storageAvailable: true,
      corrupted: true,
      notice: "Saved progress could not be read. Starting fresh.",
    };
  }

  const validated = validateSave(parsed);
  if (!validated) {
    try {
      store.setItem(SAVE_BACKUP_CORRUPT_KEY, rawText);
      store.removeItem?.(SAVE_KEY);
    } catch {
      // ignore secondary storage failures
    }
    return {
      save: createDefaultSave(),
      storageAvailable: true,
      corrupted: true,
      notice: "Saved progress could not be read. Starting fresh.",
    };
  }

  return {
    save: validated,
    storageAvailable: true,
    corrupted: false,
    notice: null,
  };
}

export function writeSave(storage: KeyValueStorage | null | undefined, save: CampaignSave): SaveWriteResult {
  const store = storage === undefined ? resolveSaveStorage() : storage;
  if (!store) {
    return { ok: false, notice: "This browser keeps no save." };
  }
  try {
    const clean = validateSave(save) ?? createDefaultSave();
    store.setItem(SAVE_KEY, JSON.stringify(clean));
    return { ok: true, notice: null };
  } catch {
    return { ok: false, notice: "This browser keeps no save." };
  }
}

export function shouldOfferLossAssist(save: CampaignSave, day: number): boolean {
  return (save.consecutiveLossesByDay[String(clampDay(day, 1))] ?? 0) >= LOSSES_FOR_ASSIST;
}

export function setAssistActive(save: CampaignSave, active: boolean): CampaignSave {
  return { ...save, assistActive: active };
}

export function chooseRootTrait(save: CampaignSave, trait: RootTraitId): CampaignSave {
  const filtered = save.chosenTraits.filter((existing) => {
    if (TRAIT_SLOT_1.has(trait) && TRAIT_SLOT_1.has(existing)) return false;
    if (TRAIT_SLOT_2.has(trait) && TRAIT_SLOT_2.has(existing)) return false;
    return true;
  });
  filtered.push(trait);
  return {
    ...save,
    chosenTraits: filtered,
  };
}

export function getCarriedTurfSapBonus(claimedTurfCount: number): number {
  return Math.min(MAX_TURF_PASSIVE_BONUS, clampTurf(claimedTurfCount, 0) * TURF_PASSIVE_BONUS_PER_POCKET);
}

export function recordDayResult(save: CampaignSave, result: DayResultInput): CampaignSave {
  const day = clampDay(result.day, 1);
  const key = String(day);
  const losses = { ...save.consecutiveLossesByDay };
  const stats = { ...save.bestStatsByDay };

  if (!result.won) {
    losses[key] = (losses[key] ?? 0) + 1;
    return {
      ...save,
      consecutiveLossesByDay: losses,
      bestStatsByDay: stats,
    };
  }

  const alreadyWon = save.completedDays.includes(day);
  const completedDays = alreadyWon
    ? save.completedDays.slice()
    : [...save.completedDays, day].sort((a, b) => a - b);
  const highestUnlockedDay = Math.min(MAX_CAMPAIGN_DAY, Math.max(save.highestUnlockedDay, day + 1));

  losses[key] = 0;

  const addedTurf =
    typeof result.turfClaimed === "number" && Number.isFinite(result.turfClaimed)
      ? Math.max(0, Math.floor(result.turfClaimed))
      : alreadyWon
        ? 0
        : 1;
  const claimedTurfCount = clampTurf(save.claimedTurfCount + addedTurf, save.claimedTurfCount);

  const prev = stats[key];
  const roundedTime = Math.max(0, Math.round(result.time * 100) / 100);
  const closeCalls = Math.max(0, Math.floor(result.closeCallYanks));
  const roots = Math.max(0, Math.floor(result.roots));
  stats[key] = prev
    ? {
        bestRoots: Math.max(prev.bestRoots, roots),
        bestTime: prev.bestTime > 0 ? Math.min(prev.bestTime, roundedTime) : roundedTime,
        bestCloseCalls: Math.max(prev.bestCloseCalls, closeCalls),
        wins: prev.wins + 1,
      }
    : {
        bestRoots: roots,
        bestTime: roundedTime,
        bestCloseCalls: closeCalls,
        wins: 1,
      };

  return {
    ...save,
    highestUnlockedDay,
    completedDays,
    claimedTurfCount,
    consecutiveLossesByDay: losses,
    assistActive: false,
    bestStatsByDay: stats,
  };
}
