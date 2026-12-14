import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUpRight,
  CalendarClock,
  Handshake,
  PiggyBank,
  Settings2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { compact, niceScale, shortMonth } from "@/components/charts/charts";
import { VoidEntry } from "@/components/finance/entry-form";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiTile } from "@/components/ui/kpi";
import { Note } from "@/components/ui/note";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabsNav } from "@/components/ui/tabs-nav";
import { formatDate, formatPeriod } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/server/auth/session";
import { formatPercent } from "@/server/domain/stakeholders";
import { listPaymentAccounts } from "@/server/services/payments";
import { getStakeholderReport, type StakeholderReport } from "@/server/services/stakeholders";
import { initials, stakeholderColor } from "./palette";
import { StakeholderEntryForm } from "./stakeholder-entry-form";

const tk = (paisa: number) => formatTaka(paisa);
/** Brackets for negatives, like the statements. */
const signed = (paisa: number) => (paisa < 0 ? `(${formatTaka(-paisa)})` : formatTaka(paisa));

type Person = StakeholderReport["stakeholders"][number];

export async function StakeholdersPage({
  actor,
  searchParams,
}: {
  actor: SessionUser;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const [r, accounts] = await Promise.all([getStakeholderReport(actor), listPaymentAccounts(actor)]);
  const sParam = Array.isArray(searchParams.s) ? searchParams.s[0] : searchParams.s;
  const current = r.stakeholders.find((s) => s.id === sParam) ?? r.stakeholders[0];
  const running = r.months.find((m) => m.running);
  const since = formatPeriod(r.firstPeriod);

  return (
    <>
      <PageHeader
        title="Stakeholders"
        description="Each month's actual net income (money in − money out of the three accounts) is shared by the stakeholders' percentages. Money they take out or put back is set against their share."
      >
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/settings#stakeholders">
            <Settings2 className="size-4" />
            Edit shares
          </Link>
        </Button>
        {r.stakeholders.length > 0 && (
          <Button asChild size="sm">
            <a href="#money">
              <ArrowDownToLine className="size-4" />
              Took / put money
            </a>
          </Button>
        )}
      </PageHeader>

      {r.stakeholders.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="stagger grid grid-cols-2 gap-3 xl:grid-cols-4">
            <KpiTile
              icon={r.totals.netPaisa >= 0 ? TrendingUp : TrendingDown}
              label={`Net income since ${since}`}
              value={signed(r.totals.netPaisa)}
              tone={r.totals.netPaisa >= 0 ? "default" : "red"}
              note={`${r.months.length} month${r.months.length === 1 ? "" : "s"} · actual, all accounts`}
            />
            <KpiTile
              icon={ArrowDownToLine}
              label="Taken by stakeholders"
              value={tk(r.totals.takenPaisa)}
              note={`${r.stakeholders.reduce((t, s) => t + s.takenCount, 0)} time(s)`}
            />
            <KpiTile
              icon={ArrowUpFromLine}
              label="Put back"
              value={tk(r.totals.putInPaisa)}
              note="Money given back in"
            />
            <KpiTile
              icon={PiggyBank}
              label="Left to take"
              value={signed(r.totals.leftPaisa)}
              tone={r.totals.leftPaisa >= 0 ? "green" : "red"}
              note="Share earned − taken + put back"
            />
          </div>

          {r.totals.sharesBp !== 10000 && (
            <Note variant="bad">
              The shares add up to {formatPercent(r.totals.sharesBp)}, not 100%. Open Settings → Stakeholders and save.
            </Note>
          )}

          <ShareBar people={r.stakeholders} />

          <div className="stagger grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {r.stakeholders.map((s) => (
              <PersonCard key={s.id} s={s} runningLabel={running ? formatPeriod(running.period) : null} />
            ))}
          </div>

          <MonthByMonth r={r} />

          <div id="money" className="grid scroll-mt-24 gap-5 xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
            <Card className="h-fit">
              <CardHeader>
                <div>
                  <CardTitle>Took or put money</CardTitle>
                  <CardDescription>
                    Like a transfer between a cash box and the stakeholder. Rent, Meal and Service do not change; the
                    cash book shows it.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                {accounts.length === 0 ? (
                  <p className="text-sm">Add a payment account first (Settings → Where money is received).</p>
                ) : (
                  <StakeholderEntryForm
                    selected={current?.id}
                    stakeholders={r.stakeholders.map((s) => ({
                      id: s.id,
                      name: s.name,
                      index: s.index,
                      leftText: signed(s.leftPaisa),
                    }))}
                    accounts={accounts.map((a) => ({ id: a.id, name: a.name, method: a.method }))}
                  />
                )}
              </CardContent>
            </Card>
            <History r={r} />
          </div>

          {current && <Statement r={r} s={current} />}
        </div>
      )}
    </>
  );
}

