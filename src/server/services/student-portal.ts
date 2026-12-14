import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNull, lte, or } from "drizzle-orm";
import {
  addMonths,
  dhakaDate,
  datesInPeriod,
  formatDate,
  periodEnd,
  periodOf,
  periodStart,
  type DateString,
  type Period,
} from "@/lib/dates";
import type { MyMealsInput, OfficeMealPlanInput, OfficeMealsInput } from "@/lib/validation/meals";
import { writeAudit } from "@/server/audit";
import { assertRole, type SessionUser } from "@/server/auth/session";
import { db, type DbOrTx } from "@/server/db/client";
import {
  batches,
  buildings,
  mealHolidays,
  mealOffs,
  mealPreferences,
  mealSettlements,
  paymentAccounts,
  rooms,
  seatAssignments,
  seats,
  students,
} from "@/server/db/schema";
import { mealCost } from "@/server/domain/billing";
import {
  buildingOnDate,
  countMeals,
  defaultOn,
  firstStudentMealDate,
  formatHour,
  MEAL_SLOTS,
  mealDateEditError,
  mealKey,
  shiftDate,
  type MealDefault,
  type MealSlot,
  type SeatInterval,
} from "@/server/domain/meals";
import { AppError } from "@/server/errors";
import { signedPhotoUrls } from "@/server/storage";
import { computeMealCounts, loadMealDefaults } from "./meals";
import { getMealCutoffHour } from "./org-settings";
import { assertPeriodOpen, isPeriodLocked } from "./periods";
import { getEffectiveRates } from "./rates";
import { getStudentDetail } from "./students";
import { mealLockDates } from "./token-engine";

/**
 * The student's own screens. Every function here finds the student from the LOGIN (membership),
 * never from an id in the URL, so a student can only ever see their own data.
 */

async function myStudentRow(actor: SessionUser) {
  assertRole(actor, "student");
  const [row] = await db()
    .select()
    .from(students)
    .leftJoin(batches, eq(batches.id, students.batchId))
    .where(and(eq(students.membershipId, actor.membershipId), eq(students.orgId, actor.orgId)))
    .limit(1);
  if (!row) throw new AppError("NOT_FOUND", "Your student profile was not found. Please contact the hostel office.");
  return row;
}

export async function getMyStudent(actor: SessionUser) {
  const row = await myStudentRow(actor);
  const s = row.students;
  const [current] = await db()
    .select({
      buildingCode: buildings.code,
      buildingName: buildings.name,
      roomNumber: rooms.number,
      seatLabel: seats.label,
      rentPaisa: seatAssignments.rentPaisa,
      startDate: seatAssignments.startDate,
    })
    .from(seatAssignments)
    .innerJoin(buildings, eq(buildings.id, seatAssignments.buildingId))
    .innerJoin(rooms, eq(rooms.id, seatAssignments.roomId))
    .innerJoin(seats, eq(seats.id, seatAssignments.seatId))
    .where(and(eq(seatAssignments.studentId, s.id), isNull(seatAssignments.endDate)))
    .limit(1);
  const photos = await signedPhotoUrls([s.photoPath]);
  return {
    id: s.id,
    studentCode: s.studentCode,
    fullName: s.fullName,
    fatherName: s.fatherName,
    phone: s.phone,
    guardianPhone: s.guardianPhone,
    permanentAddress: s.permanentAddress,
    school: s.school,
    college: s.college,
    classYear: s.classYear,
    group: s.group,
    roll: s.roll,
    university: s.university,
    hscBatch: s.hscBatch,
    homeDistrict: s.homeDistrict,
    upazila: s.upazila,
    facebookUrl: s.facebookUrl,
    whatsapp: s.whatsapp,
    status: s.status,
    admissionDate: s.admissionDate,
    leftDate: s.leftDate,
    batchName: row.batches?.name ?? null,
    current: current ?? null,
    photoUrl: s.photoPath ? (photos.get(s.photoPath) ?? null) : null,
  };
}

