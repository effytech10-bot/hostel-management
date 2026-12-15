import { z } from "zod";
import { dateField, optionalText, requiredTaka } from "./fields";

/** Owner money ("owner_withdraw" / "owner_deposit") is no longer typed: stakeholders took its place. Old rows stay. */
export const FINANCE_KINDS = ["expense"] as const;

export const financeEntrySchema = z
  .object({
    requestId: z.uuid(),
    kind: z.enum(FINANCE_KINDS),
    title: optionalText(120),
    category: optionalText(60),
    amount: requiredTaka("amount").refine((p) => p > 0, "Amount must be more than 0"),
    accountId: z.uuid({ message: "Choose where the money was paid from" }),
    buildingId: z
      .string()
      .optional()
      .transform((v) => (v ? v : null))
      .pipe(z.uuid().nullable()),
    entryDate: dateField(),
    note: optionalText(300),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== "expense") return;
    if (!v.title || v.title.length < 2)
      ctx.addIssue({ code: "custom", path: ["title"], message: "Write what it was for" });
    if (!v.category) ctx.addIssue({ code: "custom", path: ["category"], message: "Choose or type a category" });
  });
export type FinanceEntryInput = z.infer<typeof financeEntrySchema>;

export const voidFinanceEntrySchema = z.object({
  entryId: z.uuid(),
  reason: z.string().trim().min(3, "Write why this is being cancelled").max(300),
});
export type VoidFinanceEntryInput = z.infer<typeof voidFinanceEntrySchema>;

export const paymentOrderSchema = z.object({ order: z.string().trim().min(1) });

/** Money moved from one cash box / bKash / bank to another. The whole amount arrives (owner, 15 Dec 2026). */
export const transferSchema = z
  .object({
    requestId: z.uuid(),
    fromAccountId: z.uuid({ message: "Choose where the money left" }),
    toAccountId: z.uuid({ message: "Choose where the money arrived" }),
    amount: requiredTaka("amount").refine((p) => p > 0, "Amount must be more than 0"),
    entryDate: dateField(),
    note: optionalText(300),
  })
  .superRefine((v, ctx) => {
    if (v.fromAccountId === v.toAccountId)
      ctx.addIssue({ code: "custom", path: ["toAccountId"], message: "Choose a different account" });
  });
export type TransferInput = z.infer<typeof transferSchema>;

/** Settings: a new expense category. */
export const expenseCategorySchema = z.object({
  name: z.string().trim().min(2, "Write the category name").max(60, "At most 60 characters"),
});

/** Settings: hide an expense category (or show it again). */
export const expenseCategoryActiveSchema = z.object({
  name: z.string().trim().min(1).max(60),
  active: z.enum(["true", "false"]).transform((v) => v === "true"),
});
