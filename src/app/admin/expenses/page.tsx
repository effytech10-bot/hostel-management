import type { Metadata } from "next";
import { ExpensesPage } from "@/components/finance/finance-pages";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Expenses & owner money" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireRole("admin");
  return <ExpensesPage actor={actor} searchParams={await searchParams} />;
}