export type MyStudent = Awaited<ReturnType<typeof getMyStudent>>;

/** When this student can change their own meals right now. */
export type MyMealRules = {
  /** null = only the office changes meals. */
  cutoffHour: number | null;
  cutoffText: string | null;
  firstEditable: DateString | null;
  lastEditable: DateString | null;
};

function mealRules(cutoffHour: number | null, active: boolean, now = new Date()): MyMealRules {
  const today = dhakaDate(now);
  if (cutoffHour === null || !active) {
    return { cutoffHour, cutoffText: null, firstEditable: null, lastEditable: null };
  }
  return {
    cutoffHour,
    cutoffText: formatHour(cutoffHour),
    firstEditable: firstStudentMealDate(now, cutoffHour, today),
    lastEditable: shiftDate(today, 31),
  };
}

/** Where students can send money (bKash, Nagad, bank). Cash is paid at the office, so it is not listed. */
export async function listPayToAccounts(actor: SessionUser) {
  assertRole(actor, "student");
  return db()
    .select({
      id: paymentAccounts.id,
      name: paymentAccounts.name,
      method: paymentAccounts.method,
      details: paymentAccounts.details,
    })
    .from(paymentAccounts)
    .where(and(eq(paymentAccounts.orgId, actor.orgId), eq(paymentAccounts.isActive, true)))
    .orderBy(asc(paymentAccounts.method), asc(paymentAccounts.name))
    .then((rows) => rows.filter((r) => r.method !== "cash"));
}

// ---------------------------------------------------------------------------
// Meals
// ---------------------------------------------------------------------------

/** "off" = the student turned it off; "office_off" = the office did (only the office can turn it back on). */
export type MealDayState = "on" | "off" | "office_off" | "holiday";
export type MyMealDay = {
  date: DateString;
  /** false = no seat that day (before joining / after leaving). */
  inHostel: boolean;
  future: boolean;
  /** The student can still change this day's meals themselves. */
  editable: boolean;
  slots: Record<MealSlot, MealDayState>;
  holidayNote: string | null;
};

export async function getMyMealMonth(actor: SessionUser, period: Period) {
  const row = await myStudentRow(actor);
  return mealMonthOf(actor.orgId, row.students, period);
}

type StudentForMeals = Pick<
  typeof students.$inferSelect,
  "id" | "membershipId" | "status" | "leftDate" | "admissionDate"
>;

/**
 * One student's meals in a month, day by day, with counts and cost. "off" = the student turned it off
 * themselves, "office_off" = somebody else did. `editable` is about the student's own phone.
 */
