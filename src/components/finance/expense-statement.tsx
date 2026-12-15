import { Download, ListOrdered, Receipt, Tags, TrendingDown } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KpiTile } from "@/components/ui/kpi";
import { PrintButton } from "@/components/ui/print-button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addMonths, currentPeriod, formatDate, formatPeriod, isValidPeriod, periodEnd, type Period } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/server/auth/session";
import { getExpenseStatement } from "@/server/services/finance";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const anchor = (name: string) => `cat-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** Change against last month: "▲ ৳2,000" (spent more) or "▼ ৳500" (spent less). */
function Change({ now, before }: { now: number; before: number }) {
  if (!before && !now) return <span className="text-muted-foreground">—</span>;
  const d = now - before;
  if (d === 0) return <span className="text-muted-foreground">same</span>;
  return (
    <span className={cn("font-semibold whitespace-nowrap", d > 0 ? "text-bad" : "text-ok")}>
      {d > 0 ? "▲" : "▼"} {formatTaka(Math.abs(d))}
    </span>
  );
}

/**
 * Expenses → Expense statement: every expense of one month, category by category, like the hostel's cost sheets
 * (a summary first, then each category with its lines and total).
 */
export async function ExpenseStatementPage({
  actor,
  searchParams,
}: {
  actor: SessionUser;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const monthParam = one(searchParams.month);
  const period: Period =
    monthParam && isValidPeriod(monthParam) && monthParam <= currentPeriod() ? monthParam : currentPeriod();
  const st = await getExpenseStatement(actor, period);
  const month = formatPeriod(period);
  const lastMonth = formatPeriod(addMonths(period, -1));
  const used = st.categories.filter((c) => c.count > 0);
  const unused = st.categories.filter((c) => c.count === 0);
  const biggest = [...used].sort((a, b) => b.totalPaisa - a.totalPaisa)[0];
  const self = (p: Period) => `/admin/expenses/statement?month=${p}`;
  const upTo = st.asOf < periodEnd(period) ? ` (up to ${formatDate(st.asOf)})` : "";

  return (
    <>
      <p className="mb-2 text-sm print:hidden">
        <Link href={`/admin/expenses?month=${period}`} className="text-muted-foreground hover:text-ink hover:underline">
          ← Expenses & transfers
        </Link>
      </p>
      <PageHeader
        title={`Expense statement · ${month}`}
        description={`Every expense of the month${upTo}, category by category, like the hostel's cost sheets.`}
      >
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button asChild variant="outline" size="sm">
            <Link href={self(addMonths(period, -1))}>← {lastMonth}</Link>
          </Button>
          <form method="get" className="flex items-center gap-2">
            <Input
              type="month"
              name="month"
              defaultValue={period}
              max={currentPeriod()}
              aria-label="Month"
              className="h-9 w-auto text-[13.5px]"
            />
            <Button type="submit" variant="outline" size="sm" className="h-9">
              Open
            </Button>
          </form>
          {period < currentPeriod() && (
            <Button asChild variant="outline" size="sm">
              <Link href={self(addMonths(period, 1))}>{formatPeriod(addMonths(period, 1))} →</Link>
            </Button>
          )}
          <PrintButton />
          <Button asChild size="sm" className="gap-1.5">
            <a href={`/api/finance/expense-statement?month=${period}`}>
              <Download className="size-4" />
              Excel
            </a>
          </Button>
        </div>
      </PageHeader>

      <div className="stagger mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiTile
          icon={TrendingDown}
          label={`Spent in ${month}`}
          value={formatTaka(st.totalPaisa)}
          note={st.prevTotalPaisa ? `${lastMonth}: ${formatTaka(st.prevTotalPaisa)}` : `Nothing spent in ${lastMonth}`}
        />
        <KpiTile
          icon={Tags}
          label="Categories used"
          value={`${used.length} of ${st.categories.length}`}
          note="Settings → Expense categories"
          href="/admin/settings#expense-categories"
        />
        <KpiTile
          icon={ListOrdered}
          label="Expense lines"
          value={st.count}
          note={st.cancelled ? `${st.cancelled} cancelled, not counted` : "None cancelled"}
        />
        <KpiTile
          icon={Receipt}
          label="Biggest category"
          value={biggest ? formatTaka(biggest.totalPaisa) : "—"}
          note={biggest ? biggest.name : "No expenses yet"}
        />
      </div>

      <Card className="mb-5">
        <CardHeader>
          <div>
            <CardTitle>Summary · {month}</CardTitle>
            <CardDescription>
              Each category&apos;s total and its share of the month. Click a category to jump to its lines.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Lines</TableHead>
                <TableHead className="text-right">{month}</TableHead>
                <TableHead className="hidden w-[26%] md:table-cell">Share</TableHead>
                <TableHead className="text-right">{lastMonth}</TableHead>
                <TableHead className="text-right">Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody pageSize={0}>
              {st.categories.map((c) => {
                const share = st.totalPaisa ? c.totalPaisa / st.totalPaisa : 0;
                return (
                  <TableRow key={c.name} className={cn(!c.count && "text-muted-foreground")}>
                    <TableCell className="whitespace-normal">
                      {c.count ? (
                        <a href={`#${anchor(c.name)}`} className="text-ink font-semibold hover:underline">
                          {c.name}
                        </a>
                      ) : (
                        <span>{c.name}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{c.count || "—"}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {c.totalPaisa ? formatTaka(c.totalPaisa) : "—"}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {c.totalPaisa > 0 && (
                        <span className="flex items-center gap-2">
                          <span className="bg-surface-3 h-2 flex-1 overflow-hidden rounded-full">
                            <span
                              className="bg-gold block h-full rounded-full"
                              style={{ width: `${Math.max(2, share * 100)}%` }}
                            />
                          </span>
                          <span className="text-muted-foreground w-11 text-right text-[12px] tabular-nums">
                            {Math.round(share * 100)}%
                          </span>
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {c.prevPaisa ? formatTaka(c.prevPaisa) : "—"}
                    </TableCell>
                    <TableCell className="text-right text-[12.5px]">
                      <Change now={c.totalPaisa} before={c.prevPaisa} />
                    </TableCell>
                  </TableRow>
                );
              })}
              <TableRow pin="bottom" className="bg-surface-2 font-bold">
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">{st.count}</TableCell>
                <TableCell className="text-right tabular-nums">{formatTaka(st.totalPaisa)}</TableCell>
                <TableCell className="hidden md:table-cell" />
                <TableCell className="text-right tabular-nums">{formatTaka(st.prevTotalPaisa)}</TableCell>
                <TableCell className="text-right text-[12.5px]">
                  <Change now={st.totalPaisa} before={st.prevTotalPaisa} />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {used.length === 0 ? (
        <Card>
          <CardContent>
            <p className="text-muted-foreground p-6 text-center text-sm">No expenses were saved in {month}.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {used.map((c) => (
            <Card key={c.name} id={anchor(c.name)} className="scroll-mt-24 break-inside-avoid">
              <CardHeader>
                <div className="min-w-0">
                  <CardTitle>{c.name}</CardTitle>
                  <CardDescription>
                    {c.count} line{c.count === 1 ? "" : "s"}
                    {c.hint ? ` · ${c.hint}` : ""}
                  </CardDescription>
                </div>
                <div className="text-right">
                  <p className="text-ink text-[20px] leading-tight font-extrabold tabular-nums">
                    {formatTaka(c.totalPaisa)}
                  </p>
                  <p className="text-[12px]">
                    <Change now={c.totalPaisa} before={c.prevPaisa} />
                    <span className="text-muted-foreground"> vs {lastMonth}</span>
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>What</TableHead>
                      <TableHead>Paid from</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody pageSize={0}>
                    {c.entries.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell className="whitespace-nowrap tabular-nums">
                          {formatDate(e.date)}
                          <span className="text-muted-foreground block font-mono text-[11px]">{e.voucherNo}</span>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <span className="text-ink font-medium">{e.title}</span>
                          {(e.buildingCode || e.note || e.byName) && (
                            <span className="text-muted-foreground block text-xs">
                              {[e.buildingCode && `Building ${e.buildingCode}`, e.note, e.byName && `by ${e.byName}`]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-[12.5px] whitespace-nowrap">{e.paidFrom}</TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {formatTaka(e.amountPaisa)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow pin="bottom" className="bg-surface-2 font-bold">
                      <TableCell colSpan={3}>Total {c.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTaka(c.totalPaisa)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {unused.length > 0 && (
        <p className="text-muted-foreground mt-5 text-[12.5px]">
          Nothing spent in {month} on:{" "}
          {unused.map((c, i) => (
            <span key={c.name}>
              {i > 0 && ", "}
              <Badge variant="outline">{c.name}</Badge>
            </span>
          ))}
        </p>
      )}
      <p className="text-muted-foreground mt-3 text-[12px]">
        Only expenses: transfers between cash, bKash and bank and stakeholders&apos; money are not here. Cancelled
        expenses are not counted.
      </p>
    </>
  );
}
