CREATE TYPE "public"."deadline_kind" AS ENUM('hu', 'sp', 'uvv', 'service', 'tires', 'insurance', 'leasing_end', 'rental_end', 'electrical', 'rigging', 'maintenance', 'other');--> statement-breakpoint
CREATE TYPE "public"."vehicle_entry_kind" AS ENUM('odometer', 'fuel', 'repair', 'insurance', 'tax', 'toll', 'leasing', 'other');--> statement-breakpoint
CREATE TYPE "public"."vehicle_kind" AS ENUM('car', 'van', 'truck', 'trailer', 'other');--> statement-breakpoint
CREATE TYPE "public"."vehicle_ownership" AS ENUM('own', 'leased', 'rented');--> statement-breakpoint
CREATE TABLE "deadline_checks" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"deadline_id" uuid NOT NULL,
	"due_on" date NOT NULL,
	"done_on" date NOT NULL,
	"passed" boolean NOT NULL,
	"inspector" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"report_file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deadline_checks_company_id_id_unique" UNIQUE("company_id","id")
);
--> statement-breakpoint
CREATE TABLE "deadlines" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"vehicle_id" uuid,
	"device_id" uuid,
	"article_id" uuid,
	"kind" "deadline_kind" NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"due_on" date NOT NULL,
	"interval_months" integer,
	"remind_days" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"closed_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deadlines_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "deadlines_target" CHECK (num_nonnulls("deadlines"."vehicle_id", "deadlines"."device_id", "deadlines"."article_id") = 1),
	CONSTRAINT "deadlines_title" CHECK (("deadlines"."kind" = 'other') = ("deadlines"."title" <> '')),
	CONSTRAINT "deadlines_interval" CHECK ("deadlines"."interval_months" > 0 and "deadlines"."remind_days" >= 0)
);
--> statement-breakpoint
CREATE TABLE "vehicle_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"kind" "vehicle_entry_kind" NOT NULL,
	"entered_on" date NOT NULL,
	"odometer_km" integer,
	"amount_cents" integer,
	"liters" numeric(7, 2),
	"note" text DEFAULT '' NOT NULL,
	"receipt_file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_entries_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "vehicle_entries_values" CHECK (("vehicle_entries"."kind" = 'odometer') = ("vehicle_entries"."amount_cents" is null)
        and ("vehicle_entries"."kind" <> 'odometer' or "vehicle_entries"."odometer_km" is not null)
        and ("vehicle_entries"."liters" is null or ("vehicle_entries"."kind" = 'fuel' and "vehicle_entries"."liters" > 0))
        and ("vehicle_entries"."amount_cents" is null or "vehicle_entries"."amount_cents" >= 0)
        and ("vehicle_entries"."odometer_km" is null or "vehicle_entries"."odometer_km" >= 0))
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"license_plate" text DEFAULT '' NOT NULL,
	"kind" "vehicle_kind" NOT NULL,
	"ownership" "vehicle_ownership" DEFAULT 'own' NOT NULL,
	"condition" "device_condition" DEFAULT 'ok' NOT NULL,
	"payload_kg" integer,
	"load_length_cm" integer,
	"load_width_cm" integer,
	"load_height_cm" integer,
	"license_class" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"registration_file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicles_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "vehicles_measures" CHECK (least("vehicles"."payload_kg", "vehicles"."load_length_cm", "vehicles"."load_width_cm", "vehicles"."load_height_cm") > 0)
);
--> statement-breakpoint
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_target";--> statement-breakpoint
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_quantity";--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "vehicle_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "driver_id" uuid;--> statement-breakpoint
ALTER TABLE "deadline_checks" ADD CONSTRAINT "deadline_checks_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadline_checks" ADD CONSTRAINT "deadline_checks_deadline_fk" FOREIGN KEY ("company_id","deadline_id") REFERENCES "public"."deadlines"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadline_checks" ADD CONSTRAINT "deadline_checks_report_fk" FOREIGN KEY ("company_id","report_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_vehicle_fk" FOREIGN KEY ("company_id","vehicle_id") REFERENCES "public"."vehicles"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_device_fk" FOREIGN KEY ("company_id","device_id") REFERENCES "public"."devices"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_article_fk" FOREIGN KEY ("company_id","article_id") REFERENCES "public"."articles"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_entries" ADD CONSTRAINT "vehicle_entries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_entries" ADD CONSTRAINT "vehicle_entries_vehicle_fk" FOREIGN KEY ("company_id","vehicle_id") REFERENCES "public"."vehicles"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_entries" ADD CONSTRAINT "vehicle_entries_receipt_fk" FOREIGN KEY ("company_id","receipt_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_registration_fk" FOREIGN KEY ("company_id","registration_file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deadline_checks_company_id_deadline_id_index" ON "deadline_checks" USING btree ("company_id","deadline_id");--> statement-breakpoint
CREATE INDEX "deadline_checks_company_id_report_file_id_index" ON "deadline_checks" USING btree ("company_id","report_file_id");--> statement-breakpoint
CREATE UNIQUE INDEX "deadlines_open_unique" ON "deadlines" USING btree ("company_id",coalesce("vehicle_id", "device_id", "article_id"),"kind",lower("title")) WHERE "deadlines"."closed_on" is null;--> statement-breakpoint
CREATE INDEX "deadlines_company_id_due_on_index" ON "deadlines" USING btree ("company_id","due_on");--> statement-breakpoint
CREATE INDEX "vehicle_entries_company_id_vehicle_id_entered_on_index" ON "vehicle_entries" USING btree ("company_id","vehicle_id","entered_on");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicles_name_unique" ON "vehicles" USING btree ("company_id",lower("name")) WHERE "vehicles"."condition" <> 'retired';--> statement-breakpoint
CREATE UNIQUE INDEX "vehicles_license_plate_unique" ON "vehicles" USING btree ("company_id","license_plate") WHERE "vehicles"."license_plate" <> '' and "vehicles"."condition" <> 'retired';--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_vehicle_fk" FOREIGN KEY ("company_id","vehicle_id") REFERENCES "public"."vehicles"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_driver_fk" FOREIGN KEY ("company_id","driver_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_company_id_vehicle_id_index" ON "bookings" USING btree ("company_id","vehicle_id");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_vehicle_unique" UNIQUE("company_id","order_id","vehicle_id");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_target" CHECK (num_nonnulls("bookings"."article_id", "bookings"."case_id", "bookings"."vehicle_id") = 1
        and ("bookings"."driver_id" is null or "bookings"."vehicle_id" is not null));--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_quantity" CHECK ("bookings"."quantity" > 0 and ("bookings"."article_id" is not null or "bookings"."quantity" = 1));