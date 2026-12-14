import { CalendarRange, Coffee, Moon, Receipt, Sun, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/app-shell";
import { MealRangeForm, MyMealCalendar } from "@/components/student-portal/my-meals";
import { StudentMealPlan } from "@/components/students/student-meal-plan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KpiTile } from "@/components/ui/kpi";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addMonths, currentPeriod, dhakaDate, formatDate, formatPeriod, isValidPeriod, periodOf } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/server/auth/session";
import { formatMealUnits } from "@/server/domain/meals";
import { AppError } from "@/server/errors";
import { getStudentMeals } from "@/server/services/student-portal";
import { listStudentTokens } from "@/server/services/tokens";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Brackets for a negative amount (the student had money back). */
const signed = (paisa: number) => (paisa < 0 ? `(${formatTaka(-paisa)})` : formatTaka(paisa));

/**
 * All of one student's meals, for the office: the daily plan, a month day by day (upcoming days can be
 * changed), meals off for several days, and every month since admission.
 */
export async function StudentMealsPage({
  actor,
  basePath,
  studentId,
  month,
}: {
  actor: SessionUser;
  basePath: string;
  studentId: string;
  month?: string;
}) {
  if (!UUID_RE.test(studentId)) notFound();
  const today = dhakaDate();
  // Upcoming days can be planned up to 31 days ahead, so next month can be opened too.
  const lastPeriod = addMonths(currentPeriod(), 1);
  const period = month && isValidPeriod(month) && month <= lastPeriod ? month : currentPeriod();
  let data;
  try {
    data = await getStudentMeals(actor, studentId, period);
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) notFound();
    throw e;
  }
  const { student, current, month: m, history, prefs, edit } = data;
  const studentTokens = await listStudentTokens(actor, student.id);
  const latestToken = studentTokens[0];
  const tokensPath = basePath.replace("/students", "/tokens");
  const self = `${basePath}/${student.id}/meals`;
  const isCurrent = period === currentPeriod();
  const isFuture = period > currentPeriod();
  const first = periodOf(student.admissionDate);
  const cost = isCurrent ? m.soFarCostPaisa : m.wholeMonthCostPaisa;
  const counts = isCurrent ? m.soFar : m.wholeMonth;
  const totals = history.reduce(
    (t, h) => ({
      halfUnits: t.halfUnits + h.halfUnits,
      costPaisa: t.costPaisa + (h.costPaisa ?? 0),
    }),
    { halfUnits: 0, costPaisa: 0 },
  );
  const who = { id: student.id, name: student.fullName };
  const canChange = edit.canEdit && edit.first <= edit.last;

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`${basePath}/${student.id}`} className="text-muted-foreground hover:text-ink hover:underline">
          ← {student.fullName}
        </Link>
      </p>
      <PageHeader
        title={`${student.fullName} · Meals`}
        description={`ID ${student.studentCode}${current ? ` · ${current.buildingCode} · Room ${current.roomNumber}-${current.seatLabel}` : ""} · every meal since admission (${formatPeriod(first)})`}
      >
        {latestToken?.code && (
          <Button asChild>
            <Link href={`${tokensPath}/${latestToken.code}`}>Take payment</Link>
          </Button>
        )}
        <Button asChild variant="outline" className="ring-sun/70 ring-2">
          <Link href={self} aria-current="page">
            <UtensilsCrossed className="size-4" />
            Meals
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={basePath}>← All students</Link>
        </Button>
      </PageHeader>

      <div className="stagger mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiTile icon={Coffee} label="Breakfasts (½ meal)" value={counts.breakfast} />
        <KpiTile icon={Sun} label="Lunches" value={counts.lunch} />
        <KpiTile icon={Moon} label="Dinners" value={counts.dinner} />
        <KpiTile
          icon={UtensilsCrossed}
          label={`Meals in ${formatPeriod(period)}`}
          value={formatMealUnits(counts.halfUnits)}
          note={isCurrent ? "eaten so far" : isFuture ? "planned" : "whole month"}
        />
        <KpiTile
          icon={Receipt}
          label="Meal cost"
          value={cost === null ? "—" : formatTaka(cost)}
          note={
            cost === null ? "No meal rates for this month" : isCurrent ? "so far" : isFuture ? "planned" : "whole month"
          }
          className="col-span-2 lg:col-span-1"
        />
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="h-fit">
          <CardHeader className="flex-wrap gap-3">
            <div>
              <CardTitle>Day by day · {formatPeriod(period)}</CardTitle>
              <CardDescription>
                {canChange
                  ? `Tap a meal from ${formatDate(edit.first)} to ${formatDate(edit.last)} to turn it on or off. `
                  : ""}
                ✓ on · ✕ red = off by the student or the daily plan · ✕ grey = off by the office · H = holiday.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {period > first && (
                <Button asChild variant="outline" size="sm">
                  <Link href={`${self}?month=${addMonths(period, -1)}`}>← {formatPeriod(addMonths(period, -1))}</Link>
                </Button>
              )}
              <form method="get" className="flex items-center gap-2">
                <Input
                  type="month"
                  name="month"
                  defaultValue={period}
                  min={first}
                  max={lastPeriod}
                  aria-label="Month"
                  className="h-9 w-auto text-[13.5px]"
                />
                <Button type="submit" variant="outline" size="sm" className="h-9">
                  Open
                </Button>
              </form>
              {period < lastPeriod && (
                <Button asChild variant="outline" size="sm">
                  <Link href={`${self}?month=${addMonths(period, 1)}`}>{formatPeriod(addMonths(period, 1))} →</Link>
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <MyMealCalendar
              days={m.days.filter((d) => d.inHostel)}
              today={today}
              viewer="office"
              student={canChange ? who : undefined}
            />
          </CardContent>
        </Card>

        <div className="flex flex-col gap-5">
          <Card className="h-fit">
            <CardHeader>
              <div>
                <CardTitle>Daily meal plan</CardTitle>
                <CardDescription>
                  What {student.fullName} eats every day, unless a single day is changed.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <StudentMealPlan
                student={who}
                prefs={prefs}
                today={today}
                first={edit.first}
                last={edit.last}
                canEdit={canChange}
              />
            </CardContent>
          </Card>

          {canChange && (
            <Card className="h-fit">
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <CalendarRange className="text-gold-600 size-4" />
                    Several days
                  </CardTitle>
                  <CardDescription>Turn meals off (or on) for a few days, e.g. going home.</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <MealRangeForm first={edit.first} last={edit.last} student={who} />
              </CardContent>
            </Card>
          )}
          {edit.lockedUntil && edit.lockedUntil >= today && (
            <p className="text-muted px-1 text-[12px]">
              Meals until {formatDate(edit.lockedUntil)} are already settled on a token and cannot change.
            </p>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Month by month</CardTitle>
            <CardDescription>
              {formatMealUnits(totals.halfUnits)} meals since admission
              {totals.costPaisa ? ` · ${formatTaka(totals.costPaisa)}` : ""}. Settled = the month&apos;s meals are on a
              token: deposit paid, and what was left over or still owed.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Month</TableHead>
                <TableHead className="text-right">B / L / D</TableHead>
                <TableHead className="text-right">Meals</TableHead>
                <TableHead className="text-right">Cost</TableHead>
                <TableHead className="text-right">Deposit</TableHead>
                <TableHead className="text-right">Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map((h) => (
                <TableRow key={h.period} className={cn(h.period === period && "!bg-gold-50")}>
                  <TableCell>
                    <Link href={`${self}?month=${h.period}`} className="text-head font-semibold hover:underline">
                      {formatPeriod(h.period)}
                    </Link>
                    {h.running ? (
                      <Badge variant="gold" className="ml-2">
                        Running
                      </Badge>
                    ) : h.settled ? (
                      <Badge variant="success" className="ml-2">
                        Settled
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {h.breakfast} / {h.lunch} / {h.dinner}
                  </TableCell>
                  <TableCell className="text-right font-bold tabular-nums">{formatMealUnits(h.halfUnits)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {h.costPaisa === null ? "—" : formatTaka(h.costPaisa)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {h.settled ? formatTaka(h.depositPaisa) : ""}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right font-semibold tabular-nums",
                      h.settled && h.differencePaisa > 0 && "text-bad",
                      h.settled && h.differencePaisa < 0 && "text-ok",
                    )}
                  >
                    {h.settled ? signed(h.differencePaisa) : ""}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-muted-foreground mt-3 text-[12px]">
            Result: positive = the student owed more for meals (red), in brackets = money back (green).
          </p>
        </CardContent>
      </Card>
    </>
  );
}
