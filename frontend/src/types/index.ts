export type UserRole = "donor" | "ngo" | "delivery" | "admin";

export const FOOD_CATEGORIES = [
  "Vegetarian",
  "Non-Vegetarian",
  "Snacks",
  "Dairy",
  "Bakery",
  "Fruits",
  "Vegetables",
  "Cooked Meals",
  "Packaged Food",
  "Others",
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export type FoodCondition =
  | "freshly_cooked"
  | "refrigerated"
  | "packaged_sealed"
  | "room_temp_safe"
  | "unsafe"
  | "spoiled";

export type StorageCondition =
  | "hot_held"
  | "refrigerated"
  | "ambient_clean"
  | "improper";

export interface DonorProfile {
  id: number;
  organization_name: string;
  organization_type: string;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  contact_person: string;
  contact_phone: string;
  fssai_license?: string | null;
  bio?: string | null;
  verified: boolean;
}

export interface NGOProfile {
  id: number;
  organization_name: string;
  registration_number?: string | null;
  focus_area: string;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  contact_person: string;
  contact_phone: string;
  service_radius_km: number;
  beneficiary_capacity: number;
  bio?: string | null;
  verified: boolean;
}

export interface DeliveryProfile {
  id: number;
  vehicle_type: string;
  vehicle_number: string;
  license_number?: string | null;
  address: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  service_radius_km: number;
  is_available: boolean;
  bio?: string | null;
  verified: boolean;
}

export interface User {
  id: number;
  email: string;
  role: UserRole;
  full_name: string;
  phone: string;
  is_active: boolean;
  created_at: string;
  donor_profile?: DonorProfile | null;
  ngo_profile?: NGOProfile | null;
  delivery_profile?: DeliveryProfile | null;
}

export interface UploadedImage {
  id: number;
  file_name: string;
  file_url: string;
  storage_provider: string;
  content_type: string;
  file_size_bytes: number;
  is_primary: boolean;
  created_at: string;
}

export interface Donation {
  id: number;
  donation_code: string;
  donor_id: number;
  accepted_ngo_id?: number | null;
  food_name: string;
  food_category: FoodCategory;
  food_description: string;
  available_quantity_kg: number;
  remaining_quantity_kg: number;
  preparation_date: string;
  preparation_time: string;
  expiry_date: string;
  safe_consumption_deadline: string;
  food_condition: FoodCondition;
  storage_condition: StorageCondition;
  estimated_people_served: number;
  pickup_location: string;
  complete_address: string;
  latitude: number;
  longitude: number;
  contact_number: string;
  additional_instructions?: string | null;
  is_safe_for_donation: boolean;
  safety_notes?: string | null;
  status: string;
  images: UploadedImage[];
  donor_summary?: {
    id: number;
    full_name: string;
    organization_name: string;
    organization_type: string;
    phone: string;
    city: string;
  } | null;
  distance_km?: number | null;
  best_match_score?: number | null;
  created_at: string;
  updated_at: string;
}

export interface FoodRequirement {
  id: number;
  requirement_code: string;
  ngo_id: number;
  required_food_name: string;
  food_category: FoodCategory;
  required_quantity_kg: number;
  people_to_feed: number;
  preferred_pickup_location: string;
  complete_address: string;
  latitude: number;
  longitude: number;
  max_distance_km: number;
  required_delivery_time: string;
  additional_requirements?: string | null;
  status: string;
  ngo_summary?: {
    id: number;
    full_name: string;
    organization_name: string;
    focus_area: string;
    phone: string;
    city: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface MatchResult {
  id: number;
  donation_id: number;
  requirement_id: number;
  ngo_id: number;
  donor_id: number;
  overall_score: number;
  match_label: "Excellent Match" | "Good Match" | "Moderate Match" | "Low Match";
  category_score: number;
  quantity_score: number;
  distance_score: number;
  freshness_score: number;
  pickup_feasibility_score: number;
  distance_km: number;
  remaining_safe_hours: number;
  explanation: string;
  score_breakdown: {
    weights?: Record<string, number>;
    scores?: Record<string, number>;
    reasons?: Record<string, string>;
    rejection_reasons?: string[];
  };
  is_eligible: boolean;
  is_dismissed?: boolean;
  donation?: Donation | null;
  requirement?: FoodRequirement | null;
  donor_organization?: string | null;
  ngo_organization?: string | null;
  existing_request_status?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DonationRequest {
  id: number;
  donation_id: number;
  requirement_id?: number | null;
  ngo_id: number;
  donor_id: number;
  match_result_id?: number | null;
  requested_quantity_kg: number;
  proposed_pickup_time?: string | null;
  message?: string | null;
  initiated_by: "ngo" | "donor";
  status: "pending" | "accepted" | "rejected" | "cancelled";
  responded_at?: string | null;
  created_at: string;
  updated_at: string;
  donation_code?: string | null;
  food_name?: string | null;
  food_category?: string | null;
  donor_organization?: string | null;
  ngo_organization?: string | null;
  pickup_location?: string | null;
  safe_consumption_deadline?: string | null;
  match_score?: number | null;
}

export interface StatusHistoryItem {
  id: number;
  status: string;
  previous_status?: string | null;
  changed_by_user_id?: number | null;
  changed_by_name?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface TrackingRecord {
  id: number;
  donation_id: number;
  donation_code: string;
  food_name: string;
  food_category: string;
  quantity_kg: number;
  estimated_people_served: number;
  donor_id: number;
  donor_name: string;
  donor_organization: string;
  donor_phone: string;
  donor_address: string;
  donor_latitude: number;
  donor_longitude: number;
  ngo_id?: number | null;
  ngo_name?: string | null;
  ngo_organization?: string | null;
  ngo_phone?: string | null;
  ngo_address?: string | null;
  ngo_latitude?: number | null;
  ngo_longitude?: number | null;
  delivery_partner_id?: number | null;
  delivery_mode?: "partner" | "self_pickup";
  current_status: string;
  pickup_scheduled_at?: string | null;
  collected_at?: string | null;
  delivered_at?: string | null;
  completed_at?: string | null;
  pickup_notes?: string | null;
  delivery_notes?: string | null;
  volunteer_name?: string | null;
  volunteer_phone?: string | null;
  driver_latitude?: number | null;
  driver_longitude?: number | null;
  driver_speed_kmh?: number | null;
  driver_location_updated_at?: string | null;
  history: StatusHistoryItem[];
  created_at: string;
  updated_at: string;
}

export interface GeoPlace {
  display_name: string;
  lat: number;
  lng: number;
  city?: string | null;
  address?: string | null;
}

export interface RouteResult {
  distance_km: number;
  duration_minutes: number;
  coordinates: [number, number][];
  source: "osrm" | "straight_line_fallback";
}

export interface AvailableDeliveryPartner {
  id: number;
  full_name: string;
  phone: string;
  vehicle_type: string;
  vehicle_number: string;
  city: string;
  is_available: boolean;
  verified: boolean;
  distance_km?: number | null;
}

export interface DeliverySelection {
  delivery_mode: "partner" | "self_pickup";
  delivery_partner_id?: number;
  partner_name?: string;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  notification_type: string;
  related_entity_type?: string | null;
  related_entity_id?: number | null;
  link_url?: string | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

export interface FeaturedMatchPublic {
  food_category: string;
  distance_km: number;
  quantity_kg: number;
  overall_score: number;
  match_label: string;
}

export interface PublicImpactStats {
  total_food_saved_kg: number;
  total_meals_served: number;
  total_donations_count: number;
  completed_donations_count: number;
  active_donors_count: number;
  active_ngos_count: number;
  successful_matches_count: number;
  featured_match?: FeaturedMatchPublic | null;
}

export interface CategoryStat {
  category: string;
  count: number;
  quantity_kg: number;
}

export interface TrendPoint {
  label: string;
  donations: number;
  quantity_kg: number;
  people_fed: number;
}

export interface DonorDashboardData {
  total_food_donated_kg: number;
  active_donations: number;
  successful_matches: number;
  pending_requests: number;
  completed_donations: number;
  total_people_fed: number;
  food_saved_from_wastage_kg: number;
  unread_notifications: number;
  category_breakdown: CategoryStat[];
  monthly_trends: TrendPoint[];
}

export interface DeliveryDashboardData {
  total_deliveries_completed: number;
  active_deliveries: number;
  available_pickup_jobs: number;
  total_kg_delivered: number;
  people_served: number;
  unread_notifications: number;
  monthly_trends: TrendPoint[];
}

export interface NGODashboardData {
  total_food_received_kg: number;
  active_food_requests: number;
  available_nearby_donations: number;
  successful_matches: number;
  pending_requests: number;
  people_helped: number;
  unread_notifications: number;
  category_breakdown: CategoryStat[];
  monthly_trends: TrendPoint[];
}

export interface AdminDashboardData {
  total_users: number;
  total_donors: number;
  total_ngos: number;
  total_delivery_partners: number;
  total_donations: number;
  active_donations: number;
  completed_donations: number;
  total_requirements: number;
  open_requirements: number;
  active_deliveries: number;
  completed_deliveries: number;
  total_food_saved_kg: number;
  total_meals_served: number;
  open_issues: number;
  category_breakdown: CategoryStat[];
  monthly_trends: TrendPoint[];
}

export type IssueType =
  | "contact_inquiry"
  | "food_safety"
  | "delivery_delay"
  | "quality_issue"
  | "account_issue"
  | "platform_bug"
  | "other";

export type IssuePriority = "low" | "medium" | "high" | "critical";
export type IssueStatus = "open" | "in_progress" | "resolved" | "dismissed";

export interface ReportedIssue {
  id: number;
  reporter_user_id?: number | null;
  reporter_name: string;
  reporter_email: string;
  issue_type: IssueType;
  donation_id?: number | null;
  subject: string;
  description: string;
  priority: IssuePriority;
  status: IssueStatus;
  admin_notes?: string | null;
  resolved_by_user_id?: number | null;
  resolved_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityLogItem {
  id: number;
  user_id?: number | null;
  actor_email?: string | null;
  actor_role?: string | null;
  action: string;
  entity_type: string;
  entity_id?: number | null;
  details: Record<string, unknown>;
  created_at: string;
}
