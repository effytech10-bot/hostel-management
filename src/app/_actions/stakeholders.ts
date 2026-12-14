"use server";

import { revalidatePath } from "next/cache";
import { stakeholderEntrySchema, stakeholdersSchema } from "@/lib/validation/stakeholders";
import { requireRole } from "@/server/auth/session";
import type { ActionState } from "@/server/errors";
import { formToObject, runForm } from "@/server/forms";
import { createStakeholderEntry, saveStakeholders } from "@/server/services/stakeholders";
import type { EntryState } from "./finance";

const refresh = () => {
  revalidatePath("/admin/stakeholders");
  revalidatePath("/admin/finance");
  revalidatePath("/admin/expenses");
};

export async function saveStakeholdersAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireRole("admin");
  const { state } = await runForm(stakeholdersSchema, formToObject(formData), (d) => saveStakeholders(actor, d));
  if (!state.ok) return state;
  revalidatePath("/admin/settings");
  refresh();
  return { ok: true, message: "Stakeholders saved." };
}

export async function createStakeholderEntryAction(_prev: EntryState, formData: FormData): Promise<EntryState> {
  const actor = await requireRole("admin");
  const { state, value } = await runForm(stakeholderEntrySchema, formToObject(formData), (d) =>
    createStakeholderEntry(actor, d),
  );
  if (!value) return state;
  refresh();
  return { ok: true, saved: value, message: `Saved. Voucher ${value.voucherNo}.` };
}
