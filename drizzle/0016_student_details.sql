ALTER TABLE "students" ADD COLUMN "university" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "hsc_batch" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "home_district" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "upazila" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "facebook_url" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "whatsapp" text;--> statement-breakpoint
CREATE INDEX "students_org_district_idx" ON "students" USING btree ("org_id","home_district");