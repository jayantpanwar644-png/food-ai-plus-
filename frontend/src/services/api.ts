import axios from "axios";
import type {
  ActivityLogItem,
  AdminDashboardData,
  AvailableDeliveryPartner,
  DeliveryDashboardData,
  Donation,
  DonationRequest,
  DonorDashboardData,
  FoodRequirement,
  GeoPlace,
  IssuePriority,
  IssueStatus,
  IssueType,
  MatchResult,
  NGODashboardData,
  NotificationItem,
  PublicImpactStats,
  ReportedIssue,
  RouteResult,
  TrackingRecord,
  UploadedImage,
  User,
} from "@/types";

export function normalizeApiBaseUrl(raw?: string): string {
  const cleaned = (raw || "").trim().replace(/^['"]|['"]$/g, "").replace(/\/+$/, "");
  if (!cleaned) return "/api";
  if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
    return cleaned.endsWith("/api") ? cleaned : `${cleaned}/api`;
  }
  return cleaned;
}

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem("foodbridge_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem("foodbridge_token");
    }
    return Promise.reject(err);
  }
);

export const authApi = {
  register: (data: Record<string, unknown>) =>
    apiClient.post<{ access_token: string; user: User }>("/auth/register", data).then((r) => r.data),
  login: (data: { email: string; password: string }) =>
    apiClient.post<{ access_token: string; user: User }>("/auth/login", data).then((r) => r.data),
  logout: () => apiClient.post("/auth/logout").then((r) => r.data),
  me: () => apiClient.get<User>("/auth/me").then((r) => r.data),
  updateProfile: (data: Record<string, unknown>) =>
    apiClient.put<User>("/auth/profile", data).then((r) => r.data),
  forgotPassword: (email: string) =>
    apiClient.post<{ message: string; reset_token?: string | null }>("/auth/forgot-password", { email }).then((r) => r.data),
  resetPassword: (data: { token: string; new_password: string }) =>
    apiClient.post<{ message: string }>("/auth/reset-password", data).then((r) => r.data),
};

export const donationsApi = {
  list: (params?: Record<string, string | number | undefined>) =>
    apiClient.get<Donation[]>("/donations", { params }).then((r) => r.data),
  available: (params?: { category?: string; search?: string }) =>
    apiClient.get<Donation[]>("/donations/available", { params }).then((r) => r.data),
  get: (id: number) => apiClient.get<Donation>(`/donations/${id}`).then((r) => r.data),
  create: (data: Record<string, unknown>) =>
    apiClient.post<Donation>("/donations", data).then((r) => r.data),
  update: (id: number, data: Record<string, unknown>) =>
    apiClient.put<Donation>(`/donations/${id}`, data).then((r) => r.data),
  cancel: (id: number, reason?: string) =>
    apiClient.post<Donation>(`/donations/${id}/cancel`, { reason }).then((r) => r.data),
  accept: (
    id: number,
    params?: {
      requirement_id?: number;
      notes?: string;
      delivery_mode?: "partner" | "self_pickup";
      delivery_partner_id?: number;
    }
  ) =>
    apiClient
      .post<Donation>(
        `/donations/${id}/accept`,
        {
          notes: params?.notes,
          delivery_mode: params?.delivery_mode || "partner",
          delivery_partner_id: params?.delivery_partner_id,
        },
        { params: params?.requirement_id ? { requirement_id: params.requirement_id } : undefined }
      )
      .then((r) => r.data),
  remove: (id: number) => apiClient.delete(`/donations/${id}`).then((r) => r.data),
  uploadImages: (id: number, files: File[]) => {
    const formData = new FormData();
    files.forEach((f) => formData.append("files", f));
    return apiClient
      .post<UploadedImage[]>(`/donations/${id}/images`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      })
      .then((r) => r.data);
  },
};

export const requirementsApi = {
  list: (params?: Record<string, string | undefined>) =>
    apiClient.get<FoodRequirement[]>("/requirements", { params }).then((r) => r.data),
  create: (data: Record<string, unknown>) =>
    apiClient.post<FoodRequirement>("/requirements", data).then((r) => r.data),
  update: (id: number, data: Record<string, unknown>) =>
    apiClient.put<FoodRequirement>(`/requirements/${id}`, data).then((r) => r.data),
  remove: (id: number) => apiClient.delete(`/requirements/${id}`).then((r) => r.data),
};

export const matchesApi = {
  list: (params?: Record<string, string | number | boolean | undefined>) =>
    apiClient.get<MatchResult[]>("/matches", { params }).then((r) => r.data),
  get: (id: number) => apiClient.get<MatchResult>(`/matches/${id}`).then((r) => r.data),
  reject: (id: number) => apiClient.put<MatchResult>(`/matches/${id}/reject`).then((r) => r.data),
  recalculate: () =>
    apiClient.post<{ recalculated_pairs: number; eligible_matches: number; message: string }>("/matches/recalculate").then((r) => r.data),
};