async function mealMonthOf(orgId: string, s: StudentForMeals, period: Period) {
  const start = periodStart(period);
  const end = periodEnd(period);
  const today = dhakaDate();

  const [assignments, offRows, holidayRows, settlementRows, ratesInfo] = await Promise.all([
    db()
      .select({
        start: seatAssignments.startDate,
        end: seatAssignments.endDate,
        buildingId: seatAssignments.buildingId,
      })
      .from(seatAssignments)
      .where(
        and(
          eq(seatAssignments.studentId, s.id),
          lte(seatAssignments.startDate, end),
          or(isNull(seatAssignments.endDate), gt(seatAssignments.endDate, start)),
        ),
      ),
    db()
      .select({ date: mealOffs.date, slot: mealOffs.slot, turnedOn: mealOffs.turnedOn, createdBy: mealOffs.createdBy })
      .from(mealOffs)
      .where(and(eq(mealOffs.studentId, s.id), gte(mealOffs.date, start), lte(mealOffs.date, end))),
    db()
      .select({
        buildingId: mealHolidays.buildingId,
        date: mealHolidays.date,
        slot: mealHolidays.slot,
        note: mealHolidays.note,
      })
      .from(mealHolidays)
      .where(and(eq(mealHolidays.orgId, orgId), gte(mealHolidays.date, start), lte(mealHolidays.date, end))),
    db()
      .select()
      .from(mealSettlements)
      .where(and(eq(mealSettlements.studentId, s.id), eq(mealSettlements.period, period)))
      .limit(1),
    getEffectiveRates(db(), orgId, period),
  ]);
  const [cutoffHour, locked, defaultsMap] = await Promise.all([
    getMealCutoffHour(db(), orgId),
    isPeriodLocked(db(), orgId, period),
    loadMealDefaults(db(), [s.id], "9999-12-31"),
  ]);
  const rules = mealRules(cutoffHour, s.status === "active");
  const defaults = defaultsMap.get(s.id) ?? [];
  const exceptions = new Map(offRows.map((o) => [mealKey(o.date, o.slot), o]));

  const intervals: SeatInterval[] = assignments;
  const offs = new Set(offRows.filter((o) => !o.turnedOn).map((o) => mealKey(o.date, o.slot)));
  const ons = new Set(offRows.filter((o) => o.turnedOn).map((o) => mealKey(o.date, o.slot)));
  const holidaysAll = new Set<string>();
  const holidaysByBuilding = new Map<string, Set<string>>();
  const holidayNotes = new Map<string, string>();
  for (const h of holidayRows) {
    const key = mealKey(h.date, h.slot);
    if (h.note) holidayNotes.set(`${h.buildingId ?? "*"}|${h.date}`, h.note);
    if (!h.buildingId) holidaysAll.add(key);
    else {
      const set = holidaysByBuilding.get(h.buildingId) ?? new Set<string>();
      set.add(key);
      holidaysByBuilding.set(h.buildingId, set);
    }
  }

  const lastDay = s.leftDate ?? undefined;
  const days: MyMealDay[] = datesInPeriod(period).map((date) => {
    const buildingId = buildingOnDate(intervals, date);
    const inHostel = !!buildingId && (!lastDay || date <= lastDay);
    const slots = {} as Record<MealSlot, MealDayState>;
    for (const slot of MEAL_SLOTS) {
      const key = mealKey(date, slot);
      const ex = exceptions.get(key);
      slots[slot] =
        holidaysAll.has(key) || (buildingId && holidaysByBuilding.get(buildingId)?.has(key))
          ? "holiday"
          : ex
            ? ex.turnedOn
              ? "on"
              : ex.createdBy !== s.membershipId
                ? "office_off"
                : "off"
            : defaultOn(defaults, slot, date)
              ? "on"
              : "off";
    }
    return {
      date,
      inHostel,
      future: date > today,
      editable:
        inHostel &&
        !locked &&
        !!rules.firstEditable &&
        date >= rules.firstEditable &&
        date <= (rules.lastEditable ?? ""),
      slots,
      holidayNote: holidayNotes.get(`${buildingId}|${date}`) ?? holidayNotes.get(`*|${date}`) ?? null,
    };
  });

  const base = { period, intervals, offs, ons, defaults, holidaysAll, holidaysByBuilding };
  const soFarUntil = lastDay && lastDay < today ? lastDay : today;
  const soFar = countMeals({ ...base, until: soFarUntil });
  const wholeMonth = countMeals({ ...base, until: lastDay });
  const rates = ratesInfo?.rates ?? null;

  const settlement = settlementRows[0] ?? null;
  return {
    period,
    days,
    soFar,
    wholeMonth,
    rates: rates
      ? {
          breakfastRatePaisa: rates.breakfastRatePaisa,
          lunchRatePaisa: rates.lunchRatePaisa,
          dinnerRatePaisa: rates.dinnerRatePaisa,
        }
      : null,
    soFarCostPaisa: rates ? mealCost(soFar, rates) : null,
    wholeMonthCostPaisa: rates ? mealCost(wholeMonth, rates) : null,
    settlement: settlement
      ? {
          breakfast: settlement.breakfast,
          lunch: settlement.lunch,
          dinner: settlement.dinner,
          costPaisa: settlement.costPaisa,
          depositPaisa: settlement.depositPaisa,
          differencePaisa: settlement.differencePaisa,
        }
      : null,
    admissionDate: s.admissionDate,
    rules,
    breakfastDaily: dailySetting(defaults, "breakfast", rules.firstEditable ?? today, today),
  };
}

