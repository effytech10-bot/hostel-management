import { ArrowUpRight, CalendarDays, Coffee, Moon, Sun, Users, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CHART, Columns, dayTick, shortDate } from "@/components/charts/charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KpiTile } from "@/components/ui/kpi";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabsNav } from "@/components/ui/tabs-nav";
import { addMonths, currentPeriod, dhakaDate, formatPeriod, isValidDate, isValidPeriod, periodOf } from "@/lib/dates";
import type { SessionUser } from "@/server/auth/session";
import { formatMealUnits, MEAL_SLOT_LABEL, MEAL_SLOTS, shiftDate } from "@/server/domain/meals";
import { listBuildings } from "@/server/services/buildings";
import { getMealDay, getMealDayOverview, getMealReport } from "@/server/services/meals";
import { getEffectiveRates } from "@/server/services/rates";
import { mealCost } from "@/server/domain/billing";
import { formatTaka } from "@/lib/money";
import { db } from "@/server/db/client";
import { MealGrid } from "./meal-grid";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function MealTabs({ basePath, active }: { basePath: string; active: "overview" | "day" | "report" }) {
  const tabs = [
    { href: basePath, label: "Overview", key: "overview", active: active === "overview" },
    { href: `${basePath}/daily`, label: "Daily entry", key: "day", active: active === "day" },
    { href: `${basePath}/report`, label: "Monthly count", key: "report", active: active === "report" },
  ];
  return <TabsNav items={tabs} className="mb-6" />;
}

