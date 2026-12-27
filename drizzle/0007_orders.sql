CREATE TYPE "public"."order_kind" AS ENUM('event', 'rental');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('tentative', 'confirmed', 'cancelled');--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"article_id" uuid,
	"case_id" uuid,
	"quantity" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_article_unique" UNIQUE("company_id","order_id","article_id"),
	CONSTRAINT "bookings_case_unique" UNIQUE("company_id","order_id","case_id"),
	CONSTRAINT "bookings_target" CHECK (num_nonnulls("bookings"."article_id", "bookings"."case_id") = 1),
	CONSTRAINT "bookings_quantity" CHECK ("bookings"."quantity" > 0 and ("bookings"."case_id" is null or "bookings"."quantity" = 1))
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"contact" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"street" text DEFAULT '' NOT NULL,
	"postal_code" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_company_id_id_unique" UNIQUE("company_id","id")
);
--> statement-breakpoint
CREATE TABLE "issued_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"article_id" uuid,
	"device_id" uuid,
	"case_id" uuid,
	"in_case_id" uuid,
	"quantity" integer DEFAULT 1 NOT NULL,
	"returned" integer DEFAULT 0 NOT NULL,
	"lost" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issued_items_device_unique" UNIQUE("company_id","order_id","device_id"),
	CONSTRAINT "issued_items_case_unique" UNIQUE("company_id","order_id","case_id"),
	CONSTRAINT "issued_items_target" CHECK (num_nonnulls("issued_items"."article_id", "issued_items"."case_id") = 1
        and ("issued_items"."device_id" is null or "issued_items"."article_id" is not null)
        and ("issued_items"."in_case_id" is null or "issued_items"."case_id" is null)),
	CONSTRAINT "issued_items_quantity" CHECK ("issued_items"."quantity" > 0 and "issued_items"."returned" >= 0 and "issued_items"."lost" >= 0
        and "issued_items"."returned" + "issued_items"."lost" <= "issued_items"."quantity"
        and ("issued_items"."quantity" = 1 or num_nonnulls("issued_items"."device_id", "issued_items"."case_id") = 0))
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"kind" "order_kind" NOT NULL,
	"status" "order_status" DEFAULT 'tentative' NOT NULL,
	"customer_id" uuid,
	"place" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"starts_on" date NOT NULL,
	"starts_at" time NOT NULL,
	"ends_on" date NOT NULL,
	"ends_at" time NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "orders_number_unique" UNIQUE("company_id","number"),
	CONSTRAINT "orders_period" CHECK (("orders"."starts_on", "orders"."starts_at") <= ("orders"."ends_on", "orders"."ends_at"))
);
--> statement-breakpoint
DROP INDEX "cases_name_unique";--> statement-breakpoint
ALTER TABLE "cases" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_order_fk" FOREIGN KEY ("company_id","order_id") REFERENCES "public"."orders"("company_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_article_fk" FOREIGN KEY ("company_id","article_id") REFERENCES "public"."articles"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_case_fk" FOREIGN KEY ("company_id","case_id") REFERENCES "public"."cases"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_items" ADD CONSTRAINT "issued_items_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_items" ADD CONSTRAINT "issued_items_order_fk" FOREIGN KEY ("company_id","order_id") REFERENCES "public"."orders"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_items" ADD CONSTRAINT "issued_items_article_fk" FOREIGN KEY ("company_id","article_id") REFERENCES "public"."articles"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_items" ADD CONSTRAINT "issued_items_device_fk" FOREIGN KEY ("company_id","device_id") REFERENCES "public"."devices"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_items" ADD CONSTRAINT "issued_items_case_fk" FOREIGN KEY ("company_id","case_id") REFERENCES "public"."cases"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_items" ADD CONSTRAINT "issued_items_in_case_fk" FOREIGN KEY ("company_id","in_case_id") REFERENCES "public"."cases"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_fk" FOREIGN KEY ("company_id","customer_id") REFERENCES "public"."customers"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_company_id_article_id_index" ON "bookings" USING btree ("company_id","article_id");--> statement-breakpoint
CREATE INDEX "bookings_company_id_case_id_index" ON "bookings" USING btree ("company_id","case_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customers_name_unique" ON "customers" USING btree ("company_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "issued_items_quantity_unique" ON "issued_items" USING btree ("company_id","order_id","article_id",coalesce("in_case_id", "order_id")) WHERE "issued_items"."device_id" is null and "issued_items"."article_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "issued_items_device_out" ON "issued_items" USING btree ("company_id","device_id") WHERE "issued_items"."returned" + "issued_items"."lost" < "issued_items"."quantity";--> statement-breakpoint
CREATE UNIQUE INDEX "issued_items_case_out" ON "issued_items" USING btree ("company_id","case_id") WHERE "issued_items"."returned" + "issued_items"."lost" < "issued_items"."quantity";--> statement-breakpoint
CREATE INDEX "issued_items_company_id_article_id_index" ON "issued_items" USING btree ("company_id","article_id");--> statement-breakpoint
CREATE INDEX "orders_company_id_ends_on_index" ON "orders" USING btree ("company_id","ends_on");--> statement-breakpoint
CREATE UNIQUE INDEX "cases_name_unique" ON "cases" USING btree ("company_id",lower("name")) WHERE "cases"."active";