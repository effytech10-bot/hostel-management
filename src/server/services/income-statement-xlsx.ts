import "server-only";
import ExcelJS from "exceljs";
import { formatPeriod, type Period } from "@/lib/dates";
import type { SessionUser } from "@/server/auth/session";
import { actualStatement, type ActualRow } from "@/server/domain/actual-statement";
import { FUND_LABEL, type Fund } from "@/server/domain/finance";
import { getCashStatement, listFinanceEntries } from "./finance";
import { stakeholderSharesFor } from "./stakeholders";

/** The income statement (money that really moved, all accounts) as an Excel workbook, plus the expense list. */

const TAKA = '"৳"#,##0.00;[Red]-"৳"#,##0.00';
const tk = (paisa: number) => paisa / 100;
const argb = (hex: string) => `FF${hex.replace("#", "").toUpperCase()}`;
const fill = (hex: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb: argb(hex) } });

const C = {
  night: "#101418",
  slate: "#2C3E50",
  ink: "#161A2E",
  muted: "#666D8C",
  head: "#F3ECDD",
  band: "#FBF6EE",
  okBg: "#E8F7ED",
  ok: "#15803D",
  badBg: "#FDECEC",
  bad: "#B42323",
  line: "#E0E3EE",
};
const TINT: Record<Fund, string> = { rent: "#EEF0FC", meal: "#FDF0E7", service: "#E6F5F5" };
const thin = { style: "thin" as const, color: { argb: argb(C.line) } };

function title(ws: ExcelJS.Worksheet, text: string, sub: string, cols: number) {
  ws.mergeCells(1, 1, 1, cols);
  const t = ws.getCell("A1");
  t.value = text;
  t.font = { bold: true, size: 15, color: { argb: "FFFFFFFF" } };
  t.fill = fill(C.night);
  t.alignment = { vertical: "middle", indent: 1 };
  ws.getRow(1).height = 28;
  ws.mergeCells(2, 1, 2, cols);
  const s = ws.getCell("A2");
  s.value = sub;
  s.font = { italic: true, color: { argb: argb(C.muted) } };
  ws.addRow([]);
}

function header(ws: ExcelJS.Worksheet, cells: string[]) {
  const r = ws.addRow(cells);
  r.eachCell((c) => {
    c.font = { bold: true, color: { argb: argb(C.ink) } };
    c.fill = fill(C.head);
    c.border = { bottom: thin };
  });
  r.getCell(1).alignment = { indent: 1 };
  return r;
}

function section(ws: ExcelJS.Worksheet, text: string) {
  const r = ws.addRow([text]);
  ws.mergeCells(r.number, 1, r.number, 4);
  r.getCell(1).font = { bold: true, size: 11.5, color: { argb: argb(C.ink) } };
  r.getCell(1).fill = fill(C.band);
  return r;
}

/** Lines of the month and since the start side by side, matched by name. */
function lines(ws: ExcelJS.Worksheet, month: ActualRow[], all: ActualRow[], empty: string) {
  const labels: { label: string; note?: string }[] = [];
  for (const r of [...month, ...all]) if (!labels.some((l) => l.label === r.label)) labels.push(r);
  if (labels.length === 0) {
    ws.addRow([`   ${empty}`]).getCell(1).font = { italic: true, color: { argb: argb(C.muted) } };
    return;
  }
  for (const l of labels) {
    const m = month.find((r) => r.label === l.label)?.paisa ?? 0;
    const a = all.find((r) => r.label === l.label)?.paisa ?? 0;
    const row = ws.addRow([`   ${l.label}`, tk(m), tk(a), l.note ?? ""]);
    row.getCell(2).numFmt = TAKA;
    row.getCell(3).numFmt = TAKA;
    row.getCell(4).font = { italic: true, color: { argb: argb(C.muted) } };
  }
}

function total(ws: ExcelJS.Worksheet, label: string, month: number, all: number, tone?: "ok" | "bad") {
  const r = ws.addRow([label, tk(month), tk(all)]);
  r.getCell(2).numFmt = TAKA;
  r.getCell(3).numFmt = TAKA;
  r.eachCell((c, n) => {
    if (n > 3) return;
    c.font = { bold: true, color: { argb: argb(tone === "ok" ? C.ok : tone === "bad" ? C.bad : C.ink) } };
    c.border = { top: thin };
    if (tone) c.fill = fill(tone === "ok" ? C.okBg : C.badBg);
  });
  r.getCell(1).font = { bold: true, color: { argb: argb(C.ink) } };
  return r;
}

