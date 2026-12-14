"use client";

import { startTransition as startAction, useActionState, useState, useTransition } from "react";
import { setMyDailyMealAction, setMyMealsAction, setStudentMealsAction } from "@/app/_actions/student-meals";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { TableBody } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { MEAL_SLOT_LABEL, MEAL_SLOTS, type MealSlot } from "@/server/domain/meals";
import type { ActionState } from "@/server/errors";
import type { MealDayState, MyMealDay } from "@/server/services/student-portal";

/**
 * Exact styling from prototype:
 * .mcell.on { background: #e8f7ed; color: #15803d; border-color: #b9e3c6; }
 * .mcell.off { background: #fdecec; color: #b42323; border-color: #f3c3c3; }
 * .mcell.office { background: var(--surface-3); color: var(--muted); border-color: var(--line); }
 */
const CELL: Record<MealDayState, { text: string; className: string; title: string }> = {
  on: {
    text: "✓",
    className: "border-[#b9e3c6] bg-[#e8f7ed] text-[#15803d]",
    title: "Meal on",
  },
  off: {
    text: "✕",
    className: "border-[#f3c3c3] bg-[#fdecec] text-[#b42323]",
    title: "You turned this meal off",
  },
  office_off: {
    text: "✕",
    className: "border-line bg-surface-3 text-muted",
    title: "Turned off by the office. Ask the office to turn it on.",
  },
  holiday: {
    text: "H",
    className: "border-warn-line bg-warn-bg text-warn",
    title: "Hostel holiday",
  },
};

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

/**
 * Day-by-day meals. Days that can still be changed have 40×32px tappable cells; every change is asked
 * about first and an alert says what was saved.
 */
