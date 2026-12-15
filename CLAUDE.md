@AGENTS.md
@README.md

# Rangdhanu Chatrabash — hostel management & accounting

Client project built by Effy Tech. One hostel business with several buildings; students rent a seat, eat
meals, and pay a monthly "token" (bill). Three roles: **admin** (owner, everything), **cashier** (takes
payments, only their buildings), **student** (phone portal: own token, payments, meals on/off).
Phase 1 is finished and live. The README above has the setup, folder map, coding rules and the business
rules for tokens, payments, admission and leaving. Read it before changing anything.

## How to talk to the team

- Reply to the developers in **Bangla (Bengali script)**; English technical terms are fine. Code, comments,
  commit messages and UI labels stay in English, except the audit log page, which is Bangla on purpose.
- The people who use the app (hostel office) are not technical. Screens must use plain words.

## Things that must not break

1. **The database in `.env.local` is the LIVE Supabase database** (same one production uses). There is no
   separate dev database. Never reset, truncate or bulk-delete. Test only inside the demo hostel
   (org slug `rangdhanu-demo`) or in a temporary org whose slug starts with `zz-` and delete it afterwards.
   The real hostel is org slug `rangdhanu`.
2. **Never print, commit or paste secrets.** `.env.local` is gitignored; keep it that way.
3. **Money rules live in `src/server/domain` (pure, unit-tested) and `src/server/services`.** Do not move
   money logic into components. Change a rule only when the developer asks, and update its tests.
4. **The paper token** (`src/components/tokens/token-card.tsx` + `token-card.css`) is the hostel's printed
   format: Rent, Meal Deposit, Total, Pre. Meal Balance, Due:Advance, Due:S.Charge, Due:Monthly Rent, To Be Paid.
   Do not change its rows, labels or layout unless asked. The token page, print, receipt and student phone
   all render this same card.
5. **Every write goes through a service that calls `writeAudit` in the same transaction.** New actions need
   a Bangla sentence in `src/server/domain/audit-text.ts` (`describeAudit`) so the admin's
   "কে কী করেছে (Audit log)" page stays readable, plus a test in `audit-text.test.ts`.
6. Schema change = edit `src/server/db/schema/*`, run `npm run db:generate`, commit the SQL in `drizzle/`.
   Migrations must be additive and safe on live data; ask before applying (`npm run db:migrate` hits live).

## Where the important logic is

| Area                                                              | Files                                                                                       |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Token rules (ID, lines, admission, early token, states)           | `src/server/domain/tokens.ts`, `src/server/services/token-engine.ts`, `tokens.ts`           |
| Ledger, dues, payment allocation                                  | `src/server/domain/billing.ts`, `src/server/services/ledger.ts`, `payments.ts`              |
| Meals (defaults, day exceptions, cut-off, locks)                  | `src/server/domain/meals.ts`, `src/server/services/meals.ts`, `student-portal.ts`           |
| Leaving / refunds                                                 | `src/server/domain/stay.ts`, `src/server/services/leave.ts`                                 |
| Reports, CSV, audit log                                           | `src/server/services/reports.ts`, `reports-csv.ts`, `audit.ts`, `src/components/reports/`   |
| Monthly cron (1st, 12:05 AM Dhaka; runs nightly, skips when done) | `src/app/api/cron/month-end/route.ts`, `vercel.json`                                        |
| Design system (tokens, fonts, components)                         | `docs/design/DESIGN.md`, `src/app/globals.css`, `src/components/ui/`                        |
| Finance (3 accounts, payment split, expenses, P&L, balance sheet) | `src/server/domain/finance.ts`, `src/server/services/finance.ts`, `src/components/finance/` |

## Workflow

