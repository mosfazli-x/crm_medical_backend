/**
 * Notification event definitions.
 *
 * Each event has a unique key used in clinic_settings as:
 *   notif_sms_{key}    → 'true' | 'false'
 *   notif_tg_{key}     → 'true' | 'false'
 *
 * The admin panel reads/writes these to control per-event per-channel delivery.
 */

export interface NotificationEvent {
  key: string
  label: string
  description: string
  category: 'auth' | 'patient' | 'appointment' | 'messaging' | 'followup' | 'broadcast' | 'finance'
  channels: ('sms' | 'telegram')[]
  /** If true, this event is critical and cannot be fully disabled (e.g. OTP) */
  critical?: boolean
}

export const NOTIFICATION_EVENTS: NotificationEvent[] = [
  // ── Authentication ──
  {
    key: 'auth_register',
    label: 'خوش‌آمدگویی ثبت‌نام کاربر',
    description: 'ارسال پیام خوش‌آمدگویی هنگام ثبت‌نام جدید کاربر در سیستم',
    category: 'auth',
    channels: ['sms', 'telegram'],
  },
  {
    key: 'auth_otp',
    label: 'کد تایید تغییر رمز',
    description: 'ارسال کد OTP برای بازیابی رمز عبور',
    category: 'auth',
    channels: ['sms'],
    critical: true,
  },

  // ── Patient Management ──
  {
    key: 'patient_create',
    label: 'خوش‌آمدگویی بیمار جدید',
    description: 'ارسال پیام خوش‌آمدگویی هنگام ثبت بیمار جدید توسط پزشک',
    category: 'patient',
    channels: ['sms', 'telegram'],
  },
  {
    key: 'critical_lab_result',
    label: 'نتیجه آزمایش بحرانی',
    description: 'هنگام ثبت نتیجه آزمایش بحرانی، به پزشک معالج هشدار فوری ارسال می‌شود',
    category: 'patient',
    channels: ['sms', 'telegram'],
  },

  // ── Appointments ──
  {
    key: 'appointment_book',
    label: 'ثبت نوبت',
    description: 'اعلام ثبت موفق نوبت به بیمار',
    category: 'appointment',
    channels: ['sms', 'telegram'],
  },
  {
    key: 'appointment_confirmed',
    label: 'تایید نوبت',
    description: 'اعلام تایید نوبت توسط پزشک به بیمار',
    category: 'appointment',
    channels: ['sms', 'telegram'],
  },
  {
    key: 'appointment_rejected',
    label: 'رد نوبت',
    description: 'اعلام رد نوبت توسط پزشک به بیمار',
    category: 'appointment',
    channels: ['sms', 'telegram'],
  },
  {
    key: 'appointment_manual_sms',
    label: 'پیامک دستی نوبت',
    description: 'ارسال پیامک دستی پزشک به بیمار از بخش نوبت‌ها',
    category: 'appointment',
    channels: ['sms', 'telegram'],
  },

  // ── Follow-up Reminders ──
  {
    key: 'followup_reminder',
    label: 'یادآوری مراجعه بعدی',
    description: 'ارسال پیامک یادآوری به بیمار پیش از موعد مراجعه بعدی',
    category: 'followup',
    channels: ['sms'],
  },

  // ── Messaging ──
  {
    key: 'message_patient_to_doctor',
    label: 'پیام بیمار به پزشک',
    description: 'اعلام پیام جدید بیمار به پزشک',
    category: 'messaging',
    channels: ['sms', 'telegram'],
  },
  {
    key: 'message_doctor_to_patient',
    label: 'پیام پزشک به بیمار',
    description: 'اعلام پیام جدید پزشک به بیمار',
    category: 'messaging',
    channels: ['sms', 'telegram'],
  },

  // ── Automated SMS Broadcasts ──
  {
    key: 'broadcast_sms',
    label: 'پیامک تبلیغاتی خودکار',
    description: 'ارسال پیامک تبلیغاتی به بیماران بر اساس برنامه‌بندی تعیین‌شده',
    category: 'broadcast',
    channels: ['sms'],
  },

  // ── Finance ──
  {
    key: 'budget_threshold',
    label: 'هشدار بودجه',
    description: 'هنگام رسیدن هزینه یک دسته به ۸۰٪ یا ۱۰۰٪ بودجه ماه ارسال می‌شود',
    category: 'finance',
    channels: ['sms', 'telegram'],
  },
]

export const NOTIFICATION_CATEGORIES = [
  { key: 'auth', label: 'احراز هویت', icon: 'mdi-shield-lock', color: 'blue' },
  { key: 'patient', label: 'مدیریت بیمار', icon: 'mdi-account-group', color: 'green' },
  { key: 'appointment', label: 'نوبت‌دهی', icon: 'mdi-calendar-clock', color: 'orange' },
  { key: 'followup', label: 'یادآوری مراجعه', icon: 'mdi-calendar-sync', color: 'teal' },
  { key: 'messaging', label: 'پیام‌رسانی', icon: 'mdi-message-text', color: 'purple' },
  { key: 'broadcast', label: 'پیامک گروهی', icon: 'mdi-cellphone-sms', color: 'indigo' },
  { key: 'finance', label: 'مالی', icon: 'mdi-wallet-outline', color: 'emerald' },
] as const

export function getSettingKeyForEvent(eventKey: string, channel: 'sms' | 'telegram'): string {
  return `notif_${channel}_${eventKey}`
}
