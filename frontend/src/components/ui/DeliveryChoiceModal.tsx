import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, MapPin, Phone, Truck, UserCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { extractErrorMessage } from "@/lib/utils";
import { trackingApi } from "@/services/api";
import type { AvailableDeliveryPartner, DeliverySelection } from "@/types";

export interface DeliveryChoiceTarget {
  donationId: number;
  foodName: string;
  donorOrganization?: string | null;
  pickupLocation?: string | null;
  completeAddress?: string | null;
  contactNumber?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  instructions?: string | null;
}

interface DeliveryChoiceModalProps {
  open: boolean;
  target: DeliveryChoiceTarget | null;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (selection: DeliverySelection) => Promise<void> | void;
}

export const DeliveryChoiceModal: React.FC<DeliveryChoiceModalProps> = ({
  open,
  target,
  loading = false,
  onClose,
  onConfirm,
}) => {
  const [partners, setPartners] = useState<AvailableDeliveryPartner[]>([]);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [mode, setMode] = useState<"partner" | "self_pickup">("self_pickup");
  const [selectedPartnerId, setSelectedPartnerId] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !target) return;
    let active = true;
    setFetching(true);
    setFetchError("");
    setPartners([]);
    setSelectedPartnerId(null);

    trackingApi
      .availablePartners(target.donationId)
      .then((list) => {
        if (!active) return;
        setPartners(list);
        if (list.length > 0) {
          setMode("partner");
          setSelectedPartnerId(list[0].id);
        } else {
          // Real DB check found zero registered/available delivery partners -> default to self-pickup
          setMode("self_pickup");
          setSelectedPartnerId(null);
        }
      })
      .catch((err) => {
        if (!active) return;
        setFetchError(extractErrorMessage(err, "Could not load registered delivery partners."));
        setMode("self_pickup");
      })
      .finally(() => {
        if (active) setFetching(false);
      });

    return () => {
      active = false;
    };
  }, [open, target?.donationId]);

  if (!open || !target) return null;

  const hasCoords =
    target.latitude !== null &&
    target.latitude !== undefined &&
    target.longitude !== null &&
    target.longitude !== undefined &&
    Number.isFinite(target.latitude) &&
    Number.isFinite(target.longitude);

  const mapsUrl = hasCoords
    ? `https://www.openstreetmap.org/directions?to=${target.latitude}%2C${target.longitude}`
    : target.completeAddress
    ? `https://www.openstreetmap.org/search?query=${encodeURIComponent(target.completeAddress)}`
    : null;

  const handleConfirm = () => {
    if (mode === "partner" && partners.length > 0) {
      const chosen = partners.find((p) => p.id === selectedPartnerId) || undefined;
      onConfirm({
        delivery_mode: "partner",
        delivery_partner_id: chosen?.id,
        partner_name: chosen?.full_name,
      });
      return;
    }
    onConfirm({ delivery_mode: "self_pickup" });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#101210] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
              Confirm Order &amp; Delivery Method
            </p>
            <h3 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
              How will &ldquo;{target.foodName}&rdquo; be delivered?
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Real Donor Pickup Address Card (Always visible so receiver knows where food is) */}
        <div className="mt-5 rounded-2xl border border-emerald-500/30 bg-emerald-950/25 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold uppercase tracking-wider text-emerald-400">
              Donor Pickup Address
            </span>
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:underline"
              >
                Open Map Directions <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          {target.donorOrganization && (
            <p className="mt-1.5 text-sm font-bold text-[#F5F5F0]">{target.donorOrganization}</p>
          )}
          <p className="mt-1 flex items-start gap-1.5 text-stone-200">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F26B27]" />
            <span>
              {target.completeAddress || target.pickupLocation || "Address on file (check details after confirming)"}
              {target.completeAddress && target.pickupLocation && !target.completeAddress.includes(target.pickupLocation)
                ? `, ${target.pickupLocation}`
                : ""}
            </span>
          </p>
          {target.contactNumber && (
            <p className="mt-1 flex items-center gap-1.5 text-stone-300">
              <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              {target.contactNumber}
            </p>
          )}
          {target.instructions && (
            <p className="mt-1.5 text-stone-400">
              <strong className="text-stone-200">Instructions:</strong> {target.instructions}
            </p>
          )}
        </div>

        {/* Live Registered Delivery Partner Check */}
        <div className="mt-5 space-y-3">
          {fetching ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-6 text-xs text-stone-300">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#F26B27] border-t-transparent" />
              Checking real registered delivery partners...
            </div>
          ) : fetchError ? (
            <div className="rounded-xl border border-red-500/35 bg-red-950/50 px-4 py-3 text-xs text-red-200">
              {fetchError}
            </div>
          ) : partners.length === 0 ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-950/40 p-4 text-xs text-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <p className="font-semibold text-amber-100">
                  No delivery partner is available right now
                </p>
                <p className="mt-1 text-amber-200/85">
                  No active delivery partner is registered in the system. The receiver will collect this order directly from the donor&apos;s pickup address shown above.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                {partners.length} Registered Delivery Partner{partners.length === 1 ? "" : "s"} Available
              </p>

              <button
                type="button"
                onClick={() => setMode("partner")}
                className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                  mode === "partner"
                    ? "border-[#F26B27] bg-[#F26B27]/12 text-[#F5F5F0]"
                    : "border-white/10 bg-white/[0.02] text-stone-300 hover:border-white/25"
                }`}
              >
                <Truck className={`mt-0.5 h-5 w-5 shrink-0 ${mode === "partner" ? "text-[#F26B27]" : "text-stone-400"}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Assign a Registered Delivery Partner</p>
                  <p className="text-xs text-stone-400">
                    Choose an available partner below to pick up from the donor and deliver to the NGO.
                  </p>
                </div>
              </button>

              {mode === "partner" && (
                <div className="ml-2 space-y-2 border-l-2 border-[#F26B27]/35 pl-3">
                  {partners.map((p) => {
                    const chosen = selectedPartnerId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPartnerId(p.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                          chosen
                            ? "border-emerald-500/60 bg-emerald-950/35 text-white"
                            : "border-white/10 bg-white/[0.02] text-stone-300 hover:border-white/25"
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#F5F5F0]">{p.full_name}</span>
                            {p.verified && <Badge variant="success">Verified</Badge>}
                          </div>
                          <p className="mt-0.5 text-stone-400">
                            {p.vehicle_type} • {p.vehicle_number} • {p.city} • {p.phone}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          {p.distance_km !== null && p.distance_km !== undefined && (
                            <p className="font-semibold text-emerald-400">{p.distance_km} km away</p>
                          )}
                          {chosen && <CheckCircle2 className="ml-auto mt-1 h-4 w-4 text-emerald-400" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Self-Pickup option (always selectable, auto-selected when no delivery partner exists) */}
          <button
            type="button"
            onClick={() => setMode("self_pickup")}
            className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
              mode === "self_pickup"
                ? "border-emerald-500 bg-emerald-950/40 text-[#F5F5F0]"
                : "border-white/10 bg-white/[0.02] text-stone-300 hover:border-white/25"
            }`}
          >
            <UserCheck className={`mt-0.5 h-5 w-5 shrink-0 ${mode === "self_pickup" ? "text-emerald-400" : "text-stone-400"}`} />
            <div>
              <p className="text-sm font-semibold">Receiver Self-Pickup (Own Arrangement)</p>
              <p className="text-xs text-stone-400">
                The receiver/NGO picks up the order directly from the donor&apos;s address above and updates pickup/completion status.
              </p>
            </div>
          </button>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5 border-t border-white/10 pt-4">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={loading}
            disabled={fetching}
            onClick={handleConfirm}
          >
            {mode === "self_pickup"
              ? "Confirm Order (Self-Pickup)"
              : selectedPartnerId
              ? "Confirm & Assign Partner"
              : "Confirm Order"}
          </Button>
        </div>
      </div>
    </div>
  );
};