/**
 * A student's meals for the office (admin or cashier with access to the student's building): the month day by
 * day, and every month since admission with its counts, cost and settlement, plus what the office can still change.
 */
export async function getStudentMeals(actor: SessionUser, studentId: string, period: Period) {
  assertRole(actor, "admin", "cashier");
  const detail = await getStudentDetail(actor, studentId);
  const s = detail.student;
  const today = dhakaDate();
  const [month, locks, defaultsMap, periodLocked] = await Promise.all([
    mealMonthOf(actor.orgId, s, period),
    mealLockDates(db(), [s.id]),
    loadMealDefaults(db(), [s.id], "9999-12-31"),
    isPeriodLocked(db(), actor.orgId, period),
  ]);
  // What the office can still change: from today, up to 31 days ahead, after the last day settled on a token.
  const lockedUntil = locks.get(s.id) ?? null;
  const edit = {
    canEdit: s.status === "active",
    first: lockedUntil && lockedUntil >= today ? shiftDate(lockedUntil, 1) : today,
    last: shiftDate(today, 31),
    lockedUntil,
  };
  const officeDays = month.days.map((d) => ({
    ...d,
    editable: edit.canEdit && !periodLocked && d.inHostel && d.date >= edit.first && d.date <= edit.last,
  }));

  const first = periodOf(s.admissionDate);
  const last = s.leftDate ? periodOf(s.leftDate) : periodOf(dhakaDate());
  const months: Period[] = [];
  for (let p = last; p >= first && months.length < 36; p = addMonths(p, -1)) months.push(p);
  const [settlements, history] = await Promise.all([
    db()
      .select()
      .from(mealSettlements)
      .where(eq(mealSettlements.studentId, s.id))
      .orderBy(desc(mealSettlements.period)),
    Promise.all(
      months.map(async (p) => {
        const [rows, eff] = await Promise.all([
          computeMealCounts(db(), actor.orgId, p, null, { studentIds: [s.id] }),
          getEffectiveRates(db(), actor.orgId, p),
        ]);
        const c = rows[0] ?? { breakfast: 0, lunch: 0, dinner: 0, days: 0, halfUnits: 0 };
        return {
          period: p,
          running: p === periodOf(dhakaDate()),
          breakfast: c.breakfast,
          lunch: c.lunch,
          dinner: c.dinner,
          days: c.days,
          halfUnits: c.halfUnits,
          costPaisa: eff ? mealCost(c, eff.rates) : null,
        };
      }),
    ),
  ]);
  return {
    student: {
      id: s.id,
      fullName: s.fullName,
      studentCode: s.studentCode,
      status: s.status,
      admissionDate: s.admissionDate,
      leftDate: s.leftDate,
    },
    current: detail.current,
    month: { ...month, days: officeDays },
    /** The daily plan: each meal's ON/OFF settings with the day they start (none = ON). */
    prefs: defaultsMap.get(s.id) ?? [],
    edit,
    history: history.map((h) => {
      const st = settlements.filter((x) => x.period === h.period);
      return {
        ...h,
        settled: st.length > 0,
        depositPaisa: st.reduce((t, x) => t + x.depositPaisa, 0),
        differencePaisa: st.reduce((t, x) => t + x.differencePaisa, 0),
      };
    }),
  };
}
export type StudentMeals = Awaited<ReturnType<typeof getStudentMeals>>;

/**
 * The student's "every day" switch for a meal: its state for the next day they can change,
 * and since when a daily OFF has been (or will be) in force.
 */
function dailySetting(defaults: MealDefault[], slot: MealSlot, at: DateString, today: DateString) {
  const on = defaultOn(defaults, slot, at);
  const inForce = defaults
    .filter((d) => d.slot === slot && d.fromDate <= at)
    .sort((a, b) => b.fromDate.localeCompare(a.fromDate))[0];
  return { on, since: on ? null : (inForce?.fromDate ?? null), onToday: defaultOn(defaults, slot, today) };
}