function formatDay(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// ---------------------------------------------------------------------------
// Overview: one day, every building
// ---------------------------------------------------------------------------

export async function MealOverviewPage({
  actor,
  basePath,
  searchParams,
}: {
  actor: SessionUser;
  basePath: string;
  searchParams: SearchParams;
}) {
  const today = dhakaDate();
  const dateParam = one(searchParams.date);
  const date = dateParam && isValidDate(dateParam) ? dateParam : today;
  const [o, effective] = await Promise.all([
    getMealDayOverview(actor, date),
    getEffectiveRates(db(), actor.orgId, periodOf(date)),
  ]);
  const rates = effective?.rates ?? null;
  const href = (d: string) => `${basePath}?date=${d}`;
  const daily = (buildingId: string) => `${basePath}/daily?building=${buildingId}&date=${date}`;
  const max = Math.max(1, ...o.buildings.map((b) => b.lunch + b.dinner + b.breakfast));
  const SLOT_ICON = { breakfast: Coffee, lunch: Sun, dinner: Moon } as const;

  return (
    <>
      <PageHeader
        title="Meals"
        description="How many meals are cooked on a day, in total and in each building. Every meal is ON unless turned OFF."
      >
        <Button asChild variant="outline" size="sm">
          <Link href={href(shiftDate(date, -1))}>← Previous day</Link>
        </Button>
        <form method="get" className="flex items-center gap-2">
          <Input type="date" name="date" defaultValue={date} aria-label="Date" className="h-9 w-auto text-[13.5px]" />
          <Button type="submit" variant="outline" size="sm" className="h-9">
            Open
          </Button>
        </form>
        <Button asChild variant="outline" size="sm">
          <Link href={href(shiftDate(date, 1))}>Next day →</Link>
        </Button>
      </PageHeader>
      <MealTabs basePath={basePath} active="overview" />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <CalendarDays className="text-gold-600 size-4" />
        <span className="text-head text-[15px] font-bold">{formatDay(date)}</span>
        {date === today && <Badge variant="gold">Today</Badge>}
        {date === shiftDate(today, 1) && <Badge variant="info">Tomorrow</Badge>}
        {date !== today && (
          <Link href={href(today)} className="text-gold-600 text-[13px] font-semibold hover:underline">
            Go to today
          </Link>
        )}
      </div>

      <div className="stagger mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <KpiTile icon={Coffee} label="Breakfasts (½ meal)" value={o.totals.breakfast} note="to cook" />
        <KpiTile icon={Sun} label="Lunches" value={o.totals.lunch} note="to cook" />
        <KpiTile icon={Moon} label="Dinners" value={o.totals.dinner} note="to cook" />
        <KpiTile
          icon={UtensilsCrossed}
          label="Total meals"
          value={formatMealUnits(o.totals.halfUnits)}
          note={
            rates ? `≈ ${formatTaka(mealCost(o.totals, rates))} at this month's rates` : "lunch + dinner + ½ breakfast"
          }
        />
        <KpiTile
          icon={Users}
          label="Students"
          value={o.totals.students}
          note={`${o.totals.someOff} with a meal off`}
          className="col-span-2 lg:col-span-1"
        />
      </div>

      {o.buildings.length === 0 ? (
        <p className="text-muted-foreground text-sm">No buildings available to you.</p>
      ) : (
        <div className="stagger mb-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {o.buildings.map((b) => (
            <Card key={b.id} className="group">
              <CardContent className="flex flex-col gap-4 pt-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-head text-[17px] font-extrabold tracking-tight">Building {b.code}</p>
                    <p className="text-muted-foreground text-[12.5px]">
                      {b.students} student(s)
                      {b.name && b.name !== b.code ? ` · ${b.name}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-head text-[24px] leading-none font-extrabold tabular-nums">
                      {formatMealUnits(b.halfUnits)}
                    </p>
                    <p className="text-muted-foreground text-[11.5px]">meals</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {MEAL_SLOTS.map((slot) => {
                    const Icon = SLOT_ICON[slot];
                    const holiday = b.holidays[slot];
                    return (
                      <div key={slot} className="border-line bg-surface-2 rounded-[12px] border px-3 py-2">
                        <p className="text-muted-foreground flex items-center gap-1 text-[11.5px] font-semibold">
                          <Icon className="size-3.5" />
                          {MEAL_SLOT_LABEL[slot]}
                        </p>
                        <p className="text-head text-[20px] font-extrabold tabular-nums">{holiday ? "—" : b[slot]}</p>
                        {holiday && <p className="text-warn truncate text-[10.5px] font-semibold">Holiday</p>}
                      </div>
                    );
                  })}
                </div>
                <div className="bg-surface-3 flex h-2 overflow-hidden rounded-full" aria-hidden>
                  <span
                    className="h-full"
                    style={{
                      width: `${((b.breakfast + b.lunch + b.dinner) / max) * 100}%`,
                      background: "linear-gradient(90deg,#2c3e50,#101418)",
                    }}
                  />
                </div>
                <div className="border-line-2 flex items-center justify-between gap-2 border-t pt-3 text-[12.5px]">
                  <span className="text-muted-foreground">
                    {b.someOff} with a meal off{b.byStudent ? ` · ${b.byStudent} by the student` : ""}
                  </span>
                  <Link
                    href={daily(b.id)}
                    className="text-gold-600 inline-flex items-center gap-0.5 font-semibold whitespace-nowrap hover:underline"
                  >
                    Daily entry <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Building by building</CardTitle>
              <CardDescription>Meals to cook on {formatDay(date)}.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Building</TableHead>
                  <TableHead className="text-right">Students</TableHead>
                  <TableHead className="text-right">Breakfast</TableHead>
                  <TableHead className="text-right">Lunch</TableHead>
                  <TableHead className="text-right">Dinner</TableHead>
                  <TableHead className="text-right">Meals</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {o.buildings.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell>
                      <Link href={daily(b.id)} className="text-head font-semibold hover:underline">
                        {b.code}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{b.students}</TableCell>
                    <TableCell className="text-right tabular-nums">{b.breakfast}</TableCell>
                    <TableCell className="text-right tabular-nums">{b.lunch}</TableCell>
                    <TableCell className="text-right tabular-nums">{b.dinner}</TableCell>
                    <TableCell className="text-right font-bold tabular-nums">{formatMealUnits(b.halfUnits)}</TableCell>
                  </TableRow>
                ))}
                <TableRow pin="bottom" className="bg-surface-3/70 font-bold">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right tabular-nums">{o.totals.students}</TableCell>
                  <TableCell className="text-right tabular-nums">{o.totals.breakfast}</TableCell>
                  <TableCell className="text-right tabular-nums">{o.totals.lunch}</TableCell>
                  <TableCell className="text-right tabular-nums">{o.totals.dinner}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMealUnits(o.totals.halfUnits)}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>This day and the next six</CardTitle>
              <CardDescription>
                All buildings together, as the meals stand now (students can still turn meals off). Use it to plan the
                bazar. Point at a day to see the numbers.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Columns
              label="Meals of the next seven days"
              width={420}
              series={[
                { label: "Breakfast", color: CHART.breakfast },
                { label: "Lunch", color: CHART.lunch },
                { label: "Dinner", color: CHART.dinner },
              ]}
              tick={(v) => String(v)}
              cols={o.ahead.map((d) => ({
                key: d.date,
                tick: shortDate(d.date),
                mark: d.date === date,
                title: `${shortDate(d.date)}: breakfast ${d.breakfast} · lunch ${d.lunch} · dinner ${d.dinner}`,
                values: [d.breakfast, d.lunch, d.dinner],
              }))}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Daily entry
// ---------------------------------------------------------------------------

export async function MealDayPage({
  actor,
  basePath,
  searchParams,
}: {
  actor: SessionUser;
  basePath: string;
  searchParams: SearchParams;
}) {
  const buildingList = await listBuildings(actor);
  const today = dhakaDate();
  const dateParam = one(searchParams.date);
  const date = dateParam && isValidDate(dateParam) ? dateParam : today;
  const buildingParam = one(searchParams.building);
  const building =
    buildingList.find((b) => b.id === buildingParam) ?? (buildingList.length === 1 ? buildingList[0] : null);

  const hrefFor = (d: string) =>
    `${basePath}/daily?${new URLSearchParams({ ...(building ? { building: building.id } : {}), date: d })}`;
  const day = building ? await getMealDay(actor, building.id, date) : null;

  return (
    <>
      <PageHeader title="Meals" description="Every meal is ON unless turned OFF. Tap to switch, then save." />
      <MealTabs basePath={basePath} active="day" />

      {buildingList.length === 0 ? (
        <p className="text-muted-foreground text-sm">No buildings available to you.</p>
      ) : (
        <>
          <form method="get" className="mb-4 flex flex-wrap items-end gap-2.5">
            <div className="flex flex-col gap-1">
              <label className="text-ink-2 text-[12.5px] font-semibold">Building</label>
              <Select name="building" defaultValue={building?.id ?? ""} className="h-9 w-auto min-w-40 text-[13.5px]">
                <option value="">Choose building…</option>
                {buildingList.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-ink-2 text-[12.5px] font-semibold">Date</label>
              <Input type="date" name="date" defaultValue={date} className="h-9 w-auto text-[13.5px]" />
            </div>
            <Button type="submit" variant="outline" size="sm" className="h-9">
              Open
            </Button>
          </form>

          {building && day && (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href={hrefFor(shiftDate(date, -1))}>← Previous day</Link>
                </Button>
                <div className="text-ink flex items-center gap-2 px-2 text-[14.5px] font-semibold">
                  <span>{formatDay(date)}</span>
                  {date === today && <Badge variant="info">Today</Badge>}
                  {date === shiftDate(today, 1) && <Badge variant="info">Tomorrow</Badge>}
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href={hrefFor(shiftDate(date, 1))}>Next day →</Link>
                </Button>
                {date !== today && (
                  <Button asChild variant="ghost" size="sm" className="text-brand hover:text-brand-600">
                    <Link href={hrefFor(today)}>Go to today</Link>
                  </Button>
                )}
              </div>
              <MealGrid
                key={`${building.id}-${date}`}
                buildingId={building.id}
                date={date}
                rows={day.rows}
                holidays={day.holidays}
                readOnlyReason={day.editError}
              />
            </>
          )}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Monthly count
// ---------------------------------------------------------------------------

export async function MealReportPage({
  actor,
  basePath,
  searchParams,
}: {
  actor: SessionUser;
  basePath: string;
  searchParams: SearchParams;
}) {
  const buildingList = await listBuildings(actor);
  const periodParam = one(searchParams.month);
  const period = periodParam && isValidPeriod(periodParam) ? periodParam : currentPeriod();
  const buildingParam = one(searchParams.building);
  const buildingId = buildingList.some((b) => b.id === buildingParam) ? buildingParam : undefined;
  const [{ rows, totals, days }, effective] = await Promise.all([
    getMealReport(actor, period, buildingId),
    getEffectiveRates(db(), actor.orgId, period),
  ]);
  const rates = effective?.rates ?? null;
  const isCurrent = period === currentPeriod();
  const today = dhakaDate();

  return (
    <>
      <PageHeader
        title="Meals"
        description={`Meal count for ${formatPeriod(period)}${isCurrent ? " so far (includes meals planned for the rest of the month)" : ""}.`}
      />
      <MealTabs basePath={basePath} active="report" />

      <form method="get" className="mb-4 flex flex-wrap items-end gap-2.5">
        <div className="flex flex-col gap-1">
          <label className="text-ink-2 text-[12.5px] font-semibold">Month</label>
          <Input type="month" name="month" defaultValue={period} className="h-9 w-auto text-[13.5px]" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-ink-2 text-[12.5px] font-semibold">Building</label>
          <Select name="building" defaultValue={buildingId ?? ""} className="h-9 w-auto min-w-40 text-[13.5px]">
            <option value="">All my buildings</option>
            {buildingList.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="outline" size="sm" className="h-9">
          Show
        </Button>
        <Button asChild variant="ghost" size="sm" className="text-brand hover:text-brand-600 h-9">
          <Link
            href={`${basePath}/report?month=${addMonths(period, -1)}${buildingId ? `&building=${buildingId}` : ""}`}
          >
            ← Previous month
          </Link>
        </Button>
      </form>

      <div className="mb-4 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <KpiTile icon={Coffee} label="Breakfasts (½ meal)" value={totals.breakfast} />
        <KpiTile icon={Sun} label="Lunches" value={totals.lunch} />
        <KpiTile icon={Moon} label="Dinners" value={totals.dinner} />
        <KpiTile icon={UtensilsCrossed} label="Total meals" value={formatMealUnits(totals.halfUnits)} />
      </div>

      {rows.length > 0 && (
        <Card className="mb-4">
          <CardHeader>
            <div>
              <CardTitle>Meals each day</CardTitle>
              <CardDescription>
                How many breakfasts, lunches and dinners are eaten on each day of {formatPeriod(period)}
                {isCurrent ? " (lighter columns = days still to come, meals planned now)" : ""}. Point at a day to see
                the numbers.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Columns
              label={`Meals each day of ${formatPeriod(period)}`}
              series={[
                { label: "Breakfast", color: CHART.breakfast },
                { label: "Lunch", color: CHART.lunch },
                { label: "Dinner", color: CHART.dinner },
              ]}
              tick={(v) => String(v)}
              cols={days.map((d) => ({
                key: d.date,
                tick: dayTick(d.date, days.length, today),
                mark: d.date === today,
                dim: d.date > today,
                title: `${shortDate(d.date)}${d.date === today ? " (today)" : d.date > today ? " (planned)" : ""}: breakfast ${d.breakfast} · lunch ${d.lunch} · dinner ${d.dinner}`,
                values: [d.breakfast, d.lunch, d.dinner],
              }))}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-muted-foreground p-6 text-sm">No students in this month.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Building</TableHead>
                  <TableHead>Seat</TableHead>
                  <TableHead className="text-right">Days</TableHead>
                  <TableHead className="text-right">Breakfast</TableHead>
                  <TableHead className="text-right">Lunch</TableHead>
                  <TableHead className="text-right">Dinner</TableHead>
                  <TableHead className="text-right">Meals</TableHead>
                  {rates && <TableHead className="text-right">Meal cost</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.studentId}>
                    <TableCell className="font-mono text-xs tabular-nums">{r.studentCode}</TableCell>
                    <TableCell className="text-ink font-semibold">{r.fullName}</TableCell>
                    <TableCell>{r.buildingCode}</TableCell>
                    <TableCell className="font-mono text-xs">{r.seatText}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.days}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.breakfast}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.lunch}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.dinner}</TableCell>
                    <TableCell className="text-right font-bold tabular-nums">{formatMealUnits(r.halfUnits)}</TableCell>
                    {rates && (
                      <TableCell className="text-ink text-right font-semibold tabular-nums">
                        {formatTaka(mealCost(r, rates))}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <p className="text-muted-foreground mt-3 text-xs leading-normal">
        Meals = lunches + dinners + half of breakfasts.{" "}
        {rates
          ? `Meal cost uses the rates for ${formatPeriod(period)}: breakfast ${formatTaka(rates.breakfastRatePaisa)}, lunch ${formatTaka(rates.lunchRatePaisa)}, dinner ${formatTaka(rates.dinnerRatePaisa)}.`
          : "Set the meal rates in Settings to see meal cost."}
      </p>
    </>
  );
}
