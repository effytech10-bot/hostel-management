"use client";

import { CalendarClock, Coffee, Moon, Sun, type LucideIcon } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { setStudentMealPlanAction } from "@/app/_actions/student-meals";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { defaultOn, MEAL_SLOT_LABEL, MEAL_SLOTS, type MealDefault, type MealSlot } from "@/server/domain/meals";
import type { ActionState } from "@/server/errors";

const ICON: Record<MealSlot, LucideIcon> = { breakfast: Coffee, lunch: Sun, dinner: Moon };
type Plan = Record<MealSlot, boolean>;

const planAt = (prefs: MealDefault[], date: string): Plan =>
  Object.fromEntries(MEAL_SLOTS.map((slot) => [slot, defaultOn(prefs, slot, date)])) as Plan;

/** "All meals ON", "No breakfast", "All meals OFF"… */
export function planName(plan: Plan): string {
  const off = MEAL_SLOTS.filter((s) => !plan[s]);
  if (off.length === 0) return "All meals ON";
  if (off.length === MEAL_SLOTS.length) return "All meals OFF";
  return `No ${off.map((s) => MEAL_SLOT_LABEL[s].toLowerCase()).join(" & ")}`;
}

const PRESETS: { label: string; plan: Plan }[] = [
  { label: "All on", plan: { breakfast: true, lunch: true, dinner: true } },
  { label: "No breakfast", plan: { breakfast: false, lunch: true, dinner: true } },
  { label: "All off", plan: { breakfast: false, lunch: false, dinner: false } },
];

