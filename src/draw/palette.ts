// Single source of truth for ALL colors, ink widths, and lighting constants in Briar Revolt.
// Zero hex or rgb/rgba/hsl literals may appear anywhere else in src/draw/.

export const PALETTE = {
  // 5-Color Core + Hero Seed-Fluff Cream (ART.md)
  oliveMoss: "#3A4A32",
  mossMid: "#475A3C",
  mossDark: "#242F1F",
  mossBright: "#5E7B3A",
  mossLit: "#76944B",

  chalkGravel: "#D6D1C2",
  chalkCurb: "#B5AFA0",
  chalkShadow: "#969082",
  paperWarm: "#E9E4D5",

  plumThistle: "#7C3F62",
  plumLit: "#A9608A",
  plumDark: "#5A2845",

  antiqueBrass: "#C89B3C",
  brassGlint: "#F0CF7A",
  brassShade: "#805D1B",
  alertRust: "#B84A32",

  sootIron: "#1C1F1A",
  fluffCream: "#F4F0E2",
  dandelionHeart: "#E3D9B5",

  // Secondary diorama materials
  cedarTop: "#52402E",
  cedarLit: "#68513B",
  cedarDark: "#342E24",
  cedarLip: "#241E17",
  barkMid: "#4A3A28",
  ironBracket: "#464A45",
  ironGlint: "#6B7069",
  stoneLight: "#9C978A",
  stoneMid: "#747066",
  stoneDark: "#514E47",
  stoneWetLight: "#7E7A72",
  stoneWetDark: "#42403C",
  copperBody: "#BA6C42",
  copperGlint: "#E7B183",
  copperShade: "#864A29",
  copperVerdigris: "#6E8C7A",
  glassTint: "#DCE4E1",
  puddleSlate: "#7C8A8A",
  sudsWhite: "#E6EEF0",
  bloomGold: "#F5E7B8",

  // Supporting window-sill, patio, greenhouse & UI quiet tones
  sillDark: "#232922",
  sillMid: "#2B3327",
  patioFlagstone: "#34352F",
  patioMortar: "#22231F",
  greenhouseBase: "#242B22",
  windowSash: "#3C423A",
  windowPaneWarm: "#C7CEB9",
  windowPaneLight: "#DDE0CE",
  hudMuted: "#9AA095",
  hudDimStroke: "#555952",
  shadowPure: "#000000",
  whitePure: "#FFFFFF",
} as const;

export type PaletteKey = keyof typeof PALETTE;

export function hexToNum(hex: string): number {
  return parseInt(hex.slice(1), 16);
}

export function withAlpha(hex: string, alpha: number): string {
  const n = hexToNum(hex);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const rgba = withAlpha;

export const COLOR_NUM: Record<PaletteKey, number> = Object.fromEntries(
  (Object.keys(PALETTE) as PaletteKey[]).map((k) => [k, hexToNum(PALETTE[k])]),
) as Record<PaletteKey, number>;

export const INK = {
  outerWidth: 2.5,
  innerWidth: 1.2,
  fineWidth: 0.8,
  join: "round" as CanvasLineJoin,
  cap: "round" as CanvasLineCap,
} as const;

export const LIGHT = {
  angleDeg: -35,
  shadowDx: 6,
  shadowDy: 8,
  shadowAlpha: 0.3,
  rimWidth: 1.4,
} as const;

export interface DayLightPreset {
  day: number;
  name: string;
  bg: string;
  wash: string;
  multiply: string;
  sunGlow: string;
  alpha: number;
}

// Per-day directional lighting sheets (Layer 95 multiply tint + backdrop wash; alpha strictly <= 0.36)
export const DAY_LIGHT: readonly DayLightPreset[] = [
  {
    day: 1,
    name: "Morning Sill",
    bg: "#2B3426",
    wash: "#5E6E4F",
    multiply: "#E6E9DC",
    sunGlow: "#FFFBF0",
    alpha: 0.2,
  },
  {
    day: 2,
    name: "Copper Border",
    bg: "#313828",
    wash: "#6F7350",
    multiply: "#E5DEC8",
    sunGlow: "#FFF6E0",
    alpha: 0.22,
  },
  {
    day: 3,
    name: "Patio Trough",
    bg: "#3B3C34",
    wash: "#696654",
    multiply: "#E1DAC9",
    sunGlow: "#FDF5E1",
    alpha: 0.22,
  },
  {
    day: 4,
    name: "Rain & Cloches",
    bg: "#25262B",
    wash: "#56422F",
    multiply: "#9FA8B0",
    sunGlow: "#D9C3A0",
    alpha: 0.34,
  },
  {
    day: 5,
    name: "Cold-Frame Siege",
    bg: "#332E22",
    wash: "#7A653A",
    multiply: "#E3D0A0",
    sunGlow: "#FFF2CB",
    alpha: 0.26,
  },
  {
    day: 6,
    name: "Grand Trimming",
    bg: "#1A2225",
    wash: "#263136",
    multiply: "#7C8A98",
    sunGlow: "#E8C988",
    alpha: 0.36,
  },
] as const;

export function getDayLight(level: number): DayLightPreset {
  if (level >= 1 && level <= DAY_LIGHT.length) {
    return DAY_LIGHT[level - 1];
  }
  return DAY_LIGHT[0];
}
