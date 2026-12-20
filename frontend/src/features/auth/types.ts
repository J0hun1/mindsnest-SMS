export type UserRole = "student" | "staff" | "admin";

export interface StudentProfile {
  mobile_number: string;
  school_name: string;
  graduation_year: number;
  date_of_birth: string | null;
  complete_address: string | null;
  course_degree: string | null;
  facebook_profile: string | null;
  facebook_link: string | null;
  emergency_contact_name: string | null;
  emergency_contact_number: string | null;
  emergency_contact_relationship: string | null;
  has_id_photo: boolean;
  has_valid_id: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  role: UserRole;
  is_active: boolean;
  last_login_at: string | null;
  student_profile: StudentProfile | null;
  has_active_synapse_access: boolean;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: AuthUser;
}
