CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"tickets" integer NOT NULL,
	"unit_price_paise" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"released_at" timestamp with time zone,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "reservations_tickets_check" CHECK ("reservations"."tickets" >= 1),
	CONSTRAINT "reservations_unit_price_check" CHECK ("reservations"."unit_price_paise" BETWEEN 1 AND 10000000),
	CONSTRAINT "reservations_terminal_state_check" CHECK (NOT ("reservations"."released_at" IS NOT NULL AND "reservations"."consumed_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "reservation_id" uuid;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reservations_event_live_idx" ON "reservations" USING btree ("event_id","expires_at") WHERE "reservations"."released_at" IS NULL AND "reservations"."consumed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "reservations_user_created_at_idx" ON "reservations" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_reservation_idx" ON "bookings" USING btree ("reservation_id");