/**
 * The student's switch: breakfast OFF (or back ON) every day, from the next day they can still change.
 * Their own day-by-day breakfast changes from that day are cleared; the office's changes stay.
 */
export async function setMyDailyMeal(
  actor: SessionUser,
  input: { slot: MealSlot; on: boolean },
  now = new Date(),
): Promise<{ from: DateString; changed: boolean }> {
  const row = await myStudentRow(actor);
  const s = row.students;
  if (s.status !== "active") throw new AppError("VALIDATION", "You have left the hostel.");
  const cutoffHour = await getMealCutoffHour(db(), actor.orgId);
  const rules = mealRules(cutoffHour, true, now);
  if (!rules.firstEditable) {
    throw new AppError("FORBIDDEN", "Meals are changed by the hostel office. Please tell the office.");
  }
  const from = rules.firstEditable;
  await assertPeriodOpen(db(), actor.orgId, from);

  return db().transaction(async (tx) => {
    const current = (await loadMealDefaults(tx, [s.id], "9999-12-31")).get(s.id) ?? [];
    const before = current.filter((d) => !(d.slot === input.slot && d.fromDate >= from));
    const wasOn = defaultOn(current, input.slot, from);

    // Drop any pending change for this meal from `from` on, then add the new one if it is still a change.
    await tx
      .delete(mealPreferences)
      .where(
        and(
          eq(mealPreferences.studentId, s.id),
          eq(mealPreferences.slot, input.slot),
          gte(mealPreferences.fromDate, from),
        ),
      );
    if (defaultOn(before, input.slot, from) !== input.on) {
      await tx.insert(mealPreferences).values({
        orgId: actor.orgId,
        studentId: s.id,
        slot: input.slot,
        isOn: input.on,
        fromDate: from,
        createdBy: actor.membershipId,
      });
    }
    // The switch applies to every day from `from`: clear the student's own day-by-day changes of this meal.
    await tx
      .delete(mealOffs)
      .where(
        and(
          eq(mealOffs.studentId, s.id),
          eq(mealOffs.slot, input.slot),
          eq(mealOffs.createdBy, actor.membershipId),
          gte(mealOffs.date, from),
        ),
      );
    await writeAudit(tx, {
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      action: input.on ? "meal.student_daily_on" : "meal.student_daily_off",
      entityType: "student",
      entityId: s.id,
      after: { slot: input.slot, on: input.on, from },
    });
    return { from, changed: wasOn !== input.on };
  });
}

/** The meals that exist for a student on these days: days with a seat, minus holidays. */
async function mealTargets(tx: DbOrTx, orgId: string, studentId: string, dates: DateString[], slots: MealSlot[]) {
  const from = dates[0];
  const to = dates[dates.length - 1];
  const [intervals, holidayRows] = await Promise.all([
    tx
      .select({
        start: seatAssignments.startDate,
        end: seatAssignments.endDate,
        buildingId: seatAssignments.buildingId,
      })
      .from(seatAssignments)
      .where(
        and(
          eq(seatAssignments.studentId, studentId),
          lte(seatAssignments.startDate, to),
          or(isNull(seatAssignments.endDate), gt(seatAssignments.endDate, from)),
        ),
      ),
    tx
      .select({ buildingId: mealHolidays.buildingId, date: mealHolidays.date, slot: mealHolidays.slot })
      .from(mealHolidays)
      .where(and(eq(mealHolidays.orgId, orgId), gte(mealHolidays.date, from), lte(mealHolidays.date, to))),
  ]);
  const isHoliday = (date: DateString, slot: MealSlot, buildingId: string) =>
    holidayRows.some(
      (h) => h.date === date && h.slot === slot && (h.buildingId === null || h.buildingId === buildingId),
    );
  return dates.flatMap((date) => {
    const buildingId = buildingOnDate(intervals, date);
    if (!buildingId) return [];
    return slots.filter((slot) => !isHoliday(date, slot, buildingId)).map((slot) => ({ date, slot, buildingId }));
  });
}

