CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(30) NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"venue" varchar(120) NOT NULL,
	"city" varchar(80) NOT NULL,
	"category" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"price_paise" integer NOT NULL,
	"capacity" integer NOT NULL,
	"image_url" varchar(2048),
	"is_featured" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_code_normalized_check" CHECK ("events"."code" = upper(btrim("events"."code"))),
	CONSTRAINT "events_description_len_check" CHECK (char_length("events"."description") <= 4000),
	CONSTRAINT "events_category_check" CHECK ("events"."category" IN ('concert', 'comedy', 'sports', 'conference', 'theatre', 'workshop')),
	CONSTRAINT "events_price_check" CHECK ("events"."price_paise" BETWEEN 1 AND 10000000),
	CONSTRAINT "events_capacity_check" CHECK ("events"."capacity" BETWEEN 0 AND 100000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "events_code_idx" ON "events" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "events_single_featured_idx" ON "events" USING btree ("is_featured") WHERE "events"."is_featured" = true;--> statement-breakpoint
CREATE INDEX "events_starts_at_idx" ON "events" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "events_city_lower_idx" ON "events" USING btree (lower("city"));--> statement-breakpoint
CREATE INDEX "events_category_idx" ON "events" USING btree ("category");