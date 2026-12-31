import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTimeRemaining(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return "Expired";
  const hours = Math.floor(diffMs / 3600000);
  const mins = Math.floor((diffMs % 3600000) / 60000);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h left`;
  }
  return `${hours}h ${mins}m left`;
}

export function getMatchBadgeStyle(score: number): {
  label: string;
  bg: string;
  text: string;
  border: string;
} {
  if (score >= 90) {
    return {
      label: "Excellent Match",
      bg: "bg-emerald-950/70",
      text: "text-emerald-300",
      border: "border-emerald-500/40",
    };
  }
  if (score >= 75) {
    return {
      label: "Good Match",
      bg: "bg-emerald-950/50",
      text: "text-emerald-400",
      border: "border-emerald-500/30",
    };
  }
  if (score >= 50) {
    return {
      label: "Moderate Match",
      bg: "bg-[#F26B27]/15",
      text: "text-[#ff8b4d]",
      border: "border-[#F26B27]/40",
    };
  }
  return {
    label: "Low Match",
    bg: "bg-white/[0.05]",
    text: "text-stone-400",
    border: "border-white/15",
  };
}

export function resolveMediaUrl(url: string | undefined | null): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
  if (url.startsWith("/uploads/") && (apiBase.startsWith("http://") || apiBase.startsWith("https://"))) {
    const origin = apiBase.replace(/\/api$/, "");
    return `${origin}${url}`;
  }
  return url;
}

export function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const FIELD_LABELS: Record<string, string> = {
  food_name: "Food Name",
  food_category: "Food Category",
  food_description: "Food Description",
  available_quantity_kg: "Available Quantity (KG)",
  preparation_date: "Preparation Date",
  preparation_time: "Preparation Time",
  expiry_date: "Expiry Date",
  safe_consumption_deadline: "Safe Consumption Deadline",
  food_condition: "Food Condition",
  storage_condition: "Storage Condition",
  estimated_people_served: "Est. People Served",
  pickup_location: "Pickup Location",
  complete_address: "Complete Address",
  contact_number: "Contact Number",
  additional_instructions: "Additional Instructions",
  full_name: "Full Name",
  email: "Email Address",
  phone: "Phone Number",
  password: "Password",
  new_password: "New Password",
  organization_name: "Organization Name",
  address: "Street Address",
  city: "City / Area",
  vehicle_number: "Vehicle Number",
  required_food_name: "Required Food Name",
  required_quantity_kg: "Required Quantity (KG)",
  people_to_feed: "People to Feed",
  preferred_pickup_location: "Preferred Pickup Area",
  max_distance_km: "Max Distance (KM)",
  required_delivery_time: "Required Delivery Time",
  subject: "Subject",
  description: "Description",
  reporter_name: "Your Name",
  reporter_email: "Email Address",
};

function humanizeField(loc: unknown): string {
  if (!Array.isArray(loc) || loc.length === 0) return "";
  const raw = String(loc[loc.length - 1]);
  if (raw === "body") return "";
  if (FIELD_LABELS[raw]) return FIELD_LABELS[raw];
  return raw
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function extractErrorMessage(err: unknown, fallback = "Something went wrong."): string {
  const e = err as { response?: { data?: { detail?: unknown } }; message?: string };
  const detail = e?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((d: { loc?: unknown; msg?: string }) => {
        const msg = (d?.msg || JSON.stringify(d)).replace(/^Value error,\s*/i, "");
        const field = humanizeField(d?.loc);
        return field ? `${field}: ${msg}` : msg;
      })
      .join(" | ");
  }
  return e?.message || fallback;
}
