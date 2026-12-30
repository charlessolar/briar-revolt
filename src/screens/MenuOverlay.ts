import { BOXES, getBox } from "../data/boxes";
import { PALETTE, rgba } from "../draw/palette";
import {
  getCarriedTurfSapBonus,
  MAX_CAMPAIGN_DAY,
  MAX_CARRIED_TURF,
  shouldOfferLossAssist,
  type CampaignSave,
  type DayBestStats,
} from "../rules/save";
import {
  getDifficultyLabel,
  getTextSizeMultiplier,
  KEY_BINDINGS,
  type Difficulty,
  type FlowState,
  type GameSettings,
  type ScreenMode,
  type TextSize,
} from "../rules/settings";
import type { GameState, RootTraitId } from "../rules/types";

export interface MenuCallbacks {
  getGameState: () => GameState;
  getFlow: () => FlowState;
  getSettings: () => GameSettings;
  getSave: () => CampaignSave;
  getNotice: () => string | null;
  onStartPlay: (level?: number) => void;
  onRestartDay: () => void;
  onNewCampaign: () => void;
  onChooseTrait: (trait: RootTraitId) => void;
  onToggleAssist: () => void;
  onOpenScreen: (screen: ScreenMode, returnFocusId?: string) => void;
  onCloseTop: () => void;
  onResume: () => void;
  onGoTitle: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onResetSettings: () => void;
  onCycleDifficulty: () => void;
  onToggleMute?: () => void;
  onUiClick?: () => void;
}

export interface RootTraitCard {
  id: RootTraitId;
  slot: 1 | 2;
  afterDay: 2 | 4;
  title: string;
  gain: string;
  tradeOff: string;
}

export const ROOT_TRAIT_CARDS: readonly RootTraitCard[] = [
  {
    id: "windborne",
    slot: 1,
    afterDay: 2,
    title: "Windborne Fluff",
    gain: "+25% Gale charge from all sources",
    tradeOff: "Briar Runners last 2s shorter (8s)",
  },
  {
    id: "copper_proof",
    slot: 1,
    afterDay: 2,
    title: "Copper-Proof Roots",
    gain: "Briar Runners survive 1 Copper Roller pass",
    tradeOff: "Briar Runners cost +3 sap (15 sap)",
  },
  {
    id: "barbed_gust",
    slot: 2,
    afterDay: 4,
    title: "Barbed Gust",
    gain: "Puffball Gale deals 24 dmg (up from 14)",
    tradeOff: "Gale jam lasts 0.5s shorter (2.3s)",
  },
  {
    id: "deep_taproot",
    slot: 2,
    afterDay: 4,
    title: "Deep Taproot",
    gain: "+1 max Root & +20% close-call yank bonus",
    tradeOff: "Pip moves 8% slower",
  },
];

export const CAMPAIGN_KEY_BINDINGS = KEY_BINDINGS;

export type DayStatus = "DONE" | "OPEN" | "LOCKED";

export interface DaySelectEntry {
  level: number;
  name: string;
  status: DayStatus;
  playable: boolean;
  chalkboardNote: string;
  unlockCondition: string;
  bestStats: DayBestStats | null;
}

export function getContinueDay(save: CampaignSave): number {
  if (save.completedDays.length === 0) return 1;
  return Math.max(1, Math.min(MAX_CAMPAIGN_DAY, save.highestUnlockedDay));
}

export function buildDayEntries(save: CampaignSave): DaySelectEntry[] {
  const days = BOXES.filter((b) => b.level >= 1 && b.level <= MAX_CAMPAIGN_DAY);
  return days.map((box) => {
    const done = save.completedDays.includes(box.level);
    const open = !done && box.level <= save.highestUnlockedDay;
    const status: DayStatus = done ? "DONE" : open ? "OPEN" : "LOCKED";
    const playable = status !== "LOCKED";
    return {
      level: box.level,
      name: box.name,
      status,
      playable,
      chalkboardNote: playable ? (box.chalkboardNote ?? "") : "",
      unlockCondition: playable ? "" : `Complete Day ${box.level - 1} to unlock`,
      bestStats: save.bestStatsByDay[String(box.level)] ?? null,
    };
  });
}

export function getTraitCardsForDay(day: number): readonly RootTraitCard[] | null {
  if (day === 2) return ROOT_TRAIT_CARDS.filter((c) => c.afterDay === 2);
  if (day === 4) return ROOT_TRAIT_CARDS.filter((c) => c.afterDay === 4);
  return null;
}

export function getChosenTraitForDay(save: CampaignSave, day: number): RootTraitId | null {
  const cards = getTraitCardsForDay(day);
  if (!cards) return null;
  const hit = cards.find((c) => save.chosenTraits.includes(c.id));
  return hit ? hit.id : null;
}

export function shouldPromptTraitChoice(save: CampaignSave, day: number): boolean {
  return getTraitCardsForDay(day) !== null && getChosenTraitForDay(save, day) === null;
}

export function getLossAssistUiState(
  save: CampaignSave,
  day: number,
): { offered: boolean; active: boolean; losses: number } {
  const losses = save.consecutiveLossesByDay[String(Math.max(1, Math.min(MAX_CAMPAIGN_DAY, Math.floor(day))))] ?? 0;
  return {
    offered: shouldOfferLossAssist(save, day),
    active: save.assistActive,
    losses,
  };
}

const STYLE_ID = "briar-revolt-menu-styles";
const SVG_NS = "http://www.w3.org/2000/svg";

type MotifTone = "botanical" | "win" | "loss";

