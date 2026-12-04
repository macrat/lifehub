CREATE TABLE "climate_meters" (
	"device_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"near_lemon" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "climate_readings" (
	"device_id" text NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	"temperature" double precision NOT NULL,
	"humidity" integer NOT NULL,
	CONSTRAINT "climate_readings_device_id_read_at_pk" PRIMARY KEY("device_id","read_at")
);
--> statement-breakpoint
ALTER TABLE "climate_readings" ADD CONSTRAINT "climate_readings_device_id_climate_meters_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."climate_meters"("device_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "climate_meters_near_lemon" ON "climate_meters" USING btree ("near_lemon") WHERE "climate_meters"."near_lemon";