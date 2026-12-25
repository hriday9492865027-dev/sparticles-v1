export type ParticleConfig = {
  /** Sample cell size in CSS px — smaller = denser. */
  spacing: number;
  /** Maximum particle radius. */
  maxRadius: number;
  /** Minimum particle radius. */
  minRadius: number;
  /** Luminance above this (0–1) is dropped as background. */
  bgThreshold: number;
  /** Soft edge width below threshold (higher = softer fringe). */
  edgeFalloff: number;
  /** Skip particles below this density. */
  densityMin: number;
  /** Random offset within each cell (0–1). */
  jitter: number;
  /** Particle opacity floor. */
  opacityMin: number;
  /** Particle opacity scale added on top of density. */
  opacityScale: number;
  /** Use the sampled pixel RGB from the source image instead of a single ink color. */
  useImageColor: boolean;
  /** Ink RGB. */
  inkR: number;
  inkG: number;
  inkB: number;
  /** How much luminance lightens the ink (0–1). */
  shadeMix: number;
  /** Brush influence radius in px. */
  hoverRadius: number;
  /**
   * How strongly mouse speed maps to scatter (higher = more sensitive).
   * Effective push ≈ speed(px/s) * velocityGain * falloff.
   */
  velocityGain: number;
  /** Mouse speed (px/s) below this does not disturb particles. */
  speedDeadzone: number;
  /** Cap mapped brush speed so extreme flicks stay controlled. */
  maxBrushSpeed: number;
  /** Max displacement impulse per frame from the brush. */
  maxImpulse: number;
  /**
   * Spring stiffness while idle (after intro / after brush).
   * Higher = snaps home faster when at rest.
   */
  settleStiffness: number;
  /**
   * Damping while idle.
   */
  settleDamping: number;
  /**
   * Spring stiffness *while the brush is active* (and shortly after).
   * Keep this lower than settle so hover scatter can travel farther.
   */
  brushStiffness: number;
  /**
   * Damping while the brush is active (lower = freer scatter).
   */
  brushDamping: number;
  /** Mix of radial push away from cursor vs along brush direction (0–1, higher = more radial). */
  radialMix: number;
  /**
   * Click burst multiplier relative to a max-speed brush stroke.
   * 1 = same peak impulse as the fastest swipe.
   */
  clickBoost: number;
  /** Entrance: min radial spread from rest (e.g. 0.05 = 5% farther from center). */
  introSpreadMin: number;
  /** Entrance: max radial spread from rest (e.g. 0.10 = 10%). */
  introSpreadMax: number;
  /** Entrance: opacity fade-in duration in seconds. */
  introFadeDuration: number;
  /** Entrance: how long the gather / spring motion lasts (seconds). */
  introGatherDuration: number;
  /** Exit: reverse of intro — expand + fade out (seconds). */
  outroDuration: number;
  /** Entrance: gather spring stiffness (higher = snappier). */
  introStiffness: number;
  /** Entrance: gather damping (lower = more elastic bounce). */
  introDamping: number;
  /** Cap devicePixelRatio (1–3). */
  dprMax: number;
  /** Run brush / settle animation. */
  animate: boolean;
};

export const DEFAULT_PARTICLE_CONFIG: ParticleConfig = {
  spacing: 2.8,
  maxRadius: 1.45,
  minRadius: 0.2,
  bgThreshold: 0.96,
  edgeFalloff: 0.04,
  densityMin: 0.045,
  jitter: 0,
  opacityMin: 0.28,
  opacityScale: 0.72,
  useImageColor: true,
  inkR: 226,
  inkG: 202,
  inkB: 151,
  shadeMix: 0.22,
  hoverRadius: 220,
  velocityGain: 0.135,
  speedDeadzone: 40,
  maxBrushSpeed: 2700,
  maxImpulse: 80,
  settleStiffness: 12,
  settleDamping: 12,
  // Softer than idle settle — restores large hover scatter
  brushStiffness: 2.6,
  brushDamping: 2.0,
  radialMix: 0.8,
  clickBoost: 1,
  introSpreadMin: 0.02,
  introSpreadMax: 0.135,
  introFadeDuration: 0.5,
  introGatherDuration: 0.5,
  outroDuration: 0.2,
  introStiffness: 20,
  introDamping: 12,
  dprMax: 2,
  animate: true,
};

export type ParticleControlField = {
  key: keyof ParticleConfig;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  type: "range" | "checkbox" | "color-channel";
  group: string;
};

