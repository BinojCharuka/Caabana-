CREATE TABLE "admin_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_id" uuid NOT NULL,
	"session_token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "login_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identifier_hash" text NOT NULL,
	"source_hash" text NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"succeeded" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "singleton_key" varchar(16) DEFAULT 'primary' NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_id_admins_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "admin_sessions_token_hash_uq" ON "admin_sessions" USING btree ("session_token_hash");--> statement-breakpoint
CREATE INDEX "admin_sessions_expiry_idx" ON "admin_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "admin_sessions_admin_idx" ON "admin_sessions" USING btree ("admin_id");--> statement-breakpoint
CREATE INDEX "login_attempts_identifier_time_idx" ON "login_attempts" USING btree ("identifier_hash","attempted_at");--> statement-breakpoint
CREATE INDEX "login_attempts_source_time_idx" ON "login_attempts" USING btree ("source_hash","attempted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "admins_singleton_uq" ON "admins" USING btree ("singleton_key");--> statement-breakpoint
CREATE INDEX "booking_holds_cabin_dates_idx" ON "booking_holds" USING btree ("cabin_id","check_in","check_out");--> statement-breakpoint
ALTER TABLE "admins" ADD CONSTRAINT "admins_role_admin_ck" CHECK ("admins"."role" = 'ADMIN');--> statement-breakpoint
ALTER TABLE "admins" ADD CONSTRAINT "admins_singleton_primary_ck" CHECK ("admins"."singleton_key" = 'primary');--> statement-breakpoint
ALTER TABLE "booking_holds" ADD CONSTRAINT "booking_holds_date_range_ck" CHECK ("booking_holds"."check_out" > "booking_holds"."check_in");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_date_range_ck" CHECK ("bookings"."check_out" > "bookings"."check_in");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_guests_positive_ck" CHECK ("bookings"."guests" > 0);--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_amounts_nonnegative_ck" CHECK ("bookings"."total_amount_minor" >= 0 AND "bookings"."deposit_amount_minor" >= 0 AND "bookings"."deposit_amount_minor" <= "bookings"."total_amount_minor");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive_ck" CHECK ("payments"."amount_minor" > 0);
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS "btree_gist";
--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_confirmed_no_overlap_excl"
  EXCLUDE USING gist (
    "cabin_id" WITH =,
    daterange("check_in", "check_out", '[)') WITH &&
  ) WHERE ("status" = 'confirmed');
--> statement-breakpoint
ALTER TABLE "booking_holds" ADD CONSTRAINT "booking_holds_no_overlap_excl"
  EXCLUDE USING gist (
    "cabin_id" WITH =,
    daterange("check_in", "check_out", '[)') WITH &&
  );
