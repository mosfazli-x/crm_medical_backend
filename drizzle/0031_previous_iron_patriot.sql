CREATE TABLE "clinic_rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"location" varchar(200),
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credit_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"credit_number" varchar(40) NOT NULL,
	"invoice_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"reason" text NOT NULL,
	"status" varchar(20) DEFAULT 'issued' NOT NULL,
	"issued_at" timestamp DEFAULT now() NOT NULL,
	"applied_at" timestamp,
	"created_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "credit_notes_credit_number_unique" UNIQUE("credit_number"),
	CONSTRAINT "chk_credit_notes_status" CHECK ("credit_notes"."status" IN ('issued', 'applied', 'void')),
	CONSTRAINT "chk_credit_notes_amount" CHECK ("credit_notes"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "drug_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"alias" varchar(150) NOT NULL,
	"generic_name" varchar(150) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drug_interactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"drug_a" varchar(150) NOT NULL,
	"drug_b" varchar(150) NOT NULL,
	"severity" varchar(20) NOT NULL,
	"description" text NOT NULL,
	"recommendation" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_drug_interactions_severity" CHECK ("drug_interactions"."severity" IN ('minor', 'moderate', 'major', 'contraindicated'))
);
--> statement-breakpoint
CREATE TABLE "goods_receipt_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receipt_id" uuid NOT NULL,
	"purchase_order_item_id" uuid,
	"product_id" uuid NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"unit_cost" numeric(12, 2) NOT NULL,
	"batch_number" varchar(80),
	"lot_number" varchar(80),
	"expiry_date" date,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_goods_receipt_items_quantity" CHECK ("goods_receipt_items"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "goods_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receipt_number" varchar(40) NOT NULL,
	"purchase_order_id" uuid,
	"supplier_id" uuid NOT NULL,
	"received_date" date NOT NULL,
	"supplier_invoice_number" varchar(80),
	"supplier_invoice_date" date,
	"invoice_amount" numeric(14, 2),
	"total_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"received_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "goods_receipts_receipt_number_unique" UNIQUE("receipt_number")
);
--> statement-breakpoint
CREATE TABLE "icd_codes" (
	"code" varchar(10) PRIMARY KEY NOT NULL,
	"title" varchar(500) NOT NULL,
	"title_fa" varchar(500),
	"chapter" varchar(200),
	"category" varchar(100),
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "insurance_claim_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"claim_id" uuid NOT NULL,
	"billing_record_id" uuid,
	"invoice_item_id" uuid,
	"service_code" varchar(50),
	"description" varchar(500) NOT NULL,
	"service_date" date,
	"amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"claimed_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"approved_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"patient_share_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"status" varchar(25) DEFAULT 'pending' NOT NULL,
	"rejection_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_insurance_claim_items_status" CHECK ("insurance_claim_items"."status" IN ('pending', 'approved', 'partially_approved', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "insurance_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"claim_number" varchar(40) NOT NULL,
	"patient_id" uuid NOT NULL,
	"policy_id" uuid,
	"provider_id" uuid NOT NULL,
	"invoice_id" uuid,
	"status" varchar(25) DEFAULT 'draft' NOT NULL,
	"service_date_from" date,
	"service_date_to" date,
	"total_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"claimed_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"approved_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"rejected_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"patient_share_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"deductible_applied" numeric(14, 2) DEFAULT '0' NOT NULL,
	"submitted_at" timestamp,
	"responded_at" timestamp,
	"settled_at" timestamp,
	"rejection_reason" text,
	"notes" text,
	"created_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "insurance_claims_claim_number_unique" UNIQUE("claim_number"),
	CONSTRAINT "chk_insurance_claims_status" CHECK ("insurance_claims"."status" IN ('draft', 'submitted', 'under_review', 'approved', 'partially_approved', 'rejected', 'settled', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "insurance_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"code" varchar(50),
	"coverage_rate" numeric(5, 2) DEFAULT '0' NOT NULL,
	"copayment_rate" numeric(5, 2) DEFAULT '0' NOT NULL,
	"deductible_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"max_coverage_amount" numeric(14, 2),
	"valid_from" date,
	"valid_to" date,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_insurance_plans_coverage" CHECK ("insurance_plans"."coverage_rate" >= 0 AND "insurance_plans"."coverage_rate" <= 100),
	CONSTRAINT "chk_insurance_plans_copayment" CHECK ("insurance_plans"."copayment_rate" >= 0 AND "insurance_plans"."copayment_rate" <= 100)
);
--> statement-breakpoint
CREATE TABLE "insurance_providers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(200) NOT NULL,
	"code" varchar(50),
	"type" varchar(30) DEFAULT 'basic' NOT NULL,
	"contact_name" varchar(150),
	"phone" varchar(30),
	"email" varchar(200),
	"address" text,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_insurance_providers_type" CHECK ("insurance_providers"."type" IN ('basic', 'supplementary', 'other'))
);
--> statement-breakpoint
CREATE TABLE "insurance_settlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"claim_id" uuid NOT NULL,
	"provider_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"received_at" timestamp DEFAULT now() NOT NULL,
	"method" varchar(30) DEFAULT 'bank_transfer' NOT NULL,
	"reference" varchar(120),
	"notes" text,
	"recorded_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_insurance_settlements_amount" CHECK ("insurance_settlements"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "invoice_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"billing_record_id" uuid,
	"procedure_code_id" uuid,
	"description" varchar(500) NOT NULL,
	"quantity" numeric(12, 3) DEFAULT '1' NOT NULL,
	"unit_price" numeric(14, 2) NOT NULL,
	"discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"tax_rate" numeric(5, 2) DEFAULT '0' NOT NULL,
	"line_total" numeric(14, 2) DEFAULT '0' NOT NULL,
	"insurance_share_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"patient_share_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_invoice_items_quantity" CHECK ("invoice_items"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "invoice_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"method" varchar(25) DEFAULT 'cash' NOT NULL,
	"reference" varchar(120),
	"paid_at" timestamp DEFAULT now() NOT NULL,
	"notes" text,
	"recorded_by_id" uuid,
	"cashbook_entry_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_invoice_payments_amount" CHECK ("invoice_payments"."amount" > 0),
	CONSTRAINT "chk_invoice_payments_method" CHECK ("invoice_payments"."method" IN ('cash', 'card', 'bank_transfer', 'online', 'insurance', 'other'))
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_number" varchar(40) NOT NULL,
	"patient_id" uuid NOT NULL,
	"visit_id" uuid,
	"policy_id" uuid,
	"status" varchar(25) DEFAULT 'draft' NOT NULL,
	"issue_date" date NOT NULL,
	"due_date" date,
	"subtotal" numeric(14, 2) DEFAULT '0' NOT NULL,
	"discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"tax_rate" numeric(5, 2) DEFAULT '0' NOT NULL,
	"tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"insurance_share_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"patient_share_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"paid_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"refunded_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"balance_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"created_by_id" uuid,
	"voided_at" timestamp,
	"void_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_invoice_number_unique" UNIQUE("invoice_number"),
	CONSTRAINT "chk_invoices_status" CHECK ("invoices"."status" IN ('draft', 'issued', 'partially_paid', 'paid', 'void')),
	CONSTRAINT "chk_invoices_discount_percent" CHECK ("invoices"."discount_percent" >= 0 AND "invoices"."discount_percent" <= 100),
	CONSTRAINT "chk_invoices_tax_rate" CHECK ("invoices"."tax_rate" >= 0 AND "invoices"."tax_rate" <= 100)
);
--> statement-breakpoint
CREATE TABLE "patient_insurance_policies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"provider_id" uuid NOT NULL,
	"plan_id" uuid,
	"policy_number" varchar(80),
	"membership_number" varchar(80),
	"holder_name" varchar(200),
	"holder_national_id" char(10),
	"relationship" varchar(30) DEFAULT 'self' NOT NULL,
	"valid_from" date,
	"valid_to" date,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"eligibility_status" varchar(20) DEFAULT 'unknown' NOT NULL,
	"eligibility_checked_at" timestamp,
	"eligibility_notes" text,
	"is_primary" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_patient_insurance_policies_status" CHECK ("patient_insurance_policies"."status" IN ('active', 'expired', 'suspended', 'cancelled')),
	CONSTRAINT "chk_patient_insurance_policies_eligibility" CHECK ("patient_insurance_policies"."eligibility_status" IN ('unknown', 'eligible', 'ineligible'))
);
--> statement-breakpoint
CREATE TABLE "product_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"batch_number" varchar(80),
	"lot_number" varchar(80),
	"expiry_date" date,
	"quantity_received" numeric(12, 3) NOT NULL,
	"quantity_remaining" numeric(12, 3) NOT NULL,
	"unit_cost" numeric(12, 2),
	"supplier_id" uuid,
	"goods_receipt_item_id" uuid,
	"received_at" timestamp DEFAULT now() NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_product_batches_status" CHECK ("product_batches"."status" IN ('active', 'depleted', 'expired', 'damaged', 'written_off')),
	CONSTRAINT "chk_product_batches_remaining" CHECK ("product_batches"."quantity_remaining" >= 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"product_id" uuid,
	"description" varchar(500) NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"unit_cost" numeric(12, 2) NOT NULL,
	"discount_amount" numeric(12, 2) DEFAULT '0' NOT NULL,
	"tax_rate" numeric(5, 2) DEFAULT '0' NOT NULL,
	"line_total" numeric(14, 2) DEFAULT '0' NOT NULL,
	"received_quantity" numeric(12, 3) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_purchase_order_items_quantity" CHECK ("purchase_order_items"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_number" varchar(40) NOT NULL,
	"supplier_id" uuid NOT NULL,
	"status" varchar(25) DEFAULT 'draft' NOT NULL,
	"order_date" date NOT NULL,
	"expected_date" date,
	"subtotal" numeric(14, 2) DEFAULT '0' NOT NULL,
	"discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"tax_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"shipping_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"created_by_id" uuid,
	"approved_by_id" uuid,
	"approved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_orders_order_number_unique" UNIQUE("order_number"),
	CONSTRAINT "chk_purchase_orders_status" CHECK ("purchase_orders"."status" IN ('draft', 'ordered', 'partially_received', 'received', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "queue_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"visit_id" uuid,
	"appointment_id" uuid,
	"doctor_id" uuid,
	"room_id" uuid,
	"queue_date" date NOT NULL,
	"queue_number" integer NOT NULL,
	"reception_number" varchar(40) NOT NULL,
	"source" varchar(20) DEFAULT 'walk_in' NOT NULL,
	"priority" varchar(20) DEFAULT 'normal' NOT NULL,
	"status" varchar(25) DEFAULT 'waiting' NOT NULL,
	"checked_in_at" timestamp DEFAULT now() NOT NULL,
	"called_at" timestamp,
	"consultation_started_at" timestamp,
	"consultation_completed_at" timestamp,
	"checked_out_at" timestamp,
	"notes" text,
	"created_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_queue_entries_status" CHECK ("queue_entries"."status" IN ('waiting', 'called', 'in_consultation', 'completed', 'checked_out', 'no_show', 'cancelled')),
	CONSTRAINT "chk_queue_entries_priority" CHECK ("queue_entries"."priority" IN ('normal', 'urgent', 'emergency')),
	CONSTRAINT "chk_queue_entries_source" CHECK ("queue_entries"."source" IN ('walk_in', 'scheduled'))
);
--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"refund_number" varchar(40) NOT NULL,
	"invoice_id" uuid,
	"patient_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"method" varchar(25) DEFAULT 'cash' NOT NULL,
	"reason" text NOT NULL,
	"reference" varchar(120),
	"refunded_at" timestamp DEFAULT now() NOT NULL,
	"recorded_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "refunds_refund_number_unique" UNIQUE("refund_number"),
	CONSTRAINT "chk_refunds_amount" CHECK ("refunds"."amount" > 0),
	CONSTRAINT "chk_refunds_method" CHECK ("refunds"."method" IN ('cash', 'card', 'bank_transfer', 'online', 'insurance', 'other'))
);
--> statement-breakpoint
CREATE TABLE "stock_write_offs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid,
	"product_id" uuid NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"reason" varchar(30) NOT NULL,
	"write_off_date" date NOT NULL,
	"notes" text,
	"performed_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_stock_write_offs_reason" CHECK ("stock_write_offs"."reason" IN ('expired', 'damaged', 'lost', 'other')),
	CONSTRAINT "chk_stock_write_offs_quantity" CHECK ("stock_write_offs"."quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(255) NOT NULL,
	"code" varchar(50),
	"contact_name" varchar(150),
	"phone" varchar(30),
	"email" varchar(200),
	"address" text,
	"tax_id" varchar(50),
	"payment_terms" varchar(100),
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "treatment_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"visit_id" uuid,
	"diagnosis_id" uuid,
	"title" varchar(300) NOT NULL,
	"goals" text,
	"interventions" text,
	"medications" jsonb DEFAULT '[]'::jsonb,
	"follow_up_date" date,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"progress_notes" text,
	"created_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_treatment_plans_status" CHECK ("treatment_plans"."status" IN ('active', 'completed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "visit_diagnoses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"visit_id" uuid,
	"icd_code" varchar(10),
	"description" varchar(500),
	"diagnosis_type" varchar(20) DEFAULT 'preliminary' NOT NULL,
	"certainty" varchar(20) DEFAULT 'provisional' NOT NULL,
	"diagnosed_at" timestamp DEFAULT now() NOT NULL,
	"notes" text,
	"created_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "chk_visit_diagnoses_type" CHECK ("visit_diagnoses"."diagnosis_type" IN ('preliminary', 'final', 'secondary')),
	CONSTRAINT "chk_visit_diagnoses_certainty" CHECK ("visit_diagnoses"."certainty" IN ('provisional', 'confirmed', 'ruled_out'))
);
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "expiry_date" date;--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "chief_complaint" varchar(500);--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "history_of_present_illness" text;--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "examination" text;--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "symptoms" text;--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "findings" text;--> statement-breakpoint
ALTER TABLE "visits" ADD COLUMN "assessment" text;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_notes" ADD CONSTRAINT "credit_notes_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_receipt_id_goods_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."goods_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_purchase_order_item_id_purchase_order_items_id_fk" FOREIGN KEY ("purchase_order_item_id") REFERENCES "public"."purchase_order_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "public"."purchase_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_received_by_id_users_id_fk" FOREIGN KEY ("received_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claim_items" ADD CONSTRAINT "insurance_claim_items_claim_id_insurance_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."insurance_claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claim_items" ADD CONSTRAINT "insurance_claim_items_billing_record_id_billing_records_id_fk" FOREIGN KEY ("billing_record_id") REFERENCES "public"."billing_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claim_items" ADD CONSTRAINT "insurance_claim_items_invoice_item_id_invoice_items_id_fk" FOREIGN KEY ("invoice_item_id") REFERENCES "public"."invoice_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_policy_id_patient_insurance_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."patient_insurance_policies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_provider_id_insurance_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."insurance_providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_plans" ADD CONSTRAINT "insurance_plans_provider_id_insurance_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."insurance_providers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_settlements" ADD CONSTRAINT "insurance_settlements_claim_id_insurance_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."insurance_claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_settlements" ADD CONSTRAINT "insurance_settlements_provider_id_insurance_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."insurance_providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_settlements" ADD CONSTRAINT "insurance_settlements_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_billing_record_id_billing_records_id_fk" FOREIGN KEY ("billing_record_id") REFERENCES "public"."billing_records"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_procedure_code_id_procedure_codes_id_fk" FOREIGN KEY ("procedure_code_id") REFERENCES "public"."procedure_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "invoice_payments_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "invoice_payments_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_payments" ADD CONSTRAINT "invoice_payments_cashbook_entry_id_cashbook_entries_id_fk" FOREIGN KEY ("cashbook_entry_id") REFERENCES "public"."cashbook_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_policy_id_patient_insurance_policies_id_fk" FOREIGN KEY ("policy_id") REFERENCES "public"."patient_insurance_policies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_insurance_policies" ADD CONSTRAINT "patient_insurance_policies_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_insurance_policies" ADD CONSTRAINT "patient_insurance_policies_provider_id_insurance_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."insurance_providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_insurance_policies" ADD CONSTRAINT "patient_insurance_policies_plan_id_insurance_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."insurance_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_batches" ADD CONSTRAINT "product_batches_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_batches" ADD CONSTRAINT "product_batches_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_batches" ADD CONSTRAINT "product_batches_goods_receipt_item_id_goods_receipt_items_id_fk" FOREIGN KEY ("goods_receipt_item_id") REFERENCES "public"."goods_receipt_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_doctor_id_users_id_fk" FOREIGN KEY ("doctor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_room_id_clinic_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."clinic_rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_entries" ADD CONSTRAINT "queue_entries_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_write_offs" ADD CONSTRAINT "stock_write_offs_batch_id_product_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."product_batches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_write_offs" ADD CONSTRAINT "stock_write_offs_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_write_offs" ADD CONSTRAINT "stock_write_offs_performed_by_id_users_id_fk" FOREIGN KEY ("performed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_plans" ADD CONSTRAINT "treatment_plans_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_plans" ADD CONSTRAINT "treatment_plans_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_plans" ADD CONSTRAINT "treatment_plans_diagnosis_id_visit_diagnoses_id_fk" FOREIGN KEY ("diagnosis_id") REFERENCES "public"."visit_diagnoses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "treatment_plans" ADD CONSTRAINT "treatment_plans_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_diagnoses" ADD CONSTRAINT "visit_diagnoses_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_diagnoses" ADD CONSTRAINT "visit_diagnoses_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_diagnoses" ADD CONSTRAINT "visit_diagnoses_icd_code_icd_codes_code_fk" FOREIGN KEY ("icd_code") REFERENCES "public"."icd_codes"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_diagnoses" ADD CONSTRAINT "visit_diagnoses_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_clinic_rooms_active" ON "clinic_rooms" USING btree ("is_active","sort_order");--> statement-breakpoint
CREATE INDEX "idx_credit_notes_invoice" ON "credit_notes" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "idx_credit_notes_patient" ON "credit_notes" USING btree ("patient_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_drug_aliases_alias" ON "drug_aliases" USING btree ("alias");--> statement-breakpoint
CREATE INDEX "idx_drug_aliases_generic" ON "drug_aliases" USING btree ("generic_name");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_drug_interactions_pair" ON "drug_interactions" USING btree ("drug_a","drug_b");--> statement-breakpoint
CREATE INDEX "idx_drug_interactions_drug_a" ON "drug_interactions" USING btree ("drug_a");--> statement-breakpoint
CREATE INDEX "idx_drug_interactions_drug_b" ON "drug_interactions" USING btree ("drug_b");--> statement-breakpoint
CREATE INDEX "idx_goods_receipt_items_receipt" ON "goods_receipt_items" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "idx_goods_receipt_items_product" ON "goods_receipt_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "idx_goods_receipts_order" ON "goods_receipts" USING btree ("purchase_order_id");--> statement-breakpoint
CREATE INDEX "idx_goods_receipts_supplier" ON "goods_receipts" USING btree ("supplier_id","received_date");--> statement-breakpoint
CREATE INDEX "idx_icd_codes_title" ON "icd_codes" USING btree ("title");--> statement-breakpoint
CREATE INDEX "idx_icd_codes_category" ON "icd_codes" USING btree ("category");--> statement-breakpoint
CREATE INDEX "idx_icd_codes_active" ON "icd_codes" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "idx_insurance_claim_items_claim" ON "insurance_claim_items" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "idx_insurance_claim_items_billing" ON "insurance_claim_items" USING btree ("billing_record_id");--> statement-breakpoint
CREATE INDEX "idx_insurance_claims_status" ON "insurance_claims" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_insurance_claims_patient" ON "insurance_claims" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "idx_insurance_claims_provider" ON "insurance_claims" USING btree ("provider_id","status");--> statement-breakpoint
CREATE INDEX "idx_insurance_claims_invoice" ON "insurance_claims" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "idx_insurance_plans_provider" ON "insurance_plans" USING btree ("provider_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_insurance_providers_active" ON "insurance_providers" USING btree ("is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_insurance_providers_code" ON "insurance_providers" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_insurance_settlements_claim" ON "insurance_settlements" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "idx_insurance_settlements_provider" ON "insurance_settlements" USING btree ("provider_id","received_at");--> statement-breakpoint
CREATE INDEX "idx_invoice_items_invoice" ON "invoice_items" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "idx_invoice_items_billing" ON "invoice_items" USING btree ("billing_record_id");--> statement-breakpoint
CREATE INDEX "idx_invoice_payments_invoice" ON "invoice_payments" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "idx_invoice_payments_paid_at" ON "invoice_payments" USING btree ("paid_at");--> statement-breakpoint
CREATE INDEX "idx_invoices_patient" ON "invoices" USING btree ("patient_id","issue_date");--> statement-breakpoint
CREATE INDEX "idx_invoices_status" ON "invoices" USING btree ("status","issue_date");--> statement-breakpoint
CREATE INDEX "idx_invoices_visit" ON "invoices" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX "idx_invoices_policy" ON "invoices" USING btree ("policy_id");--> statement-breakpoint
CREATE INDEX "idx_patient_insurance_policies_patient" ON "patient_insurance_policies" USING btree ("patient_id","is_primary");--> statement-breakpoint
CREATE INDEX "idx_patient_insurance_policies_provider" ON "patient_insurance_policies" USING btree ("provider_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_patient_insurance_policies_number" ON "patient_insurance_policies" USING btree ("provider_id","policy_number");--> statement-breakpoint
CREATE INDEX "idx_product_batches_product" ON "product_batches" USING btree ("product_id","status");--> statement-breakpoint
CREATE INDEX "idx_product_batches_expiry" ON "product_batches" USING btree ("expiry_date");--> statement-breakpoint
CREATE INDEX "idx_product_batches_receipt_item" ON "product_batches" USING btree ("goods_receipt_item_id");--> statement-breakpoint
CREATE INDEX "idx_purchase_order_items_order" ON "purchase_order_items" USING btree ("purchase_order_id");--> statement-breakpoint
CREATE INDEX "idx_purchase_order_items_product" ON "purchase_order_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "idx_purchase_orders_supplier" ON "purchase_orders" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX "idx_purchase_orders_status" ON "purchase_orders" USING btree ("status","order_date");--> statement-breakpoint
CREATE INDEX "idx_queue_entries_date_status" ON "queue_entries" USING btree ("queue_date","status");--> statement-breakpoint
CREATE INDEX "idx_queue_entries_patient" ON "queue_entries" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "idx_queue_entries_doctor_date" ON "queue_entries" USING btree ("doctor_id","queue_date");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_queue_entries_date_number" ON "queue_entries" USING btree ("queue_date","queue_number");--> statement-breakpoint
CREATE INDEX "idx_refunds_invoice" ON "refunds" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "idx_refunds_patient" ON "refunds" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "idx_refunds_refunded_at" ON "refunds" USING btree ("refunded_at");--> statement-breakpoint
CREATE INDEX "idx_stock_write_offs_product" ON "stock_write_offs" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "idx_stock_write_offs_date" ON "stock_write_offs" USING btree ("write_off_date");--> statement-breakpoint
CREATE INDEX "idx_suppliers_active" ON "suppliers" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "idx_suppliers_name" ON "suppliers" USING btree ("name");--> statement-breakpoint
CREATE INDEX "idx_treatment_plans_patient" ON "treatment_plans" USING btree ("patient_id","status");--> statement-breakpoint
CREATE INDEX "idx_treatment_plans_visit" ON "treatment_plans" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX "idx_visit_diagnoses_patient" ON "visit_diagnoses" USING btree ("patient_id","diagnosed_at");--> statement-breakpoint
CREATE INDEX "idx_visit_diagnoses_visit" ON "visit_diagnoses" USING btree ("visit_id");--> statement-breakpoint
CREATE INDEX "idx_visit_diagnoses_icd" ON "visit_diagnoses" USING btree ("icd_code");