export function MyMealCalendar({
  days,
  today,
  viewer = "student",
  student,
}: {
  days: MyMealDay[];
  today: string;
  /** "office" = an admin or cashier looking at a student's meals (wording about the student). */
  viewer?: "student" | "office";
  /** Office only: the student whose meals are changed. Without it the office view is read only. */
  student?: { id: string; name: string };
}) {
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [result, setResult] = useState<ActionState>({});
  const [, startTransition] = useTransition();
  const [confirm, confirmDialog] = useConfirm();
  const [notify, toasts] = useToast();
  const office = viewer === "office";
  const cellTitle = (state: MealDayState) =>
    office
      ? state === "off"
        ? "Off (the student turned it off, or the daily plan)"
        : state === "office_off"
          ? "Turned off by the office"
          : CELL[state].title
      : CELL[state].title;
  const tappable = (day: MyMealDay, state: MealDayState) =>
    day.editable && (office ? !!student && state !== "holiday" : state === "on" || state === "off");

  async function toggle(day: MyMealDay, slot: MealSlot) {
    const state = day.slots[slot];
    if (!tappable(day, state) || pendingKey) return;
    const turningOff = state === "on";
    const meal = MEAL_SLOT_LABEL[slot].toLowerCase();
    const ok = await confirm({
      title: office
        ? `Turn ${student?.name}'s ${meal} ${turningOff ? "OFF" : "ON"}?`
        : `Turn ${meal} ${turningOff ? "OFF" : "ON"}?`,
      message: office
        ? turningOff
          ? `No ${meal} for ${student?.name} on ${formatDate(day.date)}, and it will not be charged.`
          : `${MEAL_SLOT_LABEL[slot]} will be cooked for ${student?.name} on ${formatDate(day.date)} and charged.${state === "off" ? " The student had turned it off." : ""}`
        : turningOff
          ? `You will not get ${meal} on ${formatDate(day.date)}, and it will not be charged.`
          : `${MEAL_SLOT_LABEL[slot]} on ${formatDate(day.date)} will be cooked for you and charged.`,
      confirmLabel: turningOff ? "Yes, turn off" : "Yes, turn on",
    });
    if (!ok) return;
    const fd = new FormData();
    if (office && student) fd.set("studentId", student.id);
    fd.set("from", day.date);
    fd.set("to", day.date);
    fd.append("slots", slot);
    fd.set("on", turningOff ? "false" : "true");
    const key = `${day.date}|${slot}`;
    setPendingKey(key);
    startTransition(async () => {
      const r = await (office ? setStudentMealsAction : setMyMealsAction)({}, fd);
      setResult(r.ok ? {} : r);
      notify(
        r.ok
          ? {
              title: `${MEAL_SLOT_LABEL[slot]} ${turningOff ? "OFF" : "ON"} · ${formatDate(day.date)}`,
              message: r.message,
            }
          : { tone: "bad", title: "Not saved", message: r.error ?? "Please try again." },
      );
      setPendingKey(null);
    });
  }

  if (days.length === 0) {
    return (
      <p className="text-muted text-[13px]">
        {office ? "The student did not stay in the hostel this month." : "You did not stay in the hostel this month."}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {confirmDialog}
      {toasts}
      <FormMessage error={result.error} />
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-line text-muted border-b text-[12px]">
            <th className="py-2 text-left font-semibold">Date</th>
            {MEAL_SLOTS.map((slot) => (
              <th key={slot} className="py-2 text-center font-semibold">
                {MEAL_SLOT_LABEL[slot]}
              </th>
            ))}
          </tr>
        </thead>
        <TableBody
          focusIndex={Math.max(
            0,
            days.findIndex((d) => d.date >= today),
          )}
        >
          {days.map((d) => (
            <tr
              key={d.date}
              className={cn(
                "border-line-2 border-b transition-colors",
                d.date === today && "bg-brand-50/70 font-semibold",
                !d.editable && d.future && "opacity-80",
              )}
            >
              <td className="py-2 pr-1 whitespace-nowrap">
                <span className="text-ink font-bold">{Number(d.date.slice(8))}</span>{" "}
                <span className="text-muted text-[11.5px]">{WEEKDAY.format(new Date(`${d.date}T00:00:00Z`))}</span>
                {d.date === today && <span className="text-brand ml-1 text-[11px] font-bold">today</span>}
                {d.holidayNote && <span className="text-muted block text-[11px]">{d.holidayNote}</span>}
              </td>
              {MEAL_SLOTS.map((slot) => {
                const state = d.slots[slot];
                const cell = CELL[state];
                const canTap = tappable(d, state);
                const key = `${d.date}|${slot}`;
                return (
                  <td key={slot} className="py-1.5 text-center">
                    {canTap ? (
                      <button
                        type="button"
                        onClick={() => toggle(d, slot)}
                        disabled={pendingKey !== null}
                        title={`${cellTitle(state)}. Tap to turn ${state === "on" ? "off" : "on"}.`}
                        aria-label={`${MEAL_SLOT_LABEL[slot]} on ${d.date}: ${state === "on" ? "on" : "off"}. Tap to change.`}
                        className={cn(
                          "inline-flex h-[32px] w-[40px] cursor-pointer items-center justify-center rounded-[8px] border-2 text-[13px] font-bold transition-transform select-none active:scale-95",
                          cell.className,
                          pendingKey === key && "animate-pulse",
                        )}
                      >
                        {pendingKey === key ? "…" : cell.text}
                      </button>
                    ) : (
                      <span
                        title={cellTitle(state)}
                        className={cn(
                          "inline-flex h-[26px] w-[34px] items-center justify-center rounded-[6px] border text-[12px] font-bold opacity-75 select-none",
                          cell.className,
                        )}
                      >
                        {cell.text}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </TableBody>
      </table>
    </div>
  );
}

/**
 * Turn meals off (or back on) for several days at once, e.g. when going home. With `student` it is the
 * office doing it for that student.
 */
export function MealRangeForm({
  first,
  last,
  student,
}: {
  first: string;
  last: string;
  student?: { id: string; name: string };
}) {
  const [notify, toasts] = useToast();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await (student ? setStudentMealsAction : setMyMealsAction)(prev, fd);
    notify(
      r.ok
        ? { title: "Meals saved", message: r.message }
        : { tone: "bad", title: "Not saved", message: r.error ?? "Check the dates and meals." },
    );
    return r;
  }, {});
  const [from, setFrom] = useState(first);
  const [confirm, confirmDialog] = useConfirm();
  const e = state.fieldErrors;
  const id = student ? "office-meal" : "meal";

  return (
    <form
      action={formAction}
      onSubmit={async (ev) => {
        ev.preventDefault();
        const form = ev.currentTarget;
        const fd = new FormData(form);
        const slots = fd.getAll("slots").map((s) => MEAL_SLOT_LABEL[s as MealSlot]);
        const on = fd.get("on") === "true";
        const who = student ? `${student.name}'s ` : "";
        const ok = await confirm({
          title: on ? `Turn ${who}meals back ON?` : `Turn ${who}meals OFF?`,
          message: `${slots.join(", ") || "No meal chosen"} from ${formatDate(String(fd.get("from")))} to ${formatDate(String(fd.get("to")))}.`,
          confirmLabel: on ? "Yes, turn on" : "Yes, turn off",
        });
        if (ok) startAction(() => formAction(fd));
      }}
      className="flex flex-col gap-3.5"
    >
      {confirmDialog}
      {toasts}
      {student && <input type="hidden" name="studentId" value={student.id} />}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-from`}>From</Label>
          <Input
            id={`${id}-from`}
            type="date"
            name="from"
            min={first}
            max={last}
            value={from}
            onChange={(ev) => setFrom(ev.target.value)}
            required
          />
          {e?.from && <p className="text-bad text-xs">{e.from[0]}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-to`}>To (including)</Label>
          <Input id={`${id}-to`} type="date" name="to" min={from || first} max={last} defaultValue={first} required />
          {e?.to && <p className="text-bad text-xs">{e.to[0]}</p>}
        </div>
      </div>

      <fieldset className="flex flex-wrap gap-4 text-[13.5px]">
        <legend className="text-ink-2 mb-1.5 text-[12.5px] font-semibold">Meals</legend>
        {MEAL_SLOTS.map((slot) => (
          <label key={slot} className="text-ink flex cursor-pointer items-center gap-1.5">
            <input type="checkbox" name="slots" value={slot} defaultChecked className="accent-brand size-4" />
            {MEAL_SLOT_LABEL[slot]}
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-wrap gap-4 text-[13.5px]">
        <legend className="text-ink-2 mb-1.5 text-[12.5px] font-semibold">Turn</legend>
        <label className="text-ink flex cursor-pointer items-center gap-1.5">
          <input type="radio" name="on" value="false" defaultChecked className="accent-brand size-4" />
          {student ? "OFF" : "OFF (I will not eat)"}
        </label>
        <label className="text-ink flex cursor-pointer items-center gap-1.5">
          <input type="radio" name="on" value="true" className="accent-brand size-4" />
          {student ? "ON" : "Back ON"}
        </label>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <FormMessage error={state.error} message={state.message} className="py-1" />
      </div>
    </form>
  );
}

/** "Breakfast every day" switch: OFF = no breakfast every day from the next day that can still be changed. */
export function DailyMealSwitch({
  slot,
  on,
  since,
  from,
  today,
}: {
  slot: MealSlot;
  on: boolean;
  since: string | null;
  from: string;
  today: string;
}) {
  const [notify, toasts] = useToast();
  const [state, action, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await setMyDailyMealAction(prev, fd);
    notify(
      r.ok
        ? { title: "Saved", message: r.message }
        : { tone: "bad", title: "Not saved", message: r.error ?? "Please try again." },
    );
    return r;
  }, {});
  const [confirm, confirmDialog] = useConfirm();
  const label = MEAL_SLOT_LABEL[slot];
  return (
    <form
      action={action}
      onSubmit={async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const ok = await confirm({
          title: on ? `Turn ${label.toLowerCase()} OFF every day?` : `Turn ${label.toLowerCase()} back ON every day?`,
          message: on
            ? `From ${formatDate(from)} you will not get ${label.toLowerCase()} on any day until you turn it on again.`
            : `From ${formatDate(from)} ${label.toLowerCase()} will be cooked for you every day again.`,
          confirmLabel: on ? "Yes, turn off" : "Yes, turn on",
        });
        if (ok) startAction(() => action(fd));
      }}
      className="flex flex-col gap-2.5"
    >
      {confirmDialog}
      {toasts}
      <input type="hidden" name="slot" value={slot} />
      <input type="hidden" name="on" value={on ? "false" : "true"} />
      <div className="flex items-center justify-between gap-3">
        <div className="text-[13px]">
          <p className="text-ink font-semibold">{label} every day</p>
          <p className="text-muted text-[12px] leading-snug">
            {on
              ? `ON. Turn it off to skip ${label.toLowerCase()} every day from ${formatDate(from)}.`
              : since && since > today
                ? `OFF every day from ${formatDate(since)}.`
                : `OFF every day${since ? ` since ${formatDate(since)}` : ""}. Turn it on to eat ${label.toLowerCase()} again from ${formatDate(from)}.`}
          </p>
        </div>
        <button
          type="submit"
          role="switch"
          aria-checked={on}
          aria-label={`${label} every day`}
          disabled={pending}
          className={cn(
            "relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:opacity-60",
            on ? "border-ok bg-ok" : "border-line bg-surface-3",
          )}
        >
          <span
            className={cn(
              "inline-block size-5 rounded-full bg-white shadow-xs transition-transform",
              on ? "translate-x-5.5" : "translate-x-0.5",
            )}
          />
        </button>
      </div>
      {!on && (
        <p className="text-muted text-[11.5px]">
          You can still turn {label.toLowerCase()} on for any single day in the list below.
        </p>
      )}
      <FormMessage error={state.error} message={state.message} className="py-0.5" />
    </form>
  );
}
