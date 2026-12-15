import "server-only";
import ExcelJS from "exceljs";
import { addMonths, formatPeriod, type Period } from "@/lib/dates";
import type { SessionUser } from "@/server/auth/session";
import { getExpenseStatement } from "./finance";

/** The expense statement as Excel: a summary sheet and every category's lines, like the hostel's cost sheets. */

const TAKA = '"৳"#,##0.00;[Red]-"৳"#,##0.00';
const tk = (paisa: number) => paisa / 100;
const argb = (hex: string) => `FF${hex.replace("#", "").toUpperCase()}`;
const fill = (hex: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb: argb(hex) } });
const C = { night: "#101418", ink: "#161A2E", muted: "#666D8C", head: "#F3ECDD", band: "#FBF6EE", line: "#E0E3EE" };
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
  return r;
}

function totalRow(r: ExcelJS.Row, cols: number) {
  r.eachCell({ includeEmpty: true }, (c, n) => {
    if (n > cols) return;
    c.font = { bold: true, color: { argb: argb(C.ink) } };
    c.border = { top: { style: "medium", color: { argb: argb(C.ink) } } };
  });
}

export async function expenseStatementWorkbook(actor: SessionUser, period: Period): Promise<Buffer> {
  const st = await getExpenseStatement(actor, period);
  const month = formatPeriod(period);
  const lastMonth = formatPeriod(addMonths(period, -1));
  const wb = new ExcelJS.Workbook();
  wb.creator = "Rangdhanu Hostel";
  wb.created = new Date();
  const sub = `${actor.orgName} · ${month} (up to ${st.asOf}) · amounts in taka · cancelled expenses not counted`;

  // ---- Summary ----
  const sum = wb.addWorksheet("Summary", { views: [{ state: "frozen", ySplit: 4 }] });
  sum.columns = [{ width: 30 }, { width: 10 }, { width: 18 }, { width: 10 }, { width: 18 }, { width: 16 }];
  title(sum, `Expense statement · ${month}`, sub, 6);
  header(sum, ["Category", "Lines", month, "Share", lastMonth, "Change"]);
  for (const c of st.categories) {
    const r = sum.addRow([
      c.name,
      c.count,
      tk(c.totalPaisa),
      st.totalPaisa ? c.totalPaisa / st.totalPaisa : 0,
      tk(c.prevPaisa),
      tk(c.totalPaisa - c.prevPaisa),
    ]);
    for (const n of [3, 5, 6]) r.getCell(n).numFmt = TAKA;
    r.getCell(4).numFmt = "0%";
    if (!c.count) r.eachCell((cell) => (cell.font = { color: { argb: argb(C.muted) } }));
  }
  const t = sum.addRow([
    "Total",
    st.count,
    tk(st.totalPaisa),
    st.totalPaisa ? 1 : 0,
    tk(st.prevTotalPaisa),
    tk(st.totalPaisa - st.prevTotalPaisa),
  ]);
  for (const n of [3, 5, 6]) t.getCell(n).numFmt = TAKA;
  t.getCell(4).numFmt = "0%";
  totalRow(t, 6);
  sum.pageSetup = { orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  // ---- Category by category ----
  const ws = wb.addWorksheet("By category", { views: [{ state: "frozen", ySplit: 3 }] });
  ws.columns = [{ width: 13 }, { width: 11 }, { width: 42 }, { width: 12 }, { width: 20 }, { width: 16 }];
  title(ws, `Expenses by category · ${month}`, sub, 6);
  for (const c of st.categories.filter((x) => x.count > 0)) {
    const h = ws.addRow([c.name.toUpperCase()]);
    ws.mergeCells(h.number, 1, h.number, 6);
    h.getCell(1).font = { bold: true, size: 12, color: { argb: argb(C.ink) } };
    h.getCell(1).fill = fill(C.band);
    h.height = 20;
    header(ws, ["Date", "Voucher", "What", "Building", "Paid from", "Amount"]);
    for (const e of c.entries) {
      const r = ws.addRow([
        e.date,
        e.voucherNo,
        [e.title, e.note].filter(Boolean).join(" · "),
        e.buildingCode ?? "",
        e.paidFrom,
        tk(e.amountPaisa),
      ]);
      r.getCell(6).numFmt = TAKA;
      r.getCell(3).alignment = { wrapText: true };
    }
    const tr = ws.addRow([`Total ${c.name}`, "", "", "", "", tk(c.totalPaisa)]);
    tr.getCell(6).numFmt = TAKA;
    totalRow(tr, 6);
    ws.addRow([]);
  }
  const g = ws.addRow(["TOTAL EXPENSES", "", "", "", "", tk(st.totalPaisa)]);
  g.getCell(6).numFmt = TAKA;
  totalRow(g, 6);
  g.eachCell((cell) => (cell.font = { bold: true, size: 13 }));
  ws.pageSetup = { orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