const STYLES = `
.br-overlay {
  --br-moss: ${PALETTE.oliveMoss};
  --br-moss-dark: ${PALETTE.mossDark};
  --br-moss-bright: ${PALETTE.mossBright};
  --br-gravel: ${PALETTE.chalkGravel};
  --br-curb: ${PALETTE.chalkCurb};
  --br-paper: ${PALETTE.paperWarm};
  --br-plum: ${PALETTE.plumThistle};
  --br-plum-lit: ${PALETTE.plumLit};
  --br-plum-dark: ${PALETTE.plumDark};
  --br-brass: ${PALETTE.antiqueBrass};
  --br-brass-shade: ${PALETTE.brassShade};
  --br-rust: ${PALETTE.alertRust};
  --br-ink: ${PALETTE.sootIron};
  --br-slate: ${rgba(PALETTE.sootIron, 0.933)};
  --br-cream: ${PALETTE.fluffCream};
  --br-heart: ${PALETTE.dandelionHeart};
  --br-cedar: ${PALETTE.cedarDark};

  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(12px, 2.2vh, 22px) clamp(12px, 2.4vw, 24px);
  font-family: Georgia, "Times New Roman", serif;
  font-variant-numeric: tabular-nums;
  font-size: calc(15px * var(--br-scale, 1));
  color: var(--br-cream);
  pointer-events: auto;
  overflow-y: auto;
  box-sizing: border-box;
}
.br-overlay *,
.br-overlay *::before,
.br-overlay *::after {
  box-sizing: border-box;
}
.br-overlay.br-hidden {
  display: none;
  pointer-events: none;
}
.br-overlay.br-scrim-title {
  align-items: stretch;
  justify-content: center;
  padding: clamp(10px, 1.8dvh, 20px) clamp(14px, 2.5vw, 28px);
  /* Leaves the sunlit center windowsill box completely clear to breathe (U51) */
  background: linear-gradient(
    to bottom,
    ${rgba(PALETTE.sootIron, 0.56)} 0%,
    ${rgba(PALETTE.sootIron, 0.14)} 22%,
    ${rgba(PALETTE.sootIron, 0.04)} 50%,
    ${rgba(PALETTE.sootIron, 0.16)} 76%,
    ${rgba(PALETTE.sootIron, 0.64)} 100%
  );
}
.br-overlay.br-scrim-dim {
  background: radial-gradient(
    circle at 50% 44%,
    ${rgba(PALETTE.sootIron, 0.56)} 0%,
    ${rgba(PALETTE.sootIron, 0.78)} 100%
  );
}

/* Title stage: upper masthead, open sunlit center band, lower action dock */
.br-title-stage {
  width: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  gap: clamp(12px, 2.4dvh, 28px);
  pointer-events: none;
}
.br-title-stage > * {
  pointer-events: auto;
}
.br-title-masthead {
  position: relative;
  width: min(580px, calc(100vw - 28px));
  background:
    linear-gradient(155deg, ${rgba(PALETTE.fluffCream, 0.98)} 0%, ${rgba(PALETTE.paperWarm, 0.95)} 100%);
  color: var(--br-ink);
  border: 2.5px solid var(--br-ink);
  border-radius: 10px;
  padding: clamp(10px, 1.5dvh, 16px) clamp(26px, 4.5vw, 48px);
  text-align: center;
  box-shadow:
    inset 0 0 0 2px var(--br-paper),
    inset 0 0 0 3.5px ${rgba(PALETTE.oliveMoss, 0.55)},
    6px 8px 0 ${rgba(PALETTE.sootIron, 0.42)};
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(2px, 0.5dvh, 5px);
  margin-top: clamp(0px, 0.6dvh, 14px);
}
.br-title-wordmark {
  margin: 0;
  font-size: clamp(1.65em, 3.8vw, 2.4em);
  line-height: 1.02;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-weight: 700;
  color: var(--br-ink);
  text-shadow: 0 1px 0 ${rgba(PALETTE.fluffCream, 0.9)};
}
.br-title-sub {
  margin: 0;
  font-size: clamp(0.84em, 1.45vw, 0.98em);
  font-style: italic;
  line-height: 1.25;
  color: var(--br-moss-dark);
}
.br-title-dock {
  position: relative;
  width: min(560px, calc(100vw - 28px));
  background:
    linear-gradient(150deg, ${rgba(PALETTE.mossDark, 0.14)} 0%, ${rgba(PALETTE.sootIron, 0)} 55%),
    var(--br-slate);
  border: 2.5px solid var(--br-ink);
  border-radius: 10px;
  padding: clamp(10px, 1.6dvh, 14px) clamp(18px, 3vw, 28px);
  box-shadow:
    inset 0 0 0 2px var(--br-cream),
    inset 0 0 0 4px var(--br-ink),
    6px 8px 0 ${rgba(PALETTE.sootIron, 0.46)};
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-bottom: clamp(0px, 0.5dvh, 10px);
}
.br-title-dock-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
}

/* Shared layered botanical field-guide specimen card */
.br-card {
  position: relative;
  width: min(552px, calc(100vw - 28px));
  max-height: calc(100dvh - 28px);
  overflow-y: auto;
  background:
    linear-gradient(145deg, ${rgba(PALETTE.paperWarm, 0.08)} 0%, ${rgba(PALETTE.sootIron, 0)} 48%),
    var(--br-slate);
  border: 2.5px solid var(--br-ink);
  border-radius: 10px;
  padding: clamp(20px, 3dvh, 26px) clamp(20px, 3.6vw, 32px);
  box-shadow:
    inset 0 0 0 2px var(--br-cream),
    inset 0 0 0 4px var(--br-ink),
    6px 8px 0 ${rgba(PALETTE.sootIron, 0.52)};
  display: flex;
  flex-direction: column;
  gap: 13px;
}
.br-card-wide {
  width: min(650px, calc(100vw - 28px));
}
.br-card-win {
  box-shadow:
    inset 0 0 0 2px var(--br-cream),
    inset 0 0 0 4.5px var(--br-moss-bright),
    6px 8px 0 ${rgba(PALETTE.sootIron, 0.54)};
}
.br-card-loss {
  background:
    linear-gradient(145deg, ${rgba(PALETTE.antiqueBrass, 0.11)} 0%, ${rgba(PALETTE.sootIron, 0)} 48%),
    var(--br-slate);
  box-shadow:
    inset 0 0 0 2px var(--br-brass),
    inset 0 0 0 4.5px var(--br-ink),
    6px 8px 0 ${rgba(PALETTE.sootIron, 0.56)};
}

/* Shared 01.08 briar-vine & dandelion-tuft SVG corner ornaments */
.br-corner {
  position: absolute;
  width: 44px;
  height: 44px;
  pointer-events: none;
  z-index: 2;
  opacity: 0.94;
}
.br-corner-sm {
  width: 34px;
  height: 34px;
}
.br-corner-tl { top: 4px; left: 4px; }
.br-corner-tr { top: 4px; right: 4px; transform: scaleX(-1); }
.br-corner-bl { bottom: 4px; left: 4px; transform: scaleY(-1); }
.br-corner-br { bottom: 4px; right: 4px; transform: scale(-1, -1); }

.br-crest {
  width: min(192px, 60%);
  height: auto;
  display: block;
  margin: 0 auto;
  pointer-events: none;
}

/* Gentle entrance animation (disabled automatically under Calm Picture) */
@keyframes brCardSettle {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
.br-animate {
  animation: brCardSettle 190ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
.br-calm .br-animate,
.br-calm .br-btn,
.br-calm .br-slider {
  animation: none !important;
  transition: none !important;
}

/* Pressed-ink field-guide stamp banner for Win / Loss endings */
.br-stamp-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  text-align: center;
}
.br-stamp {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 20px 7px;
  background: var(--br-cream);
  color: var(--br-ink);
  border: 2.5px solid var(--br-ink);
  border-radius: 5px;
  box-shadow:
    inset 0 0 0 1.5px ${rgba(PALETTE.sootIron, 0.25)},
    4px 5px 0 ${rgba(PALETTE.sootIron, 0.45)};
  transform: rotate(-1.1deg);
  max-width: 100%;
}
.br-stamp-win {
  outline: 2px dashed var(--br-moss);
  outline-offset: -6px;
}
.br-stamp-loss {
  outline: 2px dashed var(--br-brass);
  outline-offset: -6px;
  box-shadow:
    inset 0 0 0 2px var(--br-brass),
    4px 5px 0 ${rgba(PALETTE.sootIron, 0.5)};
}
.br-stamp-title {
  margin: 0;
  font-size: clamp(1.22em, 3vw, 1.62em);
  line-height: 1.1;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-weight: 700;
  color: var(--br-ink);
}
.br-stamp-loss .br-stamp-title {
  color: var(--br-ink);
}
.br-stamp-tag {
  font-size: 0.68em;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--br-moss);
}
.br-stamp-loss .br-stamp-tag {
  color: var(--br-rust);
}

.br-title-block {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}
.br-kicker {
  font-size: 0.72em;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--br-heart);
}
.br-kicker-brass {
  color: var(--br-brass);
}
.br-heading {
  font-size: 1.72em;
  line-height: 1.1;
  letter-spacing: 0.04em;
  color: var(--br-cream);
  font-weight: 700;
  margin: 0;
}
.br-sub {
  font-size: 0.92em;
  line-height: 1.35;
  color: var(--br-gravel);
  margin: 0;
  text-align: center;
}
.br-cause {
  font-size: 0.96em;
  line-height: 1.38;
  color: var(--br-cream);
  background: ${rgba(PALETTE.antiqueBrass, 0.16)};
  border: 2px solid var(--br-brass);
  border-radius: 6px;
  padding: 9px 12px;
  text-align: center;
}
.br-notice {
  font-size: 0.84em;
  line-height: 1.32;
  color: var(--br-cream);
  background: ${rgba(PALETTE.antiqueBrass, 0.18)};
  border: 2px solid var(--br-brass);
  border-radius: 6px;
  padding: 7px 12px;
  text-align: center;
  width: 100%;
}

.br-stack {
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.br-row {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  align-items: center;
  justify-content: center;
}
.br-row-between {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
}

/* Hand-inked buttons: 2.5px soot-iron borders & hard (+3, +4) offset shadow */
.br-btn {
  appearance: none;
  font-family: inherit;
  font-size: 0.95em;
  font-weight: 700;
  color: var(--br-cream);
  background: var(--br-plum-dark);
  border: 2.5px solid var(--br-ink);
  border-radius: 7px;
  min-height: 48px;
  min-width: 48px;
  padding: 9px 16px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  line-height: 1.18;
  box-shadow:
    inset 0 1px 0 ${rgba(PALETTE.fluffCream, 0.22)},
    inset 0 0 0 1px ${rgba(PALETTE.fluffCream, 0.14)},
    3px 4px 0 ${rgba(PALETTE.sootIron, 0.55)};
  transition: background-color 110ms ease, transform 75ms ease, box-shadow 75ms ease;
}
.br-btn:hover:not(:disabled) {
  background: var(--br-plum);
}
.br-btn:active:not(:disabled) {
  transform: translate(1px, 2px);
  box-shadow:
    inset 0 1px 0 ${rgba(PALETTE.fluffCream, 0.16)},
    1px 2px 0 ${rgba(PALETTE.sootIron, 0.55)};
}
.br-calm .br-btn:active:not(:disabled) {
  transform: none;
}
.br-btn:focus-visible,
.br-slider:focus-visible {
  outline: 3px solid var(--br-cream);
  outline-offset: 2px;
}
.br-card-loss .br-btn:focus-visible {
  outline-color: var(--br-brass);
}

/* Primary action buttons: olive moss with crisp parchment inner rim */
.br-btn-primary {
  background: var(--br-moss);
  color: var(--br-cream);
  border: 2.5px solid var(--br-ink);
  font-size: 1.08em;
  letter-spacing: 0.04em;
  padding: 11px 28px;
  box-shadow:
    inset 0 0 0 1.5px var(--br-cream),
    inset 0 2px 0 ${rgba(PALETTE.mossBright, 0.45)},
    4px 5px 0 ${rgba(PALETTE.sootIron, 0.65)};
}
.br-btn-primary:hover:not(:disabled) {
  background: var(--br-moss-bright);
}
.br-btn-hero {
  width: min(300px, 100%);
  min-height: 54px;
  font-size: 1.24em;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  padding: 12px 32px;
}

/* Bruised plum secondary actions */
.br-btn-plum {
  background: var(--br-plum-dark);
  color: var(--br-cream);
  border: 2.5px solid var(--br-ink);
  box-shadow:
    inset 0 0 0 1px ${rgba(PALETTE.plumLit, 0.72)},
    3px 4px 0 ${rgba(PALETTE.sootIron, 0.55)};
}
.br-btn-plum:hover:not(:disabled) {
  background: var(--br-plum);
}
.br-btn-compact {
  min-height: 48px;
  padding: 7px 14px;
  font-size: 0.88em;
  font-weight: 600;
}

/* Warning / destructive actions ONLY (antique brass trim, AT-01b) */
.br-btn-brass {
  background: var(--br-cedar);
  color: var(--br-cream);
  border: 2.5px solid var(--br-ink);
  box-shadow:
    inset 0 0 0 1.5px var(--br-brass),
    3px 4px 0 ${rgba(PALETTE.sootIron, 0.6)};
}
.br-btn-brass:hover:not(:disabled) {
  background: var(--br-brass-shade);
}

/* Quiet slate utility actions */
.br-btn-quiet {
  background: ${rgba(PALETTE.sootIron, 0.92)};
  color: var(--br-cream);
  border: 2.5px solid var(--br-ink);
  font-weight: 600;
  box-shadow:
    inset 0 0 0 1px ${rgba(PALETTE.chalkCurb, 0.55)},
    3px 4px 0 ${rgba(PALETTE.sootIron, 0.5)};
}
.br-btn-quiet:hover:not(:disabled) {
  background: var(--br-plum-dark);
  box-shadow:
    inset 0 0 0 1px var(--br-plum-lit),
    3px 4px 0 ${rgba(PALETTE.sootIron, 0.5)};
}

.br-btn-active {
  background: var(--br-moss);
  color: var(--br-cream);
  border: 2.5px solid var(--br-ink);
  box-shadow:
    inset 0 0 0 1.5px var(--br-cream),
    3px 4px 0 ${rgba(PALETTE.sootIron, 0.55)};
}
.br-btn-active:hover:not(:disabled) {
  background: var(--br-moss-bright);
}
.br-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.br-btn-icon {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  display: block;
}

/* Settings tucked cleanly into the bottom-right corner on Title */
.br-corner-settings {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 102;
  padding: 8px 14px;
  font-size: 0.88em;
}

.br-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1.5px solid ${rgba(PALETTE.fluffCream, 0.28)};
  padding-bottom: 10px;
}

/* Specimen stat badges — 2x2 grid resists wrapping at normal/large/xl */
.br-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}
.br-stats-3 {
  grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
}
.br-stat {
  background: var(--br-cream);
  color: var(--br-ink);
  border: 2px solid var(--br-ink);
  border-radius: 6px;
  padding: 8px 10px;
  text-align: center;
  box-shadow:
    inset 0 0 0 1px ${rgba(PALETTE.sootIron, 0.16)},
    2px 3px 0 ${rgba(PALETTE.sootIron, 0.45)};
  min-width: 0;
}
.br-stat-loss {
  background: ${rgba(PALETTE.fluffCream, 0.94)};
  box-shadow:
    inset 0 0 0 1.5px ${rgba(PALETTE.antiqueBrass, 0.65)},
    2px 3px 0 ${rgba(PALETTE.sootIron, 0.5)};
}
.br-stat-label {
  font-size: 0.72em;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--br-moss-dark);
  display: block;
  overflow-wrap: break-word;
}
.br-stat-value {
  font-size: 1.24em;
  font-weight: 700;
  color: var(--br-ink);
  display: block;
  margin-top: 2px;
}

.br-setting-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 7px 0;
  border-bottom: 1px dashed ${rgba(PALETTE.chalkGravel, 0.28)};
}
.br-setting-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-weight: 600;
}
.br-setting-val {
  color: var(--br-heart);
  font-weight: 700;
}
.br-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  min-height: 48px;
  background: transparent;
  cursor: pointer;
}
.br-slider::-webkit-slider-runnable-track {
  height: 10px;
  background: var(--br-moss-dark);
  border: 2px solid var(--br-ink);
  border-radius: 6px;
  box-shadow: inset 0 0 0 1px ${rgba(PALETTE.fluffCream, 0.28)};
}
.br-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 24px;
  height: 24px;
  margin-top: -9px;
  background: var(--br-cream);
  border: 2.5px solid var(--br-ink);
  border-radius: 50%;
  box-shadow: 2px 2px 0 ${rgba(PALETTE.sootIron, 0.6)};
}
.br-slider::-moz-range-track {
  height: 10px;
  background: var(--br-moss-dark);
  border: 2px solid var(--br-ink);
  border-radius: 6px;
}
.br-slider::-moz-range-thumb {
  width: 24px;
  height: 24px;
  background: var(--br-cream);
  border: 2.5px solid var(--br-ink);
  border-radius: 50%;
  box-shadow: 2px 2px 0 ${rgba(PALETTE.sootIron, 0.6)};
}

.br-seg {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.br-seg .br-btn {
  flex: 1 1 92px;
  padding: 8px 10px;
}

.br-day-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.br-day-item {
  width: 100%;
  justify-content: space-between;
  align-items: flex-start;
  text-align: left;
  padding: 9px 12px;
  gap: 8px;
}
.br-day-item-done {
  background: var(--br-moss-dark);
  color: var(--br-cream);
  box-shadow:
    inset 0 0 0 1.5px var(--br-moss-bright),
    3px 4px 0 ${rgba(PALETTE.sootIron, 0.55)};
}
.br-day-item-done:hover:not(:disabled) {
  background: var(--br-moss);
}
.br-day-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  text-align: left;
  min-width: 0;
}
.br-day-sub {
  font-size: 0.78em;
  font-weight: 400;
  color: var(--br-gravel);
  font-style: italic;
}
.br-day-stat {
  font-size: 0.72em;
  font-weight: 400;
  color: var(--br-heart);
}
.br-badge {
  font-size: 0.68em;
  font-weight: 700;
  letter-spacing: 0.08em;
  padding: 4px 8px;
  border-radius: 4px;
  border: 2px solid var(--br-ink);
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.br-badge-done {
  background: var(--br-moss-bright);
  color: var(--br-cream);
}
.br-badge-open {
  background: var(--br-cream);
  color: var(--br-moss-dark);
}
.br-badge-locked {
  background: var(--br-cedar);
  border-style: dashed;
  border-color: var(--br-brass);
  color: var(--br-cream);
}

.br-card-xl {
  width: min(760px, calc(100vw - 28px));
}
.br-story-line {
  font-size: 0.84em;
  font-style: italic;
  line-height: 1.3;
  color: var(--br-heart);
  text-align: center;
  margin: 0;
}
.br-story-plaque {
  background: ${rgba(PALETTE.paperWarm, 0.96)};
  color: var(--br-ink);
  border: 2px solid var(--br-ink);
  border-radius: 6px;
  padding: 8px 14px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 3px;
  box-shadow:
    inset 0 0 0 1px ${rgba(PALETTE.oliveMoss, 0.45)},
    2px 3px 0 ${rgba(PALETTE.sootIron, 0.42)};
}
.br-story-plaque-quote {
  font-size: 0.96em;
  font-style: italic;
  font-weight: 700;
  color: var(--br-ink);
  margin: 0;
}
.br-story-plaque-attr {
  font-size: 0.72em;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--br-moss-dark);
  margin: 0;
}
.br-turf-pill {
  font-size: 0.78em;
  font-weight: 700;
  color: var(--br-cream);
  background: ${rgba(PALETTE.oliveMoss, 0.78)};
  border: 1.5px solid var(--br-cream);
  border-radius: 999px;
  padding: 3px 11px;
  letter-spacing: 0.03em;
}
.br-confirm-box {
  width: 100%;
  background: ${rgba(PALETTE.cedarDark, 0.92)};
  border: 2px solid var(--br-brass);
  border-radius: 7px;
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  text-align: center;
}
.br-confirm-text {
  font-size: 0.84em;
  color: var(--br-cream);
  margin: 0;
}
.br-trait-section {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.br-trait-heading {
  font-size: 0.76em;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--br-heart);
  text-align: center;
  margin: 0;
}
.br-trait-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.br-trait-card {
  width: 100%;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  text-align: left;
  padding: 10px 12px;
  gap: 5px;
  background: var(--br-cream);
  color: var(--br-ink);
  border: 2.5px solid var(--br-ink);
  border-radius: 8px;
  box-shadow: 3px 4px 0 ${rgba(PALETTE.sootIron, 0.55)};
}
.br-trait-card:hover:not(:disabled) {
  background: var(--br-paper);
}
.br-trait-card-picked {
  background: var(--br-paper);
  border-color: var(--br-moss-bright);
  box-shadow:
    inset 0 0 0 2px var(--br-moss),
    3px 4px 0 ${rgba(PALETTE.sootIron, 0.6)};
}
.br-trait-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.br-trait-title {
  font-size: 0.96em;
  font-weight: 700;
  color: var(--br-ink);
}
.br-trait-gain {
  font-size: 0.8em;
  font-weight: 700;
  color: var(--br-moss-dark);
  line-height: 1.25;
}
.br-trait-cost {
  font-size: 0.78em;
  font-weight: 600;
  color: var(--br-rust);
  line-height: 1.25;
}
.br-assist-box {
  display: flex;
  flex-direction: column;
  gap: 5px;
  background: ${rgba(PALETTE.mossDark, 0.55)};
  border: 1.5px dashed var(--br-cream);
  border-radius: 7px;
  padding: 8px 10px;
}
.br-assist-note {
  font-size: 0.74em;
  color: var(--br-gravel);
  text-align: center;
  margin: 0;
}

/* Non-blocking bottom-left Day briefing badge during opening seconds of play */
.br-story-badge {
  position: fixed;
  left: 16px;
  bottom: 14px;
  max-width: min(560px, 55vw);
  z-index: 90;
  pointer-events: none;
  background: ${rgba(PALETTE.sootIron, 0.9)};
  color: var(--br-cream);
  border: 2px solid var(--br-ink);
  border-radius: 7px;
  padding: 7px 12px;
  box-shadow:
    inset 0 0 0 1px ${rgba(PALETTE.fluffCream, 0.5)},
    3px 4px 0 ${rgba(PALETTE.sootIron, 0.45)};
  font-family: Georgia, "Times New Roman", serif;
  font-size: calc(13px * var(--br-scale, 1));
  line-height: 1.28;
}
.br-story-badge.br-hidden {
  display: none;
}
.br-story-badge-head {
  font-size: 0.72em;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--br-heart);
  display: block;
}
.br-story-badge-line {
  font-style: italic;
  color: var(--br-cream);
}

.br-key-table {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}
.br-key-row {
  display: grid;
  grid-template-columns: minmax(82px, 102px) 1fr;
  gap: 7px;
  align-items: center;
  padding: 4px 6px;
  background: ${rgba(PALETTE.oliveMoss, 0.24)};
  border: 1px solid ${rgba(PALETTE.fluffCream, 0.16)};
  border-radius: 6px;
}
.br-key-cap {
  font-weight: 700;
  font-size: 0.76em;
  text-align: center;
  color: var(--br-ink);
  background: var(--br-cream);
  border: 2px solid var(--br-ink);
  border-radius: 5px;
  padding: 3px 5px;
  box-shadow: 2px 2px 0 ${rgba(PALETTE.sootIron, 0.45)};
}
.br-key-desc {
  font-size: 0.8em;
  font-weight: 700;
  color: var(--br-cream);
  line-height: 1.18;
}
.br-key-note {
  display: block;
  font-size: 0.84em;
  font-weight: 400;
  color: var(--br-gravel);
}

.br-meta-line {
  font-size: 0.8em;
  color: var(--br-gravel);
  text-align: center;
  margin: 0;
}

/* Keep Title dock clear of bottom-right Settings button on narrow/square/short screens */
@media (max-width: 900px) {
  .br-title-stage {
    padding-bottom: 66px;
  }
  .br-title-masthead {
    margin-top: clamp(6px, 4dvh, 48px);
  }
}
@media (max-width: 680px) {
  .br-day-list,
  .br-trait-grid,
  .br-key-table {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 520px) {
  .br-card {
    padding: 20px 18px;
  }
  .br-corner {
    width: 34px;
    height: 34px;
  }
  .br-corner-sm {
    width: 26px;
    height: 26px;
  }
  .br-title-masthead {
    padding: 10px 24px;
  }
  .br-title-dock {
    padding: 10px 14px;
  }
  .br-key-row {
    grid-template-columns: 1fr;
    gap: 5px;
  }
  .br-corner-settings {
    right: 12px;
    bottom: 12px;
  }
  .br-story-badge {
    max-width: calc(100vw - 24px);
    left: 12px;
    bottom: 12px;
  }
}
@media (max-height: 580px) {
  .br-title-stage {
    padding-bottom: 60px;
  }
}
`;

