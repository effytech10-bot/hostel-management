/**
 * Rebuilds the DEMO hostel (org slug "rangdhanu-demo") with realistic data for August – December 2026,
 * using the app's own services under a simulated clock, so every number is made the way the app makes it.
 *
 *   npx tsx --conditions=react-server scripts/demo-data.ts --phase wipe --yes
 *   npx tsx --conditions=react-server scripts/demo-data.ts --phase setup
 *   npx tsx --conditions=react-server scripts/demo-data.ts --phase run --from 2026-08-01 --to 2026-08-15
 *   (repeat "run" with later windows; each window takes the events with dates inside it)
 *   npx tsx ... scripts/demo-data.ts --phase stakeholders
 *   npx tsx ... scripts/demo-data.ts --phase details   (profile details: home, school, HSC batch, links)
 *   (adds the stakeholders to a demo built before they existed: old owner money becomes stakeholder money)
 *
 * Only ever touches the demo org. Never run it against anything else.
 */
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

// ---------------------------------------------------------------------------
// Simulated clock: services read "today" from new Date()
// ---------------------------------------------------------------------------
const RealDate = Date;
let nowMs = RealDate.now();
class FakeDate extends RealDate {
  constructor(...args: unknown[]) {
    // @ts-expect-error spread into Date
    super(...(args.length ? args : [nowMs]));
  }
  static now() {
    return nowMs;
  }
}
(globalThis as { Date: DateConstructor }).Date = FakeDate as unknown as DateConstructor;
const pad = (n: number) => String(n).padStart(2, "0");
function setClock(date: string, minutes = 600) {
  nowMs = RealDate.parse(`${date}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00+06:00`);
}

const DEMO_SLUG = "rangdhanu-demo";
const START = "2026-08-01";
const TODAY = "2026-12-14";

// Seeded random numbers, so a rebuild gives the same hostel.
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20260801);
const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];

