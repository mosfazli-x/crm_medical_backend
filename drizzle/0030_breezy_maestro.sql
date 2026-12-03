ALTER TABLE "lab_results" ADD COLUMN "is_critical" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lab_results" ADD COLUMN "critical_acknowledged_at" timestamp;--> statement-breakpoint
ALTER TABLE "lab_results" ADD COLUMN "critical_acknowledged_by" uuid;--> statement-breakpoint
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_critical_acknowledged_by_users_id_fk" FOREIGN KEY ("critical_acknowledged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lab_results_critical" ON "lab_results" ("is_critical") WHERE "is_critical" = true AND "critical_acknowledged_at" IS NULL;