export class MenuOverlay {
  private readonly root: HTMLDivElement;
  private readonly storyBadge: HTMLDivElement;
  private readonly callbacks: MenuCallbacks;
  private lastScreen: ScreenMode | null = null;
  private lastRenderedKey = "";
  private lastNotice = "";
  private lastBadgeLevel = -1;
  private dayLockMessage = "";
  private confirmNewCampaign = false;
  private activeTraitPromptDay: number | null = null;
  private storyBadgeTimer: number | null = null;
  private guardFreshKey = false;
  private restoreFocusId: string | null = null;

  constructor(parent: HTMLElement, callbacks: MenuCallbacks) {
    this.callbacks = callbacks;
    this.injectStyles();

    this.storyBadge = document.createElement("div");
    this.storyBadge.className = "br-story-badge br-hidden";
    this.storyBadge.setAttribute("aria-live", "polite");
    parent.appendChild(this.storyBadge);

    this.root = document.createElement("div");
    this.root.className = "br-overlay br-hidden";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    parent.appendChild(this.root);
    this.sync();
  }

  resetStoryBadge(): void {
    this.clearStoryBadge();
    this.lastBadgeLevel = -1;
  }

  private clearStoryBadge(): void {
    if (this.storyBadgeTimer !== null) {
      window.clearTimeout(this.storyBadgeTimer);
      this.storyBadgeTimer = null;
    }
    this.storyBadge.classList.add("br-hidden");
    this.storyBadge.replaceChildren();
  }

