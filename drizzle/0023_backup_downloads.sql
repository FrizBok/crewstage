CREATE TABLE "auth"."backup_downloads" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"account_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"size" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth"."backup_downloads" ADD CONSTRAINT "backup_downloads_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "auth"."accounts"("id") ON DELETE cascade ON UPDATE no action;