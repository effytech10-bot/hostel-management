ALTER TYPE "public"."finance_entry_kind" ADD VALUE 'transfer_out';--> statement-breakpoint
ALTER TYPE "public"."finance_entry_kind" ADD VALUE 'transfer_in';--> statement-breakpoint
ALTER TABLE "finance_entries" ALTER COLUMN "fund" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "finance_entries" ADD COLUMN "transfer_id" uuid;--> statement-breakpoint
CREATE INDEX "finance_entries_transfer_idx" ON "finance_entries" USING btree ("transfer_id") WHERE "finance_entries"."transfer_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "finance_entries" ADD CONSTRAINT "finance_entries_transfer_fund" CHECK (("finance_entries"."kind"::text in ('transfer_out', 'transfer_in')) = ("finance_entries"."fund" IS NULL));