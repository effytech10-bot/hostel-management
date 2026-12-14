import type { Metadata } from "next";
import { StakeholdersPage } from "@/components/stakeholders/stakeholder-pages";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Stakeholders" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireRole("admin");
  return <StakeholdersPage actor={actor} searchParams={await searchParams} />;
}
