import {
  CalendarCheck2,
  CircleAlert,
  ExternalLink,
  GraduationCap,
  Home,
  MessageCircle,
  Phone,
  PiggyBank,
  ShieldCheck,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiTile } from "@/components/ui/kpi";
import { formatPeriod, type Period } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { whatsappLink } from "@/lib/social";
import { cn } from "@/lib/utils";
import type { Account, CellState, MonthBreakdown, MonthCell } from "@/server/domain/month-status";

export type StudentMonths = MonthBreakdown & {
  nextPeriod: Period | null;
  rentPaisa: number;
  mealDepositPaisa: number;
};

const ACCOUNT_LABEL: Record<Account, string> = { rent: "Rent", meal: "Meal", service: "Service" };
const ACCOUNT_ICON = { rent: Home, meal: UtensilsCrossed, service: ShieldCheck } as const;

/** "Jan 2027" */
const shortPeriod = (p: string) => formatPeriod(p).replace(/^(\w{3})\w*/, "$1");

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

type ProfileStudent = {
  fullName: string;
  studentCode: string;
  phone: string;
  status: string;
  leftDate: string | null;
  admissionDate: string | null;
  hscBatch: string | null;
  college: string | null;
  university: string | null;
  school: string | null;
  homeDistrict: string | null;
  upazila: string | null;
  whatsapp: string | null;
  facebookUrl: string | null;
};

