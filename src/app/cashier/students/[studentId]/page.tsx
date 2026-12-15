import type { Metadata } from "next";
import { StudentDetailPage } from "@/components/students/student-pages";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Student" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ studentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireRole("cashier");
  const [{ studentId }, sp] = await Promise.all([params, searchParams]);
  const tab = typeof sp.tab === "string" ? sp.tab : undefined;
  return <StudentDetailPage actor={actor} basePath="/cashier/students" studentId={studentId} tab={tab} />;
}
