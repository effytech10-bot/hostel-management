ALTER TYPE "public"."finance_entry_kind" ADD VALUE 'stakeholder_withdraw';--> statement-breakpoint
ALTER TYPE "public"."finance_entry_kind" ADD VALUE 'stakeholder_deposit';--> statement-breakpoint
CREATE TABLE "stakeholders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"share_bp" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stakeholders_share_bp" CHECK ("stakeholders"."share_bp" >= 0 AND "stakeholders"."share_bp" <= 10000)
);
--> statement-breakpoint
ALTER TABLE "stakeholders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "finance_entries" DROP CONSTRAINT "finance_entries_transfer_fund";--> statement-breakpoint
ALTER TABLE "finance_entries" ADD COLUMN "stakeholder_id" uuid;--> statement-breakpoint
ALTER TABLE "stakeholders" ADD CONSTRAINT "stakeholders_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stakeholders_org_name_uq" ON "stakeholders" USING btree ("org_id",lower("name"));--> statement-breakpoint
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_stakeholder_id_stakeholders_id_fk" FOREIGN KEY ("stakeholder_id") REFERENCES "public"."stakeholders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "finance_entries_stakeholder_idx" ON "finance_entries" USING btree ("stakeholder_id") WHERE "finance_entries"."stakeholder_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_stakeholder" CHECK (("finance_entries"."kind"::text in ('stakeholder_withdraw', 'stakeholder_deposit')) = ("finance_entries"."stakeholder_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_transfer_fund" CHECK (("finance_entries"."kind"::text in ('transfer_out', 'transfer_in', 'transfer_waste', 'stakeholder_withdraw', 'stakeholder_deposit')) = ("finance_entries"."fund" IS NULL));