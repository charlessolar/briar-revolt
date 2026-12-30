import * as Tone from "tone";
import type { GameSettings } from "../rules/settings";
import type { SoundEvent } from "../rules/types";

export const MOTIF_NOTES = ["D4", "F4", "G4", "A4", "C5"] as const;
export const HOME_NOTE = "D4";
export const PENTATONIC_CLASSES = ["D", "F", "G", "A", "C"] as const;

export const WIN_PARTIAL_NOTES = ["D4", "F4", "G4", "A4"] as const;
export const WIN_FINALE_NOTES = ["D4", "F4", "G4", "A4", "C5", "D4"] as const;
export const LOSS_STING_NOTES = ["A4", "G4", "F4"] as const;

// -10 dB = 10^(-10/20) ~= 0.3162 (music.md M10)
export const WARNING_DUCK_GAIN = Math.pow(10, -10 / 20);
export const WARNING_DUCK_ATTACK_S = 0.1;
export const WARNING_DUCK_RELEASE_S = 1.0;
export const PAUSE_DUCK_GAIN = 0.22;
export const PAUSE_RAMP_S = 0.18;
export const LIMITER_THRESHOLD_DB = -3;

export type SceneId = "title" | "windowsill" | "patio" | "coldframe" | "finale";
export type SceneScoreId = SceneId | "danger" | "win" | "loss";
export type InstrumentId = "marimba" | "flute" | "shears" | "glass" | "rootBass" | "lowDrum";
export type AudioEventType =
  | SoundEvent["type"]
  | "sprout"
  | "hit"
  | "cloche_crack"
  | "refused"
  | "ui_click";

export interface AudioEvent {
  type: AudioEventType;
  x?: number;
  z?: number;
}

export interface SceneScore {
  id: SceneScoreId;
  feeling: string;
  bpm: number;
  instruments: readonly InstrumentId[];
  /** Melody pattern in 8th-note steps (2 steps per beat for loops). */
  pattern: readonly (string | null)[];
  melodyBeats: number;
  /** Low drone/root pattern in 8th-note steps (monophonic, D/A fifth). */
  bassPattern: readonly (string | null)[];
  bassBeats: number;
  /** Percussion/chime pulse pattern in 8th-note steps. */
  pulsePattern: readonly (string | null)[];
  pulseBeats: number;
  loop: boolean;
  quietAfter: boolean;
  resolvesHome: boolean;
  motifCoverage: "fragment" | "partial" | "full" | "falling";
}

export interface SfxRecipe {
  direction: "up" | "down" | "flat";
  durationS: number;
  brightness: "dark" | "mid" | "bright";
  timbre: "wood" | "wind" | "metal" | "glass" | "mixed";
  bus: "sfx" | "warning";
  isWarning: boolean;
  shuffled: boolean;
}

export const SFX_RECIPES: Readonly<Record<Exclude<AudioEventType, "win" | "lose">, SfxRecipe>> = {
  plant: { direction: "up", durationS: 0.11, brightness: "mid", timbre: "wood", bus: "sfx", isWarning: false, shuffled: true },
  runner: { direction: "up", durationS: 0.16, brightness: "mid", timbre: "wind", bus: "sfx", isWarning: false, shuffled: true },
  sprout: { direction: "up", durationS: 0.16, brightness: "mid", timbre: "wind", bus: "sfx", isWarning: false, shuffled: true },
  dash: { direction: "up", durationS: 0.14, brightness: "bright", timbre: "wind", bus: "sfx", isWarning: false, shuffled: false },
  yank_start: { direction: "up", durationS: 0.18, brightness: "dark", timbre: "wood", bus: "sfx", isWarning: false, shuffled: false },
  yank_ok: { direction: "up", durationS: 0.22, brightness: "bright", timbre: "glass", bus: "sfx", isWarning: false, shuffled: false },
  yank_close: { direction: "up", durationS: 0.34, brightness: "bright", timbre: "glass", bus: "sfx", isWarning: false, shuffled: false },
  yank_cancel: { direction: "down", durationS: 0.07, brightness: "dark", timbre: "wood", bus: "sfx", isWarning: false, shuffled: false },
  trowel_slam: { direction: "down", durationS: 0.32, brightness: "dark", timbre: "mixed", bus: "warning", isWarning: true, shuffled: false },
  snip: { direction: "down", durationS: 0.11, brightness: "bright", timbre: "metal", bus: "warning", isWarning: true, shuffled: true },
  gale: { direction: "up", durationS: 0.56, brightness: "bright", timbre: "wind", bus: "sfx", isWarning: false, shuffled: false },
  turf_unlock: { direction: "up", durationS: 0.46, brightness: "mid", timbre: "glass", bus: "sfx", isWarning: false, shuffled: false },
  kill: { direction: "down", durationS: 0.18, brightness: "bright", timbre: "metal", bus: "sfx", isWarning: false, shuffled: true },
  hit: { direction: "flat", durationS: 0.08, brightness: "mid", timbre: "mixed", bus: "sfx", isWarning: false, shuffled: true },
  reclaim: { direction: "down", durationS: 0.13, brightness: "mid", timbre: "wood", bus: "sfx", isWarning: false, shuffled: false },
  cloche_crack: { direction: "up", durationS: 0.28, brightness: "bright", timbre: "glass", bus: "sfx", isWarning: false, shuffled: false },
  leak: { direction: "down", durationS: 0.29, brightness: "dark", timbre: "wood", bus: "warning", isWarning: true, shuffled: false },
  refused: { direction: "flat", durationS: 0.12, brightness: "dark", timbre: "wood", bus: "sfx", isWarning: false, shuffled: false },
  ui_click: { direction: "flat", durationS: 0.04, brightness: "mid", timbre: "wood", bus: "sfx", isWarning: false, shuffled: true },
};

/**
 * Polymetric D-minor pentatonic scores (M02, M03, M04, M05, M06, M07).
 * Looping scenes use 16-beat melody (32 eighth-notes), 12-beat bass (24 eighth-notes),
 * and 20-beat pulse (40 eighth-notes). lcm(16, 12, 20) = 240 beats (60 bars).
 * Only WIN_FINALE_NOTES contains the full 5-note motif resolving onto home note D4.
 */
