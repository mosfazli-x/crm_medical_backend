CREATE TABLE "lab_intelligence_analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"result_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"input_fingerprint" varchar(64) NOT NULL,
	"context" jsonb NOT NULL,
	"deterministic" jsonb NOT NULL,
	"ai_status" varchar(20) DEFAULT 'not_needed' NOT NULL,
	"ai_provider" varchar(50),
	"ai_model" varchar(120),
	"prompt_version" varchar(40) NOT NULL,
	"ai_interpretation" jsonb,
	"report" jsonb NOT NULL,
	"doctor_note" text,
	"status" varchar(30) DEFAULT 'pending_review' NOT NULL,
	"reviewed_by_id" uuid,
	"reviewed_at" timestamp,
	"approved_by_id" uuid,
	"approved_at" timestamp,
	"dismissal_reason" text,
	"generated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lab_intelligence_analyses" ADD CONSTRAINT "lab_intelligence_analyses_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_intelligence_analyses" ADD CONSTRAINT "lab_intelligence_analyses_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_intelligence_analyses" ADD CONSTRAINT "lab_intelligence_analyses_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lab_intelligence_analyses_patient" ON "lab_intelligence_analyses" ("patient_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lab_intelligence_analyses_status" ON "lab_intelligence_analyses" ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lab_intelligence_analyses_fingerprint" ON "lab_intelligence_analyses" ("patient_id", "input_fingerprint");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lab_intelligence_analyses_created" ON "lab_intelligence_analyses" ("patient_id", "created_at");