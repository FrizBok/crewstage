CREATE TYPE "public"."repair_entry_kind" AS ENUM('labor', 'part', 'service', 'other');--> statement-breakpoint
CREATE TYPE "public"."repair_status" AS ENUM('reported', 'in_progress', 'waiting', 'done', 'released', 'scrapped');--> statement-breakpoint
CREATE TABLE "repair_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"repair_id" uuid NOT NULL,
	"kind" "repair_entry_kind" NOT NULL,
	"entered_on" date NOT NULL,
	"minutes" integer,
	"amount_cents" integer,
	"note" text DEFAULT '' NOT NULL,
	"user_id" uuid NOT NULL,
	"receipt_file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "repair_entries_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "repair_entries_values" CHECK (("repair_entries"."kind" = 'labor') = ("repair_entries"."minutes" is not null)
        and ("repair_entries"."kind" = 'labor') = ("repair_entries"."amount_cents" is null)
        and ("repair_entries"."minutes" is null or "repair_entries"."minutes" > 0)
        and ("repair_entries"."amount_cents" is null or "repair_entries"."amount_cents" >= 0))
);
--> statement-breakpoint
CREATE TABLE "repairs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"vehicle_id" uuid,
	"device_id" uuid,
	"article_id" uuid,
	"quantity" integer DEFAULT 1 NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" "repair_status" DEFAULT 'reported' NOT NULL,
	"blocks_use" boolean NOT NULL,
	"workshop" text DEFAULT '' NOT NULL,
	"order_id" uuid,
	"deadline_id" uuid,
	"photo_file_id" uuid,
	"reported_on" date NOT NULL,
	"reported_by" uuid,
	"closed_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "repairs_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "repairs_number_unique" UNIQUE("company_id","number"),
	CONSTRAINT "repairs_target" CHECK (num_nonnulls("repairs"."vehicle_id", "repairs"."device_id", "repairs"."article_id") = 1),
	CONSTRAINT "repairs_quantity" CHECK ("repairs"."quantity" > 0 and ("repairs"."article_id" is not null or "repairs"."quantity" = 1)),
	CONSTRAINT "repairs_closed" CHECK (("repairs"."closed_on" is not null) = ("repairs"."status" in ('released', 'scrapped')))
);
--> statement-breakpoint
ALTER TABLE "repair_entries" ADD CONSTRAINT "repair_entries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repair_entries" ADD CONSTRAINT "repair_entries_repair_fk" FOREIGN KEY ("company_id","repair_id") REFERENCES "public"."repairs"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repair_entries" ADD CONSTRAINT "repair_entries_user_fk" FOREIGN KEY ("company_id","user_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repair_entries" ADD CONSTRAINT "repair_entries_receipt_fk" FOREIGN KEY ("company_id","receipt_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_vehicle_fk" FOREIGN KEY ("company_id","vehicle_id") REFERENCES "public"."vehicles"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_device_fk" FOREIGN KEY ("company_id","device_id") REFERENCES "public"."devices"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_article_fk" FOREIGN KEY ("company_id","article_id") REFERENCES "public"."articles"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_order_fk" FOREIGN KEY ("company_id","order_id") REFERENCES "public"."orders"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_deadline_fk" FOREIGN KEY ("company_id","deadline_id") REFERENCES "public"."deadlines"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_photo_fk" FOREIGN KEY ("company_id","photo_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repairs" ADD CONSTRAINT "repairs_reported_by_fk" FOREIGN KEY ("company_id","reported_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "repair_entries_company_id_repair_id_index" ON "repair_entries" USING btree ("company_id","repair_id");--> statement-breakpoint
CREATE INDEX "repairs_company_id_closed_on_index" ON "repairs" USING btree ("company_id","closed_on");--> statement-breakpoint
CREATE INDEX "repairs_company_id_vehicle_id_index" ON "repairs" USING btree ("company_id","vehicle_id");--> statement-breakpoint
CREATE INDEX "repairs_company_id_device_id_index" ON "repairs" USING btree ("company_id","device_id");--> statement-breakpoint
CREATE INDEX "repairs_company_id_article_id_index" ON "repairs" USING btree ("company_id","article_id");--> statement-breakpoint
CREATE INDEX "repairs_company_id_order_id_index" ON "repairs" USING btree ("company_id","order_id");--> statement-breakpoint
CREATE INDEX "repairs_company_id_deadline_id_index" ON "repairs" USING btree ("company_id","deadline_id");