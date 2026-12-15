export interface Course {
 id: number;
 title: string;
 slug: string;
 description: string;
 price_inr: number;
 duration: string;
 level: string;
 technologies: string[];
 is_published: boolean;
 created_at: string;
 updated_at: string;
}

export interface InternshipApplicationInput {
  google_email?: string;
  full_name: string;
  email: string;
  phone: string;
  college: string;
  degree: string;
  year_of_study: string;
  skills: string[];
  duration: '1 Month' | '2 Months' | '3 Months';
  role_preference?: string;
  linkedin_url?: string;
  github_url?: string;
  portfolio_url?: string;
  experience_description?: string;
  cover_letter?: string;
  resume_filename?: string;
}

export interface InternshipApplicationResponse extends InternshipApplicationInput {
  id: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface SiteUserItem {
  id: number;
  email: string;
  full_name: string;
  picture?: string | null;
  provider: string;
  password?: string;
  created_at: string;
  last_login?: string | null;
  applications_count: number;
}

export interface UserAuthData {
  access_token: string;
  token_type: string;
  user_email: string;
  user_name: string;
  user_picture?: string | null;
  role?: string;
}

export interface OrderCreateResponse {
  order_id: string;
  amount_inr: number;
  currency: string;
  key_id: string;
  registration_id: number;
}

export interface DashboardStats {
  total_revenue_inr: number;
  total_applications: number;
  total_registrations: number;
  total_payments: number;
  successful_payments: number;
  pending_applications: number;
  total_users?: number;
  total_contacts?: number;
  new_contacts?: number;
}

export interface ContactQueryItem {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'new' | 'read' | 'replied' | string;
  admin_reply?: string | null;
  replied_by?: string | null;
  replied_at?: string | null;
  created_at: string;
}

export interface PaginatedResult<T> {
  total: number;
  page: number;
  limit: number;
  total_pages: number;
  items: T[];
}

export interface PaymentItem {
  id: number;
  registration_id?: number;
  order_id: string;
  payment_id?: string;
  amount_inr: number;
  status: string;
  student_email: string;
  created_at: string;
}

export interface CourseRegistrationItem {
  id: number;
  course_id: number;
  course_title?: string | null;
  course_slug?: string | null;
  course_price_inr?: number | null;
  is_free?: boolean;
  student_name?: string | null;
  student_email?: string | null;
  student_phone?: string | null;
  amount?: number | null;
  transaction_id?: string | null;
  status: string;
  created_at?: string | null;
}

export interface CertificateItem {
  id?: number;
  certificate_id: string;
  student_name: string;
  student_email: string;
  program_title: string;
  track_type: string;
  duration: string;
  issue_date: string;
  grade: string;
  skills_acquired: string[];
  instructor_name: string;
  is_valid: boolean;
  created_at?: string;
}

export interface SiteSettings {
  show_courses: boolean;
  show_careers: boolean;
  show_sessions?: boolean;
  courses_enabled?: boolean;
  careers_enabled?: boolean;
  sessions_enabled?: boolean;
}

export interface TaskSubmissionDetails {
  id?: number;
  project_topic?: string | null;
  github_url?: string | null;
  live_url?: string | null;
  documentation_url?: string | null;
  notes?: string | null;
  tools_used?: string[];
  status?: string;
  admin_feedback?: string | null;
  submitted_at?: string | null;
}

export interface WeeklyTaskItem {
  week: number;
  month?: number;
  month_title?: string;
  key: string;
  title: string;
  objective: string;
  deliverables: string[];
  tech_stack?: string[];
  evaluation_focus?: string;
  required_days: number;
  is_unlocked: boolean;
  submission?: TaskSubmissionDetails | null;
  unlock_request?: {
    status: string;
    reason: string;
  } | null;
}

export interface MilestoneProjectItem {
  key: string;
  title: string;
  objective: string;
  is_unlocked: boolean;
  curated_list?: Array<{
    id: string;
    title: string;
    description: string;
    tech_stack: string[];
  }>;
  submission?: TaskSubmissionDetails | null;
  unlock_request?: {
    status: string;
    reason: string;
  } | null;
}

export interface StudentDoubtItem {
  id: number;
  application_id?: number;
  student_email: string;
  student_name: string;
  domain_track: string;
  duration?: string;
  module_name: string;
  subject: string;
  question: string;
  code_snippet?: string | null;
  image_url?: string | null;
  status: "open" | "answered";
  admin_reply?: string | null;
  answered_by?: string | null;
  answered_at?: string | null;
  created_at: string;
}

export interface PortalData {
  has_application: boolean;
  is_accepted?: boolean;
  is_rejected?: boolean;
  id?: number;
  full_name?: string;
  email?: string;
  role_preference?: string;
  domain_title?: string;
  duration?: string;
  status?: string;
  days_elapsed?: number;
  start_date?: string | null;
  message?: string;
  weekly_tasks?: WeeklyTaskItem[];
  month2_project?: MilestoneProjectItem | null;
  month3_portfolio?: MilestoneProjectItem | null;
  doubts?: StudentDoubtItem[];
}

export interface SubmissionAdminItem {
  id: number;
  application_id?: number;
  student_email: string;
  student_name: string;
  role_preference: string;
  duration: string;
  task_key: string;
  title: string;
  project_topic?: string | null;
  github_url?: string | null;
  live_url?: string | null;
  documentation_url?: string | null;
  notes?: string | null;
  tools_used: string[];
  is_unlocked: boolean;
  status: string;
  admin_feedback?: string | null;
  submitted_at?: string | null;
  updated_at?: string | null;
}

export interface UnlockRequestAdminItem {
  id: number;
  application_id?: number;
  student_email: string;
  student_name: string;
  role_preference?: string;
  duration?: string;
  task_key: string;
  task_title: string;
  reason: string;
  status: string;
  created_at: string;
}

export interface SiteSettingItem {
  key: string;
  value: string;
  description?: string;
  updated_at?: string;
}

export interface ApplicantRecipientItem {
  email: string;
  name: string;
  type: "internship" | "course" | "user";
  role_preference: string;
  duration?: string;
  status: string;
  college?: string;
  created_at?: string | null;
}

export interface SentEmailItem {
  id: number;
  batch_id?: string | null;
  to: string;
  recipient_name?: string | null;
  subject: string;
  heading?: string | null;
  brand_name?: string | null;
  status: "success" | "failed";
  error_message?: string | null;
  message_id?: string | null;
  attachment_names: string[];
  created_at?: string | null;
}

export type AdminRole =
  | "super_admin"
  | "internship_manager"
  | "technical_mentor"
  | "course_coordinator"
  | "support_desk"
  | "custom";

export type AdminPermission =
  | "overview"
  | "applications"
  | "submissions"
  | "unlocks"
  | "doubts"
  | "users"
  | "enrollments"
  | "payments"
  | "certificates"
  | "contacts"
  | "mailer"
  | "settings";

export interface AdminAccountItem {
  id: number;
  email: string;
  full_name: string;
  role: AdminRole | string;
  permissions: AdminPermission[] | string[];
  is_active: boolean;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface CurrentAdminProfile {
  id: number;
  email: string;
  full_name: string;
  role: AdminRole | string;
  permissions: string[];
  is_active: boolean;
  is_super_admin: boolean;
  created_by?: string | null;
  created_at?: string | null;
}

export interface OfferLetterRequestInput {
  full_name: string;
  email: string;
  phone: string;
  alternate_phone?: string;
  date_of_birth?: string;
  gender?: string;
  student_address: string;
  city: string;
  state: string;
  pincode: string;
  passport_photo_url: string;
  passport_photo_original_name?: string;
  college_uid: string;
  college_name: string;
  college_address: string;
  degree_branch: string;
  year_of_study: string;
  cgpa?: string;
  tpo_name?: string;
  tpo_email?: string;
  internship_domain: string;
  duration: string;
  start_date: string;
  end_date: string;
  internship_mode: string;
  program_type?: string;
  application_ref?: string;
  resume_filename: string;
  resume_original_name?: string;
  linkedin_url?: string;
  github_url?: string;
  portfolio_url?: string;
  skills?: string;
  additional_notes?: string;
  declaration_accepted: boolean;
}

export interface OfferLetterRequestItem extends OfferLetterRequestInput {
  id: number;
  reference_code?: string | null;
  status: string;
  offer_letter_number?: string | null;
  issued_at?: string | null;
  email_sent_at?: string | null;
  email_recipients?: string | null;
  email_error?: string | null;
  email_warning?: string | null;
  admin_notes?: string | null;
  created_at: string;
  updated_at: string;
}




