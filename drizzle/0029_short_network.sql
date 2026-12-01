ALTER TABLE "users" DROP CONSTRAINT "chk_role_values";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "permission_overrides" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "chk_role_values" CHECK ("users"."role" IN ('admin_doctor', 'doctor', 'lab', 'pharmacy', 'patient', 'clinic_staff', 'receptionist'));