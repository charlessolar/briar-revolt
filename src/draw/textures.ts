import type Phaser from "phaser";
import {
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
  type Vec2,
} from "../rules/types";
import { getDayLight, INK, LIGHT, PALETTE, withAlpha } from "./palette";

const TEX_SCALE = 2;
const BACKDROP_SCALE = 1.5;

export const TEXTURE_KEYS = {
  pipBody: "br_pip_body",
  pipCape: "br_pip_cape",
  dandelionCrown: "br_dandelion_crown",
  towerThistle: "br_tower_thistle",
  towerSap: "br_tower_sap",
  towerPod: "br_tower_pod",
  towerBramble: "br_tower_bramble",
  towerNettle: "br_tower_nettle",
  enemyShearsOpen: "br_enemy_shears_open",
  enemyShearsClosed: "br_enemy_shears_closed",
  enemyRoller: "br_enemy_roller",
  enemySprayer: "br_enemy_sprayer",
  enemyPrunerOpen: "br_enemy_pruner_open",
  enemyPrunerClosed: "br_enemy_pruner_closed",
  enemyPrunerBlade: "br_enemy_pruner_blade",
  propStake: "br_prop_stake",
  propCloche: "br_prop_cloche",
  propRestingShears: "br_prop_resting_shears",
  propThistleBloom: "br_prop_thistle_bloom",
  trowelShadow: "br_trowel_shadow",
  fluffJam: "br_fluff_jam",
  briarPatch: "br_briar_patch",
  plotPeat: "br_plot_peat",
  plotCrater: "br_plot_crater",
  plotTurfLocked: "br_plot_turf_locked",
  projBur: "br_proj_bur",
  projSap: "br_proj_sap",
  projPod: "br_proj_pod",
  glassShard: "br_glass_shard",
  pappusStar: "br_pappus_star",
  dustPuff: "br_dust_puff",
  peatChunk: "br_peat_chunk",
  lightSheet: "br_light_sheet",
} as const;

export function makeSeededRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getOrCreateCanvas(
  scene: Phaser.Scene,
  key: string,
  logicalW: number,
  logicalH: number,
  scale: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): string {
  if (scene.textures.exists(key)) return key;
  const pxW = Math.ceil(logicalW * scale);
  const pxH = Math.ceil(logicalH * scale);
  const tex = scene.textures.createCanvas(key, pxW, pxH);
  if (!tex) return key;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, pxW, pxH);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.lineJoin = INK.join;
  ctx.lineCap = INK.cap;
  draw(ctx, logicalW, logicalH);
  ctx.restore();
  tex.refresh();
  return key;
}

function setInk(ctx: CanvasRenderingContext2D, width: number = INK.outerWidth, color: string = PALETTE.sootIron): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = INK.join;
  ctx.lineCap = INK.cap;
}

