import type { Metadata } from "next";
import { ExpenseStatementPage } from "@/components/finance/expense-statement";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Expense statement" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireRole("admin");
  return <ExpenseStatementPage actor={actor} searchParams={await searchParams} />;
}
