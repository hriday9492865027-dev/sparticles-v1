"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_PARTICLE_CONFIG, type ParticleConfig } from "./particleConfig";

/**
 * Aggregate live particle counts across all portrait instances.
 * Prevents a released instance reporting 0 from wiping stats while another is still live,
 * and keeps the panel at 0 when every instance is off-screen.
 */
let nextPortraitId = 1;
const liveParticleStats = new Map<
  number,
  { count: number; width: number; height: number }
>();

function publishPortraitStats(
  id: number,
  count: number,
  width: number,
  height: number,
  onStats?: (stats: { count: number; width: number; height: number }) => void
) {
  if (count <= 0) liveParticleStats.delete(id);
  else liveParticleStats.set(id, { count, width, height });

  let total = 0;
  let w = 0;
  let h = 0;
  for (const s of liveParticleStats.values()) {
    total += s.count;
    if (s.count > 0) {
      w = s.width;
      h = s.height;
    }
  }
  onStats?.({ count: total, width: w, height: h });
}

type ContentInset = {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
};

/** Extra canvas margin (fraction of wrap size) so scatter can fly past the portrait edge. */
type ScatterBleed = {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
};

type ParticlePortraitProps = {
  src: string;
  alt?: string;
  className?: string;
  config?: Partial<ParticleConfig>;
  onStats?: (stats: { count: number; width: number; height: number }) => void;
  /** Fraction visible before activation (default 0.55). */
  visibleRatio?: number;
  contentInset?: ContentInset;
  /**
   * Extra drawable area beyond the wrap (fraction of wrap w/h).
   * Particles may fly into this region without being clipped by the image box.
   */
  scatterBleed?: ScatterBleed;
  /**
   * How the source image is fitted into the particle canvas content box.
   * - cover (default): fill the box, may crop sides/top (Joyce-style tall crop)
   * - contain: show the full image, bottom-aligned (use for landscape assets)
   */
  objectFit?: "cover" | "contain";
  /**
   * Scale the fitted image above 1 to crop edges (e.g. trim pale headroom).
   * Stays bottom-aligned so the figure remains floor-flush.
   */
  contentZoom?: number;
};

type Particle = {
  baseX: number;
  baseY: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  alpha: number;
  cr: number;
  cg: number;
  cb: number;
  shade: number;
  scatter: number;
  spread: number;
};

type PointerState = {
  x: number;
  y: number;
  active: boolean;
  vx: number;
  vy: number;
  speed: number;
  lastX: number;
  lastY: number;
  lastT: number;
  lastMoveT: number;
};

type Phase = "off" | "intro" | "live" | "outro";

function mergeConfig(partial?: Partial<ParticleConfig>): ParticleConfig {
  return { ...DEFAULT_PARTICLE_CONFIG, ...partial };
}

function emptyPointer(): PointerState {
  return {
    x: -9999,
    y: -9999,
    active: false,
    vx: 0,
    vy: 0,
    speed: 0,
    lastX: -9999,
    lastY: -9999,
    lastT: 0,
    lastMoveT: 0,
  };
}

function cloudCenter(particles: Particle[], w: number, h: number) {
  if (!particles.length) return { cx: w * 0.5, cy: h * 0.5 };
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < particles.length; i++) {
    cx += particles[i].baseX;
    cy += particles[i].baseY;
  }
  cx /= particles.length;
  cy /= particles.length;
  return {
    cx: cx * 0.65 + w * 0.5 * 0.35,
    cy: cy * 0.65 + h * 0.5 * 0.35,
  };
}