function EmptyState() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
        <div className="relative">
          <span aria-hidden className="bg-gold/25 animate-glow absolute inset-0 rounded-full blur-2xl" />
          <span className="from-brand to-night relative grid size-20 place-items-center rounded-full bg-gradient-to-br text-[#dcc9a6] shadow-[0_18px_40px_-16px_rgba(16,20,24,0.9)] ring-8 ring-[#b08d57]/15">
            <Handshake className="size-9" strokeWidth={1.6} />
          </span>
        </div>
        <div>
          <p className="text-head text-[18px] font-extrabold">No stakeholders yet</p>
          <p className="text-muted-foreground mt-1 max-w-md text-[13.5px]">
            Add the people who share the hostel&apos;s profit and their percentages. Every month&apos;s net income is
            then shared automatically.
          </p>
        </div>
        <Button asChild>
          <Link href="/admin/settings#stakeholders">
            <Settings2 className="size-4" />
            Add stakeholders in Settings
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function Avatar({ s, size = 44 }: { s: { name: string; index: number }; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-bold text-white shadow-[0_8px_18px_-10px_rgba(16,20,24,0.8)] ring-4 ring-white/70"
      style={{ width: size, height: size, fontSize: size * 0.36, background: stakeholderColor(s.index) }}
    >
      {initials(s.name)}
    </span>
  );
}