function shift(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * A student's standing meal plan (what they eat every day unless a single day is changed), and, for the
 * office, a way to change it from a date.
 */
export function StudentMealPlan({
  student,
  prefs,
  today,
  first,
  last,
  canEdit,
}: {
  student: { id: string; name: string };
  prefs: MealDefault[];
  today: string;
  /** First and last day the office can still change. */
  first: string;
  last: string;
  canEdit: boolean;
}) {
  const now = planAt(prefs, today);
  const defaultFrom = first > today ? first : shift(today, 1) <= last ? shift(today, 1) : today;
  const [from, setFrom] = useState(defaultFrom);
  const [plan, setPlan] = useState<Plan>(() => planAt(prefs, defaultFrom));
  const [confirm, confirmDialog] = useConfirm();
  const [notify, toasts] = useToast();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await setStudentMealPlanAction(prev, fd);
    notify(
      r.ok
        ? { title: "Daily meal plan saved", message: r.message }
        : { tone: "bad", title: "Not saved", message: r.error ?? "Please try again." },
    );
    return r;
  }, {});

  const atFrom = planAt(prefs, from);
  const laterChanges = prefs.some((p) => p.fromDate > from);
  const changed = MEAL_SLOTS.filter((s) => plan[s] !== atFrom[s]);
  const dirty = changed.length > 0 || (laterChanges && from >= first);

  function onFrom(v: string) {
    setFrom(v);
    if (v) setPlan(planAt(prefs, v));
  }

  async function save() {
    const lines = MEAL_SLOTS.map(
      (s) =>
        `${MEAL_SLOT_LABEL[s]}: ${plan[s] ? "ON" : "OFF"} every day${plan[s] !== atFrom[s] ? ` (now ${atFrom[s] ? "ON" : "OFF"})` : ""}`,
    );
    const ok = await confirm({
      title: `Set ${student.name}'s daily meals to “${planName(plan)}”?`,
      message: `From ${formatDate(from)} on. Single days changed in the list stay as they are.${laterChanges ? " Later planned changes are replaced." : ""}`,
      details: lines,
      confirmLabel: "Yes, save plan",
    });
    if (!ok) return;
    const fd = new FormData();
    fd.set("studentId", student.id);
    fd.set("from", from);
    for (const s of MEAL_SLOTS) fd.set(s, plan[s] ? "on" : "off");
    startTransition(() => formAction(fd));
  }

  const upcoming = [...prefs].filter((p) => p.fromDate > today).sort((a, b) => a.fromDate.localeCompare(b.fromDate));

  return (
    <div className="flex flex-col gap-4">
      {confirmDialog}
      {toasts}

      <div className="bg-night relative overflow-hidden rounded-[16px] p-4 text-[#fbf6ee]">
        <span aria-hidden className="bg-sun absolute top-4 right-4 size-2 rounded-full" />
        <p className="text-[11.5px] font-semibold tracking-[0.12em] text-[#dcc9a6] uppercase">Every day, today</p>
        <p className="mt-1 text-[20px] leading-tight font-extrabold tracking-tight">{planName(now)}</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {MEAL_SLOTS.map((slot) => {
            const Icon = ICON[slot];
            const since = [...prefs]
              .filter((p) => p.slot === slot && p.fromDate <= today)
              .sort((a, b) => b.fromDate.localeCompare(a.fromDate))[0];
            return (
              <div
                key={slot}
                className={cn(
                  "rounded-[12px] border px-2.5 py-2",
                  now[slot] ? "border-white/15 bg-white/[0.07]" : "border-[#f3c3c3]/30 bg-[#b42323]/20",
                )}
              >
                <div className="flex items-center gap-1.5 text-[12px] font-semibold">
                  <Icon className="size-3.5 opacity-80" />
                  {MEAL_SLOT_LABEL[slot]}
                </div>
                <p className={cn("mt-0.5 text-[13px] font-extrabold", now[slot] ? "text-white" : "text-[#ffc4c4]")}>
                  {now[slot] ? "ON" : "OFF"}
                </p>
                <p className="text-[10.5px] leading-tight text-[#dcc9a6]">
                  {since ? `since ${formatDate(since.fromDate)}` : "from admission"}
                </p>
              </div>
            );
          })}
        </div>
        {upcoming.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1 text-[12px] text-[#dcc9a6]">
            {upcoming.map((u) => (
              <li key={`${u.slot}-${u.fromDate}`} className="flex items-center gap-1.5">
                <CalendarClock className="size-3.5" />
                {MEAL_SLOT_LABEL[u.slot]} {u.isOn ? "ON" : "OFF"} from {formatDate(u.fromDate)}
              </li>
            ))}
          </ul>
        )}
      </div>

      {canEdit ? (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => {
              const active = MEAL_SLOTS.every((s) => p.plan[s] === plan[s]);
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPlan(p.plan)}
                  aria-pressed={active}
                  className={cn(
                    "h-8 cursor-pointer rounded-full border px-3 text-[12.5px] font-semibold transition-colors",
                    active
                      ? "border-night bg-night text-[#fbf6ee]"
                      : "border-line bg-surface text-ink-2 hover:bg-surface-2",
                  )}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="border-line divide-line-2 divide-y rounded-[14px] border">
            {MEAL_SLOTS.map((slot) => {
              const Icon = ICON[slot];
              const on = plan[slot];
              return (
                <div key={slot} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 text-[13.5px]">
                    <span className="bg-surface-2 text-ink-2 grid size-8 place-items-center rounded-[10px]">
                      <Icon className="size-4" />
                    </span>
                    <div>
                      <p className="text-ink font-semibold">{MEAL_SLOT_LABEL[slot]} every day</p>
                      <p className={cn("text-[12px] font-semibold", on ? "text-ok" : "text-bad")}>
                        {on ? "ON" : "OFF"}
                        {on !== atFrom[slot] && <span className="text-muted font-normal"> · changed</span>}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${MEAL_SLOT_LABEL[slot]} every day`}
                    onClick={() => setPlan((p) => ({ ...p, [slot]: !p[slot] }))}
                    className={cn(
                      "relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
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
              );
            })}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="plan-from">From</Label>
              <Input
                id="plan-from"
                type="date"
                min={first}
                max={last}
                value={from}
                onChange={(e) => onFrom(e.target.value)}
                className="h-10 w-auto"
              />
            </div>
            <Button type="button" onClick={save} disabled={pending || !dirty || !from}>
              {pending ? "Saving…" : "Save plan"}
            </Button>
          </div>
          <FormMessage error={state.error} message={state.message} className="py-0.5" />
        </div>
      ) : (
        <p className="text-muted text-[12.5px]">This student has left the hostel, so the plan cannot change.</p>
      )}
    </div>
  );
}
