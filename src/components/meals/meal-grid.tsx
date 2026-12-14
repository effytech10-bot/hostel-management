"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { saveMealDayAction } from "@/app/_actions/meals";
import { FormMessage } from "@/components/ui/form-message";
import { useConfirm, type ConfirmOptions } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { TableBody } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { MEAL_SLOT_LABEL, MEAL_SLOTS, type MealSlot } from "@/server/domain/meals";
import type { ActionState } from "@/server/errors";
import type { MealDayRow } from "@/server/services/meals";

type OffMap = Record<string, MealSlot[]>;

function toMap(rows: MealDayRow[]): OffMap {
  return Object.fromEntries(rows.map((r) => [r.studentId, r.off]));
}

/**
 * One building's meals for one day. Every change (one meal, or a whole column) is asked about first and,
 * once confirmed, saved straight away; a short alert says what was saved.
 */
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
  const [offs, setOffs] = useState<OffMap>(() => toMap(rows));
  const [filter, setFilter] = useState("");
  // The last saved state (to go back to when a save fails) and what is being saved now.
  const saved = useRef<OffMap>(offs);
  const submitted = useRef<OffMap>(offs);
  const lastChange = useRef("");
  const [notify, toasts] = useToast();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const result = await saveMealDayAction(prev, fd);
    if (result.ok) {
      saved.current = submitted.current;
      notify({ title: "Meals saved", message: `${lastChange.current} ${result.message ?? ""}`.trim() });
    } else {
      setOffs(saved.current);
      notify({ tone: "bad", title: "Not saved", message: result.error ?? "Please try again." });
    }
    return result;
  }, {});

  const [confirm, confirmDialog] = useConfirm();
  const readOnly = readOnlyReason !== null;
  const isOff = (map: OffMap, id: string, slot: MealSlot) => !!holidays[slot] || (map[id] ?? []).includes(slot);
  const onCount = (slot: MealSlot) => rows.filter((r) => !isOff(offs, r.studentId, slot)).length;
  const payloadOf = (map: OffMap) =>
    JSON.stringify({
      buildingId,
      date,
      studentIds: rows.map((r) => r.studentId),
      offs: rows.flatMap((r) => (map[r.studentId] ?? []).map((slot) => ({ studentId: r.studentId, slot }))),
    });

  /** Ask, then save the whole day with this change. */
  async function apply(next: OffMap, ask: ConfirmOptions, done: string) {
    if (pending) return;
    if (!(await confirm(ask))) return;
    setOffs(next);
    submitted.current = next;
    lastChange.current = done;
    const fd = new FormData();
    fd.set("payload", payloadOf(next));
    startTransition(() => formAction(fd));
  }

  function toggle(r: MealDayRow, slot: MealSlot) {
    if (readOnly || holidays[slot]) return;
    const current = offs[r.studentId] ?? [];
    const turningOff = !current.includes(slot);
    const label = MEAL_SLOT_LABEL[slot];
    const next = {
      ...offs,
      [r.studentId]: turningOff ? [...current, slot] : current.filter((s) => s !== slot),
    };
    void apply(
      next,
      {
        title: `Turn ${label.toLowerCase()} ${turningOff ? "OFF" : "ON"} for ${r.fullName}?`,
        message: turningOff
          ? `Seat ${r.roomNumber}-${r.seatLabel} will not get ${label.toLowerCase()} on ${formatDate(date)}, and it will not be charged.`
          : `${label} will be cooked for seat ${r.roomNumber}-${r.seatLabel} on ${formatDate(date)} and charged.`,
        confirmLabel: turningOff ? "Yes, turn off" : "Yes, turn on",
      },
      `${r.fullName}: ${label} ${turningOff ? "OFF" : "ON"}.`,
    );
  }

  function setColumn(slot: MealSlot, off: boolean) {
    if (readOnly || holidays[slot]) return;
    const label = MEAL_SLOT_LABEL[slot];
    const affected = rows.filter((r) => isOff(offs, r.studentId, slot) !== off);
    if (affected.length === 0) {
      notify({ title: `${label} is already ${off ? "OFF" : "ON"} for everyone` });
      return;
    }
    const next = { ...offs };
    for (const r of affected) {
      const current = next[r.studentId] ?? [];
      next[r.studentId] = off ? [...current, slot] : current.filter((s) => s !== slot);
    }
    void apply(
      next,
      {
        title: `Turn ${label.toLowerCase()} ${off ? "OFF" : "ON"} for ${affected.length} student(s)?`,
        message: `${formatDate(date)}. ${off ? "They will not get it and it will not be charged." : "It will be cooked for them and charged."}`,
        details: affected.map((r) => `${r.fullName} (${r.roomNumber}-${r.seatLabel})`),
        confirmLabel: off ? "Yes, turn off" : "Yes, turn on",
        tone: affected.length > 5 ? "warn" : "meal",
      },
      `${label} ${off ? "OFF" : "ON"} for ${affected.length} student(s).`,
    );
  }

  const q = filter.trim().toLowerCase();
  const visible = q
    ? rows.filter(
        (r) =>
          r.fullName.toLowerCase().includes(q) || r.roomNumber.toLowerCase().includes(q) || r.studentCode.includes(q),
      )
    : rows;

  if (rows.length === 0) {
    return <p className="text-muted-foreground text-sm">No students had a seat in this building on this date.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      {confirmDialog}
      {toasts}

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

      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by name, room or Student ID"
          className="h-10 text-[13.5px] sm:max-w-sm"
        />
        {!readOnly && (
          <p className="text-muted-foreground text-[12.5px]">
            {pending ? (
              <span className="text-brand font-semibold">Saving…</span>
            ) : (
              "Tap ON / OFF to change a meal. You will be asked first, then it is saved at once."
            )}
          </p>
        )}
      </div>
      {!state.ok && state.error && <FormMessage error={state.error} />}

      {rows.some((r) => r.byStudent.length > 0) && (
        <p className="text-muted-foreground text-xs">
          &quot;by student&quot; = the student turned this meal off from their phone. &quot;daily off&quot; = the
          student&apos;s meal is off every day.
        </p>
      )}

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
                        disabled={pending}
                        className="text-brand cursor-pointer font-medium hover:underline disabled:opacity-50"
                        onClick={() => setColumn(slot, false)}
                      >
                        all on
                      </button>
                      <span className="text-line-2">·</span>
                      <button
                        type="button"
                        disabled={pending}
                        className="text-brand cursor-pointer font-medium hover:underline disabled:opacity-50"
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
                  const off = isOff(offs, r.studentId, slot);
                  const holiday = !!holidays[slot];
                  return (
                    <td key={slot} className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => toggle(r, slot)}
                        disabled={readOnly || holiday || pending}
                        aria-pressed={!off}
                        aria-label={`${MEAL_SLOT_LABEL[slot]} ${off ? "off" : "on"} for ${r.fullName}`}
                        className={cn(
                          "h-[34px] w-16 cursor-pointer rounded-[8px] border text-[12.5px] leading-tight font-bold transition-colors select-none disabled:cursor-wait",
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
    </div>
  );
}