export const requestsApi = {
  list: (params?: { status?: string }) =>
    apiClient.get<DonationRequest[]>("/requests", { params }).then((r) => r.data),
  create: (data: {
    donation_id: number;
    requirement_id?: number;
    requested_quantity_kg?: number;
    proposed_pickup_time?: string;
    message?: string;
  }) => apiClient.post<DonationRequest>("/requests", data).then((r) => r.data),
  accept: (id: number, data?: Record<string, unknown>) =>
    apiClient.put<DonationRequest>(`/requests/${id}/accept`, data || {}).then((r) => r.data),
  reject: (id: number, data?: Record<string, unknown>) =>
    apiClient.put<DonationRequest>(`/requests/${id}/reject`, data || {}).then((r) => r.data),
};

export const trackingApi = {
  list: () => apiClient.get<TrackingRecord[]>("/tracking").then((r) => r.data),
  get: (donationId: number) =>
    apiClient.get<TrackingRecord>(`/tracking/${donationId}`).then((r) => r.data),
  claim: (donationId: number) =>
    apiClient.post<TrackingRecord>(`/tracking/${donationId}/claim`).then((r) => r.data),
  updateStatus: (donationId: number, data: Record<string, unknown>) =>
    apiClient.put<TrackingRecord>(`/tracking/${donationId}/status`, data).then((r) => r.data),
  updateLocation: (
    donationId: number,
    data: { latitude: number; longitude: number; speed_kmh?: number | null }
  ) => apiClient.put<TrackingRecord>(`/tracking/${donationId}/location`, data).then((r) => r.data),
  availablePartners: (donationId?: number) =>
    apiClient
      .get<AvailableDeliveryPartner[]>("/tracking/partners", {
        params: donationId !== undefined ? { donation_id: donationId } : undefined,
      })
      .then((r) => r.data),
  updateDeliveryMethod: (
    donationId: number,
    data: {
      delivery_mode: "partner" | "self_pickup";
      delivery_partner_id?: number;
      notes?: string;
    }
  ) =>
    apiClient
      .put<TrackingRecord>(`/tracking/${donationId}/delivery-method`, data)
      .then((r) => r.data),
};

export const geoApi = {
  geocode: (q: string, limit = 5) =>
    apiClient.get<GeoPlace[]>("/geo/geocode", { params: { q, limit } }).then((r) => r.data),
  reverse: (lat: number, lng: number) =>
    apiClient.get<GeoPlace>("/geo/reverse", { params: { lat, lng } }).then((r) => r.data),
  route: (fromLat: number, fromLng: number, toLat: number, toLng: number) =>
    apiClient
      .get<RouteResult>("/geo/route", {
        params: { from_lat: fromLat, from_lng: fromLng, to_lat: toLat, to_lng: toLng },
      })
      .then((r) => r.data),
};

export const dashboardApi = {
  publicStats: () => apiClient.get<PublicImpactStats>("/dashboard/public").then((r) => r.data),
  donor: () => apiClient.get<DonorDashboardData>("/dashboard/donor").then((r) => r.data),
  ngo: () => apiClient.get<NGODashboardData>("/dashboard/ngo").then((r) => r.data),
  delivery: () => apiClient.get<DeliveryDashboardData>("/dashboard/delivery").then((r) => r.data),
};

export const notificationsApi = {
  list: () =>
    apiClient
      .get<{ items: NotificationItem[]; unread_count: number }>("/notifications")
      .then((r) => r.data),
  markRead: (id: number) =>
    apiClient.put<NotificationItem>(`/notifications/${id}/read`).then((r) => r.data),
  markAllRead: () => apiClient.put("/notifications/read-all").then((r) => r.data),
};

export const issuesApi = {
  submit: (data: {
    reporter_name?: string;
    reporter_email?: string;
    issue_type: IssueType;
    donation_id?: number;
    subject: string;
    description: string;
    priority?: IssuePriority;
  }) => apiClient.post<ReportedIssue>("/issues", data).then((r) => r.data),
  mine: () => apiClient.get<ReportedIssue[]>("/issues/mine").then((r) => r.data),
};

export const adminApi = {
  overview: () => apiClient.get<AdminDashboardData>("/admin/overview").then((r) => r.data),
  users: (role?: string) =>
    apiClient.get<User[]>("/admin/users", { params: role ? { role } : undefined }).then((r) => r.data),
  updateUser: (id: number, data: { is_active?: boolean; verified?: boolean }) =>
    apiClient.put<User>(`/admin/users/${id}`, data).then((r) => r.data),
  donations: (status?: string) =>
    apiClient.get<Donation[]>("/admin/donations", { params: status ? { status } : undefined }).then((r) => r.data),
  requirements: (status?: string) =>
    apiClient
      .get<FoodRequirement[]>("/admin/requirements", { params: status ? { status } : undefined })
      .then((r) => r.data),
  deliveries: () => apiClient.get<TrackingRecord[]>("/admin/deliveries").then((r) => r.data),
  issues: (status?: string) =>
    apiClient.get<ReportedIssue[]>("/admin/issues", { params: status ? { status } : undefined }).then((r) => r.data),
  updateIssue: (
    id: number,
    data: { status?: IssueStatus; priority?: IssuePriority; admin_notes?: string }
  ) => apiClient.put<ReportedIssue>(`/admin/issues/${id}`, data).then((r) => r.data),
  activity: (limit = 100) =>
    apiClient.get<ActivityLogItem[]>("/admin/activity", { params: { limit } }).then((r) => r.data),
};
