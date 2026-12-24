CREATE TABLE "member_properties" (
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_properties_organization_id_user_id_property_id_pk" PRIMARY KEY("organization_id","user_id","property_id")
);
--> statement-breakpoint
ALTER TABLE "member_properties" ADD CONSTRAINT "member_properties_org_user_fk" FOREIGN KEY ("organization_id","user_id") REFERENCES "public"."memberships"("organization_id","user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "member_properties" ADD CONSTRAINT "member_properties_property_org_fk" FOREIGN KEY ("property_id","organization_id") REFERENCES "public"."properties"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "idx_member_properties_org_user" ON "member_properties" USING btree ("organization_id","user_id");
