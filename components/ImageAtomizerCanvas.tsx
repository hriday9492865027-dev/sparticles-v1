"use client";

/**
 * Adapted from elliottprogrammer/image-atomizer-js (MIT License)
 * https://github.com/elliottprogrammer/image-atomizer-js
 *
 * Explodes an image into colored pixel particles rendered via ImageData,
 * gracefully gathering into the original photo and repelling from the pointer.
 */

import { useEffect, useRef } from "react";
import { DEFAULT_PARTICLE_CONFIG, type ParticleConfig } from "./particleConfig";
import {
  computeIdleOffset,
  createFormationMorph,
  getMorphTarget,
  type FormationMorph,
} from "./formationShapes";

type ImageAtomizerCanvasProps = {
  src: string;
  alt?: string;
  config?: Partial<ParticleConfig>;
  onStats?: (stats: { count: number; width: number; height: number }) => void;
};

type AtomParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravityX: number;
  gravityY: number;
  r: number;
  g: number;
  b: number;
  a: number;
};

function parseHexColor(color: string): [number, number, number, number] {
  const clean = color.trim();
  const full = /^#([\da-fA-F]{2})([\da-fA-F]{2})([\da-fA-F]{2})$/.exec(clean);
  if (full) {
    return [parseInt(full[1], 16), parseInt(full[2], 16), parseInt(full[3], 16), 255];
  }
  const short = /^#([\da-fA-F])([\da-fA-F])([\da-fA-F])$/.exec(clean);
  if (short) {
    return [
      parseInt(short[1], 16) * 17,
      parseInt(short[2], 16) * 17,
      parseInt(short[3], 16) * 17,
      255,
    ];
  }
  return [255, 255, 255, 255];
}

function shuffleInPlace<T>(arr: T[]) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

