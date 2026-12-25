import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

const VARIANT_CLS: Record<ButtonVariant, string> = {
  primary: "bg-brand text-brand-ink hover:bg-brand-hover border border-transparent",
  secondary:
    "bg-surface text-ink border border-line hover:bg-surface2 hover:border-brand/50",
  ghost:
    "bg-transparent text-muted border border-transparent hover:bg-surface2 hover:text-ink",
  danger:
    "bg-bad-soft text-bad border border-bad/30 hover:opacity-90",
};

const SIZE_CLS: Record<ButtonSize, string> = {
  sm: "px-3.5 py-1.5 text-xs gap-1.5",
  md: "px-5 py-2 text-sm gap-2",
  lg: "px-6 py-2.5 text-sm gap-2",
};

/** Pill action button (`--radius-action`). Used for CTAs and executable actions. */
export function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={`inline-flex items-center justify-center rounded-action font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed ${VARIANT_CLS[variant]} ${SIZE_CLS[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  size?: "sm" | "md" | "lg";
  variant?: "ghost" | "surface" | "brand";
  children: ReactNode;
}

const ICON_SIZE: Record<"sm" | "md" | "lg", string> = {
  sm: "h-8 w-8",
  md: "h-9 w-9",
  lg: "h-10 w-10",
};

const ICON_VAR: Record<"ghost" | "surface" | "brand", string> = {
  ghost: "text-muted hover:bg-surface2 hover:text-ink",
  surface: "bg-surface border border-line text-ink hover:border-brand/60",
  brand: "bg-brand text-brand-ink hover:bg-brand-hover",
};

/** Circular icon-only button (`--radius-action`). */
export function IconButton({
  size = "md",
  variant = "ghost",
  className = "",
  children,
  ...props
}: IconButtonProps) {
  return (
    <button
      className={`inline-flex shrink-0 items-center justify-center rounded-action transition disabled:opacity-35 disabled:cursor-not-allowed ${ICON_SIZE[size]} ${ICON_VAR[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

interface FilterChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  children: ReactNode;
}

/** Pill filter/tab chip (`--radius-chip`). */
export function FilterChip({
  active = false,
  className = "",
  children,
  ...props
}: FilterChipProps) {
  return (
    <button
      className={`inline-flex items-center gap-1.5 rounded-chip px-4 py-1.5 text-xs font-semibold border transition whitespace-nowrap ${
        active
          ? "bg-surface text-ink border-ink/70"
          : "bg-surface2 text-muted border-transparent hover:text-ink hover:border-line"
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

interface StatusPillProps {
  label: string;
  value: string | number;
  tone?: "ok" | "bad" | "brand" | "neutral";
  className?: string;
}

const TONE_CLS: Record<"ok" | "bad" | "brand" | "neutral", string> = {
  ok: "bg-ok-soft text-ok border-ok/30",
  bad: "bg-bad-soft text-bad border-bad/30",
  brand: "bg-brand-soft text-brand-text border-brand/30",
  neutral: "bg-surface2 text-muted border-line",
};

/** Pill metric indicator (`--radius-chip`) with tabular numeric value. */
export function StatusPill({
  label,
  value,
  tone = "neutral",
  className = "",
}: StatusPillProps) {
  return (
    <div
      className={`inline-flex items-center justify-between gap-4 rounded-chip border px-4 py-1.5 text-xs font-bold ${TONE_CLS[tone]} ${className}`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

interface ModeTileProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ReactNode;
  label: string;
  accent?: "brand" | "ok" | "star";
}

/** Quizlet-style rounded-rect mode navigation tile (`--radius-tile`). */
export function ModeTile({
  icon,
  label,
  accent = "brand",
  className = "",
  ...props
}: ModeTileProps) {
  const accentBorder =
    accent === "ok"
      ? "hover:border-b-ok border-b-ok/70"
      : accent === "star"
      ? "hover:border-b-star border-b-star/70"
      : "hover:border-b-brand border-b-brand/70";
  return (
    <button
      className={`flex items-center justify-center gap-2.5 rounded-tile border border-line border-b-4 bg-surface px-4 py-3 text-sm font-bold text-ink hover:bg-surface2 disabled:opacity-40 disabled:cursor-not-allowed transition shadow-card ${accentBorder} ${className}`}
      {...props}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
