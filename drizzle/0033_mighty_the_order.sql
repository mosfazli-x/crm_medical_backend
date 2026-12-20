CREATE TABLE "patient_clinical_summaries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"summary" text NOT NULL,
	"provider" varchar(50) DEFAULT 'gemini' NOT NULL,
	"model" varchar(100) NOT NULL,
	"language" varchar(10) DEFAULT 'fa' NOT NULL,
	"prompt_version" varchar(20) DEFAULT '1.0.0' NOT NULL,
	"input_hash" varchar(64) NOT NULL,
	"generated_at" timestamp DEFAULT now() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "patient_clinical_summaries_patient_id_unique" UNIQUE("patient_id")
);
--> statement-breakpoint
ALTER TABLE "patient_clinical_summaries" ADD CONSTRAINT "patient_clinical_summaries_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;