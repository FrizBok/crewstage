CREATE TABLE "label_sizes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"width" numeric(4, 1) NOT NULL,
	"height" numeric(4, 1) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "label_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"width" numeric(4, 1) NOT NULL,
	"height" numeric(4, 1) NOT NULL,
	"margin" numeric(4, 1) NOT NULL,
	"dpi" integer NOT NULL,
	"blocks" jsonb NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "label_sizes" ADD CONSTRAINT "label_sizes_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "label_templates" ADD CONSTRAINT "label_templates_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "label_sizes_company_id_index" ON "label_sizes" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX "label_templates_company_id_index" ON "label_templates" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "label_templates_default_unique" ON "label_templates" USING btree ("company_id") WHERE "label_templates"."is_default";