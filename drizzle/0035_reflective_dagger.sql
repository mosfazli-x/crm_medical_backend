ALTER TABLE "visit_diagnoses" ADD COLUMN "original_text" text;--> statement-breakpoint
ALTER TABLE "visit_diagnoses" ADD COLUMN "coding_source" varchar(20) DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "visit_diagnoses" ADD COLUMN "coding_meta" jsonb;--> statement-breakpoint
ALTER TABLE "visit_diagnoses" ADD CONSTRAINT "chk_visit_diagnoses_coding_source" CHECK ("visit_diagnoses"."coding_source" IN ('manual', 'icd_search', 'ai_assisted'));