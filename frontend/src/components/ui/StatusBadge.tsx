import { cn } from "@/lib/utils";

export type BadgeTone = "emerald" | "gold" | "crimson" | "navy" | "neutral";

const TONE_STYLES: Record<BadgeTone, { wrapper: string; dot: string }> = {
  emerald: {
    wrapper: "bg-emerald-100 text-emerald-600",
    dot: "bg-emerald-600",
  },
  gold: {
    wrapper: "bg-gold-100 text-gold-600",
    dot: "bg-gold-500",
  },
  crimson: {
    wrapper: "bg-crimson-100 text-crimson-600",
    dot: "bg-crimson-600",
  },
  navy: {
    wrapper: "bg-navy-900 text-gold-300",
    dot: "bg-gold-400",
  },
  neutral: {
    wrapper: "bg-mist-100 text-navy-500",
    dot: "bg-navy-500",
  },
};

interface StatusBadgeProps {
  tone: BadgeTone;
  label: string;
  withDot?: boolean;
  className?: string;
}

export function StatusBadge({
  tone,
  label,
  withDot = true,
  className,
}: StatusBadgeProps) {
  const styles = TONE_STYLES[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold leading-none whitespace-nowrap",
        styles.wrapper,
        className,
      )}
    >
      {withDot && <span className={cn("h-1.5 w-1.5 rounded-full", styles.dot)} aria-hidden="true" />}
      {label}
    </span>
  );
}
