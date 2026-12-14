import * as React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type KpiTileProps = {
  label: React.ReactNode;
  value: React.ReactNode;
  note?: React.ReactNode;
  href?: string;
  tone?: "default" | "red" | "green";
  /** A lucide icon shown in a chip at the top right, and large and faint behind the tile. */
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  className?: string;
  onClick?: () => void;
};

export function KpiTile({ label, value, note, href, tone = "default", icon: Icon, className, onClick }: KpiTileProps) {
  const isClickable = !!href || !!onClick;

  const content = (
    <div
      className={cn(
        "group glow-card bg-surface text-ink border-line/90 shadow-card relative h-full overflow-hidden rounded-[20px] border p-[18px_20px] transition-all duration-300",
        "hover:shadow-lift hover:-translate-y-0.5",
        isClickable && "cursor-pointer",
        className,
      )}
      onClick={onClick}
    >
      {/* Accent line across the top */}
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-0 top-0 h-[3px]",
          tone === "red"
            ? "from-bad/80 bg-gradient-to-r to-transparent"
            : tone === "green"
              ? "from-ok/80 bg-gradient-to-r to-transparent"
              : "bg-gradient-to-r from-[#b08d57] via-[#dcc9a6] to-transparent",
        )}
      />
      {/* Large faint icon in the corner */}
      {Icon && (
        <Icon
          aria-hidden
          strokeWidth={1.4}
          className={cn(
            "pointer-events-none absolute -right-5 -bottom-6 size-[104px] -rotate-12 transition-transform duration-500 group-hover:scale-105 group-hover:-rotate-3",
            tone === "red" ? "text-bad/[0.07]" : tone === "green" ? "text-ok/[0.08]" : "text-gold/[0.12]",
          )}
        />
      )}
      <div className="relative flex items-start justify-between gap-3">
        <div className="text-muted-foreground text-[12.5px] leading-tight font-semibold tracking-wide">{label}</div>
        {Icon && (
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-[12px] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3",
              tone === "red"
                ? "bg-bad-bg text-bad ring-bad-line ring-1"
                : tone === "green"
                  ? "bg-ok-bg text-ok ring-ok-line ring-1"
                  : "from-brand to-night bg-gradient-to-br text-[#dcc9a6] shadow-[0_8px_18px_-10px_rgba(16,20,24,0.9)]",
            )}
          >
            <Icon className="size-[18px]" />
          </span>
        )}
      </div>
      <div
        className={cn(
          "text-head relative mt-1.5 text-[28px] leading-[1.15] font-extrabold tracking-tight tabular-nums",
          tone === "red" && "text-bad",
          tone === "green" && "text-ok",
        )}
      >
        {value}
      </div>
      {note && <div className="text-muted-foreground relative mt-1.5 text-[12px] leading-normal">{note}</div>}
      {href && (
        <span className="text-gold-600 relative mt-2 inline-flex items-center gap-1 text-[11.5px] font-semibold opacity-0 transition-all duration-300 group-hover:translate-x-0.5 group-hover:opacity-100">
          Open <ArrowUpRight aria-hidden className="size-3.5" />
        </span>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block h-full no-underline">
        {content}
      </Link>
    );
  }

  return content;
}
