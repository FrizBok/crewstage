CREATE TYPE "public"."taxation" AS ENUM('standard', 'small_business');--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "taxation" "taxation" DEFAULT 'standard' NOT NULL;