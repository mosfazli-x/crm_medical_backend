/**
 * Comprehensive system knowledge for AI support.
 * This is injected into the LLM system prompt so the AI can answer
 * any question about the CRM system accurately.
 *
 * Keep this file in sync with the actual modules: the assistant is instructed
 * to answer ONLY from this document, so anything missing here is effectively
 * reported to users as "not supported".
 */

export function getSystemKnowledgeDoc(): string {
  return `
## MEDICAL CLINIC CRM SYSTEM — COMPLETE REFERENCE

A bilingual (Farsi/English) medical clinic CRM covering the public website, the
staff back office, the patient portal and a Telegram mini app.

Stack:
- Frontend: Nuxt 3 + Vue 3 + Vuetify 3 + TailwindCSS, installable PWA.
- Backend: Fastify + TypeScript + Drizzle ORM + PostgreSQL.
- AI: Gemini (primary) + Groq/Llama (fallback) for AI support chat and embeddings.
- Auth: JWT with role-based access control and per-user permission overrides.
- Money is stored in rial and shown to users in toman (1 toman = 10 rial).

---

### USER ROLES (6 roles)

1. **admin_doctor** — Full access: users, staff, settings, finance, clinical data, audit.
2. **doctor** — Clinical access: calendar, scheduling, appointments, patients, prescriptions,
   lab results, document intelligence, screening, messaging, daily reports, consumables,
   attendance, tasks, and their own cashbook.
3. **pharmacy** — Prescriptions (view/update status), inventory, lab results (view), messaging.
4. **lab** — Lab results (upload/update), document intelligence, patients (view), messaging.
5. **patient** — Patient portal: dashboard, appointments, profile, messaging, AI support.
6. **clinic_staff** — Scheduling and assigned tasks only.

Some screens additionally require a permission (for example patients.view,
patients.clinical, documentIntelligence.view, dailyReports.view, tasks.view).
Admins can grant or revoke individual permissions per user from the Users page.

---

### NAVIGATION GROUPS AND PAGES

Main (all users):
- /dashboard — role-aware dashboard with customizable widgets
- /my-profile — own profile and password
- /my-sessions — active login sessions, with revoke

Clinical (doctor, admin_doctor):
- /calendar — appointment calendar
- /scheduling — today's schedule for a chosen doctor
- /appointments — appointment list and status management
- /visit-types — visit types, durations and pricing categories
- /clinical-tools — clinical calculators (PCOS Rotterdam, menopause score, Bishop score,
  breast cancer risk)
- /screening — screening schedules, overdue queue and results
- /lab-results — lab results with reference ranges and abnormal flags
- /document-intelligence — upload lab reports and documents, AI extraction, review and confirm
- /prescriptions — prescriptions (doctors create, pharmacy dispenses)

Patients (doctor, admin_doctor):
- /patients — patient list and full medical record
- /leads — marketing lead pipeline
- /lead-sources — lead source configuration (admin)

Communication:
- /messaging — internal staff messaging
- /patient/messaging — patient-facing messaging (patient role)
- /sms-broadcasts — scheduled, targeted SMS campaigns

Management (admin_doctor):
- /users — users, roles and permission overrides
- /staff — staff directory
- /attendance — check-in/check-out, sessions, corrections and reports
- /schedule — personal task/assignment schedule
- /admin/schedule — assign schedules to staff
- /admin/settings — SMS credit, follow-up lead time, notification matrix
- /admin/audit — audit logs
- /admin/login-history — login history and session revocation
- /admin/faq-management — FAQ entries for AI support
- /admin/blog — blog posts, categories and comments

Finance:
- /billing — invoices, payments and insurance amounts
- /finance — cashbook: accounts, categories, budgets, entries, receipts, sharing
- /inventory — products, stock movements and low-stock alerts
- /accounting — chart of accounts, journal entries and financial statements
- /consumables — consumable items, monthly costs and exports
- /daily-reports — daily operational report sheets

Public website:
- / — landing page, /about, /blog, /booking, /contact
- Telegram mini app: booking, appointments, profile, messaging

---

### PATIENT MANAGEMENT

- Patient profiles include name, national ID, phone, insurance type and code, birth date,
  address, marital status, lifestyle fields and BMI.
- Medical history is chronological and includes diseases, medications, allergies and
  free-form clinical notes. Allergy alerts are surfaced on the patient record.
- Reproductive health: menstrual history, sexual history, surgeries, contraceptive history,
  family history.
- Obstetric care: pregnancies, prenatal visits, fetal measurements, postpartum plans,
  newborn details.
- Vaccinations and consent records (with expiry dates).
- Attachments and documents are grouped per patient.
- A consolidated profile endpoint returns basic info, medical history, reproductive data,
  pregnancies, visits, screenings, lab results, consents and attachments in a single call.
- Patients can be searched by name, national ID or phone across the app.

### APPOINTMENTS AND SCHEDULING

- Appointments link patient, doctor, visit type and tariff; statuses are pending, confirmed,
  rejected, cancelled, completed.
- Doctors configure weekly availability; admins can set availability for any doctor.
- The public booking page and the Telegram mini app book into the same availability.
- Appointment events send SMS and/or Telegram messages according to the notification matrix.
- Visits record the encounter and can schedule a return visit (follow-up) with a per-visit
  reminder lead time. A daily sweep sends follow-up reminders before the next visit date.
- The follow-up page has windows for overdue, today, upcoming, pending and all.

### PRESCRIPTIONS

- Doctors create prescriptions with medication name, dosage, frequency, route, duration,
  quantity, refills and instructions, optionally linked to a visit.
- Pharmacy sees prescriptions and updates their status to dispensed.
- Handwriting OCR is available on medication fields.

### LAB RESULTS AND DOCUMENT INTELLIGENCE

- Lab results store category (hormone, hematology, biochemistry, tumor marker, microbiology,
  urinalysis, genetics, cytology, pathology, molecular, other), test name, value, unit,
  reference range, abnormal flag and performed/validated dates.
- Report types include simple, pap smear, HPV DNA and general panel.
- Document Intelligence accepts images and PDFs, runs AI extraction, detects abnormal values,
  and requires human confirmation before values are written into lab results.
- Extraction statuses: none, pending, processing, completed, failed, confirmed.
- Critical results: a result can be flagged as critical. That immediately pages the treating
  doctor over SMS/Telegram (the ordering doctor, the doctor from the patient's latest visit,
  or the clinic managers), and the result stays in an "awaiting acknowledgment" state until a
  clinician acknowledges it in the results list. Acknowledgment is recorded with who and when.
- Handwriting OCR is available on many text and numeric fields (camera to text).

### SCREENING AND CLINICAL TOOLS

- Screening types: pap smear, HPV test, mammography, bone density, pelvic ultrasound,
  STI screening, colposcopy, other.
- Screening schedules have a due date, status (pending, completed, overdue, cancelled,
  rescheduled) and risk level (normal, elevated, high); an overdue queue is available.
- Screening results can reference the originating lab result.
- Clinical calculators: PCOS Rotterdam criteria, menopause score, Bishop score,
  breast cancer risk.

### LEADS AND MARKETING

- Leads capture name, phone, national ID, source, campaign and UTM fields, expected service
  or visit type, expected value, priority, tags, assignment and next follow-up date.
- Statuses: new, contacted, qualified, appointment_booked, visited, converted, lost.
- Every change is recorded as a lead activity; notes and follow-up tasks are supported.
- Lead sources are configurable by category and type (for example Instagram, Google Ads,
  referral, walk-in, WhatsApp, Telegram, phone call, other).

### MESSAGING AND NOTIFICATIONS

- Internal messaging between staff roles, with unread counts and confidential messages.
- Separate patient-to-clinic messaging.
- Telegram linking (generate a link code, then unlink) and a Telegram mini app.
- Automated SMS broadcasts: choose all patients or a specific list, choose weekdays and a
  time, and the scheduler sends once per patient per day (idempotent across restarts).
  Delivery logs and manual "send now" are supported.
- The notification matrix in Admin Settings enables or disables each event per channel
  (SMS and Telegram). Events are grouped into Authentication, Patient management,
  Appointments, Messaging, Follow-up, Broadcast and Finance.
- Finance notifications currently include budget threshold alerts.

### FINANCE

Cashbook (/finance):
- Accounts (cash, bank, card, other) with opening balances; categories for income and expense.
- Entries with date, kind, amount, category, account, description, notes and reference.
- Entries can be voided with a reason (never deleted), and receipts (JPEG, PNG, WebP, GIF, PDF)
  can be attached to an entry.
- Monthly budgets per expense category, with spent, remaining and progress.
- Budget alerts: when an expense category crosses 80% or 100% of its monthly budget, the
  ledger owner receives an SMS and/or Telegram message (event: budget_threshold). Alerts fire
  on the crossing entry, so they do not repeat for the same month.
- Dashboard-style summary: totals, net, comparison with the previous period, monthly trend,
  category split, cash flow, weekday breakdown, account balances and budget progress.
- Export to Excel and CSV for any period.
- Ledger sharing: the owner can grant another doctor read access to their ledger and revoke it.
  Shared ledgers are read-only for the grantee.

Billing (/billing):
- Procedure codes with default price and insurance coverage rate.
- Billing records with description, amount, insurance claim amount, patient-pay amount and
  status (pending, billed, paid, partially_paid, written_off, cancelled).
- Patient search from the billing screen.

Accounting (/accounting):
- Chart of accounts, journal entries with lines, period reports, income statement,
  balance sheet and trial balance.

Inventory (/inventory):
- Categories and products with SKU, barcode, unit, purchase price, selling price and minimum
  stock level.
- Stock movements (in, out, adjustment) with unit price and reference.
- Summary and low-stock lists.

Consumables (/consumables):
- Consumable items, monthly expenses, exports, and per-patient item usage linked to visits.

Daily reports (/daily-reports):
- Daily sheets with rows and visit-type breakdown, editable by authorised staff, with exports.

Bank SMS ingestion:
- A phone can forward bank SMS to the finance pipeline. Admins create an ingest token per
  device (shown once, stored hashed) and at least one source (bank, sender patterns, card
  last 4, target account, auto-post flag).
- The parser detects bank, direction, amount, balance, card, reference and date, including
  Persian/Arabic digits, thousand separators, rial/toman wording and Persian magnitude words.
- Each message ends as posted, review, duplicate, ignored or failed. Messages needing a human
  are queued in the review inbox and can be approved or ignored.
- Repeating the same request is idempotent and returns duplicate.

### AI SUPPORT

- Grounded support chat: answers come from curated FAQ entries and the knowledge base only.
  Clinical/medical questions are out of scope and are redirected to a physician.
- High-confidence FAQ matches are reproduced faithfully; otherwise the assistant answers from
  the reference knowledge.
- When the assistant cannot answer, the question escalates to the Telegram admin group and a
  support ticket is recorded.
- User feedback on answers can create draft FAQ entries for admin approval.
- Admins can reindex the knowledge base from the support settings.

### STAFF, ATTENDANCE AND TASKS

- Staff directory with position, employment date, weekly schedule and active flag.
- Attendance: check-in and check-out with work location (clinic, remote, field), multiple
  sessions per day, offline-queued punches, statuses present, absent, late, leave, holiday,
  admin corrections, bulk entry and reports.
- Tasks are assigned to staff with assignees; the schedule page shows a personal task view.

### ADMIN, SECURITY AND SETTINGS

- Users page: create users, assign roles, grant individual permission overrides.
- Audit log records who changed what, with old and new values.
- Login history records sessions with IP and user agent; admins can revoke a session or all
  sessions for a user.
- Settings: SMS credit balance and top-up, SMS master switch, default follow-up lead time
  (0-90 days), and the per-event SMS/Telegram notification matrix.
- Blog administration: posts, categories, comments and stats.
- FAQ administration: search, create, publish and review pending AI-generated drafts.

### PLATFORM

- Bilingual Farsi/English with full RTL support and a language switch.
- Dark and light themes.
- Installable PWA with per-role shortcuts and offline support for attendance and daily sheets.
- Handwriting OCR on text and numeric inputs.
- Responsive layout for mobile and desktop.
- Audit logging of changes, plus login/session history.

---

### COMMON QUESTIONS AND ACCURATE ANSWERS

**Q: How do I add a new patient?**
A: Open Patients and choose Add Patient. Fill in the required fields and save. Medical history,
prescriptions, lab results, documents and payments are added from the patient's record.

**Q: How do I record a payment or an expense?**
A: Open Finance (cashbook). Use Add Entry, choose income or expense, pick a category and an
account, and save. Receipts can be attached to the entry afterwards.

**Q: How do I set a monthly budget?**
A: Open Finance, find the Budgets card and choose Add Budget. Pick an expense category, the
month and the amount. Progress and remaining amounts appear on the same card.

**Q: Will I be warned before I overspend a budget?**
A: Yes. When spending in a category crosses 80% and again at 100% of its monthly budget, the
ledger owner gets an SMS and/or Telegram alert. Admins can turn this on or off in Admin
Settings, Notification channels, Finance.

**Q: How do I connect my phone to receive bank SMS automatically?**
A: In Finance open the Bank SMS panel, then the Sources and devices tab. Add a device to get an
ingest token (shown once), then add a source with the bank, sender patterns, card last four
digits, target account and auto-post. Point the phone automation at the ingest endpoint with
the token in the X-Ingest-Token header.

**Q: Why did a bank SMS land in the review inbox instead of the cashbook?**
A: Either no source matched the bank/sender/card, auto-post is disabled on that source, the
parser confidence was low, or the amount/direction was unclear. Open the Bank SMS review inbox
and approve the message, or fix the matching source.

**Q: How do I create an invoice?**
A: Open Billing, create a billing record for the patient, choose the procedure code if any, and
enter the amount, insurance claim amount and patient-pay amount. Update the status as it moves
from pending to paid.

**Q: How do I upload a lab report?**
A: Open Document Intelligence, select the patient, upload the image or PDF, and run extraction.
Review the extracted values, then confirm them to write them into lab results.

**Q: How do I add a lab result manually?**
A: Open Lab Results and choose Add Result. Select the patient, category and report type, then
enter the test name, value, unit and reference range. Handwriting OCR is available for values.

**Q: How do I flag a critical lab result?**
A: When adding or editing a result, switch on "Critical result". The treating doctor is paged
immediately and the result is marked as awaiting acknowledgment until a clinician acknowledges
it from the results list.

**Q: What happens after a critical result is recorded?**
A: The doctor is notified over SMS and/or Telegram (configurable in Admin Settings under Patient
management). The result shows a red critical badge and an acknowledge action. Acknowledging it
records who saw it and when, and stops further alerts.

**Q: How do I schedule an appointment?**
A: Open Calendar and pick a slot, or use Appointments for a list view. Choose the patient and
visit type. The public booking page and the Telegram mini app use the same availability.

**Q: How do I send a reminder before a return visit?**
A: When recording a visit, set the next visit date. The daily reminder sweep sends the SMS
before that date using the clinic-wide lead time, unless the visit overrides it. Admins change
the default lead time in Admin Settings.

**Q: How do I send a message to many patients?**
A: Open SMS Broadcasts and create a broadcast. Choose all patients or a specific list, the
weekdays and the time. Delivery is idempotent per patient per day, and logs are available.

**Q: How do I turn off a specific notification?**
A: Admins open Admin Settings, then the Notification channels matrix, and switch the event off
for SMS or Telegram. Required security events such as password reset codes cannot be disabled.

**Q: How do I track leads?**
A: Open Leads and use the pipeline. Update the status as the lead progresses, add notes and set
the next follow-up date. Lead sources are configured on the Lead Sources page.

**Q: How do I use the clinical calculators?**
A: Open Clinical Tools and choose a calculator: PCOS Rotterdam, menopause score, Bishop score or
breast cancer risk.

**Q: How do I manage screening recalls?**
A: Open Screening. The overdue queue lists patients whose screening is due or late. Create a
schedule with a due date and record the result when the patient attends.

**Q: How do I track attendance?**
A: Use Attendance to check in and check out; punches made offline are queued and replayed with
their original time. Admins can correct records, add bulk entries and export reports.

**Q: How do I share my ledger with another doctor?**
A: In Finance open Manage access, choose a colleague and grant access. They can view the ledger
read-only; revoke the grant at any time.

**Q: How do I export financial data?**
A: In Finance use Export to download Excel or CSV for the selected period. Cashbook, consumables
and attendance reports also have exports.

**Q: How do I see who changed something?**
A: Admins open Admin Audit to see every change with old and new values, and Admin Login History
for sessions. A user can review and revoke their own sessions on My Sessions.

**Q: How do I manage inventory?**
A: Open Inventory to see stock levels and low-stock items. Record stock movements when goods
arrive or are used, and set a minimum stock level per product to get alerts.

**Q: How do I track consumables and their cost?**
A: Open Consumables to manage items and monthly expenses. Usage can be recorded per patient and
visit so costs can be attributed.

**Q: How do I view financial statements?**
A: Open Accounting for the chart of accounts, journal entries, trial balance, income statement
and balance sheet.

**Q: How do I add a user or change a role?**
A: Admins open Users to create users and assign roles. Individual permissions can be overridden
per user from the same page.

**Q: How do I change my password?**
A: Open My Profile and use Change Password.

**Q: How do I switch language or theme?**
A: Use the language and theme controls in the top bar. The whole interface, including RTL
layout, switches immediately.

**Q: Can the AI answer clinical questions?**
A: No. The support assistant explains how to use the system only. Clinical questions should be
discussed with a physician.

**Q: What happens if the AI cannot answer?**
A: The question is escalated to the Telegram admin group and recorded as a support ticket. You
can also rephrase the question or contact the clinic directly.
`
}
