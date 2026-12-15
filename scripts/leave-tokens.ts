/**
 * Make the leave token (the last token) for students who left before leave tokens existed.
 * Uses the saved leave statement; nothing is posted to the ledger. Safe to run again (skips students who have one).
 *
 *   npx tsx scripts/leave-tokens.ts --org rangdhanu-demo          (preview)
 *   npx tsx scripts/leave-tokens.ts --org rangdhanu-demo --apply  (make them)
 */
import { parseArgs } from "node:util";
import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local", quiet: true });

async function main() {
  const { values } = parseArgs({ options: { org: { type: "string" }, apply: { type: "boolean", default: false } } });
  if (!values.org) throw new Error("Give --org <slug>.");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, prepare: false });
  try {
    const [org] = await sql`select id, name from organizations where slug = ${values.org}`;
    if (!org) throw new Error(`No organization "${values.org}".`);
    const [admin] =
      await sql`select id, user_id, full_name, phone from memberships where org_id = ${org.id} and role = 'admin' and is_active order by created_at limit 1`;
    if (!admin) throw new Error("No active admin in this organization.");
    const left = await sql`
      select s.id, s.full_name, s.student_code, s.left_date from students s
      where s.org_id = ${org.id} and s.status = 'left'
        and not exists (select 1 from tokens t where t.student_id = s.id and t.kind = 'leave')
      order by s.left_date`;
    console.log(`${org.name}: ${left.length} student(s) who left have no leave token.`);
    for (const s of left) console.log(`  ${s.student_code} ${s.full_name} (left ${s.left_date})`);
    if (!values.apply || left.length === 0) return;

    const { createMissingLeaveToken } = await import("../src/server/services/leave");
    const actor = {
      userId: admin.user_id,
      membershipId: admin.id,
      orgId: org.id,
      orgName: org.name,
      role: "admin" as const,
      fullName: admin.full_name,
      phone: admin.phone,
      mustChangePassword: false,
    };
    for (const s of left) {
      try {
        const t = await createMissingLeaveToken(actor, s.id);
        console.log(
          t ? `  ✓ ${s.full_name}: ${t.code}, total ${t.totalPaisa / 100}` : `  – ${s.full_name}: already had one`,
        );
      } catch (e) {
        console.log(`  ✗ ${s.full_name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } finally {
    await sql.end();
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
