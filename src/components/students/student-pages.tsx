import { ExternalLink, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CHART, Columns, compact, shortMonth } from "@/components/charts/charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabsNav } from "@/components/ui/tabs-nav";
import { formatTaka } from "@/lib/money";
import type { SessionUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { listBuildings } from "@/server/services/buildings";
import {
  getStudentDetail,
  listAvailableSeats,
  listStudentFacets,
  listStudents,
  STUDENT_FACETS,
  type StudentFacet,
  type StudentFilters,
} from "@/server/services/students";
import { whatsappLink } from "@/lib/social";
import { AccountSummary, PaymentHistory } from "@/components/payments/account-summary";
import { AdjustmentForm } from "@/components/payments/adjustment-form";
import { getStudentMoney, listPaymentAccounts } from "@/server/services/payments";
import { LeaveForm, RefundForm } from "./leave-forms";
import { listStudentTokens } from "@/server/services/tokens";
import { EarlyTokenCard, LatestTokenCard, TokenHistory } from "@/components/tokens/student-token-cards";
import { AdmissionForm } from "./admission-form";
import type { SeatOption } from "./seat-picker";
import { DistrictUpazilaPicker } from "./district-upazila";
import { EditProfileForm, ResetStudentPasswordForm, TransferForm } from "./student-forms";
import { AccountsCard, DetailGroups, MonthByMonthCard, MoneyTiles, ProfileIdentity } from "./student-profile";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const FACET_FILTERS: { key: StudentFacet; label: string; all: string }[] = [
  { key: "school", label: "School", all: "All schools" },
  { key: "college", label: "College", all: "All colleges" },
  { key: "university", label: "University", all: "All universities" },
  { key: "hscBatch", label: "HSC batch", all: "All HSC batches" },
  { key: "homeDistrict", label: "Home district", all: "All districts" },
  { key: "upazila", label: "Upazila", all: "All upazilas" },
];

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export async function StudentsListPage({
  actor,
  basePath,
  searchParams,
}: {
  actor: SessionUser;
  basePath: string;
  searchParams: SearchParams;
}) {
  const statusParam = one(searchParams.status);
  const filters: StudentFilters = {
    q: one(searchParams.q),
    buildingId: UUID_RE.test(one(searchParams.building) ?? "") ? one(searchParams.building) : undefined,
    status: statusParam === "left" || statusParam === "all" ? statusParam : "active",
    page: Number(one(searchParams.page)) || 1,
  };
  for (const k of STUDENT_FACETS) {
    const v = one(searchParams[k])?.trim();
    if (v) filters[k] = v.slice(0, 150);
  }

  const [result, buildingList, facets] = await Promise.all([
    listStudents(actor, filters),
    listBuildings(actor),
    listStudentFacets(actor),
  ]);
  const activeFacets = STUDENT_FACETS.filter((k) => filters[k]);

  const pageHref = (page: number) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (filters.buildingId) params.set("building", filters.buildingId);
    for (const k of STUDENT_FACETS) if (filters[k]) params.set(k, filters[k]!);
    if (filters.status !== "active") params.set("status", filters.status!);
    params.set("page", String(page));
    return `${basePath}?${params}`;
  };

  return (
    <>
      <PageHeader title="Students" description={`${result.total} student(s)`}>
        <Button asChild>
          <Link href={`${basePath}/new`}>+ Admit student</Link>
        </Button>
      </PageHeader>

      <form method="get" className="mb-4 grid items-end gap-2.5 sm:grid-cols-[1fr_auto_auto_auto]">
        <div className="flex flex-col gap-1">
          <label className="text-ink-2 text-[12.5px] font-semibold">Search</label>
          <Input
            name="q"
            defaultValue={filters.q}
            placeholder="Search name, Student ID, phone or room"
            className="h-9 text-[13.5px]"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-ink-2 text-[12.5px] font-semibold">Building</label>
          <Select name="building" defaultValue={filters.buildingId ?? ""} className="h-9 min-w-32 text-[13.5px]">
            <option value="">All buildings</option>
            {buildingList.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-ink-2 text-[12.5px] font-semibold">Status</label>
          <Select name="status" defaultValue={filters.status} className="h-9 min-w-28 text-[13.5px]">
            <option value="active">Active</option>
            <option value="left">Former (left)</option>
            <option value="all">All</option>
          </Select>
        </div>
        <Button type="submit" variant="outline" size="sm" className="h-9">
          Search
        </Button>
        <div className="bg-surface border-line col-span-full mt-1 grid gap-2.5 rounded-[14px] border p-3 sm:grid-cols-3 lg:grid-cols-6">
          {FACET_FILTERS.filter((f) => f.key !== "homeDistrict" && f.key !== "upazila").map((f) => {
            const values = facets[f.key];
            const current = filters[f.key];
            return (
              <div key={f.key} className="flex min-w-0 flex-col gap-1">
                <label htmlFor={`f-${f.key}`} className="text-ink-2 text-[12.5px] font-semibold">
                  {f.label}
                </label>
                <Combobox
                  key={current ?? ""}
                  id={`f-${f.key}`}
                  name={f.key}
                  options={current && !values.includes(current) ? [current, ...values] : values}
                  defaultValue={current ?? ""}
                  emptyLabel={f.all}
                  size="sm"
                />
              </div>
            );
          })}
          <DistrictUpazilaPicker
            key={`${filters.homeDistrict ?? ""}|${filters.upazila ?? ""}`}
            variant="filter"
            district={filters.homeDistrict}
            upazila={filters.upazila}
            className="gap-1"
            labelClassName="leading-normal"
            size="sm"
          />
          {activeFacets.length > 0 && (
            <p className="text-muted col-span-full text-[12.5px]">
              Filtered by{" "}
              {activeFacets.map((k) => `${FACET_FILTERS.find((f) => f.key === k)!.label}: ${filters[k]}`).join(" · ")}
              {" · "}
              <Link href={basePath} className="text-brand font-semibold hover:underline">
                Clear all filters
              </Link>
            </p>
          )}
        </div>
      </form>

      <Card>
        <CardContent>
          {result.rows.length === 0 ? (
            <p className="text-muted-foreground p-6 text-sm">No students found.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Seat</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead className="text-right">Rent</TableHead>
                  <TableHead>College · HSC</TableHead>
                  <TableHead>Home</TableHead>
                  <TableHead className="text-right"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.rows.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono text-xs tabular-nums">{s.studentCode}</TableCell>
                    <TableCell>
                      <Link href={`${basePath}/${s.id}`} className="text-ink font-semibold hover:underline">
                        {s.fullName}
                      </Link>
                      {s.status === "left" && (
                        <Badge variant="secondary" className="ml-2">
                          Left
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {s.buildingCode ? (
                        <span>
                          <b>{s.buildingCode}</b> · {s.roomNumber ? `${s.roomNumber}-${s.seatLabel}` : "—"}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{s.phone}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {s.rentPaisa != null ? formatTaka(s.rentPaisa) : "—"}
                    </TableCell>
                    <TableCell className="text-xs">
                      {s.college || s.hscBatch ? (
                        <>
                          <span className="text-ink">{s.college ?? "—"}</span>
                          {s.hscBatch && <span className="text-muted-foreground"> · HSC {s.hscBatch}</span>}
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {s.homeDistrict ? (
                        <>
                          <span className="text-ink">{s.homeDistrict}</span>
                          {s.upazila && <span className="text-muted-foreground block">{s.upazila}</span>}
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link href={`${basePath}/${s.id}`} className="text-brand text-xs font-medium hover:underline">
                        Open →
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {result.pageCount > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Page {result.page} of {result.pageCount}
          </span>
          <div className="flex gap-2">
            {result.page > 1 && (
              <Button asChild variant="outline" size="sm">
                <Link href={pageHref(result.page - 1)}>← Previous</Link>
              </Button>
            )}
            {result.page < result.pageCount && (
              <Button asChild variant="outline" size="sm">
                <Link href={pageHref(result.page + 1)}>Next →</Link>
              </Button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Admission
// ---------------------------------------------------------------------------

export async function NewStudentPage({ actor, basePath }: { actor: SessionUser; basePath: string }) {
  const [seats, facets] = await Promise.all([listAvailableSeats(actor), listStudentFacets(actor)]);
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={basePath} className="text-muted-foreground hover:text-ink hover:underline">
          ← Students
        </Link>
      </p>
      <PageHeader
        title="Admit a student"
        description="Creates the student's profile, login and seat. Fees (advance, first month) come with the billing module."
      />
      <Card>
        <CardContent>
          <AdmissionForm seats={seats} suggestions={facets} basePath={basePath} />
        </CardContent>
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

export async function StudentDetailPage({
  actor,
  basePath,
  studentId,
  tab: tabParam,
}: {
  actor: SessionUser;
  basePath: string;
  studentId: string;
  tab?: string;
}) {
  if (!UUID_RE.test(studentId)) notFound();
  let detail;
  try {
    detail = await getStudentDetail(actor, studentId);
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) notFound();
    throw e;
  }
  const { student, current, history, photoUrl } = detail;
  const tab = (["overview", "payments", "profile", "manage"] as const).find((t) => t === tabParam) ?? "overview";

  const [freeSeats, money, facets] = await Promise.all([
    tab === "manage" ? listAvailableSeats(actor) : Promise.resolve([]),
    getStudentMoney(actor, student.id),
    tab === "profile" ? listStudentFacets(actor) : Promise.resolve(null),
  ]);
  const [studentTokens, accounts] = await Promise.all([
    listStudentTokens(actor, student.id),
    actor.role === "admin" ? listPaymentAccounts(actor) : Promise.resolve([]),
  ]);
  const accountOptions = accounts.map((a) => ({ id: a.id, name: a.name }));
  const tokensPath = basePath.replace("/students", "/tokens");
  const seatOptions: SeatOption[] = current
    ? [
        {
          seatId: current.seatId,
          label: current.seatLabel,
          isReserved: false,
          reservedNote: null,
          roomId: current.roomId,
          roomNumber: current.roomNumber,
          defaultRentPaisa: current.rentPaisa,
          buildingId: current.buildingId,
          buildingCode: current.buildingCode,
          isCurrent: true,
        },
        ...freeSeats,
      ]
    : freeSeats;

  const latestToken = studentTokens[0];
  const here = `${basePath}/${student.id}`;
  const active = student.status === "active";
  const tabs = [
    { key: "overview", label: "Overview" },
    { key: "payments", label: `Payments & bills` },
    { key: "profile", label: "Profile" },
    { key: "manage", label: "Manage" },
  ].map((t) => ({ ...t, href: t.key === "overview" ? here : `${here}?tab=${t.key}`, active: t.key === tab }));

  return (
    <>
      <PageHeader
        title={student.fullName}
        description={`ID ${student.studentCode} · ${student.phone}${current ? ` · ${current.buildingCode} · Room ${current.roomNumber}-${current.seatLabel}` : ""}${student.hscBatch ? ` · HSC ${student.hscBatch}` : ""}`}
      >
        {latestToken?.code && actor.role !== "student" && (
          <Button asChild>
            <Link href={`${tokensPath}/${latestToken.code}`}>
              {latestToken.kind === "leave" ? "Open leave token" : "Take payment"}
            </Link>
          </Button>
        )}
        <Button asChild variant="outline">
          <Link href={`${here}/meals`}>
            <UtensilsCrossed className="size-4" />
            Meals
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={basePath}>← All students</Link>
        </Button>
      </PageHeader>

      <ProfileIdentity
        student={student}
        photoUrl={photoUrl}
        seat={
          current
            ? {
                buildingCode: current.buildingCode,
                roomNumber: current.roomNumber,
                seatLabel: current.seatLabel,
                rentPaisa: current.rentPaisa,
              }
            : null
        }
      />

      <MoneyTiles
        months={money.months}
        advanceDuePaisa={Math.max(0, money.balances.advance ?? 0)}
        advanceHeldPaisa={money.advanceHeldPaisa}
        giveBackPaisa={active ? null : Math.max(0, -money.totalPaisa)}
      />

      <TabsNav items={tabs} className="mb-6" />

      {tab === "overview" && (
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <MonthByMonthCard months={money.months} left={!active} />
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <LatestTokenCard tokens={studentTokens} tokensPath={tokensPath} canPay={actor.role !== "student"} />
            <AccountsCard months={money.months} left={!active} />
          </div>
        </div>
      )}

      {tab === "payments" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-6">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Payments & receipts</CardTitle>
                  <CardDescription>Every payment recorded for this student, and money given back.</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <PaymentHistory payments={money.payments} refunds={money.refunds} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Balance by type</CardTitle>
                  <CardDescription>The ledger as it stands: + owed, credit = paid ahead.</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <AccountSummary
                  balances={money.balances}
                  dues={money.dues}
                  totalPaisa={money.totalPaisa}
                  advanceHeldPaisa={money.advanceHeldPaisa}
                />
              </CardContent>
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Bills (tokens)</CardTitle>
                  <CardDescription>Every monthly token, the admission bill and the leave token.</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <TokenHistory tokens={studentTokens} tokensPath={tokensPath} />
              </CardContent>
            </Card>
            {studentTokens.length > 0 && (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Paid and not paid on each token</CardTitle>
                    <CardDescription>
                      Blue = paid on it. Orange = not paid: it moved to the next token, or is still due on the newest
                      one.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <Columns
                    label="Paid and not paid on each token"
                    width={380}
                    maxBar={30}
                    height={190}
                    series={[
                      { label: "Paid", color: CHART.in },
                      { label: "Not paid", color: CHART.owed },
                    ]}
                    tick={compact}
                    cols={studentTokens
                      .filter((t) => t.kind !== "leave")
                      .slice(0, 12)
                      .reverse()
                      .map((t, i, list) => {
                        const latest = i === list.length - 1 && studentTokens[0]?.kind !== "leave";
                        const left = latest ? t.remainingPaisa : Math.max(0, t.totalPaisa - t.paidHerePaisa);
                        return {
                          key: t.id,
                          tick: t.kind === "admission" ? `${shortMonth(t.period)}*` : shortMonth(t.period),
                          title: `${shortMonth(t.period)}${t.kind === "admission" ? " admission" : ""} token: bill ${formatTaka(t.totalPaisa)} · paid ${formatTaka(t.paidHerePaisa)} · ${
                            left > 0
                              ? `not paid ${formatTaka(left)}${latest ? " (still due)" : " (moved to the next token)"}`
                              : "nothing left"
                          }`,
                          values: [t.paidHerePaisa, left],
                        };
                      })}
                  />
                  {studentTokens.some((t) => t.kind === "admission") && (
                    <p className="text-muted mt-1 text-[11.5px]">* admission bill</p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === "profile" && (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailGroups
                groups={[
                  {
                    title: "Contact",
                    items: [
                      [
                        "Phone (login)",
                        <span key="p" className="font-mono">
                          {student.phone}
                        </span>,
                      ],
                      [
                        "WhatsApp",
                        student.whatsapp ? (
                          <span key="w" className="font-mono">
                            {student.whatsapp}
                          </span>
                        ) : null,
                      ],
                      [
                        "Facebook",
                        student.facebookUrl ? (
                          <a
                            key="f"
                            href={student.facebookUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-brand inline-flex max-w-full items-center gap-1 hover:underline"
                          >
                            <span className="truncate">
                              {student.facebookUrl.replace(/^https:\/\/facebook\.com\//, "")}
                            </span>
                            <ExternalLink className="size-3.5 shrink-0" />
                          </a>
                        ) : null,
                      ],
                      ["Father / guardian", student.fatherName],
                      [
                        "Guardian phone",
                        student.guardianPhone ? (
                          <span key="g" className="font-mono">
                            {student.guardianPhone}
                          </span>
                        ) : null,
                      ],
                    ],
                  },
                  {
                    title: "Study",
                    items: [
                      ["School", student.school],
                      ["College", student.college],
                      ["University", student.university],
                      ["HSC batch", student.hscBatch],
                      [
                        "Class / group / roll",
                        [student.classYear, student.group, student.roll].filter(Boolean).join(" · "),
                      ],
                    ],
                  },
                  {
                    title: "Home",
                    items: [
                      ["District", student.homeDistrict],
                      ["Upazila", student.upazila],
                      ["Permanent address", student.permanentAddress],
                    ],
                  },
                  {
                    title: "Hostel",
                    items: [
                      [
                        "Student ID",
                        <span key="i" className="font-mono">
                          {student.studentCode}
                        </span>,
                      ],
                      ["Admission date", student.admissionDate],
                      [
                        "Seat",
                        current ? `${current.buildingCode} · Room ${current.roomNumber}-${current.seatLabel}` : null,
                      ],
                      ["Rent", current ? `${formatTaka(current.rentPaisa)} / month` : null],
                      ...(student.notes ? ([["Notes", student.notes]] as [string, React.ReactNode][]) : []),
                    ],
                  },
                ]}
              />
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Edit profile</CardTitle>
              </CardHeader>
              <CardContent>
                <EditProfileForm
                  studentId={student.id}
                  photoUrl={photoUrl}
                  suggestions={facets!}
                  defaults={{
                    fullName: student.fullName,
                    fatherName: student.fatherName,
                    phone: student.phone,
                    guardianPhone: student.guardianPhone,
                    whatsapp: student.whatsapp,
                    facebookUrl: student.facebookUrl,
                    homeDistrict: student.homeDistrict,
                    upazila: student.upazila,
                    permanentAddress: student.permanentAddress,
                    school: student.school,
                    college: student.college,
                    university: student.university,
                    hscBatch: student.hscBatch,
                    classYear: student.classYear,
                    group: student.group,
                    roll: student.roll,
                    notes: student.notes,
                  }}
                />
              </CardContent>
            </Card>
            <Card className="h-fit">
              <CardHeader>
                <CardTitle>Seat history</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-2.5">
                  {history.map((h) => (
                    <li
                      key={h.id}
                      className="border-line-2 flex items-center justify-between gap-3 rounded-[12px] border p-3 text-[13px]"
                    >
                      <div className="min-w-0">
                        <p className="text-ink font-semibold">
                          {h.buildingCode} · Room {h.roomNumber}-{h.seatLabel}
                        </p>
                        <p className="text-muted text-[12px]">
                          {h.startDate} → {h.endDate ?? "now"}
                          {h.endReason ? ` · ${h.endReason.replace("_", " ")}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-semibold tabular-nums">{formatTaka(h.rentPaisa)}</span>
                        {!h.endDate && <Badge variant="success">Current</Badge>}
                      </div>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {tab === "manage" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-6">
            {active && current && (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Change seat or rent</CardTitle>
                    <CardDescription>Pick a new seat, or keep the current seat and change the rent.</CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <TransferForm
                    studentId={student.id}
                    seats={seatOptions}
                    currentSeatId={current.seatId}
                    currentRentPaisa={current.rentPaisa}
                  />
                </CardContent>
              </Card>
            )}
            {actor.role === "admin" && active && current && (
              <EarlyTokenCard actor={actor} studentId={student.id} tokensPath={tokensPath} />
            )}
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Login password</CardTitle>
                  <CardDescription>
                    Logs in with phone {student.phone} or ID {student.studentCode}.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <ResetStudentPasswordForm studentId={student.id} />
              </CardContent>
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            {actor.role === "admin" && money.totalPaisa < 0 && accountOptions.length > 0 && (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Pay money back (admin)</CardTitle>
                    <CardDescription>
                      The hostel owes this student {formatTaka(-money.totalPaisa)}. Record it here when it is paid.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <RefundForm studentId={student.id} maxPaisa={-money.totalPaisa} accounts={accountOptions} />
                </CardContent>
              </Card>
            )}
            {actor.role === "admin" && (
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Adjust account (admin)</CardTitle>
                    <CardDescription>Opening balance from old records, an extra charge, or a waiver.</CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <AdjustmentForm studentId={student.id} />
                </CardContent>
              </Card>
            )}
            {actor.role === "admin" && active && current && (
              <Card className="border-bad-line">
                <CardHeader>
                  <div>
                    <CardTitle>Student leaving (admin)</CardTitle>
                    <CardDescription>
                      Settles meals, returns advance against dues, frees the seat and makes the leave token.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <LeaveForm studentId={student.id} accounts={accountOptions} />
                </CardContent>
              </Card>
            )}
            {actor.role !== "admin" && (
              <p className="text-muted text-[13px]">Money back, account changes and leaving are done by the admin.</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
