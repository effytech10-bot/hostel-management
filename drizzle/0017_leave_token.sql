ALTER TYPE "public"."token_kind" ADD VALUE 'leave';--> statement-breakpoint
DROP INDEX "tokens_student_period_uq";--> statement-breakpoint
CREATE UNIQUE INDEX "tokens_student_leave_uq" ON "tokens" USING btree ("student_id","period") WHERE "tokens"."kind" not in ('monthly', 'admission');--> statement-breakpoint
CREATE UNIQUE INDEX "tokens_student_period_uq" ON "tokens" USING btree ("student_id","period") WHERE "tokens"."kind" in ('monthly', 'admission');