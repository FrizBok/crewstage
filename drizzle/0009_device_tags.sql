ALTER TABLE "categories" ADD COLUMN "short_code" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "phone" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "short_code" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "tag" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "devices_tag_unique" ON "devices" USING btree ("company_id",lower("tag")) WHERE "devices"."tag" <> '';