export const PARTICLE_CONTROL_FIELDS: ParticleControlField[] = [
  { key: "spacing", label: "Spacing (lower = denser)", min: 1.5, max: 10, step: 0.1, type: "range", group: "Sampling" },
  { key: "maxRadius", label: "Max particle radius", min: 0.4, max: 8, step: 0.05, type: "range", group: "Sampling" },
  { key: "minRadius", label: "Min particle radius", min: 0.1, max: 3, step: 0.05, type: "range", group: "Sampling" },
  { key: "jitter", label: "Jitter", min: 0, max: 1, step: 0.01, type: "range", group: "Sampling" },
  { key: "bgThreshold", label: "Background threshold", min: 0.7, max: 0.995, step: 0.005, type: "range", group: "Matting" },
  { key: "edgeFalloff", label: "Edge falloff", min: 0.04, max: 0.5, step: 0.01, type: "range", group: "Matting" },
  { key: "densityMin", label: "Density min (noise filter)", min: 0, max: 0.2, step: 0.005, type: "range", group: "Matting" },
  { key: "opacityMin", label: "Min opacity", min: 0, max: 1, step: 0.01, type: "range", group: "Look" },
  { key: "opacityScale", label: "Opacity scale", min: 0, max: 1.5, step: 0.01, type: "range", group: "Look" },
  { key: "useImageColor", label: "Match image colors", type: "checkbox", group: "Look" },
  { key: "inkR", label: "Ink R", min: 0, max: 255, step: 1, type: "range", group: "Look" },
  { key: "inkG", label: "Ink G", min: 0, max: 255, step: 1, type: "range", group: "Look" },
  { key: "inkB", label: "Ink B", min: 0, max: 255, step: 1, type: "range", group: "Look" },
  { key: "shadeMix", label: "Shade mix into ink", min: 0, max: 1, step: 0.01, type: "range", group: "Look" },
  { key: "hoverRadius", label: "Brush radius", min: 20, max: 320, step: 1, type: "range", group: "Brush" },
  { key: "velocityGain", label: "Velocity → scatter gain", min: 0.005, max: 0.2, step: 0.001, type: "range", group: "Brush" },
  { key: "speedDeadzone", label: "Speed deadzone (px/s)", min: 0, max: 80, step: 1, type: "range", group: "Brush" },
  { key: "maxBrushSpeed", label: "Max brush speed (px/s)", min: 400, max: 5000, step: 50, type: "range", group: "Brush" },
  { key: "maxImpulse", label: "Max impulse / frame", min: 2, max: 120, step: 0.5, type: "range", group: "Brush" },
  { key: "radialMix", label: "Radial push mix", min: 0, max: 1, step: 0.01, type: "range", group: "Brush" },
  { key: "clickBoost", label: "Click burst boost", min: 0.2, max: 2.5, step: 0.05, type: "range", group: "Brush" },
  { key: "introSpreadMin", label: "Intro spread min", min: 0.01, max: 0.2, step: 0.005, type: "range", group: "Intro / Outro" },
  { key: "introSpreadMax", label: "Intro spread max", min: 0.02, max: 0.3, step: 0.005, type: "range", group: "Intro / Outro" },
  { key: "introFadeDuration", label: "Intro fade (s)", min: 0.05, max: 1, step: 0.01, type: "range", group: "Intro / Outro" },
  { key: "introGatherDuration", label: "Intro gather duration (s)", min: 0.08, max: 1, step: 0.01, type: "range", group: "Intro / Outro" },
  { key: "outroDuration", label: "Outro duration (s)", min: 0.1, max: 2, step: 0.01, type: "range", group: "Intro / Outro" },
  { key: "introStiffness", label: "Intro stiffness", min: 1, max: 24, step: 0.1, type: "range", group: "Intro / Outro" },
  { key: "introDamping", label: "Intro damping", min: 0.4, max: 14, step: 0.1, type: "range", group: "Intro / Outro" },
  { key: "settleStiffness", label: "Settle stiffness", min: 0.3, max: 16, step: 0.1, type: "range", group: "Spring return" },
  { key: "settleDamping", label: "Settle damping", min: 0.5, max: 16, step: 0.1, type: "range", group: "Spring return" },
  { key: "brushStiffness", label: "Brush stiffness", min: 0.2, max: 12, step: 0.1, type: "range", group: "Spring return" },
  { key: "brushDamping", label: "Brush damping", min: 0.2, max: 12, step: 0.1, type: "range", group: "Spring return" },
  { key: "dprMax", label: "Max DPR", min: 1, max: 3, step: 0.25, type: "range", group: "Performance" },
  { key: "animate", label: "Enable animation", type: "checkbox", group: "Performance" },
];
