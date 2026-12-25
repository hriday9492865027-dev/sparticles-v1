/**
 * Shared geometric shape-morph choreography played before particles
 * settle into the final uploaded image.
 *
 * Sequence: Ring -> Spiral Galaxy -> Infinity Ribbon -> Heart -> Photo
 */

export type ShapePoint = { x: number; y: number };

export type IdleAnimation = "none" | "wave" | "breathe" | "ripple" | "float" | "swirl";

export const IDLE_ANIMATION_OPTIONS: { id: IdleAnimation; label: string }[] = [
  { id: "none", label: "Still" },
  { id: "wave", label: "Wave" },
  { id: "breathe", label: "Breathe" },
  { id: "ripple", label: "Ripple" },
  { id: "float", label: "Float" },
  { id: "swirl", label: "Swirl" },
];

export type FormationMorph = {
  shapes: ShapePoint[][];
  startTime: number;
  stageMs: number;
  holdMs: number;
  settleMs: number;
  totalMs: number;
};

function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
}

function buildRing(count: number, cx: number, cy: number, radius: number): ShapePoint[] {
  const pts: ShapePoint[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const band = (Math.sin(i * 12.9898) * 0.5 + 0.5 - 0.5) * radius * 0.16;
    const r = radius * 0.78 + band;
    pts[i] = { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  }
  return pts;
}

function buildSpiral(count: number, cx: number, cy: number, radius: number): ShapePoint[] {
  const pts: ShapePoint[] = new Array(count);
  const arms = 3;
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const arm = i % arms;
    const r = radius * 0.92 * Math.sqrt(t);
    const angle = arm * ((Math.PI * 2) / arms) + t * Math.PI * 4.5;
    pts[i] = { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
  }
  return pts;
}

function buildInfinity(count: number, cx: number, cy: number, radius: number): ShapePoint[] {
  const pts: ShapePoint[] = new Array(count);
  const rx = radius * 1.05;
  const ry = radius * 0.56;
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    const denom = 1 + Math.sin(t) * Math.sin(t);
    const x = (rx * Math.cos(t)) / denom;
    const y = (ry * Math.sin(t) * Math.cos(t) * 1.8) / denom;
    const thick = (Math.cos(i * 7.13) * 0.5) * radius * 0.12;
    pts[i] = { x: cx + x + thick, y: cy + y + thick * 0.6 };
  }
  return pts;
}

function buildHeart(count: number, cx: number, cy: number, radius: number): ShapePoint[] {
  const pts: ShapePoint[] = new Array(count);
  const scale = radius / 18;
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    const sinT = Math.sin(t);
    const x = 16 * sinT * sinT * sinT;
    const y = -(
      13 * Math.cos(t) -
      5 * Math.cos(2 * t) -
      2 * Math.cos(3 * t) -
      Math.cos(4 * t)
    );
    const fill = 0.72 + (Math.sin(i * 23.17) * 0.5 + 0.5) * 0.34;
    pts[i] = { x: cx + x * scale * fill, y: cy + y * scale * fill };
  }
  return pts;
}

export function createFormationMorph(
  count: number,
  cx: number,
  cy: number,
  displayW: number,
  displayH: number
): FormationMorph {
  const radius = Math.max(60, Math.min(displayW, displayH) * 0.46);
  const ring = buildRing(count, cx, cy, radius);
  const spiral = buildSpiral(count, cx, cy, radius);
  const infinity = buildInfinity(count, cx, cy, radius);
  const heart = buildHeart(count, cx, cy, radius);

  const stageMs = 1400;
  const holdMs = 550;
  const settleMs = 1800;
  const shapes = [ring, spiral, infinity, heart];
  const totalMs = shapes.length * (stageMs + holdMs) + settleMs;

  return {
    shapes,
    startTime: performance.now(),
    stageMs,
    holdMs,
    settleMs,
    totalMs,
  };
}

/**
 * Returns the interpolated morph position for particle `index` at `now`,
 * or `null` once the formation morph has finished.
 */
