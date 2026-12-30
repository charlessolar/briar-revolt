import { describe, expect, it } from "vitest";
import {
  auditScoreHarmony,
  BriarAudio,
  computeBusGains,
  containsFullFinaleMotif,
  diffSceneScores,
  expandScoreTimeline,
  HOME_NOTE,
  isInPentatonic,
  LOSS_STING_NOTES,
  measureLoopSeam,
  MOTIF_NOTES,
  nextMonotonicTime,
  noteToFreq,
  noteToMidi,
  PAUSE_DUCK_GAIN,
  pitchClassOf,
  SCENE_SCORES,
  SFX_RECIPES,
  VariantShuffler,
  WARNING_DUCK_ATTACK_S,
  WARNING_DUCK_GAIN,
  WARNING_DUCK_RELEASE_S,
  WIN_FINALE_NOTES,
  WIN_PARTIAL_NOTES,
  type AudioBackend,
  type AudioEventType,
  type BusGains,
  type SceneId,
  type SceneScoreId,
} from "../src/sound/audio";

interface RecordedCall {
  kind: string;
  args: unknown[];
}

interface ScheduledOnce {
  id: number;
  fireAt: number;
  cb: (time: number) => void;
}

function createFakeBackend() {
  let now = 0;
  let nextId = 1;
  let bpm = 120;
  let transportRunning = false;
  let repeatCb: ((time: number) => void) | null = null;
  let repeatId: number | null = null;
  const onceQueue = new Map<number, ScheduledOnce>();
  const calls: RecordedCall[] = [];
  const gainRamps: Array<{ bus: keyof BusGains; target: number; rampSeconds: number }> = [];
  let disposed = false;

  const backend: AudioBackend = {
    startAudio: async () => {
      calls.push({ kind: "startAudio", args: [] });
    },
    now: () => now,
    setBpm: (nextBpm) => {
      bpm = nextBpm;
      calls.push({ kind: "setBpm", args: [nextBpm] });
    },
    startTransport: () => {
      transportRunning = true;
      calls.push({ kind: "startTransport", args: [] });
    },
    pauseTransport: () => {
      transportRunning = false;
      calls.push({ kind: "pauseTransport", args: [] });
    },
    stopTransport: () => {
      transportRunning = false;
      calls.push({ kind: "stopTransport", args: [] });
    },
    cancelTransport: () => {
      onceQueue.clear();
      calls.push({ kind: "cancelTransport", args: [] });
    },
    scheduleRepeat: (cb, interval) => {
      const id = nextId++;
      repeatCb = cb;
      repeatId = id;
      calls.push({ kind: "scheduleRepeat", args: [interval] });
      return id;
    },
    clearSchedule: (id) => {
      if (repeatId === id) {
        repeatCb = null;
        repeatId = null;
      }
      onceQueue.delete(id);
      calls.push({ kind: "clearSchedule", args: [id] });
    },
    scheduleOnce: (cb, delaySeconds) => {
      const id = nextId++;
      onceQueue.set(id, { id, fireAt: now + delaySeconds, cb });
      return id;
    },
    rampGain: (bus, target, rampSeconds) => {
      gainRamps.push({ bus, target, rampSeconds });
      calls.push({ kind: "rampGain", args: [bus, target, rampSeconds] });
    },
    playMarimba: (note, dur, time, vel) => {
      calls.push({ kind: "marimba", args: [note, dur, time, vel] });
    },
    playFlute: (note, dur, time, vel) => {
      calls.push({ kind: "flute", args: [note, dur, time, vel] });
    },
    playShears: (freq, dur, time, vel) => {
      calls.push({ kind: "shears", args: [freq, dur, time, vel] });
    },
    playGlass: (note, dur, time, vel) => {
      calls.push({ kind: "glass", args: [note, dur, time, vel] });
    },
    playBass: (note, dur, time, vel) => {
      calls.push({ kind: "bass", args: [note, dur, time, vel] });
    },
    playDrum: (freq, dur, time, vel) => {
      calls.push({ kind: "drum", args: [freq, dur, time, vel] });
    },
    playWindNoise: (dur, time, vel, filterFreq) => {
      calls.push({ kind: "wind", args: [dur, time, vel, filterFreq] });
    },
    playSfxTone: (note, dur, time, vel) => {
      calls.push({ kind: "sfxTone", args: [note, dur, time, vel] });
    },
    playWarningTone: (note, dur, time, vel) => {
      calls.push({ kind: "warningTone", args: [note, dur, time, vel] });
    },
    playWarningMetal: (freq, dur, time, vel) => {
      calls.push({ kind: "warningMetal", args: [freq, dur, time, vel] });
    },
    playWarningBody: (freq, dur, time, vel) => {
      calls.push({ kind: "warningBody", args: [freq, dur, time, vel] });
    },
    dispose: () => {
      disposed = true;
      transportRunning = false;
      onceQueue.clear();
      repeatCb = null;
      calls.push({ kind: "dispose", args: [] });
    },
  };

  return {
    backend,
    calls,
    gainRamps,
    getBpm: () => bpm,
    isRunning: () => transportRunning,
    isDisposed: () => disposed,
    pendingCount: () => onceQueue.size,
    advance(seconds: number) {
      const target = now + seconds;
      // Fire due one-shots in chronological order.
      while (true) {
        const due = [...onceQueue.values()]
          .filter((item) => item.fireAt <= target + 1e-9)
          .sort((a, b) => a.fireAt - b.fireAt);
        if (due.length === 0) break;
        const item = due[0];
        onceQueue.delete(item.id);
        now = item.fireAt;
        item.cb(now);
      }
      now = target;
    },
    tickSteps(count: number) {
      for (let i = 0; i < count; i++) {
        repeatCb?.(now);
        now += 60 / bpm / 2;
      }
    },
    clearCalls() {
      calls.length = 0;
      gainRamps.length = 0;
    },
  };
}

