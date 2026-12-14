import { z } from "zod";
import { dateField, optionalText, requiredTaka } from "./fields";

export const STAKEHOLDER_MOVES = ["stakeholder_withdraw", "stakeholder_deposit"] as const;

const stakeholderRow = z.object({
  id: z.uuid().nullable(),
  name: z.string().trim().min(1, "Write a name for every stakeholder").max(60, "Names can be 60 characters at most"),
  /** Typed percentage ("33.34"); the last row's is ignored (it is whatever is left of 100%). */
  percent: z.string().trim().max(10),
});

/** The whole list is saved at once (sent as JSON from the Settings form). */
export const stakeholdersSchema = z.object({
  rows: z
    .string()
    .transform((v, ctx) => {
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "The list could not be read. Reload the page and try again." });
        return z.NEVER;
      }
    })
    .pipe(z.array(stakeholderRow).max(20, "At most 20 stakeholders")),
});
export type StakeholdersInput = z.infer<typeof stakeholdersSchema>;

/** A stakeholder took money out of a cash box / bKash / bank, or put money in. */
export const stakeholderEntrySchema = z.object({
  requestId: z.uuid(),
  kind: z.enum(STAKEHOLDER_MOVES),
  stakeholderId: z.uuid({ message: "Choose the stakeholder" }),
  accountId: z.uuid({ message: "Choose the cash box / bKash / bank" }),
  amount: requiredTaka("amount").refine((p) => p > 0, "Amount must be more than 0"),
  entryDate: dateField(),
  note: optionalText(300),
});
export type StakeholderEntryInput = z.infer<typeof stakeholderEntrySchema>;
