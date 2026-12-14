"use server";

import { revalidatePath } from "next/cache";
import { dailyMealSchema, myMealsSchema, officeMealPlanSchema, officeMealsSchema } from "@/lib/validation/meals";
import { requireRole } from "@/server/auth/session";
import type { ActionState } from "@/server/errors";
import { formToObject, runForm } from "@/server/forms";
import { formatDate } from "@/lib/dates";
import { MEAL_SLOT_LABEL } from "@/server/domain/meals";
import { setMyDailyMeal, setMyMeals, setStudentMealPlan, setStudentMeals } from "@/server/services/student-portal";

/** A student turning their own meals on/off. The student is taken from the login, never from the form. */
export async function setMyMealsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireRole("student");
  const input = { ...formToObject(formData), slots: formData.getAll("slots") };
  const { state, value } = await runForm(myMealsSchema, input, (d) => setMyMeals(actor, d));
  if (!value) return state;
  revalidatePath("/student", "layout");
  const on = formData.get("on") === "true";
  let message =
    value.changed === 0
      ? "Nothing to change. These meals were already like that."
      : `${value.changed} meal(s) turned ${on ? "ON" : "OFF"}.`;
  if (value.officeKept > 0) {
    message += ` ${value.officeKept} meal(s) were set by the office and were not changed. Ask the office.`;
  }
  return { ok: true, message };
}

/** The "every day" switch (e.g. no breakfast every day from tomorrow). */
export async function setMyDailyMealAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireRole("student");
  const { state, value } = await runForm(dailyMealSchema, formToObject(formData), (d) => setMyDailyMeal(actor, d));
  if (!value) return state;
  revalidatePath("/student", "layout");
  const on = formData.get("on") === "true";
  const slot = MEAL_SLOT_LABEL[formData.get("slot") as keyof typeof MEAL_SLOT_LABEL] ?? "Meal";
  return {
    ok: true,
    message: `${slot} is ${on ? "ON" : "OFF"} every day from ${formatDate(value.from)}. You can still change single days below.`,
  };
}

/** Meals changed by the office show up everywhere: the student's phone, the meal grid and the reports. */
function refreshAll() {
  revalidatePath("/admin", "layout");
  revalidatePath("/cashier", "layout");
  revalidatePath("/student", "layout");
}

const dayRange = (from: string, to: string) =>
  from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;

/** Admin or cashier turning one student's upcoming meals on/off (student profile → Meals). */
export async function setStudentMealsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireRole("admin", "cashier");
  const input = { ...formToObject(formData), slots: formData.getAll("slots") };
  const { state, value } = await runForm(officeMealsSchema, input, (d) => setStudentMeals(actor, d));
  if (!value) return state;
  refreshAll();
  const on = formData.get("on") === "true";
  const slots = formData
    .getAll("slots")
    .map((s) => MEAL_SLOT_LABEL[s as keyof typeof MEAL_SLOT_LABEL] ?? String(s))
    .join(", ");
  return {
    ok: true,
    message:
      value.changed === 0
        ? "Nothing to change. These meals were already like that."
        : `${slots} turned ${on ? "ON" : "OFF"} for ${dayRange(String(formData.get("from")), String(formData.get("to")))} (${value.changed} meal(s)).`,
  };
}

/** Admin or cashier setting a student's daily meal plan (e.g. no breakfast every day) from a date. */
export async function setStudentMealPlanAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireRole("admin", "cashier");
  const { state, value } = await runForm(officeMealPlanSchema, formToObject(formData), (d) =>
    setStudentMealPlan(actor, d),
  );
  if (!value) return state;
  refreshAll();
  const plan = (Object.keys(value.plan) as (keyof typeof MEAL_SLOT_LABEL)[])
    .map((slot) => `${MEAL_SLOT_LABEL[slot]} ${value.plan[slot] ? "ON" : "OFF"}`)
    .join(" · ");
  return {
    ok: true,
    message:
      value.changed.length === 0
        ? "Nothing to change. The daily plan was already like that."
        : `Every day from ${formatDate(value.from)}: ${plan}.`,
  };
}
