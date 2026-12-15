import { describe, expect, it } from "vitest";
import { bnDate, bnPeriod, categoryOf, describeAudit, sentenceText, type AuditLookups } from "./audit-text";

const S1 = "11111111-1111-1111-1111-111111111111";
const P1 = "22222222-2222-2222-2222-222222222222";
const B1 = "33333333-3333-3333-3333-333333333333";

const L: AuditLookups = {
  students: new Map([[S1, { name: "Abir", code: "10001" }]]),
  payments: new Map([
    [P1, { studentId: S1, amountPaisa: 500000, receiptNo: "R-000089", tokenCode: "2611-207601A-001" }],
  ]),
  buildings: new Map([[B1, "207"]]),
  rooms: new Map(),
  seats: new Map(),
  members: new Map(),
  accounts: new Map(),
  area: "/admin",
};

const row = (action: string, entityType: string, entityId: string | null, before: unknown, after: unknown) => ({
  action,
  entityType,
  entityId,
  before,
  after,
});

describe("audit sentences", () => {
  it("dates and months in Bangla", () => {
    expect(bnPeriod("2026-11")).toBe("নভেম্বর 2026");
    expect(bnDate("2026-10-23")).toBe("23 অক্টোবর 2026");
    expect(categoryOf("payment.void")).toBe("money");
    expect(categoryOf("whatever.x")).toBe("other");
  });

  it("payment taken", () => {
    const v = describeAudit(
      row("payment.create", "payment", P1, null, {
        token: "2611-207601A-001",
        account: "Cash in hand",
        receiptNo: "R-000089",
        amountPaisa: 500000,
        allocations: [{ head: "rent", period: "2026-11", amountPaisa: 500000 }],
        leftoverPaisa: 0,
      }),
      L,
    );
    expect(sentenceText(v.sentence)).toBe("Abir (ID 10001) টাকা দিয়েছে: ৳5,000");
    expect(v.tone).toBe("ok");
    expect(v.facts.map((f) => f.label)).toEqual(["রসিদ", "টোকেন", "কোথায় নেওয়া হয়েছে", "কোন খাতে গেছে"]);
    expect(v.facts.find((f) => f.label === "কোন খাতে গেছে")?.value).toBe("ভাড়া (নভেম্বর 2026) ৳5,000");
  });

  it("payment voided", () => {
    const v = describeAudit(
      row(
        "payment.void",
        "payment",
        P1,
        { studentId: S1, amountPaisa: 300000, receiptNo: "R-1" },
        { reason: "Wrong student" },
      ),
      L,
    );
    expect(sentenceText(v.sentence)).toContain("Abir (ID 10001)-এর ৳3,000 পেমেন্ট বাতিল");
    expect(v.facts[0]).toEqual({ label: "বাতিলের কারণ", value: "Wrong student" });
    expect(v.tone).toBe("bad");
  });

  it("student edit shows only changed fields", () => {
    const v = describeAudit(
      row(
        "student.update",
        "student",
        S1,
        { fullName: "Abir", phone: "017", updatedAt: "x" },
        { fullName: "Abir Hasan", phone: "017", updatedAt: "y" },
      ),
      L,
    );
    expect(v.changes).toEqual([{ label: "নাম", from: "Abir", to: "Abir Hasan" }]);
    const home = describeAudit(
      row(
        "student.update",
        "student",
        S1,
        { homeDistrict: null, hscBatch: "2026", whatsapp: null },
        { homeDistrict: "Cumilla", hscBatch: "2027", whatsapp: "01711223344" },
      ),
      L,
    );
    expect(home.changes.map((c) => c.label)).toEqual(["এইচএসসি ব্যাচ", "নিজ জেলা", "হোয়াটসঅ্যাপ"]);
  });

  it("monthly token run by the system", () => {
    const v = describeAudit(
      row("billing.token_run", "billing_period", "2026-11", null, {
        tokensMade: 10,
        closedPeriod: "2026-10",
        byCron: true,
      }),
      L,
    );
    expect(sentenceText(v.sentence)).toBe("নভেম্বর 2026-এর টোকেন বানানো হয়েছে: 10 জন ছাত্রের");
    expect(v.facts[1].value).toContain("অটো");
  });

  it("leave token", () => {
    const v = describeAudit(
      row("token.leave", "student", S1, null, {
        code: "2612-178101A-001L",
        period: "2026-12",
        fullName: "Abir",
        lastDay: "2026-12-15",
        totalPaisa: -1110900,
        backfilled: true,
      }),
      L,
    );
    expect(sentenceText(v.sentence)).toContain("শেষ টোকেন (Leave token) বানানো হয়েছে");
    expect(sentenceText(v.sentence)).toContain("পরে বানানো");
    expect(v.facts.map((f) => f.value)).toContain("হোস্টেল ফেরত দেবে ৳11,109");
    expect(v.facts.map((f) => f.value)).toContain("15 ডিসেম্বর 2026");
    expect(categoryOf("token.leave")).toBe("token");
  });

  it("meal day lists who is off", () => {
    const v = describeAudit(
      row("meal.save_day", "building", B1, null, {
        date: "2026-09-18",
        students: 10,
        offs: [
          { slot: "breakfast", studentId: S1 },
          { slot: "dinner", studentId: S1 },
        ],
      }),
      L,
    );
    expect(sentenceText(v.sentence)).toBe("বিল্ডিং 207-এর 18 সেপ্টেম্বর 2026 তারিখের মিল সেভ করা হয়েছে");
    expect(v.facts[0].value).toBe("Abir: সকালের নাস্তা, রাতের খাবার");
  });

  it("office changes one student's meals and daily plan", () => {
    const off = describeAudit(
      row("meal.office_off", "student", S1, null, {
        from: "2026-12-15",
        to: "2026-12-17",
        slots: ["lunch"],
        changed: 3,
      }),
      L,
    );
    expect(sentenceText(off.sentence)).toBe(
      "অফিস থেকে Abir (ID 10001)-এর 15 ডিসেম্বর 2026 – 17 ডিসেম্বর 2026-এর দুপুরের খাবার বন্ধ করা হয়েছে",
    );
    expect(off.facts[0]).toEqual({ label: "কয়টা মিল বদলেছে", value: "3" });
    const plan = describeAudit(
      row(
        "meal.office_plan",
        "student",
        S1,
        { breakfast: true, lunch: true, dinner: true },
        { from: "2026-12-15", breakfast: false, lunch: true, dinner: true },
      ),
      L,
    );
    expect(sentenceText(plan.sentence)).toBe("অফিস থেকে Abir (ID 10001)-এর প্রতিদিনের মিল ঠিক করা হয়েছে");
    expect(plan.changes).toEqual([{ label: "সকালের নাস্তা", from: "প্রতিদিন চালু", to: "প্রতিদিন বন্ধ" }]);
    expect(plan.facts[0].value).toBe("15 ডিসেম্বর 2026");
  });

  it("meal cut-off change", () => {
    const v = describeAudit(
      row("settings.meal_cutoff", "organization", null, { mealCutoffHour: 22 }, { mealCutoffHour: 21 }),
      L,
    );
    expect(v.changes[0]).toEqual({ label: "সময়সীমা", from: "আগের রাত 10টা পর্যন্ত", to: "আগের রাত 9টা পর্যন্ত" });
  });

  it("expense, owner money, cancelled entry", () => {
    const expense = describeAudit(
      row("finance.expense", "finance_entry", null, null, {
        voucherNo: "V-000004",
        title: "Friday bazar",
        category: "Bazar",
        amountPaisa: 350000,
        fund: "meal",
        account: "Cash in hand",
        buildingId: B1,
        entryDate: "2026-11-12",
      }),
      L,
    );
    expect(sentenceText(expense.sentence)).toBe("৳3,500 খরচ লেখা হয়েছে: Friday bazar");
    expect(expense.category).toBe("money");
    expect(expense.facts.map((f) => f.value)).toEqual(["V-000004", "Bazar", "Cash in hand", "207", "12 নভেম্বর 2026"]);

    const owner = describeAudit(
      row("finance.owner_withdraw", "finance_entry", null, null, {
        amountPaisa: 1000000,
        fund: "rent",
        account: "Bank",
      }),
      L,
    );
    expect(sentenceText(owner.sentence)).toBe("৳10,000 মালিক তুলে নিয়েছেন");

    const cancelled = describeAudit(
      row(
        "finance.void",
        "finance_entry",
        null,
        { voucherNo: "V-000004", kind: "expense", title: "Friday bazar", amountPaisa: 350000, fund: "meal" },
        { reason: "typed twice" },
      ),
      L,
    );
    expect(sentenceText(cancelled.sentence)).toContain("Friday bazar বাতিল করা হয়েছে");
    expect(cancelled.facts[0].value).toBe("typed twice");
  });

  it("expense category hidden and shown again", () => {
    const hide = describeAudit(
      row("expense_category.hide", "expense_category", null, null, { name: "Advance Pay" }),
      L,
    );
    expect(sentenceText(hide.sentence)).toBe("খরচের ক্যাটাগরি Advance Pay খরচের ফর্ম থেকে লুকানো হয়েছে");
    const show = describeAudit(
      row("expense_category.show", "expense_category", null, null, { name: "Advance Pay" }),
      L,
    );
    expect(sentenceText(show.sentence)).toBe("খরচের ক্যাটাগরি Advance Pay আবার খরচের ফর্মে দেখানো হচ্ছে");
  });

  it("stakeholder money and shares", () => {
    const took = describeAudit(
      row("finance.stakeholder_withdraw", "finance_entry", null, null, {
        voucherNo: "V-000090",
        stakeholder: "Nayan",
        amountPaisa: 1000000,
        account: "Cash in hand",
        entryDate: "2026-12-10",
      }),
      L,
    );
    expect(sentenceText(took.sentence)).toBe("Nayan (স্টেকহোল্ডার) তুলে নিয়েছেন ৳10,000");
    expect(took.category).toBe("money");
    expect(took.facts.map((f) => f.value)).toEqual(["V-000090", "Cash in hand", "10 ডিসেম্বর 2026"]);

    const saved = describeAudit(
      row(
        "stakeholder.save",
        "organization",
        null,
        { stakeholders: [{ name: "Nayan", share: "100%" }] },
        {
          stakeholders: [
            { name: "Nayan", share: "33.34%" },
            { name: "X", share: "33.33%" },
            { name: "Y", share: "33.33%" },
          ],
        },
      ),
      L,
    );
    expect(saved.category).toBe("settings");
    expect(saved.changes[0]).toEqual({
      label: "স্টেকহোল্ডার",
      from: "Nayan 100%",
      to: "Nayan 33.34%, X 33.33%, Y 33.33%",
    });

    const cancelled = describeAudit(
      row(
        "finance.void",
        "finance_entry",
        null,
        { voucherNo: "V-000090", kind: "stakeholder_withdraw", title: "Nayan took money", amountPaisa: 1000000 },
        { reason: "wrong amount" },
      ),
      L,
    );
    expect(cancelled.facts.find((f) => f.label === "ধরন")?.value).toBe("স্টেকহোল্ডারের টাকা");
  });

  it("payment shows the three accounts; payment order change", () => {
    const paid = describeAudit(
      row("payment.create", "payment", P1, null, {
        amountPaisa: 120000,
        account: "Cash in hand",
        split: { rent: 50000, meal: 50000, service: 20000 },
        allocations: [],
      }),
      L,
    );
    expect(paid.facts.find((f) => f.label === "কোন account-এ কত")?.value).toBe(
      "ভাড়া ও অ্যাডভান্স ৳500 · মিল ৳500 · সার্ভিস ৳200",
    );

    const order = describeAudit(
      row(
        "settings.payment_order",
        "organization",
        null,
        { paymentOrder: "rent,meal,service" },
        { paymentOrder: "meal,rent,service" },
      ),
      L,
    );
    expect(order.changes[0].to).toBe("মিল → ভাড়া ও অ্যাডভান্স → সার্ভিস");
  });

  it("unknown action still readable", () => {
    const v = describeAudit(row("something.new_thing", "x", null, null, null), L);
    expect(sentenceText(v.sentence)).toContain("something new thing");
  });
});
