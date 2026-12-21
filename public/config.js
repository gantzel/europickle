// Supabase project for organiser-submitted clinics (see supabase/README.md).
// While these are empty, the "Add your clinic" button stays hidden.
// The publishable key is meant to be public. Never put a secret / service_role key here.
export const CLINICS_URL = 'https://kdyacibdcbbsuvakhbjh.supabase.co';
export const CLINICS_KEY = 'sb_publishable_fk0nmCHut_KeSf-v2ZYQ4Q_tEO7gf27';

// Registration reminders by email (supabase/reminders.sql). Stays off until mail can reach
// everyone (a verified sender domain at Resend); ?remind=1 shows it for testing.
export const REMINDERS_LIVE = false;