/**
 * A student turns their own meals OFF or back ON, for one day or a range (e.g. going home).
 * Allowed only before the deadline (the night before, at the hour the admin chose).
 * Turning ON only undoes the student's own OFFs: meals the office turned off stay off.
 */
export async function setMyMeals(
  actor: SessionUser,
  input: MyMealsInput,
  now = new Date(),
): Promise<{ changed: number; officeKept: number }> {
  const row = await myStudentRow(actor);
  const s = row.students;
  if (s.status !== "active") throw new AppError("VALIDATION", "You have left the hostel.");
  const cutoffHour = await getMealCutoffHour(db(), actor.orgId);
  const rules = mealRules(cutoffHour, true, now);
  if (!rules.firstEditable || !rules.cutoffText) {
    throw new AppError("FORBIDDEN", "Meals are changed by the hostel office. Please tell the office.");
  }
  if (input.from < rules.firstEditable) {
    throw new AppError(
      "VALIDATION",
      `Too late. A day's meals can be changed until ${rules.cutoffText} the night before. The first day you can change now is ${rules.firstEditable}.`,
    );
  }
  const rangeError = mealDateEditError(input.to, dhakaDate(now));
  if (rangeError) throw new AppError("VALIDATION", rangeError);

  const dates: DateString[] = [];
  for (let d = input.from; d <= input.to; d = shiftDate(d, 1)) dates.push(d);
  const slots = [...new Set(input.slots)];

  return db().transaction(async (tx) => {
    for (const period of new Set(dates.map(periodOf))) await assertPeriodOpen(tx, actor.orgId, period);

    const targets = await mealTargets(tx, actor.orgId, s.id, dates, slots);
    if (targets.length === 0) throw new AppError("VALIDATION", "No meals to change on these days.");
    const targetDates = [...new Set(targets.map((t) => t.date))];

    const [existing, defaultsMap] = await Promise.all([
      tx
        .select({
          id: mealOffs.id,
          date: mealOffs.date,
          slot: mealOffs.slot,
          turnedOn: mealOffs.turnedOn,
          createdBy: mealOffs.createdBy,
        })
        .from(mealOffs)
        .where(and(eq(mealOffs.studentId, s.id), inArray(mealOffs.date, targetDates), inArray(mealOffs.slot, slots))),
      loadMealDefaults(tx, [s.id], input.to),
    ]);
    const defaults = defaultsMap.get(s.id);
    const byKey = new Map(existing.map((e) => [mealKey(e.date, e.slot), e]));

    let changed = 0;
    let officeKept = 0;
    const remove: string[] = [];
    const flip: string[] = [];
    const add: { date: DateString; slot: MealSlot; buildingId: string }[] = [];
    for (const t of targets) {
      const ex = byKey.get(mealKey(t.date, t.slot));
      if (ex && ex.createdBy !== actor.membershipId) {
        // The office decided this meal: only the office can change it.
        if (ex.turnedOn !== input.on) officeKept++;
        continue;
      }
      const normallyOn = defaultOn(defaults, t.slot, t.date);
      const nowOn = ex ? ex.turnedOn : normallyOn;
      if (nowOn === input.on) continue;
      changed++;
      if (input.on === normallyOn) {
        if (ex) remove.push(ex.id);
      } else if (ex) flip.push(ex.id);
      else add.push(t);
    }
    if (remove.length) await tx.delete(mealOffs).where(inArray(mealOffs.id, remove));
    if (flip.length) await tx.update(mealOffs).set({ turnedOn: input.on }).where(inArray(mealOffs.id, flip));
    if (add.length) {
      await tx.insert(mealOffs).values(
        add.map((t) => ({
          orgId: actor.orgId,
          studentId: s.id,
          buildingId: t.buildingId,
          date: t.date,
          slot: t.slot,
          turnedOn: input.on,
          createdBy: actor.membershipId,
        })),
      );
    }

    await writeAudit(tx, {
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      action: input.on ? "meal.student_on" : "meal.student_off",
      entityType: "student",
      entityId: s.id,
      after: { ...input, changed },
    });
    return { changed, officeKept };
  });
}

