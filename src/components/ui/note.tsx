import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const noteVariants = cva(
  "flex items-start gap-2.5 rounded-[12px] border p-[11px_14px] text-[13px] leading-normal animate-fade",
  {
    variants: {
      variant: {
        neutral: "border-line bg-surface-2 text-ink-2",
        info: "border-brand-100 bg-brand-50/70 text-ink",
        ok: "border-ok-line bg-ok-bg text-ok",
        warn: "border-warn-line bg-warn-bg text-warn",
        bad: "border-bad-line bg-bad-bg text-bad",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

/** Shown when no icon is given. "ok" notes already start with ✓, so they get none. */
const DEFAULT_ICON = {
  info: Info,
  warn: AlertTriangle,
  bad: XCircle,
} as const;

export type NoteProps = React.ComponentProps<"div"> &
  VariantProps<typeof noteVariants> & {
    icon?: React.ReactNode;
  };

export function Note({ className, variant, icon, children, ...props }: NoteProps) {
  const Fallback = variant && variant in DEFAULT_ICON ? DEFAULT_ICON[variant as keyof typeof DEFAULT_ICON] : null;
  return (
    <div className={cn(noteVariants({ variant }), className)} {...props}>
      {icon ? (
        <span className="mt-px shrink-0">{icon}</span>
      ) : (
        Fallback && <Fallback aria-hidden className="mt-[2px] size-4 shrink-0 opacity-85" />
      )}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export { noteVariants };
