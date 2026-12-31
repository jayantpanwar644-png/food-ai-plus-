import type { RealtimeChannel } from "@supabase/supabase-js";
import { requireSupabase } from "@/lib/supabase";

export type SupabaseRole = "donor" | "ngo" | "receiver" | "delivery" | "admin";

export interface SupabaseProfile {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: SupabaseRole;
  organization_name: string;
  address: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  avatar_url: string | null;
  vehicle_type: string | null;
  vehicle_number: string | null;
  service_radius_km: number;
  is_available: boolean;
  verified: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SupabaseDonation {
  id: string;
  donation_code: string;
  donor_id: string;
  food_name: string;
  food_category: string;
  quantity: number;
  remaining_quantity: number;
  unit: string;
  food_description: string;
  preparation_time: string;
  expiry_time: string;
  food_image: string | null;
  pickup_address: string;
  city: string;
  latitude: number;
  longitude: number;
  contact_number: string;
  delivery_mode: "partner" | "self_pickup";
  status: string;
  is_safe: boolean;
  safety_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupabaseFoodRequest {
  id: string;
  request_code: string;
  receiver_id: string;
  food_category: string;
  required_quantity: number;
  unit: string;
  number_of_people: number;
  required_before: string;
  urgency_level: "low" | "normal" | "high" | "critical";
  delivery_address: string;
  city: string;
  latitude: number;
  longitude: number;
  max_distance_km: number;
  notes: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface SupabaseMatch {
  id: string;
  donation_id: string;
  request_id: string | null;
  donor_id: string;
  receiver_id: string;
  match_percentage: number;
  distance_km: number;
  matched_quantity: number;
  score_breakdown: Record<string, number>;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface SupabaseNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  notification_type: string;
  related_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface SupabaseTransaction {
  id: string;
  transaction_code: string;
  donation_id: string;
  request_id: string | null;
  match_id: string | null;
  donor_id: string;
  receiver_id: string;
  delivery_partner_id: string | null;
  delivery_mode: "partner" | "self_pickup";
  quantity: number;
  unit: string;
  status: string;
  notes: string | null;
  created_at: string;
  completed_at: string | null;
}

function formatSupabaseError(error: { message?: string; code?: string } | null, fallback: string): Error {
  if (!error) return new Error(fallback);
  if (error.code === "23505") return new Error("A duplicate record already exists.");
  if (error.code === "42501") return new Error("You are not authorized to perform this action.");
  return new Error(error.message || fallback);
}

/**
 * Supabase Auth service (registration, login, logout, session, forgot password).
 * Profile row is created automatically in PostgreSQL via trigger `on_auth_user_created`.
 */
export const supabaseAuthService = {
  async register(input: {
    email: string;
    password: string;
    full_name: string;
    phone: string;
    role: Exclude<SupabaseRole, "admin">;
    organization_name: string;
    address: string;
    city: string;
    latitude?: number | null;
    longitude?: number | null;
    vehicle_type?: string;
    vehicle_number?: string;
  }) {
    const sb = requireSupabase();
    const { data, error } = await sb.auth.signUp({
      email: input.email.trim(),
      password: input.password,
      options: {
        data: {
          full_name: input.full_name.trim(),
          phone: input.phone.trim(),
          role: input.role,
          organization_name: input.organization_name.trim(),
          address: input.address.trim(),
          city: input.city.trim(),
          latitude: input.latitude ?? "",
          longitude: input.longitude ?? "",
          vehicle_type: input.vehicle_type ?? "",
          vehicle_number: input.vehicle_number ?? "",
        },
      },
    });
    if (error) throw formatSupabaseError(error, "Registration failed.");
    return data;
  },

  async login(email: string, password: string) {
    const sb = requireSupabase();
    const { data, error } = await sb.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw formatSupabaseError(error, "Invalid email or password.");
    return data;
  },

  async logout() {
    const sb = requireSupabase();
    const { error } = await sb.auth.signOut();
    if (error) throw formatSupabaseError(error, "Logout failed.");
  },

  async getSession() {
    const sb = requireSupabase();
    const { data, error } = await sb.auth.getSession();
    if (error) throw formatSupabaseError(error, "Failed to verify session.");
    return data.session;
  },

  async forgotPassword(email: string, redirectTo?: string) {
    const sb = requireSupabase();
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: redirectTo || `${window.location.origin}/reset-password`,
    });
    if (error) throw formatSupabaseError(error, "Could not send password reset email.");
  },

  async getMyProfile(): Promise<SupabaseProfile | null> {
    const sb = requireSupabase();
    const { data: userRes, error: authErr } = await sb.auth.getUser();
    if (authErr || !userRes.user) return null;
    const { data, error } = await sb
      .from("profiles")
      .select("*")
      .eq("id", userRes.user.id)
      .single();
    if (error) throw formatSupabaseError(error, "Could not load user profile.");
    return data as SupabaseProfile;
  },
};

/**
 * Global shared FoodBridge AI data service backed by Supabase PostgreSQL + RLS + RPCs.
 */
export const supabaseFoodService = {
  // Global receiver feed: fetches ALL eligible available donations across EVERY donor
  // (never filters by logged-in receiver ID; RLS enforces eligibility + security).
  async listAvailableDonations(filters?: { category?: string; search?: string }): Promise<SupabaseDonation[]> {
    const sb = requireSupabase();
    let q = sb
      .from("donations")
      .select("*")
      .in("status", ["available", "partially_claimed"])
      .eq("is_safe", true)
      .gt("remaining_quantity", 0)
      .gt("expiry_time", new Date().toISOString())
      .order("created_at", { ascending: false });

    if (filters?.category && filters.category !== "All") {
      q = q.eq("food_category", filters.category);
    }
    if (filters?.search?.trim()) {
      const term = filters.search.trim();
      q = q.or(`food_name.ilike.%${term}%,food_description.ilike.%${term}%,city.ilike.%${term}%,pickup_address.ilike.%${term}%`);
    }

    const { data, error } = await q;
    if (error) throw formatSupabaseError(error, "Failed to load available donations.");
    return (data || []) as SupabaseDonation[];
  },

  async listMyDonations(donorId: string): Promise<SupabaseDonation[]> {
    const sb = requireSupabase();
    const { data, error } = await sb
      .from("donations")
      .select("*")
      .eq("donor_id", donorId)
      .order("created_at", { ascending: false });
    if (error) throw formatSupabaseError(error, "Failed to load your donations.");
    return (data || []) as SupabaseDonation[];
  },

  async createDonation(payload: {
    donor_id: string;
    food_name: string;
    food_category: string;
    quantity: number;
    unit?: string;
    food_description?: string;
    preparation_time: string;
    expiry_time: string;
    food_image?: string | null;
    pickup_address: string;
    city?: string;
    latitude: number;
    longitude: number;
    contact_number?: string;
    delivery_mode?: "partner" | "self_pickup";
  }): Promise<SupabaseDonation> {
    const sb = requireSupabase();
    const { data, error } = await sb
      .from("donations")
      .insert({
        ...payload,
        remaining_quantity: payload.quantity,
        unit: payload.unit || "kg",
        status: "available",
        is_safe: true,
      })
      .select("*")
      .single();
    if (error) throw formatSupabaseError(error, "Failed to create donation.");
    return data as SupabaseDonation;
  },

  async createFoodRequest(payload: {
    receiver_id: string;
    food_category: string;
    required_quantity: number;
    unit?: string;
    number_of_people: number;
    required_before: string;
    urgency_level?: "low" | "normal" | "high" | "critical";
    delivery_address: string;
    city?: string;
    latitude: number;
    longitude: number;
    max_distance_km?: number;
    notes?: string;
  }): Promise<SupabaseFoodRequest> {
    const sb = requireSupabase();
    const { data, error } = await sb
      .from("food_requests")
      .insert({
        ...payload,
        unit: payload.unit || "kg",
        urgency_level: payload.urgency_level || "normal",
        max_distance_km: payload.max_distance_km || 25,
        status: "open",
      })
      .select("*")
      .single();
    if (error) throw formatSupabaseError(error, "Failed to create food request.");
    return data as SupabaseFoodRequest;
  },

  async listMatches(): Promise<SupabaseMatch[]> {
    const sb = requireSupabase();
    const { data, error } = await sb
      .from("matches")
      .select("*")
      .order("match_percentage", { ascending: false });
    if (error) throw formatSupabaseError(error, "Failed to load matches.");
    return (data || []) as SupabaseMatch[];
  },

  async listNotifications(): Promise<SupabaseNotification[]> {
    const sb = requireSupabase();
    const { data, error } = await sb
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw formatSupabaseError(error, "Failed to load notifications.");
    return (data || []) as SupabaseNotification[];
  },

  async markNotificationRead(id: string): Promise<void> {
    const sb = requireSupabase();
    const { error } = await sb.from("notifications").update({ is_read: true }).eq("id", id);
    if (error) throw formatSupabaseError(error, "Failed to mark notification read.");
  },

  async listTransactions(): Promise<SupabaseTransaction[]> {
    const sb = requireSupabase();
    const { data, error } = await sb
      .from("transactions")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw formatSupabaseError(error, "Failed to load transactions.");
    return (data || []) as SupabaseTransaction[];
  },

  async listAvailableDeliveryPartners(): Promise<SupabaseProfile[]> {
    const sb = requireSupabase();
    const { data, error } = await sb
      .from("profiles")
      .select("*")
      .eq("role", "delivery")
      .eq("is_active", true)
      .eq("is_available", true);
    if (error) throw formatSupabaseError(error, "Failed to load delivery partners.");
    return (data || []) as SupabaseProfile[];
  },

  // Atomic acceptance RPC preventing double-acceptance & partial-quantity over-claiming
  async acceptDonationAtomic(input: {
    donationId: string;
    requestId?: string | null;
    quantity?: number | null;
    deliveryMode?: "partner" | "self_pickup";
    deliveryPartnerId?: string | null;
    notes?: string | null;
  }): Promise<SupabaseTransaction> {
    const sb = requireSupabase();
    const { data, error } = await sb.rpc("accept_donation_atomic", {
      p_donation_id: input.donationId,
      p_request_id: input.requestId ?? null,
      p_quantity: input.quantity ?? null,
      p_delivery_mode: input.deliveryMode ?? "self_pickup",
      p_delivery_partner_id: input.deliveryPartnerId ?? null,
      p_notes: input.notes ?? null,
    });
    if (error) throw formatSupabaseError(error, "Could not accept donation.");
    return data as SupabaseTransaction;
  },

  async completeTransactionAtomic(transactionId: string): Promise<SupabaseTransaction> {
    const sb = requireSupabase();
    const { data, error } = await sb.rpc("complete_transaction_atomic", {
      p_transaction_id: transactionId,
    });
    if (error) throw formatSupabaseError(error, "Could not complete transaction.");
    return data as SupabaseTransaction;
  },

  // Storage upload scoped to <auth.uid()>/<uuid>.<ext> (matches 004_storage.sql RLS)
  async uploadImage(bucket: "food-images" | "organization-logos", userId: string, file: File): Promise<string> {
    const sb = requireSupabase();
    const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowed.has(file.type)) {
      throw new Error("Only JPG, PNG, and WEBP images are allowed.");
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error("Image must be 5 MB or smaller.");
    }
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from(bucket).upload(path, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });
    if (error) throw formatSupabaseError(error, "Image upload failed.");
    const { data } = sb.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  },

  // Real-time Postgres Changes subscription across all 5 live tables
  subscribeRealtime(onChange: (table: string, eventType: string, payload: Record<string, unknown>) => void): () => void {
    const sb = requireSupabase();
    const tables = ["donations", "food_requests", "matches", "notifications", "transactions"];
    let channel: RealtimeChannel = sb.channel("foodbridge-live-sync");
    for (const table of tables) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        (payload) => onChange(table, payload.eventType, payload as unknown as Record<string, unknown>)
      );
    }
    channel.subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  },
};