/** Photo, name, status, seat and the quick contact buttons. */
export function ProfileIdentity({
  student,
  photoUrl,
  seat,
}: {
  student: ProfileStudent;
  photoUrl: string | null;
  seat: { buildingCode: string; roomNumber: string; seatLabel: string; rentPaisa: number } | null;
}) {
  const institute = student.university || student.college || student.school;
  const home = [student.upazila, student.homeDistrict].filter(Boolean).join(", ");
  const chips: { icon: typeof Home; text: string }[] = [
    ...(seat
      ? [{ icon: Home, text: `${seat.buildingCode} · Room ${seat.roomNumber}-${seat.seatLabel}` }]
      : ([] as { icon: typeof Home; text: string }[])),
    ...(institute ? [{ icon: GraduationCap, text: institute }] : []),
    ...(student.hscBatch ? [{ icon: GraduationCap, text: `HSC ${student.hscBatch}` }] : []),
    ...(home ? [{ icon: Home, text: home }] : []),
    ...(student.admissionDate ? [{ icon: CalendarCheck2, text: `Admitted ${student.admissionDate}` }] : []),
  ];
  return (
    <div className="border-line bg-surface shadow-card relative mb-6 overflow-hidden rounded-[20px] border">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#b08d57] via-[#dcc9a6] to-transparent"
      />
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="bg-surface-2 border-line ring-gold/30 flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-[18px] border ring-4">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt={student.fullName} className="size-full object-cover" />
          ) : (
            <div className="bg-student grid size-full place-items-center text-2xl font-bold text-white select-none">
              {student.fullName.slice(0, 1).toUpperCase()}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-head text-[22px] leading-tight font-extrabold tracking-tight">{student.fullName}</h2>
            <Badge variant={student.status === "active" ? "success" : "secondary"}>
              {student.status === "active" ? "Active" : `Left on ${student.leftDate}`}
            </Badge>
            {seat && (
              <Badge variant="outline" className="tabular-nums">
                {formatTaka(seat.rentPaisa)}/month
              </Badge>
            )}
          </div>
          <p className="text-muted mt-1 font-mono text-[12.5px]">
            ID {student.studentCode} · {student.phone}
          </p>
          {chips.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {chips.map((c) => (
                <li
                  key={c.text}
                  className="border-line-2 bg-surface-2 text-ink-2 inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium"
                >
                  <c.icon className="text-gold-600 size-3.5 shrink-0" />
                  <span className="truncate">{c.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col">
          <ContactButton href={`tel:${student.phone}`} icon={Phone} label="Call" />
          {student.whatsapp && (
            <ContactButton href={whatsappLink(student.whatsapp)} icon={MessageCircle} label="WhatsApp" external />
          )}
          {student.facebookUrl && (
            <ContactButton href={student.facebookUrl} icon={ExternalLink} label="Facebook" external />
          )}
        </div>
      </div>
    </div>
  );
}

function ContactButton({
  href,
  icon: Icon,
  label,
  external,
}: {
  href: string;
  icon: typeof Phone;
  label: string;
  external?: boolean;
}) {
  return (
    <a
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="border-line bg-surface hover:bg-surface-2 text-ink inline-flex h-9 items-center gap-2 rounded-[10px] border px-3 text-[13px] font-semibold shadow-xs transition-colors"
    >
      <Icon className="text-gold-600 size-4" />
      {label}
    </a>
  );
}

// ---------------------------------------------------------------------------
// Money at a glance
// ---------------------------------------------------------------------------

/** Four tiles: due now, paid ahead, rent paid up to, advance held. */
export function MoneyTiles({
  months,
  advanceDuePaisa,
  advanceHeldPaisa,
  giveBackPaisa = null,
}: {
  months: StudentMonths;
  advanceDuePaisa: number;
  advanceHeldPaisa: number;
  /** A student who left: what the hostel still has to give back (advance included). */
  giveBackPaisa?: number | null;
}) {
  const due = months.duePaisa.rent + months.duePaisa.meal + months.duePaisa.service + advanceDuePaisa;
  const ahead = months.extraPaisa.rent + months.extraPaisa.meal + months.extraPaisa.service;
  const parts = (v: Record<Account, number>) =>
    (["rent", "meal", "service"] as Account[])
      .filter((a) => v[a] > 0)
      .map((a) => `${ACCOUNT_LABEL[a]} ${formatTaka(v[a])}`)
      .join(" · ");
  return (
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiTile
        icon={CircleAlert}
        tone={due > 0 ? "red" : "green"}
        label="Due now"
        value={formatTaka(due)}
        note={
          due > 0
            ? [parts(months.duePaisa), advanceDuePaisa > 0 ? `Advance ${formatTaka(advanceDuePaisa)}` : ""]
                .filter(Boolean)
                .join(" · ")
            : "Nothing to pay"
        }
      />
      <KpiTile
        icon={PiggyBank}
        tone={ahead > 0 ? "green" : "default"}
        label={giveBackPaisa !== null ? "To give back" : "Paid ahead"}
        value={formatTaka(giveBackPaisa ?? ahead)}
        note={
          giveBackPaisa !== null
            ? giveBackPaisa > 0
              ? "Final settlement on the leave token"
              : "Nothing to give back"
            : ahead > 0
              ? parts(months.extraPaisa)
              : "No money paid ahead"
        }
      />
      <KpiTile
        icon={CalendarCheck2}
        label="Rent paid up to"
        value={months.paidUpTo.rent ? formatPeriod(months.paidUpTo.rent) : "—"}
        note={months.paidUpTo.meal ? `Meal paid up to ${formatPeriod(months.paidUpTo.meal)}` : "Meal: nothing paid yet"}
      />
      <KpiTile
        icon={Wallet}
        label="Advance held"
        value={formatTaka(advanceHeldPaisa)}
        note="Returned against dues on leaving"
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Each account in one line
// ---------------------------------------------------------------------------

/** Rent / meal / service: due, clear, or paid ahead (and which months that covers). */
export function AccountsCard({ months, left = false }: { months: StudentMonths; left?: boolean }) {
  const covered = (account: Account) => {
    const rows = months.rows.filter((r) => r.ahead && r.cells[account]).reverse();
    if (rows.length === 0) return null;
    const full = rows.filter((r) => r.cells[account]!.state === "ahead");
    const part = rows.find((r) => r.cells[account]!.state === "ahead_partial");
    const fullText =
      full.length === 0
        ? ""
        : full.length === 1
          ? shortPeriod(full[0].period)
          : `${shortPeriod(full[0].period)} – ${shortPeriod(full[full.length - 1].period)}`;
    const partText = part ? `${formatTaka(part.cells[account]!.paidPaisa)} of ${shortPeriod(part.period)}` : "";
    return [fullText && `covers ${fullText}`, partText && `${fullText ? "+ " : "covers "}${partText}`]
      .filter(Boolean)
      .join(" ");
  };
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Each account</CardTitle>
          <CardDescription>Extra money stays in its own account and pays the next months of it.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2.5">
        {(["rent", "meal", "service"] as Account[]).map((a) => {
          const Icon = ACCOUNT_ICON[a];
          const due = months.duePaisa[a];
          const extra = months.extraPaisa[a];
          const cover = covered(a);
          return (
            <div
              key={a}
              className={cn(
                "flex items-center gap-3 rounded-[12px] border p-3",
                due > 0 ? "border-bad-line bg-bad-bg/60" : extra > 0 ? "border-ok-line bg-ok-bg/60" : "border-line-2",
              )}
            >
              <span className="bg-surface border-line grid size-9 shrink-0 place-items-center rounded-[10px] border">
                <Icon className="text-gold-600 size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-ink text-[13.5px] font-semibold">{ACCOUNT_LABEL[a]}</p>
                <p className="text-muted text-[12px] leading-snug">
                  {due > 0
                    ? "Still to pay"
                    : extra > 0
                      ? left
                        ? "To give back"
                        : (cover ?? "Paid ahead")
                      : "All paid"}
                  {extra > 0 && months.moreAheadPaisa[a] > 0 ? ` (+${formatTaka(months.moreAheadPaisa[a])} more)` : ""}
                </p>
              </div>
              <span
                className={cn(
                  "shrink-0 text-[15px] font-bold tabular-nums",
                  due > 0 ? "text-bad" : extra > 0 ? "text-ok" : "text-muted",
                )}
              >
                {due > 0 ? formatTaka(due) : extra > 0 ? `+${formatTaka(extra)}` : "✓"}
              </span>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Month by month
// ---------------------------------------------------------------------------

const STATE_STYLE: Record<CellState, { bar: string; text: string; label: string }> = {
  paid: { bar: "bg-ok", text: "text-ok", label: "Paid" },
  partial: { bar: "bg-warn", text: "text-warn", label: "Part paid" },
  due: { bar: "bg-bad", text: "text-bad", label: "Due" },
  ahead: { bar: "bg-gold", text: "text-gold-600", label: "Paid ahead" },
  ahead_partial: { bar: "bg-gold", text: "text-gold-600", label: "Part paid ahead" },
};

function rowState(cells: Partial<Record<Account, MonthCell>>): CellState {
  const states = Object.values(cells).map((c) => c!.state);
  if (states.includes("due") && !states.some((s) => s !== "due")) return "due";
  if (states.some((s) => s === "due" || s === "partial")) return "partial";
  if (states.includes("ahead_partial")) return "ahead_partial";
  if (states.includes("ahead")) return "ahead";
  return "paid";
}

function Cell({ cell, account }: { cell: MonthCell | undefined; account: Account }) {
  if (!cell) return <span className="text-faint text-[12px]">—</span>;
  const s = STATE_STYLE[cell.state];
  const pct = cell.billedPaisa > 0 ? Math.min(100, Math.round((cell.paidPaisa / cell.billedPaisa) * 100)) : 100;
  const ahead = cell.state === "ahead" || cell.state === "ahead_partial";
  const mealNote =
    account === "meal" && !ahead && cell.settledPaisa
      ? `deposit ${formatTaka(cell.depositPaisa ?? 0)} ${cell.settledPaisa < 0 ? "−" : "+"} ${formatTaka(Math.abs(cell.settledPaisa))} ${cell.settledPaisa < 0 ? "back" : "more eaten"}`
      : account === "meal" && ahead
        ? "deposit"
        : null;
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="text-ink font-semibold tabular-nums">{formatTaka(cell.paidPaisa)}</span>
        <span className="text-muted text-[11.5px] tabular-nums">of {formatTaka(cell.billedPaisa)}</span>
      </div>
      <div className={cn("bg-surface-3 mt-1 h-1.5 overflow-hidden rounded-full", ahead && "bg-gold-50")}>
        <div className={cn("h-full rounded-full", s.bar, ahead && "opacity-70")} style={{ width: `${pct}%` }} />
      </div>
      <p className={cn("mt-1 text-[11px] font-semibold", s.text)}>
        {cell.state === "partial" || cell.state === "due"
          ? `${s.label} · ${formatTaka(cell.billedPaisa - cell.paidPaisa)} left`
          : s.label}
      </p>
      {mealNote && <p className="text-muted text-[10.5px] leading-snug">{mealNote}</p>}
    </div>
  );
}

/**
 * Every month: how much of its rent, meal and service is paid. Months paid ahead (no token yet) are on top,
 * marked in gold, so the office sees at once which months the extra money already covers.
 */
export function MonthByMonthCard({ months, left }: { months: StudentMonths; left: boolean }) {
  const showService = months.rows.some((r) => r.cells.service);
  const accounts: Account[] = showService ? ["rent", "meal", "service"] : ["rent", "meal"];
  const ahead = months.rows.filter((r) => r.ahead);
  const billed = months.rows.filter((r) => !r.ahead);
  const grid = showService
    ? "sm:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_140px]"
    : "sm:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)_140px]";

  const renderRow = (r: (typeof months.rows)[number]) => {
    const st = STATE_STYLE[rowState(r.cells)];
    const chip = (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap",
          st.text,
          "border-current/25 bg-current/[0.06]",
        )}
      >
        <span className={cn("size-1.5 rounded-full", st.bar)} />
        {st.label}
      </span>
    );
    return (
      <li
        key={r.period}
        className={cn("grid grid-cols-2 items-center gap-x-4 gap-y-3 px-4 py-3", grid, r.ahead && "bg-gold-50/50")}
      >
        <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:block">
          <div>
            <p className="text-ink text-[14px] font-bold">{shortPeriod(r.period)}</p>
            <p className="text-muted text-[11.5px]">{r.ahead ? "no token yet" : "token month"}</p>
          </div>
          <div className="sm:hidden">{chip}</div>
        </div>
        {accounts.map((a) => (
          <div key={a} className={cn("min-w-0", !r.cells[a] && "hidden sm:block")}>
            <p className="text-muted mb-0.5 text-[10.5px] font-semibold tracking-wide uppercase sm:hidden">
              {ACCOUNT_LABEL[a]}
            </p>
            <Cell cell={r.cells[a]} account={a} />
          </div>
        ))}
        <div className="hidden text-right sm:block">{chip}</div>
      </li>
    );
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Month by month</CardTitle>
          <CardDescription>
            How much of each month is paid. Money paid ahead pays the oldest unpaid month first, then the next months
            {left
              ? ""
              : ` (rent ${formatTaka(months.rentPaisa)}, meal deposit ${formatTaka(months.mealDepositPaisa)} a month)`}
            .
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {months.rows.length === 0 ? (
          <p className="text-muted px-6 pb-6 text-[13px]">Nothing billed yet.</p>
        ) : (
          <>
            <div
              className={cn(
                "border-line-2 text-muted hidden border-y px-4 py-2 text-[11px] font-semibold tracking-wide uppercase sm:grid sm:gap-x-4",
                grid,
              )}
            >
              <span>Month</span>
              {accounts.map((a) => (
                <span key={a}>{ACCOUNT_LABEL[a]}</span>
              ))}
              <span className="text-right">Status</span>
            </div>
            {ahead.length > 0 && (
              <>
                <p className="text-gold-600 bg-gold-50/70 border-line-2 border-b px-4 py-1.5 text-[11.5px] font-bold tracking-wide uppercase">
                  Paid ahead
                </p>
                <ul className="divide-line-2 divide-y">{ahead.map(renderRow)}</ul>
              </>
            )}
            {billed.length > 0 && (
              <>
                {ahead.length > 0 && (
                  <p className="text-muted bg-surface-2 border-line-2 border-y px-4 py-1.5 text-[11.5px] font-bold tracking-wide uppercase">
                    Billed months
                  </p>
                )}
                <ul className="divide-line-2 divide-y">{billed.map(renderRow)}</ul>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Profile details, grouped
// ---------------------------------------------------------------------------

export function DetailGroups({ groups }: { groups: { title: string; items: [string, React.ReactNode][] }[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {groups.map((g) => (
        <section key={g.title} className="border-line-2 bg-surface-2/40 rounded-[14px] border p-4">
          <h3 className="text-gold-600 mb-3 text-[11.5px] font-bold tracking-wide uppercase">{g.title}</h3>
          <dl className="grid grid-cols-[minmax(0,130px)_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13.5px]">
            {g.items.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="text-ink min-w-0 font-medium break-words">{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