function addDays(date: string, n: number) {
  const d = new RealDate(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const day = (period: string, d: number) => `${period}-${pad(d)}`;
const lastDayOf = (period: string) => {
  const [y, m] = period.split("-").map(Number);
  return new RealDate(Date.UTC(y, m, 0)).getUTCDate();
};
const PERIODS = ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];

// ---------------------------------------------------------------------------
// The hostel
// ---------------------------------------------------------------------------
type Profile = "good" | "late" | "partial" | "over" | "chronic";
type Method = "cash" | "bkash" | "bank";
type Student = {
  name: string;
  father: string;
  phone: string;
  building: "178" | "187/3";
  room: string;
  seat: "A" | "B";
  rent: number;
  admitted: string;
  leaves?: string;
  profile: Profile;
  method: Method;
  college: string;
  classYear: string;
  group: string;
  district: string;
  homeTrips: number;
  skipsBreakfast: boolean;
};

const S = (
  name: string,
  father: string,
  n: number,
  building: Student["building"],
  room: string,
  seat: Student["seat"],
  rent: number,
  admitted: string,
  profile: Profile,
  method: Method,
  college: string,
  classYear: string,
  group: string,
  district: string,
  extra: Partial<Student> = {},
): Student => ({
  name,
  father,
  phone: `0170000${String(100 + n).padStart(4, "0")}`,
  building,
  room,
  seat,
  rent,
  admitted,
  profile,
  method,
  college,
  classYear,
  group,
  district,
  homeTrips: n % 3 === 0 ? 2 : 1,
  skipsBreakfast: n % 4 === 1,
  ...extra,
});

// Phone 01700000100 is the demo student login (Abir).
const STUDENTS: Student[] = [
  S(
    "Abir Hasan",
    "Mizanur Rahman",
    0,
    "178",
    "101",
    "A",
    5500,
    "2026-08-01",
    "good",
    "bkash",
    "Dhaka College",
    "HSC 2nd year",
    "Science",
    "Cumilla",
  ),
  S(
    "Salman Faruk",
    "Abdul Kader",
    1,
    "178",
    "101",
    "B",
    5500,
    "2026-08-01",
    "partial",
    "cash",
    "Dhaka College",
    "HSC 2nd year",
    "Science",
    "Noakhali",
  ),
  S(
    "Tanvir Ahmed",
    "Shahidul Islam",
    2,
    "178",
    "102",
    "A",
    5200,
    "2026-08-01",
    "good",
    "cash",
    "Dhaka City College",
    "HSC 1st year",
    "Commerce",
    "Barishal",
  ),
  S(
    "Rafid Hossain",
    "Nurul Hossain",
    3,
    "178",
    "102",
    "B",
    5200,
    "2026-08-02",
    "over",
    "bkash",
    "Dhaka City College",
    "HSC 1st year",
    "Science",
    "Chandpur",
  ),
  S(
    "Anan Chowdhury",
    "Jamal Chowdhury",
    5,
    "178",
    "103",
    "A",
    6000,
    "2026-08-02",
    "good",
    "bank",
    "Notre Dame College",
    "HSC 2nd year",
    "Science",
    "Sylhet",
  ),
  S(
    "Hamim Islam",
    "Rafiqul Islam",
    6,
    "178",
    "103",
    "B",
    6000,
    "2026-08-02",
    "late",
    "cash",
    "Notre Dame College",
    "HSC 2nd year",
    "Science",
    "Mymensingh",
  ),
  S(
    "Sagor Mia",
    "Abdur Rob",
    7,
    "178",
    "104",
    "A",
    4800,
    "2026-08-03",
    "chronic",
    "cash",
    "Tejgaon College",
    "Honours 1st year",
    "Accounting",
    "Kishoreganj",
  ),
  S(
    "Rakib Hasan",
    "Delwar Hossain",
    8,
    "178",
    "104",
    "B",
    4800,
    "2026-08-03",
    "good",
    "bkash",
    "Tejgaon College",
    "Honours 1st year",
    "Management",
    "Tangail",
  ),
  S(
    "Aslam Uddin",
    "Kamal Uddin",
    9,
    "178",
    "201",
    "A",
    5500,
    "2026-08-03",
    "good",
    "cash",
    "Dhaka College",
    "Honours 2nd year",
    "Physics",
    "Bhola",
  ),
  S(
    "Hasan Rafi",
    "Mostafa Kamal",
    10,
    "178",
    "201",
    "B",
    5500,
    "2026-08-04",
    "late",
    "bkash",
    "Dhaka College",
    "Honours 2nd year",
    "Chemistry",
    "Feni",
  ),
  S(
    "Mehedi Hasan",
    "Golam Mostafa",
    11,
    "178",
    "202",
    "A",
    5200,
    "2026-08-04",
    "good",
    "cash",
    "Govt. Bangla College",
    "Honours 1st year",
    "English",
    "Rangpur",
  ),
  S(
    "Nayeem Khan",
    "Habibur Khan",
    13,
    "178",
    "202",
    "B",
    5200,
    "2026-08-04",
    "partial",
    "bkash",
    "Govt. Bangla College",
    "Honours 1st year",
    "Economics",
    "Dinajpur",
  ),
  S(
    "Fahim Shahriar",
    "Anwar Hossain",
    14,
    "178",
    "203",
    "A",
    5800,
    "2026-08-05",
    "good",
    "bkash",
    "Notre Dame College",
    "HSC 1st year",
    "Science",
    "Khulna",
  ),
  S(
    "Imran Kabir",
    "Humayun Kabir",
    15,
    "178",
    "203",
    "B",
    5800,
    "2026-08-05",
    "over",
    "cash",
    "Notre Dame College",
    "HSC 1st year",
    "Science",
    "Jashore",
  ),
  S(
    "Shimanto Roy",
    "Sujit Roy",
    17,
    "187/3",
    "101",
    "A",
    5000,
    "2026-08-01",
    "good",
    "cash",
    "Dhaka City College",
    "HSC 2nd year",
    "Commerce",
    "Gopalganj",
  ),
  S(
    "Jahid Hasan",
    "Jalal Uddin",
    18,
    "187/3",
    "101",
    "B",
    5000,
    "2026-08-02",
    "late",
    "cash",
    "Dhaka City College",
    "HSC 2nd year",
    "Science",
    "Narsingdi",
    { leaves: "2026-10-31" },
  ),
  S(
    "Dipto Saha",
    "Pradip Saha",
    19,
    "187/3",
    "102",
    "A",
    4700,
    "2026-08-02",
    "good",
    "bkash",
    "Tejgaon College",
    "Honours 1st year",
    "Botany",
    "Manikganj",
  ),
  S(
    "Arif Billah",
    "Mohammad Ullah",
    21,
    "187/3",
    "102",
    "B",
    4700,
    "2026-08-03",
    "partial",
    "cash",
    "Tejgaon College",
    "Honours 1st year",
    "Zoology",
    "Lakshmipur",
  ),
  S(
    "Sajid Rahman",
    "Lutfor Rahman",
    22,
    "187/3",
    "103",
    "A",
    5200,
    "2026-08-04",
    "good",
    "bank",
    "Dhaka College",
    "Honours 3rd year",
    "Mathematics",
    "Pabna",
  ),
  S(
    "Rezwan Karim",
    "Fazlul Karim",
    23,
    "187/3",
    "103",
    "B",
    5200,
    "2026-08-05",
    "good",
    "bkash",
    "Dhaka College",
    "Honours 3rd year",
    "Statistics",
    "Bogura",
    { leaves: "2026-11-15" },
  ),
  S(
    "Tonoy Das",
    "Bimal Das",
    25,
    "187/3",
    "201",
    "A",
    5500,
    "2026-08-06",
    "over",
    "bkash",
    "Notre Dame College",
    "HSC 2nd year",
    "Science",
    "Faridpur",
  ),
  S(
    "Mihin Ahmed",
    "Saiful Ahmed",
    26,
    "187/3",
    "201",
    "B",
    5500,
    "2026-08-06",
    "good",
    "cash",
    "Notre Dame College",
    "HSC 2nd year",
    "Humanities",
    "Brahmanbaria",
  ),
  // Joined later
  S(
    "Ashraful Alam",
    "Nazrul Alam",
    27,
    "178",
    "204",
    "A",
    5000,
    "2026-09-08",
    "good",
    "cash",
    "Govt. Titumir College",
    "Honours 1st year",
    "Bangla",
    "Sirajganj",
  ),
  S(
    "Iftekhar Mahmud",
    "Shamsul Mahmud",
    29,
    "178",
    "204",
    "B",
    5000,
    "2026-09-15",
    "late",
    "bkash",
    "Govt. Titumir College",
    "Honours 1st year",
    "History",
    "Natore",
  ),
  S(
    "Gaffar Hossain",
    "Abdul Gaffar",
    30,
    "187/3",
    "202",
    "A",
    4900,
    "2026-09-20",
    "good",
    "cash",
    "Tejgaon College",
    "Degree 1st year",
    "BBS",
    "Jamalpur",
  ),
  S(
    "Sun Islam",
    "Shafiqul Islam",
    31,
    "187/3",
    "202",
    "B",
    4900,
    "2026-10-05",
    "partial",
    "bkash",
    "Tejgaon College",
    "Degree 1st year",
    "BSS",
    "Sherpur",
  ),
  S(
    "Akash Mondal",
    "Haripada Mondal",
    33,
    "187/3",
    "203",
    "A",
    5300,
    "2026-10-12",
    "good",
    "bkash",
    "Dhaka City College",
    "HSC 1st year",
    "Science",
    "Satkhira",
  ),
  S(
    "Apon Sarker",
    "Nirmal Sarker",
    34,
    "187/3",
    "101",
    "B",
    5000,
    "2026-11-03",
    "good",
    "cash",
    "Dhaka City College",
    "HSC 1st year",
    "Commerce",
    "Rajbari",
  ),
  S(
    "Tarek Aziz",
    "Abdul Aziz",
    35,
    "187/3",
    "103",
    "B",
    5200,
    "2026-11-18",
    "good",
    "bkash",
    "Dhaka College",
    "Honours 1st year",
    "Political Science",
    "Patuakhali",
  ),
  S(
    "Sadman Sakib",
    "Kawsar Ahmed",
    37,
    "187/3",
    "203",
    "B",
    5300,
    "2026-12-02",
    "good",
    "cash",
    "Notre Dame College",
    "HSC 1st year",
    "Science",
    "Moulvibazar",
  ),
];

const ACCOUNTS = [
  { key: "cash", name: "Cash in hand", method: "cash", details: "Office cash box" },
  { key: "mohi", name: "Mohiuddin bhai", method: "cash", details: "Manager, bazar money" },
  { key: "bkash", name: "bKash 01867-271100 (Nayan)", method: "bkash", details: "Personal, cash-out to office" },
  { key: "bank", name: "Dutch-Bangla Bank", method: "bank", details: "A/C 128.110.4471, Kawran Bazar" },
] as const;
type AccountKey = (typeof ACCOUNTS)[number]["key"];

/** Who shares the profit (the last one's share is whatever is left of 100%). */
const STAKEHOLDERS = [
  { name: "Nayan", percent: "33.34" },
  { name: "X", percent: "33.33" },
  { name: "Y", percent: "" },
] as const;
type StakeholderName = (typeof STAKEHOLDERS)[number]["name"];
/** The owner's month-end withdrawals, in turn (they were "owner took profit" before stakeholders existed). */
const MONTH_END_TAKERS: StakeholderName[] = ["Nayan", "X", "Y", "Nayan"];
/** Other money the stakeholders took or put back. */
const STAKEHOLDER_MOVES: {
  date: string;
  who: StakeholderName;
  kind: "stakeholder_withdraw" | "stakeholder_deposit";
  amount: number;
  acc: AccountKey;
  note: string;
}[] = [
  { date: "2026-08-31", who: "X", kind: "stakeholder_withdraw", amount: 15000, acc: "bkash", note: "August share" },
  { date: "2026-08-31", who: "Y", kind: "stakeholder_withdraw", amount: 15000, acc: "bkash", note: "August share" },
  { date: "2026-09-30", who: "Y", kind: "stakeholder_withdraw", amount: 10000, acc: "bkash", note: "" },
  { date: "2026-10-31", who: "X", kind: "stakeholder_withdraw", amount: 10000, acc: "cash", note: "" },
  { date: "2026-11-30", who: "X", kind: "stakeholder_withdraw", amount: 15000, acc: "bkash", note: "November share" },
  { date: "2026-11-30", who: "Y", kind: "stakeholder_withdraw", amount: 15000, acc: "cash", note: "November share" },
  {
    date: "2026-12-08",
    who: "Y",
    kind: "stakeholder_deposit",
    amount: 5000,
    acc: "cash",
    note: "Gave back extra taken",
  },
  { date: "2026-12-12", who: "Nayan", kind: "stakeholder_withdraw", amount: 10000, acc: "cash", note: "" },
];

// Profile details (home, school, HSC batch, university, Facebook, WhatsApp), the same on every run.
const UPAZILA: Record<string, string> = {
  Cumilla: "Debidwar",
  Noakhali: "Begumganj",
  Barishal: "Bakerganj",
  Chandpur: "Hajiganj",
  Sylhet: "Beanibazar",
  Mymensingh: "Trishal",
  Kishoreganj: "Bhairab",
  Tangail: "Mirzapur",
  Bhola: "Charfasson",
  Feni: "Chhagalnaiya",
  Rangpur: "Mithapukur",
  Dinajpur: "Birampur",
  Khulna: "Dumuria",
  Jashore: "Jhikargachha",
  Gopalganj: "Tungipara",
  Narsingdi: "Raipura",
  Manikganj: "Singair",
  Lakshmipur: "Ramganj",
  Pabna: "Ishwardi",
  Bogura: "Sherpur",
  Faridpur: "Bhanga",
  Brahmanbaria: "Sarail",
  Sirajganj: "Shahjadpur",
  Natore: "Singra",
  Jamalpur: "Sarishabari",
  Sherpur: "Nalitabari",
  Satkhira: "Kalaroa",
  Rajbari: "Pangsha",
  Patuakhali: "Kalapara",
  Moulvibazar: "Sreemangal",
};
const HSC_BATCH: Record<string, string> = {
  "HSC 1st year": "2028",
  "HSC 2nd year": "2027",
  "Honours 1st year": "2025",
  "Degree 1st year": "2025",
  "Honours 2nd year": "2024",
  "Honours 3rd year": "2023",
};
const SEVEN_COLLEGES = [
  "Dhaka College",
  "Eden Mohila College",
  "Govt. Titumir College",
  "Kabi Nazrul Govt. College",
  "Govt. Bangla College",
];

function demoDetails(s: Student) {
  const n = STUDENTS.indexOf(s);
  const honours = !s.classYear.startsWith("HSC");
  return {
    homeDistrict: s.district,
    upazila: UPAZILA[s.district] ?? "Sadar",
    school: n % 2 === 0 ? `${s.district} Zilla School` : `${s.district} Govt. High School`,
    hscBatch: HSC_BATCH[s.classYear] ?? null,
    university: honours ? (SEVEN_COLLEGES.includes(s.college) ? "University of Dhaka" : "National University") : null,
    facebookUrl: `https://facebook.com/${s.name.toLowerCase().replace(/[^a-z]+/g, ".")}.${100 + n}`,
    whatsapp: n % 3 === 2 ? null : s.phone,
  };
}

/** The demo's first expense names, as the heads of the hostel's cost sheets (owner, 15 Dec 2026). */
const DEMO_CATEGORY: Record<string, string> = {
  Bazar: "Market Expense",
  "House rent": "Building Rent",
  "Electricity bill": "Electricity",
  "Baburchi salary": "Staff Salary",
  Cleaning: "Staff Salary",
  Furniture: "Product Invest",
  Gas: "Others Expense",
  Internet: "Others Expense",
  "Water bill": "Others Expense",
  "Repair & maintenance": "Others Expense",
};

/** No Waste (owner, 15 Dec 2026): every old transfer counts as fully arrived and its waste row is removed. */
async function noWastePhase(sql: Sql, orgId: string) {
  const rows = await sql`select id, transfer_id, amount_paisa from finance_entries
    where org_id = ${orgId} and kind = 'transfer_waste' and voided_at is null and reverses_id is null`;
  for (const w of rows) {
    await sql`update finance_entries set amount_paisa = amount_paisa + ${w.amount_paisa}
      where org_id = ${orgId} and transfer_id = ${w.transfer_id} and kind in ('transfer_out', 'transfer_in')`;
    await sql`delete from finance_entries where id = ${w.id} and org_id = ${orgId}`;
  }
  console.log(`${rows.length} waste row(s) turned into full transfers.`);
}

/** Move the demo's saved expenses from the old category names to the cost-sheet heads. */
async function categoriesPhase(sql: Sql, orgId: string) {
  let moved = 0;
  for (const [from, to] of Object.entries(DEMO_CATEGORY)) {
    const [old] = await sql`select id from expense_categories where org_id = ${orgId} and lower(name) = lower(${from})`;
    if (!old) continue;
    await sql`insert into expense_categories (org_id, name) values (${orgId}, ${to}) on conflict do nothing`;
    const [target] =
      await sql`select id from expense_categories where org_id = ${orgId} and lower(name) = lower(${to})`;
    const r =
      await sql`update finance_entries set category_id = ${target.id} where org_id = ${orgId} and category_id = ${old.id}`;
    moved += r.count;
    await sql`delete from expense_categories where id = ${old.id} and org_id = ${orgId}`;
  }
  console.log(`${moved} demo expense(s) moved to the cost-sheet categories.`);
}

/** Fill the profile details of demo students admitted before these fields existed. */
async function detailsPhase(sql: Sql, orgId: string) {
  let n = 0;
  for (const s of STUDENTS) {
    const d = demoDetails(s);
    const r = await sql`
      update students st set
        home_district = ${d.homeDistrict}, upazila = ${d.upazila}, school = ${d.school}, hsc_batch = ${d.hscBatch},
        university = ${d.university}, facebook_url = ${d.facebookUrl}, whatsapp = ${d.whatsapp}, updated_at = now()
      from memberships m
      where m.id = st.membership_id and st.org_id = ${orgId} and m.org_id = ${orgId} and m.phone = ${s.phone}`;
    n += r.count;
  }
  console.log(`Profile details filled for ${n} demo student(s).`);
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------
async function main() {
  const { values } = parseArgs({
    options: {
      phase: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      yes: { type: "boolean" },
    },
  });

  const sql = postgres(process.env.DIRECT_URL ?? process.env.DATABASE_URL!, { prepare: false, max: 2 });
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const [org] = await sql`select id, name from organizations where slug = ${DEMO_SLUG}`;
  if (!org) throw new Error("Demo org not found");
  const orgId: string = org.id;

  try {
    if (values.phase === "wipe") {
      if (!values.yes) throw new Error("Add --yes to delete the demo hostel's data.");
      await wipe(sql, supabase, orgId);
    } else if (values.phase === "setup") {
      await setup(sql, orgId, org.name);
    } else if (values.phase === "run") {
      await run(sql, orgId, org.name, values.from ?? START, values.to ?? TODAY);
    } else if (values.phase === "stakeholders") {
      await stakeholdersPhase(sql, orgId, org.name);
    } else if (values.phase === "details") {
      await detailsPhase(sql, orgId);
    } else if (values.phase === "categories") {
      await categoriesPhase(sql, orgId);
    } else if (values.phase === "nowaste") {
      await noWastePhase(sql, orgId);
    } else if (values.phase === "summary") {
      await summary(sql, orgId);
      if (values.to) {
        const c = await context(sql, orgId, org.name);
        setClock(values.to, 23 * 60);
        const o = await c.finance.getFinanceOverview(c.admin, values.to.slice(0, 7));
        const tk = (p: number) => (p / 100).toFixed(2);
        console.log(
          "wallets",
          o.wallets.map((w) => `${w.name}: ${tk(w.closingPaisa)}`),
        );
        console.log(
          "accounts",
          o.accounts.map((a) => `${a.fund}: ${tk(a.closingPaisa)} (profit ${tk(a.profitPaisa)})`),
        );
        console.log(
          "waste",
          tk(o.totals.wastePaisa),
          "check",
          o.totals.accountsPaisa === o.totals.inHandPaisa + o.totals.wastePaisa + o.totals.stakeholdersPaisa,
        );
      }
    } else {
      throw new Error("--phase wipe | setup | run | stakeholders | details | categories | nowaste | summary");
    }
  } finally {
    await sql.end();
  }
}

type Sql = ReturnType<typeof postgres>;

async function wipe(sql: Sql, supabase: SupabaseClient, orgId: string) {
  const students = await sql`select user_id from memberships where org_id = ${orgId} and role = 'student'`;
  await sql.begin(async (tx) => {
    const del = (q: string) => tx.unsafe(q, [orgId]);
    await del(`delete from audit_logs where org_id = $1`);
    await del(`delete from finance_entries where org_id = $1 and reverses_id is not null`);
    await del(`delete from finance_entries where org_id = $1`);
    await del(`delete from stakeholders where org_id = $1`);
    await del(`delete from payments where org_id = $1`);
    await del(`delete from refunds where org_id = $1`);
    await del(`delete from ledger_entries where org_id = $1`);
    await del(`delete from token_lines where org_id = $1`);
    await del(`delete from tokens where org_id = $1`);
    await del(`delete from meal_settlements where org_id = $1`);
    await del(`delete from meal_offs where org_id = $1`);
    await del(`delete from meal_preferences where org_id = $1`);
    await del(`delete from meal_holidays where org_id = $1`);
    await del(`delete from seat_assignments where org_id = $1`);
    await del(`delete from students where org_id = $1`);
    await del(`delete from membership_buildings where org_id = $1`);
    await del(`delete from memberships where org_id = $1 and role = 'student'`);
    await del(`delete from batches where org_id = $1`);
    await del(`delete from seats where org_id = $1`);
    await del(`delete from rooms where org_id = $1`);
    await del(`delete from buildings where org_id = $1`);
    await del(`delete from payment_accounts where org_id = $1`);
    await del(`delete from expense_categories where org_id = $1`);
    await del(`delete from billing_rates where org_id = $1`);
    await del(`delete from billing_periods where org_id = $1`);
    await del(`delete from org_counters where org_id = $1`);
  });
  let removed = 0;
  for (const s of students) {
    if (!s.user_id) continue;
    const { error } = await supabase.auth.admin.deleteUser(s.user_id);
    if (!error) removed++;
  }
  console.log(`Demo hostel emptied. ${removed} student logins removed.`);
}

async function actors(sql: Sql, orgId: string, orgName: string) {
  const rows =
    await sql`select id, user_id, role, full_name, phone from memberships where org_id = ${orgId} and role in ('admin','cashier') and is_active`;
  const mk = (r: (typeof rows)[number]) => ({
    userId: r.user_id,
    membershipId: r.id,
    orgId,
    orgName,
    role: r.role,
    fullName: r.full_name,
    phone: r.phone,
    mustChangePassword: false,
  });
  const admin = rows.find((r) => r.role === "admin");
  const cashier = rows.find((r) => r.role === "cashier");
  if (!admin || !cashier) throw new Error("Demo admin or cashier missing");
  return { admin: mk(admin), cashier: mk(cashier) };
}

/** Back-date created_at of everything an event wrote (the app stamps rows with the real time). */
async function stamp(sql: Sql, orgId: string, since: Date, at: Date) {
  await sql`
    with
      a as (update audit_logs set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1),
      b as (update ledger_entries set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1),
      c as (update payments set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1),
      d as (update finance_entries set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1),
      e as (update tokens set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1),
      f as (update students set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1),
      g as (update refunds set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1),
      h as (update meal_settlements set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1),
      i as (update memberships set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1),
      j as (update seat_assignments set created_at = ${at} where org_id = ${orgId} and created_at >= ${since} returning 1)
    select (select count(*) from a) + (select count(*) from b) as n`;
}

async function setup(sql: Sql, orgId: string, orgName: string) {
  const { admin, cashier } = await actors(sql, orgId, orgName);
  const { createPaymentAccount } = await import("@/server/services/payments");
  const { saveRates } = await import("@/server/services/rates");
  const { createBuilding, bulkCreateRooms, setCashierBuildings } = await import("@/server/services/buildings");
  const { ratesSchema } = await import("@/lib/validation/rates");
  const { createBuildingSchema, bulkRoomsSchema } = await import("@/lib/validation/buildings");
  const { paymentAccountSchema } = await import("@/lib/validation/payments");

  setClock("2026-07-28", 11 * 60);
  const since = new RealDate(RealDate.now() - 5000);
  for (const a of ACCOUNTS) await createPaymentAccount(admin, paymentAccountSchema.parse(a));

  setClock("2026-07-29", 12 * 60);
  // July rates apply from August on (rates are made for the month before the first admissions).
  await saveRates(
    admin,
    ratesSchema.parse({
      period: "2026-08",
      breakfastRate: "25",
      lunchRate: "55",
      dinnerRate: "50",
      mealDeposit: "3500",
      baburchi: "0",
      serviceCharge: "1500",
      advanceMonths: "1",
      midMonthRule: "prorata",
      notes: "Rates for the new session",
    }),
  );

  const b178 = await createBuilding(
    admin,
    createBuildingSchema.parse({
      code: "178",
      name: "Rangdhanu 178",
      address: "178 Green Road, Kawran Bazar, Dhaka 1215",
      landlordName: "Md. Abdul Matin",
      landlordPhone: "01711458230",
      landlordRent: "55000",
    }),
  );
  const b187 = await createBuilding(
    admin,
    createBuildingSchema.parse({
      code: "187/3",
      name: "Rangdhanu 187/3",
      address: "187/3 West Panthapath, Dhaka 1215",
      landlordName: "Mrs. Rokeya Begum",
      landlordPhone: "01819662014",
      landlordRent: "38000",
    }),
  );
  for (const [b, from, to, rent] of [
    [b178, "101", "104", "5500"],
    [b178, "201", "204", "5200"],
    [b187, "101", "103", "5000"],
    [b187, "201", "203", "5300"],
  ] as const)
    await bulkCreateRooms(admin, bulkRoomsSchema.parse({ buildingId: b, from, to, seats: "A,B", defaultRent: rent }));
  await setCashierBuildings(admin, { membershipId: cashier.membershipId, buildingIds: [b178, b187] });
  await saveDemoStakeholders(admin);
  await stamp(sql, orgId, since, new RealDate(nowMs));
  console.log("Setup done: 4 money accounts, rates, 2 buildings, 28 seats, 3 stakeholders.");
}

async function saveDemoStakeholders(admin: Awaited<ReturnType<typeof actors>>["admin"]) {
  const { saveStakeholders } = await import("@/server/services/stakeholders");
  const { stakeholdersSchema } = await import("@/lib/validation/stakeholders");
  await saveStakeholders(
    admin,
    stakeholdersSchema.parse({ rows: JSON.stringify(STAKEHOLDERS.map((s) => ({ id: null, ...s }))) }),
  );
}

async function stakeholderMove(c: Ctx, m: (typeof STAKEHOLDER_MOVES)[number]) {
  const [who] = await c.sql`select id from stakeholders where org_id = ${c.orgId} and name = ${m.who}`;
  await c.stakeholders.createStakeholderEntry(
    c.admin,
    c.v.stakeholders.stakeholderEntrySchema.parse({
      requestId: randomUUID(),
      kind: m.kind,
      stakeholderId: who.id,
      accountId: c.accountId(m.acc),
      amount: String(m.amount),
      entryDate: m.date,
      note: m.note,
    }),
  );
}

/**
 * For a demo built before stakeholders existed: add the three stakeholders, turn the old owner money into
 * stakeholder money (same vouchers, dates and cash boxes) and add the other stakeholder moves. Safe to re-run.
 */
async function stakeholdersPhase(sql: Sql, orgId: string, orgName: string) {
  const c = await context(sql, orgId, orgName);
  const [{ n }] = await sql`select count(*)::int as n from stakeholders where org_id = ${orgId}`;
  if (n === 0) {
    setClock("2026-07-30", 12 * 60);
    const since = new RealDate(RealDate.now() - 5000);
    await saveDemoStakeholders(c.admin);
    await stamp(sql, orgId, since, new RealDate(nowMs));
  }
  const people = await sql`select id, name from stakeholders where org_id = ${orgId}`;
  const idOf = (name: string) => people.find((p) => p.name === name)!.id as string;

  const owners =
    await sql`select id, kind from finance_entries where org_id = ${orgId} and kind in ('owner_withdraw', 'owner_deposit') and reverses_id is null order by entry_date, voucher_no`;
  let turn = 0;
  for (const o of owners) {
    const deposit = o.kind === "owner_deposit";
    const name = deposit ? "Nayan" : MONTH_END_TAKERS[turn++ % MONTH_END_TAKERS.length];
    const kind = deposit ? "stakeholder_deposit" : "stakeholder_withdraw";
    const title = deposit ? `${name} put money in` : `${name} took money`;
    await sql`update finance_entries set kind = ${kind}, fund = null, stakeholder_id = ${idOf(name)}, title = ${title} where id = ${o.id}`;
    await sql`update audit_logs set action = ${`finance.${kind}`}, after = coalesce(after, '{}'::jsonb) || ${sql.json({ stakeholder: name, title })} where org_id = ${orgId} and entity_id = ${o.id}`;
  }

  // The moves are added once: the last one already being there means they all are.
  const lastMove = STAKEHOLDER_MOVES[STAKEHOLDER_MOVES.length - 1];
  const [{ done }] =
    await sql`select count(*)::int as done from finance_entries where org_id = ${orgId} and kind = ${lastMove.kind} and entry_date = ${lastMove.date} and amount_paisa = ${lastMove.amount * 100}`;
  if (done === 0) {
    for (const mv of STAKEHOLDER_MOVES) {
      setClock(mv.date, 20 * 60);
      const since = new RealDate(RealDate.now() - 5000);
      await stakeholderMove(c, mv);
      await stamp(sql, orgId, since, new RealDate(nowMs));
    }
  }
  console.log(`Stakeholders: ${people.length}; owner entries turned into stakeholder money: ${owners.length}.`);
}

// ---------------------------------------------------------------------------
// Events of the five months
// ---------------------------------------------------------------------------
type Ctx = Awaited<ReturnType<typeof context>>;
type Ev = { date: string; minutes: number; label: string; run: (c: Ctx) => Promise<void> };

async function context(sql: Sql, orgId: string, orgName: string) {
  const a = await actors(sql, orgId, orgName);
  const accounts = await sql`select id, name from payment_accounts where org_id = ${orgId}`;
  const accountId = (k: AccountKey) => accounts.find((x) => x.name === ACCOUNTS.find((y) => y.key === k)!.name)!.id;
  return {
    sql,
    orgId,
    ...a,
    accountId,
    payments: await import("@/server/services/payments"),
    students: await import("@/server/services/students"),
    engine: await import("@/server/services/token-engine"),
    tokens: await import("@/server/services/tokens"),
    finance: await import("@/server/services/finance"),
    meals: await import("@/server/services/meals"),
    leave: await import("@/server/services/leave"),
    rates: await import("@/server/services/rates"),
    stakeholders: await import("@/server/services/stakeholders"),
    v: {
      students: await import("@/lib/validation/students"),
      payments: await import("@/lib/validation/payments"),
      finance: await import("@/lib/validation/finance"),
      meals: await import("@/lib/validation/meals"),
      leave: await import("@/lib/validation/leave"),
      rates: await import("@/lib/validation/rates"),
      stakeholders: await import("@/lib/validation/stakeholders"),
    },
  };
}

async function studentId(c: Ctx, phone: string): Promise<string | null> {
  const [r] =
    await c.sql`select s.id from students s join memberships m on m.id = s.membership_id where s.org_id = ${c.orgId} and m.phone = ${phone}`;
  return r?.id ?? null;
}

/** What the student still owes on their newest token. */
async function remaining(c: Ctx, sid: string): Promise<number> {
  const list = await c.tokens.listStudentTokens(c.admin, sid);
  return list[0]?.remainingPaisa ?? 0;
}

/** bKash transaction ids must be unique, also across runs: taken from a fresh random UUID. */
const trx = () => randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();

function accountFor(s: Student, date: string): AccountKey {
  if (s.method === "bkash") return "bkash";
  if (s.method === "bank") return "bank";
  return Number(date.slice(8)) % 5 === 0 ? "mohi" : "cash";
}

async function pay(c: Ctx, s: Student, date: string, amountPaisa: number, note?: string) {
  const sid = await studentId(c, s.phone);
  if (!sid || amountPaisa <= 0) return null;
  const acc = accountFor(s, date);
  const actor = acc === "cash" || acc === "mohi" ? c.cashier : c.admin;
  const input = c.v.payments.paymentSchema.parse({
    requestId: randomUUID(),
    studentId: sid,
    amount: (amountPaisa / 100).toFixed(2),
    accountId: c.accountId(acc),
    trxId: acc === "bkash" ? trx() : acc === "bank" ? `DBBL${trx().slice(0, 6)}` : "",
    paidDate: date,
    note: note ?? "",
  });
  return c.payments.recordPayment(actor, input);
}

const round100 = (p: number) => Math.round(p / 10000) * 10000;

function buildEvents(): Ev[] {
  const ev: Ev[] = [];
  const add = (date: string, minutes: number, label: string, run: Ev["run"]) => ev.push({ date, minutes, label, run });

  // A stakeholder's starting money for the bazar.
  add("2026-08-01", 9 * 60, "stakeholder puts in bazar money", async (c) => {
    await stakeholderMove(c, {
      date: "2026-08-01",
      who: "Nayan",
      kind: "stakeholder_deposit",
      amount: 30000,
      acc: "mohi",
      note: "Gave cash to Mohiuddin bhai for the first weeks",
    });
  });
  for (const mv of STAKEHOLDER_MOVES) add(mv.date, 20 * 60, `stakeholder ${mv.who}`, (c) => stakeholderMove(c, mv));

  // Admissions, and the first payment at admission (most pay everything the same day).
  for (const s of STUDENTS) {
    add(s.admitted, 10 * 60 + between(0, 300), `admit ${s.name}`, async (c) => {
      const seat = await c.sql`
        select se.id from seats se join rooms r on r.id = se.room_id join buildings b on b.id = se.building_id
        where se.org_id = ${c.orgId} and b.code = ${s.building} and r.number = ${s.room} and se.label = ${s.seat}`;
      const input = c.v.students.admissionSchema.parse({
        fullName: s.name,
        fatherName: s.father,
        phone: s.phone,
        guardianPhone: `018${String(between(10000000, 99999999))}`,
        permanentAddress: `${s.district}`,
        college: s.college,
        classYear: s.classYear,
        group: s.group,
        roll: String(between(100000, 999999)),
        ...Object.fromEntries(Object.entries(demoDetails(s)).filter(([, v]) => v !== null)),
        seatId: seat[0].id,
        rent: String(s.rent),
        admissionDate: s.admitted,
      });
      // Safe to run again: an admitted student is not admitted twice, and pays at admission only once.
      if (!(await studentId(c, s.phone))) await c.students.admitStudent(c.admin, input, null);
      await c.sql`update memberships set must_change_password = false where org_id = ${c.orgId} and phone = ${s.phone}`;
      const sid = (await studentId(c, s.phone))!;
      const [paid] = await c.sql`select count(*)::int n from payments where student_id = ${sid}`;
      if (paid.n > 0) return;
      const due = await remaining(c, sid);
      const share = s.profile === "chronic" ? 0.7 : s.profile === "partial" ? 0.85 : 1;
      await pay(
        c,
        s,
        s.admitted,
        s.profile === "over" ? Math.ceil(due / 100000) * 100000 : round100(due * share),
        "At admission",
      );
    });
  }

  // Month-end runs on the 1st (tokens of the new month, meal settlement of the old one).
  for (const p of PERIODS.slice(1)) {
    add(day(p, 1), 5, `month-end ${p}`, async (c) => {
      const r = await c.engine.runTokenRun(c.orgId, p, null, day(p, 1));
      console.log(`  tokens ${p}: ${r.tokensMade}`);
    });
  }

  // Rates change in November (bazar prices went up).
  add("2026-10-28", 15 * 60, "new meal rates from November", async (c) => {
    await c.rates.saveRates(
      c.admin,
      c.v.rates.ratesSchema.parse({
        period: "2026-11",
        breakfastRate: "25",
        lunchRate: "60",
        dinnerRate: "55",
        mealDeposit: "3800",
        baburchi: "0",
        serviceCharge: "1500",
        advanceMonths: "1",
        midMonthRule: "prorata",
        notes: "Bazar prices went up (rice, oil, vegetables)",
      }),
    );
  });

  // Monthly payments of each student on their monthly token.
  for (const p of PERIODS.slice(1)) {
    for (const s of STUDENTS) {
      if (s.admitted >= day(p, 1)) continue;
      if (s.leaves && s.leaves < day(p, 1)) continue;
      const plan: { d: number; share: number | "over" | "half" }[] =
        s.profile === "good"
          ? [{ d: between(1, 7), share: 1 }]
          : s.profile === "late"
            ? [{ d: between(11, 19), share: 1 }]
            : s.profile === "over"
              ? [{ d: between(2, 6), share: "over" }]
              : s.profile === "partial"
                ? [
                    { d: between(4, 8), share: 0.6 },
                    { d: between(20, 26), share: "half" },
                  ]
                : p === "2026-09" || p === "2026-12"
                  ? []
                  : [{ d: between(9, 16), share: p === "2026-10" ? 0.5 : 1 }];
      for (const { d, share } of plan) {
        const date = day(p, d);
        if (date >= TODAY) continue;
        add(date, 11 * 60 + between(0, 480), `pay ${s.name} ${p}`, async (c) => {
          const sid = await studentId(c, s.phone);
          if (!sid) return;
          const due = await remaining(c, sid);
          if (due <= 0) return;
          const amount =
            share === "over"
              ? Math.ceil(due / 100000) * 100000
              : share === "half"
                ? round100(due * 0.5)
                : share === 1
                  ? due
                  : round100(due * share);
          await pay(c, s, date, amount);
        });
      }
    }
  }

  // A cashier typed a wrong amount, cancelled it and typed it again.
  add("2026-10-06", 17 * 60, "wrong payment voided", async (c) => {
    const s = STUDENTS.find((x) => x.name === "Mehedi Hasan")!;
    const sid = (await studentId(c, s.phone))!;
    const due = await remaining(c, sid);
    if (due <= 0) return;
    const wrong = await pay(c, s, "2026-10-06", due + 100000, "");
    if (!wrong) return;
    await c.payments.voidPayment(c.admin, { paymentId: wrong.paymentId, reason: "Typed 1,000 taka too much" });
    await pay(c, s, "2026-10-06", due, "Typed again");
  });

  // Students who leave: the advance pays their last dues, the rest is given back in cash.
  for (const s of STUDENTS.filter((x) => x.leaves)) {
    add(s.leaves!, 18 * 60, `leave ${s.name}`, async (c) => {
      const sid = (await studentId(c, s.phone))!;
      await c.leave.confirmLeave(
        c.admin,
        c.v.leave.leaveSchema.parse({ studentId: sid, lastDay: s.leaves, refundAccountId: c.accountId("cash") }),
      );
    });
  }

  // Durga Puja: kitchen closed for lunch and dinner.
  add("2026-10-15", 13 * 60, "puja holiday", async (c) => {
    await c.meals.addHolidays(
      c.admin,
      c.v.meals.holidaySchema.parse({
        from: "2026-10-20",
        to: "2026-10-21",
        slots: ["lunch", "dinner"],
        note: "Durga Puja: kitchen closed",
      }),
    );
  });

  // Expenses, owner money and transfers.
  const expense = (
    date: string,
    fund: "rent" | "meal" | "service",
    category: string,
    title: string,
    amount: number,
    acc: AccountKey,
    note = "",
  ) =>
    add(date, 12 * 60 + between(0, 360), `expense ${title}`, async (c) => {
      await c.finance.createFinanceEntry(
        c.admin,
        c.v.finance.financeEntrySchema.parse({
          requestId: randomUUID(),
          kind: "expense",
          fund,
          title,
          category: DEMO_CATEGORY[category] ?? category,
          amount: String(amount),
          accountId: c.accountId(acc),
          entryDate: date,
          note,
        }),
      );
    });
  const transfer = (
    date: string,
    from: AccountKey,
    to: AccountKey,
    sent: number,
    // The demo's old "received" and charge text are kept in the calls; the whole amount arrives now.
    _received: number,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _what = "",
    note = "",
  ) =>
    add(date, 16 * 60 + between(0, 120), `transfer ${from}->${to}`, async (c) => {
      await c.finance.createTransfer(
        c.admin,
        c.v.finance.transferSchema.parse({
          requestId: randomUUID(),
          fromAccountId: c.accountId(from),
          toAccountId: c.accountId(to),
          // The whole amount arrives (no Waste since 15 Dec 2026).
          amount: String(sent),
          entryDate: date,
          note,
        }),
      );
    });
  let turn = 0;
  const ownerOut = (date: string, amount: number) => {
    const who = MONTH_END_TAKERS[turn++ % MONTH_END_TAKERS.length];
    add(date, 19 * 60, `${who} takes their share`, (c) =>
      stakeholderMove(c, { date, who, kind: "stakeholder_withdraw", amount, acc: "bank", note: "" }),
    );
  };

  const bazarPlaces = ["Karwan Bazar", "Karwan Bazar", "Hatirpool Bazar", "Karwan Bazar (wholesale)"];
  for (const p of PERIODS) {
    const last = p === "2026-12" ? 13 : lastDayOf(p);
    const inMonth = (d: number) => d <= last;
    // Rent account: landlords, utilities, the owner's share.
    if (inMonth(6)) expense(day(p, 6), "rent", "House rent", `House rent 178 · ${p}`, 55000, "bank", "Md. Abdul Matin");
    if (inMonth(7))
      expense(day(p, 7), "rent", "House rent", `House rent 187/3 · ${p}`, 38000, "bank", "Mrs. Rokeya Begum");
    if (inMonth(12)) expense(day(p, 12), "rent", "Electricity bill", "DESCO bill 178", between(58, 72) * 100, "bkash");
    if (inMonth(12))
      expense(day(p, 12), "rent", "Electricity bill", "DESCO bill 187/3", between(40, 52) * 100, "bkash");
    if (inMonth(13)) expense(day(p, 13), "rent", "Water bill", "WASA bill (both buildings)", 1600, "bkash");
    if (p !== "2026-12") ownerOut(day(p, lastDayOf(p) - 1), p === "2026-08" ? 30000 : 15000);
    // Meal account: bazar twice a week, cook, gas.
    for (const d of p === "2026-08" ? [2, 5, 9, 12, 16, 19, 23, 26, 30] : [3, 7, 11, 15, 19, 23, 27]) {
      if (!inMonth(d)) continue;
      expense(
        day(p, d),
        "meal",
        "Bazar",
        `Bazar · ${pick(bazarPlaces)}`,
        between(p === "2026-08" ? 50 : 70, p === "2026-08" ? 70 : 86) * 100,
        "mohi",
      );
    }
    if (inMonth(lastDayOf(p)) || p === "2026-12") {
      // The cook is paid at the end of each month.
      if (p !== "2026-12")
        expense(
          day(p, lastDayOf(p)),
          "meal",
          "Baburchi salary",
          `Baburchi salary · ${p}`,
          12000,
          "cash",
          "Rahima khala",
        );
    }
    if (inMonth(8)) expense(day(p, 8), "meal", "Gas", "Gas cylinder ×2 (Bashundhara 12 kg)", 2900, "mohi");
    if (inMonth(22)) expense(day(p, 22), "meal", "Gas", "Gas cylinder ×2 (Bashundhara 12 kg)", 2900, "mohi");
    // Service account.
    if (inMonth(10)) expense(day(p, 10), "service", "Internet", "Wi-Fi (Link3, 40 Mbps)", 1500, "bkash");
    if (p !== "2026-12" || inMonth(lastDayOf(p)))
      expense(
        day(p, Math.min(28, last)),
        p >= "2026-11" ? "rent" : "service",
        "Cleaning",
        "Cleaner salary (both buildings)",
        4000,
        "cash",
      );
    // Money moved between cash boxes.
    const early = p < "2026-11";
    if (inMonth(3))
      transfer(day(p, 3), "cash", "mohi", early ? 20000 : 25000, early ? 20000 : 25000, "", "Bazar money for the week");
    const toMohi17 = p < "2026-10" || p >= "2026-11";
    if (inMonth(17))
      transfer(day(p, 17), "cash", toMohi17 ? "mohi" : "bank", 25000, 25000, "", toMohi17 ? "Bazar money" : "Deposit");
    if (p >= "2026-11" && inMonth(14))
      transfer(day(p, 14), "bkash", "bank", 40000, 40000, "", "bKash to bank (free transfer)");
    if (inMonth(26))
      transfer(
        day(p, 26),
        "cash",
        p < "2026-10" ? "mohi" : "bank",
        15000,
        15000,
        "",
        p < "2026-10" ? "Bazar money" : "Deposit",
      );
    if (inMonth(5))
      transfer(
        day(p, 5),
        "cash",
        "bank",
        p === "2026-08" ? 60000 : early ? 30000 : 40000,
        p === "2026-08" ? 60000 : early ? 30000 : 40000,
        "",
        "Deposit at Kawran Bazar branch",
      );
    if (inMonth(20))
      transfer(
        day(p, 20),
        "cash",
        "bank",
        p === "2026-08" ? 35000 : 25000,
        p === "2026-08" ? 35000 : 25000,
        "",
        "Deposit",
      );
    for (const d of [9, 24]) {
      if (!inMonth(d)) continue;
      const sent = p === "2026-08" ? between(15, 30) * 1000 : between(30, 42) * 1000;
      transfer(
        day(p, d),
        "bkash",
        "cash",
        sent,
        sent - Math.round(sent * 0.0185),
        "bKash cash-out charge",
        "Cashed out at agent",
      );
    }
  }
  expense("2026-09-17", "service", "Repair & maintenance", "Ceiling fan repair, room 202 (178)", 1200, "cash");
  expense("2026-10-09", "service", "Repair & maintenance", "Water motor repair (187/3)", 3500, "cash");
  expense("2026-11-21", "service", "Repair & maintenance", "Bathroom tap and pipe (178)", 1800, "mohi");
  expense("2026-08-02", "service", "Furniture", "Study tables ×4", 9600, "cash", "Admission month setup");

  // Anan's October payment failed once in the first build (a repeated bank reference): paid again here.
  add("2026-10-02", 20 * 60, "pay Anan Chowdhury 2026-10 (again)", async (c) => {
    const s = STUDENTS.find((x) => x.name === "Anan Chowdhury")!;
    const sid = await studentId(c, s.phone);
    if (!sid) return;
    const due = await remaining(c, sid);
    if (due > 0) await pay(c, s, "2026-10-02", due);
  });

  return ev.sort((a, b) => a.date.localeCompare(b.date) || a.minutes - b.minutes);
}

/** Students' meals turned off: trips home, and some who skip breakfast. Written directly (no money in them). */
async function writeMealOffs(c: Ctx, from: string, to: string) {
  const rows: { org_id: string; student_id: string; building_id: string; date: string; slot: string }[] = [];
  const r = rng(Number(from.replace(/-/g, "")));
  for (const s of STUDENTS) {
    const [st] =
      await c.sql`select s.id, s.building_id from students s join memberships m on m.id = s.membership_id where s.org_id = ${c.orgId} and m.phone = ${s.phone}`;
    if (!st) continue;
    const trips: string[] = [];
    for (let t = 0; t < s.homeTrips; t++) {
      const start = addDays(from, Math.floor(r() * 26));
      const len = 2 + Math.floor(r() * 3);
      for (let i = 0; i < len; i++) trips.push(addDays(start, i));
    }
    for (let d = from; d <= to; d = addDays(d, 1)) {
      if (d < s.admitted || (s.leaves && d > s.leaves)) continue;
      const slots = trips.includes(d)
        ? ["breakfast", "lunch", "dinner"]
        : [
            ...(s.skipsBreakfast && r() < 0.6 ? ["breakfast"] : []),
            ...(r() < 0.04 ? ["lunch"] : []),
            ...(r() < 0.03 ? ["dinner"] : []),
          ];
      for (const slot of slots)
        rows.push({ org_id: c.orgId, student_id: st.id, building_id: st.building_id, date: d, slot });
    }
  }
  for (let i = 0; i < rows.length; i += 500) {
    await c.sql`insert into meal_offs ${c.sql(rows.slice(i, i + 500))} on conflict do nothing`;
  }
  console.log(`  meal offs ${from} → ${to}: ${rows.length}`);
}

async function run(sql: Sql, orgId: string, orgName: string, from: string, to: string) {
  const c = await context(sql, orgId, orgName);
  const events = buildEvents().filter((e) => e.date >= from && e.date <= to);
  console.log(`${events.length} events ${from} → ${to}`);
  for (const e of events) {
    setClock(e.date, e.minutes);
    const [{ t }] = await sql`select now() as t`;
    try {
      const t0 = RealDate.now();
      await e.run(c);
      const t1 = RealDate.now();
      await stamp(sql, orgId, t, new RealDate(nowMs));
      if (process.env.DEMO_TIMING)
        console.log(`${e.date} ${e.label}: run ${t1 - t0} ms, stamp ${RealDate.now() - t1} ms`);
      else process.stdout.write(".");
    } catch (err) {
      console.log(`\n✗ ${e.date} ${e.label}: ${err instanceof Error ? err.message : err}`);
    }
    // Write the month's meal offs right after the students of the month exist (on the last admission day of August,
    // and right after each month-end run otherwise).
    if (e.label.startsWith("month-end") || e.label === "admit Mihin Ahmed") {
      const m = e.date.slice(0, 7);
      const end = m === "2026-12" ? "2026-12-31" : day(m, lastDayOf(m));
      await writeMealOffs(c, m === "2026-08" ? "2026-08-01" : day(m, 1), end);
    }
    if (e.label.startsWith("admit ") && e.date > "2026-08-06") {
      // A late joiner's meal offs for the rest of their first month.
      const m = e.date.slice(0, 7);
      const s = STUDENTS.find((x) => `admit ${x.name}` === e.label)!;
      await writeMealOffsFor(c, s, e.date, day(m, lastDayOf(m)));
    }
  }
  console.log("\nDone.");
}

async function writeMealOffsFor(c: Ctx, s: Student, from: string, to: string) {
  const [st] =
    await c.sql`select s.id, s.building_id from students s join memberships m on m.id = s.membership_id where s.org_id = ${c.orgId} and m.phone = ${s.phone}`;
  if (!st) return;
  const r = rng(Number(from.replace(/-/g, "")) + Number(s.phone.slice(-3)));
  const rows = [];
  for (let d = from; d <= to; d = addDays(d, 1))
    for (const slot of [...(s.skipsBreakfast && r() < 0.6 ? ["breakfast"] : []), ...(r() < 0.04 ? ["dinner"] : [])])
      rows.push({ org_id: c.orgId, student_id: st.id, building_id: st.building_id, date: d, slot });
  if (rows.length) await c.sql`insert into meal_offs ${c.sql(rows)} on conflict do nothing`;
}

async function summary(sql: Sql, orgId: string) {
  const q = async (label: string, query: Promise<unknown>) => console.log(label, await query);
  await q(
    "students",
    sql`select count(*)::int n, count(*) filter (where status = 'active')::int active from students where org_id = ${orgId}`,
  );
  await q(
    "tokens",
    sql`select period, count(*)::int n from tokens where org_id = ${orgId} group by period order by period`,
  );
  await q(
    "payments",
    sql`select to_char(paid_date,'YYYY-MM') m, count(*)::int n, sum(amount_paisa)/100 taka from payments where org_id = ${orgId} and voided_at is null group by 1 order by 1`,
  );
  await q(
    "entries",
    sql`select kind, count(*)::int n, sum(amount_paisa)/100 taka from finance_entries where org_id = ${orgId} group by kind`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack : err);
  process.exit(1);
});
