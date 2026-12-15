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
  const actor = await requireRole("admin");
  const [{ studentId }, sp] = await Promise.all([params, searchParams]);
  const tab = typeof sp.tab === "string" ? sp.tab : undefined;
  return <StudentDetailPage actor={actor} basePath="/admin/students" studentId={studentId} tab={tab} />;
}
