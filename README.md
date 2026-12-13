# Rangdhanu Hostel — Management & Accounting

Next.js (App Router) + TypeScript · Supabase (Postgres, Auth) · Drizzle ORM · Tailwind + shadcn-style UI · Vitest

## First-time setup (Windows / macOS / Linux)

1. `npm install`
2. Create `.env.local` from `.env.example` and fill in the Supabase values.
3. `npm run db:migrate` — creates the tables in Supabase.
4. `npm run db:seed -- --name "Your Name" --phone 01XXXXXXXXX --password "at-least-8-chars"` — creates the organization and the first admin.
5. `npm run dev` → open http://localhost:3000 and log in with that phone number and password.

## Scripts

| Command                                           | What it does                                                                      |
| ------------------------------------------------- | --------------------------------------------------------------------------------- |
| `npm run dev`                                     | Development server                                                                |
| `npm run build` / `npm start`                     | Production build / run                                                            |
| `npm run lint` · `npm run typecheck` · `npm test` | Checks — run all three before every commit                                        |
| `npm run format`                                  | Format all code with Prettier (120 columns, Tailwind class order)                 |
| `npm run db:generate`                             | After changing `src/server/db/schema/*`, create a new SQL migration in `drizzle/` |
| `npm run db:migrate`                              | Apply pending migrations to the database in `.env.local`                          |
| `npm run db:studio`                               | Browse the database                                                               |
| `npm run db:seed -- …`                            | Create the organization and first admin (safe to re-run)                          |

## Folder structure

```
src/
├─ app/                 Pages and server actions ("the door")
│   ├─ login/           Phone + password login
│   ├─ admin/           Admin area (layout checks role = admin)
│   ├─ cashier/         Cashier area
│   └─ student/         Student area
├─ components/
│   ├─ ui/              Buttons, inputs, cards, tables
│   └─ layout/          App shell and navigation (nav.ts lists every module)
├─ lib/                 Pure helpers usable anywhere: money, dates, phone, zod schemas
├─ server/              Never sent to the browser
│   ├─ auth/            getSessionUser, requireRole, assertRole
│   ├─ db/              Drizzle client and schema
│   ├─ services/        Business operations (validation → permission → transaction → audit)
│   ├─ supabase/        Supabase clients (session client, admin client)
│   ├─ audit.ts         writeAudit()
│   ├─ env.ts           Validated environment variables
│   └─ errors.ts        AppError, ActionState
└─ proxy.ts             Refreshes the login session, protects /admin /cashier /student
scripts/seed.ts         First organization + admin
src/server/domain/      Pure business rules (no database) with unit tests
src/components/students Student screens shared by the admin and cashier areas
drizzle/                SQL migrations (commit these)
```

## Rules for every change

1. **Money is integer paisa.** ৳8,000 = `800000`, ৳27.50 = `2750`. Use `parseTaka` / `formatTaka` from `src/lib/money.ts`. Never use floats for money.
2. **All money logic and all writes run on the server** (`src/server/services`). Client components only display and submit forms.
3. **Every table has `org_id`**, and every query filters by the logged-in user's `orgId`. The product will be sold to other hostels later.
4. **Every business table has RLS enabled with no policies** (`.enableRLS()` in the schema). The browser can never read or write tables directly; the server connects with the database URL.
5. **Server actions follow one pattern:** `requireRole` → Zod `safeParse` → service function → `revalidatePath`. Services call `assertRole`, run changes in `db().transaction`, and call `writeAudit` in the same transaction.
6. **Nothing that involves money is deleted or edited in place later:** payments are voided with a reverse entry; closed months are locked and corrected with adjustments.
7. **Dates:** calendar dates are `YYYY-MM-DD` strings in Asia/Dhaka, billing months are `YYYY-MM` (`src/lib/dates.ts`). Timestamps are stored in UTC.
8. Files under `src/server/` that touch the database or secrets start with `import "server-only"`.

## Tokens and payments

A token is the student's bill for one month **and** the place where their payments are recorded.

- **One token per student per month**, ID `YYMM-<building><room><seat>-<last 3 of Student ID>`,
  e.g. `2610-207601A-001` (October 2026, building 207, room 601, seat A, student …001).
- **Sections:** _This month_ = month rent + meal deposit. _Due_ = Monthly due (unpaid rent, with months or days),
  Pre meal (meals eaten minus the meal deposit, with the date range), Meal due (meal money unpaid from older tokens),
  Advance due, Service charge due, Extra paid (money paid beyond the last token, a minus line).
- **Made automatically on the 1st at 12:05 AM** (`/api/cron/month-end`, Vercel cron) once the admin has done the
  first run by hand (Admin → Tokens). The run also locks the month before. Students who already have that month's
  token are skipped.
- **Pre meal window:** from the day after the previous token's meal days up to the end of last month (or up to the day
  an early token is made). `tokens.meal_from / meal_to` keep the window; meals inside it can no longer be changed.
- **Early token (admin, student page):** "Make next month's token now" for a student who wants to pay early.
  Meals up to that day go in its pre meal; later days go in the following token. The 1st's run skips that student.
