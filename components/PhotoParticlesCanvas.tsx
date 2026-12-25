"use client";

/**
 * Adapted from ThorOdinson246/photo-particles (MIT License)
 * https://github.com/ThorOdinson246/photo-particles
 *
 * Converts an uploaded photo into an interactive colored particle cloud
 * with O(n) spring-to-home physics, gentle orbital drift, and click/drag repulsion.
 */

import { useEffect, useRef } from "react";
import { DEFAULT_PARTICLE_CONFIG, type ParticleConfig } from "./particleConfig";
import {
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

class PhotoParticle {
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  radius: number;
  color: string;
  vx: number;
  vy: number;
  orbitAngle: number;
  orbitOffset: number;
  maxSpeed = 30;
  minDesiredSpeed = 0.01;

  constructor(
    x: number,
    y: number,
    radius: number,
    color: string,
    homeX: number,
    homeY: number
  ) {
    this.x = x;
    this.y = y;
    this.homeX = homeX;
    this.homeY = homeY;
    this.radius = radius;
    this.color = color;
    this.vx = (Math.random() - 0.5) * 0.2;
    this.vy = (Math.random() - 0.5) * 0.2;
    this.orbitAngle = Math.random() * Math.PI * 2;
    this.orbitOffset = 0.5 + Math.random();
  }

  update(canvasWidth: number, canvasHeight: number, cfg: ParticleConfig) {
    const orbitR = cfg.orbitRadius * this.orbitOffset;
    const orbitX = this.homeX + Math.cos(this.orbitAngle) * orbitR;
    const orbitY = this.homeY + Math.sin(this.orbitAngle) * orbitR;
    this.orbitAngle += cfg.orbitSpeed * 0.01;

    const dx = this.x - orbitX;
    const dy = this.y - orbitY;

    this.vx += -dx * cfg.springConstant;
    this.vy += -dy * cfg.springConstant;

    this.x += this.vx;
    this.y += this.vy;

    // Bouncy boundary containment
    const margin = 5;
    if (this.x - this.radius < margin) {
      this.x = margin + this.radius;
      this.vx *= -0.8;
    }
    if (this.x + this.radius > canvasWidth - margin) {
      this.x = canvasWidth - margin - this.radius;
      this.vx *= -0.8;
    }
    if (this.y - this.radius < margin) {
      this.y = margin + this.radius;
      this.vy *= -0.8;
    }
    if (this.y + this.radius > canvasHeight - margin) {
      this.y = canvasHeight - margin - this.radius;
      this.vy *= -0.8;
    }

    this.vx *= cfg.friction;
    this.vy *= cfg.friction;

    const currentSpeed = Math.hypot(this.vx, this.vy);
    if (currentSpeed < this.minDesiredSpeed) {
      this.vx += (Math.random() - 0.5) * 0.001;
      this.vy += (Math.random() - 0.5) * 0.001;
    }
    if (currentSpeed > this.maxSpeed) {
      this.vx = (this.vx / currentSpeed) * this.maxSpeed;
      this.vy = (this.vy / currentSpeed) * this.maxSpeed;
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.beginPath();
    ctx.fillStyle = this.color;
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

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
    let particles: PhotoParticle[] = [];
    let isDragging = false;
    let touchX = 0;
    let touchY = 0;
    let touchForce = 0;
    let loadedImg: HTMLImageElement | null = null;
    let firstBuild = true;
    let morph: FormationMorph | null = null;
    let morphCx = 0;
    let morphCy = 0;

    const sampleSize = 140;

    const buildParticles = () => {
      if (!loadedImg || !loadedImg.naturalWidth || !loadedImg.naturalHeight) return;
      const rect = wrap.getBoundingClientRect();
      const wrapW = Math.max(100, Math.floor(rect.width));
      const wrapH = Math.max(100, Math.floor(rect.height));
      const cfg = configRef.current;
      const padding = Math.max(0, cfg.overflowPadding);

      const canvasW = wrapW + padding * 2;
      const canvasH = wrapH + padding * 2;
      canvas.width = canvasW;
      canvas.height = canvasH;
      canvas.style.position = "absolute";
      canvas.style.left = `${-padding}px`;
      canvas.style.top = `${-padding}px`;
      canvas.style.width = `${canvasW}px`;
      canvas.style.height = `${canvasH}px`;
      canvas.style.maxWidth = "none";
      canvas.style.maxHeight = "none";

      const tempCanvas = document.createElement("canvas");
      const tempCtx = tempCanvas.getContext("2d", { willReadFrequently: true });
      if (!tempCtx) return;

      const ir = loadedImg.naturalWidth / loadedImg.naturalHeight;
      let sampleW = sampleSize;
      let sampleH = sampleSize;
      if (cfg.circularMask) {
        sampleW = 120;
        sampleH = 120;
      } else if (ir >= 1) {
        sampleW = sampleSize;
        sampleH = Math.max(40, Math.round(sampleSize / ir));
      } else {
        sampleH = sampleSize;
        sampleW = Math.max(40, Math.round(sampleSize * ir));
      }

      tempCanvas.width = sampleW;
      tempCanvas.height = sampleH;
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
      const scaleFactor = cfg.circularMask ? 0.85 : Math.min(1.15, (displayW / sampleW) * 0.28);
      const next: PhotoParticle[] = [];

      for (let y = 0; y < sampleH; y += step) {
        for (let x = 0; x < sampleW; x += step) {
          const idx = (y * sampleW + x) * 4;
          const r = imageData[idx];
          const g = imageData[idx + 1];
          const b = imageData[idx + 2];
          const a = imageData[idx + 3];

          if (a < 50) continue;

          if (cfg.circularMask) {
            const relX = (x - sampleW / 2) / (sampleW / 2);
            const relY = (y - sampleH / 2) / (sampleH / 2);
            if (Math.hypot(relX, relY) > 0.95) continue;
          }

          const homeX = centerX + ((x + 0.5) / sampleW - 0.5) * displayW;
          const homeY = centerY + ((y + 0.5) / sampleH - 0.5) * displayH;

          const brightness = (r + g + b) / 3;
          const radius = Math.max(
            0.4,
            (cfg.particleBaseRadius + (brightness / 255) * cfg.brightnessSizeScale) *
              scaleFactor
          );
          const color = `rgba(${r}, ${g}, ${b}, ${cfg.opacity})`;

          // On first build / replay, scatter gently from center so particles gather in
          let startX = homeX;
          let startY = homeY;
          if (firstBuild) {
            const spread = 1.18 + Math.random() * 0.28;
            startX = centerX + (homeX - centerX) * spread;
            startY = centerY + (homeY - centerY) * spread;
          }

          next.push(new PhotoParticle(startX, startY, radius, color, homeX, homeY));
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

    const applyTouchForce = () => {
      const cfg = configRef.current;
      if (isDragging) {
        touchForce = Math.min(cfg.touchMaxForce, touchForce + 1.2);
      } else {
        touchForce *= 0.88;
      }

      if (touchForce > 0.1) {
        const radius = Math.max(10, cfg.touchInfluenceRadius);
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const dx = p.x - touchX;
          const dy = p.y - touchY;
          const distance = Math.hypot(dx, dy);
          if (distance < radius && distance > 0) {
            const normalized = distance / radius;
            const forceMag = Math.pow(1 - normalized, 2.5) * touchForce * 1.2;
            const nx = dx / distance;
            const ny = dy / distance;
            p.vx += nx * forceMag;
            p.vy += ny * forceMag;
          }
        }
      }
    };

    const animate = () => {
      if (cancelled || !visible) {
        animationId = null;
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const now = performance.now();
      const cfg = configRef.current;
      const w = canvas.width;
      const h = canvas.height;

      if (morph) {
        let stillMorphing = false;
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const target = getMorphTarget(morph, now, i, p.homeX, p.homeY, morphCx, morphCy);
          if (target) {
            stillMorphing = true;
            p.x += (target.x - p.x) * 0.22;
            p.y += (target.y - p.y) * 0.22;
            p.vx = 0;
            p.vy = 0;
          } else {
            p.x = p.homeX;
            p.y = p.homeY;
          }
          p.draw(ctx);
        }
        if (!stillMorphing) morph = null;
      } else {
        applyTouchForce();
        for (let i = 0; i < particles.length; i++) {
          particles[i].update(w, h, cfg);
          particles[i].draw(ctx);
        }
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
