"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_PARTICLE_CONFIG,
  PARTICLE_CONTROL_FIELDS,
  type ParticleConfig,
} from "./particleConfig";

type ParticleControlsProps = {
  config: ParticleConfig;
  onChange: (next: ParticleConfig) => void;
  stats?: { count: number; width: number; height: number } | null;
  /** Controlled open state (optional). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Start open (default false). */
  defaultOpen?: boolean;
};

const STORAGE_KEY = "photo-particles-config-v3";
const DRAWER_WIDTH = "min(22rem, 100vw)";

export function ParticleControls({
  config,
  onChange,
  stats,
  open: controlledOpen,
  onOpenChange,
  defaultOpen = false,
}: ParticleControlsProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(open) : next;
    if (controlledOpen === undefined) setInternalOpen(value);
    onOpenChange?.(value);
  };
  const [copied, setCopied] = useState(false);

  const groups = useMemo(() => {
    const map = new Map<string, typeof PARTICLE_CONTROL_FIELDS>();
    for (const field of PARTICLE_CONTROL_FIELDS) {
      const list = map.get(field.group) ?? [];
      list.push(field);
      map.set(field.group, list);
    }
    return Array.from(map.entries());
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      /* ignore */
    }
  }, [config]);

  // Lock body scroll only on small screens when drawer is open (optional: skip)
  useEffect(() => {
    document.documentElement.dataset.drawerOpen = open ? "1" : "0";
    return () => {
      delete document.documentElement.dataset.drawerOpen;
    };
  }, [open]);

  const set = <K extends keyof ParticleConfig>(key: K, value: ParticleConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const reset = () => onChange({ ...DEFAULT_PARTICLE_CONFIG });

  const copyJson = async () => {
    const text = JSON.stringify(config, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("Copy config JSON:", text);
    }
  };

  return (
    <>
      {/* Scrim — click to close */}
      <button
        type="button"
        className={open ? "particle-drawer-scrim is-visible" : "particle-drawer-scrim"}
        aria-label="Close controls"
        tabIndex={open ? 0 : -1}
        onClick={() => setOpen(false)}
      />

      {/* Edge tab: sits on the right edge when closed, on the panel edge when open */}
      <button
        type="button"
        className={open ? "particle-drawer-tab is-open" : "particle-drawer-tab"}
        style={{ ["--drawer-w" as string]: DRAWER_WIDTH }}
        aria-expanded={open}
        aria-controls="particle-drawer-panel"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="particle-drawer-tab-icon" aria-hidden>
          {open ? "›" : "‹"}
        </span>
        <span className="particle-drawer-tab-label">Tune</span>
      </button>

      <aside
        id="particle-drawer-panel"
        className={open ? "particle-drawer is-open" : "particle-drawer"}
        style={{ ["--drawer-w" as string]: DRAWER_WIDTH }}
        aria-label="Particle controls"
        aria-hidden={!open}
      >
        <header className="particle-controls-head">
          <div>
            <strong>Tune particles</strong>
            <span>Live preview · copy JSON when done</span>
          </div>
        </header>

        {stats && (
          <p className="particle-controls-stats">
            Particles <b>{stats.count.toLocaleString()}</b>
            <span>
              · canvas {stats.width}×{stats.height}
            </span>
            <span>
              · ~{((stats.count * 60) / 1_000_000).toFixed(2)}M draw/s @60fps
            </span>
          </p>
        )}

        <div className="particle-controls-body">
          {groups.map(([group, fields]) => (
            <section key={group} className="particle-controls-group">
              <h4>{group}</h4>
              {fields.map((field) => {
                if (field.type === "checkbox") {
                  const checked = Boolean(config[field.key]);
                  return (
                    <label key={field.key} className="particle-controls-check">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => set(field.key, e.target.checked as never)}
                      />
                      <span>{field.label}</span>
                    </label>
                  );
                }

                const value = Number(config[field.key]);
                return (
                  <label key={field.key} className="particle-controls-row">
                    <div className="particle-controls-row-top">
                      <span>{field.label}</span>
                      <input
                        className="particle-controls-num"
                        type="number"
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={
                          Number.isInteger(field.step)
                            ? value
                            : Number(value.toFixed(3))
                        }
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (Number.isFinite(n)) set(field.key, n as never);
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={value}
                      onChange={(e) =>
                        set(field.key, Number(e.target.value) as never)
                      }
                    />
                  </label>
                );
              })}
            </section>
          ))}
        </div>

        <footer className="particle-controls-foot">
          <button type="button" onClick={reset}>
            Reset defaults
          </button>
          <button type="button" onClick={copyJson}>
            {copied ? "Copied!" : "Copy JSON"}
          </button>
        </footer>
      </aside>
    </>
  );
}

/** Load saved tuning from localStorage, if any. */
export function loadSavedParticleConfig(): ParticleConfig {
  if (typeof window === "undefined") return { ...DEFAULT_PARTICLE_CONFIG };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PARTICLE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ParticleConfig>;
    const merged = { ...DEFAULT_PARTICLE_CONFIG, ...parsed };
    return merged;
  } catch {
    return { ...DEFAULT_PARTICLE_CONFIG };
  }
}
