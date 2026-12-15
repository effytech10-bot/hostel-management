import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addMonths, currentPeriod, formatPeriod, isValidPeriod } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { requireRole } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { earliestEditablePeriod, getEffectiveRates, listRateHistory, SUGGESTED_RATES } from "@/server/services/rates";
import { getMealCutoffHour, getPaymentOrder } from "@/server/services/org-settings";
import { listPaymentAccounts } from "@/server/services/payments";
import { listExpenseCategoryInfo } from "@/server/services/finance";
import { listStakeholders } from "@/server/services/stakeholders";
import { ExpenseCategoriesForm } from "./expense-categories-form";
import { MealCutoffForm } from "./meal-cutoff-form";
import { PaymentAccounts } from "./payment-accounts";
import { PaymentOrderForm } from "./payment-order-form";
import { RatesForm } from "./rates-form";
import { StakeholdersForm } from "./stakeholders-form";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const actor = await requireRole("admin");
  const { month } = await searchParams;
  const period = month && isValidPeriod(month) ? month : currentPeriod();

  const [effective, history, accounts, cutoffHour, paymentOrder, people, categories] = await Promise.all([
    getEffectiveRates(db(), actor.orgId, period),
    listRateHistory(actor),
    listPaymentAccounts(actor, { includeInactive: true }),
    getMealCutoffHour(db(), actor.orgId),
    getPaymentOrder(db(), actor.orgId),
    listStakeholders(actor),
    listExpenseCategoryInfo(actor),
  ]);
  const locked = period < earliestEditablePeriod();
  const hasOwnRow = effective?.fromPeriod === period;

  return (
    <>
      <PageHeader title="Settings" description="Rates and charges. Each month can have its own rates." />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={`/admin/settings?month=${addMonths(period, -1)}`}>← {formatPeriod(addMonths(period, -1))}</Link>
        </Button>
        <form method="get" className="flex items-center gap-2">
          <Input type="month" name="month" defaultValue={period} className="h-9 w-auto text-[13.5px]" />
          <Button type="submit" variant="outline" size="sm" className="h-9">
            Open
          </Button>
        </form>
        <Button asChild variant="outline" size="sm">
          <Link href={`/admin/settings?month=${addMonths(period, 1)}`}>{formatPeriod(addMonths(period, 1))} →</Link>
        </Button>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            Rates for {formatPeriod(period)}
            {period === currentPeriod() && <Badge variant="secondary">This month</Badge>}
            {locked && <Badge variant="destructive">Locked</Badge>}
          </CardTitle>
          <CardDescription>
            {!effective
              ? "No rates saved yet. The form is filled with the rates from the client's brief; check them and save."
              : hasOwnRow
                ? "This month has its own rates."
                : `This month uses the rates saved for ${formatPeriod(effective.fromPeriod)}. Save to give this month its own rates.`}
            {locked && " Months before last month can no longer be changed."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RatesForm key={period} period={period} defaults={effective?.rates ?? SUGGESTED_RATES} locked={locked} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Rate history</CardTitle>
          <CardDescription>
            Only months where something was saved. Other months use the latest earlier row.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-muted py-4 text-sm">Nothing saved yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From month</TableHead>
                  <TableHead className="text-right">Breakfast</TableHead>
                  <TableHead className="text-right">Lunch</TableHead>
                  <TableHead className="text-right">Dinner</TableHead>
                  <TableHead className="text-right">Meal deposit</TableHead>
                  <TableHead className="text-right">Service charge</TableHead>
                  <TableHead className="text-right">Advance</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link
                        href={`/admin/settings?month=${r.period}`}
                        className="text-brand font-medium hover:underline"
                      >
                        {formatPeriod(r.period)}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(r.breakfastRatePaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(r.lunchRatePaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(r.dinnerRatePaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(r.mealDepositPaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(r.serviceChargePaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.advanceMonths} mo</TableCell>
                    <TableCell className="text-muted max-w-48 truncate">{r.notes ?? ""}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Meal on/off by students</CardTitle>
          <CardDescription>
            Students can turn their own meals off (or back on) from their phone until this time on the night before.
            After that only the office can change that day.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MealCutoffForm cutoffHour={cutoffHour} />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Which account a payment fills first</CardTitle>
          <CardDescription>
            When the cashier types only the total, the money pays the dues of the three accounts in this order. Money
            beyond all dues goes to the Rent account. The cashier can still change the three parts by hand.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PaymentOrderForm order={paymentOrder.join(",")} />
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Where money is received</CardTitle>
          <CardDescription>
            Cash box, bKash / Nagad numbers and bank accounts. Every payment records one of these, so the collection
            report shows how much is in each.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PaymentAccounts
            accounts={accounts.map((a) => ({
              id: a.id,
              name: a.name,
              method: a.method,
              details: a.details,
              isActive: a.isActive,
            }))}
          />
        </CardContent>
      </Card>

      <Card id="expense-categories" className="mt-6 scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Expense categories</CardTitle>
            <CardDescription>
              The heads of the hostel&apos;s cost sheets (Cost sheet 1 and 2) and any the hostel adds. Every expense
              belongs to one of these; the{" "}
              <Link href="/admin/expenses/statement" className="text-gold-600 font-semibold hover:underline">
                Expense statement
              </Link>{" "}
              shows each month category by category.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ExpenseCategoriesForm categories={categories} />
        </CardContent>
      </Card>

      <Card id="stakeholders" className="mt-6 scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Stakeholders</CardTitle>
            <CardDescription>
              The people who share the hostel&apos;s money. Each month&apos;s actual net income is split by these
              percentages. The last one is always what is left of 100%. Money they take is saved on the{" "}
              <Link href="/admin/stakeholders" className="text-gold-600 font-semibold hover:underline">
                Stakeholders
              </Link>{" "}
              page.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <StakeholdersForm stakeholders={people} />
        </CardContent>
      </Card>
    </>
  );
}
