import type { Metadata } from "next";
import { StudentMealsPage } from "@/components/students/student-meals-page";
import { requireRole } from "@/server/auth/session";

export const metadata: Metadata = { title: "Student meals" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ studentId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const actor = await requireRole("cashier");
  const [{ studentId }, { month }] = await Promise.all([params, searchParams]);
  return <StudentMealsPage actor={actor} basePath="/cashier/students" studentId={studentId} month={month} />;
}