function distToSegments(points: Vec2[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const vx = b.x - a.x;
    const vy = b.z - a.z;
    const lenSq = vx * vx + vy * vy;
    const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.z) * vy) / lenSq)) : 0;
    const d = Math.hypot(x - (a.x + t * vx), y - (a.z + t * vy));
    if (d < best) best = d;
  }
  return best;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawIronCornerBracket(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  sx: 1 | -1,
  sy: 1 | -1,
): void {
  const arm = 30;
  const thick = 9;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sx, sy);

  // Subtle shadow edge beneath iron strap
  ctx.fillStyle = withAlpha(PALETTE.sootIron, 0.45);
  ctx.beginPath();
  ctx.moveTo(2, 2);
  ctx.lineTo(arm + 2, 2);
  ctx.lineTo(arm + 2, thick + 2);
  ctx.lineTo(thick + 2, thick + 2);
  ctx.lineTo(thick + 2, arm + 2);
  ctx.lineTo(2, arm + 2);
  ctx.closePath();
  ctx.fill();

  // Main forged iron L-bracket
  ctx.fillStyle = PALETTE.ironBracket;
  ctx.beginPath();
  ctx.moveTo(-1, -1);
  ctx.lineTo(arm, -1);
  ctx.lineTo(arm, thick);
  ctx.lineTo(thick, thick);
  ctx.lineTo(thick, arm);
  ctx.lineTo(-1, arm);
  ctx.closePath();
  ctx.fill();

  // Upper-left edge glint on iron
  ctx.fillStyle = withAlpha(PALETTE.ironGlint, 0.42);
  ctx.fillRect(0, 0, arm - 2, 2.2);
  ctx.fillRect(0, 0, 2.2, arm - 2);

  setInk(ctx, 1.8);
  ctx.stroke();

  // Rivets
  const rivets: Array<[number, number]> = [
    [13, 4.5],
    [23, 4.5],
    [4.5, 13],
    [4.5, 23],
  ];
  for (const [rx, ry] of rivets) {
    ctx.fillStyle = PALETTE.sootIron;
    ctx.beginPath();
    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.ironGlint;
    ctx.beginPath();
    ctx.arc(rx - 0.6, ry - 0.6, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawGardenGate(
  ctx: CanvasRenderingContext2D,
  gateX: number,
  gateY: number,
  kind: "cedar" | "stone" | "coldframe" = "cedar",
): void {
  ctx.save();
  ctx.translate(gateX, gateY);

  // Cast ground shadow onto gravel road
  ctx.fillStyle = withAlpha(PALETTE.sootIron, 0.28);
  ctx.beginPath();
  ctx.ellipse(16, 10, 20, 34, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Gate posts on planter rim
  const drawPost = (py: number) => {
    ctx.fillStyle =
      kind === "stone" ? PALETTE.stoneLight : kind === "coldframe" ? PALETTE.ironBracket : PALETTE.cedarTop;
    drawRoundedRectPath(ctx, -18, py - 8, 16, 16, kind === "stone" ? 1.5 : 2);
    ctx.fill();
    ctx.fillStyle =
      kind === "stone" ? PALETTE.chalkCurb : kind === "coldframe" ? PALETTE.brassGlint : PALETTE.cedarLit;
    ctx.fillRect(-16, py - 6, 5, 12);
    setInk(ctx, 2.2);
    ctx.stroke();
  };
  drawPost(-34);
  drawPost(34);

  if (kind === "cedar") {
    // Slightly ajar slatted cedar picket gate
    ctx.save();
    ctx.translate(-8, -28);
    ctx.rotate(0.18);
    for (let i = 0; i < 4; i++) {
      const py = i * 13;
      const w = 13 + (i === 1 || i === 2 ? 4 : 0);
      ctx.fillStyle = i % 2 === 0 ? PALETTE.cedarTop : PALETTE.barkMid;
      drawRoundedRectPath(ctx, -4, py, w, 10, 2.5);
      ctx.fill();
      ctx.fillStyle = withAlpha(PALETTE.cedarLit, 0.45);
      ctx.fillRect(-2, py + 1.5, w - 5, 2.5);
      setInk(ctx, 1.8);
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.cedarDark;
    ctx.fillRect(-2, 7, 10, 42);
    setInk(ctx, 1.6);
    ctx.strokeRect(-2, 7, 10, 42);

    ctx.fillStyle = PALETTE.ironBracket;
    ctx.fillRect(-7, 6, 10, 5);
    ctx.fillRect(-7, 42, 10, 5);
    setInk(ctx, 1.1);
    ctx.strokeRect(-7, 6, 10, 5);
    ctx.strokeRect(-7, 42, 10, 5);
    ctx.restore();
  } else {
    // Brass entry chevron pointing right along the lane
    ctx.fillStyle = kind === "stone" ? PALETTE.stoneDark : PALETTE.cedarDark;
    drawRoundedRectPath(ctx, -10, -24, 12, 48, 2);
    ctx.fill();
    setInk(ctx, 1.8);
    ctx.stroke();

    ctx.fillStyle = PALETTE.antiqueBrass;
    ctx.beginPath();
    ctx.moveTo(-2, -10);
    ctx.lineTo(12, 0);
    ctx.lineTo(-2, 10);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 1.7);
    ctx.stroke();
  }

  ctx.restore();
}

function drawTopRailingGate(ctx: CanvasRenderingContext2D, gateX: number, gateY: number): void {
  ctx.save();
  ctx.translate(gateX, gateY);
  ctx.rotate(Math.PI / 2);
  drawGardenGate(ctx, 0, 0, "cedar");
  ctx.restore();

  // Entry brass chevron guiding downward into east-railing lane
  ctx.save();
  ctx.translate(gateX, gateY + 6);
  ctx.fillStyle = PALETTE.antiqueBrass;
  ctx.beginPath();
  ctx.moveTo(-9, -4);
  ctx.lineTo(9, -4);
  ctx.lineTo(0, 9);
  ctx.closePath();
  ctx.fill();
  setInk(ctx, 1.6);
  ctx.stroke();
  ctx.restore();
}

function drawEastWingSeam(
  ctx: CanvasRenderingContext2D,
  seamX: number,
  bx: number,
  by: number,
  bh: number,
  lipH: number,
): void {
  const rimTop = SOIL_Y_MIN;
  const rimBot = SOIL_Y_MAX;
  // Subtle dashed plank joint crossing the interior moss bed
  ctx.save();
  ctx.setLineDash([7, 6]);
  ctx.strokeStyle = withAlpha(PALETTE.sootIron, 0.42);
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(seamX, rimTop);
  ctx.lineTo(seamX, rimBot);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp timber butt-joint cuts on top plank, bottom rim & vertical lip
  ctx.strokeStyle = PALETTE.sootIron;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(seamX, by);
  ctx.lineTo(seamX, rimTop);
  ctx.moveTo(seamX, rimBot);
  ctx.lineTo(seamX, by + bh);
  ctx.stroke();

  // Forged iron mending plates bolted across both seams (matching sheet4-places Card 2)
  const drawPlate = (py: number, ph: number) => {
    const pw = 38;
    ctx.fillStyle = withAlpha(PALETTE.sootIron, 0.45);
    ctx.fillRect(seamX - pw / 2 + 2, py + 2, pw, ph);
    ctx.fillStyle = PALETTE.ironBracket;
    drawRoundedRectPath(ctx, seamX - pw / 2, py, pw, ph, 2);
    ctx.fill();
    ctx.fillStyle = withAlpha(PALETTE.ironGlint, 0.42);
    ctx.fillRect(seamX - pw / 2 + 2, py + 1.5, pw - 4, 2.5);
    setInk(ctx, 1.8);
    ctx.stroke();
    for (const dx of [-12, -4, 4, 12]) {
      ctx.fillStyle = PALETTE.sootIron;
      ctx.beginPath();
      ctx.arc(seamX + dx, py + ph / 2, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.chalkGravel;
      ctx.beginPath();
      ctx.arc(seamX + dx - 0.5, py + ph / 2 - 0.6, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawPlate(by + 3, rimTop - by - 6);
  drawPlate(rimBot + 3, by + bh - lipH - rimBot - 5);

  // Subtle oxidized copper glint corner nail marking the Copper Border wing
  ctx.fillStyle = PALETTE.copperBody;
  ctx.beginPath();
  ctx.arc(bx + (PLANTER_X_MAX - PLANTER_X_MIN) - 42, by + 9, 3.2, 0, Math.PI * 2);
  ctx.fill();
  setInk(ctx, 1.2);
  ctx.stroke();
  ctx.restore();
}

function drawLimestoneAshlarFrame(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  lipH: number,
  wet: boolean,
  rng: () => number,
): void {
  const rim = SOIL_X_MIN - PLANTER_X_MIN;
  const topLight = wet ? PALETTE.stoneWetLight : PALETTE.stoneLight;
  const midTone = wet ? PALETTE.stoneDark : PALETTE.stoneMid;
  const darkTone = wet ? PALETTE.stoneWetDark : PALETTE.stoneDark;

  ctx.fillStyle = darkTone;
  ctx.fillRect(bx, by, bw, bh);

  const drawAshlarRow = (x0: number, y0: number, length: number, thickness: number, horiz: boolean, lit: boolean) => {
    let cursor = 0;
    let idx = 0;
    while (cursor < length) {
      const seg = Math.min(length - cursor, 66 + Math.floor(rng() * 28));
      const shade = idx % 3 === 0 ? topLight : idx % 3 === 1 ? midTone : darkTone;
      const rx = horiz ? x0 + cursor : x0;
      const ry = horiz ? y0 : y0 + cursor;
      const rw = horiz ? seg : thickness;
      const rh = horiz ? thickness : seg;
      ctx.fillStyle = shade;
      ctx.fillRect(rx, ry, rw, rh);

      // Chiseled upper-left highlight bevel
      if (lit) {
        ctx.fillStyle = withAlpha(wet ? PALETTE.glassTint : PALETTE.chalkCurb, wet ? 0.36 : 0.44);
        if (horiz) ctx.fillRect(rx + 1, ry + 1, Math.max(0, rw - 2), 3.5);
        else ctx.fillRect(rx + 1, ry + 1, 3.5, Math.max(0, rh - 2));
      }
      // Subtle wet rain gleam streak across limestone curb on Day 4
      if (wet && idx % 2 === 0) {
        ctx.fillStyle = withAlpha(PALETTE.glassTint, 0.24);
        if (horiz) ctx.fillRect(rx + 6, ry + 4, Math.max(0, rw * 0.55), 2);
        else ctx.fillRect(rx + 4, ry + 6, 2, Math.max(0, rh * 0.55));
      }
      // Mortar joint
      ctx.strokeStyle = PALETTE.sootIron;
      ctx.lineWidth = 1.9;
      ctx.strokeRect(rx, ry, rw, rh);
      cursor += seg;
      idx++;
    }
  };

  drawAshlarRow(bx, by, bw, rim, true, true);
  drawAshlarRow(bx, by + rim, rim, bh - rim - lipH, false, true);
  drawAshlarRow(SOIL_X_MAX, by + rim, rim, bh - rim - lipH, false, false);
  drawAshlarRow(bx, SOIL_Y_MAX, bw, rim, true, false);
  drawAshlarRow(bx, by + bh - lipH, bw, lipH, true, false);

  // Subtle creeping moss flecks hugging stone mortar joints
  ctx.fillStyle = withAlpha(PALETTE.oliveMoss, wet ? 0.85 : 0.72);
  for (let i = 0; i < 10; i++) {
    const mx = bx + 95 + rng() * (bw - 190);
    const my = i % 2 === 0 ? by + rim - 2 : SOIL_Y_MAX + 2;
    ctx.beginPath();
    ctx.ellipse(mx, my, 12 + rng() * 10, 4 + rng() * 2.5, (rng() - 0.5) * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cracked upper-left breach on Day 4 Rain & Cloches around upper lane entry (x:110..130, z:195)
  if (wet) {
    ctx.fillStyle = PALETTE.sootIron;
    ctx.beginPath();
    ctx.moveTo(bx, 162);
    ctx.lineTo(bx + 18, 174);
    ctx.lineTo(bx + 12, 188);
    ctx.lineTo(bx + 20, 204);
    ctx.lineTo(bx + 13, 222);
    ctx.lineTo(bx, 228);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = PALETTE.sootIron;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(bx + 14, 166);
    ctx.lineTo(bx + 36, 152);
    ctx.moveTo(bx + 15, 220);
    ctx.lineTo(bx + 34, 236);
    ctx.stroke();

    // Scattered limestone rubble chips
    for (const [cx, cy, r] of [
      [bx + 28, 160, 4],
      [bx + 42, 164, 2.8],
      [bx + 28, 230, 3.6],
    ]) {
      ctx.fillStyle = PALETTE.stoneWetLight;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      setInk(ctx, 1.3);
      ctx.stroke();
    }
  }

  setInk(ctx, INK.outerWidth);
  ctx.strokeRect(bx, by, bw, bh);
}

function drawCornerLanternFixture(ctx: CanvasRenderingContext2D, lx: number, ly: number): void {
  ctx.save();
  ctx.translate(lx, ly);
  // Hanging brass hood cap & warm cream glass core
  ctx.fillStyle = PALETTE.sootIron;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.antiqueBrass;
  drawRoundedRectPath(ctx, -9, -11, 18, 22, 4);
  ctx.fill();
  setInk(ctx, 2.0);
  ctx.stroke();
  ctx.fillStyle = PALETTE.brassGlint;
  drawRoundedRectPath(ctx, -5.5, -7, 11, 14, 2.5);
  ctx.fill();
  ctx.fillStyle = PALETTE.whitePure;
  ctx.beginPath();
  ctx.arc(0, -1, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawColdFrameGlassFrame(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  lipH: number,
  isFinale: boolean,
): void {
  const rim = SOIL_X_MIN - PLANTER_X_MIN;

  // Heavy dark timber cold-frame base border
  ctx.fillStyle = isFinale ? PALETTE.cedarLip : PALETTE.cedarDark;
  ctx.fillRect(bx, by, bw, bh);

  // Subtle top & bottom sash rails
  ctx.fillStyle = isFinale ? PALETTE.cedarDark : PALETTE.cedarTop;
  ctx.fillRect(bx, by, bw, rim);
  ctx.fillRect(bx, by, rim, bh - lipH);
  ctx.fillRect(SOIL_X_MAX, by, rim, bh - lipH);
  ctx.fillRect(bx, SOIL_Y_MAX, bw, rim);

  // Vertical front lip
  ctx.fillStyle = PALETTE.cedarLip;
  ctx.fillRect(bx, by + bh - lipH, bw, lipH);

  // Angled brass-and-glass outer roof ribs framing the perimeter (sheet4-places Cards 5-6)
  ctx.save();
  ctx.fillStyle = withAlpha(PALETTE.glassTint, isFinale ? 0.16 : 0.28);
  // Top angled sash edge
  ctx.beginPath();
  ctx.moveTo(bx - 16, by - 12);
  ctx.lineTo(bx + bw + 16, by - 12);
  ctx.lineTo(bx + bw, by + 6);
  ctx.lineTo(bx, by + 6);
  ctx.closePath();
  ctx.fill();
  setInk(ctx, 1.8, PALETTE.antiqueBrass);
  ctx.stroke();

  // Left & Right angled glass sash lips
  ctx.beginPath();
  ctx.moveTo(bx - 16, by - 12);
  ctx.lineTo(bx, by + 6);
  ctx.lineTo(bx, by + bh);
  ctx.lineTo(bx - 14, by + bh - 8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(bx + bw + 16, by - 12);
  ctx.lineTo(bx + bw + 14, by + bh - 8);
  ctx.lineTo(bx + bw, by + bh);
  ctx.lineTo(bx + bw, by + 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brass roof-rib mullions along top rim + subtle diagonal pane glint lines across interior edges
  const ribs = [bx + 190, bx + 420, bx + 650, bx + 880];
  for (const rx of ribs) {
    ctx.strokeStyle = PALETTE.antiqueBrass;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(rx - 10, by - 12);
    ctx.lineTo(rx, by + rim);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.brassGlint;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(rx - 11, by - 12);
    ctx.lineTo(rx - 1, by + rim);
    ctx.stroke();

    // Bottom sash rib anchors
    ctx.strokeStyle = PALETTE.antiqueBrass;
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(rx, SOIL_Y_MAX);
    ctx.lineTo(rx, by + bh - 2);
    ctx.stroke();
  }
  ctx.restore();

  // Outer brass-trimmed frame edge
  setInk(ctx, INK.outerWidth, PALETTE.sootIron);
  ctx.strokeRect(bx, by, bw, bh);

  // Brass corner hip straps
  const drawBrassStrap = (cx: number, cy: number, sx: 1 | -1, sy: 1 | -1) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    ctx.fillStyle = PALETTE.antiqueBrass;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(34, 0);
    ctx.lineTo(34, 9);
    ctx.lineTo(9, 9);
    ctx.lineTo(9, 34);
    ctx.lineTo(0, 34);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 1.8);
    ctx.stroke();
    ctx.fillStyle = PALETTE.brassGlint;
    ctx.fillRect(2, 2, 28, 2);
    ctx.restore();
  };
  drawBrassStrap(bx, by, 1, 1);
  drawBrassStrap(bx + bw, by, -1, 1);
  drawBrassStrap(bx, by + bh, 1, -1);
  drawBrassStrap(bx + bw, by + bh, -1, -1);

  if (isFinale) {
    drawCornerLanternFixture(ctx, bx + 18, by + 16);
    drawCornerLanternFixture(ctx, bx + bw - 18, by + 16);
    drawCornerLanternFixture(ctx, bx + 18, by + bh - 26);
    drawCornerLanternFixture(ctx, bx + bw - 18, by + bh - 26);
  }
}

function drawChalkboardStake(ctx: CanvasRenderingContext2D, cx: number, cy: number, note: string): void {
  ctx.save();
  ctx.translate(cx, cy);

  ctx.font = 'italic 10px Georgia, "Times New Roman", serif';
  const textW = ctx.measureText(note).width;
  const boardW = Math.max(76, Math.min(168, Math.ceil(textW) + 18));
  const halfW = boardW / 2;

  // Ground shadow (+6, +8)
  ctx.fillStyle = withAlpha(PALETTE.sootIron, LIGHT.shadowAlpha);
  ctx.beginPath();
  ctx.ellipse(LIGHT.shadowDx + 2, LIGHT.shadowDy + 12, halfW + 2, 8, -0.04, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(-0.042);

  // Wooden post
  ctx.fillStyle = PALETTE.cedarTop;
  ctx.fillRect(-4, 4, 8, 22);
  ctx.fillStyle = PALETTE.cedarLit;
  ctx.fillRect(-3, 4, 3, 20);
  setInk(ctx, 2);
  ctx.strokeRect(-4, 4, 8, 22);

  // Slate board with cedar outer frame
  ctx.fillStyle = PALETTE.cedarDark;
  drawRoundedRectPath(ctx, -halfW - 3, -15, boardW + 6, 30, 4);
  ctx.fill();
  ctx.fillStyle = PALETTE.sootIron;
  drawRoundedRectPath(ctx, -halfW, -12, boardW, 24, 2.5);
  ctx.fill();
  setInk(ctx, 2.2);
  drawRoundedRectPath(ctx, -halfW - 3, -15, boardW + 6, 30, 4);
  ctx.stroke();

  // Upper-left wood highlight
  ctx.strokeStyle = withAlpha(PALETTE.chalkCurb, 0.5);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-halfW, -13);
  ctx.lineTo(halfW - 3, -13);
  ctx.stroke();

  // Dynamic chalk message from state.chalkboardNote
  ctx.fillStyle = PALETTE.fluffCream;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(note, 0, 0.5, boardW - 10);

  ctx.restore();
}

export function evictBackdropTextures(scene: Phaser.Scene, keepKey: string): void {
  const keys = scene.textures.getTextureKeys();
  for (const key of keys) {
    if (key.startsWith("br_backdrop_") && key !== keepKey && scene.textures.exists(key)) {
      scene.textures.remove(key);
    }
  }
}

export function ensureBackdropTexture(scene: Phaser.Scene, state: GameState): string {
  const chalkNote = state.chalkboardNote || "Trim by noon.";
  const pathSig = state.paths
    .map((p) => p.points.map((v) => `${Math.round(v.x)},${Math.round(v.z)}`).join("_"))
    .join("|");
  const key = `br_backdrop_${state.boxId}_${state.level}_${hashString(`${pathSig}|${chalkNote}`)}`;
  if (scene.textures.exists(key)) return key;

  const dayLight = getDayLight(state.level);
  const rng = makeSeededRng(hashString(key) ^ 5351363);
  const isEastWing = state.level === 2;
  const isStoneBox = state.level === 3 || state.level === 4;
  const isRainDay = state.level === 4;
  const isColdFrame = state.level === 5 || state.level === 6;
  const isFinale = state.level === 6;

  return getOrCreateCanvas(scene, key, WORLD_W, WORLD_H, BACKDROP_SCALE, (ctx) => {
    // 1. Quiet surround customized per expanding box (Windowsill / Stone Patio / Cold-Frame)
    const sillGrad = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
    sillGrad.addColorStop(0, dayLight.bg);
    sillGrad.addColorStop(0.55, isStoneBox ? PALETTE.patioFlagstone : isColdFrame ? PALETTE.greenhouseBase : PALETTE.sillDark);
    sillGrad.addColorStop(1, PALETTE.sootIron);
    ctx.fillStyle = sillGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    if (isStoneBox) {
      // Cool patio paving flagstone slabs + dark mortar joints
      ctx.strokeStyle = withAlpha(PALETTE.patioMortar, 0.72);
      ctx.lineWidth = 2.4;
      for (const py of [92, 224, 368, 512, 634]) {
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(WORLD_W, py);
        ctx.stroke();
      }
      for (let r = 0; r < 6; r++) {
        const y0 = [0, 92, 224, 368, 512, 634][r];
        const y1 = [92, 224, 368, 512, 634, WORLD_H][r];
        const off = r % 2 === 0 ? 0 : 90;
        for (let px = off; px < WORLD_W; px += 220) {
          ctx.beginPath();
          ctx.moveTo(px, y0);
          ctx.lineTo(px, y1);
          ctx.stroke();
        }
      }
      if (isRainDay) {
        // Warm amber dusk wash entering softly from corner window light
        const duskGlow = ctx.createRadialGradient(140, 110, 20, 140, 110, 480);
        duskGlow.addColorStop(0, withAlpha(PALETTE.antiqueBrass, 0.22));
        duskGlow.addColorStop(1, withAlpha(PALETTE.antiqueBrass, 0));
        ctx.fillStyle = duskGlow;
        ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      }
    } else if (isColdFrame) {
      // Greenhouse slate bench & faint glass roof sash shadow ribs
      ctx.strokeStyle = withAlpha(PALETTE.sootIron, 0.55);
      ctx.lineWidth = 3;
      for (let x = 140; x < WORLD_W; x += 210) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x - 105, WORLD_H);
        ctx.stroke();
      }
      if (!isFinale) {
        // Day 5 warm golden diagonal sunbeams pouring across the cold-frame bed
        ctx.fillStyle = withAlpha(PALETTE.bloomGold, 0.14);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(540, 0);
        ctx.lineTo(140, WORLD_H);
        ctx.lineTo(0, WORLD_H);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      // Days 1-2 potting-shed window ledge + mullions
      ctx.fillStyle = withAlpha(PALETTE.windowSash, 0.55);
      ctx.fillRect(0, 0, WORLD_W, 84);
      ctx.fillStyle = withAlpha(PALETTE.windowPaneLight, 0.3);
      ctx.fillRect(108, 0, 1064, 62);
      ctx.fillStyle = withAlpha(PALETTE.sillDark, 0.72);
      ctx.fillRect(460, 0, 22, 84);
      ctx.fillRect(800, 0, 22, 84);
      ctx.fillStyle = withAlpha(PALETTE.sootIron, 0.6);
      ctx.fillRect(0, 84, WORLD_W, 6);
      ctx.fillStyle = withAlpha(PALETTE.chalkCurb, 0.14);
      ctx.fillRect(0, 81, WORLD_W, 3);

      // Subtle workbench wood grain on outer sill
      ctx.strokeStyle = withAlpha(PALETTE.sootIron, 0.28);
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 24; i++) {
        const y = 94 + i * 27;
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= WORLD_W; x += 160) {
          ctx.lineTo(x, y + (rng() - 0.5) * 4);
        }
        ctx.stroke();
      }
    }

    // Brighter warm angled -35deg morning sun wash (kept soft on Day 6 twilight)
    if (!isFinale) {
      ctx.save();
      ctx.fillStyle = withAlpha(isRainDay ? dayLight.wash : dayLight.sunGlow, isRainDay ? 0.22 : 0.12);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(920, 0);
      ctx.lineTo(0, 560);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2. Planter box grounded cast shadow onto sill/patio
    const bx = PLANTER_X_MIN;
    const by = PLANTER_Y_MIN;
    const bw = PLANTER_X_MAX - PLANTER_X_MIN;
    const bh = PLANTER_Y_MAX - PLANTER_Y_MIN;
    const lipH = 14;
    const rim = SOIL_X_MIN - PLANTER_X_MIN;

    ctx.fillStyle = withAlpha(PALETTE.sootIron, 0.58);
    drawRoundedRectPath(ctx, bx + 10, by + 13, bw + 6, bh + 5, 4);
    ctx.fill();

    // 3. Planter box frame per era (Cedar / Limestone Ashlar / Cold-Frame)
    if (isStoneBox) {
      drawLimestoneAshlarFrame(ctx, bx, by, bw, bh, lipH, isRainDay, rng);
    } else if (isColdFrame) {
      drawColdFrameGlassFrame(ctx, bx, by, bw, bh, lipH, isFinale);
    } else {
      const drawPlankGrain = (x: number, y: number, w: number, h: number, horizontal: boolean) => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        ctx.strokeStyle = withAlpha(PALETTE.cedarLip, 0.55);
        ctx.lineWidth = 1.1;
        for (let i = 0; i < 6; i++) {
          if (horizontal) {
            const ly = y + ((i + 0.5) / 6) * h;
            ctx.beginPath();
            ctx.moveTo(x, ly);
            for (let px = x; px <= x + w; px += 48) {
              ctx.lineTo(px, ly + (rng() - 0.5) * 2.5);
            }
            ctx.stroke();
          } else {
            const lx = x + ((i + 0.5) / 6) * w;
            ctx.beginPath();
            ctx.moveTo(lx, y);
            for (let py = y; py <= y + h; py += 48) {
              ctx.lineTo(lx + (rng() - 0.5) * 2.5, py);
            }
            ctx.stroke();
          }
        }
        ctx.restore();
      };

      ctx.fillStyle = PALETTE.cedarDark;
      ctx.fillRect(bx, by, bw, bh);

      ctx.fillStyle = PALETTE.cedarTop;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(SOIL_X_MAX, SOIL_Y_MIN);
      ctx.lineTo(SOIL_X_MIN, SOIL_Y_MIN);
      ctx.closePath();
      ctx.fill();
      drawPlankGrain(bx, by, bw, rim, true);
      ctx.fillStyle = withAlpha(PALETTE.cedarLit, 0.52);
      ctx.fillRect(bx + 2, by + 1, bw - 4, 4);

      ctx.fillStyle = PALETTE.cedarTop;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(SOIL_X_MIN, SOIL_Y_MIN);
      ctx.lineTo(SOIL_X_MIN, SOIL_Y_MAX);
      ctx.lineTo(bx, by + bh - lipH);
      ctx.closePath();
      ctx.fill();
      drawPlankGrain(bx, by, rim, bh - lipH, false);
      ctx.fillStyle = withAlpha(PALETTE.cedarLit, 0.45);
      ctx.fillRect(bx + 1, by + 2, 4, bh - lipH - 2);

      ctx.fillStyle = PALETTE.cedarDark;
      ctx.beginPath();
      ctx.moveTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + bh - lipH);
      ctx.lineTo(SOIL_X_MAX, SOIL_Y_MAX);
      ctx.lineTo(SOIL_X_MAX, SOIL_Y_MIN);
      ctx.closePath();
      ctx.fill();
      drawPlankGrain(SOIL_X_MAX, by, rim, bh - lipH, false);

      ctx.fillStyle = PALETTE.barkMid;
      ctx.beginPath();
      ctx.moveTo(SOIL_X_MIN, SOIL_Y_MAX);
      ctx.lineTo(SOIL_X_MAX, SOIL_Y_MAX);
      ctx.lineTo(bx + bw, by + bh - lipH);
      ctx.lineTo(bx, by + bh - lipH);
      ctx.closePath();
      ctx.fill();
      drawPlankGrain(bx, SOIL_Y_MAX, bw, rim, true);
      ctx.fillStyle = withAlpha(PALETTE.cedarLit, 0.25);
      ctx.fillRect(bx + rim, SOIL_Y_MAX + 1, bw - rim * 2, 2.5);

      ctx.fillStyle = PALETTE.cedarLip;
      ctx.fillRect(bx, by + bh - lipH, bw, lipH);
      drawPlankGrain(bx, by + bh - lipH, bw, lipH, true);
      ctx.strokeStyle = withAlpha(PALETTE.sootIron, 0.7);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bx, by + bh - lipH);
      ctx.lineTo(bx + bw, by + bh - lipH);
      ctx.stroke();

      setInk(ctx, 1.8);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(SOIL_X_MIN, SOIL_Y_MIN);
      ctx.moveTo(bx + bw, by);
      ctx.lineTo(SOIL_X_MAX, SOIL_Y_MIN);
      ctx.moveTo(bx, by + bh - lipH);
      ctx.lineTo(SOIL_X_MIN, SOIL_Y_MAX);
      ctx.moveTo(bx + bw, by + bh - lipH);
      ctx.lineTo(SOIL_X_MAX, SOIL_Y_MAX);
      ctx.stroke();

      setInk(ctx, INK.outerWidth);
      ctx.strokeRect(bx, by, bw, bh);
    }

    // 4. Velvety matte olive moss interior bed — STRICTLY CLIPPED INSIDE PLAYABLE SOIL RECT!
    const sx = SOIL_X_MIN;
    const sy = SOIL_Y_MIN;
    const sw = SOIL_X_MAX - SOIL_X_MIN;
    const sh = SOIL_Y_MAX - SOIL_Y_MIN;

    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, sy, sw, sh);
    ctx.clip();

    const mossGrad = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
    if (isRainDay || isFinale) {
      mossGrad.addColorStop(0, PALETTE.oliveMoss);
      mossGrad.addColorStop(0.55, PALETTE.mossDark);
      mossGrad.addColorStop(1, PALETTE.sootIron);
    } else {
      mossGrad.addColorStop(0, PALETTE.mossMid);
      mossGrad.addColorStop(0.55, PALETTE.oliveMoss);
      mossGrad.addColorStop(1, PALETTE.mossDark);
    }
    ctx.fillStyle = mossGrad;
    ctx.fillRect(sx, sy, sw, sh);

    // Soft mottled gouache moss drifts (guaranteed clipped inside soil rect!)
    for (let i = 0; i < 65; i++) {
      const mx = sx + rng() * sw;
      const my = sy + rng() * sh;
      const rx = 28 + rng() * 68;
      const ry = 18 + rng() * 44;
      ctx.fillStyle =
        i % 3 === 0
          ? withAlpha(PALETTE.mossBright, isFinale ? 0.1 : 0.15)
          : i % 3 === 1
            ? withAlpha(PALETTE.mossDark, 0.22)
            : withAlpha(PALETTE.mossMid, 0.18);
      ctx.beginPath();
      ctx.ellipse(mx, my, rx, ry, (rng() - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Damp peat rim darkening inside box walls
    ctx.fillStyle = withAlpha(PALETTE.mossDark, 0.42);
    ctx.fillRect(sx, sy, sw, 14);
    ctx.fillRect(sx, sy, 12, sh);
    ctx.fillStyle = withAlpha(PALETTE.sootIron, 0.3);
    ctx.fillRect(sx, sy, sw, 6);
    ctx.fillRect(sx, sy, 6, sh);

    // Deterministic hand-inked moss micro-tufts (skip road core & strictly inside soil rect)
    for (let i = 0; i < 340; i++) {
      const tx = sx + 10 + rng() * (sw - 20);
      const ty = sy + 10 + rng() * (sh - 20);
      let onRoad = false;
      for (const path of state.paths) {
        if (distToSegments(path.points, tx, ty) < 42) {
          onRoad = true;
          break;
        }
      }
      if (onRoad) continue;
      const tuftColor =
        rng() > 0.45 ? PALETTE.mossBright : rng() > 0.2 ? PALETTE.mossLit : PALETTE.mossDark;
      ctx.strokeStyle = withAlpha(PALETTE.sootIron, 0.32);
      ctx.lineWidth = 1.6;
      const lean = (rng() - 0.5) * 3;
      const h = 4 + rng() * 4.5;
      ctx.beginPath();
      ctx.moveTo(tx - 3, ty);
      ctx.quadraticCurveTo(tx - 4 + lean, ty - h * 0.6, tx - 5 + lean, ty - h);
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(tx + lean * 0.5, ty - h * 0.75, tx + lean * 0.8, ty - h - 1.5);
      ctx.moveTo(tx + 3, ty);
      ctx.quadraticCurveTo(tx + 4 + lean, ty - h * 0.5, tx + 5 + lean, ty - h * 0.85);
      ctx.stroke();

      ctx.strokeStyle = withAlpha(tuftColor, 0.72);
      ctx.lineWidth = 1.05;
      ctx.stroke();
    }

    // Subtle organic peat rings around resting plots so beds blend naturally into moss
    for (const plot of state.plots) {
      ctx.fillStyle = withAlpha(PALETTE.mossDark, 0.38);
      ctx.beginPath();
      ctx.ellipse(plot.x + 2, plot.z + 3, 35, 31, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Day 2 East Wing seam & bolted iron mending plates
    if (isEastWing) {
      drawEastWingSeam(ctx, 814, bx, by, bh, lipH);
    }

    // 5. Chalk Limestone Gravel Road (56px wide, 4px curb, 2.5px ink outline)
    const strokeRoad = (width: number, color: string) => {
      for (const path of state.paths) {
        const pts = path.points;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].z);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].z);
        ctx.stroke();
      }
      if (isEastWing) {
        // Connect top railing gate cleanly down into east-railing start (1085, 165)
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(1085, SOIL_Y_MIN);
        ctx.lineTo(1085, 165);
        ctx.stroke();
      }
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, sy, sw, sh);
    ctx.clip();

    ctx.save();
    ctx.translate(3, 4);
    strokeRoad(70, withAlpha(PALETTE.sootIron, 0.28));
    ctx.restore();
    strokeRoad(69, PALETTE.sootIron);
    strokeRoad(64, isRainDay ? PALETTE.stoneLight : PALETTE.chalkCurb);
    strokeRoad(56, isRainDay ? PALETTE.chalkCurb : PALETTE.chalkGravel);

    // Paint gravel mottling + pebbles
    for (const path of state.paths) {
      const pts = path.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        const count = Math.ceil(segLen * 0.72);
        for (let k = 0; k < count; k++) {
          const t = rng();
          const px = a.x + (b.x - a.x) * t;
          const pz = a.z + (b.z - a.z) * t;
          const ang = Math.atan2(b.z - a.z, b.x - a.x) + Math.PI / 2;
          const off = (rng() - 0.5) * 48;
          const gx = px + Math.cos(ang) * off;
          const gz = pz + Math.sin(ang) * off;

          if (k % 5 === 0) {
            const rx = 2.6 + rng() * 3.8;
            const ry = 1.9 + rng() * 2.5;
            const rot = rng() * Math.PI;
            ctx.fillStyle = withAlpha(PALETTE.sootIron, 0.2);
            ctx.beginPath();
            ctx.ellipse(gx + 1.2, gz + 1.5, rx, ry, rot, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle =
              rng() > 0.55 ? PALETTE.paperWarm : rng() > 0.25 ? PALETTE.chalkCurb : PALETTE.stoneLight;
            ctx.beginPath();
            ctx.ellipse(gx, gz, rx, ry, rot, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = withAlpha(PALETTE.sootIron, 0.55);
            ctx.lineWidth = 0.85;
            ctx.stroke();
          } else {
            ctx.fillStyle = rng() > 0.4 ? withAlpha(PALETTE.chalkShadow, 0.4) : withAlpha(PALETTE.paperWarm, 0.65);
            ctx.beginPath();
            ctx.arc(gx, gz, 0.8 + rng() * 1.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        if (i > 0) {
          ctx.strokeStyle = withAlpha(PALETTE.sootIron, 0.34);
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(a.x - 10, a.z - 8);
          ctx.lineTo(a.x - 2, a.z + 1);
          ctx.lineTo(a.x + 8, a.z - 3);
          ctx.stroke();
        }
      }
    }
    ctx.restore();

    // Inner soil bed ink edge
    setInk(ctx, 2.0, PALETTE.sootIron);
    ctx.strokeRect(sx, sy, sw, sh);

    // Corner forged iron mending plates for Box 1 Cedar only
    if (!isStoneBox && !isColdFrame) {
      drawIronCornerBracket(ctx, bx + 1, by + 1, 1, 1);
      drawIronCornerBracket(ctx, bx + bw - 1, by + 1, -1, 1);
      drawIronCornerBracket(ctx, bx + 1, by + bh - 1, 1, -1);
      drawIronCornerBracket(ctx, bx + bw - 1, by + bh - 1, -1, -1);
    }

    // Entry gates matched to each box material
    const gateKind = isStoneBox ? "stone" : isColdFrame ? "coldframe" : "cedar";
    for (const path of state.paths) {
      const start = path.points[0];
      if (start.x <= SOIL_X_MIN + 12) {
        drawGardenGate(ctx, SOIL_X_MIN, start.z, gateKind);
      } else if (isEastWing && start.z <= SOIL_Y_MIN + 32) {
        drawTopRailingGate(ctx, start.x, SOIL_Y_MIN);
      }
    }

    // Subtle diagonal glass pane sheen lines across cold-frame top corners
    if (isColdFrame) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(bx, by, bw, bh);
      ctx.clip();
      ctx.strokeStyle = withAlpha(PALETTE.fluffCream, isFinale ? 0.14 : 0.24);
      ctx.lineWidth = 2.0;
      for (const mx of [300, 620, 940]) {
        ctx.beginPath();
        ctx.moveTo(mx, by);
        ctx.lineTo(mx - 62, by + bh);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Dynamic Chalkboard stake placed cleanly clear of every level's paths & plots
    const chalkPos: [number, number] =
      state.level === 3
        ? [365, 172]
        : state.level === 4
          ? [192, 326]
          : isColdFrame
            ? [196, 270]
            : [215, 178];
    drawChalkboardStake(ctx, chalkPos[0], chalkPos[1], chalkNote);
  });
}

export function ensureLightSheet(scene: Phaser.Scene, level: number): string {
  const key = TEXTURE_KEYS.lightSheet;
  const w = 320;
  const h = 180;
  let tex: Phaser.Textures.CanvasTexture | null;
  if (scene.textures.exists(key)) {
    tex = scene.textures.get(key) as Phaser.Textures.CanvasTexture;
  } else {
    tex = scene.textures.createCanvas(key, w, h);
  }
  if (!tex) return key;

  const preset = getDayLight(level);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, w, h);

  // Bright warm upper-left gradient blending gently toward day multiply tint
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, PALETTE.whitePure);
  grad.addColorStop(0.5, preset.sunGlow);
  grad.addColorStop(1, preset.multiply);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Brighter storybook morning sun bloom from upper-left
  const sun = ctx.createRadialGradient(42, 18, 10, 104, 62, 250);
  sun.addColorStop(0, withAlpha(PALETTE.whitePure, 1.0));
  sun.addColorStop(0.5, withAlpha(preset.sunGlow, 0.55));
  sun.addColorStop(1, withAlpha(PALETTE.whitePure, 0));
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Crisp angled -35deg morning window-pane sunbeam stripe
  ctx.fillStyle = withAlpha(PALETTE.whitePure, 0.42);
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.lineTo(138, 0);
  ctx.lineTo(254, h);
  ctx.lineTo(126, h);
  ctx.closePath();
  ctx.fill();

  tex.refresh();
  return key;
}

export function ensureEntityTextures(scene: Phaser.Scene): void {
  // 1. Pip puffball body (64x64 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.pipBody, 64, 64, TEX_SCALE, (ctx) => {
    const cx = 32;
    const cy = 32;

    // Tiny legs/feet peeking underneath
    setInk(ctx, 2.2);
    ctx.fillStyle = PALETTE.dandelionHeart;
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy + 12);
    ctx.lineTo(cx - 8, cy + 20);
    ctx.lineTo(cx - 3, cy + 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + 6, cy + 12);
    ctx.lineTo(cx + 9, cy + 20);
    ctx.lineTo(cx + 4, cy + 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Jagged radial seed-fluff puffball silhouette
    const spikes = 18;
    const buildPuff = (rBase: number, rTip: number) => {
      ctx.beginPath();
      for (let i = 0; i < spikes; i++) {
        const a0 = (i / spikes) * Math.PI * 2;
        const a1 = ((i + 0.5) / spikes) * Math.PI * 2;
        const jit = ((i * 7) % 3 - 1) * 1.6;
        const x0 = cx + Math.cos(a0) * (rBase + jit * 0.4);
        const y0 = cy + Math.sin(a0) * (rBase + jit * 0.4);
        const x1 = cx + Math.cos(a1) * (rTip + jit);
        const y1 = cy + Math.sin(a1) * (rTip + jit);
        if (i === 0) ctx.moveTo(x0, y0);
        else ctx.lineTo(x0, y0);
        ctx.lineTo(x1, y1);
      }
      ctx.closePath();
    };

    buildPuff(13.5, 19.2);
    const bodyGrad = ctx.createRadialGradient(cx - 5, cy - 6, 3, cx + 3, cy + 4, 21);
    bodyGrad.addColorStop(0, PALETTE.whitePure);
    bodyGrad.addColorStop(0.5, PALETTE.fluffCream);
    bodyGrad.addColorStop(1, PALETTE.dandelionHeart);
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    setInk(ctx, INK.outerWidth);
    ctx.stroke();

    // Upper-left -35deg rim highlight strictly on lit face
    ctx.strokeStyle = PALETTE.whitePure;
    ctx.lineWidth = LIGHT.rimWidth;
    ctx.beginPath();
    ctx.arc(cx, cy, 14.5, Math.PI * 0.92, Math.PI * 1.62);
    ctx.stroke();

    // Soft cheek/fur ticks
    setInk(ctx, 0.9, withAlpha(PALETTE.chalkShadow, 0.8));
    ctx.beginPath();
    ctx.moveTo(cx + 8, cy + 8);
    ctx.lineTo(cx + 12, cy + 10);
    ctx.moveTo(cx + 10, cy + 3);
    ctx.lineTo(cx + 14, cy + 4);
    ctx.stroke();

    // Crisp determined soot-iron eyes & tiny scowl brows facing slightly right (+X default)
    ctx.fillStyle = PALETTE.sootIron;
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy - 1, 2.3, 2.8, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 6.5, cy - 1, 2.3, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tiny catchlight specks
    ctx.fillStyle = PALETTE.fluffCream;
    ctx.beginPath();
    ctx.arc(cx - 2.6, cy - 2, 0.8, 0, Math.PI * 2);
    ctx.arc(cx + 5.9, cy - 2, 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Determined eyebrows
    setInk(ctx, 2.1);
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy - 6.5);
    ctx.lineTo(cx + 1, cy - 4.2);
    ctx.moveTo(cx + 10.5, cy - 6.5);
    ctx.lineTo(cx + 3.5, cy - 4.2);
    ctx.stroke();

    // Tiny fierce mouth
    setInk(ctx, 1.5);
    ctx.beginPath();
    ctx.moveTo(cx + 0.5, cy + 5.5);
    ctx.lineTo(cx + 4.5, cy + 4.8);
    ctx.stroke();
  });

  // 2. Pip notched olive leaf-cape (48x36 logical, anchored at neck near x=36, y=18)
  getOrCreateCanvas(scene, TEXTURE_KEYS.pipCape, 48, 36, TEX_SCALE, (ctx) => {
    const grad = ctx.createLinearGradient(8, 8, 38, 28);
    grad.addColorStop(0, PALETTE.mossLit);
    grad.addColorStop(0.55, PALETTE.mossBright);
    grad.addColorStop(1, PALETTE.oliveMoss);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(38, 16);
    ctx.quadraticCurveTo(25, 6, 9, 10);
    ctx.lineTo(14, 15);
    ctx.lineTo(5, 19);
    ctx.lineTo(14, 22);
    ctx.lineTo(9, 28);
    ctx.quadraticCurveTo(24, 29, 38, 20);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 2.2);
    ctx.stroke();

    // Midrib vein
    setInk(ctx, 1.2, PALETTE.mossDark);
    ctx.beginPath();
    ctx.moveTo(36, 18);
    ctx.quadraticCurveTo(22, 16, 10, 19);
    ctx.stroke();
  });

  // 3. Mother Dandelion crown (118x118 logical — basal leaves + fluffy radial dome, ochre heart NEVER brass!)
  getOrCreateCanvas(scene, TEXTURE_KEYS.dandelionCrown, 118, 118, TEX_SCALE, (ctx) => {
    const cx = 59;
    const cy = 59;

    // Jagged dandelion basal leaf rosette behind/around puff
    const leafAngles = [-2.55, -1.9, -0.55, 0.25, 0.95, 2.15, 2.9];
    for (const ang of leafAngles) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      const grad = ctx.createLinearGradient(0, -8, 44, 8);
      grad.addColorStop(0, PALETTE.mossDark);
      grad.addColorStop(0.5, PALETTE.oliveMoss);
      grad.addColorStop(1, PALETTE.mossBright);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(20, -9);
      ctx.lineTo(25, -4);
      ctx.lineTo(35, -11);
      ctx.lineTo(42, -3);
      ctx.lineTo(49, 0);
      ctx.lineTo(42, 4);
      ctx.lineTo(34, 11);
      ctx.lineTo(24, 5);
      ctx.lineTo(18, 9);
      ctx.closePath();
      ctx.fill();
      setInk(ctx, 2.0);
      ctx.stroke();
      setInk(ctx, 1.0, PALETTE.mossDark);
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(45, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Soft cream backdrop dome halo so pappus reads solid & unmistakable
    const domeGrad = ctx.createRadialGradient(cx - 10, cy - 10, 6, cx, cy, 38);
    domeGrad.addColorStop(0, PALETTE.whitePure);
    domeGrad.addColorStop(0.55, PALETTE.fluffCream);
    domeGrad.addColorStop(1, withAlpha(PALETTE.dandelionHeart, 0.92));
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 35, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, INK.outerWidth);
    ctx.stroke();

    // Radial delicate pappus stalks & fluffy star tips
    const outerCount = 26;
    for (let i = 0; i < outerCount; i++) {
      const ang = (i / outerCount) * Math.PI * 2;
      const rTip = 33 + ((i * 5) % 3) * 1.4;
      const tx = cx + Math.cos(ang) * rTip;
      const ty = cy + Math.sin(ang) * rTip;
      setInk(ctx, INK.fineWidth, withAlpha(PALETTE.chalkShadow, 0.85));
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 11, cy + Math.sin(ang) * 11);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      ctx.fillStyle = PALETTE.whitePure;
      ctx.beginPath();
      ctx.arc(tx, ty, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner mid-ring tufts
    for (let i = 0; i < 16; i++) {
      const ang = ((i + 0.4) / 16) * Math.PI * 2;
      const tx = cx + Math.cos(ang) * 23;
      const ty = cy + Math.sin(ang) * 23;
      setInk(ctx, INK.fineWidth, withAlpha(PALETTE.chalkShadow, 0.65));
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 9, cy + Math.sin(ang) * 9);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = PALETTE.fluffCream;
      ctx.beginPath();
      ctx.arc(tx, ty, 3.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm cream-ochre heart center (strictly dandelionHeart, NEVER brass!)
    ctx.fillStyle = PALETTE.dandelionHeart;
    ctx.beginPath();
    ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.5, PALETTE.barkMid);
    ctx.stroke();

    // Seed crosshatch dots inside cream-ochre receptacle
    ctx.fillStyle = withAlpha(PALETTE.barkMid, 0.65);
    for (let r = 3; r <= 8.5; r += 4) {
      const n = r < 5 ? 5 : 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Upper-left -35deg sunlit rim
    ctx.strokeStyle = PALETTE.whitePure;
    ctx.lineWidth = LIGHT.rimWidth;
    ctx.beginPath();
    ctx.arc(cx, cy, 33, Math.PI * 0.9, Math.PI * 1.55);
    ctx.stroke();
  });

  // 4. Bur Thistle (64x64 logical — bruised plum spiky rosette)
  getOrCreateCanvas(scene, TEXTURE_KEYS.towerThistle, 64, 64, TEX_SCALE, (ctx) => {
    const cx = 32;
    const cy = 32;

    // Outer serrated olive bract thorns
    const bracts = 10;
    ctx.fillStyle = PALETTE.oliveMoss;
    ctx.beginPath();
    for (let i = 0; i < bracts; i++) {
      const a0 = (i / bracts) * Math.PI * 2;
      const a1 = ((i + 0.5) / bracts) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * 14;
      const y0 = cy + Math.sin(a0) * 14;
      const x1 = cx + Math.cos(a1) * 25.5;
      const y1 = cy + Math.sin(a1) * 25.5;
      if (i === 0) ctx.moveTo(x0, y0);
      else ctx.lineTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 2.2);
    ctx.stroke();

    // Bruised plum outer petals
    const petals = 14;
    const pGrad = ctx.createRadialGradient(cx - 5, cy - 6, 3, cx + 2, cy + 4, 21);
    pGrad.addColorStop(0, PALETTE.plumLit);
    pGrad.addColorStop(0.55, PALETTE.plumThistle);
    pGrad.addColorStop(1, PALETTE.plumDark);
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    for (let i = 0; i < petals; i++) {
      const a0 = ((i + 0.15) / petals) * Math.PI * 2;
      const a1 = ((i + 0.65) / petals) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * 11;
      const y0 = cy + Math.sin(a0) * 11;
      const x1 = cx + Math.cos(a1) * (19 + (i % 2) * 3.5);
      const y1 = cy + Math.sin(a1) * (19 + (i % 2) * 3.5);
      if (i === 0) ctx.moveTo(x0, y0);
      else ctx.lineTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.closePath();
    ctx.fill();
    setInk(ctx, INK.outerWidth);
    ctx.stroke();

    // Lit inner floret tuft
    ctx.fillStyle = PALETTE.plumLit;
    ctx.beginPath();
    ctx.arc(cx - 1.5, cy - 1.5, 9, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.3, PALETTE.plumDark);
    ctx.stroke();

    // Tiny spiky bur needles inside
    setInk(ctx, 1.1, PALETTE.fluffCream);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - 0.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 3, cy + Math.sin(a) * 3);
      ctx.lineTo(cx + Math.cos(a) * 7.5, cy + Math.sin(a) * 7.5);
      ctx.stroke();
    }
  });

  // 5. Sap Snare pitcher plant (64x64 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.towerSap, 64, 64, TEX_SCALE, (ctx) => {
    const cx = 32;
    const cy = 34;

    // Basal cupping leaves
    ctx.fillStyle = PALETTE.oliveMoss;
    ctx.beginPath();
    ctx.ellipse(cx - 12, cy + 7, 13, 6.5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 2.1);
    ctx.stroke();

    ctx.fillStyle = PALETTE.mossBright;
    ctx.beginPath();
    ctx.ellipse(cx + 12, cy + 8, 12, 6, 0.55, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 2.1);
    ctx.stroke();

    // Bulbous olive pitcher body
    const gBody = ctx.createRadialGradient(cx - 6, cy - 2, 3, cx + 2, cy + 6, 20);
    gBody.addColorStop(0, PALETTE.mossLit);
    gBody.addColorStop(0.6, PALETTE.mossBright);
    gBody.addColorStop(1, PALETTE.mossDark);
    ctx.fillStyle = gBody;
    ctx.beginPath();
    ctx.moveTo(cx - 13, cy - 11);
    ctx.quadraticCurveTo(cx - 19, cy + 12, cx, cy + 17);
    ctx.quadraticCurveTo(cx + 19, cy + 12, cx + 13, cy - 11);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, INK.outerWidth);
    ctx.stroke();

    // Leaf ribs
    setInk(ctx, 1.1, PALETTE.mossDark);
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx, cy + 15);
    ctx.moveTo(cx - 7, cy - 4);
    ctx.quadraticCurveTo(cx - 10, cy + 7, cx - 3, cy + 14);
    ctx.moveTo(cx + 7, cy - 4);
    ctx.quadraticCurveTo(cx + 10, cy + 7, cx + 3, cy + 14);
    ctx.stroke();

    // Thick rolled collar lip & glistening pale resin pool
    ctx.fillStyle = PALETTE.mossLit;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 11, 14.5, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 2.2);
    ctx.stroke();

    ctx.fillStyle = PALETTE.mossDark;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 11, 10.5, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sticky resin pool shimmer
    ctx.fillStyle = PALETTE.paperWarm;
    ctx.beginPath();
    ctx.ellipse(cx - 1, cy - 10.5, 7.2, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.whitePure;
    ctx.beginPath();
    ctx.ellipse(cx - 3.5, cy - 11.2, 2.4, 1.0, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Raised pitcher hood lip
    ctx.fillStyle = PALETTE.mossBright;
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy - 19, 10, 4.5, -0.25, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.9);
    ctx.stroke();
  });

  // 6. Snap-Pod mortar (68x64 logical — sheet1-cast silhouette)
  getOrCreateCanvas(scene, TEXTURE_KEYS.towerPod, 68, 64, TEX_SCALE, (ctx) => {
    const cx = 34;
    const cy = 34;
    // Forked woody stand
    ctx.fillStyle = PALETTE.barkMid;
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy + 6);
    ctx.lineTo(cx - 16, cy + 18);
    ctx.lineTo(cx - 8, cy + 18);
    ctx.lineTo(cx - 3, cy + 8);
    ctx.lineTo(cx + 8, cy + 18);
    ctx.lineTo(cx + 15, cy + 16);
    ctx.lineTo(cx + 7, cy + 5);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 2.2);
    ctx.stroke();

    // Swollen mortar cannon pod
    ctx.save();
    ctx.translate(cx - 2, cy - 2);
    ctx.rotate(-0.42);
    const pGrad = ctx.createLinearGradient(-16, -14, 16, 14);
    pGrad.addColorStop(0, PALETTE.mossLit);
    pGrad.addColorStop(0.5, PALETTE.plumThistle);
    pGrad.addColorStop(1, PALETTE.plumDark);
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, INK.outerWidth);
    ctx.stroke();

    // Flared muzzle collar
    ctx.fillStyle = PALETTE.plumLit;
    ctx.beginPath();
    ctx.ellipse(16, 0, 6.5, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 2.2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.sootIron;
    ctx.beginPath();
    ctx.ellipse(17, 0, 3.2, 6.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 7. Creeping Bramble arch (68x60 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.towerBramble, 68, 60, TEX_SCALE, (ctx) => {
    setInk(ctx, 8.5, PALETTE.sootIron);
    ctx.beginPath();
    ctx.moveTo(10, 44);
    ctx.quadraticCurveTo(32, 6, 58, 42);
    ctx.moveTo(16, 48);
    ctx.quadraticCurveTo(36, 22, 54, 16);
    ctx.stroke();

    setInk(ctx, 4.5, PALETTE.mossBright);
    ctx.stroke();

    // Thorns & leaves
    const pts: Array<[number, number, number]> = [
      [22, 27, -0.8],
      [34, 18, 0.2],
      [46, 26, 0.9],
      [44, 41, 1.5],
    ];
    for (const [lx, ly, rot] of pts) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = PALETTE.mossLit;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(8, -8, 13, 0);
      ctx.quadraticCurveTo(8, 8, 0, 0);
      ctx.fill();
      setInk(ctx, 1.5);
      ctx.stroke();
      ctx.restore();
    }
  });

  // 8. Instant Nettle (56x56 logical — serrated leaves bursting out of white fluff collar)
  getOrCreateCanvas(scene, TEXTURE_KEYS.towerNettle, 56, 56, TEX_SCALE, (ctx) => {
    const cx = 28;
    const cy = 38;
    // White fluff base collar
    ctx.fillStyle = PALETTE.fluffCream;
    ctx.beginPath();
    ctx.arc(cx - 8, cy + 2, 7.5, 0, Math.PI * 2);
    ctx.arc(cx + 8, cy + 2, 7.5, 0, Math.PI * 2);
    ctx.arc(cx, cy + 4, 8.5, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.8);
    ctx.stroke();

    // Stem
    setInk(ctx, 3.2, PALETTE.mossDark);
    ctx.beginPath();
    ctx.moveTo(cx, cy + 2);
    ctx.lineTo(cx, 12);
    ctx.stroke();

    // Jagged serrated nettle leaf pairs
    const drawLeaf = (x: number, y: number, ang: number, scale: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.scale(scale, scale);
      ctx.fillStyle = PALETTE.mossBright;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(5, -5);
      ctx.lineTo(8, -3);
      ctx.lineTo(13, -6);
      ctx.lineTo(15, -2);
      ctx.lineTo(19, 0);
      ctx.lineTo(15, 2);
      ctx.lineTo(13, 6);
      ctx.lineTo(8, 3);
      ctx.lineTo(5, 5);
      ctx.closePath();
      ctx.fill();
      setInk(ctx, 1.8);
      ctx.stroke();
      setInk(ctx, 1.0, PALETTE.mossDark);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(16, 0);
      ctx.stroke();
      ctx.restore();
    };
    drawLeaf(cx, 31, -2.55, 0.95);
    drawLeaf(cx, 31, -0.55, 0.95);
    drawLeaf(cx, 22, -2.35, 0.8);
    drawLeaf(cx, 22, -0.75, 0.8);
    drawLeaf(cx, 16, -Math.PI / 2, 0.72);
  });

  // 9. Walking Brass Shears (open & closed frames, 68x56 logical)
  const buildShears = (key: string, open: boolean) => {
    getOrCreateCanvas(scene, key, 68, 56, TEX_SCALE, (ctx) => {
      const px = 31;
      const py = 26;
      const ang = open ? 0.34 : 0.08;
      const stride = open ? 7 : 2;

      // Tiny articulated dark wire clockwork legs beneath pivot
      setInk(ctx, 2.2, PALETTE.sootIron);
      ctx.beginPath();
      ctx.moveTo(px - 3, py + 5);
      ctx.lineTo(px - 6 - stride * 0.5, py + 15);
      ctx.lineTo(px - 10 - stride * 0.5, py + 17);
      ctx.moveTo(px + 3, py + 5);
      ctx.lineTo(px + 6 + stride * 0.5, py + 15);
      ctx.lineTo(px + 10 + stride * 0.5, py + 17);
      ctx.stroke();

      const drawBlade = (sign: 1 | -1) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(sign * ang);

        // Straight antique brass blade
        const bGrad = ctx.createLinearGradient(0, -6, 28, 6);
        bGrad.addColorStop(0, PALETTE.brassShade);
        bGrad.addColorStop(0.35, PALETTE.antiqueBrass);
        bGrad.addColorStop(0.75, PALETTE.brassGlint);
        bGrad.addColorStop(1, PALETTE.antiqueBrass);
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.moveTo(-4, -3.8 * sign);
        ctx.lineTo(27, -0.4 * sign);
        ctx.lineTo(24, 3.6 * sign);
        ctx.lineTo(-4, 4.0 * sign);
        ctx.closePath();
        ctx.fill();
        setInk(ctx, 2.2);
        ctx.stroke();

        // Blade bevel line
        setInk(ctx, 1.0, PALETTE.brassGlint);
        ctx.beginPath();
        ctx.moveTo(2, -1.2 * sign);
        ctx.lineTo(22, -0.3 * sign);
        ctx.stroke();

        // Handle shank & oval brass finger loop
        ctx.fillStyle = PALETTE.antiqueBrass;
        ctx.beginPath();
        ctx.ellipse(-18, 5.5 * sign, 8.5, 5.2, 0.25 * sign, 0, Math.PI * 2);
        ctx.fill();
        setInk(ctx, 2.3);
        ctx.stroke();
        // Cutout hole inside handle loop
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        ctx.ellipse(-18, 5.5 * sign, 4.8, 2.7, 0.25 * sign, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        setInk(ctx, 1.4);
        ctx.beginPath();
        ctx.ellipse(-18, 5.5 * sign, 4.8, 2.7, 0.25 * sign, 0, Math.PI * 2);
        ctx.stroke();

        // Neck joining handle to pivot
        ctx.fillStyle = PALETTE.brassShade;
        ctx.beginPath();
        ctx.moveTo(-10, 4.2 * sign);
        ctx.lineTo(-2, 2.5 * sign);
        ctx.lineTo(-2, -2.5 * sign);
        ctx.lineTo(-11, 1.2 * sign);
        ctx.closePath();
        ctx.fill();
        setInk(ctx, 1.8);
        ctx.stroke();

        ctx.restore();
      };

      drawBlade(-1);
      drawBlade(1);

      // Central soot-iron pivot rivet with tiny brass sheen
      ctx.fillStyle = PALETTE.sootIron;
      ctx.beginPath();
      ctx.arc(px, py, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.brassGlint;
      ctx.beginPath();
      ctx.arc(px - 1.1, py - 1.1, 1.5, 0, Math.PI * 2);
      ctx.fill();
    });
  };
  buildShears(TEXTURE_KEYS.enemyShearsOpen, true);
  buildShears(TEXTURE_KEYS.enemyShearsClosed, false);

  // 10. Copper-Tape Roller (68x58 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.enemyRoller, 68, 58, TEX_SCALE, (ctx) => {
    const cx = 34;
    const cy = 34;
    // Handle & iron fork arm
    setInk(ctx, 4.0, PALETTE.sootIron);
    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy - 22);
    ctx.moveTo(cx - 10, cy - 22);
    ctx.lineTo(cx + 10, cy - 22);
    ctx.stroke();

    setInk(ctx, 2.2, PALETTE.ironBracket);
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy + 2);
    ctx.lineTo(cx - 18, cy - 10);
    ctx.lineTo(cx + 18, cy - 10);
    ctx.lineTo(cx + 18, cy + 2);
    ctx.stroke();

    // Oxidized riveted copper drum
    const cGrad = ctx.createLinearGradient(cx - 16, cy - 10, cx + 16, cy + 16);
    cGrad.addColorStop(0, PALETTE.copperGlint);
    cGrad.addColorStop(0.45, PALETTE.copperBody);
    cGrad.addColorStop(1, PALETTE.barkMid);
    ctx.fillStyle = cGrad;
    drawRoundedRectPath(ctx, cx - 17, cy - 8, 34, 24, 6);
    ctx.fill();
    setInk(ctx, INK.outerWidth);
    ctx.stroke();

    // Verdigris patina flecks
    ctx.fillStyle = withAlpha(PALETTE.copperVerdigris, 0.85);
    ctx.beginPath();
    ctx.ellipse(cx - 8, cy + 8, 5, 2.8, 0.3, 0, Math.PI * 2);
    ctx.ellipse(cx + 7, cy - 1, 4.5, 2.3, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Drum rivets
    ctx.fillStyle = PALETTE.sootIron;
    for (const rx of [-12, 12]) {
      for (const ry of [-3, 4, 11]) {
        ctx.beginPath();
        ctx.arc(cx + rx, cy + ry, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  // 11. Soap Sprayer (60x64 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.enemySprayer, 60, 64, TEX_SCALE, (ctx) => {
    const cx = 30;
    const cy = 36;
    // Wheels
    ctx.fillStyle = PALETTE.sootIron;
    ctx.beginPath();
    ctx.arc(cx - 10, cy + 16, 6, 0, Math.PI * 2);
    ctx.arc(cx + 10, cy + 16, 6, 0, Math.PI * 2);
    ctx.fill();

    // Glass bottle reservoir
    const gBottle = ctx.createLinearGradient(cx - 12, cy - 8, cx + 12, cy + 14);
    gBottle.addColorStop(0, PALETTE.sudsWhite);
    gBottle.addColorStop(0.55, PALETTE.glassTint);
    gBottle.addColorStop(1, PALETTE.puddleSlate);
    ctx.fillStyle = gBottle;
    drawRoundedRectPath(ctx, cx - 13, cy - 8, 26, 22, 8);
    ctx.fill();
    setInk(ctx, 2.2);
    ctx.stroke();

    // Brass pump neck & nozzle spout
    ctx.fillStyle = PALETTE.antiqueBrass;
    ctx.fillRect(cx - 5, cy - 18, 10, 11);
    setInk(ctx, 1.8);
    ctx.strokeRect(cx - 5, cy - 18, 10, 11);
    ctx.fillRect(cx - 8, cy - 22, 16, 4);
    ctx.strokeRect(cx - 8, cy - 22, 16, 4);
    ctx.fillRect(cx + 5, cy - 16, 11, 3.5);
    ctx.strokeRect(cx + 5, cy - 16, 11, 3.5);

    // Foam highlight
    ctx.fillStyle = PALETTE.whitePure;
    ctx.beginPath();
    ctx.ellipse(cx - 5, cy - 1, 3.2, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // 12. Brass Target-Stake (36x68 logical — lollipop stake from sheet1-cast)
  getOrCreateCanvas(scene, TEXTURE_KEYS.propStake, 36, 68, TEX_SCALE, (ctx) => {
    const cx = 18;
    // Pointed shaft
    ctx.fillStyle = PALETTE.brassShade;
    ctx.beginPath();
    ctx.moveTo(cx - 3.5, 24);
    ctx.lineTo(cx + 3.5, 24);
    ctx.lineTo(cx + 2.5, 52);
    ctx.lineTo(cx, 62);
    ctx.lineTo(cx - 2.5, 52);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 2.0);
    ctx.stroke();

    // Turned circular brass target head
    const hGrad = ctx.createRadialGradient(cx - 4, 13, 2, cx + 2, 19, 14);
    hGrad.addColorStop(0, PALETTE.brassGlint);
    hGrad.addColorStop(0.6, PALETTE.antiqueBrass);
    hGrad.addColorStop(1, PALETTE.brassShade);
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.arc(cx, 17, 12.5, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, INK.outerWidth);
    ctx.stroke();

    // Concentric engraved target rings
    setInk(ctx, 1.3, PALETTE.sootIron);
    ctx.beginPath();
    ctx.arc(cx, 17, 7.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.alertRust;
    ctx.beginPath();
    ctx.arc(cx, 17, 3.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // 13. Glass Cloche dome (68x68 logical — sheet2-materials)
  getOrCreateCanvas(scene, TEXTURE_KEYS.propCloche, 68, 68, TEX_SCALE, (ctx) => {
    const cx = 34;
    const base = 52;
    const gGlass = ctx.createRadialGradient(cx - 9, 26, 4, cx, 36, 30);
    gGlass.addColorStop(0, withAlpha(PALETTE.whitePure, 0.72));
    gGlass.addColorStop(0.45, withAlpha(PALETTE.glassTint, 0.36));
    gGlass.addColorStop(1, withAlpha(PALETTE.puddleSlate, 0.45));
    ctx.fillStyle = gGlass;
    ctx.beginPath();
    ctx.moveTo(cx - 24, base);
    ctx.lineTo(cx - 24, 34);
    ctx.arc(cx, 34, 24, Math.PI, 0, false);
    ctx.lineTo(cx + 24, base);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 2.2);
    ctx.stroke();

    // Finial knob
    ctx.fillStyle = withAlpha(PALETTE.glassTint, 0.72);
    ctx.beginPath();
    ctx.arc(cx, 9, 5, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.8);
    ctx.stroke();

    // Curved specular upper-left reflection
    ctx.strokeStyle = withAlpha(PALETTE.whitePure, 0.88);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, 34, 18.5, Math.PI * 1.06, Math.PI * 1.44);
    ctx.stroke();

    // Thick base rim
    ctx.fillStyle = withAlpha(PALETTE.glassTint, 0.65);
    ctx.beginPath();
    ctx.ellipse(cx, base, 25, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.8);
    ctx.stroke();
  });

  // 14. Giant Diving Trowel looming shadow (140x210 logical — key-winner dramatic silhouette!)
  getOrCreateCanvas(scene, TEXTURE_KEYS.trowelShadow, 140, 210, TEX_SCALE, (ctx) => {
    const cx = 70;
    ctx.fillStyle = PALETTE.sootIron;
    // Wooden handle silhouette extending toward top-right
    ctx.beginPath();
    ctx.moveTo(cx - 13, 0);
    ctx.lineTo(cx + 13, 0);
    ctx.lineTo(cx + 11, 56);
    ctx.lineTo(cx - 11, 56);
    ctx.closePath();
    ctx.fill();
    // Ferrule neck
    ctx.fillRect(cx - 7, 54, 14, 24);
    // Pointed spade scoop blade
    ctx.beginPath();
    ctx.moveTo(cx - 10, 74);
    ctx.lineTo(cx - 46, 102);
    ctx.quadraticCurveTo(cx - 38, 165, cx, 200);
    ctx.quadraticCurveTo(cx + 38, 165, cx + 46, 102);
    ctx.lineTo(cx + 10, 74);
    ctx.closePath();
    ctx.fill();
  });

  // 15. Tangled Fluff Jam tuft (36x30 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.fluffJam, 36, 30, TEX_SCALE, (ctx) => {
    ctx.fillStyle = PALETTE.fluffCream;
    const puffs: Array<[number, number, number]> = [
      [11, 16, 7.5],
      [19, 12, 8.2],
      [25, 18, 7],
      [16, 21, 6.8],
    ];
    for (const [x, y, r] of puffs) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      setInk(ctx, 1.4, PALETTE.sootIron);
      ctx.stroke();
    }
    setInk(ctx, 0.9, PALETTE.chalkShadow);
    ctx.beginPath();
    ctx.moveTo(14, 12);
    ctx.lineTo(6, 5);
    ctx.moveTo(22, 11);
    ctx.lineTo(31, 4);
    ctx.moveTo(25, 20);
    ctx.lineTo(33, 24);
    ctx.stroke();
  });

  // 16. Briar Runner tangled thorny patch (148x148 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.briarPatch, 148, 148, TEX_SCALE, (ctx) => {
    const cx = 74;
    const cy = 74;
    const rng = makeSeededRng(42071);

    // Subtle olive moss grip wash under coiled vines
    const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, 62);
    bg.addColorStop(0, withAlpha(PALETTE.mossBright, 0.34));
    bg.addColorStop(0.7, withAlpha(PALETTE.oliveMoss, 0.16));
    bg.addColorStop(1, withAlpha(PALETTE.oliveMoss, 0));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.fill();

    // Tangled thorny olive loops gripping gravel
    for (let ring = 0; ring < 3; ring++) {
      const rBase = 24 + ring * 16;
      const drawLoop = () => {
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const a = (i / 24) * Math.PI * 2 + ring * 0.7;
          const wobble = Math.sin(i * 1.9 + ring) * 5.5;
          const px = cx + Math.cos(a) * (rBase + wobble);
          const py = cy + Math.sin(a) * (rBase - wobble * 0.6);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };
      drawLoop();
      setInk(ctx, 5.2, PALETTE.sootIron);
      ctx.stroke();
      setInk(ctx, 2.8, ring % 2 === 0 ? PALETTE.mossBright : PALETTE.oliveMoss);
      ctx.stroke();
    }

    // Little serrated briar barbs & seed flecks
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const r = 18 + rng() * 38;
      const bx = cx + Math.cos(a) * r;
      const by = cy + Math.sin(a) * r;
      ctx.fillStyle = i % 3 === 0 ? PALETTE.mossLit : PALETTE.mossDark;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a + 0.5) * 6, by + Math.sin(a + 0.5) * 6);
      ctx.lineTo(bx + Math.cos(a - 0.5) * 6, by + Math.sin(a - 0.5) * 6);
      ctx.closePath();
      ctx.fill();
      if (i % 4 === 0) {
        ctx.fillStyle = PALETTE.fluffCream;
        ctx.beginPath();
        ctx.arc(bx + 2, by - 2, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  // 17. Soil plot peat bed (68x68 logical — curved limestone ring from sheet2-materials)
  getOrCreateCanvas(scene, TEXTURE_KEYS.plotPeat, 68, 68, TEX_SCALE, (ctx) => {
    const cx = 34;
    const cy = 34;
    // Recessed dark damp peat interior
    const pGrad = ctx.createRadialGradient(cx + 3, cy + 4, 4, cx, cy, 26);
    pGrad.addColorStop(0, PALETTE.sootIron);
    pGrad.addColorStop(0.65, PALETTE.mossDark);
    pGrad.addColorStop(1, PALETTE.cedarLip);
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 25, 0, Math.PI * 2);
    ctx.fill();

    // Soil clod texture speckles
    const rng = makeSeededRng(1009);
    for (let i = 0; i < 24; i++) {
      const a = rng() * Math.PI * 2;
      const r = rng() * 19;
      ctx.fillStyle = rng() > 0.5 ? withAlpha(PALETTE.barkMid, 0.55) : withAlpha(PALETTE.sootIron, 0.55);
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.4 + rng() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ring of hand-inked curved limestone curb stones
    const stones = 10;
    for (let i = 0; i < stones; i++) {
      const a0 = (i / stones) * Math.PI * 2 + 0.04;
      const a1 = ((i + 0.88) / stones) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(am) * 25, cy + Math.sin(am) * 25);
      ctx.rotate(am + Math.PI / 2);
      ctx.fillStyle = i < 6 ? PALETTE.chalkCurb : PALETTE.stoneLight;
      drawRoundedRectPath(ctx, -7.2, -3.5, 14.4, 7.0, 2.5);
      ctx.fill();
      setInk(ctx, 1.6);
      ctx.stroke();
      ctx.restore();
    }
  });

  // 18. Uprooted Crater (72x72 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.plotCrater, 72, 72, TEX_SCALE, (ctx) => {
    const cx = 36;
    const cy = 36;
    ctx.fillStyle = PALETTE.sootIron;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fill();

    // Jagged cracked mud chunks pushed outward
    const rng = makeSeededRng(7331);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const x = cx + Math.cos(a) * (24 + rng() * 4);
      const y = cy + Math.sin(a) * (24 + rng() * 4);
      ctx.fillStyle = i % 2 === 0 ? PALETTE.cedarLip : PALETTE.stoneDark;
      ctx.beginPath();
      ctx.ellipse(x, y, 6.5, 4.5, a, 0, Math.PI * 2);
      ctx.fill();
      setInk(ctx, 1.5);
      ctx.stroke();
    }
    // Exposed dark hollow center cracks
    setInk(ctx, 1.6, PALETTE.alertRust);
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy - 6);
    ctx.lineTo(cx - 3, cy + 1);
    ctx.lineTo(cx + 11, cy - 8);
    ctx.moveTo(cx - 3, cy + 1);
    ctx.lineTo(cx + 5, cy + 14);
    ctx.stroke();
  });

  // 19. Locked Claimable Turf Pocket (68x68 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.plotTurfLocked, 68, 68, TEX_SCALE, (ctx) => {
    const cx = 34;
    const cy = 34;
    ctx.fillStyle = withAlpha(PALETTE.chalkCurb, 0.72);
    ctx.beginPath();
    ctx.arc(cx, cy, 25, 0, Math.PI * 2);
    ctx.fill();

    // Cracked chalk fissure lines
    setInk(ctx, 1.5, PALETTE.sootIron);
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy - 7);
    ctx.lineTo(cx - 2, cy);
    ctx.lineTo(cx + 12, cy - 9);
    ctx.moveTo(cx - 2, cy);
    ctx.lineTo(cx + 4, cy + 15);
    ctx.stroke();

    // Dotted dashed outline
    ctx.setLineDash([5, 5]);
    setInk(ctx, 2.2, PALETTE.fluffCream);
    ctx.beginPath();
    ctx.arc(cx, cy, 25.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Peeking bright olive sprouts
    ctx.fillStyle = PALETTE.mossLit;
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy + 2);
    ctx.quadraticCurveTo(cx - 10, cy - 9, cx - 2, cy - 12);
    ctx.quadraticCurveTo(cx - 1, cy - 4, cx - 4, cy + 2);
    ctx.fill();
    setInk(ctx, 1.4);
    ctx.stroke();

    ctx.fillStyle = PALETTE.mossBright;
    ctx.beginPath();
    ctx.moveTo(cx + 2, cy + 3);
    ctx.quadraticCurveTo(cx + 4, cy - 8, cx + 11, cy - 9);
    ctx.quadraticCurveTo(cx + 10, cy - 2, cx + 4, cy + 3);
    ctx.fill();
    setInk(ctx, 1.4);
    ctx.stroke();
  });

  // 20. Projectiles & Particles
  getOrCreateCanvas(scene, TEXTURE_KEYS.projBur, 22, 16, TEX_SCALE, (ctx) => {
    ctx.fillStyle = PALETTE.plumLit;
    ctx.beginPath();
    ctx.moveTo(19, 8);
    ctx.lineTo(7, 2.5);
    ctx.lineTo(2, 8);
    ctx.lineTo(7, 13.5);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 1.8);
    ctx.stroke();
  });

  getOrCreateCanvas(scene, TEXTURE_KEYS.projSap, 22, 22, TEX_SCALE, (ctx) => {
    ctx.fillStyle = PALETTE.mossBright;
    ctx.beginPath();
    ctx.arc(11, 11, 7, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.8);
    ctx.stroke();
    ctx.fillStyle = PALETTE.paperWarm;
    ctx.beginPath();
    ctx.arc(9, 8.8, 2.3, 0, Math.PI * 2);
    ctx.fill();
  });

  getOrCreateCanvas(scene, TEXTURE_KEYS.pappusStar, 20, 20, TEX_SCALE, (ctx) => {
    const cx = 10;
    const cy = 10;
    setInk(ctx, 1.0, PALETTE.sootIron);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 7.5, cy + Math.sin(a) * 7.5);
      ctx.stroke();
    }
    setInk(ctx, 0.9, PALETTE.whitePure);
    ctx.stroke();
    ctx.fillStyle = PALETTE.fluffCream;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  });

  getOrCreateCanvas(scene, TEXTURE_KEYS.dustPuff, 24, 24, TEX_SCALE, (ctx) => {
    ctx.fillStyle = withAlpha(PALETTE.paperWarm, 0.9);
    ctx.beginPath();
    ctx.arc(10, 13, 5.5, 0, Math.PI * 2);
    ctx.arc(15, 11, 4.8, 0, Math.PI * 2);
    ctx.arc(12, 9, 4.2, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 0.9, withAlpha(PALETTE.chalkShadow, 0.65));
    ctx.stroke();
  });

  getOrCreateCanvas(scene, TEXTURE_KEYS.peatChunk, 16, 16, TEX_SCALE, (ctx) => {
    ctx.fillStyle = PALETTE.cedarLip;
    ctx.beginPath();
    ctx.moveTo(4, 3);
    ctx.lineTo(12, 4);
    ctx.lineTo(13, 11);
    ctx.lineTo(7, 13);
    ctx.lineTo(2, 9);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 1.4);
    ctx.stroke();
  });

  // 21. Snap-Pod mortar projectile (28x22 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.projPod, 28, 22, TEX_SCALE, (ctx) => {
    const g = ctx.createLinearGradient(4, 4, 24, 18);
    g.addColorStop(0, PALETTE.mossLit);
    g.addColorStop(0.55, PALETTE.plumThistle);
    g.addColorStop(1, PALETTE.plumDark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(14, 11, 10, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 2.0);
    ctx.stroke();
    ctx.fillStyle = PALETTE.fluffCream;
    ctx.beginPath();
    ctx.arc(21, 10, 2.8, 0, Math.PI * 2);
    ctx.fill();
  });

  // 22. Shattered blown-glass shard particle (16x16 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.glassShard, 16, 16, TEX_SCALE, (ctx) => {
    ctx.fillStyle = withAlpha(PALETTE.glassTint, 0.9);
    ctx.beginPath();
    ctx.moveTo(8, 1.5);
    ctx.lineTo(14, 12);
    ctx.lineTo(3, 13.5);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 1.2, PALETTE.sootIron);
    ctx.stroke();
    ctx.fillStyle = PALETTE.whitePure;
    ctx.beginPath();
    ctx.moveTo(7.5, 3.2);
    ctx.lineTo(10.5, 9);
    ctx.lineTo(6.2, 9.5);
    ctx.closePath();
    ctx.fill();
  });

  // 23. Master Pruner boss — oversized double-bladed antique-brass hedge shears (116x96 logical)
  const buildPruner = (key: string, open: boolean) => {
    getOrCreateCanvas(scene, key, 116, 96, TEX_SCALE, (ctx) => {
      const px = 54;
      const py = 46;
      const ang = open ? 0.36 : 0.09;
      const stride = open ? 9 : 3;

      // Heavy forged clockwork legs
      setInk(ctx, 3.4, PALETTE.sootIron);
      ctx.beginPath();
      ctx.moveTo(px - 6, py + 8);
      ctx.lineTo(px - 10 - stride * 0.5, py + 26);
      ctx.lineTo(px - 17 - stride * 0.5, py + 29);
      ctx.moveTo(px + 6, py + 8);
      ctx.lineTo(px + 10 + stride * 0.5, py + 26);
      ctx.lineTo(px + 17 + stride * 0.5, py + 29);
      ctx.stroke();

      const drawHeavyBlade = (sign: 1 | -1) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(sign * ang);

        // Long dark cedar handle with iron ferrule & brass cap
        ctx.fillStyle = PALETTE.cedarDark;
        drawRoundedRectPath(ctx, -47, 6 * sign - 4.5, 36, 9, 4);
        ctx.fill();
        setInk(ctx, 2.4);
        ctx.stroke();
        ctx.fillStyle = PALETTE.ironBracket;
        ctx.fillRect(-16, 5.5 * sign - 4.5, 10, 9);
        ctx.strokeRect(-16, 5.5 * sign - 4.5, 10, 9);

        // Wide antique-brass hedge shear blade with pruning notch
        const bGrad = ctx.createLinearGradient(0, -10, 50, 10);
        bGrad.addColorStop(0, PALETTE.brassShade);
        bGrad.addColorStop(0.35, PALETTE.antiqueBrass);
        bGrad.addColorStop(0.75, PALETTE.brassGlint);
        bGrad.addColorStop(1, PALETTE.antiqueBrass);
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.moveTo(-6, -8 * sign);
        ctx.lineTo(14, -7 * sign);
        ctx.arc(19, -7 * sign, 4.2, Math.PI, 0, sign < 0);
        ctx.lineTo(48, -1.5 * sign);
        ctx.lineTo(42, 7.5 * sign);
        ctx.lineTo(-6, 8 * sign);
        ctx.closePath();
        ctx.fill();
        setInk(ctx, 2.8);
        ctx.stroke();

        // Sharp inner glint bevel
        setInk(ctx, 1.4, PALETTE.brassGlint);
        ctx.beginPath();
        ctx.moveTo(0, -2.5 * sign);
        ctx.lineTo(41, -0.5 * sign);
        ctx.stroke();

        // Dark copper-rivet collar mark near base
        ctx.fillStyle = PALETTE.alertRust;
        ctx.beginPath();
        ctx.arc(4, 2 * sign, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      };

      drawHeavyBlade(-1);
      drawHeavyBlade(1);

      // Oversized bolted soot-iron & copper boss pivot wheel
      ctx.fillStyle = PALETTE.sootIron;
      ctx.beginPath();
      ctx.arc(px, py, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.copperBody;
      ctx.beginPath();
      ctx.arc(px, py, 6.2, 0, Math.PI * 2);
      ctx.fill();
      setInk(ctx, 1.6);
      ctx.stroke();
      ctx.fillStyle = PALETTE.brassGlint;
      ctx.beginPath();
      ctx.arc(px - 1.8, py - 1.8, 2.1, 0, Math.PI * 2);
      ctx.fill();
    });
  };
  buildPruner(TEXTURE_KEYS.enemyPrunerOpen, true);
  buildPruner(TEXTURE_KEYS.enemyPrunerClosed, false);

  // 24. Master Pruner Phase 2 split single shear blade (86x56 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.enemyPrunerBlade, 86, 56, TEX_SCALE, (ctx) => {
    const px = 26;
    const py = 26;
    // Stride wire legs
    setInk(ctx, 2.6, PALETTE.sootIron);
    ctx.beginPath();
    ctx.moveTo(px + 2, py + 7);
    ctx.lineTo(px - 4, py + 20);
    ctx.lineTo(px - 10, py + 22);
    ctx.moveTo(px + 12, py + 7);
    ctx.lineTo(px + 18, py + 20);
    ctx.lineTo(px + 24, py + 22);
    ctx.stroke();

    // Handle stub
    ctx.fillStyle = PALETTE.cedarDark;
    drawRoundedRectPath(ctx, 4, py - 4, 20, 8, 3);
    ctx.fill();
    setInk(ctx, 2.0);
    ctx.stroke();

    // Single sweeping brass blade
    const bGrad = ctx.createLinearGradient(px, py - 9, 80, py + 9);
    bGrad.addColorStop(0, PALETTE.brassShade);
    bGrad.addColorStop(0.5, PALETTE.antiqueBrass);
    bGrad.addColorStop(1, PALETTE.brassGlint);
    ctx.fillStyle = bGrad;
    ctx.beginPath();
    ctx.moveTo(px - 2, py - 9);
    ctx.lineTo(78, py - 1);
    ctx.lineTo(68, py + 9);
    ctx.lineTo(px - 2, py + 8);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 2.5);
    ctx.stroke();

    setInk(ctx, 1.3, PALETTE.brassGlint);
    ctx.beginPath();
    ctx.moveTo(px + 4, py - 3.5);
    ctx.lineTo(70, py - 0.5);
    ctx.stroke();

    // Exposed cracked pivot ring
    ctx.fillStyle = PALETTE.sootIron;
    ctx.beginPath();
    ctx.arc(px + 2, py, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.alertRust;
    ctx.beginPath();
    ctx.arc(px + 2, py, 2.8, 0, Math.PI * 2);
    ctx.fill();
  });

  // 25. Celebratory small bruised-plum thistle bloom (48x48 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.propThistleBloom, 48, 48, TEX_SCALE, (ctx) => {
    const cx = 24;
    const cy = 24;
    ctx.fillStyle = PALETTE.mossBright;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 11, cy + Math.sin(a) * 11, 7, 3.6, a, 0, Math.PI * 2);
      ctx.fill();
      setInk(ctx, 1.3);
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.plumThistle;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.8);
    ctx.stroke();
    ctx.fillStyle = PALETTE.plumLit;
    ctx.beginPath();
    ctx.arc(cx - 2, cy - 2, 5.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // 26. Day 6 Win vignette — Arthur's antique-brass shears resting beside a tiny watering can (124x76 logical)
  getOrCreateCanvas(scene, TEXTURE_KEYS.propRestingShears, 124, 76, TEX_SCALE, (ctx) => {
    // Soft resting contact shadow
    ctx.fillStyle = withAlpha(PALETTE.sootIron, 0.34);
    ctx.beginPath();
    ctx.ellipse(62, 54, 50, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Closed antique-brass shears laid peacefully flat at left
    ctx.save();
    ctx.translate(40, 50);
    ctx.rotate(-0.18);
    ctx.fillStyle = PALETTE.cedarTop;
    drawRoundedRectPath(ctx, -30, -7, 22, 6, 2.5);
    ctx.fill();
    setInk(ctx, 1.6);
    ctx.stroke();
    drawRoundedRectPath(ctx, -30, 1, 22, 6, 2.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.antiqueBrass;
    ctx.beginPath();
    ctx.moveTo(-10, -6);
    ctx.lineTo(30, -1);
    ctx.lineTo(30, 2);
    ctx.lineTo(-10, 6);
    ctx.closePath();
    ctx.fill();
    setInk(ctx, 1.8);
    ctx.stroke();
    ctx.fillStyle = PALETTE.brassGlint;
    ctx.beginPath();
    ctx.arc(-6, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.2);
    ctx.stroke();
    ctx.restore();

    // Tiny hammered copper & olive watering can resting right beside the shears
    ctx.save();
    ctx.translate(88, 38);
    // Curved spout + rose head
    setInk(ctx, 5.5, PALETTE.sootIron);
    ctx.beginPath();
    ctx.moveTo(-12, 6);
    ctx.quadraticCurveTo(-24, 2, -28, -10);
    ctx.stroke();
    setInk(ctx, 3.0, PALETTE.copperBody);
    ctx.stroke();
    ctx.fillStyle = PALETTE.copperGlint;
    ctx.beginPath();
    ctx.ellipse(-30, -11, 5.5, 3.5, -0.5, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.5);
    ctx.stroke();

    // Loop rear handle
    setInk(ctx, 4.0, PALETTE.sootIron);
    ctx.beginPath();
    ctx.arc(13, 2, 10, -Math.PI * 0.6, Math.PI * 0.55);
    ctx.stroke();
    setInk(ctx, 2.0, PALETTE.copperGlint);
    ctx.stroke();

    // Cylindrical copper can body
    const cGrad = ctx.createLinearGradient(-13, -10, 14, 16);
    cGrad.addColorStop(0, PALETTE.copperGlint);
    cGrad.addColorStop(0.55, PALETTE.copperBody);
    cGrad.addColorStop(1, PALETTE.copperShade);
    ctx.fillStyle = cGrad;
    drawRoundedRectPath(ctx, -13, -10, 26, 26, 4);
    ctx.fill();
    setInk(ctx, 2.0);
    ctx.stroke();
    // Top rim oval
    ctx.fillStyle = PALETTE.sootIron;
    ctx.beginPath();
    ctx.ellipse(0, -9, 11, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    setInk(ctx, 1.2, PALETTE.copperGlint);
    ctx.stroke();
    ctx.restore();
  });
}
