"use client";
import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

/* ------------------------------------------------------------------ icons */

type IconProps = { size?: number; className?: string };
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export const Icon = {
  grid: ({ size = 18 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" {...stroke} aria-hidden><rect x="3" y="3" width="5.5" height="5.5" rx="1.2" /><rect x="11.5" y="3" width="5.5" height="5.5" rx="1.2" /><rect x="3" y="11.5" width="5.5" height="5.5" rx="1.2" /><rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.2" /></svg>
  ),
  list: ({ size = 18 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" {...stroke} aria-hidden><path d="M7.5 5h9.5M7.5 10h9.5M7.5 15h9.5" /><circle cx="3.75" cy="5" r=".6" fill="currentColor" /><circle cx="3.75" cy="10" r=".6" fill="currentColor" /><circle cx="3.75" cy="15" r=".6" fill="currentColor" /></svg>
  ),
  chevron: ({ size = 14 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" {...stroke} aria-hidden><path d="M4 6l4 4 4-4" /></svg>
  ),
  filter: ({ size = 16 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" {...stroke} aria-hidden><path d="M2.5 4h11M4.5 8h7M6.5 12h3" /></svg>
  ),
  sliders: ({ size = 18 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" {...stroke} aria-hidden><path d="M3 6h7.5M14.5 6H17M3 14h2.5M9.5 14H17" /><circle cx="12.5" cy="6" r="2" /><circle cx="7.5" cy="14" r="2" /></svg>
  ),
  search: ({ size = 17 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" {...stroke} aria-hidden><circle cx="9" cy="9" r="5.5" /><path d="M13 13l4 4" /></svg>
  ),
  close: ({ size = 16 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" {...stroke} aria-hidden><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" /></svg>
  ),
  arrow: ({ size = 16 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" {...stroke} aria-hidden><path d="M3 8h10M9 4l4 4-4 4" /></svg>
  ),
  external: ({ size = 12 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 12 12" {...stroke} aria-hidden><path d="M4 2.5h5.5V8M9.5 2.5L3 9" /></svg>
  ),
  moon: ({ size = 18 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" {...stroke} aria-hidden><path d="M16.5 12.2A6.8 6.8 0 017.8 3.5a6.8 6.8 0 108.7 8.7z" /></svg>
  ),
  sun: ({ size = 18 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 20 20" {...stroke} aria-hidden><circle cx="10" cy="10" r="3.4" /><path d="M10 2.5v1.6M10 15.9v1.6M2.5 10h1.6M15.9 10h1.6M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M4.7 15.3l1.1-1.1M14.2 5.8l1.1-1.1" /></svg>
  ),
  rect: ({ size = 16 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" {...stroke} aria-hidden><rect x="2.5" y="2.5" width="11" height="11" rx="1" /></svg>
  ),
  oval: ({ size = 16 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" {...stroke} aria-hidden><ellipse cx="8" cy="8" rx="6" ry="4.5" /></svg>
  ),
  cloud: ({ size = 16 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" {...stroke} aria-hidden><path d="M4.6 12.5h7.2a2.7 2.7 0 00.4-5.4 3.6 3.6 0 00-6.9-.9A2.9 2.9 0 004.6 12.5z" /></svg>
  ),
  calendar: ({ size = 14 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" {...stroke} aria-hidden><rect x="2.5" y="3.5" width="11" height="10" rx="1.5" /><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" /></svg>
  ),
  leaf: ({ size = 14 }: IconProps) => (
    <svg width={size} height={size} viewBox="0 0 16 16" {...stroke} aria-hidden><path d="M3 13c0-6 4-9.5 10-10-.3 6.5-4 10-10 10zM3 13l5-5" /></svg>
  ),
};

/* ---------------------------------------------------------- IUCN status */

export const IUCN: Record<string, { label: string; bg: string; fg: string }> = {
  LC: { label: "Least Concern", bg: "#60c659", fg: "#0f2d0c" },
  NT: { label: "Near Threatened", bg: "#cce226", fg: "#2b3005" },
  VU: { label: "Vulnerable", bg: "#f9e814", fg: "#3b3700" },
  EN: { label: "Endangered", bg: "#fc7f3f", fg: "#3d1400" },
  CR: { label: "Critically Endangered", bg: "#d81e05", fg: "#fff" },
  EW: { label: "Extinct in the Wild", bg: "#542344", fg: "#fff" },
  EX: { label: "Extinct", bg: "#000", fg: "#fff" },
  DD: { label: "Data Deficient", bg: "#d1d1c6", fg: "#2c2c28" },
  NE: { label: "Not Evaluated", bg: "#bdbab2", fg: "#2c2c28" },
};
export const IUCN_ORDER = ["CR", "EN", "VU", "NT", "LC", "DD", "NE"];

export function StatusBadge({ code, full = false }: { code?: string; full?: boolean }) {
  const c = code && IUCN[code] ? code : "NE";
  const s = IUCN[c];
  return (
    <span className="inline-flex items-center gap-1.5" title={s.label}>
      <span
        className="inline-flex items-center justify-center rounded-full font-bold"
        style={{ background: s.bg, color: s.fg, fontSize: 11, height: 19, minWidth: 27, padding: "0 6px", letterSpacing: "0.02em" }}
        aria-hidden
      >
        {c}
      </span>
      {!full && <span className="sr-only">{s.label}</span>}
      {full && <span className="text-[13px]">{s.label}</span>}
    </span>
  );
}

/* --------------------------------------------------------------- switch */

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  const reduced = useReducedMotion();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative shrink-0 rounded-full"
      style={{ width: 44, height: 26, background: checked ? "var(--accent)" : "var(--surface-2)", boxShadow: "inset 0 0 0 1px var(--hairline)", transition: "background 180ms ease" }}
    >
      <motion.span
        initial={false}
        animate={{ x: checked ? 18 : 0 }}
        transition={reduced ? { duration: 0 } : { type: "spring", bounce: 0, duration: 0.3 }}
        className="absolute top-[3px] left-[3px] w-5 h-5 rounded-full"
        style={{ background: checked ? "var(--accent-ink)" : "var(--faint)" }}
      />
    </button>
  );
}

/* ----------------------------------------------------------- segmented */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  id,
}: {
  value: T;
  options: { value: T; label: React.ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  id: string;
}) {
  const reduced = useReducedMotion();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-[9px] p-[3px]" style={{ background: "var(--surface)", boxShadow: "inset 0 0 0 1px var(--hairline)" }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            aria-label={o.title}
            onPointerDown={() => onChange(o.value)}
            onClick={() => onChange(o.value)}
            className="tap relative px-2.5 h-8 min-w-9 rounded-[7px] text-[13px] font-medium flex items-center justify-center"
            style={{ color: on ? "var(--ink)" : "var(--muted)" }}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-[7px]"
                style={{ background: "var(--paper)", boxShadow: "0 1px 2px rgba(0,0,0,0.08), 0 0 0 1px var(--hairline)" }}
                transition={reduced ? { duration: 0 } : { type: "spring", bounce: 0, duration: 0.32 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------- panel */

/**
 * A panel that grows out of the toolbar button that opened it: anchored at
 * the button's edge, critically damped, and gone on Escape or a click outside.
 */
export function Panel({
  open,
  onClose,
  children,
  className = "",
  origin = "top right",
  style,
  label,
  ignore,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  origin?: string;
  style?: React.CSSProperties;
  label: string;
  ignore?: React.RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || ignore?.current?.contains(t)) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open, onClose, ignore]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          role="dialog"
          aria-label={label}
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: -4, transition: { type: "spring", bounce: 0, duration: 0.2 } }}
          transition={reduced ? { duration: 0.12 } : { type: "spring", bounce: 0, duration: 0.3 }}
          style={{ transformOrigin: origin, ...style }}
          className={`popover absolute z-40 ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
