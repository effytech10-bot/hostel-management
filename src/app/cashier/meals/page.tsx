import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MealOverviewPage } from "@/components/meals/meal-pages";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Meals" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireRole("cashier");
  const params = await searchParams;
  // Old links to the daily grid (with a building) still work.
  if (params.building) {
    const q = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    redirect(`/cashier/meals/daily?${q}`);
  }
  return <MealOverviewPage actor={actor} basePath="/cashier/meals" searchParams={params} />;
}