export function getMorphTarget(
  morph: FormationMorph,
  now: number,
  index: number,
  homeX: number,
  homeY: number,
  cx: number,
  cy: number
): { x: number; y: number } | null {
  const elapsed = now - morph.startTime;
  if (elapsed >= morph.totalMs) return null;

  const { shapes, stageMs, holdMs, settleMs } = morph;
  const segLen = stageMs + holdMs;
  const shapeCount = shapes.length;
  const totalShapeMs = shapeCount * segLen;

  // Final stage: morph from last shape into the actual photo
  if (elapsed >= totalShapeMs) {
    const t = easeOutCubic((elapsed - totalShapeMs) / Math.max(1, settleMs));
    const last = shapes[shapeCount - 1][index];
    return {
      x: last.x + (homeX - last.x) * t,
      y: last.y + (homeY - last.y) * t,
    };
  }

  const segIndex = Math.floor(elapsed / segLen);
  const segTime = elapsed - segIndex * segLen;
  const moveT = segTime >= stageMs ? 1 : easeInOutCubic(segTime / Math.max(1, stageMs));

  const toPt = shapes[segIndex][index];
  // Subtle slow living spin during the ring and spiral stages
  const spin =
    segIndex === 0
      ? (elapsed / 1000) * 0.22
      : segIndex === 1
        ? ((elapsed - segLen) / 1000) * 0.4
        : 0;

  let tx = toPt.x;
  let ty = toPt.y;
  if (spin !== 0) {
    const dx = tx - cx;
    const dy = ty - cy;
    const c = Math.cos(spin);
    const s = Math.sin(spin);
    tx = cx + dx * c - dy * s;
    ty = cy + dx * s + dy * c;
  }

  if (segIndex === 0) {
    // Initial gather from an expanded burst around the photo
    const sx = cx + (homeX - cx) * 1.45;
    const sy = cy + (homeY - cy) * 1.45;
    return {
      x: sx + (tx - sx) * moveT,
      y: sy + (ty - sy) * moveT,
    };
  }

  const fromPt = shapes[segIndex - 1][index];
  return {
    x: fromPt.x + (tx - fromPt.x) * moveT,
    y: fromPt.y + (ty - fromPt.y) * moveT,
  };
}

/**
 * Computes a gentle living displacement around a particle's home position
 * after the image has finished forming. Mutates no objects — writes to `out`.
 */
export function computeIdleOffset(
  mode: IdleAnimation,
  tSec: number,
  homeX: number,
  homeY: number,
  cx: number,
  cy: number,
  index: number,
  out: { x: number; y: number }
): void {
  if (mode === "none") {
    out.x = 0;
    out.y = 0;
    return;
  }
  const dx = homeX - cx;
  const dy = homeY - cy;

  if (mode === "wave") {
    out.x = Math.sin(homeY * 0.018 - tSec * 1.9) * 6;
    out.y = Math.sin(homeX * 0.02 - tSec * 2.2) * 10;
    return;
  }

  if (mode === "breathe") {
    const scale = Math.sin(tSec * 1.45) * 0.055;
    out.x = dx * scale;
    out.y = dy * scale;
    return;
  }

  if (mode === "ripple") {
    const dist = Math.hypot(dx, dy) || 1;
    const wave = Math.sin(dist * 0.048 - tSec * 3.1) * 7.5;
    const falloff = Math.min(1, dist / 90);
    const k = (wave * falloff) / dist;
    out.x = dx * k;
    out.y = dy * k;
    return;
  }

  if (mode === "float") {
    const phase = (index & 1023) * 0.017;
    out.x = Math.sin(tSec * 1.05 + phase) * 5 + Math.cos(homeY * 0.015 + tSec * 0.8) * 3;
    out.y = Math.cos(tSec * 0.92 + phase * 1.3) * 6 + Math.sin(homeX * 0.014 + tSec * 0.7) * 3;
    return;
  }

  // swirl
  const dist = Math.hypot(dx, dy);
  const angle = Math.sin(tSec * 1.05) * 0.19 * Math.min(1.4, dist / 180);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  out.x = dx * c - dy * s - dx;
  out.y = dx * s + dy * c - dy;
}