// ---------------------------------------------------------------------------
// The office changing one student's meals (student profile → Meals)
// ---------------------------------------------------------------------------

async function officeMealStudent(actor: SessionUser, studentId: string) {
  assertRole(actor, "admin", "cashier");
  const { student } = await getStudentDetail(actor, studentId);
  if (student.status !== "active") {
    throw new AppError("VALIDATION", "This student has left the hostel, so their meals cannot change.");
  }
  return student;
}

/** The office changes meals from today, up to 31 days ahead, and never a day already settled on a token. */
function assertOfficeWindow(from: DateString, to: DateString, today: DateString, lockedUntil: DateString | null) {
  if (from < today) {
    throw new AppError("VALIDATION", "Days before today cannot be changed here. Use Meals → Daily entry.");
  }
  const last = shiftDate(today, 31);
  if (to > last)
    throw new AppError("VALIDATION", `Meals can be planned up to 31 days ahead (until ${formatDate(last)}).`);
  if (lockedUntil && from <= lockedUntil) {
    throw new AppError(
      "VALIDATION",
      `Meals until ${formatDate(lockedUntil)} are already settled on a token and cannot change. Start after that day.`,
    );
  }
}

/**
 * The office turns one student's meals OFF or ON for upcoming days. Unlike the student's own phone, this
 * changes any meal, including ones the student turned off; the change is marked as made by the office.
 */
export async function setStudentMeals(
  actor: SessionUser,
  input: OfficeMealsInput,
  now = new Date(),
): Promise<{ changed: number }> {
  const s = await officeMealStudent(actor, input.studentId);
  const today = dhakaDate(now);
  const dates: DateString[] = [];
  for (let d = input.from; d <= input.to && dates.length <= 62; d = shiftDate(d, 1)) dates.push(d);
  const slots = [...new Set(input.slots)];

  return db().transaction(async (tx) => {
    const locks = await mealLockDates(tx, [s.id]);
    assertOfficeWindow(input.from, input.to, today, locks.get(s.id) ?? null);
    for (const period of new Set(dates.map(periodOf))) await assertPeriodOpen(tx, actor.orgId, period);

    const targets = await mealTargets(tx, actor.orgId, s.id, dates, slots);
    if (targets.length === 0) {
      throw new AppError("VALIDATION", "No meals to change on these days (no seat, or a holiday).");
    }
    const targetDates = [...new Set(targets.map((t) => t.date))];
    const [existing, defaultsMap] = await Promise.all([
      tx
        .select({ id: mealOffs.id, date: mealOffs.date, slot: mealOffs.slot, turnedOn: mealOffs.turnedOn })
        .from(mealOffs)
        .where(and(eq(mealOffs.studentId, s.id), inArray(mealOffs.date, targetDates), inArray(mealOffs.slot, slots))),
      loadMealDefaults(tx, [s.id], input.to),
    ]);
    const defaults = defaultsMap.get(s.id);
    const byKey = new Map(existing.map((e) => [mealKey(e.date, e.slot), e]));

    let changed = 0;
    const remove: string[] = [];
    const flip: string[] = [];
    const add: { date: DateString; slot: MealSlot; buildingId: string }[] = [];
    for (const t of targets) {
      const ex = byKey.get(mealKey(t.date, t.slot));
      const normallyOn = defaultOn(defaults, t.slot, t.date);
      const nowOn = ex ? ex.turnedOn : normallyOn;
      if (nowOn === input.on) continue;
      changed++;
      if (input.on === normallyOn) {
        if (ex) remove.push(ex.id);
      } else if (ex) flip.push(ex.id);
      else add.push(t);
    }
    if (remove.length) await tx.delete(mealOffs).where(inArray(mealOffs.id, remove));
    if (flip.length) {
      await tx
        .update(mealOffs)
        .set({ turnedOn: input.on, createdBy: actor.membershipId })
        .where(inArray(mealOffs.id, flip));
    }
    if (add.length) {
      await tx.insert(mealOffs).values(
        add.map((t) => ({
          orgId: actor.orgId,
          studentId: s.id,
          buildingId: t.buildingId,
          date: t.date,
          slot: t.slot,
          turnedOn: input.on,
          createdBy: actor.membershipId,
        })),
      );
    }
    if (changed > 0) {
      await writeAudit(tx, {
        orgId: actor.orgId,
        actorMembershipId: actor.membershipId,
        action: input.on ? "meal.office_on" : "meal.office_off",
        entityType: "student",
        entityId: s.id,
        after: { from: input.from, to: input.to, slots, changed },
      });
    }
    return { changed };
  });
}

