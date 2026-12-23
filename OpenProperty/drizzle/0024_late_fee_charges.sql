ALTER TABLE "rent_charges" DROP CONSTRAINT "rent_charges_kind";
--> statement-breakpoint
ALTER TABLE "rent_charges" ADD CONSTRAINT "rent_charges_kind" CHECK ("rent_charges"."kind" in ('rent', 'parking', 'late_fee'));
