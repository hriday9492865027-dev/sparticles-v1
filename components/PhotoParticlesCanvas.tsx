"use client";

/**
 * Adapted from ThorOdinson246/photo-particles (MIT License)
 * https://github.com/ThorOdinson246/photo-particles
 *
 * Renders tens of thousands of tiny, true-color HD particles using a fast
 * ImageData pixel buffer for silky-smooth 60 FPS motion, a slow multi-shape
 * morph intro, gentle orbital drift, and click/drag scatter physics.
 */

import { useEffect, useRef } from "react";
import { DEFAULT_PARTICLE_CONFIG, type ParticleConfig } from "./particleConfig";
import {
  computeIdleOffset,
  createFormationMorph,
  getMorphTarget,
  type FormationMorph,
} from "./formationShapes";

type PhotoParticlesCanvasProps = {
  src: string;
  alt?: string;
  config?: Partial<ParticleConfig>;
  onStats?: (stats: { count: number; width: number; height: number }) => void;
};

type HDParticle = {
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  r: number;
  g: number;
  b: number;
  a: number;
  size: number;
  orbitAngle: number;
  orbitOffset: number;
};

const MAX_PARTICLES = 48000;
const BASE_SAMPLE_DIM = 240;

export function PhotoParticlesCanvas({
  src,
  alt = "",
  config: configPartial,
  onStats,
}: PhotoParticlesCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const configRef = useRef<ParticleConfig>({ ...DEFAULT_PARTICLE_CONFIG, ...configPartial });
  configRef.current = { ...DEFAULT_PARTICLE_CONFIG, ...configPartial };
  const onStatsRef = useRef(onStats);
  onStatsRef.current = onStats;

  const rebuildKey = [
    src,
    configRef.current.particleSamplingStep,
    configRef.current.particleBaseRadius,
    configRef.current.brightnessSizeScale,
    configRef.current.opacity,
    configRef.current.circularMask,
    configRef.current.overflowPadding,
  ].join("|");

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;
    let animationId: number | null = null;
    let visible = true;
    let particles: HDParticle[] = [];
    let isDragging = false;
    let touchX = 0;
    let touchY = 0;
    let touchForce = 0;
    let loadedImg: HTMLImageElement | null = null;
    let firstBuild = true;
    let morph: FormationMorph | null = null;
    let morphCx = 0;
    let morphCy = 0;
    let canvasW = 0;
    let canvasH = 0;
    let frameData: ImageData | null = null;

    const buildParticles = () => {
      if (!loadedImg || !loadedImg.naturalWidth || !loadedImg.naturalHeight) return;
      const rect = wrap.getBoundingClientRect();
      const wrapW = Math.max(100, Math.floor(rect.width));
      const wrapH = Math.max(100, Math.floor(rect.height));
      const cfg = configRef.current;
      const padding = Math.max(0, cfg.overflowPadding);

      canvasW = wrapW + padding * 2;
      canvasH = wrapH + padding * 2;
      canvas.width = canvasW;
      canvas.height = canvasH;
      canvas.style.position = "absolute";
      canvas.style.left = `${-padding}px`;
      canvas.style.top = `${-padding}px`;
      canvas.style.width = `${canvasW}px`;
      canvas.style.height = `${canvasH}px`;
      canvas.style.maxWidth = "none";
      canvas.style.maxHeight = "none";
      frameData = ctx.createImageData(canvasW, canvasH);

      const ir = loadedImg.naturalWidth / loadedImg.naturalHeight;
      let sampleW = BASE_SAMPLE_DIM;
      let sampleH = BASE_SAMPLE_DIM;
      if (cfg.circularMask) {
        sampleW = 210;
        sampleH = 210;
      } else if (ir >= 1) {
        sampleW = BASE_SAMPLE_DIM;
        sampleH = Math.max(60, Math.round(BASE_SAMPLE_DIM / ir));
      } else {
        sampleH = BASE_SAMPLE_DIM;
        sampleW = Math.max(60, Math.round(BASE_SAMPLE_DIM * ir));
      }

      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = sampleW;
      tempCanvas.height = sampleH;
      const tempCtx = tempCanvas.getContext("2d", { willReadFrequently: true });
      if (!tempCtx) return;

      tempCtx.clearRect(0, 0, sampleW, sampleH);
      if (cfg.circularMask) {
        tempCtx.save();
        tempCtx.beginPath();
        tempCtx.arc(sampleW / 2, sampleH / 2, sampleW / 2, 0, Math.PI * 2);
        tempCtx.clip();
        if (ir > 1) {
          const sx = (loadedImg.naturalWidth - loadedImg.naturalHeight) / 2;
          tempCtx.drawImage(
            loadedImg,
            sx,
            0,
            loadedImg.naturalHeight,
            loadedImg.naturalHeight,
            0,
            0,
            sampleW,
            sampleH
          );
        } else {
          const sy = (loadedImg.naturalHeight - loadedImg.naturalWidth) / 2;
          tempCtx.drawImage(
            loadedImg,
            0,
            sy,
            loadedImg.naturalWidth,
            loadedImg.naturalWidth,
            0,
            0,
            sampleW,
            sampleH
          );
        }
        tempCtx.restore();
      } else {
        tempCtx.drawImage(loadedImg, 0, 0, sampleW, sampleH);
      }

      const imageData = tempCtx.getImageData(0, 0, sampleW, sampleH).data;
      const centerX = canvasW / 2;
      const centerY = canvasH / 2;

      let displayW = wrapW;
      let displayH = wrapH;
      if (cfg.circularMask) {
        const d = Math.min(wrapW, wrapH);
        displayW = d;
        displayH = d;
      } else {
        const cr = wrapW / wrapH;
        if (ir > cr) {
          displayW = wrapW;
          displayH = wrapW / ir;
        } else {
          displayH = wrapH;
          displayW = wrapH * ir;
        }
      }

      const step = Math.max(1, Math.round(cfg.particleSamplingStep));
      const estCount = Math.ceil(sampleW / step) * Math.ceil(sampleH / step);
      const stride = estCount > MAX_PARTICLES ? Math.ceil(Math.sqrt(estCount / MAX_PARTICLES)) : 1;
      const finalStep = step * stride;
      const alphaByte = Math.round(Math.min(1, Math.max(0.05, cfg.opacity)) * 255);

      const next: HDParticle[] = [];
      for (let y = 0; y < sampleH; y += finalStep) {
        for (let x = 0; x < sampleW; x += finalStep) {
          const idx = (y * sampleW + x) * 4;
          const a = imageData[idx + 3];
          if (a < 35) continue;

          if (cfg.circularMask) {
            const relX = (x - sampleW / 2) / (sampleW / 2);
            const relY = (y - sampleH / 2) / (sampleH / 2);
            if (Math.hypot(relX, relY) > 0.96) continue;
          }

          const r = imageData[idx];
          const g = imageData[idx + 1];
          const b = imageData[idx + 2];
          const homeX = centerX + ((x + 0.5) / sampleW - 0.5) * displayW;
          const homeY = centerY + ((y + 0.5) / sampleH - 0.5) * displayH;

          const brightness = (r + g + b) / 3 / 255;
          const size = Math.max(
            1,
            Math.min(
              4,
              Math.round((cfg.particleBaseRadius + brightness * cfg.brightnessSizeScale) * 1.4)
            )
          );

          const startX = firstBuild ? centerX + (homeX - centerX) * 1.45 : homeX;
          const startY = firstBuild ? centerY + (homeY - centerY) * 1.45 : homeY;

          next.push({
            x: startX,
            y: startY,
            homeX,
            homeY,
            vx: 0,
            vy: 0,
            r,
            g,
            b,
            a: Math.min(alphaByte, a),
            size,
            orbitAngle: Math.random() * Math.PI * 2,
            orbitOffset: 0.45 + Math.random() * 0.9,
          });
        }
      }

      const shouldMorph = firstBuild;
      firstBuild = false;
      particles = next;
      morphCx = centerX;
      morphCy = centerY;
      morph =
        shouldMorph && particles.length > 0
          ? createFormationMorph(particles.length, centerX, centerY, displayW, displayH)
          : null;
      onStatsRef.current?.({
        count: particles.length,
        width: wrapW,
        height: wrapH,
      });
    };

    const applyTouchForce = (cfg: ParticleConfig) => {
      if (isDragging) {
        touchForce = Math.min(cfg.touchMaxForce, touchForce + 1.0);
      } else {
        touchForce *= 0.88;
      }

      if (touchForce > 0.1) {
        const radius = Math.max(10, cfg.touchInfluenceRadius);
        const radiusSq = radius * radius;
        const len = particles.length;
        for (let i = 0; i < len; i++) {
          const p = particles[i];
          const dx = p.x - touchX;
          const dy = p.y - touchY;
          const distSq = dx * dx + dy * dy;
          if (distSq < radiusSq && distSq > 0.01) {
            const distance = Math.sqrt(distSq);
            const normalized = distance / radius;
            const forceMag = Math.pow(1 - normalized, 2.5) * touchForce * 0.9;
            p.vx += (dx / distance) * forceMag;
            p.vy += (dy / distance) * forceMag;
          }
        }
      }
    };

    const animate = () => {
      if (cancelled || !visible) {
        animationId = null;
        return;
      }
      if (frameData && canvasW > 0 && canvasH > 0) {
        const data = frameData.data;
        data.fill(0);

        const now = performance.now();
        const cfg = configRef.current;
        const len = particles.length;
        const margin = 4;

        if (morph) {
          let stillMorphing = false;
          for (let i = 0; i < len; i++) {
            const p = particles[i];
            const target = getMorphTarget(morph, now, i, p.homeX, p.homeY, morphCx, morphCy);
            if (target) {
              stillMorphing = true;
              // Slow, silky glide toward each shape
              p.x += (target.x - p.x) * 0.09;
              p.y += (target.y - p.y) * 0.09;
              p.vx = 0;
              p.vy = 0;
            } else {
              p.x = p.homeX;
              p.y = p.homeY;
            }

            const px = ~~p.x;
            const py = ~~p.y;
            const sz = p.size;
            const sx = px < 0 ? 0 : px;
            const sy = py < 0 ? 0 : py;
            const ex = px + sz > canvasW ? canvasW : px + sz;
            const ey = py + sz > canvasH ? canvasH : py + sz;
            for (let yy = sy; yy < ey; yy++) {
              let rowIdx = (yy * canvasW + sx) * 4;
              for (let xx = sx; xx < ex; xx++) {
                data[rowIdx] = p.r;
                data[rowIdx + 1] = p.g;
                data[rowIdx + 2] = p.b;
                data[rowIdx + 3] = p.a;
                rowIdx += 4;
              }
            }
          }
          if (!stillMorphing) morph = null;
        } else {
          applyTouchForce(cfg);
          const spring = cfg.springConstant;
          const friction = cfg.friction;
          const orbitSpeed = cfg.orbitSpeed * 0.01;
          const orbitRadius = cfg.orbitRadius;
          const idleMode = cfg.idleAnimation;
          const tSec = now * 0.001;
          const offset = { x: 0, y: 0 };

          for (let i = 0; i < len; i++) {
            const p = particles[i];
            computeIdleOffset(idleMode, tSec, p.homeX, p.homeY, morphCx, morphCy, i, offset);
            const orbitR = orbitRadius * p.orbitOffset;
            const orbitX = p.homeX + offset.x + Math.cos(p.orbitAngle) * orbitR;
            const orbitY = p.homeY + offset.y + Math.sin(p.orbitAngle) * orbitR;
            p.orbitAngle += orbitSpeed;

            p.vx += (orbitX - p.x) * spring;
            p.vy += (orbitY - p.y) * spring;
            p.x += p.vx;
            p.y += p.vy;

            if (p.x < margin) {
              p.x = margin;
              p.vx *= -0.75;
            } else if (p.x > canvasW - margin) {
              p.x = canvasW - margin;
              p.vx *= -0.75;
            }
            if (p.y < margin) {
              p.y = margin;
              p.vy *= -0.75;
            } else if (p.y > canvasH - margin) {
              p.y = canvasH - margin;
              p.vy *= -0.75;
            }

            p.vx *= friction;
            p.vy *= friction;

            const px = ~~p.x;
            const py = ~~p.y;
            const sz = p.size;
            const sx = px < 0 ? 0 : px;
            const sy = py < 0 ? 0 : py;
            const ex = px + sz > canvasW ? canvasW : px + sz;
            const ey = py + sz > canvasH ? canvasH : py + sz;
            for (let yy = sy; yy < ey; yy++) {
              let rowIdx = (yy * canvasW + sx) * 4;
              for (let xx = sx; xx < ex; xx++) {
                data[rowIdx] = p.r;
                data[rowIdx + 1] = p.g;
                data[rowIdx + 2] = p.b;
                data[rowIdx + 3] = p.a;
                rowIdx += 4;
              }
            }
          }
        }

        ctx.putImageData(frameData, 0, 0);
      }

      animationId = requestAnimationFrame(animate);
    };

    const setPointerFromEvent = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      touchX = clientX - rect.left;
      touchY = clientY - rect.top;
    };

    const onMouseDown = (e: MouseEvent) => {
      setPointerFromEvent(e.clientX, e.clientY);
      isDragging = true;
      canvas.style.cursor = "grabbing";
    };
    const onMouseUp = () => {
      isDragging = false;
      canvas.style.cursor = "grab";
    };
    const onMouseMove = (e: MouseEvent) => {
      if (isDragging) setPointerFromEvent(e.clientX, e.clientY);
    };
    const onMouseLeave = () => {
      isDragging = false;
      canvas.style.cursor = "grab";
    };

    const onTouchStart = (e: TouchEvent) => {
      if (!e.touches[0]) return;
      e.preventDefault();
      setPointerFromEvent(e.touches[0].clientX, e.touches[0].clientY);
      isDragging = true;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!e.touches[0]) return;
      e.preventDefault();
      if (isDragging) setPointerFromEvent(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onTouchEnd = () => {
      isDragging = false;
    };

    canvas.style.cursor = "grab";
    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseleave", onMouseLeave);
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);

    const onResize = () => {
      if (loadedImg) buildParticles();
    };
    window.addEventListener("resize", onResize);

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const nowVisible = entries[0] ? entries[0].isIntersecting : true;
              if (nowVisible === visible) return;
              visible = nowVisible;
              if (nowVisible && animationId === null && particles.length > 0) {
                animate();
              } else if (!nowVisible && animationId !== null) {
                cancelAnimationFrame(animationId);
                animationId = null;
              }
            },
            { threshold: 0 }
          )
        : null;
    observer?.observe(wrap);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      loadedImg = img;
      buildParticles();
      if (particles.length > 0 && visible) animate();
    };
    img.src = src;

    return () => {
      cancelled = true;
      if (animationId !== null) cancelAnimationFrame(animationId);
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("mouseup", onMouseUp);
      canvas.removeEventListener("mousedown", onMouseDown);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mouseleave", onMouseLeave);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
      img.onload = null;
    };
  }, [rebuildKey]);

  return (
    <div ref={wrapRef} style={{ width: "100%", height: "100%", position: "relative" }}>
      <canvas ref={canvasRef} role="img" aria-label={alt || undefined} />
    </div>
  );
}
