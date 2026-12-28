ALTER TABLE "articles" ADD COLUMN "counted_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "missing" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_counted" CHECK ("articles"."missing" >= 0 and ("articles"."kind" = 'device' or (not "articles"."counted_only" and "articles"."missing" = 0)));