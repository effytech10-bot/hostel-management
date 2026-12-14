"use client";

import { AlertTriangle, UtensilsCrossed } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";

export type ConfirmOptions = {
  title: string;
  message?: React.ReactNode;
  /** Short lines listed under the message (e.g. what will change). */
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  /** "meal" shows a plate icon; "warn" a warning sign. */
  tone?: "meal" | "warn";
};

/**
 * Ask before doing something: `const [confirm, dialog] = useConfirm();` then
 * `if (await confirm({ title: "..." })) save();` and render `{dialog}` once.
 */
export function useConfirm() {
  const [open, setOpen] = React.useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const confirm = React.useCallback(
    (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setOpen({ ...opts, resolve })),
    [],
  );
  const close = (ok: boolean) => {
    open?.resolve(ok);
    setOpen(null);
  };
  const dialog = open ? <ConfirmDialog {...open} onClose={close} /> : null;
  return [confirm, dialog] as const;
}

function ConfirmDialog({
  title,
  message,
  details,
  confirmLabel = "Yes, save",
  cancelLabel = "Cancel",
  tone = "meal",
  onClose,
}: ConfirmOptions & { onClose: (ok: boolean) => void }) {
  const okRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const Icon = tone === "warn" ? AlertTriangle : UtensilsCrossed;

  // Rendered into <body>: the page wrapper animates with a transform, which would trap a fixed overlay
  // inside the content area (it then looks like a long dark shadow instead of a full-screen backdrop).
  return createPortal(
    <div
      className="animate-fade fixed inset-0 z-[100] grid place-items-center bg-[#101418]/55 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose(false);
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="animate-pop bg-surface border-line shadow-pop w-full max-w-[420px] overflow-hidden rounded-[20px] border"
      >
        <div className="flex gap-3.5 p-5 pb-4">
          <span className="from-brand to-night grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br text-[#fbf6ee] shadow-[0_8px_18px_-10px_rgba(16,20,24,0.9)]">
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <p id="confirm-title" className="text-head text-[16.5px] leading-snug font-extrabold tracking-tight">
              {title}
            </p>
            {message && <div className="text-ink-2 mt-1 text-[13.5px] leading-relaxed">{message}</div>}
            {details && details.length > 0 && (
              <ul className="border-line bg-surface-2 text-ink-2 mt-3 max-h-48 overflow-y-auto rounded-[12px] border px-3 py-2 text-[12.5px] leading-relaxed">
                {details.map((d, i) => (
                  <li key={i} className="flex gap-2">
                    <span aria-hidden className="text-gold-600">
                      •
                    </span>
                    {d}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="border-line-2 bg-surface-2/70 flex justify-end gap-2 border-t px-5 py-3.5">
          <Button type="button" variant="outline" onClick={() => onClose(false)}>
            {cancelLabel}
          </Button>
          <Button ref={okRef} type="button" onClick={() => onClose(true)}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
