"use client";

import { Lock, Plus, Trash2, UserPlus } from "lucide-react";
import { useActionState, useState } from "react";
import { saveStakeholdersAction } from "@/app/_actions/stakeholders";
import { initials, stakeholderColor } from "@/components/stakeholders/palette";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FULL_BP, formatPercent, parsePercent } from "@/server/domain/stakeholders";
import type { ActionState } from "@/server/errors";

type Row = { key: string; id: string | null; name: string; percent: string };

const pctText = (bp: number) => formatPercent(bp).replace("%", "");

/**
 * The whole list of stakeholders with their shares. The last one is never typed: it is 100% minus the others,
 * so the shares always make 100%.
 */
export function StakeholdersForm({ stakeholders }: { stakeholders: { id: string; name: string; shareBp: number }[] }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveStakeholdersAction, {});
  const [rows, setRows] = useState<Row[]>(() =>
    stakeholders.map((s) => ({ key: s.id, id: s.id, name: s.name, percent: pctText(s.shareBp) })),
  );

  const typed = rows.slice(0, -1).map((r) => parsePercent(r.percent));
  const usedBp = typed.reduce<number>((s, v) => s + (v ?? 0), 0);
  const lastBp = FULL_BP - usedBp;
  const bad = typed.some((v) => v === null) || lastBp < 0 || rows.some((r) => !r.name.trim());
  const shares = rows.map((_, i) => (i === rows.length - 1 ? Math.max(0, lastBp) : (typed[i] ?? 0)));

  const update = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () =>
    setRows((rs) => {
      // The one that was last keeps the share it had; the new one becomes the last (whatever is left).
      const fixed = rs.map((r, i) => (i === rs.length - 1 ? { ...r, percent: pctText(Math.max(0, lastBp)) } : r));
      return [...fixed, { key: crypto.randomUUID(), id: null, name: "", percent: "" }];
    });
  const remove = (key: string) => setRows((rs) => rs.filter((r) => r.key !== key));

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input
        type="hidden"
        name="rows"
        value={JSON.stringify(rows.map((r) => ({ id: r.id, name: r.name, percent: r.percent })))}
      />

      {rows.length === 0 ? (
        <div className="border-line bg-surface-2 flex flex-col items-center gap-2 rounded-[16px] border border-dashed px-4 py-8 text-center">
          <span className="bg-gold-50 text-gold-600 ring-gold-100 grid size-12 place-items-center rounded-full ring-4">
            <UserPlus className="size-5" />
          </span>
          <p className="text-head font-semibold">No stakeholders yet</p>
          <p className="text-muted-foreground max-w-sm text-[12.5px]">
            Add the people who share the hostel&apos;s profit. Their percentages always add up to 100%.
          </p>
        </div>
      ) : (
        <>
          {/* Share bar */}
          <div className="bg-surface-3 flex h-3 w-full gap-[2px] overflow-hidden rounded-full" aria-hidden>
            {shares.map((bp, i) =>
              bp > 0 ? (
                <span
                  key={rows[i].key}
                  className="h-full transition-all duration-500 first:rounded-l-full last:rounded-r-full"
                  style={{ width: `${bp / 100}%`, background: stakeholderColor(i) }}
                />
              ) : null,
            )}
          </div>

          <div className="flex flex-col gap-2">
            {rows.map((r, i) => {
              const last = i === rows.length - 1;
              const invalid = !last && typed[i] === null;
              return (
                <div
                  key={r.key}
                  className="border-line bg-surface-2/60 animate-fade flex flex-wrap items-center gap-2.5 rounded-[14px] border p-2.5 sm:flex-nowrap"
                >
                  <span
                    className="grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white shadow-sm"
                    style={{ background: stakeholderColor(i) }}
                  >
                    {initials(r.name || "?")}
                  </span>
                  <Input
                    aria-label={`Name of stakeholder ${i + 1}`}
                    placeholder="Name, e.g. Nayan"
                    value={r.name}
                    maxLength={60}
                    onChange={(e) => update(r.key, { name: e.target.value })}
                    className="min-w-40 flex-1"
                  />
                  <div className="relative w-32 shrink-0">
                    {last ? (
                      <div
                        title="The last one is always what is left of 100%"
                        className={cn(
                          "border-line bg-surface-3 flex h-10 items-center justify-between gap-1 rounded-[12px] border px-3 text-[14px] font-bold tabular-nums",
                          lastBp < 0 ? "text-bad" : "text-head",
                        )}
                      >
                        {formatPercent(lastBp)}
                        <Lock className="text-faint size-3.5" />
                      </div>
                    ) : (
                      <>
                        <Input
                          aria-label={`Share of ${r.name || `stakeholder ${i + 1}`} in percent`}
                          inputMode="decimal"
                          placeholder="0"
                          value={r.percent}
                          aria-invalid={invalid}
                          onChange={(e) => update(r.key, { percent: e.target.value })}
                          className="pr-8 text-right font-bold tabular-nums"
                        />
                        <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-[13px]">
                          %
                        </span>
                      </>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => remove(r.key)}
                    title="Remove"
                    className="text-muted-foreground hover:text-bad shrink-0"
                  >
                    <Trash2 className="size-4" />
                    <span className="sr-only">Remove {r.name}</span>
                  </Button>
                </div>
              );
            })}
          </div>
          <p className={cn("text-[12px]", lastBp < 0 ? "text-bad font-semibold" : "text-muted-foreground")}>
            {lastBp < 0
              ? `The shares add up to ${formatPercent(usedBp)}: more than 100%. Lower one of them.`
              : `The last one (${rows[rows.length - 1].name || "new stakeholder"}) gets what is left: ${formatPercent(lastBp)}. Shares can have two decimals, e.g. 33.34.`}
          </p>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={add} disabled={rows.length >= 20}>
          <Plus className="size-4" />
          Add stakeholder
        </Button>
        <Button type="submit" disabled={pending || bad}>
          {pending ? "Saving…" : "Save stakeholders"}
        </Button>
        <FormMessage error={state.error} message={state.message} className="py-1" />
      </div>
    </form>
  );
}