export async function incomeStatementWorkbook(actor: SessionUser, period: Period): Promise<Buffer> {
  const [cashMonth, cashAll, sharesMonth, sharesAll, entries] = await Promise.all([
    getCashStatement(actor, period, "month"),
    getCashStatement(actor, period, "all"),
    stakeholderSharesFor(actor, period, "month"),
    stakeholderSharesFor(actor, period, "all"),
    listFinanceEntries(actor, { period }),
  ]);
  const m = actualStatement(cashMonth, sharesMonth);
  const a = actualStatement(cashAll, sharesAll);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Rangdhanu Hostel";
  wb.created = new Date();
  const sub = `${actor.orgName} · ${formatPeriod(period)} (up to ${cashMonth.asOf}) · amounts in taka`;

  // ---- Income statement ----
  const ws = wb.addWorksheet("Income statement", { views: [{ state: "frozen", ySplit: 4 }] });
  ws.columns = [{ width: 44 }, { width: 18 }, { width: 20 }, { width: 38 }];
  title(ws, `Income statement · ${formatPeriod(period)}`, sub, 4);
  header(ws, ["", formatPeriod(period), "Since the start", "Note"]);

  section(ws, "MONEY IN");
  lines(ws, m.moneyIn, a.moneyIn, "No money came in");
  total(ws, "Total money in", m.totalIn, a.totalIn);

  section(ws, "MONEY OUT");
  lines(ws, m.moneyOut, a.moneyOut, "No money went out");
  total(ws, "Total money out", m.totalOut, a.totalOut);

  ws.addRow([]);
  const net = total(ws, m.net >= 0 ? "NET INCOME" : "NET LOSS", m.net, a.net, m.net >= 0 ? "ok" : "bad");
  net.height = 22;
  net.eachCell((c) => (c.font = { ...c.font, size: 13 }));

  if (m.shareRows.length || a.shareRows.length) {
    ws.addRow([]);
    section(ws, "SHARED BY STAKEHOLDERS");
    lines(ws, m.shareRows, a.shareRows, "No stakeholders");
    total(ws, "Total shared", m.totalShared, a.totalShared);
  }

  ws.addRow([]);
  section(ws, `WHERE THE MONEY IS AT THE END OF ${formatPeriod(period).toUpperCase()}`);
  const by = ws.addRow(["By account"]);
  by.getCell(1).font = { bold: true, italic: true };
  for (const r of m.byAccount) {
    const row = ws.addRow([`   ${r.label}`, tk(r.paisa)]);
    row.getCell(2).numFmt = TAKA;
    const fund = r.key.replace("acc-", "") as Fund;
    if (fund in TINT) row.getCell(1).fill = fill(TINT[fund]);
  }
  const tb = ws.addRow(["Total", tk(m.totalByAccount)]);
  tb.getCell(2).numFmt = TAKA;
  tb.eachCell((c) => ((c.font = { bold: true }), (c.border = { top: thin })));
  const kept = ws.addRow(["Kept in"]);
  kept.getCell(1).font = { bold: true, italic: true };
  for (const r of m.keptIn) {
    const row = ws.addRow([`   ${r.label}`, tk(r.paisa), "", r.note ?? ""]);
    row.getCell(2).numFmt = TAKA;
    row.getCell(4).font = { italic: true, color: { argb: argb(C.muted) } };
  }
  const tkept = ws.addRow(["Total", tk(m.totalKeptIn)]);
  tkept.getCell(2).numFmt = TAKA;
  tkept.eachCell((c) => ((c.font = { bold: true }), (c.border = { top: thin })));

  ws.addRow([]);
  const note = ws.addRow([
    "Only money that really moved: students' payments when paid, expenses, refunds and owner money. Transfers between cash, bKash and bank are not money in or out. Amounts in red are negative.",
  ]);
  ws.mergeCells(note.number, 1, note.number, 4);
  note.getCell(1).font = { italic: true, color: { argb: argb(C.muted) } };
  note.getCell(1).alignment = { wrapText: true };
  note.height = 32;
  ws.pageSetup = { orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  // ---- Expense details ----
  const ex = wb.addWorksheet("Expense details", { views: [{ state: "frozen", ySplit: 4 }] });
  ex.columns = [
    { width: 13 },
    { width: 12 },
    { width: 24 },
    { width: 24 },
    { width: 34 },
    { width: 22 },
    { width: 16 },
    { width: 16 },
    { width: 30 },
  ];
  title(ex, `Expenses and other money · ${formatPeriod(period)}`, sub, 9);
  header(ex, ["Date", "Voucher", "Account", "Kind / category", "What", "Paid from", "By", "Amount", "Status"]);
  const firstEx = ex.rowCount;
  for (const e of [...entries].reverse()) {
    const kind =
      e.kind === "expense"
        ? (e.category ?? "Expense")
        : e.kind === "owner_withdraw"
          ? "Owner took out"
          : e.kind === "owner_deposit"
            ? "Owner put in"
            : e.kind === "stakeholder_withdraw"
              ? `Stakeholder took · ${e.stakeholderName ?? ""}`
              : e.kind === "stakeholder_deposit"
                ? `Stakeholder put in · ${e.stakeholderName ?? ""}`
                : e.kind === "transfer_out"
                  ? "Transfer out"
                  : "Transfer in";
    const r = ex.addRow([
      e.entryDate,
      e.voucherNo,
      e.fund ? FUND_LABEL[e.fund] : e.stakeholderId ? "Stakeholder" : "Transfer",
      kind,
      e.title,
      e.accountName,
      e.byName ?? "",
      tk(e.amountPaisa),
      e.voidedAt ? `Cancelled: ${e.voidReason ?? ""}` : "Counted",
    ]);
    r.getCell(8).numFmt = TAKA;
    if (e.fund) r.getCell(3).fill = fill(TINT[e.fund]);
    if (e.voidedAt) r.eachCell((c) => (c.font = { strike: true, color: { argb: argb(C.muted) } }));
  }
  ex.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  if (entries.length) ex.autoFilter = { from: { row: firstEx, column: 1 }, to: { row: ex.rowCount, column: 9 } };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
