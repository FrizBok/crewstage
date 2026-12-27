CREATE TYPE "public"."absence_kind" AS ENUM('vacation', 'sick', 'other');--> statement-breakpoint
CREATE TYPE "public"."absence_status" AS ENUM('requested', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."employment_kind" AS ENUM('employee', 'temporary', 'freelance');--> statement-breakpoint
CREATE TYPE "public"."rate_unit" AS ENUM('hour', 'day');--> statement-breakpoint
ALTER TYPE "public"."deadline_kind" ADD VALUE 'license_check';--> statement-breakpoint
ALTER TYPE "public"."deadline_kind" ADD VALUE 'briefing';--> statement-breakpoint
ALTER TYPE "public"."deadline_kind" ADD VALUE 'certificate';--> statement-breakpoint
CREATE TABLE "absences" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "absence_kind" NOT NULL,
	"status" "absence_status" NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"decided_by" uuid,
	"answer" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "absences_period" CHECK ("absences"."starts_on" <= "absences"."ends_on")
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"employment" "employment_kind" DEFAULT 'employee' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"street" text DEFAULT '' NOT NULL,
	"postal_code" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"emergency_contact" text DEFAULT '' NOT NULL,
	"started_on" date,
	"ended_on" date,
	"license_classes" text[] DEFAULT '{}' NOT NULL,
	"rate_cents" integer,
	"rate_unit" "rate_unit" DEFAULT 'hour' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employees_user_unique" UNIQUE("company_id","user_id"),
	CONSTRAINT "employees_rate" CHECK ("employees"."rate_cents" >= 0),
	CONSTRAINT "employees_period" CHECK ("employees"."started_on" <= "employees"."ended_on")
);
--> statement-breakpoint
CREATE TABLE "qualifications" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qualifications_user_id_unique" UNIQUE("company_id","user_id","id")
);
--> statement-breakpoint
CREATE TABLE "time_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"break_minutes" integer DEFAULT 0 NOT NULL,
	"paused_at" timestamp with time zone,
	"order_id" uuid,
	"repair_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"approved_at" timestamp with time zone,
	"approved_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_entries_period" CHECK ("time_entries"."ended_at" > "time_entries"."started_at" and "time_entries"."break_minutes" >= 0
        and make_interval(mins => "time_entries"."break_minutes") < "time_entries"."ended_at" - "time_entries"."started_at"),
	CONSTRAINT "time_entries_paused" CHECK ("time_entries"."paused_at" is null or "time_entries"."ended_at" is null),
	CONSTRAINT "time_entries_purpose" CHECK (num_nonnulls("time_entries"."order_id", "time_entries"."repair_id") <= 1),
	CONSTRAINT "time_entries_approved" CHECK (("time_entries"."approved_at" is null) = ("time_entries"."approved_by" is null)
        and ("time_entries"."approved_at" is null or "time_entries"."ended_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_target";--> statement-breakpoint
ALTER TABLE "deadlines" DROP CONSTRAINT "deadlines_target";--> statement-breakpoint
ALTER TABLE "deadlines" DROP CONSTRAINT "deadlines_title";--> statement-breakpoint
DROP INDEX "deadlines_open_unique";--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "job" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "deadlines" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "deadlines" ADD COLUMN "qualification_id" uuid;--> statement-breakpoint
ALTER TABLE "absences" ADD CONSTRAINT "absences_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absences" ADD CONSTRAINT "absences_user_fk" FOREIGN KEY ("company_id","user_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absences" ADD CONSTRAINT "absences_decided_by_fk" FOREIGN KEY ("company_id","decided_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_user_fk" FOREIGN KEY ("company_id","user_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_user_fk" FOREIGN KEY ("company_id","user_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_file_fk" FOREIGN KEY ("company_id","file_id") REFERENCES "public"."files"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_user_fk" FOREIGN KEY ("company_id","user_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_order_fk" FOREIGN KEY ("company_id","order_id") REFERENCES "public"."orders"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_repair_fk" FOREIGN KEY ("company_id","repair_id") REFERENCES "public"."repairs"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_approved_by_fk" FOREIGN KEY ("company_id","approved_by") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "absences_company_id_user_id_starts_on_index" ON "absences" USING btree ("company_id","user_id","starts_on");--> statement-breakpoint
CREATE INDEX "absences_company_id_ends_on_index" ON "absences" USING btree ("company_id","ends_on");--> statement-breakpoint
CREATE UNIQUE INDEX "qualifications_name_unique" ON "qualifications" USING btree ("company_id","user_id",lower("name"));--> statement-breakpoint
CREATE INDEX "time_entries_company_id_user_id_started_at_index" ON "time_entries" USING btree ("company_id","user_id","started_at");--> statement-breakpoint
CREATE INDEX "time_entries_company_id_order_id_index" ON "time_entries" USING btree ("company_id","order_id");--> statement-breakpoint
CREATE INDEX "time_entries_company_id_repair_id_index" ON "time_entries" USING btree ("company_id","repair_id");--> statement-breakpoint
CREATE UNIQUE INDEX "time_entries_running_unique" ON "time_entries" USING btree ("company_id","user_id") WHERE "time_entries"."ended_at" is null;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_fk" FOREIGN KEY ("company_id","user_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_user_fk" FOREIGN KEY ("company_id","user_id") REFERENCES "public"."users"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_qualification_fk" FOREIGN KEY ("company_id","user_id","qualification_id") REFERENCES "public"."qualifications"("company_id","user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_company_id_user_id_index" ON "bookings" USING btree ("company_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "deadlines_open_unique" ON "deadlines" USING btree ("company_id",coalesce("vehicle_id", "device_id", "article_id", "user_id"),"kind",lower("title")) WHERE "deadlines"."closed_on" is null;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_unique" UNIQUE("company_id","order_id","user_id");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_target" CHECK (num_nonnulls("bookings"."article_id", "bookings"."case_id", "bookings"."vehicle_id", "bookings"."user_id") = 1
        and ("bookings"."driver_id" is null or "bookings"."vehicle_id" is not null)
        and ("bookings"."job" = '' or "bookings"."user_id" is not null));--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_target" CHECK (num_nonnulls("deadlines"."vehicle_id", "deadlines"."device_id", "deadlines"."article_id", "deadlines"."user_id") = 1
        and ("deadlines"."qualification_id" is null or "deadlines"."user_id" is not null));--> statement-breakpoint
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_title" CHECK ("deadlines"."kind" <> 'other' or "deadlines"."title" <> '');