  private showStoryBadge(s: GameState, scale: number): void {
    this.clearStoryBadge();
    this.lastBadgeLevel = s.level;
    if (!s.introLine || s.level < 1 || s.level > MAX_CAMPAIGN_DAY) return;
    this.storyBadge.style.setProperty("--br-scale", String(scale));
    const head = this.makeEl("span", "br-story-badge-head", s.boxName);
    const line = this.makeEl("span", "br-story-badge-line", `Mother Dandelion: "${s.introLine}"`);
    this.storyBadge.append(head, line);
    this.storyBadge.classList.remove("br-hidden");
    this.storyBadgeTimer = window.setTimeout(() => {
      this.clearStoryBadge();
    }, 4800);
  }

  private injectStyles(): void {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLES;
    document.head.appendChild(style);
  }

  requestRestoreFocus(id: string | null): void {
    this.restoreFocusId = id;
  }

  armFreshKeyGuard(): void {
    this.guardFreshKey = true;
  }

  releaseFreshKeyGuard(): void {
    this.guardFreshKey = false;
  }

  blurActive(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  }

  sync(): void {
    const flow = this.callbacks.getFlow();
    const settings = this.callbacks.getSettings();
    const save = this.callbacks.getSave();
    const s = this.callbacks.getGameState();
    const scale = getTextSizeMultiplier(settings.textSize);
    this.root.style.setProperty("--br-scale", String(scale));
    this.root.classList.toggle("br-calm", settings.reducedMotion);

    if (flow.screen === "play") {
      const enteringPlay = this.lastScreen !== "play";
      if (enteringPlay) {
        this.lastScreen = "play";
        this.lastRenderedKey = "play";
        this.lastNotice = "";
        this.dayLockMessage = "";
        this.confirmNewCampaign = false;
        this.activeTraitPromptDay = null;
        this.root.classList.add("br-hidden");
        this.root.classList.remove("br-scrim-title", "br-scrim-dim");
        this.root.replaceChildren();
        this.blurActive();
      }
      if (enteringPlay || this.lastBadgeLevel !== s.level) {
        if (s.time < 2.5) {
          this.showStoryBadge(s, scale);
        } else {
          this.clearStoryBadge();
          this.lastBadgeLevel = s.level;
        }
      }
      return;
    }

    this.clearStoryBadge();
    this.lastBadgeLevel = -1;
    const screenChanged = this.lastScreen !== flow.screen;
    if (screenChanged) {
      if (flow.screen !== "title") {
        this.confirmNewCampaign = false;
      }
      if (flow.screen === "win") {
        this.activeTraitPromptDay = shouldPromptTraitChoice(save, s.level) ? s.level : null;
      } else {
        this.activeTraitPromptDay = null;
      }
    }

    const notice = this.callbacks.getNotice() ?? "";
    const stateKey = [
      flow.screen,
      settings.masterVolume,
      settings.musicVolume,
      settings.sfxVolume,
      settings.textSize,
      settings.reducedMotion,
      settings.difficulty,
      save.highestUnlockedDay,
      save.completedDays.join(","),
      save.claimedTurfCount,
      save.chosenTraits.join(","),
      save.assistActive,
      save.consecutiveLossesByDay[String(s.level)] ?? 0,
      this.confirmNewCampaign,
      this.activeTraitPromptDay ?? "",
      notice,
      this.dayLockMessage,
      flow.screen === "pause" || flow.screen === "win" || flow.screen === "loss"
        ? `${s.level}|${s.roots}|${Math.floor(s.sap)}|${s.defeatedEnemies}|${s.totalEnemies}|${s.closeCallYanks}|${s.stakesYanked}|${s.runnersSprouted}|${s.turfUnlocked}|${s.turfSlowKills}|${s.killedBy ?? ""}|${s.time.toFixed(1)}`
        : "",
    ].join("::");

    if (stateKey === this.lastRenderedKey && !screenChanged) {
      return;
    }

    // Patch Settings controls in place so dragging volume sliders preserves pointer capture.
    if (
      !screenChanged &&
      flow.screen === "settings" &&
      this.lastScreen === "settings" &&
      notice === this.lastNotice &&
      this.patchSettingsInPlace(settings)
    ) {
      this.lastRenderedKey = stateKey;
      return;
    }

    const activeId = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.brId : undefined;
    this.lastScreen = flow.screen;
    this.lastRenderedKey = stateKey;
    this.lastNotice = notice;

    this.root.classList.remove("br-hidden", "br-scrim-title", "br-scrim-dim");
    this.root.classList.add(flow.screen === "title" ? "br-scrim-title" : "br-scrim-dim");
    this.root.setAttribute("aria-label", this.screenLabel(flow.screen));
    this.root.replaceChildren();

    let defaultFocusId: string | null = null;
    if (flow.screen === "title") {
      defaultFocusId = this.renderTitle(settings, save, notice, screenChanged);
    } else if (flow.screen === "menu") {
      defaultFocusId = this.renderMainMenu(save, screenChanged);
    } else if (flow.screen === "day-select") {
      defaultFocusId = this.renderDaySelect(save, screenChanged);
    } else if (flow.screen === "how-to-play") {
      defaultFocusId = this.renderHowToPlay(screenChanged);
    } else if (flow.screen === "pause") {
      defaultFocusId = this.renderPause(s, save, screenChanged);
    } else if (flow.screen === "settings") {
      defaultFocusId = this.renderSettings(settings, notice, screenChanged);
    } else if (flow.screen === "win") {
      defaultFocusId = this.renderWin(s, save, screenChanged);
    } else if (flow.screen === "loss") {
      defaultFocusId = this.renderLoss(s, save, screenChanged);
    }

    const targetId = screenChanged ? (this.restoreFocusId ?? defaultFocusId) : (activeId ?? defaultFocusId);
    if (screenChanged) this.restoreFocusId = null;
    if (targetId) {
      const target = this.root.querySelector<HTMLElement>(`[data-br-id="${targetId}"]`);
      target?.focus();
    }
  }