function easeOutCubic(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t: number) {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Particle portrait with:
 * - intro: timed expand→gather + fade-in (NO water physics)
 * - live: brush + settle physics
 * - outro: timed reverse of intro
 *
 * Activation only when mostly in view; intro never replays while already active.
 */
function clampFrac(v: number | undefined, max = 0.75) {
  return Math.max(0, Math.min(max, v ?? 0));
}

export function ParticlePortrait({
  src,
  alt = "",
  className = "",
  config: configPartial,
  onStats,
  visibleRatio = 0.55,
  contentInset,
  scatterBleed,
  objectFit = "cover",
  contentZoom = 1,
}: ParticlePortraitProps) {
  const config = mergeConfig(configPartial);
  const configRef = useRef(config);
  configRef.current = config;

  const objectFitRef = useRef(objectFit);
  objectFitRef.current = objectFit;
  const contentZoomRef = useRef(contentZoom);
  contentZoomRef.current = Math.max(1, contentZoom);

  const insetRef = useRef({
    left: clampFrac(contentInset?.left, 0.4),
    right: clampFrac(contentInset?.right, 0.4),
    top: clampFrac(contentInset?.top, 0.4),
    bottom: clampFrac(contentInset?.bottom, 0.4),
  });
  insetRef.current = {
    left: clampFrac(contentInset?.left, 0.4),
    right: clampFrac(contentInset?.right, 0.4),
    top: clampFrac(contentInset?.top, 0.4),
    bottom: clampFrac(contentInset?.bottom, 0.4),
  };

  const bleedRef = useRef({
    left: clampFrac(scatterBleed?.left),
    right: clampFrac(scatterBleed?.right),
    top: clampFrac(scatterBleed?.top),
    bottom: clampFrac(scatterBleed?.bottom),
  });
  bleedRef.current = {
    left: clampFrac(scatterBleed?.left),
    right: clampFrac(scatterBleed?.right),
    top: clampFrac(scatterBleed?.top),
    bottom: clampFrac(scatterBleed?.bottom),
  };

  // Stable action refs — IntersectionObserver must NOT rebind on every render
  const startRuntimeRef = useRef<(withIntro: boolean) => void>(() => {});
  const beginOutroRef = useRef<() => void>(() => {});
  const releaseResourcesRef = useRef<() => void>(() => {});

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const pointerRef = useRef<PointerState>(emptyPointer());
  const rafRef = useRef(0);
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1, bleedL: 0, bleedT: 0 });
  const imgRef = useRef<HTMLImageElement | null>(null);
  const imgReadyRef = useRef(false);
  const phaseRef = useRef<Phase>("off");
  const runningRef = useRef(false);
  const lastFrameTRef = useRef(0);
  const introStartRef = useRef(0);
  const introGatherMsRef = useRef(200);
  const introFadeMsRef = useRef(150);
  const outroStartRef = useRef(0);
  const outroMsRef = useRef(200);
  const lastBrushTRef = useRef(0);
  const centerRef = useRef({ cx: 0, cy: 0 });
  const visitIdRef = useRef(0); // increments each off→on visit
  const reducedMotion = useRef(false);
  const onStatsRef = useRef(onStats);
  onStatsRef.current = onStats;
  const instanceIdRef = useRef(0);
  if (instanceIdRef.current === 0) instanceIdRef.current = nextPortraitId++;
  /** Set when exit is requested during intro; consumed when intro → live */
  const pendingExitRef = useRef(false);
  const exitRatioRef = useRef(0.08);
  const enterRatioRef = useRef(0.55);

  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>("off");

  const sampleKey = [
    config.spacing,
    config.maxRadius,
    config.minRadius,
    config.bgThreshold,
    config.edgeFalloff,
    config.densityMin,
    config.jitter,
    config.opacityMin,
    config.opacityScale,
    config.dprMax,
    insetRef.current.left,
    insetRef.current.right,
    insetRef.current.top,
    insetRef.current.bottom,
    bleedRef.current.left,
    bleedRef.current.right,
    bleedRef.current.top,
    bleedRef.current.bottom,
    objectFit,
    contentZoom,
  ].join("|");

  const buildParticles = useCallback(
    (img: HTMLImageElement, width: number, height: number, cfg: ParticleConfig) => {
      const spacing = Math.max(1.2, cfg.spacing);
      const sw = Math.max(40, Math.floor(width / spacing));
      const sh = Math.max(40, Math.floor(height / spacing));
      const sample = document.createElement("canvas");
      sample.width = sw;
      sample.height = sh;
      const sctx = sample.getContext("2d", { willReadFrequently: true });
      if (!sctx) return [];

      const inset = insetRef.current;
      const padL = width * inset.left;
      const padR = width * inset.right;
      const padT = height * inset.top;
      const padB = height * inset.bottom;
      const contentW = Math.max(1, width - padL - padR);
      const contentH = Math.max(1, height - padT - padB);

      const ir = img.naturalWidth / img.naturalHeight;
      const cr = contentW / contentH;
      let drawW = contentW;
      let drawH = contentH;
      let drawX = padL;
      let drawY = padT;
      const fit = objectFitRef.current;
      if (fit === "contain") {
        // Full image visible; bottom-align so figures sit on the floor line.
        if (ir > cr) {
          drawW = contentW;
          drawH = contentW / ir;
          drawX = padL;
          drawY = padT + (contentH - drawH);
        } else {
          drawH = contentH;
          drawW = contentH * ir;
          drawX = padL + (contentW - drawW) / 2;
          drawY = padT;
        }
      } else if (ir > cr) {
        // cover: fill height, crop left/right
        drawW = contentH * ir;
        drawX = padL + (contentW - drawW) / 2;
        drawY = padT;
      } else {
        // cover: fill width, bottom-align crop top
        drawH = contentW / ir;
        drawX = padL;
        drawY = padT + (contentH - drawH);
      }

      // Optional zoom (>1) crops pale margins while staying bottom-aligned
      const zoom = contentZoomRef.current;
      if (zoom > 1.001) {
        const zW = drawW * zoom;
        const zH = drawH * zoom;
        drawX = drawX + (drawW - zW) / 2;
        drawY = drawY + (drawH - zH); // keep bottom edge fixed
        drawW = zW;
        drawH = zH;
      }

      sctx.clearRect(0, 0, sw, sh);
      const sx = sw / width;
      const sy = sh / height;
      sctx.drawImage(img, drawX * sx, drawY * sy, drawW * sx, drawH * sy);
      const { data } = sctx.getImageData(0, 0, sw, sh);

      const particles: Particle[] = [];
      const cellW = width / sw;
      const cellH = height / sh;
      const jitter = Math.max(0, Math.min(1, cfg.jitter));
      const spreadMin = Math.min(cfg.introSpreadMin, cfg.introSpreadMax);
      const spreadMax = Math.max(cfg.introSpreadMin, cfg.introSpreadMax);

      for (let row = 0; row < sh; row++) {
        for (let col = 0; col < sw; col++) {
          const i = (row * sw + col) * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const alpha = data[i + 3] / 255;
          if (alpha < 0.08) continue;

          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          if (lum >= cfg.bgThreshold) continue;

          const falloff = Math.max(0.02, cfg.edgeFalloff);
          const edge = Math.min(1, (cfg.bgThreshold - lum) / falloff);
          if (edge < 0.04) continue;

          const density = (1 - lum) * alpha * edge;
          if (density < cfg.densityMin) continue;

          const jx = (Math.random() - 0.5) * cellW * jitter;
          const jy = (Math.random() - 0.5) * cellH * jitter;
          const baseX = col * cellW + cellW * 0.5 + jx;
          const baseY = row * cellH + cellH * 0.5 + jy;
          const targetA = Math.min(1, cfg.opacityMin + density * cfg.opacityScale);
          const spread =
            spreadMin + Math.random() * Math.max(0.0001, spreadMax - spreadMin);

          particles.push({
            baseX,
            baseY,
            startX: baseX,
            startY: baseY,
            x: baseX,
            y: baseY,
            vx: 0,
            vy: 0,
            r: Math.max(
              cfg.minRadius,
              density * cfg.maxRadius * (0.8 + Math.random() * 0.4)
            ),
            a: targetA,
            alpha: 0,
            cr: r,
            cg: g,
            cb: b,
            shade: lum,
            scatter: 0.65 + Math.random() * 0.7,
            spread,
          });
        }
      }
      return particles;
    },
    []
  );

  const releaseResources = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    runningRef.current = false;
    phaseRef.current = "off";
    particlesRef.current = [];
    pointerRef.current = emptyPointer();
    introStartRef.current = 0;
    outroStartRef.current = 0;
    lastBrushTRef.current = 0;
    pendingExitRef.current = false;
    visitIdRef.current += 1; // invalidate in-flight builds

    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
    }
    sizeRef.current = { w: 0, h: 0, dpr: 1, bleedL: 0, bleedT: 0 };
    setReady(false);
    setPhase("off");
    publishPortraitStats(instanceIdRef.current, 0, 0, 0, onStatsRef.current);
  }, []);
  releaseResourcesRef.current = releaseResources;

  const layoutAndBuild = useCallback(() => {
    if (phaseRef.current === "off") return false;
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const img = imgRef.current;
    const cfg = configRef.current;
    if (!wrap || !canvas || !img || !img.naturalWidth) return false;

    const rect = wrap.getBoundingClientRect();
    const wrapW = Math.max(1, Math.floor(rect.width));
    const wrapH = Math.max(1, Math.floor(rect.height));
    if (wrapW < 2 || wrapH < 2) return false;

    // Expand canvas beyond the portrait box so scatter isn't clipped at the image edge
    const bleed = bleedRef.current;
    const bleedL = Math.floor(wrapW * bleed.left);
    const bleedR = Math.floor(wrapW * bleed.right);
    const bleedT = Math.floor(wrapH * bleed.top);
    const bleedB = Math.floor(wrapH * bleed.bottom);
    const w = wrapW + bleedL + bleedR;
    const h = wrapH + bleedT + bleedB;

    // contentInset is relative to the *wrap* (visible portrait), then offset by bleed
    const inset = insetRef.current;
    const cL = wrapW * inset.left;
    const cR = wrapW * inset.right;
    const cT = wrapH * inset.top;
    const cB = wrapH * inset.bottom;
    const contentW = Math.max(1, wrapW - cL - cR);
    const contentH = Math.max(1, wrapH - cT - cB);
    const padL = bleedL + cL;
    const padT = bleedT + cT;
    const padR = Math.max(0, w - padL - contentW);
    const padB = Math.max(0, h - padT - contentH);
    // Fractions of full canvas for buildParticles
    insetRef.current = {
      left: padL / w,
      right: padR / w,
      top: padT / h,
      bottom: padB / h,
    };

    const dpr = Math.min(window.devicePixelRatio || 1, Math.max(1, cfg.dprMax));
    sizeRef.current = { w, h, dpr, bleedL, bleedT };
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.position = "absolute";
    canvas.style.left = `${-bleedL}px`;
    canvas.style.top = `${-bleedT}px`;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    particlesRef.current = buildParticles(img, w, h, cfg);
    // Restore wrap-relative inset for sampleKey / next layout
    insetRef.current = {
      left: clampFrac(contentInset?.left, 0.4),
      right: clampFrac(contentInset?.right, 0.4),
      top: clampFrac(contentInset?.top, 0.4),
      bottom: clampFrac(contentInset?.bottom, 0.4),
    };
    centerRef.current = cloudCenter(particlesRef.current, w, h);
    publishPortraitStats(
      instanceIdRef.current,
      particlesRef.current.length,
      w,
      h,
      onStatsRef.current
    );
    return particlesRef.current.length > 0;
  }, [buildParticles, contentInset?.left, contentInset?.right, contentInset?.top, contentInset?.bottom]);

  /** Place particles at expanded start; alpha 0. Intro clock starts here. */
  const armIntro = useCallback((w: number, h: number, cfg: ParticleConfig) => {
    const particles = particlesRef.current;
    const { cx, cy } = cloudCenter(particles, w, h);
    centerRef.current = { cx, cy };

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const dx = p.baseX - cx;
      const dy = p.baseY - cy;
      const scale = 1 + p.spread;
      p.startX = cx + dx * scale;
      p.startY = cy + dy * scale;
      p.x = p.startX;
      p.y = p.startY;
      p.vx = 0;
      p.vy = 0;
      p.alpha = 0;
    }

    // Hard cap so stale localStorage cannot drag intro for seconds
    const gatherMs = Math.max(80, Math.min(1000, cfg.introGatherDuration * 1000));
    const fadeMs = Math.max(40, Math.min(gatherMs, cfg.introFadeDuration * 1000));
    introStartRef.current = performance.now();
    introGatherMsRef.current = gatherMs;
    introFadeMsRef.current = fadeMs;
    phaseRef.current = "intro";
  }, []);

  const armOutro = useCallback((cfg: ParticleConfig) => {
    const particles = particlesRef.current;
    const { w, h } = sizeRef.current;
    const { cx, cy } = cloudCenter(particles, w, h);
    centerRef.current = { cx, cy };

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.startX = p.x;
      p.startY = p.y;
      p.vx = 0;
      p.vy = 0;
      p.alpha = Math.min(p.a, Math.max(0, p.alpha || p.a));
    }

    const outMs = Math.max(80, Math.min(500, cfg.outroDuration * 1000));
    outroStartRef.current = performance.now();
    outroMsRef.current = outMs;
    phaseRef.current = "outro";
  }, []);

  /** Draw one frame. Returns false if loop should stop. */
  const paint = useCallback((now: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;

    const cfg = configRef.current;
    const { w, h, dpr } = sizeRef.current;
    if (w < 2 || h < 2) return true;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const dt = Math.min(0.033, Math.max(0.008, (now - lastFrameTRef.current) / 1000));
    lastFrameTRef.current = now;

    const phase = phaseRef.current;
    const particles = particlesRef.current;
    const pointer = pointerRef.current;
    const animate = cfg.animate && !reducedMotion.current;
    const { cx, cy } = centerRef.current;

    // ── Intro finish ──
    if (phase === "intro") {
      const t = (now - introStartRef.current) / Math.max(1, introGatherMsRef.current);
      if (t >= 1) {
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          p.x = p.baseX;
          p.y = p.baseY;
          p.vx = 0;
          p.vy = 0;
          p.alpha = p.a;
        }
        phaseRef.current = "live";
        setPhase("live");
        // If user scrolled away mid-intro, free resources now (IO may not re-fire)
        if (pendingExitRef.current) {
          pendingExitRef.current = false;
          releaseResourcesRef.current();
          return false;
        }
      }
    }

    // ── Outro finish ──
    if (phase === "outro") {
      const t = (now - outroStartRef.current) / Math.max(1, outroMsRef.current);
      if (t >= 1) {
        releaseResourcesRef.current();
        return false;
      }
    }

    // Pointer velocity decay (live only)
    if (phase === "live" && pointer.active) {
      if (now - pointer.lastMoveT > 40) {
        const decay = Math.exp(-dt * 10);
        pointer.vx *= decay;
        pointer.vy *= decay;
        pointer.speed = Math.hypot(pointer.vx, pointer.vy);
        if (pointer.speed < 0.5) {
          pointer.vx = 0;
          pointer.vy = 0;
          pointer.speed = 0;
        }
      }
    }

    const ink = { r: cfg.inkR, g: cfg.inkG, b: cfg.inkB };
    const shadeBase = 1 - cfg.shadeMix;
    const radius = Math.max(8, cfg.hoverRadius);
    const radiusSq = radius * radius;
    const brushSpeed = Math.min(cfg.maxBrushSpeed, pointer.speed);
    const brushing =
      phase === "live" && pointer.active && brushSpeed > cfg.speedDeadzone && animate;
    const speedNorm = brushing
      ? (brushSpeed - cfg.speedDeadzone) /
        Math.max(1, cfg.maxBrushSpeed - cfg.speedDeadzone)
      : 0;
    const speedFactor = brushing ? Math.pow(Math.min(1, speedNorm), 0.85) : 0;
    const brushMag = speedFactor * brushSpeed * cfg.velocityGain;
    let dirX = 0;
    let dirY = 0;
    if (brushing && brushSpeed > 0.001) {
      dirX = pointer.vx / brushSpeed;
      dirY = pointer.vy / brushSpeed;
    }

    let stiffness = Math.max(0.05, cfg.settleStiffness);
    let damping = Math.max(0.05, cfg.settleDamping);
    if (phase === "live" && (brushing || now - lastBrushTRef.current < 480)) {
      stiffness = Math.max(0.05, cfg.brushStiffness);
      damping = Math.max(0.05, cfg.brushDamping);
    }
    const radialMix = Math.max(0, Math.min(1, cfg.radialMix));

    // Intro / outro progress (recompute after possible phase flip above)
    const currentPhase = phaseRef.current;
    let introT = 0;
    let introFadeT = 0;
    if (currentPhase === "intro") {
      introT = Math.min(
        1,
        Math.max(0, (now - introStartRef.current) / Math.max(1, introGatherMsRef.current))
      );
      introFadeT = Math.min(
        1,
        Math.max(0, (now - introStartRef.current) / Math.max(1, introFadeMsRef.current))
      );
      introFadeT = introFadeT * introFadeT * (3 - 2 * introFadeT);
    }
    let outroT = 0;
    if (currentPhase === "outro") {
      outroT = Math.min(
        1,
        Math.max(0, (now - outroStartRef.current) / Math.max(1, outroMsRef.current))
      );
      outroT = easeInOutCubic(outroT);
    }

    const g = easeOutCubic(introT);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];

      if (currentPhase === "intro") {
        // Pure timed tween — zero water physics
        p.x = p.startX + (p.baseX - p.startX) * g;
        p.y = p.startY + (p.baseY - p.startY) * g;
        p.vx = 0;
        p.vy = 0;
        p.alpha = p.a * introFadeT;
      } else if (currentPhase === "outro") {
        const scale = 1 + p.spread;
        const ex = cx + (p.baseX - cx) * scale;
        const ey = cy + (p.baseY - cy) * scale;
        p.x = p.startX + (ex - p.startX) * outroT;
        p.y = p.startY + (ey - p.startY) * outroT;
        p.vx = 0;
        p.vy = 0;
        p.alpha = p.a * (1 - outroT);
      } else if (currentPhase === "live" && animate) {
        if (brushing) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < radiusSq) {
            const dist = Math.sqrt(distSq) || 0.0001;
            const falloff = (1 - dist / radius) ** 2;
            let impulse = brushMag * falloff * p.scatter;
            if (impulse > cfg.maxImpulse) impulse = cfg.maxImpulse;
            const nx = dx / dist;
            const ny = dy / dist;
            p.vx += dirX * impulse * (1 - radialMix) + nx * impulse * radialMix;
            p.vy += dirY * impulse * (1 - radialMix) + ny * impulse * radialMix;
            lastBrushTRef.current = now;
          }
        }
        const ax = (p.baseX - p.x) * stiffness - p.vx * damping;
        const ay = (p.baseY - p.y) * stiffness - p.vy * damping;
        p.vx += ax * dt;
        p.vy += ay * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (
          !brushing &&
          Math.abs(p.x - p.baseX) < 0.04 &&
          Math.abs(p.y - p.baseY) < 0.04 &&
          Math.abs(p.vx) < 0.4 &&
          Math.abs(p.vy) < 0.4
        ) {
          p.x = p.baseX;
          p.y = p.baseY;
          p.vx = 0;
          p.vy = 0;
        }
        p.alpha = p.a;
      } else {
        p.x = p.baseX;
        p.y = p.baseY;
        p.alpha = p.a;
      }

      ctx.beginPath();
      if (cfg.useImageColor) {
        ctx.fillStyle = `rgba(${p.cr}, ${p.cg}, ${p.cb}, ${p.alpha})`;
      } else {
        const k = shadeBase + p.shade * cfg.shadeMix;
        ctx.fillStyle = `rgba(${Math.round(ink.r * k)}, ${Math.round(ink.g * k)}, ${Math.round(ink.b * k)}, ${p.alpha})`;
      }
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    return true;
  }, []);

  const loop = useCallback(
    (now: number) => {
      if (!runningRef.current) return;

      // Periodic off-screen safety net (IO can miss edges after fast scroll / HMR)
      if (
        (phaseRef.current === "live" || phaseRef.current === "intro") &&
        Math.floor(now / 250) !== Math.floor(lastFrameTRef.current / 250)
      ) {
        const wrap = wrapRef.current;
        if (wrap) {
          const rect = wrap.getBoundingClientRect();
          const vh = window.innerHeight || 1;
          const visible = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
          const ratio =
            rect.height < 2
              ? 0
              : Math.max(0, Math.min(1, Math.max(0, visible) / rect.height));
          if (ratio < exitRatioRef.current) {
            beginOutroRef.current();
            if (!runningRef.current) return;
          }
        }
      }

      const cont = paint(now);
      if (cont && runningRef.current) {
        rafRef.current = requestAnimationFrame(loop);
      }
    },
    [paint]
  );

  const startRuntime = useCallback(
    (withIntro: boolean) => {
      if (!imgReadyRef.current) return;

      // Already active — never re-fire intro
      if (phaseRef.current === "intro" || phaseRef.current === "live") return;

      // Interrupted outro → snap to finished live, no re-intro
      if (phaseRef.current === "outro") {
        cancelAnimationFrame(rafRef.current);
        const ps = particlesRef.current;
        for (let i = 0; i < ps.length; i++) {
          ps[i].x = ps[i].baseX;
          ps[i].y = ps[i].baseY;
          ps[i].vx = 0;
          ps[i].vy = 0;
          ps[i].alpha = ps[i].a;
        }
        phaseRef.current = "live";
        setPhase("live");
        setReady(true);
        runningRef.current = true;
        lastFrameTRef.current = performance.now();
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      // off → build + intro
      cancelAnimationFrame(rafRef.current);
      runningRef.current = false;
      visitIdRef.current += 1;
      const myVisit = visitIdRef.current;

      phaseRef.current = "intro"; // allow layoutAndBuild
      const built = layoutAndBuild();
      if (!built || myVisit !== visitIdRef.current) {
        phaseRef.current = "off";
        setPhase("off");
        return;
      }

      const cfg = configRef.current;
      const { w, h } = sizeRef.current;

      if (withIntro && cfg.animate && !reducedMotion.current) {
        armIntro(w, h, cfg);
        setPhase("intro");
      } else {
        phaseRef.current = "live";
        setPhase("live");
        const ps = particlesRef.current;
        for (let i = 0; i < ps.length; i++) {
          ps[i].x = ps[i].baseX;
          ps[i].y = ps[i].baseY;
          ps[i].alpha = ps[i].a;
        }
      }

      // Paint first intro frame WHILE still opacity:0, then reveal
      lastFrameTRef.current = performance.now();
      paint(performance.now());
      runningRef.current = true;
      setReady(true);
      rafRef.current = requestAnimationFrame(loop);
    },
    [armIntro, layoutAndBuild, loop, paint]
  );
  startRuntimeRef.current = startRuntime;

  const beginOutro = useCallback(() => {
    if (!runningRef.current) {
      releaseResources();
      return;
    }
    if (phaseRef.current === "off") {
      releaseResources();
      return;
    }
    if (phaseRef.current === "outro") return;
    // Mid-intro exit: hard release (don't keep ~10k particles while waiting for intro)
    if (phaseRef.current === "intro") {
      pendingExitRef.current = true;
      releaseResources();
      return;
    }
    const cfg = configRef.current;
    if (!cfg.animate || reducedMotion.current || particlesRef.current.length === 0) {
      releaseResources();
      return;
    }
    pointerRef.current = emptyPointer();
    armOutro(cfg);
    setPhase("outro");
  }, [armOutro, releaseResources]);
  beginOutroRef.current = beginOutro;

  // Image load
  useEffect(() => {
    reducedMotion.current =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let cancelled = false;
    imgReadyRef.current = false;
    const img = new Image();
    img.decoding = "async";
    img.src = src;
    imgRef.current = img;

    const onReady = () => {
      if (cancelled) return;
      imgReadyRef.current = true;
    };

    if (img.complete && img.naturalWidth) onReady();
    else {
      img.onload = onReady;
      img.onerror = () => {
        imgReadyRef.current = false;
      };
    }

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
      releaseResourcesRef.current();
      imgRef.current = null;
      imgReadyRef.current = false;
    };
  }, [src]);

  // Rebuild sampling only while live
  useEffect(() => {
    if (phaseRef.current !== "live" || !runningRef.current) return;
    if (!layoutAndBuild()) return;
    const ps = particlesRef.current;
    for (let i = 0; i < ps.length; i++) {
      ps[i].x = ps[i].baseX;
      ps[i].y = ps[i].baseY;
      ps[i].alpha = ps[i].a;
      ps[i].vx = 0;
      ps[i].vy = 0;
    }
  }, [sampleKey, layoutAndBuild]);

  // Visibility gate — stable deps only
  useEffect(() => {
    const wrap = wrapRef.current;
    const enterRatio = Math.min(0.95, Math.max(0.2, visibleRatio));
    // Stay active until mostly gone — avoids intro→outro thrash while scrolling in
    const exitRatio = Math.max(0.08, enterRatio * 0.35);
    enterRatioRef.current = enterRatio;
    exitRatioRef.current = exitRatio;

    const measureRatio = () => {
      if (!wrap) return 0;
      const rect = wrap.getBoundingClientRect();
      // Not laid out yet — never treat as visible (avoids boot-time false enters)
      if (rect.width < 2 || rect.height < 2) return 0;
      const vh = window.innerHeight || 1;
      const visible = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
      if (visible <= 0) return 0;
      return Math.max(0, Math.min(1, visible / Math.max(1, rect.height)));
    };

    const tryEnter = () => {
      if (!imgReadyRef.current) return;
      // Double-check visibility — IO thresholds can be stale after fast scroll
      if (measureRatio() < enterRatio - 0.001) return;
      pendingExitRef.current = false;
      startRuntimeRef.current(true);
    };

    const tryExit = () => {
      pendingExitRef.current = true;
      beginOutroRef.current();
    };

    if (!wrap || typeof IntersectionObserver === "undefined") {
      // No IO: only start if currently in view (never auto-start off-screen)
      const id = window.setInterval(() => {
        if (!imgReadyRef.current) return;
        window.clearInterval(id);
        if (measureRatio() >= enterRatio - 0.001) tryEnter();
      }, 50);
      return () => window.clearInterval(id);
    }

    let wasEnough = false;

    const applyVisibility = (r: number, isIntersecting: boolean) => {
      if (!wasEnough && isIntersecting && r >= enterRatio - 0.001) {
        wasEnough = true;
        pendingExitRef.current = false;
        if (imgReadyRef.current) tryEnter();
        else {
          const wait = window.setInterval(() => {
            if (imgReadyRef.current) {
              window.clearInterval(wait);
              // Re-check — user may have scrolled away while image loaded
              if (measureRatio() >= enterRatio - 0.001) tryEnter();
              else wasEnough = false;
            }
          }, 40);
          window.setTimeout(() => window.clearInterval(wait), 8000);
        }
      } else if (wasEnough && r < exitRatio) {
        wasEnough = false;
        tryExit();
      } else if (
        // Safety: active runtime but no longer in view (missed IO edge)
        !wasEnough &&
        r < exitRatio &&
        (phaseRef.current === "intro" ||
          phaseRef.current === "live" ||
          phaseRef.current === "outro")
      ) {
        tryExit();
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        applyVisibility(entry.intersectionRatio, entry.isIntersecting);
      },
      {
        root: null,
        rootMargin: "0px",
        threshold: [0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.55, 0.6, 0.7, 0.85, 1],
      }
    );

    io.observe(wrap);

    // Initial check after layout (IO may not re-emit if already visible on remount)
    const boot = () => {
      const r = measureRatio();
      applyVisibility(r, r > 0);
    };
    requestAnimationFrame(boot);
    const bootTimer = window.setTimeout(boot, 150);

    // When image finishes loading later, re-check enter only if still in view
    const imgPoll = window.setInterval(() => {
      if (!imgReadyRef.current) return;
      const r = measureRatio();
      if (r >= enterRatio - 0.001 && phaseRef.current === "off") {
        wasEnough = true;
        tryEnter();
      } else if (r < exitRatio && phaseRef.current !== "off") {
        wasEnough = false;
        tryExit();
      }
    }, 120);

    // Scroll/resize force-check — catches cases where IO doesn't re-emit
    let scrollRaf = 0;
    const onScrollOrResize = () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        const r = measureRatio();
        applyVisibility(r, r > 0);
      });
    };
    window.addEventListener("scroll", onScrollOrResize, { passive: true, capture: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });

    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(imgPoll);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      io.disconnect();
      liveParticleStats.delete(instanceIdRef.current);
      releaseResourcesRef.current();
    };
  }, [visibleRatio]);

  // Resize only in live
  useEffect(() => {
    if (phase !== "live") return;
    let lastW = 0;
    let lastH = 0;
    const onResize = () => {
      if (phaseRef.current !== "live") return;
      const wrap = wrapRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      if (Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 2 && lastW > 0) return;
      lastW = w;
      lastH = h;
      if (!layoutAndBuild()) return;
      const ps = particlesRef.current;
      for (let i = 0; i < ps.length; i++) {
        ps[i].x = ps[i].baseX;
        ps[i].y = ps[i].baseY;
        ps[i].alpha = ps[i].a;
        ps[i].vx = 0;
        ps[i].vy = 0;
      }
    };
    window.addEventListener("resize", onResize);
    const ro =
      typeof ResizeObserver !== "undefined" && wrapRef.current
        ? new ResizeObserver(onResize)
        : null;
    if (ro && wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect();
      lastW = Math.floor(rect.width);
      lastH = Math.floor(rect.height);
      ro.observe(wrapRef.current);
    }
    return () => {
      window.removeEventListener("resize", onResize);
      ro?.disconnect();
    };
  }, [phase, layoutAndBuild]);

  const updatePointer = (clientX: number, clientY: number, isActive: boolean) => {
    if (phaseRef.current !== "live") return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    // Canvas origin is shifted by scatter bleed relative to the wrap
    const x = clientX - rect.left + sizeRef.current.bleedL;
    const y = clientY - rect.top + sizeRef.current.bleedT;
    const p = pointerRef.current;
    const now = performance.now();

    if (isActive) {
      if (p.lastT > 0) {
        const dt = Math.max(0.001, (now - p.lastT) / 1000);
        const rawVx = (x - p.lastX) / dt;
        const rawVy = (y - p.lastY) / dt;
        const moved = Math.hypot(x - p.lastX, y - p.lastY);
        if (moved > 0.15) {
          const blend = 1 - Math.exp(-dt * 18);
          p.vx += (rawVx - p.vx) * blend;
          p.vy += (rawVy - p.vy) * blend;
          p.speed = Math.hypot(p.vx, p.vy);
          p.lastMoveT = now;
        }
      } else {
        p.lastMoveT = now;
      }
      p.x = x;
      p.y = y;
      p.active = true;
      p.lastX = x;
      p.lastY = y;
      p.lastT = now;
    } else {
      pointerRef.current = emptyPointer();
    }
  };

  const onPointerMove = (e: React.PointerEvent) => updatePointer(e.clientX, e.clientY, true);
  const onPointerLeave = () => updatePointer(0, 0, false);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (phaseRef.current !== "live") return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const cx = e.clientX - rect.left + sizeRef.current.bleedL;
    const cy = e.clientY - rect.top + sizeRef.current.bleedT;
    updatePointer(e.clientX, e.clientY, true);

    const cfg = configRef.current;
    if (!cfg.animate || reducedMotion.current) return;
    const radius = Math.max(8, cfg.hoverRadius);
    const radiusSq = radius * radius;
    const peakMag =
      cfg.maxBrushSpeed * cfg.velocityGain * Math.max(0.2, cfg.clickBoost);
    const particles = particlesRef.current;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const dx = p.x - cx;
      const dy = p.y - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq >= radiusSq || distSq < 0.0001) continue;
      const dist = Math.sqrt(distSq);
      const falloff = (1 - dist / radius) ** 2;
      let impulse = peakMag * falloff * p.scatter;
      const cap = cfg.maxImpulse * Math.max(1, cfg.clickBoost);
      if (impulse > cap) impulse = cap;
      p.vx += (dx / dist) * impulse;
      p.vy += (dy / dist) * impulse;
    }
    lastBrushTRef.current = performance.now();
  };

  const isOn = phase !== "off";

  return (
    <div
      ref={wrapRef}
      className={`particle-portrait ${ready ? "is-ready" : ""} ${!isOn ? "is-dormant" : ""} ${className}`.trim()}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onPointerEnter={onPointerMove}
      onPointerDown={onPointerDown}
      data-phase={phase}
    >
      <canvas
        ref={canvasRef}
        className="particle-portrait-canvas"
        role="img"
        aria-label={alt || undefined}
      />
    </div>
  );
}