- **Payments:** cashier/admin types a token ID, Student ID or phone (Tokens, or Payments → Take payment). The student's
  **newest** token opens and the payment is saved on it (`payments.token_id`), any amount, any number of times.
  Older tokens show "Carried": their unpaid money is part of the newest token's Due. Overpayment shows as
  "Extra paid" on the next token.

## Joining and leaving

- **Admission** (any day of the month) makes the token for **that** month: the full month's rent + meal deposit,
  the advance (months of rent from Settings) and the one-time service charge. No other due. Meals from the admission
  date are settled as Pre meal on next month's automatic token.
  Settings → "Leaving in the middle of the month" decides how unused days are given back: by days, or not at all.
- **Leaving** (admin, student page): preview, then confirm. Settles meals since the newest token up to the last day, gives back
  unused days (by-days rule), cancels the advance charge so the paid advance pays the dues, frees the seat and stops
  future tokens. If the hostel owes money back, record the refund (now or later).
- **Meals on/off by students**: a student can turn their own meals off (or back on) from their phone until the hour
  the admin picks in Settings (6–11 PM, the night before). After that only the office can change that day. Meals the
  office turned off stay off until the office turns them on. "Not allowed" in Settings = office only.
- **Reports** (admin, and cashier for their own buildings): dues & credit & student advance (current / former /
  batch), collections by day / account / building / person, meal settlements (pre meal), month summary per
  building, and (admin only) the audit log. Each has an "Excel (CSV)" download (`/api/reports/csv`).
- **Go-live** (admin → Dashboard → "Go-live checklist", or `/admin/go-live`): checklist of what must be ready.
  **Import** (`/admin/import`): download the Excel template, fill one row per student, upload, check, import.
  Missing buildings/rooms/seats are created. Seats start on the 1st of the chosen start month; the dues columns are
  posted as the opening balance of the month before (ledger `opening`; advance already paid = `opening_payment`),
  so they show as "previous due" on the first token. Re-uploading the same file skips students already imported.
  Then make the first tokens by hand (Admin → Tokens) on the 1st of the start month.

## Finance (admin → Finance)

The hostel keeps its money in **three accounts**: **Rent & advance**, **Meal**, **Service**.

- **Money in is never typed twice.** A student payment has a total and a part for each account
  (Take payment: Total, Rent acc, Meal acc, Service acc). Typing the total fills the accounts in the order chosen
  in Settings (default Rent → Meal → Service); money beyond all dues goes to Meal (kept as meal deposit). The total
  is what the student handed over and never changes when the cashier edits a part: lowering one account moves the
  difference to the accounts after it in the order (up to their dues), then to Meal. Which account got the money follows from the ledger head it was credited to
  (`src/server/domain/finance.ts`: rent/advance/credit → Rent, meal → Meal, service charge/other → Service).
- **Money out** is typed by the admin (Finance → Expenses & owner money): title, category (pick or type a new
  one), amount, which account, paid from (cash / bKash / bank), building (optional), note. "Owner took money" and
  "Owner put money in" change the balance but not the profit. A wrong entry is cancelled (an opposite row is
  added, table `finance_entries`), never deleted.
- **Profit** of an account = earned − spent. Rent: rent charged. Meal: meals actually eaten × rates (not the
  deposit); the card also shows expected meals vs eaten. Service: service and other charges. Advance is the
  student's money and is never income.
- **Screens:** Overview (earned / spent / profit / money in hand, one money-flow picture per account (start + in = out + end), one card per account,
  cash-bKash-bank balances), Cash book per account, Income statement, Balance sheet (classic accounting layout). Two checks are shown on screen:
  the three accounts together = cash + bKash + bank, and "has − owes" = profit + owner's money.
- **Income statement** (Finance → Income statement): a classic accounting statement like a printed or Excel one.
  Pick the account (Rent & advance, Meal, Service, or all together) and the span (the month or since the start).
  INCOME lines (rent of the month, rent given back, meals eaten, service and other charges, admin changes) →
  Total income; EXPENSES by category → Total expenses; then Net profit or Net loss (negatives in brackets).
  "Download Excel" (`/api/finance/income-statement?month=YYYY-MM`) gives the same as a formatted workbook:
  Summary, one sheet per account, expense details (`src/server/services/income-statement-xlsx.ts`).
- **Money receipt** (`/receipts/<payment>`): the hostel's paper receipt with the same boxes (Rent, Meal, Pmb,
  Total M.b, L.Num = token ID, Amount, Due Amount, Adv., Service C.); "Received by" is whoever saved the payment.

## Deployment

Vercel, region `bom1` (Mumbai, same region as the Supabase project) — see `vercel.json`.
Set the same variables as `.env.local` in the Vercel project settings.

## Supabase settings

- Authentication → Sign In / Providers: **Allow new users to sign up = OFF**, Email provider ON, Confirm email OFF.
  Logins are created only by an admin (or the seed script). Users log in with their phone number; an internal email is used behind the scenes.
