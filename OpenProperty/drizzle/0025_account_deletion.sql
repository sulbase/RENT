ALTER TABLE "organizations" ADD COLUMN "deletion_scheduled_for" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE "account_deletion_requests" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"canceled_at" timestamp with time zone,
	CONSTRAINT "account_deletion_requests_kind" CHECK ("account_deletion_requests"."kind" in ('staff', 'portal_tenant'))
);
--> statement-breakpoint
CREATE INDEX "idx_account_deletion_due" ON "account_deletion_requests" USING btree ("scheduled_for") WHERE "canceled_at" IS NULL;
