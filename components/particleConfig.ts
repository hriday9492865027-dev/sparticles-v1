import type { IdleAnimation } from "./formationShapes";

export type ParticleConfig = {
  /** Post-formation living motion style. */
  idleAnimation: IdleAnimation;
  /** Pixel sampling step (lower = denser, more particles). */
  particleSamplingStep: number;
  /** Base particle radius in CSS px. */
  particleBaseRadius: number;
  /** Extra radius added based on pixel brightness. */
  brightnessSizeScale: number;
  /** Particle opacity (0–1). */
  opacity: number;
  /** Clip the photo into a circle like the original photo-particles demo. */
  circularMask: boolean;
  /** Click/drag repulsion radius in px. */
  touchInfluenceRadius: number;
  /** Maximum repulsive force while dragging. */
  touchMaxForce: number;
  /** Spring stiffness pulling particles back home. */
  springConstant: number;
  /** Velocity friction multiplier per frame (0–1). */
  friction: number;
  /** Gentle orbital drift radius around each particle's home position. */
  orbitRadius: number;
  /** Gentle orbital drift speed. */
  orbitSpeed: number;
  /** Extra canvas padding (px) so scattered particles can travel past image bounds. */
  overflowPadding: number;
  /** ImageAtomizer: gap between sampled pixels (lower = denser). */
  atomizerGap: number;
  /** ImageAtomizer: square particle size in px. */
  atomizerSize: number;
  /** ImageAtomizer: pointer repulsion strength. */
  atomizerMouseForce: number;
  /** ImageAtomizer: add jittery restless motion at rest. */
  atomizerRestless: boolean;
  /** ImageAtomizer: force all particles to a single color. */
  atomizerMonochrome: boolean;
  /** ImageAtomizer: hex color used when monochrome is enabled. */
  atomizerColor: string;
};

export const DEFAULT_PARTICLE_CONFIG: ParticleConfig = {
  idleAnimation: "wave",
  particleSamplingStep: 1,
  particleBaseRadius: 0.75,
  brightnessSizeScale: 0.35,
  opacity: 1,
  circularMask: false,
  touchInfluenceRadius: 130,
  touchMaxForce: 65,
  springConstant: 0.018,
  friction: 0.88,
  orbitRadius: 0.55,
  orbitSpeed: 0.12,
  overflowPadding: 100,
  atomizerGap: 1,
  atomizerSize: 1,
  atomizerMouseForce: 3200,
  atomizerRestless: false,
  atomizerMonochrome: false,
  atomizerColor: "#f0d9a4",
};

export type ParticleControlField = {
  key: keyof ParticleConfig;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  type: "range" | "checkbox";
  group: string;
};

export const PARTICLE_CONTROL_FIELDS: ParticleControlField[] = [
  { key: "particleSamplingStep", label: "Sampling step (lower = denser)", min: 1, max: 6, step: 1, type: "range", group: "Sampling" },
  { key: "particleBaseRadius", label: "Base particle radius", min: 0.3, max: 3, step: 0.05, type: "range", group: "Sampling" },
  { key: "brightnessSizeScale", label: "Brightness size scale", min: 0, max: 2, step: 0.05, type: "range", group: "Sampling" },
  { key: "opacity", label: "Opacity", min: 0.3, max: 1, step: 0.05, type: "range", group: "Look" },
  { key: "circularMask", label: "Circular crop", type: "checkbox", group: "Look" },
  { key: "overflowPadding", label: "Overflow padding (px)", min: 0, max: 200, step: 10, type: "range", group: "Look" },
  { key: "touchInfluenceRadius", label: "Drag influence radius", min: 40, max: 300, step: 5, type: "range", group: "Interaction" },
  { key: "touchMaxForce", label: "Drag max force", min: 10, max: 150, step: 5, type: "range", group: "Interaction" },
  { key: "springConstant", label: "Spring constant", min: 0.005, max: 0.1, step: 0.005, type: "range", group: "Physics" },
  { key: "friction", label: "Friction", min: 0.5, max: 0.98, step: 0.01, type: "range", group: "Physics" },
  { key: "orbitRadius", label: "Orbit drift radius", min: 0, max: 4, step: 0.1, type: "range", group: "Physics" },
  { key: "orbitSpeed", label: "Orbit drift speed", min: 0, max: 1.5, step: 0.05, type: "range", group: "Physics" },
  { key: "atomizerGap", label: "Pixel gap (lower = denser)", min: 0, max: 6, step: 1, type: "range", group: "Atomizer" },
  { key: "atomizerSize", label: "Pixel size (px)", min: 1, max: 4, step: 1, type: "range", group: "Atomizer" },
  { key: "atomizerMouseForce", label: "Mouse force", min: 500, max: 12000, step: 250, type: "range", group: "Atomizer" },
  { key: "atomizerRestless", label: "Restless jitter", type: "checkbox", group: "Atomizer" },
  { key: "atomizerMonochrome", label: "Monochrome mode", type: "checkbox", group: "Atomizer" },
];