/** Who owns how much of the hostel's net income: one bar, each stakeholder's part with their name. */
function ShareBar({ people }: { people: Person[] }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-head text-[14px] font-bold">Shares of the net income</p>
          <Link
            href="/admin/settings#stakeholders"
            className="text-gold-600 text-[12.5px] font-semibold hover:underline"
          >
            Change
          </Link>
        </div>
        <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label="Shares">
          {people
            .filter((s) => s.shareBp > 0)
            .map((s) => (
              <span
                key={s.id}
                title={`${s.name}: ${formatPercent(s.shareBp)}`}
                className="animate-fade h-full first:rounded-l-full last:rounded-r-full"
                style={{ width: `${s.shareBp / 100}%`, background: stakeholderColor(s.index) }}
              />
            ))}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1.5">
          {people.map((s) => (
            <span key={s.id} className="text-ink-2 inline-flex items-center gap-2 text-[13px]">
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: stakeholderColor(s.index) }} />
              <b className="text-head font-semibold">{s.name}</b>
              <span className="tabular-nums">{formatPercent(s.shareBp)}</span>
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function Donut({ bp, color }: { bp: number; color: string }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 56 56" className="size-14 shrink-0 -rotate-90" aria-hidden>
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="6" />
      <circle
        cx="28"
        cy="28"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={`${(c * bp) / 10000} ${c}`}
        className="hero-art-arc"
      />
    </svg>
  );
}

function PersonCard({ s, runningLabel }: { s: Person; runningLabel: string | null }) {
  const color = stakeholderColor(s.index);
  const closed = s.earnedPaisa - s.runningPaisa;
  const takenPct = s.earnedPaisa > 0 ? Math.min(100, Math.round((s.takenPaisa / s.earnedPaisa) * 100)) : 0;
  return (
    <Card className="group relative overflow-hidden">
      <span aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: color }} />
      <span
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-16 size-44 rounded-full opacity-[0.08] blur-2xl transition-opacity duration-500 group-hover:opacity-[0.16]"
        style={{ background: color }}
      />
      <CardContent className="relative flex flex-col gap-4 pt-5">
        <div className="flex items-center gap-3">
          <Avatar s={s} />
          <div className="min-w-0 flex-1">
            <p className="text-head truncate text-[16.5px] font-extrabold tracking-tight">{s.name}</p>
            <p className="text-muted-foreground text-[12.5px]">
              Share <b className="text-ink font-semibold tabular-nums">{formatPercent(s.shareBp)}</b>
            </p>
          </div>
          <div className="relative grid place-items-center">
            <Donut bp={s.shareBp} color={color} />
            <span className="text-head absolute text-[10.5px] font-bold tabular-nums">
              {formatPercent(s.shareBp).replace(/\.\d+/, "")}
            </span>
          </div>
        </div>

        <div className="border-line bg-surface-2/70 rounded-[14px] border px-4 py-3">
          <p className="text-muted-foreground text-[11.5px] font-semibold tracking-wide uppercase">Left to take</p>
          <p
            className={cn(
              "text-[28px] leading-tight font-extrabold tracking-tight tabular-nums",
              s.leftPaisa >= 0 ? "text-ok" : "text-bad",
            )}
          >
            {signed(s.leftPaisa)}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px]">
          <div>
            <dt className="text-muted-foreground">Share (closed months)</dt>
            <dd className="text-head font-semibold tabular-nums">{signed(closed)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{runningLabel ? `${runningLabel} so far` : "This month"}</dt>
            <dd className="text-head font-semibold tabular-nums">{signed(s.runningPaisa)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Taken</dt>
            <dd className="text-head font-semibold tabular-nums">{tk(s.takenPaisa)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Put back</dt>
            <dd className="text-head font-semibold tabular-nums">{tk(s.putInPaisa)}</dd>
          </div>
        </dl>

        <div>
          <div className="text-muted-foreground mb-1.5 flex justify-between text-[11.5px]">
            <span>Taken of share earned</span>
            <span className="tabular-nums">{takenPct}%</span>
          </div>
          <div className="bg-surface-3 h-2 overflow-hidden rounded-full">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{ width: `${takenPct}%`, background: color }}
            />
          </div>
        </div>

        <div className="border-line-2 flex items-center justify-between gap-2 border-t pt-3 text-[12px]">
          <span className="text-muted-foreground inline-flex items-center gap-1.5">
            <CalendarClock className="size-3.5" />
            {s.lastTaken
              ? `Last took ${tk(s.lastTaken.amountPaisa)} on ${formatDate(s.lastTaken.date)}`
              : "Has not taken money yet"}
          </span>
          <Link
            href={`/admin/stakeholders?s=${s.id}#statement`}
            className="text-gold-600 inline-flex items-center gap-0.5 font-semibold whitespace-nowrap hover:underline"
          >
            Statement <ArrowUpRight className="size-3.5" />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

/** Net income per month as bars (a loss goes below the line); the running month is lighter. */
function NetBars({ months }: { months: StakeholderReport["months"] }) {
  const W = 720;
  const H = 210;
  const pad = { l: 46, r: 8, t: 22, b: 26 };
  const vals = months.map((m) => m.netPaisa);
  const s = niceScale(Math.min(0, ...vals), Math.max(0, ...vals) || 1);
  const y = (v: number) => pad.t + ((s.hi - v) * (H - pad.t - pad.b)) / (s.hi - s.lo || 1);
  const slot = (W - pad.l - pad.r) / months.length;
  const bw = Math.max(8, Math.min(46, slot * 0.56));
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full min-w-[520px]"
        role="img"
        aria-label="Net income per month"
      >
        {s.values.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#dccdb3" : "#ede3d2"} />
            <text x={pad.l - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10.5" fill="#6b6559">
              {compact(v)}
            </text>
          </g>
        ))}
        {months.map((m, i) => {
          const x = pad.l + slot * i + (slot - bw) / 2;
          const top = y(Math.max(0, m.netPaisa));
          const h = Math.max(1, Math.abs(y(m.netPaisa) - y(0)));
          const loss = m.netPaisa < 0;
          return (
            <g key={m.period} className="animate-fade" style={{ animationDelay: `${i * 60}ms` }}>
              <title>{`${formatPeriod(m.period)}${m.running ? " (so far)" : ""}: ${signed(m.netPaisa)}`}</title>
              <rect x={pad.l + slot * i} y={pad.t} width={slot} height={H - pad.t - pad.b} fill="transparent" />
              <rect
                x={x}
                y={top}
                width={bw}
                height={h}
                rx="4"
                fill={loss ? "#b02e2e" : "#2c3e50"}
                opacity={m.running ? 0.45 : 1}
              />
              <text
                x={x + bw / 2}
                y={loss ? top + h + 12 : top - 6}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="700"
                fill="#1d232b"
              >
                {compact(m.netPaisa)}
              </text>
              <text
                x={x + bw / 2}
                y={H - 8}
                textAnchor="middle"
                fontSize="11"
                fontWeight={m.running ? 700 : 400}
                fill="#6b6559"
              >
                {shortMonth(m.period)}
                {m.running ? "*" : ""}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function MonthByMonth({ r }: { r: StakeholderReport }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Month by month</CardTitle>
          <CardDescription>
            Actual net income of all accounts each month and everyone&apos;s part of it. Point at a bar to see the
            amount; * = this month, still running. Click a month to open its income statement.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <NetBars months={r.months} />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Month</TableHead>
              <TableHead className="text-right">Net income</TableHead>
              {r.stakeholders.map((s) => (
                <TableHead key={s.id} className="text-right">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className="size-2 rounded-full"
                      style={{ background: stakeholderColor(s.index) }}
                    />
                    {s.name} · {formatPercent(s.shareBp)}
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...r.months].reverse().map((m) => (
              <TableRow key={m.period}>
                <TableCell>
                  <Link
                    href={`/admin/finance?tab=income&month=${m.period}&acct=all&scope=month&basis=actual`}
                    className="text-head font-semibold hover:underline"
                  >
                    {formatPeriod(m.period)}
                  </Link>
                  {m.running && (
                    <Badge variant="gold" className="ml-2">
                      Running
                    </Badge>
                  )}
                </TableCell>
                <TableCell className={cn("text-right font-bold tabular-nums", m.netPaisa < 0 && "text-bad")}>
                  {signed(m.netPaisa)}
                </TableCell>
                {r.stakeholders.map((s) => (
                  <TableCell
                    key={s.id}
                    className={cn("text-right tabular-nums", (m.shares[s.index] ?? 0) < 0 && "text-bad")}
                  >
                    {signed(m.shares[s.index] ?? 0)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            <TableRow pin="bottom" className="bg-surface-3/70 font-bold">
              <TableCell>Total</TableCell>
              <TableCell className="text-right tabular-nums">{signed(r.totals.netPaisa)}</TableCell>
              {r.stakeholders.map((s) => (
                <TableCell key={s.id} className="text-right tabular-nums">
                  {signed(s.earnedPaisa)}
                </TableCell>
              ))}
            </TableRow>
          </TableBody>
        </Table>
        <p className="text-muted-foreground text-[12px]">
          Actual net income counts money when it really came in or went out, so it includes students&apos; advance and
          meal deposits. The running month changes until it ends.
        </p>
      </CardContent>
    </Card>
  );
}

function History({ r }: { r: StakeholderReport }) {
  const index = new Map(r.stakeholders.map((s) => [s.id, s.index]));
  return (
    <Card className="min-w-0">
      <CardHeader>
        <div>
          <CardTitle>Money taken and put back</CardTitle>
          <CardDescription>
            Every entry, newest first. A wrong entry is cancelled (never deleted); the money goes back where it was.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {r.entries.length === 0 ? (
          <div className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-[13px]">
            <ArrowDownToLine className="text-faint size-8" strokeWidth={1.5} />
            Nobody has taken money yet.
          </div>
        ) : (
          <ol className="relative flex flex-col">
            {r.entries.map((e) => {
              const took = e.kind === "stakeholder_withdraw";
              const i = index.get(e.stakeholderId ?? "") ?? 99;
              return (
                <li
                  key={e.id}
                  className={cn(
                    "border-line-2 hover:bg-gold-50/60 flex flex-wrap items-center gap-3 rounded-[12px] border-b px-2 py-3 transition-colors last:border-b-0 sm:flex-nowrap",
                    e.voidedAt && "opacity-55",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-[11px]",
                      took ? "bg-warn-bg text-warn" : "bg-ok-bg text-ok",
                    )}
                  >
                    {took ? <ArrowDownToLine className="size-4" /> : <ArrowUpFromLine className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-ink flex flex-wrap items-center gap-1.5 text-[13.5px] font-semibold">
                      <span aria-hidden className="size-2 rounded-full" style={{ background: stakeholderColor(i) }} />
                      {e.stakeholder}
                      <span className="text-muted-foreground font-normal">
                        {took ? `took from ${e.accountName}` : `put into ${e.accountName}`}
                      </span>
                      {e.voidedAt && <Badge variant="destructive">Cancelled</Badge>}
                    </p>
                    <p className="text-muted-foreground text-[11.5px]">
                      {formatDate(e.entryDate)} · <span className="font-mono">{e.voucherNo}</span>
                      {e.note && ` · ${e.note}`}
                      {e.byName && ` · by ${e.byName}`}
                      {e.voidedAt && ` · cancelled: ${e.voidReason}`}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "text-[15px] font-extrabold tabular-nums",
                      took ? "text-head" : "text-ok",
                      e.voidedAt && "font-normal line-through",
                    )}
                  >
                    {took ? "−" : "+"}
                    {tk(e.amountPaisa)}
                  </span>
                  <span className="w-16 text-right">{!e.voidedAt && <VoidEntry entryId={e.id} />}</span>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

function Statement({ r, s }: { r: StakeholderReport; s: Person }) {
  const lines = s.statement;
  const plus = lines.filter((l) => l.amountPaisa > 0).reduce((t, l) => t + l.amountPaisa, 0);
  const minus = -lines.filter((l) => l.amountPaisa < 0).reduce((t, l) => t + l.amountPaisa, 0);
  return (
    <Card id="statement" className="scroll-mt-24">
      <CardHeader className="flex-col items-stretch gap-3">
        <div>
          <CardTitle>Statement · {s.name}</CardTitle>
          <CardDescription>
            Their share of every month and every taka taken or put back, oldest first, with what is left after each
            line.
          </CardDescription>
        </div>
        <TabsNav
          items={r.stakeholders.map((x) => ({
            key: x.id,
            label: (
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-full" style={{ background: stakeholderColor(x.index) }} />
                {x.name}
              </span>
            ),
            href: `/admin/stakeholders?s=${x.id}#statement`,
            active: x.id === s.id,
          }))}
        />
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>What</TableHead>
              <TableHead>No.</TableHead>
              <TableHead className="text-right">Adds</TableHead>
              <TableHead className="text-right">Takes off</TableHead>
              <TableHead className="text-right">Left</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.key}>
                <TableCell className="tabular-nums">{formatDate(l.date)}</TableCell>
                <TableCell className="whitespace-normal">
                  <span className="inline-flex items-center gap-2">
                    {l.kind === "share" ? (
                      <Handshake className="text-gold-600 size-3.5" />
                    ) : l.kind === "withdraw" ? (
                      <ArrowDownToLine className="text-warn size-3.5" />
                    ) : (
                      <ArrowUpFromLine className="text-ok size-3.5" />
                    )}
                    {l.text}
                    {l.running && <Badge variant="gold">Running</Badge>}
                  </span>
                </TableCell>
                <TableCell className="font-mono text-xs">{l.ref ?? ""}</TableCell>
                <TableCell className="text-ok text-right tabular-nums">
                  {l.amountPaisa > 0 ? tk(l.amountPaisa) : ""}
                </TableCell>
                <TableCell className="text-right tabular-nums">{l.amountPaisa < 0 ? tk(-l.amountPaisa) : ""}</TableCell>
                <TableCell className={cn("text-right font-semibold tabular-nums", l.leftPaisa < 0 && "text-bad")}>
                  {signed(l.leftPaisa)}
                </TableCell>
              </TableRow>
            ))}
            <TableRow pin="bottom" className="bg-surface-3/70 font-bold">
              <TableCell colSpan={3}>Total · left on {formatDate(r.asOf)}</TableCell>
              <TableCell className="text-right tabular-nums">{tk(plus)}</TableCell>
              <TableCell className="text-right tabular-nums">{tk(minus)}</TableCell>
              <TableCell className={cn("text-right tabular-nums", s.leftPaisa < 0 && "text-bad")}>
                {signed(s.leftPaisa)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