describe("score data, harmony, polymeter, and motif progression", () => {
  it("keeps all notes inside D minor pentatonic with zero low-frequency clashes (M03)", () => {
    expect(MOTIF_NOTES).toEqual(["D4", "F4", "G4", "A4", "C5"]);
    for (const note of MOTIF_NOTES) {
      expect(isInPentatonic(note)).toBe(true);
    }
    expect(isInPentatonic("E4")).toBe(false);
    expect(isInPentatonic("B3")).toBe(false);
    expect(pitchClassOf("C#4")).toBe("C#");
    expect(() => pitchClassOf("bad")).toThrow();
    expect(() => noteToMidi("bad")).toThrow();

    const requiredIds: SceneScoreId[] = [
      "title",
      "windowsill",
      "patio",
      "coldframe",
      "finale",
      "danger",
      "win",
      "loss",
    ];
    expect(Object.keys(SCENE_SCORES).sort()).toEqual([...requiredIds].sort());

    for (const id of requiredIds) {
      const audit = auditScoreHarmony(SCENE_SCORES[id]);
      expect(audit.outOfScaleNotes, `${id} out-of-scale`).toEqual([]);
      expect(audit.lowClashes, `${id} low clashes`).toEqual([]);
      expect(audit.ok).toBe(true);
    }

    // Confirm low-frequency clash detector actually catches close bass intervals (< 7 semitones below 200 Hz).
    const brokenAudit = auditScoreHarmony({
      ...SCENE_SCORES.windowsill,
      pattern: ["D3", null, ...SCENE_SCORES.windowsill.pattern.slice(2)],
      bassPattern: ["F3", null, ...SCENE_SCORES.windowsill.bassPattern.slice(2)],
    });
    expect(brokenAudit.lowClashes.length).toBeGreaterThan(0);
    expect(brokenAudit.ok).toBe(false);
  });

  it("uses 16/12/20 polymetric beat phrases so 10+ minutes never repeats 8 bars 3x in a row (M04)", () => {
    const loopingIds: SceneScoreId[] = ["title", "windowsill", "patio", "coldframe", "finale", "danger"];
    for (const id of loopingIds) {
      const score = SCENE_SCORES[id];
      expect(score.melodyBeats).toBe(16);
      expect(score.bassBeats).toBe(12);
      expect(score.pulseBeats).toBe(20);
      expect(score.pattern.length).toBe(32);
      expect(score.bassPattern.length).toBe(24);
      expect(score.pulsePattern.length).toBe(40);
    }

    for (const id of ["windowsill", "coldframe"] as const) {
      const timeline = expandScoreTimeline(id, 600);
      const barSize = 8 * 8; // 8 bars of 8 eighth-notes
      const chunks: string[] = [];
      for (let i = 0; i + barSize <= timeline.length; i += barSize) {
        const key = timeline
          .slice(i, i + barSize)
          .map((t) => `${t.melody ?? "."}|${t.bass ?? "."}|${t.pulse ?? "."}`)
          .join(";");
        chunks.push(key);
      }
      expect(chunks.length).toBeGreaterThan(10);
      for (let i = 2; i < chunks.length; i++) {
        const tripled = chunks[i] === chunks[i - 1] && chunks[i - 1] === chunks[i - 2];
        expect(tripled, `${id} repeated 8 bars 3x at chunk ${i}`).toBe(false);
      }
    }
  });

  it("ensures every adjacent scene differs in >= 2 attributes and instruments grow across campaign (M05, M07)", () => {
    const sequence: SceneScoreId[] = ["title", "windowsill", "patio", "coldframe", "finale"];
    for (let i = 1; i < sequence.length; i++) {
      const a = SCENE_SCORES[sequence[i - 1]];
      const b = SCENE_SCORES[sequence[i]];
      const diffs = diffSceneScores(a, b);
      expect(diffs.length, `${a.id} vs ${b.id}: ${diffs.join(",")}`).toBeGreaterThanOrEqual(2);
      expect(b.instruments.length).toBeGreaterThan(a.instruments.length);
    }
    // Danger, win, and loss also differ from every main scene in >= 2 attributes.
    for (const special of ["danger", "win", "loss"] as const) {
      for (const main of sequence) {
        const diffs = diffSceneScores(SCENE_SCORES[main], SCENE_SCORES[special]);
        expect(diffs.length, `${main} vs ${special}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("reserves full 5-note motif resolution onto D4 exclusively for the finale win (M06, M07)", () => {
    expect(WIN_FINALE_NOTES[WIN_FINALE_NOTES.length - 1]).toBe(HOME_NOTE);
    expect(containsFullFinaleMotif(WIN_FINALE_NOTES)).toBe(true);
    expect(containsFullFinaleMotif(WIN_PARTIAL_NOTES)).toBe(false);
    expect(WIN_PARTIAL_NOTES[WIN_PARTIAL_NOTES.length - 1]).not.toBe(HOME_NOTE);

    // No looping scene or partial win contains the full motif resolving onto D4.
    for (const score of Object.values(SCENE_SCORES)) {
      expect(containsFullFinaleMotif(score.pattern), score.id).toBe(false);
    }

    // Loss sting falls strictly downward and never lands on home note D4.
    expect(LOSS_STING_NOTES[LOSS_STING_NOTES.length - 1]).not.toBe(HOME_NOTE);
    for (let i = 1; i < LOSS_STING_NOTES.length; i++) {
      expect(noteToMidi(LOSS_STING_NOTES[i])).toBeLessThan(noteToMidi(LOSS_STING_NOTES[i - 1]));
    }
  });

  it("defines distinct SFX recipes for key meanings (U24)", () => {
    const core: Array<keyof typeof SFX_RECIPES> = [
      "plant",
      "yank_ok",
      "yank_cancel",
      "refused",
      "trowel_slam",
      "snip",
      "ui_click",
    ];
    const bucketDur = (s: number) => (s < 0.08 ? "short" : s < 0.2 ? "mid" : "long");
    for (let i = 0; i < core.length; i++) {
      for (let j = i + 1; j < core.length; j++) {
        const a = SFX_RECIPES[core[i]];
        const b = SFX_RECIPES[core[j]];
        let diffs = 0;
        if (a.direction !== b.direction) diffs++;
        if (bucketDur(a.durationS) !== bucketDur(b.durationS)) diffs++;
        if (a.brightness !== b.brightness) diffs++;
        if (a.timbre !== b.timbre) diffs++;
        if (a.bus !== b.bus) diffs++;
        expect(diffs, `${core[i]} vs ${core[j]}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe("VariantShuffler and bus gain calculations", () => {
  it("yields all 4 variants per group of 4 with zero consecutive repeats across 24+ draws (73.02)", () => {
    const shuffler = new VariantShuffler(4, 1337);
    const draws: number[] = [];
    for (let i = 0; i < 64; i++) {
      draws.push(shuffler.next());
    }
    for (let g = 0; g < draws.length; g += 4) {
      const group = [...draws.slice(g, g + 4)].sort((a, b) => a - b);
      expect(group).toEqual([0, 1, 2, 3]);
    }
    for (let i = 1; i < draws.length; i++) {
      expect(draws[i], `repeat at index ${i}`).not.toBe(draws[i - 1]);
    }
  });

  it("computes mute, pause duck, and -10 dB warning duck gains cleanly", () => {
    expect(WARNING_DUCK_GAIN).toBeCloseTo(0.3162, 3);
    const muted = computeBusGains({ masterVolume: 0, musicVolume: 90, sfxVolume: 90 }, false, false);
    expect(muted.master).toBe(0);

    const noMusic = computeBusGains({ masterVolume: 80, musicVolume: 0, sfxVolume: 80 }, false, false);
    expect(noMusic.music).toBe(0);
    expect(noMusic.sfx).toBe(0.8);
    expect(noMusic.warnings).toBe(0.8);

    const noSfx = computeBusGains({ masterVolume: 80, musicVolume: 50, sfxVolume: 0 }, false, false);
    expect(noSfx.sfx).toBe(0);
    expect(noSfx.warnings).toBe(0);

    const quietSfx = computeBusGains({ masterVolume: 100, musicVolume: 60, sfxVolume: 20 }, true, true);
    expect(quietSfx.warnings).toBeGreaterThanOrEqual(0.65);
    expect(quietSfx.pauseMusic).toBe(PAUSE_DUCK_GAIN);
    expect(quietSfx.duckMusic).toBeCloseTo(WARNING_DUCK_GAIN, 4);
  });
});

describe("BriarAudio lifecycle, unlocking, ducking, and events", () => {
  it("safely no-ops before unlock using default backend in Node/Vitest without throwing", () => {
    const audio = new BriarAudio({ settings: { masterVolume: 75, musicVolume: 50, sfxVolume: 80 } });
    expect(audio.isUnlocked()).toBe(false);
    expect(audio.getScene()).toBe("title");
    expect(() => {
      audio.setScene("windowsill");
      audio.setDanger(0.8);
      audio.playEvent({ type: "plant", x: 300, z: 300 });
      audio.playEvent({ type: "trowel_slam" });
      audio.playWinFanfare(true);
      audio.playLossSting();
      audio.setPaused(true);
      audio.handleVisibilityChange(true);
      audio.applySettings({ masterVolume: 0, musicVolume: 0, sfxVolume: 0 });
      audio.dispose();
    }).not.toThrow();
    expect(audio.getBusGains().master).toBe(0);
    expect(audio.getScene()).toBe("windowsill");
    expect(audio.getDanger()).toBe(0.8);
    expect(audio.isPaused()).toBe(true);
    expect(audio.isTabHidden()).toBe(true);
  });

  it("drops pre-unlock sounds and plays adaptive scenes + danger layer cleanly after unlock (20.10, 77.02)", async () => {
    const fake = createFakeBackend();
    const audio = new BriarAudio({ backend: fake.backend, seed: 42 });

    // Fire sounds before unlock: must be dropped, never queued late.
    audio.setScene("windowsill");
    audio.playEvent({ type: "plant" });
    audio.playEvent({ type: "trowel_slam" });
    audio.playWinFanfare(false);
    expect(fake.calls).toHaveLength(0);

    const ok = await audio.unlock();
    expect(ok).toBe(true);
    expect(await audio.unlock()).toBe(true); // idempotent
    expect(audio.isUnlocked()).toBe(true);
    expect(fake.isRunning()).toBe(true);
    expect(fake.calls.some((c) => c.kind === "sfxTone" || c.kind === "warningBody")).toBe(false);

    // Confirm theme instruments play across scenes.
    const scenes: SceneId[] = ["title", "windowsill", "patio", "coldframe", "finale"];
    for (const scene of scenes) {
      fake.clearCalls();
      audio.setScene(scene);
      expect(fake.getBpm()).toBe(SCENE_SCORES[scene].bpm);
      fake.tickSteps(32);
      if (scene === "title") {
        expect(fake.calls.some((c) => c.kind === "flute")).toBe(true);
        expect(fake.calls.some((c) => c.kind === "marimba")).toBe(false);
      }
      if (scene === "windowsill") {
        expect(fake.calls.some((c) => c.kind === "marimba")).toBe(true);
        expect(fake.calls.some((c) => c.kind === "bass")).toBe(true);
      }
      if (scene === "patio") {
        expect(fake.calls.some((c) => c.kind === "shears")).toBe(true);
      }
      if (scene === "coldframe") {
        expect(fake.calls.some((c) => c.kind === "glass")).toBe(true);
      }
      if (scene === "finale") {
        expect(fake.calls.some((c) => c.kind === "drum")).toBe(true);
      }
    }

    // Smooth danger layer shifts BPM upward and adds scissor-tick + bass ostinato without restarting scene.
    audio.setScene("windowsill");
    fake.clearCalls();
    audio.setDanger(1);
    expect(fake.getBpm()).toBeGreaterThan(SCENE_SCORES.windowsill.bpm);
    fake.tickSteps(16);
    expect(fake.calls.some((c) => c.kind === "shears")).toBe(true);
    expect(fake.calls.some((c) => c.kind === "scheduleRepeat")).toBe(false);
  });

  it("handles all AudioEvents, 72.04 harmonics, 72.01 break timing, warning ducking, pause, visibility, and dispose", async () => {
    const fake = createFakeBackend();
    const audio = new BriarAudio({ backend: fake.backend, seed: 99 });
    await audio.unlock();
    audio.setScene("windowsill");

    const allEvents: AudioEventType[] = [
      "plant",
      "runner",
      "sprout",
      "dash",
      "yank_start",
      "yank_ok",
      "yank_close",
      "yank_cancel",
      "trowel_slam",
      "gale",
      "snip",
      "kill",
      "turf_unlock",
      "hit",
      "reclaim",
      "cloche_crack",
      "refused",
      "ui_click",
      "leak",
    ];
    for (const type of allEvents) {
      expect(() => audio.playEvent({ type, x: 640, z: 360 })).not.toThrow();
    }

    // Overlapping warnings duck music ONCE to -10 dB over 0.1s and recover over 1.0s (U24).
    fake.advance(5);
    fake.clearCalls();
    audio.playEvent({ type: "trowel_slam" });
    audio.playEvent({ type: "snip" });
    const downRamps = fake.gainRamps.filter((r) => r.bus === "duckMusic" && r.target < 0.99);
    expect(downRamps).toHaveLength(1);
    expect(downRamps[0].target).toBeCloseTo(WARNING_DUCK_GAIN, 4);
    expect(downRamps[0].rampSeconds).toBe(WARNING_DUCK_ATTACK_S);

    // 72.04: trowel_slam includes 110 Hz body + 3x (330 Hz) & 4x (440 Hz) upper tones.
    expect(fake.calls.some((c) => c.kind === "warningBody" && c.args[0] === 110)).toBe(true);
    expect(fake.calls.some((c) => c.kind === "warningTone" && c.args[0] === 330)).toBe(true);
    expect(fake.calls.some((c) => c.kind === "warningTone" && c.args[0] === 440)).toBe(true);

    fake.advance(WARNING_DUCK_ATTACK_S + 0.05);
    const upRamps = fake.gainRamps.filter((r) => r.bus === "duckMusic" && r.target === 1);
    expect(upRamps).toHaveLength(1);
    expect(upRamps[0].rampSeconds).toBe(WARNING_DUCK_RELEASE_S);
    fake.advance(WARNING_DUCK_RELEASE_S + 0.05);

    // 72.01: kill aligns snap and low knock within 5 ms, rattle later, chips after dip.
    fake.clearCalls();
    audio.playEvent({ type: "kill" });
    const sfxTones = fake.calls.filter((c) => c.kind === "sfxTone");
    const winds = fake.calls.filter((c) => c.kind === "wind");
    expect(sfxTones.length).toBe(4);
    const tSnap = sfxTones[0].args[2] as number;
    const tKnock = sfxTones[1].args[2] as number;
    const tRattle = winds[0].args[1] as number;
    const tChip = sfxTones[2].args[2] as number;
    expect(tKnock - tSnap).toBeLessThanOrEqual(0.005);
    expect(tRattle).toBeGreaterThan(tKnock);
    expect(tChip).toBeGreaterThan(tRattle + 0.04);

    // Refused throttles duplicate presses inside 120 ms (one double-knock = 2 tones).
    fake.clearCalls();
    audio.playEvent({ type: "refused" });
    audio.playEvent({ type: "refused" });
    expect(fake.calls.filter((c) => c.kind === "sfxTone")).toHaveLength(2);

    // Crowded rapid hit softens second play.
    fake.clearCalls();
    audio.playEvent({ type: "hit" });
    audio.playEvent({ type: "hit" });
    const hits = fake.calls.filter((c) => c.kind === "sfxTone");
    expect((hits[2].args[3] as number)).toBeLessThan(hits[0].args[3] as number);

    // Partial win vs Finale win vs Loss + clean restart cancellation (M06).
    // main.ts is the sole owner of playWinFanfare/playLossSting; playEvent("win"|"lose") is a no-op.
    fake.clearCalls();
    audio.playWinFanfare(false);
    fake.advance(2);
    const partialNotes = fake.calls.filter((c) => c.kind === "marimba").map((c) => c.args[0]);
    expect(partialNotes).toEqual([...WIN_PARTIAL_NOTES]);

    audio.setScene("finale");
    fake.clearCalls();
    audio.playWinFanfare(true);
    fake.advance(2);
    const finaleNotes = fake.calls.filter((c) => c.kind === "marimba").map((c) => c.args[0]);
    expect(finaleNotes).toEqual([...WIN_FINALE_NOTES]);
    expect(fake.calls.some((c) => c.kind === "glass")).toBe(true);

    fake.clearCalls();
    audio.playLossSting();
    fake.advance(2);
    const lossNotes = fake.calls.filter((c) => c.kind === "flute").map((c) => c.args[0]);
    expect(lossNotes).toEqual([...LOSS_STING_NOTES]);

    // Restart right after loss cancels pending ending notes.
    fake.clearCalls();
    audio.playLossSting();
    expect(fake.pendingCount()).toBeGreaterThan(0);
    audio.setScene("windowsill");
    expect(fake.pendingCount()).toBe(0);
    fake.advance(2);
    expect(fake.calls.filter((c) => c.kind === "flute")).toHaveLength(0);

    // Pause ducks only pauseMusic; visibility pauses/resumes transport; settings update gains.
    fake.clearCalls();
    audio.setPaused(true);
    expect(fake.gainRamps.some((r) => r.bus === "pauseMusic" && r.target === PAUSE_DUCK_GAIN)).toBe(true);
    audio.setPaused(false);
    expect(fake.gainRamps.some((r) => r.bus === "pauseMusic" && r.target === 1)).toBe(true);

    audio.handleVisibilityChange(true);
    expect(fake.isRunning()).toBe(false);
    audio.handleVisibilityChange(false);
    expect(fake.isRunning()).toBe(true);

    fake.clearCalls();
    audio.applySettings({ masterVolume: 50, musicVolume: 20, sfxVolume: 0 });
    expect(fake.gainRamps.some((r) => r.bus === "master" && r.target === 0.5)).toBe(true);
    expect(fake.gainRamps.some((r) => r.bus === "music" && r.target === 0.2)).toBe(true);
    expect(fake.gainRamps.some((r) => r.bus === "sfx" && r.target === 0)).toBe(true);
    expect(fake.gainRamps.some((r) => r.bus === "warnings" && r.target === 0)).toBe(true);

    audio.dispose();
    expect(fake.isDisposed()).toBe(true);
    expect(audio.isUnlocked()).toBe(false);
    // Double dispose and post-dispose calls remain no-ops.
    audio.dispose();
    audio.playEvent({ type: "plant" });
  });

  it("resets dangerLevel to 0 in setScene() so restarts/day switches clear stale danger tempo and layers", async () => {
    const fake = createFakeBackend();
    const audio = new BriarAudio({ backend: fake.backend, seed: 7 });
    await audio.unlock();
    audio.setScene("windowsill");
    audio.setDanger(0.95);
    expect(audio.getDanger()).toBe(0.95);
    expect(fake.getBpm()).toBeGreaterThan(SCENE_SCORES.windowsill.bpm);

    // Switching days or restarting calls setScene(); danger level, BPM, and extra shears layer must reset.
    fake.clearCalls();
    audio.setScene("windowsill");
    expect(audio.getDanger()).toBe(0);
    expect(fake.getBpm()).toBe(SCENE_SCORES.windowsill.bpm);
    fake.tickSteps(16);
    expect(fake.calls.some((c) => c.kind === "shears")).toBe(false);

    audio.setDanger(0.8);
    audio.setScene("patio");
    expect(audio.getDanger()).toBe(0);
    expect(fake.getBpm()).toBe(SCENE_SCORES.patio.bpm);
  });

  it("ignores playEvent('win') and playEvent('lose') so main.ts is the sole trigger owner", async () => {
    const fake = createFakeBackend();
    const audio = new BriarAudio({ backend: fake.backend, seed: 11 });
    await audio.unlock();
    audio.setScene("finale");

    fake.clearCalls();
    audio.playEvent({ type: "win" });
    audio.playEvent({ type: "lose" });
    fake.advance(2);

    expect(fake.pendingCount()).toBe(0);
    expect(fake.calls.filter((c) => ["marimba", "glass", "flute", "bass", "wind", "stopTransport"].includes(c.kind))).toHaveLength(0);
  });

  it("plays crisp non-clipping feedback for refused and ui_click without throwing", async () => {
    const fake = createFakeBackend();
    const audio = new BriarAudio({ backend: fake.backend, seed: 23 });
    await audio.unlock();
    audio.setScene("windowsill");

    fake.clearCalls();
    expect(() => {
      audio.playEvent({ type: "refused" });
      audio.playEvent({ type: "ui_click" });
    }).not.toThrow();

    const sfxTones = fake.calls.filter((c) => c.kind === "sfxTone");
    expect(sfxTones).toHaveLength(3); // 2 knocks for refused + 1 crisp tick for ui_click
    for (const tone of sfxTones) {
      const duration = tone.args[1] as number;
      const velocity = tone.args[3] as number;
      expect(duration).toBeGreaterThan(0);
      expect(duration).toBeLessThanOrEqual(0.08);
      expect(velocity).toBeGreaterThan(0);
      expect(velocity).toBeLessThanOrEqual(1);
    }
  });
});

describe("measureLoopSeam offline wave-seam and clipping detector (M12)", () => {
  const sampleRate = 44100;

  it("catches a broken hard-cut loop discontinuity", () => {
    const freq = noteToFreq("D4");
    const len = 10000; // intentionally non-integer cycle count -> abrupt step at loop join
    const broken = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      broken[i] = 0.65 * Math.sin((2 * Math.PI * freq * i) / sampleRate);
    }
    const report = measureLoopSeam(broken, sampleRate);
    expect(report.hasClick).toBe(true);
    expect(report.seamRatio).toBeGreaterThan(2.0);
    expect(report.ok).toBe(false);
  });

  it("catches clipped samples above full scale", () => {
    const len = 4410;
    const clipped = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      clipped[i] = 1.25 * Math.sin((2 * Math.PI * 10 * i) / len);
    }
    const report = measureLoopSeam(clipped, sampleRate);
    expect(report.hasClipping).toBe(true);
    expect(report.clippedSamples).toBeGreaterThan(0);
    expect(report.peak).toBeCloseTo(1.25, 2);
    expect(report.ok).toBe(false);
  });

  it("passes a smooth phase-aligned faded loop and silence", () => {
    const len = sampleRate; // 1.0 second
    const fadeLen = Math.round(sampleRate * 0.04); // 40 ms smooth Hann edge fade
    const smooth = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      let env = 1;
      if (i < fadeLen) {
        env = 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeLen);
      } else if (i >= len - fadeLen) {
        const rem = len - 1 - i;
        env = 0.5 - 0.5 * Math.cos((Math.PI * rem) / fadeLen);
      }
      smooth[i] = 0.6 * env * Math.sin((2 * Math.PI * 294 * i) / sampleRate);
    }
    const report = measureLoopSeam(smooth, sampleRate);
    expect(report.hasClick).toBe(false);
    expect(report.hasClipping).toBe(false);
    expect(report.seamRatio).toBeLessThanOrEqual(2.0);
    expect(report.peak).toBeLessThanOrEqual(1.0);
    expect(report.rms).toBeGreaterThan(0.3);
    expect(report.ok).toBe(true);

    const silentReport = measureLoopSeam(new Float32Array(128), sampleRate);
    expect(silentReport.seamRatio).toBe(0);
    expect(silentReport.ok).toBe(true);
  });

  it("enforces strictly increasing Tone.js timestamps across same-quantum bursts", () => {
    const map = new Map<string, number>();
    const t1 = nextMonotonicTime(map, "transport_bpm", 13.57, 13.57);
    const t2 = nextMonotonicTime(map, "transport_bpm", 13.57, 13.57);
    const t3 = nextMonotonicTime(map, "transport_bpm", 13.56, 13.57);
    expect(t2).toBeGreaterThan(t1);
    expect(t3).toBeGreaterThan(t2);
  });
});
