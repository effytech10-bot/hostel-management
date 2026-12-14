"use client";

import { CheckCircle2, CircleAlert, X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

type ToastItem = { id: number; tone: "ok" | "bad"; title: string; message?: string };
export type ToastInput = { title: string; message?: string; tone?: "ok" | "bad" };

/**
 * A short alert in the corner after something was saved (or failed):
 * `const [notify, toasts] = useToast();` then `notify({ title: "Meals saved", message })` and render `{toasts}` once.
 */
export function useToast() {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const nextId = React.useRef(1);
  const dismiss = React.useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const notify = React.useCallback(
    (t: ToastInput) => {
      const id = nextId.current++;
      const tone = t.tone ?? "ok";
      setItems((xs) => [...xs.slice(-2), { ...t, tone, id }]);
      window.setTimeout(() => dismiss(id), tone === "bad" ? 9000 : 5000);
    },
    [dismiss],
  );

  const node =
    items.length > 0
      ? createPortal(
          <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[110] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end">
            {items.map((t) => {
              const Icon = t.tone === "ok" ? CheckCircle2 : CircleAlert;
              return (
                <div
                  key={t.id}
                  role={t.tone === "bad" ? "alert" : "status"}
                  className="animate-pop bg-night pointer-events-auto flex w-full max-w-[380px] items-start gap-3 rounded-[16px] border border-white/10 p-3.5 pr-2.5 text-[#fbf6ee] shadow-[0_18px_40px_-18px_rgba(16,20,24,0.55)]"
                >
                  <span
                    className={cn(
                      "mt-0.5 grid size-8 shrink-0 place-items-center rounded-[10px]",
                      t.tone === "ok" ? "bg-[#1f6b3a]/40 text-[#8fe3ad]" : "bg-[#8a1f1f]/45 text-[#ffb3b3]",
                    )}
                  >
                    <Icon className="size-[18px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] leading-snug font-bold">{t.title}</p>
                    {t.message && <p className="mt-0.5 text-[12.5px] leading-snug text-[#dcc9a6]">{t.message}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismiss(t.id)}
                    aria-label="Close"
                    className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-[8px] text-[#dcc9a6] hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              );
            })}
          </div>,
          document.body,
        )
      : null;

  return [notify, node] as const;
}
