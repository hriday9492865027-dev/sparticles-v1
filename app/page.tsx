"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PhotoParticlesCanvas } from "../components/PhotoParticlesCanvas";
import { ImageAtomizerCanvas } from "../components/ImageAtomizerCanvas";
import { ParticleControls, loadSavedParticleConfig } from "../components/ParticleControls";
import { DEFAULT_PARTICLE_CONFIG, type ParticleConfig } from "../components/particleConfig";
import { IDLE_ANIMATION_OPTIONS, type IdleAnimation } from "../components/formationShapes";

type Stats = { count: number; width: number; height: number };
type EngineMode = "photo-particles" | "atomizer";

export default function HomePage() {
  const [config, setConfig] = useState<ParticleConfig>(DEFAULT_PARTICLE_CONFIG);
  const [engine, setEngine] = useState<EngineMode>("photo-particles");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setConfig(loadSavedParticleConfig());
    return () => { if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current); };
  }, []);

  const loadFile = useCallback((file?: File) => {
    if (!file) return;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 18 * 1024 * 1024) {
      setError("This image is over 18 MB. Choose a smaller image.");
      return;
    }
    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = url;
      setSrc(url);
      setFileName(file.name);
      setStats(null);
      setReplayKey((n) => n + 1);
    };
    probe.onerror = () => { URL.revokeObjectURL(url); setError("This image could not be opened."); };
    probe.src = url;
  }, []);

  const clearImage = () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = null;
    setSrc(null); setFileName(""); setStats(null); setError("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const replay = () => setReplayKey((n) => n + 1);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark">✳</span> SPARTICLE<span className="brand-dot">.</span></a>
        <div className="top-meta"><span className="live-dot" /> BROWSER-BASED · YOUR PHOTOS STAY LOCAL</div>
        <a
          className="github-link"
          href={
            engine === "atomizer"
              ? "https://github.com/elliottprogrammer/image-atomizer-js"
              : "https://github.com/ThorOdinson246/photo-particles"
          }
          target="_blank"
          rel="noreferrer"
        >
          ENGINE ↗
        </a>
      </header>

      <section className="hero">
        <div className="eyebrow"><span /> IMAGE → PARTICLE EXPERIENCE</div>
        <h1>Make an image<br/><em>move like stardust.</em></h1>
        <p className="hero-copy">Turn a photograph into a living field of light. Watch every detail gather, drift and return — right in your browser.</p>
      </section>

      <section className="workspace">
        <div className="workspace-head">
          <div><span className="section-kicker">01 / CANVAS</span><h2>Your particle portrait</h2></div>
          {src && <div className="image-actions"><span className="filename" title={fileName}>{fileName}</span><button className="quiet-button" onClick={clearImage}>Remove image</button></div>}
        </div>

        <div className={`stage ${dragging ? "is-dragging" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); loadFile(e.dataTransfer.files[0]); }}>
          {src ? (
            <div className="portrait-frame" key={`${engine}-${replayKey}`}>
              {engine === "atomizer" ? (
                <ImageAtomizerCanvas
                  key={`atomizer-${replayKey}-${src}`}
                  src={src}
                  alt="Your photo transformed into atomized particles"
                  config={config}
                  onStats={setStats}
                />
              ) : (
                <PhotoParticlesCanvas
                  key={`photo-${replayKey}-${src}`}
                  src={src}
                  alt="Your photo transformed into colored particles"
                  config={config}
                  onStats={setStats}
                />
              )}
            </div>
          ) : (
            <button className="upload-prompt" onClick={() => inputRef.current?.click()}>
              <span className="upload-symbol">＋</span>
              <strong>Drop your image into the light</strong>
              <span>or <u>browse files</u> to begin</span>
              <small>JPG · PNG · WEBP &nbsp; / &nbsp; UP TO 18 MB</small>
            </button>
          )}
          <div className="stage-caption"><span>SPARTICLE / 001</span><span>{src ? (stats ? `${stats.count.toLocaleString()} PARTICLES` : "BUILDING PARTICLES…") : "AWAITING IMAGE"}</span></div>
        </div>

        <input ref={inputRef} className="file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => loadFile(e.target.files?.[0])}/>
        {error && <p className="error-message">{error}</p>}

        <div className="control-studio">
          <div className="studio-group">
            <span className="studio-label">Engine</span>
            <div className="engine-switch" role="group" aria-label="Particle engine">
              <button
                type="button"
                className={engine === "photo-particles" ? "is-active" : ""}
                onClick={() => { setEngine("photo-particles"); setStats(null); }}
              >
                Orbital Dots
              </button>
              <button
                type="button"
                className={engine === "atomizer" ? "is-active" : ""}
                onClick={() => { setEngine("atomizer"); setStats(null); }}
              >
                Atomizer
              </button>
            </div>
          </div>

          <div className="studio-group studio-group-grow">
            <span className="studio-label">Motion</span>
            <div className="engine-switch motion-switch" role="group" aria-label="Post-formation animation">
              {IDLE_ANIMATION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={config.idleAnimation === opt.id ? "is-active" : ""}
                  onClick={() => setConfig((prev) => ({ ...prev, idleAnimation: opt.id as IdleAnimation }))}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-actions">
            <button
              type="button"
              className="secondary-button studio-tune-btn"
              onClick={() => setDrawerOpen((v) => !v)}
            >
              ⚙ Fine-tune
            </button>
            <button className="primary-button" onClick={() => src ? replay() : inputRef.current?.click()}>
              {src ? "↻  Replay" : "＋  Choose photo"}
            </button>
          </div>
        </div>
        {src && (
          <p className="studio-hint">
            {engine === "atomizer"
              ? "MOVE YOUR POINTER OVER THE PARTICLES TO REPEL THEM"
              : "CLICK & DRAG THROUGH THE PARTICLES TO SCATTER THEM"}
          </p>
        )}
      </section>

      <section className="how-row">
        <div><span className="section-kicker">02 / THE PROCESS</span><h3>From pixels to particles.</h3></div>
        <div className="process-steps"><div><b>01</b><span>Sample image<br/>details</span></div><i>→</i><div><b>02</b><span>Map particle<br/>positions</span></div><i>→</i><div><b>03</b><span>Gather into<br/>your portrait</span></div></div>
      </section>

      <footer className="footer"><span>SPARTICLE © 2026</span><span>MADE OF LIGHT, PIXEL BY PIXEL.</span></footer>
      <ParticleControls
        config={config}
        onChange={setConfig}
        stats={stats}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </main>
  );
}