export function ImageAtomizerCanvas({
  src,
  alt = "",
  config: configPartial,
  onStats,
}: ImageAtomizerCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const configRef = useRef<ParticleConfig>({ ...DEFAULT_PARTICLE_CONFIG, ...configPartial });
  configRef.current = { ...DEFAULT_PARTICLE_CONFIG, ...configPartial };
  const onStatsRef = useRef(onStats);
  onStatsRef.current = onStats;

  const rebuildKey = [
    src,
    configRef.current.atomizerGap,
    configRef.current.atomizerSize,
    configRef.current.atomizerMonochrome,
    configRef.current.atomizerColor,
  ].join("|");

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelled = false;
    let rafId = 0;
    let cw = 0;
    let ch = 0;
    let mx = -9999;
    let my = -9999;
    let particles: AtomParticle[] = [];
    let loadedImg: HTMLImageElement | null = null;
    let firstBuild = true;
    let frameData: ImageData | null = null;
    let morph: FormationMorph | null = null;
    let morphCx = 0;
    let morphCy = 0;

    const buildParticles = () => {
      if (!loadedImg || !loadedImg.naturalWidth || !loadedImg.naturalHeight) return;
      const rect = wrap.getBoundingClientRect();
      cw = Math.max(100, Math.floor(rect.width));
      ch = Math.max(100, Math.floor(rect.height));

      canvas.width = cw;
      canvas.height = ch;
      canvas.style.width = `${cw}px`;
      canvas.style.height = `${ch}px`;
      canvas.style.position = "static";
      frameData = ctx.createImageData(cw, ch);

      const ir = loadedImg.naturalWidth / loadedImg.naturalHeight;
      const cr = cw / ch;
      let drawW = cw;
      let drawH = ch;
      if (ir > cr) {
        drawW = cw;
        drawH = Math.max(1, Math.floor(cw / ir));
      } else {
        drawH = ch;
        drawW = Math.max(1, Math.floor(ch * ir));
      }

      // Cap sampled resolution slightly so very large screens stay responsive
      const srcCanv = document.createElement("canvas");
      srcCanv.width = drawW;
      srcCanv.height = drawH;
      const srcCtx = srcCanv.getContext("2d", { willReadFrequently: true });
      if (!srcCtx) return;

      srcCtx.clearRect(0, 0, drawW, drawH);
      srcCtx.drawImage(loadedImg, 0, 0, drawW, drawH);
      const imageData = srcCtx.getImageData(0, 0, drawW, drawH).data;

      const offsetX = Math.floor((cw - drawW) / 2);
      const offsetY = Math.floor((ch - drawH) / 2);
      const cfg = configRef.current;
      const baseStep = Math.max(1, Math.round(cfg.atomizerGap) + 1);
      const estCount = Math.ceil(drawW / baseStep) * Math.ceil(drawH / baseStep);
      const maxAtoms = 55000;
      const step =
        estCount > maxAtoms
          ? Math.max(baseStep, Math.ceil(Math.sqrt((drawW * drawH) / maxAtoms)))
          : baseStep;
      const mono = cfg.atomizerMonochrome;
      const monoRGBA = parseHexColor(cfg.atomizerColor);

      const next: AtomParticle[] = [];
      for (let y = 0; y < drawH; y += step) {
        for (let x = 0; x < drawW; x += step) {
          const idx = (y * drawW + x) * 4;
          const a = imageData[idx + 3];
          if (a <= 10) continue;

          const gx = offsetX + x;
          const gy = offsetY + y;

          next.push({
            x: firstBuild ? Math.random() * cw : gx,
            y: firstBuild ? Math.random() * ch : gy,
            vx: firstBuild ? (Math.random() - 0.5) * 10 : 0,
            vy: firstBuild ? (Math.random() - 0.5) * 10 : 0,
            gravityX: gx,
            gravityY: gy,
            r: mono ? monoRGBA[0] : imageData[idx],
            g: mono ? monoRGBA[1] : imageData[idx + 1],
            b: mono ? monoRGBA[2] : imageData[idx + 2],
            a: mono ? monoRGBA[3] : a,
          });
        }
      }

      shuffleInPlace(next);
      const shouldMorph = firstBuild;
      firstBuild = false;
      particles = next;
      morphCx = cw / 2;
      morphCy = ch / 2;
      morph =
        shouldMorph && particles.length > 0
          ? createFormationMorph(particles.length, morphCx, morphCy, drawW, drawH)
          : null;
      onStatsRef.current?.({ count: particles.length, width: cw, height: ch });
    };

    const tick = () => {
      if (cancelled) return;
      if (frameData && cw > 0 && ch > 0) {
        const cfg = configRef.current;
        const data = frameData.data;
        data.fill(0);

        const size = Math.max(1, Math.round(cfg.atomizerSize));
        const mouseForceCfg = cfg.atomizerMouseForce;
        const restless = cfg.atomizerRestless;
        const len = particles.length;
        const now = performance.now();
        const tSec = now * 0.001;
        const idleMode = cfg.idleAnimation;
        const offset = { x: 0, y: 0 };
        let stillMorphing = false;

        for (let i = 0; i < len; i++) {
          const p = particles[i];
          if (morph) {
            const target = getMorphTarget(
              morph,
              now,
              i,
              p.gravityX,
              p.gravityY,
              morphCx,
              morphCy
            );
            if (target) {
              stillMorphing = true;
              p.x += (target.x - p.x) * 0.09;
              p.y += (target.y - p.y) * 0.09;
              p.vx = 0;
              p.vy = 0;
            } else {
              p.x = p.gravityX;
              p.y = p.gravityY;
            }
          } else {
            computeIdleOffset(
              idleMode,
              tSec,
              p.gravityX,
              p.gravityY,
              morphCx,
              morphCy,
              i,
              offset
            );
            const targetX = p.gravityX + offset.x;
            const targetY = p.gravityY + offset.y;
            const dx = targetX - p.x;
            const dy = targetY - p.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx);
            let force = distance * 0.025;

            if (restless) {
              force += Math.random() * 0.1 - 0.05;
            } else if (idleMode === "none" && force < 0.01 && mx < 0) {
              p.x = targetX;
              p.y = targetY;
            }

            let mf = 0;
            let mAngle = 0;
            if (mx >= 0 && mouseForceCfg > 0) {
              const mdx = p.x - mx;
              const mdy = p.y - my;
              const distSq = mdx * mdx + mdy * mdy;
              mf = Math.min(mouseForceCfg / Math.max(1, distSq), mouseForceCfg * 0.02);
              mAngle = Math.atan2(mdy, mdx);
            }

            p.vx += force * Math.cos(angle) + mf * Math.cos(mAngle);
            p.vy += force * Math.sin(angle) + mf * Math.sin(mAngle);

            p.vx *= 0.94;
            p.vy *= 0.94;

            p.x += p.vx;
            p.y += p.vy;
          }

          const px = ~~p.x;
          const py = ~~p.y;
          const endX = Math.min(cw, px + size);
          const endY = Math.min(ch, py + size);
          const startX = Math.max(0, px);
          const startY = Math.max(0, py);

          for (let yy = startY; yy < endY; yy++) {
            let rowIdx = (yy * cw + startX) * 4;
            for (let xx = startX; xx < endX; xx++) {
              data[rowIdx] = p.r;
              data[rowIdx + 1] = p.g;
              data[rowIdx + 2] = p.b;
              data[rowIdx + 3] = p.a;
              rowIdx += 4;
            }
          }
        }
        if (morph && !stillMorphing) morph = null;

        ctx.putImageData(frameData, 0, 0);
      }

      rafId = requestAnimationFrame(tick);
    };

    const setPointer = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      mx = clientX - rect.left;
      my = clientY - rect.top;
    };
    const clearPointer = () => {
      mx = -9999;
      my = -9999;
    };

    const onMouseMove = (e: MouseEvent) => setPointer(e.clientX, e.clientY);
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches[0]) setPointer(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) {
        e.preventDefault();
        setPointer(e.touches[0].clientX, e.touches[0].clientY);
      }
    };

    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseleave", clearPointer);
    canvas.addEventListener("touchstart", onTouchStart, { passive: true });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", clearPointer);

    const onResize = () => {
      if (loadedImg) buildParticles();
    };
    window.addEventListener("resize", onResize);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      loadedImg = img;
      buildParticles();
      rafId = requestAnimationFrame(tick);
    };
    img.src = src;

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mouseleave", clearPointer);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", clearPointer);
      img.onload = null;
    };
  }, [rebuildKey]);

  return (
    <div
      ref={wrapRef}
      style={{
        width: "100%",
        height: "100%",
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <canvas ref={canvasRef} role="img" aria-label={alt || undefined} />
    </div>
  );
}