export const SCENE_SCORES: Readonly<Record<SceneScoreId, SceneScore>> = {
  title: {
    id: "title",
    feeling: "quiet promise",
    bpm: 84,
    instruments: ["flute"],
    melodyBeats: 16,
    pattern: [
      "D4", null, null, null, "F4", null, null, null,
      "G4", null, null, null, null, null, "A4", null,
      null, null, null, null, "C5", null, null, null,
      "A4", null, null, null, null, null, null, null,
    ],
    bassBeats: 12,
    bassPattern: [
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
    ],
    pulseBeats: 20,
    pulsePattern: [
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
    ],
    loop: true,
    quietAfter: false,
    resolvesHome: false,
    motifCoverage: "partial",
  },
  windowsill: {
    id: "windowsill",
    feeling: "scrappy morning mischief",
    bpm: 104,
    instruments: ["marimba", "flute", "rootBass"],
    melodyBeats: 16,
    pattern: [
      "D4", null, "F4", null, "G4", null, "A4", null,
      "A4", null, null, "C5", "A4", null, "G4", null,
      "F4", null, null, "D4", "G4", null, "F4", null,
      "A4", null, "G4", null, "F4", null, null, null,
    ],
    bassBeats: 12,
    bassPattern: [
      "D2", null, null, null, null, null, "A2", null,
      null, null, null, null, "D2", null, null, null,
      "A2", null, null, null, null, null, null, null,
    ],
    pulseBeats: 20,
    pulsePattern: [
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
      null, null, null, null, null, null, null, null,
    ],
    loop: true,
    quietAfter: false,
    resolvesHome: false,
    motifCoverage: "partial",
  },
  patio: {
    id: "patio",
    feeling: "advancing brass and quick roots",
    bpm: 110,
    instruments: ["marimba", "flute", "shears", "rootBass"],
    melodyBeats: 16,
    pattern: [
      "D4", null, "G4", null, "F4", null, null, "A4",
      "A4", null, "C5", null, null, "A4", "G4", null,
      "D4", "F4", null, "G4", null, "A4", null, null,
      "F4", null, "A4", null, "G4", null, "C5", null,
    ],
    bassBeats: 12,
    bassPattern: [
      "D2", null, null, "D2", "A2", null, null, null,
      "D2", null, null, null, "A2", null, null, "A2",
      "D2", null, null, null, "A2", null, null, null,
    ],
    pulseBeats: 20,
    pulsePattern: [
      null, null, "A4", null, null, null, "A4", null,
      null, "C5", null, null, "A4", null, null, null,
      null, null, "A4", null, null, null, null, "C5",
      null, null, "A4", null, null, null, "A4", null,
      null, "C5", null, null, null, null, null, null,
    ],
    loop: true,
    quietAfter: false,
    resolvesHome: false,
    motifCoverage: "partial",
  },
  coldframe: {
    id: "coldframe",
    feeling: "glassy dusk draft",
    bpm: 116,
    instruments: ["marimba", "flute", "shears", "glass", "rootBass"],
    melodyBeats: 16,
    pattern: [
      "F4", null, "A4", null, "C5", null, "A4", null,
      "A4", null, "G4", null, "F4", null, null, "C5",
      "D4", null, "A4", null, null, "G4", "F4", null,
      "A4", "C5", null, "A4", "G4", null, null, null,
    ],
    bassBeats: 12,
    bassPattern: [
      "D2", null, null, null, "D3", null, "A2", null,
      null, null, "A2", null, "D2", null, null, null,
      "A2", null, "D3", null, null, null, "A2", null,
    ],
    pulseBeats: 20,
    pulsePattern: [
      "D5", null, null, "A4", null, null, "C5", null,
      null, null, "A4", null, null, null, "D5", null,
      "A4", null, null, "C5", null, null, null, null,
      "D5", null, "A4", null, null, null, "C5", null,
      null, null, "A4", null, null, null, null, null,
    ],
    loop: true,
    quietAfter: false,
    resolvesHome: false,
    motifCoverage: "partial",
  },
  finale: {
    id: "finale",
    feeling: "last stand before the bloom",
    bpm: 122,
    instruments: ["marimba", "flute", "shears", "glass", "rootBass", "lowDrum"],
    melodyBeats: 16,
    pattern: [
      "D4", "F4", null, "A4", "C5", null, "A4", null,
      "F4", null, "G4", null, "A4", "C5", null, null,
      "A4", null, "F4", null, "D4", null, "G4", null,
      "A4", null, "C5", null, "A4", null, "C5", null,
    ],
    bassBeats: 12,
    bassPattern: [
      "D2", null, "D2", null, "A2", null, "D3", null,
      "D2", null, null, "A2", "D2", null, "A2", null,
      "A2", null, "D2", null, "D3", null, "A2", null,
    ],
    pulseBeats: 20,
    pulsePattern: [
      "D5", null, "A4", null, "C5", null, "A4", null,
      null, "D5", "A4", null, "C5", null, null, "A4",
      "D5", null, null, "C5", "A4", null, "D5", null,
      null, "A4", "C5", null, "A4", null, null, "D5",
      "A4", null, "C5", null, null, null, null, null,
    ],
    loop: true,
    quietAfter: false,
    resolvesHome: false,
    motifCoverage: "partial",
  },
  danger: {
    id: "danger",
    feeling: "brass closing in",
    bpm: 128,
    instruments: ["shears", "rootBass", "marimba"],
    melodyBeats: 16,
    pattern: [
      "A4", null, "A4", null, "G4", null, "F4", null,
      "A4", null, null, "C5", "A4", null, null, null,
      "F4", null, "G4", null, "A4", null, null, "G4",
      "A4", "G4", null, "F4", null, null, null, null,
    ],
    bassBeats: 12,
    bassPattern: [
      "D2", null, "D2", null, "A2", null, "A2", null,
      "D2", null, "D2", null, "A2", null, "D2", null,
      "D2", null, "A2", null, "A2", null, null, null,
    ],
    pulseBeats: 20,
    pulsePattern: [
      "A4", null, "A4", "C5", null, "A4", "A4", null,
      "A4", null, "C5", null, "A4", "A4", null, null,
      "A4", null, "A4", null, "C5", null, "A4", "A4",
      null, "A4", null, "A4", "C5", null, "A4", null,
      null, "A4", null, "A4", null, null, null, null,
    ],
    loop: true,
    quietAfter: false,
    resolvesHome: false,
    motifCoverage: "fragment",
  },
  win: {
    id: "win",
    feeling: "patch saved for today",
    bpm: 108,
    instruments: ["marimba", "flute", "glass"],
    melodyBeats: 4,
    pattern: ["D4", null, "F4", null, "G4", null, "A4", null],
    bassBeats: 4,
    bassPattern: ["D2", null, null, null, "A2", null, null, null],
    pulseBeats: 4,
    pulsePattern: [null, null, null, null, "A4", null, "D5", null],
    loop: false,
    quietAfter: true,
    resolvesHome: false,
    motifCoverage: "partial",
  },
  loss: {
    id: "loss",
    feeling: "snipped quiet",
    bpm: 76,
    instruments: ["flute", "rootBass"],
    melodyBeats: 3,
    pattern: ["A4", null, "G4", null, "F4", null],
    bassBeats: 3,
    bassPattern: ["D2", null, null, null, null, null],
    pulseBeats: 3,
    pulsePattern: [null, null, null, null, null, null],
    loop: false,
    quietAfter: true,
    resolvesHome: false,
    motifCoverage: "falling",
  },
};

