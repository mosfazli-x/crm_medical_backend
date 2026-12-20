CREATE TABLE "visit_scribe_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visit_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"created_by_id" uuid,
	"status" varchar(24) DEFAULT 'consented' NOT NULL,
	"language" varchar(10) DEFAULT 'fa' NOT NULL,
	"consent_confirmed" boolean DEFAULT false NOT NULL,
	"consent_confirmed_at" timestamp NOT NULL,
	"consent_confirmed_by_id" uuid,
	"audio_path" varchar(500),
	"audio_mime_type" varchar(100),
	"audio_size_bytes" integer,
	"audio_duration_ms" integer,
	"audio_retention_until" timestamp,
	"audio_deleted_at" timestamp,
	"stt_provider" varchar(40),
	"stt_model" varchar(120),
	"stt_duration_ms" integer,
	"detected_language" varchar(40),
	"transcript" text,
	"original_transcript" text,
	"transcript_segments" jsonb DEFAULT '[]'::jsonb,
	"transcribed_at" timestamp,
	"extraction_provider" varchar(40),
	"extraction_model" varchar(120),
	"extraction_prompt_version" varchar(20),
	"ai_extraction" jsonb,
	"draft" jsonb,
	"extracted_at" timestamp,
	"error_stage" varchar(20),
	"error_code" varchar(60),
	"error_message" text,
	"approved_at" timestamp,
	"approved_by_id" uuid,
	"approval_result" jsonb,
	"discarded_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "plan" text;--> statement-breakpoint
ALTER TABLE "visit_scribe_sessions" ADD CONSTRAINT "visit_scribe_sessions_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_scribe_sessions" ADD CONSTRAINT "visit_scribe_sessions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_scribe_sessions" ADD CONSTRAINT "visit_scribe_sessions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_scribe_sessions" ADD CONSTRAINT "visit_scribe_sessions_consent_confirmed_by_id_users_id_fk" FOREIGN KEY ("consent_confirmed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_scribe_sessions" ADD CONSTRAINT "visit_scribe_sessions_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_visit_scribe_sessions_visit" ON "visit_scribe_sessions" USING btree ("visit_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_visit_scribe_sessions_patient" ON "visit_scribe_sessions" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "idx_visit_scribe_sessions_status" ON "visit_scribe_sessions" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_visit_scribe_sessions_approved_visit" ON "visit_scribe_sessions" USING btree ("visit_id") WHERE "visit_scribe_sessions"."status" = 'approved';