  handleKeyDown(e: KeyboardEvent): boolean {
    const flow = this.callbacks.getFlow();
    if (flow.screen === "play") return false;

    const code = e.code;
    const isNavKey =
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "Enter" ||
      code === "Space" ||
      code === "Escape" ||
      code === "KeyP" ||
      code === "KeyR" ||
      code === "KeyW" ||
      code === "KeyS" ||
      code === "KeyA" ||
      code === "KeyD";

    // Block game keys behind menus so pressing 1/2/3/4/U/E/Shift/Space never acts underneath (U08).
    if (
      code === "Digit1" ||
      code === "Digit2" ||
      code === "Digit3" ||
      code === "Digit4" ||
      code === "KeyU" ||
      code === "KeyE" ||
      code === "KeyX" ||
      code === "KeyT" ||
      code === "KeyK" ||
      code === "ShiftLeft" ||
      code === "ShiftRight" ||
      code === "KeyF"
    ) {
      e.preventDefault();
      return true;
    }

    if (!isNavKey) return true;
    e.preventDefault();

    if (e.repeat) return true;

    if (code === "Escape" || code === "KeyP") {
      if (flow.screen === "pause") {
        this.callbacks.onResume();
        return true;
      }
      if (
        flow.screen === "settings" ||
        flow.screen === "how-to-play" ||
        flow.screen === "day-select" ||
        flow.screen === "menu"
      ) {
        this.callbacks.onCloseTop();
        return true;
      }
      return true;
    }

    if (code === "KeyR" && (flow.screen === "win" || flow.screen === "loss")) {
      if (this.guardFreshKey) return true;
      this.callbacks.onRestartDay();
      return true;
    }

    if (code === "Space" && flow.screen === "title") {
      if (this.guardFreshKey) return true;
      const activeBtn = document.activeElement;
      if (activeBtn && this.root.contains(activeBtn) && activeBtn instanceof HTMLButtonElement && !activeBtn.disabled) {
        activeBtn.click();
        return true;
      }
      if (this.confirmNewCampaign) return true;
      this.callbacks.onStartPlay(getContinueDay(this.callbacks.getSave()));
      return true;
    }

    const focusables = this.getFocusableControls();
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const currentIndex = active ? focusables.indexOf(active) : -1;

    if (code === "ArrowDown" || code === "KeyS") {
      const nextIdx = currentIndex < 0 ? 0 : (currentIndex + 1) % focusables.length;
      focusables[nextIdx]?.focus();
      return true;
    }
    if (code === "ArrowUp" || code === "KeyW") {
      const nextIdx = currentIndex < 0 ? focusables.length - 1 : (currentIndex - 1 + focusables.length) % focusables.length;
      focusables[nextIdx]?.focus();
      return true;
    }
    if (code === "ArrowLeft" || code === "KeyA" || code === "ArrowRight" || code === "KeyD") {
      if (active instanceof HTMLInputElement && active.type === "range") {
        const delta = code === "ArrowRight" || code === "KeyD" ? 5 : -5;
        const nextVal = Math.max(0, Math.min(100, Number(active.value) + delta));
        active.value = String(nextVal);
        active.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
      const delta = code === "ArrowRight" || code === "KeyD" ? 1 : -1;
      const nextIdx = currentIndex < 0 ? 0 : (currentIndex + delta + focusables.length) % focusables.length;
      focusables[nextIdx]?.focus();
      return true;
    }

    if (code === "Enter") {
      if (this.guardFreshKey) return true;
      if (active && this.root.contains(active) && active instanceof HTMLButtonElement && !active.disabled) {
        active.click();
        return true;
      }
      if (flow.screen === "title") {
        if (!this.confirmNewCampaign) {
          this.callbacks.onStartPlay(getContinueDay(this.callbacks.getSave()));
        }
      } else if (flow.screen === "pause") {
        this.callbacks.onResume();
      } else if (flow.screen === "win") {
        const s = this.callbacks.getGameState();
        const needsTrait = this.activeTraitPromptDay === s.level && !getChosenTraitForDay(this.callbacks.getSave(), s.level);
        if (!needsTrait) {
          const nextLevel = s.level < MAX_CAMPAIGN_DAY ? s.level + 1 : s.level;
          if (s.level < MAX_CAMPAIGN_DAY) this.callbacks.onStartPlay(nextLevel);
          else this.callbacks.onRestartDay();
        }
      } else if (flow.screen === "loss") {
        this.callbacks.onRestartDay();
      }
      return true;
    }

    if (code === "Space") {
      // Never allow Space held at win/loss to accidentally dismiss the end screen (U54, U55).
      if (this.guardFreshKey || flow.screen === "win" || flow.screen === "loss") return true;
      if (active && this.root.contains(active) && active instanceof HTMLButtonElement && !active.disabled) {
        active.click();
      }
      return true;
    }

    return true;
  }

  destroy(): void {
    this.clearStoryBadge();
    this.root.remove();
  }

  private getFocusableControls(): HTMLElement[] {
    return Array.from(
      this.root.querySelectorAll<HTMLElement>("button:not(:disabled), input[type='range']:not(:disabled)"),
    );
  }

  private screenLabel(screen: ScreenMode): string {
    switch (screen) {
      case "title":
        return "Briar Revolt title screen";
      case "menu":
        return "Main menu";
      case "day-select":
        return "Choose day";
      case "how-to-play":
        return "How to play";
      case "pause":
        return "Game paused";
      case "settings":
        return "Settings";
      case "win":
        return "Wild patch reclaimed";
      case "loss":
        return "Patch trimmed";
      default:
        return "Briar Revolt";
    }
  }

  private svgEl<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string>,
  ): SVGElementTagNameMap[K] {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, v);
    }
    return el;
  }

  /**
   * Shared 01.08 motif: hand-inked briar-vine curl, curved thorns, notched moss leaf,
   * and radiating dandelion-tuft seed bloom framing every panel corner.
   * Uses strictly cream/heart/moss on friendly screens; antique brass ONLY on loss.
   */
  private makeCornerOrnament(position: "tl" | "tr" | "bl" | "br", tone: MotifTone, small = false): SVGSVGElement {
    const isLoss = tone === "loss";
    const vineStroke = isLoss ? PALETTE.antiqueBrass : PALETTE.mossBright;
    const leafFill = isLoss ? PALETTE.brassShade : PALETTE.oliveMoss;
    const fluffFill = PALETTE.fluffCream;
    const heartFill = isLoss ? PALETTE.antiqueBrass : PALETTE.dandelionHeart;
    const ink = PALETTE.sootIron;

    const svg = this.svgEl("svg", {
      viewBox: "0 0 64 64",
      fill: "none",
      "aria-hidden": "true",
      class: `br-corner br-corner-${position}${small ? " br-corner-sm" : ""}`,
    });

    // Winding briar stem along upper & left borders
    svg.append(
      this.svgEl("path", {
        d: "M10 56 C9 38, 12 22, 22 14 C31 7, 45 9, 57 10",
        stroke: ink,
        "stroke-width": "5",
        "stroke-linecap": "round",
      }),
      this.svgEl("path", {
        d: "M10 56 C9 38, 12 22, 22 14 C31 7, 45 9, 57 10",
        stroke: vineStroke,
        "stroke-width": "2.2",
        "stroke-linecap": "round",
      }),
    );

    // Subtle curled briar thorns
    svg.append(
      this.svgEl("path", {
        d: "M10 42 L4 39 L10 36 Z M38 9 L41 3 L44 9 Z M14 27 L8 24 L15 21 Z",
        fill: ink,
      }),
    );

    // Notched olive leaf tucked off the vine
    svg.append(
      this.svgEl("path", {
        d: "M24 14 C27 6, 36 5, 42 12 C35 16, 28 17, 24 14 Z",
        fill: leafFill,
        stroke: ink,
        "stroke-width": "1.6",
        "stroke-linejoin": "round",
      }),
      this.svgEl("path", {
        d: "M12 31 C5 33, 4 42, 10 47 C15 41, 15 35, 12 31 Z",
        fill: leafFill,
        stroke: ink,
        "stroke-width": "1.6",
        "stroke-linejoin": "round",
      }),
    );

    // Radiating dandelion-tuft bloom anchored at the corner knuckle
    const tuftCenter = { x: 16, y: 16 };
    const rays: Array<[number, number]> = [
      [16, 4],
      [25, 6],
      [28, 15],
      [24, 24],
      [15, 28],
      [6, 25],
      [4, 16],
      [7, 7],
    ];
    for (const [rx, ry] of rays) {
      svg.append(
        this.svgEl("line", {
          x1: String(tuftCenter.x),
          y1: String(tuftCenter.y),
          x2: String(rx),
          y2: String(ry),
          stroke: ink,
          "stroke-width": "1.2",
          "stroke-linecap": "round",
        }),
        this.svgEl("circle", {
          cx: String(rx),
          cy: String(ry),
          r: "1.9",
          fill: fluffFill,
          stroke: ink,
          "stroke-width": "0.9",
        }),
      );
    }
    svg.append(
      this.svgEl("circle", {
        cx: String(tuftCenter.x),
        cy: String(tuftCenter.y),
        r: "4.6",
        fill: heartFill,
        stroke: ink,
        "stroke-width": "1.6",
      }),
    );
    return svg;
  }

  private attachCorners(el: HTMLElement, tone: MotifTone, small = false): void {
    el.append(
      this.makeCornerOrnament("tl", tone, small),
      this.makeCornerOrnament("tr", tone, small),
      this.makeCornerOrnament("bl", tone, small),
      this.makeCornerOrnament("br", tone, small),
    );
  }

  /** Horizontal pressed-ink briar & dandelion-tuft emblem for Title masthead and End stamps. */
  private makeBotanicalCrest(tone: MotifTone): SVGSVGElement {
    const isLoss = tone === "loss";
    const ink = PALETTE.sootIron;
    const stem = isLoss ? PALETTE.antiqueBrass : PALETTE.oliveMoss;
    const leaf = isLoss ? PALETTE.brassShade : PALETTE.mossBright;
    const heart = isLoss ? PALETTE.antiqueBrass : PALETTE.dandelionHeart;
    const fluff = PALETTE.fluffCream;

    const svg = this.svgEl("svg", {
      viewBox: "0 0 220 28",
      fill: "none",
      "aria-hidden": "true",
      class: "br-crest",
    });

    // Twin symmetrical briar vines (snipped gap on Loss!)
    const leftPath = isLoss ? "M10 15 C34 15, 58 8, 86 14" : "M10 15 C38 15, 64 7, 94 14";
    const rightPath = isLoss ? "M210 15 C186 15, 162 8, 134 14" : "M210 15 C182 15, 156 7, 126 14";
    for (const d of [leftPath, rightPath]) {
      svg.append(
        this.svgEl("path", { d, stroke: ink, "stroke-width": "3.6", "stroke-linecap": "round" }),
        this.svgEl("path", { d, stroke: stem, "stroke-width": "1.6", "stroke-linecap": "round" }),
      );
    }

    // Leaves flanking the center seal
    svg.append(
      this.svgEl("path", {
        d: "M58 12 C64 4, 74 5, 76 11 C70 14, 62 15, 58 12 Z",
        fill: leaf,
        stroke: ink,
        "stroke-width": "1.3",
      }),
      this.svgEl("path", {
        d: "M162 12 C156 4, 146 5, 144 11 C150 14, 158 15, 162 12 Z",
        fill: leaf,
        stroke: ink,
        "stroke-width": "1.3",
      }),
    );

    // Center dandelion tuft (or trimmed shear notch on Loss)
    if (isLoss) {
      svg.append(
        this.svgEl("path", {
          d: "M100 6 L120 22 M120 6 L100 22",
          stroke: PALETTE.alertRust,
          "stroke-width": "2.4",
          "stroke-linecap": "round",
        }),
        this.svgEl("circle", {
          cx: "110",
          cy: "14",
          r: "4.5",
          fill: heart,
          stroke: ink,
          "stroke-width": "1.8",
        }),
      );
    } else {
      const rays: Array<[number, number]> = [
        [110, 3],
        [118, 6],
        [122, 14],
        [118, 22],
        [110, 25],
        [102, 22],
        [98, 14],
        [102, 6],
      ];
      for (const [rx, ry] of rays) {
        svg.append(
          this.svgEl("line", {
            x1: "110",
            y1: "14",
            x2: String(rx),
            y2: String(ry),
            stroke: ink,
            "stroke-width": "1.2",
            "stroke-linecap": "round",
          }),
          this.svgEl("circle", {
            cx: String(rx),
            cy: String(ry),
            r: "1.9",
            fill: fluff,
            stroke: ink,
            "stroke-width": "0.9",
          }),
        );
      }
      svg.append(
        this.svgEl("circle", {
          cx: "110",
          cy: "14",
          r: "4.8",
          fill: heart,
          stroke: ink,
          "stroke-width": "1.6",
        }),
      );
    }
    return svg;
  }

  private makePlayIcon(): SVGSVGElement {
    const svg = this.svgEl("svg", {
      viewBox: "0 0 18 18",
      fill: "none",
      "aria-hidden": "true",
      class: "br-btn-icon",
    });
    svg.append(
      this.svgEl("path", {
        d: "M4 2.5 L15.5 9 L4 15.5 Z",
        fill: PALETTE.fluffCream,
        stroke: PALETTE.sootIron,
        "stroke-width": "1.8",
        "stroke-linejoin": "round",
      }),
    );
    return svg;
  }

  private makeGearIcon(): SVGSVGElement {
    const svg = this.svgEl("svg", {
      viewBox: "0 0 20 20",
      fill: "none",
      "aria-hidden": "true",
      class: "br-btn-icon",
    });
    svg.append(
      this.svgEl("circle", {
        cx: "10",
        cy: "10",
        r: "6",
        stroke: PALETTE.fluffCream,
        "stroke-width": "2",
        "stroke-dasharray": "3 2",
      }),
      this.svgEl("circle", {
        cx: "10",
        cy: "10",
        r: "2.4",
        fill: PALETTE.fluffCream,
      }),
    );
    return svg;
  }

  private makeStatusIcon(status: DayStatus): SVGSVGElement {
    const svg = this.svgEl("svg", {
      viewBox: "0 0 14 14",
      fill: "none",
      "aria-hidden": "true",
      width: "12",
      height: "12",
    });
    if (status === "DONE") {
      svg.append(
        this.svgEl("path", {
          d: "M2.5 7.4 L5.7 10.6 L11.5 3.6",
          stroke: PALETTE.fluffCream,
          "stroke-width": "2.2",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }),
      );
    } else if (status === "OPEN") {
      svg.append(
        this.svgEl("path", {
          d: "M2 10 C3 5, 8 2, 12 3 C11 8, 7 11, 2 10 Z",
          fill: PALETTE.oliveMoss,
          stroke: PALETTE.sootIron,
          "stroke-width": "1.3",
        }),
      );
    } else {
      svg.append(
        this.svgEl("path", {
          d: "M4.5 6 V4.2 A2.5 2.5 0 0 1 9.5 4.2 V6",
          stroke: PALETTE.antiqueBrass,
          "stroke-width": "1.5",
          "stroke-linecap": "round",
        }),
        this.svgEl("rect", {
          x: "2.5",
          y: "6",
          width: "9",
          height: "6",
          rx: "1.2",
          fill: PALETTE.antiqueBrass,
          stroke: PALETTE.sootIron,
          "stroke-width": "1.1",
        }),
      );
    }
    return svg;
  }

  private makeEl<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string,
  ): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  private makeCard(size: "normal" | "wide" | "xl" = "normal", tone: MotifTone = "botanical", animate = false): HTMLDivElement {
    const classes = ["br-card"];
    if (size === "wide") classes.push("br-card-wide");
    if (size === "xl") classes.push("br-card-xl");
    if (tone === "win") classes.push("br-card-win");
    if (tone === "loss") classes.push("br-card-loss");
    if (animate) classes.push("br-animate");
    const card = this.makeEl("div", classes.join(" "));
    this.attachCorners(card, tone);
    return card;
  }

  private makeButton(
    id: string,
    label: string,
    className: string,
    onClick: () => void,
    disabled = false,
  ): HTMLButtonElement {
    const btn = this.makeEl("button", `br-btn ${className}`, label);
    btn.type = "button";
    btn.dataset.brId = id;
    btn.disabled = disabled;
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiClick?.();
      onClick();
    });
    return btn;
  }

  private makeHeader(title: string, onBack: () => void): HTMLDivElement {
    const head = this.makeEl("div", "br-header");
    const h = this.makeEl("h2", "br-heading", title);
    const back = this.makeButton("back", "Back", "br-btn-plum", onBack);
    head.append(h, back);
    return head;
  }

  private renderTitle(settings: GameSettings, save: CampaignSave, notice: string, animate: boolean): string {
    const stage = this.makeEl("div", "br-title-stage");
    const hasProgress = save.completedDays.length > 0;
    const continueDay = getContinueDay(save);
    const continueBox = getBox(continueDay);

    // Upper-center botanical field-guide masthead lets the living sill box breathe below
    const masthead = this.makeEl("header", `br-title-masthead${animate ? " br-animate" : ""}`);
    this.attachCorners(masthead, "botanical", true);
    masthead.append(
      this.makeBotanicalCrest("botanical"),
      this.makeEl("h1", "br-title-wordmark", "BRIAR REVOLT"),
      this.makeEl("p", "br-title-sub", "Defend the wild patch from the tidy gardener's shears"),
    );

    // Compact bottom-center action dock with one unmistakable primary CTA
    const dock = this.makeEl("div", `br-title-dock${animate ? " br-animate" : ""}`);
    this.attachCorners(dock, "botanical", true);

    const playLabel = hasProgress ? `CONTINUE (Day ${continueDay})` : "PLAY";
    const playBtn = this.makeButton("title-play", "", "br-btn-primary br-btn-hero", () =>
      this.callbacks.onStartPlay(continueDay),
    );
    playBtn.append(this.makePlayIcon(), document.createTextNode(playLabel));
    dock.append(playBtn);

    if (hasProgress) {
      const sapBonus = getCarriedTurfSapBonus(save.claimedTurfCount);
      dock.append(
        this.makeEl(
          "span",
          "br-turf-pill",
          `Claimed turf: ${save.claimedTurfCount}/${MAX_CARRIED_TURF} (+${sapBonus.toFixed(2)} sap/s)`,
        ),
      );
    }

    if (continueBox.introLine) {
      dock.append(
        this.makeEl("p", "br-story-line", `Mother Dandelion: "${continueBox.introLine}"`),
      );
    }

    const diffLabel = `Difficulty: ${getDifficultyLabel(settings.difficulty)}`;
    const isMuted = settings.masterVolume === 0;
    const muteLabel = isMuted ? "Muted" : "Sound: On";
    const subRow = this.makeEl("div", "br-title-dock-row");
    const daysBtn = this.makeButton("title-days", "Days", "br-btn-plum br-btn-compact", () =>
      this.callbacks.onOpenScreen("day-select", "title-days"),
    );
    const howBtn = this.makeButton("title-how", "How to Play", "br-btn-plum br-btn-compact", () =>
      this.callbacks.onOpenScreen("how-to-play", "title-how"),
    );
    const diffBtn = this.makeButton("title-diff", diffLabel, "br-btn-quiet br-btn-compact", () =>
      this.callbacks.onCycleDifficulty(),
    );
    diffBtn.setAttribute("aria-label", `${diffLabel}. Click or press Enter to switch.`);
    const muteBtn = this.makeButton(
      "title-mute",
      muteLabel,
      isMuted ? "br-btn-quiet br-btn-compact" : "br-btn-plum br-btn-compact",
      () => {
        if (this.callbacks.onToggleMute) {
          this.callbacks.onToggleMute();
        } else {
          this.callbacks.onUpdateSettings({ masterVolume: isMuted ? 80 : 0 });
        }
      },
    );
    muteBtn.setAttribute("aria-pressed", String(isMuted));
    muteBtn.setAttribute("aria-label", isMuted ? "Sound muted. Click or press Enter to unmute." : "Sound on. Click or press Enter to mute.");
    subRow.append(daysBtn, howBtn, diffBtn, muteBtn);

    if (hasProgress) {
      const newBtn = this.makeButton("title-new", "New Campaign", "br-btn-brass br-btn-compact", () => {
        this.confirmNewCampaign = true;
        this.sync();
      });
      subRow.append(newBtn);
    }

    dock.append(subRow);

    let defaultFocus = "title-play";
    if (this.confirmNewCampaign && hasProgress) {
      defaultFocus = "title-new-cancel";
      const confirmBox = this.makeEl("div", "br-confirm-box");
      confirmBox.append(
        this.makeEl(
          "p",
          "br-confirm-text",
          "Reset all saved days, turf, and root traits to Day 1? Settings stay untouched.",
        ),
      );
      const cRow = this.makeEl("div", "br-row");
      cRow.append(
        this.makeButton("title-new-cancel", "Keep Save", "br-btn-plum br-btn-compact", () => {
          this.confirmNewCampaign = false;
          this.sync();
        }),
        this.makeButton("title-new-confirm", "Erase & Start Day 1", "br-btn-brass br-btn-compact", () => {
          this.confirmNewCampaign = false;
          this.callbacks.onNewCampaign();
        }),
      );
      confirmBox.append(cRow);
      dock.append(confirmBox);
    }

    if (notice) {
      dock.append(this.makeEl("div", "br-notice", notice));
    }

    stage.append(masthead, dock);

    const cornerBtn = this.makeButton("title-settings", "", "br-btn-plum br-corner-settings", () =>
      this.callbacks.onOpenScreen("settings", "title-settings"),
    );
    cornerBtn.setAttribute("aria-label", "Settings");
    cornerBtn.append(this.makeGearIcon(), document.createTextNode("Settings"));

    this.root.append(stage, cornerBtn);
    return defaultFocus;
  }

  private renderMainMenu(save: CampaignSave, animate: boolean): string {
    const continueDay = getContinueDay(save);
    const hasProgress = save.completedDays.length > 0;
    const card = this.makeCard("normal", "botanical", animate);
    card.append(this.makeHeader("Field Guide", () => this.callbacks.onCloseTop()));
    const stack = this.makeEl("div", "br-stack");
    stack.append(
      this.makeButton(
        "menu-play",
        hasProgress ? `Continue (Day ${continueDay})` : "Play Day 1",
        "br-btn-primary",
        () => this.callbacks.onStartPlay(continueDay),
      ),
      this.makeButton("menu-days", "Choose Day", "br-btn-plum", () =>
        this.callbacks.onOpenScreen("day-select", "menu-days"),
      ),
      this.makeButton("menu-how", "How to Play", "br-btn-plum", () =>
        this.callbacks.onOpenScreen("how-to-play", "menu-how"),
      ),
      this.makeButton("menu-settings", "Settings", "br-btn-plum", () =>
        this.callbacks.onOpenScreen("settings", "menu-settings"),
      ),
      this.makeButton("menu-title", "Title", "br-btn-quiet", () => this.callbacks.onGoTitle()),
    );
    card.append(stack);
    this.root.append(card);
    return "menu-play";
  }

  private renderDaySelect(save: CampaignSave, animate: boolean): string {
    const card = this.makeCard("xl", "botanical", animate);
    card.append(this.makeHeader("Choose Day", () => this.callbacks.onCloseTop()));
    const list = this.makeEl("div", "br-day-list");
    for (const day of buildDayEntries(save)) {
      const btnClass =
        day.status === "DONE"
          ? "br-day-item br-day-item-done"
          : day.status === "OPEN"
            ? "br-day-item br-btn-primary"
            : "br-day-item br-btn-quiet";
      const btn = this.makeButton(`day-${day.level}`, "", btnClass, () => {
        if (day.playable) {
          this.dayLockMessage = "";
          this.callbacks.onStartPlay(day.level);
        } else {
          this.dayLockMessage = `${day.name}: ${day.unlockCondition}.`;
          this.sync();
        }
      });
      const meta = this.makeEl("div", "br-day-meta");
      meta.append(this.makeEl("span", "", day.name));
      if (day.playable) {
        if (day.chalkboardNote) {
          meta.append(this.makeEl("span", "br-day-sub", `Arthur: "${day.chalkboardNote}"`));
        }
        if (day.bestStats) {
          meta.append(
            this.makeEl(
              "span",
              "br-day-stat",
              `Best: ${day.bestStats.bestRoots} roots · ${day.bestStats.bestTime.toFixed(1)}s`,
            ),
          );
        }
      } else {
        meta.append(this.makeEl("span", "br-day-sub", day.unlockCondition));
      }
      const badgeClass =
        day.status === "DONE"
          ? "br-badge br-badge-done"
          : day.status === "OPEN"
            ? "br-badge br-badge-open"
            : "br-badge br-badge-locked";
      const badge = this.makeEl("span", badgeClass);
      badge.append(this.makeStatusIcon(day.status), document.createTextNode(day.status));
      const ariaExtra = day.playable ? `Arthur's note: ${day.chalkboardNote}` : day.unlockCondition;
      btn.setAttribute("aria-label", `${day.name}, ${day.status.toLowerCase()}. ${ariaExtra}`);
      btn.append(meta, badge);
      list.append(btn);
    }
    card.append(list);
    if (save.claimedTurfCount > 0 || save.chosenTraits.length > 0) {
      const traitNames = save.chosenTraits
        .map((id) => ROOT_TRAIT_CARDS.find((c) => c.id === id)?.title ?? id)
        .join(", ");
      const summary = [
        `Claimed turf: ${save.claimedTurfCount}/${MAX_CARRIED_TURF} (+${getCarriedTurfSapBonus(save.claimedTurfCount).toFixed(2)} sap/s)`,
        traitNames ? `Traits: ${traitNames}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      card.append(this.makeEl("p", "br-meta-line", summary));
    }
    if (this.dayLockMessage) {
      card.append(this.makeEl("div", "br-notice", this.dayLockMessage));
    }
    this.root.append(card);
    return `day-${getContinueDay(save)}`;
  }

  private renderHowToPlay(animate: boolean): string {
    const card = this.makeCard("xl", "botanical", animate);
    card.append(this.makeHeader("How to Play", () => this.callbacks.onCloseTop()));
    card.append(
      this.makeEl(
        "p",
        "br-sub",
        "Guard Mother Dandelion's 5 roots: plant weeds on bends, yank stakes [E], drop gravel runners (12 sap; 2 runner-slowed kills open a bonus Turf bed), and earn Puffball Gale [Space] actively through kills, runners, and yanks. Breeze mode grants +25% sap & gentler shears.",
      ),
    );
    const table = this.makeEl("div", "br-key-table");
    for (const entry of CAMPAIGN_KEY_BINDINGS) {
      const row = this.makeEl("div", "br-key-row");
      const cap = this.makeEl("span", "br-key-cap", entry.keys);
      const desc = this.makeEl("div", "br-key-desc", entry.action);
      desc.append(this.makeEl("span", "br-key-note", entry.note));
      row.append(cap, desc);
      table.append(row);
    }
    card.append(table);
    this.root.append(card);
    return "back";
  }

  private makeAssistToggle(save: CampaignSave, day: number, idPrefix: string): HTMLDivElement | null {
    const assist = getLossAssistUiState(save, day);
    if (!assist.offered) return null;
    const box = this.makeEl("div", "br-assist-box");
    const label = assist.active
      ? "Assist Active: +25 Starting Sap (Remove)"
      : "Enable +25 Starting Sap Assist";
    const btn = this.makeButton(
      `${idPrefix}-assist`,
      label,
      assist.active ? "br-btn-active br-btn-compact" : "br-btn-plum br-btn-compact",
      () => this.callbacks.onToggleAssist(),
    );
    btn.setAttribute("aria-pressed", String(assist.active));
    box.append(
      btn,
      this.makeEl(
        "p",
        "br-assist-note",
        idPrefix === "pause"
          ? `${assist.losses} losses on Day ${day}. Applies on Restart Day; removable anytime.`
          : `${assist.losses} losses on Day ${day}. Optional boost; removable anytime & clears on win.`,
      ),
    );
    return box;
  }

  private renderPause(s: GameState, save: CampaignSave, animate: boolean): string {
    const card = this.makeCard("normal", "botanical", animate);
    const block = this.makeEl("div", "br-title-block");
    block.append(
      this.makeBotanicalCrest("botanical"),
      this.makeEl("span", "br-kicker", s.boxName),
      this.makeEl("h2", "br-heading", "Paused"),
    );
    if (s.introLine) {
      block.append(this.makeEl("p", "br-story-line", `Mother Dandelion: "${s.introLine}"`));
    }

    const toolsLeft = s.pendingSpawns.length + s.enemies.length;
    const stats = this.makeEl("div", "br-stats br-stats-3");
    stats.append(
      this.makeStat("Roots Left", `${s.roots} / ${s.maxRoots}`),
      this.makeStat("Wild Sap", `${Math.floor(s.sap)}`),
      this.makeStat("Tools Left", `${toolsLeft}`),
    );

    const stack = this.makeEl("div", "br-stack");
    const assistBox = this.makeAssistToggle(save, s.level, "pause");
    if (assistBox) stack.append(assistBox);
    stack.append(
      this.makeButton("pause-resume", "Resume", "br-btn-primary", () => this.callbacks.onResume()),
      this.makeButton("pause-settings", "Settings", "br-btn-plum", () =>
        this.callbacks.onOpenScreen("settings", "pause-settings"),
      ),
      this.makeButton("pause-how", "How to Play", "br-btn-plum", () =>
        this.callbacks.onOpenScreen("how-to-play", "pause-how"),
      ),
      this.makeButton("pause-restart", "Restart Day", "br-btn-brass", () => this.callbacks.onRestartDay()),
      this.makeButton("pause-title", "Title", "br-btn-quiet", () => this.callbacks.onGoTitle()),
    );

    card.append(block, stats, stack);
    this.root.append(card);
    return "pause-resume";
  }

  private renderSettings(settings: GameSettings, notice: string, animate: boolean): string {
    const card = this.makeCard("wide", "botanical", animate);
    card.append(this.makeHeader("Settings", () => this.callbacks.onCloseTop()));

    if (notice) {
      card.append(this.makeEl("div", "br-notice", notice));
    }

    card.append(
      this.makeVolumeRow("set-master", "Master Volume", settings.masterVolume, (v) =>
        this.callbacks.onUpdateSettings({ masterVolume: v }),
      ),
      this.makeVolumeRow("set-music", "Music Volume", settings.musicVolume, (v) =>
        this.callbacks.onUpdateSettings({ musicVolume: v }),
      ),
      this.makeVolumeRow("set-sfx", "SFX Volume", settings.sfxVolume, (v) =>
        this.callbacks.onUpdateSettings({ sfxVolume: v }),
      ),
    );

    // Text Size
    const textRow = this.makeEl("div", "br-setting-row");
    textRow.append(this.makeEl("span", "", "Text Size"));
    const textSeg = this.makeEl("div", "br-seg");
    const sizes: Array<{ id: TextSize; label: string }> = [
      { id: "normal", label: "Normal" },
      { id: "large", label: "Large" },
      { id: "xl", label: "XL" },
    ];
    for (const sz of sizes) {
      const active = settings.textSize === sz.id;
      const b = this.makeButton(
        `set-text-${sz.id}`,
        active ? `${sz.label} *` : sz.label,
        active ? "br-btn-active" : "br-btn-plum",
        () => this.callbacks.onUpdateSettings({ textSize: sz.id }),
      );
      b.setAttribute("aria-pressed", String(active));
      textSeg.append(b);
    }
    textRow.append(textSeg);
    card.append(textRow);

    // Calm Picture (Reduced Motion)
    const calmRow = this.makeEl("div", "br-setting-row");
    const calmHead = this.makeEl("div", "br-setting-head");
    calmHead.append(
      this.makeEl("span", "", "Calm Picture (Reduced Motion)"),
      (() => {
        const label = settings.reducedMotion ? "On" : "Off";
        const b = this.makeButton(
          "set-calm",
          label,
          settings.reducedMotion ? "br-btn-active" : "br-btn-plum",
          () => this.callbacks.onUpdateSettings({ reducedMotion: !settings.reducedMotion }),
        );
        b.setAttribute("aria-pressed", String(settings.reducedMotion));
        return b;
      })(),
    );
    calmRow.append(calmHead);
    card.append(calmRow);

    // Difficulty
    const diffRow = this.makeEl("div", "br-setting-row");
    diffRow.append(this.makeEl("span", "", "Difficulty"));
    const diffSeg = this.makeEl("div", "br-seg");
    const diffs: Array<{ id: Difficulty; label: string }> = [
      { id: "sharp", label: "Sharp Shears" },
      { id: "breeze", label: "Breeze" },
    ];
    for (const d of diffs) {
      const active = settings.difficulty === d.id;
      const b = this.makeButton(
        `set-diff-${d.id}`,
        active ? `${d.label} *` : d.label,
        active ? "br-btn-active" : "br-btn-plum",
        () => this.callbacks.onUpdateSettings({ difficulty: d.id }),
      );
      b.setAttribute("aria-pressed", String(active));
      diffSeg.append(b);
    }
    diffRow.append(diffSeg);
    card.append(diffRow);

    const footer = this.makeEl("div", "br-row-between");
    footer.append(
      this.makeButton("set-reset", "Reset Defaults", "br-btn-brass", () => this.callbacks.onResetSettings()),
      this.makeButton("set-done", "Done", "br-btn-primary", () => this.callbacks.onCloseTop()),
    );
    card.append(footer);
    this.root.append(card);
    return "set-master";
  }

  private renderWin(s: GameState, save: CampaignSave, animate: boolean): string {
    const traitCards = this.activeTraitPromptDay === s.level ? getTraitCardsForDay(s.level) : null;
    const chosenTrait = traitCards ? getChosenTraitForDay(save, s.level) : null;
    const card = this.makeCard(traitCards ? "wide" : "normal", "win", animate);

    const stampWrap = this.makeEl("div", "br-stamp-wrap");
    stampWrap.append(this.makeBotanicalCrest("win"));
    const stamp = this.makeEl("div", "br-stamp br-stamp-win");
    stamp.append(
      this.makeEl("span", "br-stamp-tag", s.boxName),
      this.makeEl("h2", "br-stamp-title", s.level === 6 ? "COLD-FRAME RECLAIMED" : "WILD PATCH RECLAIMED"),
    );
    stampWrap.append(
      stamp,
      this.makeEl(
        "p",
        "br-meta-line",
        `${s.defeatedEnemies} / ${s.totalEnemies} tools stopped in ${s.time.toFixed(1)}s`,
      ),
    );

    const plaque = this.makeEl("div", "br-story-plaque");
    if (s.level === 6) {
      plaque.append(
        this.makeEl("p", "br-story-plaque-quote", `"${s.outroLine || "Keep the corner."}"`),
        this.makeEl(
          "p",
          "br-story-plaque-attr",
          "Arthur's final chalkboard note · Mother Dandelion: \"Every bed blooms wild.\"",
        ),
      );
    } else if (s.outroLine) {
      plaque.append(
        this.makeEl("p", "br-story-plaque-quote", `"${s.outroLine}"`),
        this.makeEl("p", "br-story-plaque-attr", "Mother Dandelion"),
      );
    }

    const stats = this.makeEl("div", "br-stats");
    stats.append(
      this.makeStat("Roots Left", `${s.roots} / ${s.maxRoots}`),
      this.makeStat("Close-Call Yanks", `${s.closeCallYanks}`),
      this.makeStat("Briars Sprouted", `${s.runnersSprouted}`),
      this.makeStat("Wild Turf", s.turfUnlocked ? "Claimed" : `${s.turfSlowKills} / 2`),
    );

    const actions = this.makeEl("div", "br-stack");
    let traitSection: HTMLDivElement | null = null;
    let defaultFocus = "win-again";

    if (traitCards) {
      traitSection = this.makeEl("div", "br-trait-section");
      traitSection.append(
        this.makeEl(
          "h3",
          "br-trait-heading",
          chosenTrait ? "Root Trait Chosen (swap or continue)" : "Choose a Root Trait before Next Day",
        ),
      );
      const grid = this.makeEl("div", "br-trait-grid");
      for (const tc of traitCards) {
        const picked = chosenTrait === tc.id;
        const btn = this.makeButton(
          `trait-${tc.id}`,
          "",
          `br-trait-card${picked ? " br-trait-card-picked" : ""}`,
          () => this.callbacks.onChooseTrait(tc.id),
        );
        btn.setAttribute("aria-pressed", String(picked));
        const headRow = this.makeEl("div", "br-trait-title-row");
        headRow.append(this.makeEl("span", "br-trait-title", tc.title));
        if (picked) {
          const mark = this.makeEl("span", "br-badge br-badge-done", "CHOSEN");
          headRow.append(mark);
        }
        btn.append(
          headRow,
          this.makeEl("span", "br-trait-gain", `+ Gain: ${tc.gain}`),
          this.makeEl("span", "br-trait-cost", `- Trade-off: ${tc.tradeOff}`),
        );
        grid.append(btn);
      }
      traitSection.append(grid);
      defaultFocus = chosenTrait ? "win-next" : `trait-${traitCards[0].id}`;
    }

    const nextLevel = s.level < MAX_CAMPAIGN_DAY ? s.level + 1 : null;
    if (nextLevel !== null) {
      if (!traitCards) defaultFocus = "win-next";
      const waitingForTrait = Boolean(traitCards && !chosenTrait);
      const nextBtn = this.makeButton(
        "win-next",
        waitingForTrait ? "Choose a Root Trait Above" : `Next Day (Day ${nextLevel}) [Enter]`,
        "br-btn-primary",
        () => this.callbacks.onStartPlay(nextLevel),
        waitingForTrait,
      );
      actions.append(
        nextBtn,
        this.makeButton("win-again", "Play Again [R]", "br-btn-plum", () => this.callbacks.onRestartDay()),
      );
    } else {
      actions.append(
        this.makeButton("win-again", "Replay Day 6 [R]", "br-btn-primary", () => this.callbacks.onRestartDay()),
      );
    }

    const row = this.makeEl("div", "br-row");
    row.append(
      this.makeButton("win-days", "Choose Day", "br-btn-plum br-btn-compact", () =>
        this.callbacks.onOpenScreen("day-select", "win-days"),
      ),
      this.makeButton("win-title", "Title", "br-btn-quiet br-btn-compact", () => this.callbacks.onGoTitle()),
    );
    actions.append(row);

    card.append(stampWrap);
    if (plaque.childNodes.length > 0) card.append(plaque);
    card.append(stats);
    if (traitSection) card.append(traitSection);
    card.append(actions);
    this.root.append(card);
    return defaultFocus;
  }

  private renderLoss(s: GameState, save: CampaignSave, animate: boolean): string {
    const card = this.makeCard("normal", "loss", animate);

    const stampWrap = this.makeEl("div", "br-stamp-wrap");
    stampWrap.append(this.makeBotanicalCrest("loss"));
    const stamp = this.makeEl("div", "br-stamp br-stamp-loss");
    stamp.append(
      this.makeEl("span", "br-stamp-tag", `${s.boxName} · ${s.time.toFixed(1)}s`),
      this.makeEl("h2", "br-stamp-title", "PATCH TRIMMED"),
    );
    stampWrap.append(stamp);

    const cause = s.killedBy ?? "Mother Dandelion ran out of roots.";
    const causeBox = this.makeEl("div", "br-cause", `Cause: ${cause}`);

    const stats = this.makeEl("div", "br-stats");
    stats.append(
      this.makeStat("Roots Left", `${s.roots} / ${s.maxRoots}`, true),
      this.makeStat("Close-Call Yanks", `${s.closeCallYanks}`, true),
      this.makeStat("Briars Sprouted", `${s.runnersSprouted}`, true),
      this.makeStat("Wild Turf", s.turfUnlocked ? "Claimed" : `${s.turfSlowKills} / 2`, true),
    );

    const meta = this.makeEl(
      "p",
      "br-meta-line",
      `${s.defeatedEnemies} / ${s.totalEnemies} tools stopped · ${s.stakesYanked} stakes yanked`,
    );

    const actions = this.makeEl("div", "br-stack");
    const assistBox = this.makeAssistToggle(save, s.level, "loss");
    if (assistBox) actions.append(assistBox);
    actions.append(
      this.makeButton("loss-retry", "Try Again [Enter]", "br-btn-primary", () => this.callbacks.onRestartDay()),
    );
    const row = this.makeEl("div", "br-row");
    row.append(
      this.makeButton("loss-how", "How to Play", "br-btn-plum br-btn-compact", () =>
        this.callbacks.onOpenScreen("how-to-play", "loss-how"),
      ),
      this.makeButton("loss-title", "Title", "br-btn-quiet br-btn-compact", () => this.callbacks.onGoTitle()),
    );
    actions.append(row);

    card.append(stampWrap, causeBox, stats, meta, actions);
    this.root.append(card);
    return "loss-retry";
  }

  private makeStat(label: string, value: string, loss = false): HTMLDivElement {
    const box = this.makeEl("div", `br-stat${loss ? " br-stat-loss" : ""}`);
    box.append(this.makeEl("span", "br-stat-label", label), this.makeEl("span", "br-stat-value", value));
    return box;
  }

  private patchSettingsInPlace(settings: GameSettings): boolean {
    const masterSlider = this.root.querySelector<HTMLInputElement>('[data-br-id="set-master"]');
    const musicSlider = this.root.querySelector<HTMLInputElement>('[data-br-id="set-music"]');
    const sfxSlider = this.root.querySelector<HTMLInputElement>('[data-br-id="set-sfx"]');
    if (!masterSlider || !musicSlider || !sfxSlider) return false;

    const sliders: Array<[HTMLInputElement, string, number]> = [
      [masterSlider, "set-master", settings.masterVolume],
      [musicSlider, "set-music", settings.musicVolume],
      [sfxSlider, "set-sfx", settings.sfxVolume],
    ];
    for (const [slider, id, val] of sliders) {
      const next = String(val);
      if (slider.value !== next) slider.value = next;
      const readout = this.root.querySelector<HTMLElement>(`[data-br-readout="${id}"]`);
      if (readout) readout.textContent = `${val}%`;
    }

    const sizes: Array<{ id: TextSize; label: string }> = [
      { id: "normal", label: "Normal" },
      { id: "large", label: "Large" },
      { id: "xl", label: "XL" },
    ];
    for (const sz of sizes) {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-br-id="set-text-${sz.id}"]`);
      if (!btn) continue;
      const active = settings.textSize === sz.id;
      btn.textContent = active ? `${sz.label} *` : sz.label;
      btn.className = `br-btn ${active ? "br-btn-active" : "br-btn-plum"}`;
      btn.setAttribute("aria-pressed", String(active));
    }

    const calmBtn = this.root.querySelector<HTMLButtonElement>('[data-br-id="set-calm"]');
    if (calmBtn) {
      calmBtn.textContent = settings.reducedMotion ? "On" : "Off";
      calmBtn.className = `br-btn ${settings.reducedMotion ? "br-btn-active" : "br-btn-plum"}`;
      calmBtn.setAttribute("aria-pressed", String(settings.reducedMotion));
    }

    const diffs: Array<{ id: Difficulty; label: string }> = [
      { id: "sharp", label: "Sharp Shears" },
      { id: "breeze", label: "Breeze" },
    ];
    for (const d of diffs) {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-br-id="set-diff-${d.id}"]`);
      if (!btn) continue;
      const active = settings.difficulty === d.id;
      btn.textContent = active ? `${d.label} *` : d.label;
      btn.className = `br-btn ${active ? "br-btn-active" : "br-btn-plum"}`;
      btn.setAttribute("aria-pressed", String(active));
    }

    return true;
  }

  private makeVolumeRow(
    id: string,
    label: string,
    value: number,
    onChange: (next: number) => void,
  ): HTMLDivElement {
    const row = this.makeEl("div", "br-setting-row");
    const head = this.makeEl("div", "br-setting-head");
    const lbl = this.makeEl("label", "", label);
    lbl.htmlFor = id;
    const readout = this.makeEl("span", "br-setting-val", `${value}%`);
    readout.dataset.brReadout = id;
    head.append(lbl, readout);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.id = id;
    slider.dataset.brId = id;
    slider.className = "br-slider";
    slider.min = "0";
    slider.max = "100";
    slider.step = "5";
    slider.value = String(value);
    slider.addEventListener("input", () => {
      const num = Number(slider.value);
      readout.textContent = `${num}%`;
      onChange(num);
    });

    row.append(head, slider);
    return row;
  }
}