- Branch from `main` (`feature/...`, `fix/...`, `ui/...`); never commit straight to `main`.
- Before every commit: `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` must pass.
- Small commits with conventional messages (`feat(tokens): ...`, `fix(ui): ...`).
- Do not push or merge unless the developer says so. Merging to `main` deploys to Vercel
  (https://hostel-management-theta-one.vercel.app).
- Report honestly: what changed, what was actually run and its result, and anything not verified.

## Project status (updated 12 Nov 2026)

### Done and live (Phase 1)

1. **Foundation:** phone + password login (Supabase Auth behind an internal email), roles, route protection
   (`src/proxy.ts`), forced password change on first login, admin password reset for staff and students.
2. **Property:** buildings, rooms (single and bulk create), seats, reserved seats, cashier-to-building access.
3. **Students:** admission with photo, profile edit, seat / rent change with history, Excel import
   (`/admin/import`) with opening dues, go-live checklist (`/admin/go-live`).
4. **Rates & settings:** per-month meal rates, meal deposit, advance months, one-time service charge,
   leaving rule (by days / full month), student meal cut-off hour (6-11 PM the night before, or not allowed),
   payment accounts (cash, bKash, Nagad, bank).
5. **Meals:** daily grid per building, holidays, monthly counts; students switch their own meals on/off
   from the phone; "Breakfast every day" switch (`meal_preferences`, exceptions in `meal_offs.turned_on`).
6. **Tokens + payments merged** (Oct 2026): one token per student per month with ID
   `YYMM-<building><room><seat>-<last 3 of Student ID>`; payments are saved on the newest token
   (`payments.token_id`); older tokens show "Carried"; overpayment becomes "Extra paid"; admin-only early
   token; automatic run on the 1st; meals already on a token are locked.
7. **Admission rule (changed 21 Oct 2026):** admission on any day makes the token for **that** month with the
   full month's rent + meal deposit + advance + one-time service charge. An earlier version billed the next
   month with the rest of the month as due: that rule is gone, do not bring it back.
8. **Paper token format kept** everywhere (token page, print 4-per-A4, student phone). Since PR #7 a payment
   also has its own paper-style money receipt (`/receipts/<payment>`, see item 14) with an "Open token" button.
9. **Leaving:** preview then confirm; settles meals since the newest token, gives back unused rent (by-days
   rule), returns the paid advance against dues, refund now or later.
10. **Reports:** dues & advance, collections, meal settlement, month summary, CSV downloads.
11. **Dashboards** for admin and cashier; **student phone portal** (home, account, tokens, meals, profile).
12. **UI redesign** (9 phases, merged in PR #5) to match `docs/design/prototype.html`; spec in
    `docs/design/DESIGN.md`, plan and QA notes in `docs/design/UI-PLAN.md` and `QA-REPORT.md`.
13. **Audit log in plain Bangla** (PR #6, 11 Nov 2026): sentences, before -> after, filters by kind / person /
    date / student, summary tiles, Excel download.
14. **Finance module** (PR #7, 12 Nov 2026, admin → Finance; details in README "Finance"):
    - **One hostel account** (owner, 15 Dec 2026): the three accounts (funds) **Rent & advance**, **Meal**,
      **Service** only exist INSIDE a payment (the Take payment boxes, the payment order, `allocateByFund`) —
      token and payment must stay exactly as they are. Everywhere else (Overview, Cash book, Expenses, Income
      statement, Balance sheet, Excel, audit text) Finance shows one "Hostel account" = the three added up
      (`combineAccounts`). New expenses do not ask for an account; they are stored on `EXPENSE_FUND` (rent),
      which is never shown. Old expenses keep their fund. Do not bring the per-account views back.
    - Funds under the hood: money in is derived from
      `ledger_entries` (head → fund in `domain/finance.ts`); money out and owner money are rows in
      `finance_entries` (void = opposite row with `reverses_id`, never deleted), categories in
      `expense_categories`, voucher numbers `V-000001` from `nextCounter("voucher")`.
    - Take payment has 4 fields (Total, Rent acc, Meal acc, Service acc). The total is split by
      `splitPayment` in the order from Settings (`organizations.payment_order`, default `rent,meal,service`);
      money beyond all dues goes to Meal (kept as meal deposit). The total never changes when the cashier edits a
      part: the accounts after it take the difference up to their dues, the rest goes to Meal (`rebalanceParts`).
      Inside one account the oldest month is paid first (`allocateByFund`).
    - Screens: Overview (earned / spent / profit / money in hand, one money-flow picture of the hostel account
      (`buildAccountFlow`: start + in = out + end), a Hostel account card, a "Students' bills" card (rent expected
      vs received, meals expected vs eaten, service charge, still to pay, advance held), "Spent on" by category,
      cash-bKash-bank balances), Cash book (every transaction, filters: kept in / type; `getCashbookDetail`),
      Income statement (actual money in/out), Balance sheet (classic layout: assets = liabilities + owner's
      equity, `balance-sheet-view.tsx`; shared statement layout in `statement-paper.tsx`).
    - Transfers (Expenses page): transfer_out + transfer_in rows (fund NULL) share transfer_id; the whole amount always arrives: **no Waste** (owner, 15 Dec 2026 — do not bring it back). The transfer form has one Amount; old demo `transfer_waste` rows were turned into full transfers (`demo-data.ts --phase nowaste`); the kind stays only in the DB enum and the internal waste sums are always 0. Check: hostel account = cash + bKash + bank + money with stakeholders. Migrations 0013, 0014.
    - Expenses & transfers is its own menu page (`/admin/expenses`, `ExpensesPage` in `finance-pages.tsx`); old `?tab=expenses` links redirect there.
    - **Expense categories** (owner, 15 Dec 2026): the heads of the hostel's two cost sheets are the default
      categories (`domain/expense-categories.ts`: Electricity, Market Expense, Others Expense, Product Invest,
      Building Rent, Staff Salary, Advance Pay; Personal Pay, Investment and the two loans were left out on
      request). They are offered before they are used (saved on first use); Settings → Expense categories is
      kept plain on request: only the names with Show / Hide, and a box to add one
      (`expense_category.create|hide|show`).
    - **Expense statement** (`/admin/expenses/statement?month=`, button on the Expenses page): every taka that
      left the business in the month, segment by segment like the cost sheets (owner: "how much went out"):
      each expense category → Total expenses, then Stakeholders took → Total money out. Money given back to students (refunds) is not a segment of its own: it is lines in "Others Expense" (`REFUND_CATEGORY`, owner's request 15 Dec 2026); profit / balance sheet are unchanged (a refund pays back the student's own money). Summary with share and last month, then each segment's lines;
      Print / PDF and Excel (`/api/finance/expense-statement`, `expense-statement-xlsx.ts`). Transfers between
      cash, bKash and bank are not money out; cancelled entries are not counted. Demo: `scripts/demo-data.ts --phase categories` moved the
      demo's old category names to these heads.
    - **Stakeholders** (14 Dec 2026, migration 0015, applied on live): `stakeholders` table (name, `share_bp` basis
      points, `sort_order`); Settings → Stakeholders saves the whole list, the last one is always 100% minus the
      others. Each month's **Actual** net income (all accounts: students' payments − refunds − expenses, see
      `actualNetByMonth`) is split by the shares (`domain/stakeholders.ts` `splitByShares`, last one takes the
      rounding). Money a stakeholder takes / puts back is a `stakeholder_withdraw` / `stakeholder_deposit` row
      (fund NULL, `stakeholder_id`), like a transfer between a cash box and the stakeholder: the three accounts do
      not change, the cash book shows it. Checks now: 3 accounts = cash + bKash + bank + money with
      stakeholders; the balance sheet lowers equity by the stakeholders' drawings. Page `/admin/stakeholders`
      (`components/stakeholders/`, `services/stakeholders.ts`). The old "Owner took / put money" options are gone
      from the form (validation only accepts `expense`); old owner rows still count. The demo's owner rows were
      turned into stakeholder money (`scripts/demo-data.ts --phase stakeholders`).
    - Profit: Rent = rent charged, Meal = meals eaten × rate (not the deposit), Service = service + other
      charges. Advance is the student's money, never income. Owner took / put money changes balance, not profit.
    - Two checks shown on screen must always hold: the 3 accounts = cash + bKash + bank, and
      has − owes = profit + owner money + opening (`differencePaisa` = 0).
    - Money receipt boxes: Rent, Meal, Pmb (pre meal), Total M.b (meal part of this payment), L.Num (token
      ID), Amount, Due Amount, Adv., Service C.; "Received by" = who saved the payment.
    - Migration `drizzle/0012_finance.sql` is applied on live.
    - Income statement tab (simplified 14 Dec 2026 on request): only the actual statement of all accounts
      together (MONEY IN → MONEY OUT → Net income, shared by stakeholders, where the money is now); the span is
      `scope=month|all`. The "theoretical" (earned/spent) statement and the per-account statements were removed;
      do not bring them back. Code: `getCashStatement`, `domain/actual-statement.ts`,
      `components/finance/income-statement-view.tsx`; Excel: `income-statement-xlsx.ts` (same statement for the
      month and since the start, plus expense details).
      Shared charts used elsewhere live in `components/charts/charts.tsx`.

15. **Brand & look** (14 Dec 2026): the logo is "রংধনু ছাত্রাবাস" in white with a yellow `#FFF200` anusvara on a
    transparent background (no red box), drawn as vector outlines (Atma Bold) in
    `src/components/brand/logo-paths.ts`. Use `LogoBadge` (two lines), `LogoLine` (one line) or `LogoMark` ("রং")
    from `src/components/brand/logo.tsx`, only on dark surfaces. Files for other uses: `public/brand/`
    (transparent PNG + SVG). App icons (`src/app/icon.png`, `apple-icon.png`, `favicon.ico`) put the mark on the
    night colour. Colours: cream page base, night sidebar, bronze details, logo yellow (`sun` tokens) and white
    for highlights on dark surfaces (active menu item, page icon, hero). No brand red anywhere (owner, 14 Dec
    2026); red is only the `bad` colour for dues, losses, errors and cancel.

16. **Tables page themselves** (14 Dec 2026): `TableBody` in `src/components/ui/table.tsx` shows 10 rows per page
    (20 / 50 / 100 can be picked) once a table has more than 10 rows. Mark total / opening rows with
    `<TableRow pin="top|bottom">` so they show on every page; `pageSize={0}` turns it off. Rows of other pages are
    hidden, not removed, so form fields inside them still submit and running balances stay right. `focusIndex`
    opens the page that holds a given row (the student meal calendar opens on today). The meal entry grid, the
    student meal calendar and the import preview use `TableBody` too; only the paper token is not paged.

17. **Money receipt = the paper receipt book** (14 Dec 2026, owner's photo): `money-receipt.tsx` + `.css`. One slip is
    A4 width × one third of A4 height (sizes in `cqw`, so screen and print match); printing puts it on the top
    third of an A4 page (`@page` set on `/receipts/[id]`). Letterhead (name, "A Safe Home for Notredamians",
    address and phone) is the `LETTERHEAD` constant. Values are written in pen blue. Do not change the layout
    unless asked.

18. **Meals** (14 Dec 2026): sidebar Meals opens an overview of one day (`getMealDayOverview`: totals, each
    building, next 7 days); daily entry moved to `/meals/daily`, monthly count is unchanged. Every student
    profile has a "Meals" button → `/students/[id]/meals` (`getStudentMeals`): the same header buttons, the
    month day by day, the **daily meal plan** (`setStudentMealPlan`: each meal ON/OFF every day from a date;
    replaces later planned changes, keeps single-day changes) and "several days" (`setStudentMeals`). Admin and
    cashier can change upcoming days only: from today to 31 days ahead, never a day settled on a token; past
    days go through Daily entry. Office changes are marked as the office's (grey ✕).
    Every meal change asks first (`useConfirm()`, rendered in a portal to `<body>` because `page-enter`
    animates with a transform) and then shows a toast (`useToast()` in `src/components/ui/toast.tsx`). In the
    daily grid each ON/OFF tap or "all on/off" is confirmed and saved at once (no separate Save button).
    The holidays page was removed on request; existing `meal_holidays` rows still count and the services stay
    (the demo script uses them), but they can no longer be added or removed from the app.

19. **Student details & filters** (14 Dec 2026, migration 0016): students also have university, HSC batch (the
    HSC exam year), home district (one of the 64 in `src/lib/bd-districts.ts`;
    old spellings like Comilla are accepted), upazila, Facebook link and WhatsApp (`src/lib/social.ts` cleans
    both). They are in the admission/edit forms, the profile, the student's own profile and the Excel import.
    Every student filter (and the district/upazila boxes in the forms) is a `Combobox`
    (`src/components/ui/combobox.tsx`): a dropdown you can type in to narrow the list; only listed values can
    be picked. District and upazila are always lists (`DistrictUpazilaPicker`): all 64 districts, then only the
    upazilas of the chosen district (`src/lib/bd-upazilas.ts`, 495 + four city areas, MIT data from
    bangladesh-geocode); the server checks the upazila belongs to the district. The student list filters by
    school, college, university, HSC batch (values in use, from `listStudentFacets`) and district → upazila
    (the full lists). Facebook and WhatsApp are not filters.
    The hostel "Batch" (session, `batches` table / `students.batch_id`) was removed from the app on request:
    HSC batch replaces it (also in the balance report filter and its CSV). The table, column and old values are
    kept in the database, unused; do not bring the field back.
    Demo values come from `scripts/demo-data.ts --phase details`.
20. **Leave token = the last token** (15 Dec 2026, migration 0017): confirming a leave also makes a token of
    kind `leave` (code = the usual token ID + "L", e.g. 2612-178101A-001L) in the same transaction
    (`createLeaveToken` in token-engine, `leaveTokenLines` in domain/tokens). Its lines are a snapshot, nothing is
    posted again: "Meals (leaving)", "Rent back", "Baburchi back", "Advance back", then what was owed / paid ahead
    before leaving. Its total = the leave statement's final balance (checked; the leave fails if not). Its state
    comes from the student's whole balance now: `give_back` ("To give back") while the hostel owes money, paid
    when settled, unpaid/partial if the student owes (then payments are taken on it as usual). The paper card
    has its own layout (`LeaveTokenCard`: To Give Back / To Be Paid, payments and refunds). The token page shows
    "Give money back" (admin refund form) instead of Take payment when money is owed to the student. Leave tokens
    are not in the month's token list, month printing, dashboard or month report (they are on the student page).
    One monthly/admission token per student per month is still unique; the leave token has its own unique index.
    Students who left before this got one from `scripts/leave-tokens.ts --org <slug> --apply`
    (`createMissingLeaveToken`, audit `token.leave` with `backfilled`); demo: 3, real hostel: none had left.
21. **Extra money stays in its own account + new student profile** (15 Dec 2026, owner's request). Rent extra
    (the `credit` head) pays only rent/advance, meal extra only meal, service extra only service: the token run
    nets with `netCredits(..., sameAccount)` and `keepExtraInItsAccount` caps the token's "Extra paid" /
    "Meal extra paid" lines to that account's charges (detail "৳X kept for next months"), so the token total is
    what is really left to pay. Payments and the paper token format are unchanged; the leave settlement still
    nets everything. The student page (`student-profile.tsx`) has an identity card, four money tiles (Due now,
    Paid ahead / To give back, Rent paid up to, Advance held), tabs Overview / Payments & bills / Profile /
    Manage (`?tab=`), and "Month by month" (`domain/month-status.ts`, `getStudentMoney().months`): each month's
    rent, meal (deposit ± settlement) and service billed vs paid, oldest first, plus the next months that
    money paid ahead covers (gold, "no token yet") at the current rent and meal deposit.
    Known gap: the dues report and dashboard still use the net balance, so a student with rent due and meal
    extra counts as not owing.
22. **Reports: "New this month" and "Left this month"** (15 Dec 2026, `r=joined` / `r=left`,
    `services/student-movement.ts`, `components/reports/movement-report.tsx`, CSV too). New = admission date in
    the month, with the seat they took, study, admission bill and what is paid on it. Left = last day in the
    month, with days stayed, the leave token (final settlement), refunds since, and what is still open now.
    Cashiers see only their buildings (by the seat taken / left).

Removed on purpose: the separate baburchi bill (the column still exists in `billing_rates`, the form sends 0)
and the "service charge this month" switch. Do not re-add them.

### Open items / known gaps

- **Leaving rule vs admission rule:** admission charges the full month, but with the "by days" leaving rule a
  student who leaves gets unused days of rent back. The client has not confirmed this is what they want.
- **Meal settlement report:** a student can now have more than one settlement in a month (early token,
  leaving) and each has a date range (`meal_settlements.from_date / to_date`); the report still lists them by
  `period` without showing the range.
- **Token lines:** "Advance due" and "Service charge due" carry no detail text; "Meal due" (unpaid meal money
  from older tokens) is shown separately from "Pre meal" by design. In the database advance and service charge
  are separate heads and, since 12 Nov 2026, separate rows on the paper card too ("Due:Advance", "Due:S.Charge"). The paper card's
  "Pre. Meal Balance" likewise adds Pre meal + Meal due, while its date range is only the pre meal window, so
  a student can misread it (seen on demo token `2611-207603A-005`). Not changed; ask the client first.
- **Finance rules to confirm with the client** (built on these assumptions): meal income = meals eaten × rate;
  "other" charges count as Service; student credit is netted in the Settings payment order; the default
  expense date range is from the 1st of last month to today.
- Vendors, salary/payroll and stock do not exist yet (salary is only an expense category).
- **Data:** everything in both orgs is test data so far. The real org (`rangdhanu`) has 4 test students with
  September admission tokens and October tokens; they must be cleared before real go-live (ask first).
  The demo org was rebuilt on 14 Dec 2026 with realistic data for Aug - Dec 2026 by `scripts/demo-data.ts`
  (2 buildings "178" and "187/3", 28 seats, 30 students of whom 2 left, monthly tokens, payments by cash /
  bKash / bank with good, late, partial, overpaying and chronic payers, one voided payment, meal offs, a Puja
  holiday, rate change in November, expenses, owner money, transfers between cash, bKash and bank). The script
  runs the app's own services under a simulated clock, in date windows (each window must stay under ~170 s):
  `npx tsx --require <server-only shim> scripts/demo-data.ts --phase wipe --yes | setup | run --from --to | summary`.
  It only touches the org with slug `rangdhanu-demo`.
- **Login history** is not in the audit log (only Supabase's own auth logs have it).
- A stale local branch `feature/readable-audit-log` exists on a teammate's laptop with an older copy of the
  audit-log work. It must not be pushed; the merged PR #6 is the real one.
- No automated end-to-end (browser) tests yet; only unit tests in `src/server/domain` and `src/lib`.
- Phase 2 scope has not been decided yet. Ask the developer before starting anything beyond fixes.

## Demo logins (demo hostel only)

Admin `01700000001` / `admin123` · Cashier `01700000002` / `cashier123` ·
Student Abir `01700000100` / `000100` (students: phone + last 6 digits of the phone).