/**
 * The office sets a student's daily plan from a date: each meal ON or OFF every day (e.g. "no breakfast").
 * Later scheduled changes of a meal that changes are replaced. Single-day changes stay as they are.
 */
export async function setStudentMealPlan(
  actor: SessionUser,
  input: OfficeMealPlanInput,
  now = new Date(),
): Promise<{ from: DateString; changed: MealSlot[]; plan: Record<MealSlot, boolean> }> {
  const s = await officeMealStudent(actor, input.studentId);
  const today = dhakaDate(now);
  const want: Record<MealSlot, boolean> = { breakfast: input.breakfast, lunch: input.lunch, dinner: input.dinner };

  return db().transaction(async (tx) => {
    const locks = await mealLockDates(tx, [s.id]);
    assertOfficeWindow(input.from, input.from, today, locks.get(s.id) ?? null);
    await assertPeriodOpen(tx, actor.orgId, input.from);

    const current = (await loadMealDefaults(tx, [s.id], "9999-12-31")).get(s.id) ?? [];
    const before = Object.fromEntries(MEAL_SLOTS.map((slot) => [slot, defaultOn(current, slot, input.from)])) as Record<
      MealSlot,
      boolean
    >;
    const changed: MealSlot[] = [];
    for (const slot of MEAL_SLOTS) {
      const later = current.some((d) => d.slot === slot && d.fromDate > input.from);
      if (before[slot] === want[slot] && !later) continue;
      const kept = current.filter((d) => !(d.slot === slot && d.fromDate >= input.from));
      await tx
        .delete(mealPreferences)
        .where(
          and(
            eq(mealPreferences.studentId, s.id),
            eq(mealPreferences.slot, slot),
            gte(mealPreferences.fromDate, input.from),
          ),
        );
      if (defaultOn(kept, slot, input.from) !== want[slot]) {
        await tx.insert(mealPreferences).values({
          orgId: actor.orgId,
          studentId: s.id,
          slot,
          isOn: want[slot],
          fromDate: input.from,
          createdBy: actor.membershipId,
        });
      }
      changed.push(slot);
    }
    if (changed.length > 0) {
      await writeAudit(tx, {
        orgId: actor.orgId,
        actorMembershipId: actor.membershipId,
        action: "meal.office_plan",
        entityType: "student",
        entityId: s.id,
        before,
        after: { from: input.from, ...want },
      });
    }
    return { from: input.from, changed, plan: want };
  });
}

export async function listMySettlements(actor: SessionUser) {
  const row = await myStudentRow(actor);
  return db()
    .select({
      period: mealSettlements.period,
      breakfast: mealSettlements.breakfast,
      lunch: mealSettlements.lunch,
      dinner: mealSettlements.dinner,
      costPaisa: mealSettlements.costPaisa,
      depositPaisa: mealSettlements.depositPaisa,
      differencePaisa: mealSettlements.differencePaisa,
    })
    .from(mealSettlements)
    .where(eq(mealSettlements.studentId, row.students.id))
    .orderBy(desc(mealSettlements.period))
    .limit(12);
}
