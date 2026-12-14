"use client";

import { startTransition, useActionState, useMemo, useRef, useState } from "react";
import { saveMealDayAction } from "@/app/_actions/meals";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { TableBody } from "@/components/ui/table";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { MEAL_SLOT_LABEL, MEAL_SLOTS, type MealSlot } from "@/server/domain/meals";
import type { ActionState } from "@/server/errors";
import type { MealDayRow } from "@/server/services/meals";

type OffMap = Record<string, MealSlot[]>;

function toMap(rows: MealDayRow[]): OffMap {
  return Object.fromEntries(rows.map((r) => [r.studentId, r.off]));
}

export function MealGrid({
  buildingId,
  date,
  rows,
  holidays,
  readOnlyReason,
}: {
  buildingId: string;
  date: string;
  rows: MealDayRow[];
  holidays: Partial<Record<MealSlot, string>>;
  readOnlyReason: string | null;
}) {
  const [saved, setSaved] = useState<OffMap>(() => toMap(rows));
  const [offs, setOffs] = useState<OffMap>(() => toMap(rows));
  const [filter, setFilter] = useState("");
  // What was sent with the last save; becomes the "saved" baseline when the save succeeds.
  const submitted = useRef<OffMap>(offs);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const result = await saveMealDayAction(prev, fd);
    if (result.ok) setSaved(submitted.current);
    return result;
  }, {});

  const [confirm, confirmDialog] = useConfirm();
  const readOnly = readOnlyReason !== null;
  const isOff = (id: string, slot: MealSlot) => !!holidays[slot] || (offs[id] ?? []).includes(slot);

  const changes = useMemo(
    () =>
      rows.reduce((n, r) => {
        const a = [...(offs[r.studentId] ?? [])].sort().join();
        const b = [...(saved[r.studentId] ?? [])].sort().join();
        return n + (a === b ? 0 : 1);
      }, 0),
    [rows, offs, saved],
  );

  const onCount = (slot: MealSlot) => rows.filter((r) => !isOff(r.studentId, slot)).length;

  function toggle(id: string, slot: MealSlot) {
    if (readOnly || holidays[slot]) return;
    setOffs((prev) => {
      const current = prev[id] ?? [];
      return { ...prev, [id]: current.includes(slot) ? current.filter((s) => s !== slot) : [...current, slot] };
    });
  }

  function setColumn(slot: MealSlot, off: boolean) {
    if (readOnly || holidays[slot]) return;
    setOffs((prev) => {
      const next = { ...prev };
      for (const r of rows) {
        const current = next[r.studentId] ?? [];
        next[r.studentId] = off ? [...new Set([...current, slot])] : current.filter((s) => s !== slot);
      }
      return next;
    });
  }

  const q = filter.trim().toLowerCase();
  const visible = q
    ? rows.filter(
        (r) =>
          r.fullName.toLowerCase().includes(q) || r.roomNumber.toLowerCase().includes(q) || r.studentCode.includes(q),
      )
    : rows;

  const payload = JSON.stringify({
    buildingId,
    date,
    studentIds: rows.map((r) => r.studentId),
    offs: rows.flatMap((r) => (offs[r.studentId] ?? []).map((slot) => ({ studentId: r.studentId, slot }))),
  });

  if (rows.length === 0) {
    return <p className="text-muted-foreground text-sm">No students had a seat in this building on this date.</p>;
  }

  return (
    <form
      action={formAction}
      onSubmit={async (e) => {
        // Ask first: say whose meals change and how, then save.
        e.preventDefault();
        const form = e.currentTarget;
        const lines = rows.flatMap((r) => {
          const now = offs[r.studentId] ?? [];
          const before = saved[r.studentId] ?? [];
          const turnedOff = now.filter((s) => !before.includes(s)).map((s) => MEAL_SLOT_LABEL[s]);
          const turnedOn = before.filter((s) => !now.includes(s)).map((s) => MEAL_SLOT_LABEL[s]);
          if (!turnedOff.length && !turnedOn.length) return [];
          return [
            `${r.fullName} (${r.roomNumber}-${r.seatLabel}): ${[
              turnedOff.length ? `${turnedOff.join(", ")} OFF` : "",
              turnedOn.length ? `${turnedOn.join(", ")} ON` : "",
            ]
              .filter(Boolean)
              .join(" · ")}`,
          ];
        });
        const ok = await confirm({
          title: `Save meals for ${formatDate(date)}?`,
          message: `${changes} student(s) changed. The meal count and their bills will follow these changes.`,
          details: lines,
          confirmLabel: "Yes, save meals",
        });
        if (!ok) return;
        submitted.current = offs;
        startTransition(() => formAction(new FormData(form)));
      }}
      className="flex flex-col gap-4"
    >
      {confirmDialog}
      <input type="hidden" name="payload" value={payload} />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        {MEAL_SLOTS.map((slot) => (
          <div key={slot} className="bg-surface text-ink border-line shadow-card rounded-[12px] border p-[14px_16px]">
            <p className="text-muted-foreground text-[12.5px] leading-tight font-medium">
              {MEAL_SLOT_LABEL[slot]} — to cook
            </p>
            <p className="mt-0.5 text-2xl font-bold tabular-nums">{holidays[slot] ? "—" : onCount(slot)}</p>
            {holidays[slot] && (
              <p className="text-warn mt-1 truncate text-xs font-semibold">Holiday: {holidays[slot]}</p>
            )}
          </div>
        ))}
      </div>

      {readOnly && <FormMessage error={readOnlyReason} />}

      {rows.some((r) => r.byStudent.length > 0) && (
        <p className="text-muted-foreground text-xs">
          &quot;by student&quot; = the student turned this meal off from their phone. &quot;daily off&quot; = the
          student turned it off for every day.
        </p>
      )}

      <Input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter by name, room or Student ID"
        className="h-10 text-[13.5px] sm:max-w-sm"
      />

      <div className="bg-surface text-ink border-line shadow-card overflow-x-auto rounded-[12px] border">
        <table className="w-full border-collapse text-[13.5px]">
          <thead>
            <tr className="text-muted-foreground border-line border-b text-left text-xs font-semibold">
              <th className="px-3 py-2.5 whitespace-nowrap">Seat</th>
              <th className="px-3 py-2.5">Student</th>
              {MEAL_SLOTS.map((slot) => (
                <th key={slot} className="px-2 py-2.5 text-center">
                  <div className="text-ink-2 font-semibold">{MEAL_SLOT_LABEL[slot]}</div>
                  {!readOnly && !holidays[slot] && (
                    <div className="mt-0.5 flex justify-center gap-1.5 text-[11px] font-normal">
                      <button
                        type="button"
                        className="text-brand cursor-pointer font-medium hover:underline"
                        onClick={() => setColumn(slot, false)}
                      >
                        all on
                      </button>
                      <span className="text-line-2">·</span>
                      <button
                        type="button"
                        className="text-brand cursor-pointer font-medium hover:underline"
                        onClick={() => setColumn(slot, true)}
                      >
                        all off
                      </button>
                    </div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <TableBody className="[&_tr:hover]:bg-surface-2">
            {visible.map((r) => (
              <tr
                key={r.studentId}
                className="border-line-2 hover:bg-surface-2 border-b transition-colors last:border-0"
              >
                <td className="text-ink px-3 py-2.5 font-semibold whitespace-nowrap tabular-nums">
                  {r.roomNumber}-{r.seatLabel}
                </td>
                <td className="px-3 py-2.5">
                  <div className="text-ink font-semibold">{r.fullName}</div>
                  <div className="text-muted-foreground font-mono text-xs">ID {r.studentCode}</div>
                </td>
                {MEAL_SLOTS.map((slot) => {
                  const off = isOff(r.studentId, slot);
                  const holiday = !!holidays[slot];
                  return (
                    <td key={slot} className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => toggle(r.studentId, slot)}
                        disabled={readOnly || holiday}
                        aria-pressed={!off}
                        aria-label={`${MEAL_SLOT_LABEL[slot]} ${off ? "off" : "on"} for ${r.fullName}`}
                        className={cn(
                          "h-[34px] w-16 cursor-pointer rounded-[8px] border text-[12.5px] leading-tight font-bold transition-colors select-none",
                          holiday
                            ? "border-warn-line bg-warn-bg text-warn cursor-not-allowed opacity-80"
                            : off
                              ? "border-bad-line bg-bad-bg text-bad hover:bg-bad-bg/80"
                              : "border-ok-line bg-ok-bg text-ok hover:bg-ok-bg/80",
                          readOnly && "cursor-not-allowed opacity-60",
                        )}
                      >
                        {holiday ? "HOLIDAY" : off ? "OFF" : "ON"}
                        {off && !holiday && r.byStudent.includes(slot) && (
                          <span className="block text-[9px] leading-none font-normal opacity-80">
                            {r.normallyOff.includes(slot) ? "daily off" : "by student"}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </TableBody>
        </table>
      </div>

      {!readOnly && (
        <div className="bg-surface/95 border-line shadow-pop sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 rounded-[12px] border-t p-4 backdrop-blur md:-mx-6 md:px-6">
          <Button type="submit" disabled={pending || changes === 0}>
            {pending ? "Saving…" : "Save meals"}
          </Button>
          <span className="text-muted-foreground text-sm font-medium">
            {changes === 0 ? "No unsaved changes" : `${changes} student(s) changed — not saved yet`}
          </span>
          <FormMessage error={state.error} message={changes === 0 ? state.message : undefined} className="py-1" />
        </div>
      )}
    </form>
  );
}