const NOTE_SEMITONES: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const PENTATONIC_SET = new Set<string>(PENTATONIC_CLASSES);

export function pitchClassOf(note: string): string {
  const m = /^([A-G])([#b]?)(-?\d+)$/.exec(note.trim());
  if (!m) throw new Error(`Invalid note name: ${note}`);
  return `${m[1]}${m[2]}`;
}

export function noteToMidi(note: string): number {
  const m = /^([A-G])([#b]?)(-?\d+)$/.exec(note.trim());
  if (!m) throw new Error(`Invalid note name: ${note}`);
  const base = NOTE_SEMITONES[m[1]];
  const accidental = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  const octave = Number(m[3]);
  return (octave + 1) * 12 + base + accidental;
}

export function noteToFreq(note: string): number {
  const midi = noteToMidi(note);
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function isInPentatonic(note: string): boolean {
  return PENTATONIC_SET.has(pitchClassOf(note));
}

export function containsFullFinaleMotif(notes: readonly (string | null)[]): boolean {
  const clean = notes.filter((n): n is string => n !== null);
  const target = WIN_FINALE_NOTES;
  for (let i = 0; i <= clean.length - target.length; i++) {
    let matched = true;
    for (let j = 0; j < target.length; j++) {
      if (clean[i + j] !== target[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

export function diffSceneScores(a: SceneScore, b: SceneScore): Array<"bpm" | "instruments" | "pattern"> {
  const diffs: Array<"bpm" | "instruments" | "pattern"> = [];
  if (a.bpm !== b.bpm) diffs.push("bpm");
  const aInst = [...a.instruments].sort().join(",");
  const bInst = [...b.instruments].sort().join(",");
  if (aInst !== bInst) diffs.push("instruments");
  if (a.pattern.join(",") !== b.pattern.join(",")) diffs.push("pattern");
  return diffs;
}

export interface HarmonyAudit {
  sceneId: SceneScoreId;
  outOfScaleNotes: string[];
  lowClashes: Array<{ step: number; notes: [string, string]; semitones: number }>;
  containsFullFinaleResolution: boolean;
  ok: boolean;
}

export function auditScoreHarmony(score: SceneScore): HarmonyAudit {
  const outOfScaleNotes: string[] = [];
  const checkScale = (arr: readonly (string | null)[]) => {
    for (const n of arr) {
      if (n !== null && !isInPentatonic(n)) outOfScaleNotes.push(n);
    }
  };
  checkScale(score.pattern);
  checkScale(score.bassPattern);
  checkScale(score.pulsePattern);

  const lowClashes: HarmonyAudit["lowClashes"] = [];
  const span = Math.max(score.pattern.length, score.bassPattern.length, score.pulsePattern.length);
  const stepsToCheck = score.loop ? 480 : span;
  for (let s = 0; s < stepsToCheck; s++) {
    const active: string[] = [];
    const m = score.pattern[score.loop ? s % score.pattern.length : s];
    const b = score.bassPattern[score.loop ? s % score.bassPattern.length : s];
    const p = score.pulsePattern[score.loop ? s % score.pulsePattern.length : s];
    if (m) active.push(m);
    if (b) active.push(b);
    if (p) active.push(p);

    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const fi = noteToFreq(active[i]);
        const fj = noteToFreq(active[j]);
        if (fi < 200 || fj < 200) {
          const semitones = Math.abs(noteToMidi(active[i]) - noteToMidi(active[j]));
          if (semitones < 7) {
            lowClashes.push({ step: s, notes: [active[i], active[j]], semitones });
          }
        }
      }
    }
  }

  const containsFullFinaleResolution = containsFullFinaleMotif(score.pattern);
  return {
    sceneId: score.id,
    outOfScaleNotes,
    lowClashes,
    containsFullFinaleResolution,
    ok: outOfScaleNotes.length === 0 && lowClashes.length === 0,
  };
}

export interface TimelineStep {
  step: number;
  beat: number;
  melody: string | null;
  bass: string | null;
  pulse: string | null;
}

export function expandScoreTimeline(sceneId: SceneScoreId, durationSeconds: number): TimelineStep[] {
  const score = SCENE_SCORES[sceneId];
  const eighthSeconds = 60 / score.bpm / 2;
  const totalSteps = Math.max(1, Math.ceil(durationSeconds / eighthSeconds));
  const out: TimelineStep[] = [];
  for (let s = 0; s < totalSteps; s++) {
    const bar = Math.floor(s / 8);
    const pulseActive = bar % 8 !== 7; // subtle rest every 8th bar for phrasing
    out.push({
      step: s,
      beat: s * 0.5,
      melody: score.pattern[s % score.pattern.length] ?? null,
      bass: score.bassPattern[s % score.bassPattern.length] ?? null,
      pulse: pulseActive ? (score.pulsePattern[s % score.pulsePattern.length] ?? null) : null,
    });
  }
  return out;
}

/** Deterministic seeded 4-variant bag shuffler with zero consecutive repeats (73.02). */
export class VariantShuffler {
  private readonly count: number;
  private rngState: number;
  private bag: number[] = [];
  private lastIndex = -1;

  constructor(count = 4, seed = 0x51a7b3) {
    this.count = Math.max(2, Math.floor(count));
    this.rngState = seed >>> 0 || 1;
    this.refill();
  }

  private randFloat(): number {
    // xorshift32
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0 || 1;
    return (this.rngState & 0x0fffffff) / 0x10000000;
  }

  private refill(): void {
    const next = Array.from({ length: this.count }, (_, i) => i);
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(this.randFloat() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (this.lastIndex !== -1 && next[0] === this.lastIndex) {
      const swapIdx = 1 + Math.floor(this.randFloat() * (next.length - 1));
      [next[0], next[swapIdx]] = [next[swapIdx], next[0]];
    }
    this.bag = next;
  }

  next(): number {
    if (this.bag.length === 0) this.refill();
    const picked = this.bag.shift()!;
    this.lastIndex = picked;
    return picked;
  }
}

export interface BusGains {
  master: number;
  music: number;
  sfx: number;
  warnings: number;
  pauseMusic: number;
  duckMusic: number;
}

export function computeBusGains(
  settings: Pick<GameSettings, "masterVolume" | "musicVolume" | "sfxVolume">,
  paused: boolean,
  musicDucked: boolean,
): BusGains {
  const clamp01 = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v / 100)) : 0);
  const master = clamp01(settings.masterVolume);
  const music = clamp01(settings.musicVolume);
  const sfx = clamp01(settings.sfxVolume);
  // Warnings stay distinct and never drop below 0.65 unless player mutes SFX completely.
  const warnings = sfx === 0 ? 0 : Math.max(0.65, sfx);
  return {
    master,
    music,
    sfx,
    warnings,
    pauseMusic: paused ? PAUSE_DUCK_GAIN : 1,
    duckMusic: musicDucked ? WARNING_DUCK_GAIN : 1,
  };
}

export interface SeamReport {
  seamRatio: number;
  peak: number;
  rms: number;
  clippedSamples: number;
  hasClick: boolean;
  hasClipping: boolean;
  ok: boolean;
}

function thirdDiffMax(samples: ArrayLike<number>, start: number, len: number): number {
  if (len < 4) return 0;
  let arr: number[] = new Array(len);
  for (let i = 0; i < len; i++) arr[i] = samples[start + i];
  for (let n = 0; n < 3; n++) {
    const next: number[] = new Array(arr.length - 1);
    for (let i = 1; i < arr.length; i++) next[i - 1] = arr[i] - arr[i - 1];
    arr = next;
  }
  let maxAbs = 0;
  for (let i = 0; i < arr.length; i++) {
    const av = Math.abs(arr[i]);
    if (av > maxAbs) maxAbs = av;
  }
  return maxAbs;
}

/**
 * Offline wave-seam & clipping analyzer (music.md M12).
 * Compares the 3rd-derivative bend across the loop join against the 10 ms edges.
 * A seamRatio > 2.0 indicates an audible click at the wrap point.
 */
export function measureLoopSeam(samples: ArrayLike<number>, sampleRate = 44100): SeamReport {
  const len = samples.length;
  let peak = 0;
  let sumSq = 0;
  let clippedSamples = 0;
  for (let i = 0; i < len; i++) {
    const v = samples[i];
    const av = Math.abs(v);
    if (av > peak) peak = av;
    if (av > 1.0) clippedSamples++;
    sumSq += v * v;
  }
  const rms = len > 0 ? Math.sqrt(sumSq / len) : 0;

  let seamRatio = 0;
  if (len >= 8) {
    const n = Math.max(4, Math.min(Math.floor(len / 2), Math.round(sampleRate / 100)));
    const join = [samples[len - 3], samples[len - 2], samples[len - 1], samples[0], samples[1], samples[2]];
    const seamBend = thirdDiffMax(join, 0, 6);
    const tailBend = thirdDiffMax(samples, len - n, n);
    const headBend = thirdDiffMax(samples, 0, n);
    seamRatio = seamBend / Math.max(tailBend, headBend, 1e-9);
  }

  const hasClick = seamRatio > 2.0;
  const hasClipping = peak > 1.0 || clippedSamples > 0;
  return {
    seamRatio,
    peak,
    rms,
    clippedSamples,
    hasClick,
    hasClipping,
    ok: !hasClick && !hasClipping,
  };
}

export interface AudioBackend {
  startAudio(): Promise<void>;
  now(): number;
  setBpm(bpm: number): void;
  startTransport(): void;
  pauseTransport(): void;
  stopTransport(): void;
  cancelTransport(): void;
  scheduleRepeat(cb: (time: number) => void, interval: string): number;
  clearSchedule(id: number): void;
  scheduleOnce(cb: (time: number) => void, delaySeconds: number): number;
  rampGain(bus: keyof BusGains, target: number, rampSeconds: number): void;
  playMarimba(note: string, duration: number, time: number, velocity: number): void;
  playFlute(note: string, duration: number, time: number, velocity: number): void;
  playShears(freq: number, duration: number, time: number, velocity: number): void;
  playGlass(note: string, duration: number, time: number, velocity: number): void;
  playBass(note: string, duration: number, time: number, velocity: number): void;
  playDrum(freq: number, duration: number, time: number, velocity: number): void;
  playWindNoise(duration: number, time: number, velocity: number, filterFreq?: number): void;
  playSfxTone(note: string | number, duration: number, time: number, velocity: number): void;
  playWarningTone(note: string | number, duration: number, time: number, velocity: number): void;
  playWarningMetal(freq: number, duration: number, time: number, velocity: number): void;
  playWarningBody(freq: number, duration: number, time: number, velocity: number): void;
  dispose(): void;
}

export function nextMonotonicTime(
  lastMap: Map<string, number>,
  key: string,
  requested: number,
  now: number,
  minStep = 0.005,
): number {
  const base = Math.max(Number.isFinite(requested) ? requested : 0, Number.isFinite(now) ? now : 0);
  const prev = lastMap.get(key) ?? -1;
  const next = base > prev ? base : prev + minStep;
  lastMap.set(key, next);
  return next;
}

function createToneBackend(): AudioBackend {
  const limiter = new Tone.Limiter(LIMITER_THRESHOLD_DB).toDestination();
  const masterGain = new Tone.Gain(0.8).connect(limiter);
  const musicGain = new Tone.Gain(0.6).connect(masterGain);
  const pauseMusicGain = new Tone.Gain(1).connect(musicGain);
  const duckMusicGain = new Tone.Gain(1).connect(pauseMusicGain);
  const sfxGain = new Tone.Gain(0.85).connect(masterGain);
  const warningGain = new Tone.Gain(0.85).connect(masterGain);

  const busMap: Record<keyof BusGains, Tone.Gain> = {
    master: masterGain,
    music: musicGain,
    sfx: sfxGain,
    warnings: warningGain,
    pauseMusic: pauseMusicGain,
    duckMusic: duckMusicGain,
  };

  // Instruments from theme (M01): wood marimba, hollow bamboo flute, metallic shears, glass chimes, root bass, cedar stomp.
  const marimba = new Tone.Synth({
    oscillator: { type: "triangle" },
    envelope: { attack: 0.005, decay: 0.22, sustain: 0.04, release: 0.14 },
  }).connect(duckMusicGain);

  const fluteFilter = new Tone.Filter(1250, "lowpass").connect(duckMusicGain);
  const flute = new Tone.Synth({
    oscillator: { type: "sine" },
    envelope: { attack: 0.045, decay: 0.18, sustain: 0.42, release: 0.24 },
  }).connect(fluteFilter);

  const shears = new Tone.MetalSynth({
    harmonicity: 5.1,
    modulationIndex: 26,
    resonance: 3200,
    octaves: 1.2,
    envelope: { attack: 0.003, decay: 0.055, release: 0.03 },
  }).connect(duckMusicGain);

  const glass = new Tone.PolySynth({
    maxPolyphony: 4,
    voice: Tone.Synth,
    options: {
      oscillator: { type: "custom", partials: [1, 0.35, 0.16, 0.07] },
      envelope: { attack: 0.006, decay: 0.52, sustain: 0.03, release: 0.34 },
    },
  }).connect(duckMusicGain);

  const bassFilter = new Tone.Filter(380, "lowpass").connect(duckMusicGain);
  const rootBass = new Tone.Synth({
    oscillator: { type: "triangle" },
    envelope: { attack: 0.01, decay: 0.26, sustain: 0.12, release: 0.18 },
  }).connect(bassFilter);

  const lowDrum = new Tone.MembraneSynth({
    pitchDecay: 0.045,
    octaves: 3.5,
    oscillator: { type: "sine" },
    envelope: { attack: 0.004, decay: 0.22, sustain: 0, release: 0.12 },
  }).connect(duckMusicGain);

  const windFilter = new Tone.Filter(950, "bandpass").connect(sfxGain);
  const windNoise = new Tone.NoiseSynth({
    noise: { type: "pink" },
    envelope: { attack: 0.008, decay: 0.16, sustain: 0, release: 0.06 },
  }).connect(windFilter);

  const sfxTone = new Tone.PolySynth({
    maxPolyphony: 6,
    voice: Tone.Synth,
    options: {
      oscillator: { type: "triangle" },
      envelope: { attack: 0.004, decay: 0.14, sustain: 0.02, release: 0.08 },
    },
  }).connect(sfxGain);

  const warningTone = new Tone.PolySynth({
    maxPolyphony: 4,
    voice: Tone.Synth,
    options: {
      oscillator: { type: "sawtooth" },
      envelope: { attack: 0.004, decay: 0.2, sustain: 0.04, release: 0.1 },
    },
  }).connect(warningGain);

  const warningMetal = new Tone.MetalSynth({
    harmonicity: 5.4,
    modulationIndex: 32,
    resonance: 3400,
    octaves: 1.4,
    envelope: { attack: 0.002, decay: 0.08, release: 0.04 },
  }).connect(warningGain);

  const warningBody = new Tone.MembraneSynth({
    pitchDecay: 0.06,
    octaves: 2.2,
    oscillator: { type: "sine" },
    envelope: { attack: 0.003, decay: 0.26, sustain: 0, release: 0.12 },
  }).connect(warningGain);

  const transport = Tone.getTransport();
  const onceHandles = new Map<number, ReturnType<typeof transport.scheduleOnce>>();
  const lastVoiceTime = new Map<string, number>();
  let nextOnceId = 10000;
  let lastBpm = -1;

  const safeTime = (key: string, requested: number): number =>
    nextMonotonicTime(lastVoiceTime, key, requested, Tone.now(), 0.005);

  const safeCall = (fn: () => void): void => {
    try {
      fn();
    } catch {
      // Never allow WebAudio / Tone.js clock-quantum races to crash gameplay.
    }
  };

  return {
    startAudio: async () => {
      await Tone.start();
    },
    now: () => Tone.now(),
    setBpm: (bpm: number) => {
      const clamped = Math.max(40, Math.min(220, Math.round(bpm)));
      if (clamped === lastBpm) return;
      lastBpm = clamped;
      safeCall(() => {
        const t = safeTime("transport_bpm", Tone.now() + 0.005);
        transport.bpm.setValueAtTime(clamped, t);
      });
    },
    startTransport: () => {
      safeCall(() => {
        if (transport.state !== "started") {
          transport.start(safeTime("transport_state", Tone.now() + 0.005));
        }
      });
    },
    pauseTransport: () => {
      safeCall(() => {
        if (transport.state === "started") {
          transport.pause(safeTime("transport_state", Tone.now() + 0.005));
        }
      });
    },
    stopTransport: () => {
      safeCall(() => {
        if (transport.state !== "stopped") {
          transport.stop(safeTime("transport_state", Tone.now() + 0.005));
        }
      });
    },
    cancelTransport: () => {
      safeCall(() => {
        transport.cancel();
      });
      onceHandles.clear();
    },
    scheduleRepeat: (cb, interval) => {
      try {
        return transport.scheduleRepeat(cb, interval);
      } catch {
        return -1;
      }
    },
    clearSchedule: (id) => {
      if (id < 0) return;
      safeCall(() => {
        const handle = onceHandles.get(id);
        if (handle !== undefined) {
          transport.clear(handle);
          onceHandles.delete(id);
          return;
        }
        transport.clear(id);
      });
    },
    scheduleOnce: (cb, delaySeconds) => {
      const id = nextOnceId++;
      try {
        const handle = transport.scheduleOnce((t) => {
          onceHandles.delete(id);
          cb(t);
        }, `+${Math.max(0.005, delaySeconds)}`);
        onceHandles.set(id, handle);
        return id;
      } catch {
        return -1;
      }
    },
    rampGain: (bus, target, rampSeconds) => {
      safeCall(() => {
        const param = busMap[bus].gain;
        const now = safeTime(`gain_${bus}`, Tone.now());
        param.cancelScheduledValues(now);
        param.setValueAtTime(param.value, now);
        if (rampSeconds <= 0.005) {
          param.setValueAtTime(target, now);
        } else {
          param.linearRampToValueAtTime(target, now + rampSeconds);
        }
      });
    },
    playMarimba: (note, dur, time, vel) => {
      safeCall(() => marimba.triggerAttackRelease(note, dur, safeTime("marimba", time), vel));
    },
    playFlute: (note, dur, time, vel) => {
      safeCall(() => flute.triggerAttackRelease(note, dur, safeTime("flute", time), vel));
    },
    playShears: (freq, dur, time, vel) => {
      safeCall(() => {
        const t = safeTime("shears", time);
        shears.frequency.setValueAtTime(freq, t);
        shears.triggerAttackRelease(freq, dur, t, vel);
      });
    },
    playGlass: (note, dur, time, vel) => {
      safeCall(() => glass.triggerAttackRelease(note, dur, safeTime("glass", time), vel));
    },
    playBass: (note, dur, time, vel) => {
      safeCall(() => rootBass.triggerAttackRelease(note, dur, safeTime("bass", time), vel));
    },
    playDrum: (freq, dur, time, vel) => {
      safeCall(() => lowDrum.triggerAttackRelease(freq, dur, safeTime("drum", time), vel));
    },
    playWindNoise: (dur, time, vel, filterFreq = 950) => {
      safeCall(() => {
        const t = safeTime("wind", time);
        windFilter.frequency.setValueAtTime(filterFreq, t);
        windNoise.triggerAttackRelease(dur, t, vel);
      });
    },
    playSfxTone: (note, dur, time, vel) => {
      safeCall(() => sfxTone.triggerAttackRelease(note, dur, safeTime("sfxTone", time), vel));
    },
    playWarningTone: (note, dur, time, vel) => {
      safeCall(() => warningTone.triggerAttackRelease(note, dur, safeTime("warnTone", time), vel));
    },
    playWarningMetal: (freq, dur, time, vel) => {
      safeCall(() => {
        const t = safeTime("warnMetal", time);
        warningMetal.frequency.setValueAtTime(freq, t);
        warningMetal.triggerAttackRelease(freq, dur, t, vel);
      });
    },
    playWarningBody: (freq, dur, time, vel) => {
      safeCall(() => warningBody.triggerAttackRelease(freq, dur, safeTime("warnBody", time), vel));
    },
    dispose: () => {
      transport.cancel();
      transport.stop();
      onceHandles.clear();
      for (const node of [
        marimba,
        flute,
        fluteFilter,
        shears,
        glass,
        rootBass,
        bassFilter,
        lowDrum,
        windNoise,
        windFilter,
        sfxTone,
        warningTone,
        warningMetal,
        warningBody,
        duckMusicGain,
        pauseMusicGain,
        musicGain,
        sfxGain,
        warningGain,
        masterGain,
        limiter,
      ]) {
        node.dispose();
      }
    },
  };
}

const DEFAULT_VOLUMES: Pick<GameSettings, "masterVolume" | "musicVolume" | "sfxVolume"> = {
  masterVolume: 80,
  musicVolume: 60,
  sfxVolume: 85,
};

const VARIANT_SEMITONE_OFFSETS = [-1, 0, 0.5, 1.2] as const;
const VARIANT_LEN_SCALES = [0.92, 1.0, 1.08, 0.96] as const;

export interface BriarAudioOptions {
  backend?: AudioBackend;
  settings?: Partial<Pick<GameSettings, "masterVolume" | "musicVolume" | "sfxVolume">>;
  seed?: number;
}

export class BriarAudio {
  private readonly injectedBackend?: AudioBackend;
  private backend: AudioBackend | null = null;
  private unlocked = false;
  private disposed = false;
  private paused = false;
  private tabHidden = false;
  private currentScene: SceneId = "title";
  private loopPlaying = false;
  private endingActive = false;
  private dangerLevel = 0;
  private stepIndex = 0;
  private repeatId: number | null = null;
  private pendingIds: number[] = [];
  private duckRecoverId: number | null = null;
  private duckDoneId: number | null = null;
  private isDucked = false;
  private lastRefusedAt = -1;
  private lastCueAt = new Map<AudioEventType, number>();
  private shufflers = new Map<AudioEventType, VariantShuffler>();
  private settings: Pick<GameSettings, "masterVolume" | "musicVolume" | "sfxVolume">;

  constructor(options: BriarAudioOptions = {}) {
    this.injectedBackend = options.backend;
    this.settings = {
      masterVolume: options.settings?.masterVolume ?? DEFAULT_VOLUMES.masterVolume,
      musicVolume: options.settings?.musicVolume ?? DEFAULT_VOLUMES.musicVolume,
      sfxVolume: options.settings?.sfxVolume ?? DEFAULT_VOLUMES.sfxVolume,
    };
    const baseSeed = (options.seed ?? 0x7219b3) >>> 0;
    const shuffledEvents: AudioEventType[] = ["plant", "runner", "sprout", "hit", "kill", "snip", "ui_click"];
    shuffledEvents.forEach((evt, idx) => {
      this.shufflers.set(evt, new VariantShuffler(4, baseSeed + idx * 97));
    });
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  getScene(): SceneId {
    return this.currentScene;
  }

  getDanger(): number {
    return this.dangerLevel;
  }

  isPaused(): boolean {
    return this.paused;
  }

  isTabHidden(): boolean {
    return this.tabHidden;
  }

  getBusGains(): BusGains {
    return computeBusGains(this.settings, this.paused, this.isDucked);
  }

  /** Lazily initializes audio after the first user gesture (20.10). */
  async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.unlocked && this.backend) return true;
    try {
      const backend = this.injectedBackend ?? createToneBackend();
      await backend.startAudio();
      this.backend = backend;
      this.unlocked = true;
      this.pushBusGains(0.02);
      if (!this.endingActive) {
        this.startSceneLoop(this.currentScene);
      }
      if (this.tabHidden) {
        backend.pauseTransport();
      }
      return true;
    } catch {
      return false;
    }
  }

  applySettings(settings: Pick<GameSettings, "masterVolume" | "musicVolume" | "sfxVolume">): void {
    this.settings = {
      masterVolume: Math.max(0, Math.min(100, settings.masterVolume)),
      musicVolume: Math.max(0, Math.min(100, settings.musicVolume)),
      sfxVolume: Math.max(0, Math.min(100, settings.sfxVolume)),
    };
    this.pushBusGains(0.05);
  }

  setScene(scene: SceneId): void {
    this.currentScene = scene;
    this.dangerLevel = 0;
    this.endingActive = false;
    if (!this.unlocked || !this.backend || this.disposed) return;
    this.clearPendingNotes();
    this.backend.rampGain("duckMusic", 1, 0.08);
    this.startSceneLoop(scene);
  }

  setDanger(level: number): void {
    const clamped = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
    this.dangerLevel = clamped;
    if (!this.unlocked || !this.backend || this.disposed || this.endingActive) return;
    const baseBpm = SCENE_SCORES[this.currentScene].bpm;
    const dangerBpm = SCENE_SCORES.danger.bpm;
    const blended = this.currentScene === "title" ? baseBpm : baseBpm + (dangerBpm - baseBpm) * clamped * 0.85;
    this.backend.setBpm(Math.round(blended));
  }

  setPaused(paused: boolean): void {
    this.paused = Boolean(paused);
    if (!this.unlocked || !this.backend || this.disposed) return;
    this.backend.rampGain("pauseMusic", this.paused ? PAUSE_DUCK_GAIN : 1, PAUSE_RAMP_S);
  }

  handleVisibilityChange(hidden: boolean): void {
    this.tabHidden = Boolean(hidden);
    if (!this.unlocked || !this.backend || this.disposed) return;
    if (this.tabHidden) {
      this.backend.pauseTransport();
    } else if (this.loopPlaying && !this.endingActive) {
      this.backend.startTransport();
    }
  }

  playWinFanfare(isFinale: boolean): void {
    if (!this.unlocked || !this.backend || this.disposed) return;
    this.stopSceneLoop();
    this.clearPendingNotes();
    this.endingActive = true;
    const notes = isFinale ? WIN_FINALE_NOTES : WIN_PARTIAL_NOTES;
    const b = this.backend;
    const now = b.now();
    const step = isFinale ? 0.16 : 0.18;
    notes.forEach((note, idx) => {
      const delay = idx * step;
      const isLast = idx === notes.length - 1;
      const dur = isLast ? 0.65 : 0.22;
      const id = b.scheduleOnce((t) => {
        b.playMarimba(note, dur, t, isLast ? 0.72 : 0.56);
        if (isFinale && idx >= 2) {
          b.playGlass(note, dur + 0.18, t, isLast ? 0.5 : 0.3);
        } else if (!isFinale && isLast) {
          b.playFlute(note, dur + 0.08, t, 0.44);
        }
      }, delay + 0.01);
      this.pendingIds.push(id);
    });
    if (isFinale) {
      // Full motif blooms with airy wind chord on home note D4
      const id = b.scheduleOnce((t) => {
        b.playWindNoise(0.45, t, 0.24, 1200);
        b.playBass("D2", 0.9, t, 0.48);
      }, (notes.length - 1) * step + 0.01);
      this.pendingIds.push(id);
    }
    void now;
  }

  playLossSting(): void {
    if (!this.unlocked || !this.backend || this.disposed) return;
    this.stopSceneLoop();
    this.clearPendingNotes();
    this.endingActive = true;
    const b = this.backend;
    const step = 0.24;
    LOSS_STING_NOTES.forEach((note, idx) => {
      const isLast = idx === LOSS_STING_NOTES.length - 1;
      const id = b.scheduleOnce((t) => {
        b.playFlute(note, isLast ? 0.48 : 0.24, t, isLast ? 0.34 : 0.44);
        if (idx === 0) b.playBass("D2", 0.55, t, 0.34);
      }, idx * step + 0.01);
      this.pendingIds.push(id);
    });
  }

  playEvent(ev: AudioEvent): void {
    if (!this.unlocked || !this.backend || this.disposed) return;
    const b = this.backend;
    const now = b.now();

    if (ev.type === "win" || ev.type === "lose") {
      // main.ts is the sole trigger owner of playWinFanfare(level >= 6) and playLossSting().
      return;
    }

    const recipe = SFX_RECIPES[ev.type];
    const crowdScale = this.computeCrowdScale(ev.type, now, recipe.isWarning);
    const variant = this.nextVariantParams(ev.type);

    if (recipe.isWarning) {
      this.duckMusic(now);
    }

    switch (ev.type) {
      case "plant": {
        b.playSfxTone(scaleFreq("D4", variant.semitones), 0.06 * variant.len, now, 0.45 * crowdScale);
        b.playSfxTone(scaleFreq("G4", variant.semitones), 0.085 * variant.len, now + 0.04, 0.52 * crowdScale);
        b.playWindNoise(0.05, now, 0.14 * crowdScale, 750);
        break;
      }
      case "runner":
      case "sprout": {
        b.playWindNoise(0.11 * variant.len, now, 0.24 * crowdScale, 1150);
        b.playSfxTone(scaleFreq("F4", variant.semitones), 0.07, now + 0.01, 0.38 * crowdScale);
        b.playSfxTone(scaleFreq("A4", variant.semitones), 0.09, now + 0.06, 0.42 * crowdScale);
        break;
      }
      case "dash": {
        b.playWindNoise(0.14, now, 0.4, 1650);
        b.playSfxTone("A4", 0.07, now + 0.02, 0.22);
        break;
      }
      case "yank_start": {
        b.playSfxTone("D3", 0.09, now, 0.38);
        b.playSfxTone("F3", 0.1, now + 0.07, 0.32);
        break;
      }
      case "yank_ok": {
        b.playSfxTone("G4", 0.1, now, 0.5);
        b.playSfxTone("C5", 0.16, now + 0.07, 0.58);
        break;
      }
      case "yank_close": {
        b.playSfxTone("G4", 0.1, now, 0.56);
        b.playSfxTone("A4", 0.1, now + 0.07, 0.58);
        b.playSfxTone("D5", 0.22, now + 0.14, 0.66);
        break;
      }
      case "yank_cancel": {
        b.playSfxTone("F3", 0.04, now, 0.34);
        b.playSfxTone("D3", 0.045, now + 0.025, 0.28);
        break;
      }
      case "trowel_slam": {
        // 72.04: low 110 Hz body + 3x (330 Hz) & 4x (440 Hz) upper harmonics for small speakers + 72.01 snap/rattle.
        b.playWarningBody(110, 0.28, now, 0.78);
        b.playWarningTone(330, 0.15, now, 0.34);
        b.playWarningTone(440, 0.12, now, 0.26);
        b.playWarningMetal(260, 0.075, now + 0.002, 0.52);
        b.playWindNoise(0.11, now + 0.03, 0.36, 1300);
        break;
      }
      case "snip": {
        b.playWarningMetal(620 + variant.semitones * 35, 0.055 * variant.len, now, 0.62);
        b.playWarningMetal(480 + variant.semitones * 28, 0.06 * variant.len, now + 0.038, 0.56);
        break;
      }
      case "gale": {
        b.playWindNoise(0.56, now, 0.68, 1350);
        b.playSfxTone("D4", 0.28, now + 0.03, 0.42);
        b.playSfxTone("A4", 0.34, now + 0.09, 0.46);
        b.playSfxTone("D5", 0.4, now + 0.16, 0.5);
        break;
      }
      case "turf_unlock": {
        b.playSfxTone("D4", 0.14, now, 0.44);
        b.playSfxTone("F4", 0.14, now + 0.08, 0.46);
        b.playSfxTone("A4", 0.16, now + 0.16, 0.5);
        b.playSfxTone("D5", 0.26, now + 0.24, 0.56);
        break;
      }
      case "kill": {
        // 72.01: snap + low knock aligned (< 5 ms), quieter rattle later, dip then falling chips.
        b.playSfxTone(scaleFreq("A4", variant.semitones), 0.045, now, 0.46 * crowdScale);
        b.playSfxTone(145, 0.075, now + 0.002, 0.42 * crowdScale);
        b.playWindNoise(0.05, now + 0.025, 0.22 * crowdScale, 1900);
        b.playSfxTone(scaleFreq("D5", variant.semitones), 0.05, now + 0.075, 0.28 * crowdScale);
        b.playSfxTone(scaleFreq("C5", variant.semitones), 0.05, now + 0.115, 0.22 * crowdScale);
        break;
      }
      case "hit": {
        b.playSfxTone(scaleFreq("G4", variant.semitones), 0.035 * variant.len, now, 0.34 * crowdScale);
        b.playSfxTone(150, 0.05 * variant.len, now + 0.002, 0.3 * crowdScale);
        b.playWindNoise(0.035, now + 0.02, 0.14 * crowdScale, 1600);
        break;
      }
      case "reclaim": {
        b.playSfxTone("A4", 0.06, now, 0.36);
        b.playSfxTone("F4", 0.09, now + 0.045, 0.32);
        break;
      }
      case "cloche_crack": {
        b.playSfxTone("D5", 0.18, now, 0.48);
        b.playSfxTone(1760, 0.07, now + 0.025, 0.36);
        b.playSfxTone(2349, 0.08, now + 0.06, 0.28);
        b.playWindNoise(0.08, now + 0.01, 0.24, 2800);
        break;
      }
      case "leak": {
        b.playWarningBody(110, 0.22, now, 0.7);
        b.playWarningTone("A3", 0.12, now, 0.56);
        b.playWarningTone("D3", 0.18, now + 0.1, 0.62);
        break;
      }
      case "refused": {
        // Throttled once per press window; double flat dry knock distinct from ui_click & yank_cancel (U24).
        if (this.lastRefusedAt >= 0 && now - this.lastRefusedAt < 0.12) return;
        this.lastRefusedAt = now;
        b.playSfxTone("G3", 0.045, now, 0.4);
        b.playSfxTone("G3", 0.05, now + 0.065, 0.32);
        break;
      }
      case "ui_click": {
        b.playSfxTone(scaleFreq("A4", variant.semitones), 0.04 * variant.len, now, 0.34 * crowdScale);
        break;
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.backend) {
      this.stopSceneLoop();
      this.clearPendingNotes();
      this.backend.dispose();
      this.backend = null;
    }
    this.unlocked = false;
  }

  private pushBusGains(rampSeconds: number): void {
    if (!this.backend || this.disposed) return;
    const g = computeBusGains(this.settings, this.paused, this.isDucked);
    this.backend.rampGain("master", g.master, rampSeconds);
    this.backend.rampGain("music", g.music, rampSeconds);
    this.backend.rampGain("sfx", g.sfx, rampSeconds);
    this.backend.rampGain("warnings", g.warnings, rampSeconds);
    this.backend.rampGain("pauseMusic", g.pauseMusic, rampSeconds);
    this.backend.rampGain("duckMusic", g.duckMusic, rampSeconds);
  }

  private duckMusic(_now: number): void {
    if (!this.backend) return;
    // Overlapping warnings hold at -10 dB and turn music down once, not twice (U24).
    if (!this.isDucked) {
      this.isDucked = true;
      this.backend.rampGain("duckMusic", WARNING_DUCK_GAIN, WARNING_DUCK_ATTACK_S);
    }
    if (this.duckRecoverId !== null) {
      this.backend.clearSchedule(this.duckRecoverId);
      this.duckRecoverId = null;
    }
    if (this.duckDoneId !== null) {
      this.backend.clearSchedule(this.duckDoneId);
      this.duckDoneId = null;
    }
    const recoverId = this.backend.scheduleOnce(() => {
      this.duckRecoverId = null;
      if (!this.backend || this.disposed) return;
      this.backend.rampGain("duckMusic", 1, WARNING_DUCK_RELEASE_S);
      const doneId = this.backend.scheduleOnce(() => {
        this.duckDoneId = null;
        this.isDucked = false;
      }, WARNING_DUCK_RELEASE_S);
      this.duckDoneId = doneId;
    }, WARNING_DUCK_ATTACK_S);
    this.duckRecoverId = recoverId;
  }

  private startSceneLoop(scene: SceneId): void {
    if (!this.backend) return;
    this.stopSceneLoop();
    const score = SCENE_SCORES[scene];
    this.stepIndex = 0;
    this.backend.setBpm(score.bpm);
    this.repeatId = this.backend.scheduleRepeat((time) => {
      this.tickLoopStep(time);
    }, "8n");
    this.loopPlaying = true;
    if (!this.tabHidden) {
      this.backend.startTransport();
    }
  }

  private stopSceneLoop(): void {
    if (!this.backend) return;
    if (this.repeatId !== null) {
      this.backend.clearSchedule(this.repeatId);
      this.repeatId = null;
    }
    this.loopPlaying = false;
    this.backend.stopTransport();
  }

  private clearPendingNotes(): void {
    if (!this.backend) return;
    for (const id of this.pendingIds) {
      this.backend.clearSchedule(id);
    }
    this.pendingIds = [];
    if (this.duckRecoverId !== null) {
      this.backend.clearSchedule(this.duckRecoverId);
      this.duckRecoverId = null;
    }
    if (this.duckDoneId !== null) {
      this.backend.clearSchedule(this.duckDoneId);
      this.duckDoneId = null;
    }
    this.isDucked = false;
  }

  private tickLoopStep(time: number): void {
    if (!this.backend || this.disposed || this.endingActive) return;
    const score = SCENE_SCORES[this.currentScene];
    const danger = SCENE_SCORES.danger;
    const s = this.stepIndex++;
    const bar = Math.floor(s / 8);
    const pulseOpen = bar % 8 !== 7;

    const melodyNote = score.pattern[s % score.pattern.length];
    if (melodyNote) {
      if (score.instruments.includes("marimba")) {
        this.backend.playMarimba(melodyNote, 0.19, time, this.currentScene === "finale" ? 0.5 : 0.44);
      }
      if (score.instruments.includes("flute")) {
        const playFluteHere = this.currentScene === "title" || s % 4 === 0 || (bar % 2 === 1 && s % 2 === 0);
        if (playFluteHere) {
          this.backend.playFlute(melodyNote, 0.34, time, this.currentScene === "title" ? 0.42 : 0.3);
        }
      }
    }

    const bassNote = score.bassPattern[s % score.bassPattern.length];
    if (bassNote && score.instruments.includes("rootBass")) {
      this.backend.playBass(bassNote, 0.3, time, 0.38);
    }

    const pulseNote = pulseOpen ? score.pulsePattern[s % score.pulsePattern.length] : null;
    if (pulseNote) {
      if (score.instruments.includes("shears") && s % 2 === 0) {
        this.backend.playShears(noteToFreq(pulseNote) * 0.72, 0.045, time, 0.16);
      }
      if (score.instruments.includes("glass")) {
        this.backend.playGlass(pulseNote, 0.42, time, 0.22);
      }
    }

    if (score.instruments.includes("lowDrum") && s % 8 === 0) {
      this.backend.playDrum(noteToFreq("D2"), 0.22, time, 0.36);
    }

    // Adaptive danger layer seamlessly rides the same clock (77.02).
    if (this.currentScene !== "title" && this.dangerLevel > 0.08) {
      const dangerBass = danger.bassPattern[s % danger.bassPattern.length];
      if (dangerBass) {
        this.backend.playBass(dangerBass, 0.2, time, 0.18 + this.dangerLevel * 0.26);
      }
      const dangerTick = danger.pulsePattern[s % danger.pulsePattern.length];
      if (dangerTick) {
        this.backend.playShears(noteToFreq(dangerTick) * 0.85, 0.04, time, 0.1 + this.dangerLevel * 0.22);
      }
    }
  }

  private nextVariantParams(type: AudioEventType): { semitones: number; len: number } {
    const shuffler = this.shufflers.get(type);
    if (!shuffler) return { semitones: 0, len: 1 };
    const idx = shuffler.next();
    return {
      semitones: VARIANT_SEMITONE_OFFSETS[idx],
      len: VARIANT_LEN_SCALES[idx],
    };
  }

  private computeCrowdScale(type: AudioEventType, now: number, isWarning: boolean): number {
    if (isWarning) return 1;
    const prev = this.lastCueAt.get(type);
    this.lastCueAt.set(type, now);
    if (prev !== undefined && now - prev < 0.07) {
      return 0.72;
    }
    return 1;
  }
}

function scaleFreq(note: string, semitoneOffset: number): number {
  return noteToFreq(note) * Math.pow(2, semitoneOffset / 12);
}
