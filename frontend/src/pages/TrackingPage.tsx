import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  Radio,
  Truck,
  UserCheck,
  X,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { DonationsOverviewMap, MapMarkerPoint } from "@/components/maps/DonationsOverviewMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { DeliveryChoiceModal } from "@/components/ui/DeliveryChoiceModal";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import { extractErrorMessage, formatDateTime } from "@/lib/utils";
import { useAuth, useRealtimeEvents } from "@/context/AuthContext";
import { geoApi, issuesApi, trackingApi } from "@/services/api";
import type { DeliverySelection, RouteResult, TrackingRecord } from "@/types";

const STAGES = [
  "Donation Created",
  "Donation Accepted",
  "Pickup Scheduled",
  "Food Collected",
  "Food Delivered",
  "Donation Completed",
] as const;

export const TrackingPage: React.FC = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const [records, setRecords] = useState<TrackingRecord[]>([]);
  const [selected, setSelected] = useState<TrackingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState("");
  const [msg, setMsg] = useState("");

  const [notes, setNotes] = useState("");
  const [volunteerName, setVolunteerName] = useState("");
  const [volunteerPhone, setVolunteerPhone] = useState("");
  const [updating, setUpdating] = useState(false);

  const [reportOpen, setReportOpen] = useState(false);
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
  const [reportType, setReportType] = useState<"delivery_delay" | "food_safety" | "quality_issue" | "other">("delivery_delay");
  const [reportSubject, setReportSubject] = useState("");
  const [reportDesc, setReportDesc] = useState("");

  const [roadRoute, setRoadRoute] = useState<RouteResult | null>(null);
  const [driverRoute, setDriverRoute] = useState<RouteResult | null>(null);
  const [sharingGps, setSharingGps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState("");
  const watchIdRef = useRef<number | null>(null);
  const lastPushRef = useRef<number>(0);

  const loadTracking = useCallback(async () => {
    setLoading(true);
    setErrMsg("");
    try {
      if (id) {
        const rec = await trackingApi.get(Number(id));
        setSelected(rec);
      } else {
        const list = await trackingApi.list();
        setRecords(list);
        setSelected((prev) => {
          if (list.length === 0) return null;
          if (!prev) return list[0];
          return list.find((r) => r.id === prev.id) || list[0];
        });
      }
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadTracking();
  }, [loadTracking]);

  useRealtimeEvents(
    ["donation_accepted", "donation_cancelled", "delivery_claimed", "delivery_status_updated"],
    loadTracking
  );

  // Instant in-place GPS pin movement when delivery partner broadcasts live coordinates
  useRealtimeEvents(["driver_location_updated"], (ev) => {
    const d = ev.data as {
      donation_id?: number;
      driver_latitude?: number;
      driver_longitude?: number;
      driver_speed_kmh?: number | null;
      driver_location_updated_at?: string;
    };
    if (!d.donation_id) return;
    setSelected((prev) =>
      prev && prev.donation_id === d.donation_id
        ? {
            ...prev,
            driver_latitude: d.driver_latitude ?? prev.driver_latitude,
            driver_longitude: d.driver_longitude ?? prev.driver_longitude,
            driver_speed_kmh: d.driver_speed_kmh ?? prev.driver_speed_kmh,
            driver_location_updated_at: d.driver_location_updated_at ?? prev.driver_location_updated_at,
          }
        : prev
    );
    setRecords((prev) =>
      prev.map((r) =>
        r.donation_id === d.donation_id
          ? {
              ...r,
              driver_latitude: d.driver_latitude ?? r.driver_latitude,
              driver_longitude: d.driver_longitude ?? r.driver_longitude,
              driver_speed_kmh: d.driver_speed_kmh ?? r.driver_speed_kmh,
              driver_location_updated_at: d.driver_location_updated_at ?? r.driver_location_updated_at,
            }
          : r
      )
    );
  });

  // Fetch real OSRM road route between Donor pickup and NGO drop-off
  useEffect(() => {
    let active = true;
    if (
      !selected ||
      !selected.ngo_latitude ||
      !selected.ngo_longitude ||
      !Number.isFinite(selected.donor_latitude) ||
      !Number.isFinite(selected.donor_longitude)
    ) {
      setRoadRoute(null);
      return;
    }
    geoApi
      .route(
        selected.donor_latitude,
        selected.donor_longitude,
        selected.ngo_latitude,
        selected.ngo_longitude
      )
      .then((res) => {
        if (active) setRoadRoute(res);
      })
      .catch(() => {
        if (active) setRoadRoute(null);
      });
    return () => {
      active = false;
    };
  }, [
    selected?.donation_id,
    selected?.donor_latitude,
    selected?.donor_longitude,
    selected?.ngo_latitude,
    selected?.ngo_longitude,
  ]);

  // Fetch real OSRM route from live driver position to active target (pickup before collected, drop-off after)
  useEffect(() => {
    let active = true;
    if (
      !selected ||
      selected.driver_latitude == null ||
      selected.driver_longitude == null ||
      selected.current_status === "Donation Completed" ||
      selected.current_status === "Donation Cancelled"
    ) {
      setDriverRoute(null);
      return;
    }
    const collectedAlready =
      selected.current_status === "Food Collected" || selected.current_status === "Food Delivered";
    const targetLat = collectedAlready ? selected.ngo_latitude : selected.donor_latitude;
    const targetLng = collectedAlready ? selected.ngo_longitude : selected.donor_longitude;
    if (targetLat == null || targetLng == null) {
      setDriverRoute(null);
      return;
    }
    geoApi
      .route(selected.driver_latitude, selected.driver_longitude, targetLat, targetLng)
      .then((res) => {
        if (active) setDriverRoute(res);
      })
      .catch(() => {
        if (active) setDriverRoute(null);
      });
    return () => {
      active = false;
    };
  }, [
    selected?.donation_id,
    selected?.driver_latitude,
    selected?.driver_longitude,
    selected?.current_status,
    selected?.donor_latitude,
    selected?.donor_longitude,
    selected?.ngo_latitude,
    selected?.ngo_longitude,
  ]);

  // Clean up GPS watcher on unmount or delivery switch
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [selected?.donation_id]);

  const pushDriverCoords = async (pos: GeolocationPosition, force = false) => {
    if (!selected) return;
    const nowMs = Date.now();
    if (!force && nowMs - lastPushRef.current < 4000) return;
    lastPushRef.current = nowMs;
    const speedKmh =
      pos.coords.speed !== null && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
        ? Number((pos.coords.speed * 3.6).toFixed(1))
        : undefined;
    try {
      const updated = await trackingApi.updateLocation(selected.donation_id, {
        latitude: Number(pos.coords.latitude.toFixed(6)),
        longitude: Number(pos.coords.longitude.toFixed(6)),
        speed_kmh: speedKmh,
      });
      setSelected(updated);
      setGpsStatus(
        pos.coords.accuracy > 500
          ? `Approx. location sent (±${(pos.coords.accuracy / 1000).toFixed(1)} km — coarse desktop/Wi-Fi fix) at ${new Date().toLocaleTimeString()}`
          : `Live GPS sent at ${new Date().toLocaleTimeString()} (±${Math.round(pos.coords.accuracy)}m)`
      );
      setErrMsg("");
    } catch (err) {
      setErrMsg(extractErrorMessage(err, "Failed to update live GPS location."));
    }
  };

  const handleSendGpsOnce = () => {
    if (!navigator.geolocation) {
      setErrMsg("Geolocation is not supported by this browser.");
      return;
    }
    setGpsStatus("Reading device GPS location...");
    navigator.geolocation.getCurrentPosition(
      (pos) => pushDriverCoords(pos, true),
      (err) => {
        setGpsStatus("");
        setErrMsg(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Enable browser location access to share live GPS."
            : "Could not obtain GPS position."
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleToggleGpsSharing = () => {
    if (sharingGps) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setSharingGps(false);
      setGpsStatus("Live GPS sharing stopped.");
      return;
    }
    if (!navigator.geolocation) {
      setErrMsg("Geolocation is not supported by this browser.");
      return;
    }
    setErrMsg("");
    setGpsStatus("Starting live GPS tracking...");
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        pushDriverCoords(pos, false);
      },
      (err) => {
        setSharingGps(false);
        setGpsStatus("");
        setErrMsg(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Enable browser location access to share live GPS."
            : "GPS signal interrupted."
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 4000 }
    );
    watchIdRef.current = watchId;
    setSharingGps(true);
  };

  const handleAdvanceStatus = async (nextStatus: string) => {
    if (!selected) return;
    setUpdating(true);
    setErrMsg("");
    setMsg("");
    try {
      const updated = await trackingApi.updateStatus(selected.donation_id, {
        status: nextStatus,
        notes: notes || undefined,
        volunteer_name: volunteerName || undefined,
        volunteer_phone: volunteerPhone || undefined,
      });
      setSelected(updated);
      setNotes("");
      setMsg(`Tracking status updated to "${nextStatus}".`);
      if (!id) {
        const list = await trackingApi.list();
        setRecords(list);
      }
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setUpdating(false);
    }
  };

  const handleClaim = async () => {
    if (!selected) return;
    setUpdating(true);
    setErrMsg("");
    setMsg("");
    try {
      const updated = await trackingApi.claim(selected.donation_id);
      setSelected(updated);
      setMsg("Delivery job claimed! You can now update pickup and delivery statuses.");
      if (!id) {
        const list = await trackingApi.list();
        setRecords(list);
      }
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setUpdating(false);
    }
  };

  const handleUpdateDeliveryMethod = async (selection: DeliverySelection) => {
    if (!selected) return;
    setUpdating(true);
    setErrMsg("");
    setMsg("");
    try {
      const updated = await trackingApi.updateDeliveryMethod(selected.donation_id, {
        delivery_mode: selection.delivery_mode,
        delivery_partner_id: selection.delivery_partner_id,
      });
      setSelected(updated);
      setDeliveryModalOpen(false);
      if (selection.delivery_mode === "self_pickup") {
        setMsg(
          `Delivery method updated to receiver self-pickup. Collect directly from ${updated.donor_address}.`
        );
      } else if (selection.partner_name) {
        setMsg(`Assigned delivery partner ${selection.partner_name}.`);
      } else {
        setMsg("Delivery method updated.");
      }
      if (!id) {
        const list = await trackingApi.list();
        setRecords(list);
      }
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
      setDeliveryModalOpen(false);
    } finally {
      setUpdating(false);
    }
  };

  const currentIdx = selected ? STAGES.indexOf(selected.current_status as (typeof STAGES)[number]) : -1;
  const nextStage = currentIdx >= 0 && currentIdx < STAGES.length - 1 ? STAGES[currentIdx + 1] : null;
  const isSelfPickup = selected?.delivery_mode === "self_pickup";

  const canAdvanceNext = Boolean(
    selected &&
      nextStage &&
      user &&
      (user.role === "admin" ||
        (nextStage === "Pickup Scheduled" &&
          ((user.role === "delivery" && selected.delivery_partner_id === user.id) ||
            user.id === selected.donor_id ||
            user.id === selected.ngo_id)) ||
        ((nextStage === "Food Collected" || nextStage === "Food Delivered") &&
          ((user.role === "delivery" && selected.delivery_partner_id === user.id) ||
            (isSelfPickup && user.role === "ngo" && selected.ngo_id === user.id))) ||
        (nextStage === "Donation Completed" &&
          ((user.role === "delivery" && selected.delivery_partner_id === user.id) ||
            (user.role === "ngo" && selected.ngo_id === user.id))))
  );

  const canChangeDeliveryMethod = Boolean(
    selected &&
      selected.ngo_id &&
      user &&
      (user.role === "admin" ||
        user.id === selected.donor_id ||
        user.id === selected.ngo_id) &&
      (selected.current_status === "Donation Accepted" ||
        selected.current_status === "Pickup Scheduled")
  );

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setUpdating(true);
    setErrMsg("");
    try {
      await issuesApi.submit({
        issue_type: reportType,
        donation_id: selected.donation_id,
        subject: reportSubject,
        description: reportDesc,
        priority: reportType === "food_safety" ? "high" : "medium",
      });
      setReportOpen(false);
      setReportSubject("");
      setReportDesc("");
      setMsg("Problem reported to platform administrators.");
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setUpdating(false);
    }
  };

  const mapPoints: MapMarkerPoint[] = selected
    ? [
        {
          id: `donor-${selected.donation_id}`,
          lat: selected.donor_latitude,
          lng: selected.donor_longitude,
          title: selected.donor_organization,
          subtitle: selected.donor_address,
          type: "donor",
        },
        ...(selected.ngo_latitude && selected.ngo_longitude
          ? [
              {
                id: `ngo-${selected.ngo_id}`,
                lat: selected.ngo_latitude,
                lng: selected.ngo_longitude,
                title: selected.ngo_organization || "NGO",
                subtitle: selected.ngo_address || "",
                type: "ngo" as const,
              },
            ]
          : []),
        ...(selected.driver_latitude != null && selected.driver_longitude != null
          ? [
              {
                id: `driver-${selected.donation_id}`,
                lat: selected.driver_latitude,
                lng: selected.driver_longitude,
                title: selected.volunteer_name || "Assigned Delivery Partner",
                subtitle: selected.driver_location_updated_at
                  ? `Updated ${formatDateTime(selected.driver_location_updated_at)}${
                      selected.driver_speed_kmh != null ? ` • ${selected.driver_speed_kmh} km/h` : ""
                    }`
                  : "Live GPS position",
                type: "driver" as const,
              },
            ]
          : []),
      ]
    : [];

  const routeLine: [number, number][] | undefined =
    roadRoute?.coordinates && roadRoute.coordinates.length >= 2
      ? roadRoute.coordinates
      : undefined;

  const isAssignedDriver =
    Boolean(
      user &&
        selected &&
        (user.role === "admin" ||
          (user.role === "delivery" && selected.delivery_partner_id === user.id))
    ) &&
    selected?.current_status !== "Donation Completed" &&
    selected?.current_status !== "Donation Cancelled" &&
    Boolean(selected?.ngo_id);

  return (
    <AppLayout title="Live Donation Tracking">
      <div className="space-y-6">
        {msg && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
            {msg}
          </div>
        )}
        {errMsg && (
          <div className="rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
            {errMsg}
          </div>
        )}

        {loading ? (
          <Skeleton className="h-96" />
        ) : !selected ? (
          <EmptyState
            icon={<Truck className="h-6 w-6" />}
            title="No tracking records available"
            description="Once a donation is created or accepted by an NGO, its live delivery timeline appears here."
          />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {!id && records.length > 1 && (
              <Card className="lg:col-span-4">
                <CardHeader>
                  <h2 className="font-display text-lg font-semibold text-[#F5F5F0]">Tracked Donations</h2>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {records.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelected(r)}
                      className={`w-full rounded-xl border p-3 text-left transition-colors ${
                        selected.id === r.id
                          ? "border-[#F26B27] bg-[#F26B27]/15"
                          : "border-white/10 bg-white/[0.03] hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-bold text-[#F26B27]">{r.donation_code}</span>
                        <Badge variant={r.current_status === "Donation Completed" ? "success" : "accent"}>
                          {r.current_status}
                        </Badge>
                      </div>
                      <p className="mt-1 font-semibold text-[#F5F5F0]">{r.food_name}</p>
                      <p className="text-xs text-stone-400">{r.quantity_kg} kg</p>
                    </button>
                  ))}
                </CardContent>
              </Card>
            )}

            <div className={!id && records.length > 1 ? "space-y-6 lg:col-span-8" : "space-y-6 lg:col-span-12"}>
              <Card>
                <CardContent className="p-6">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <span className="font-mono text-xs font-bold text-[#F26B27]">{selected.donation_code}</span>
                      <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
                        {selected.food_name} ({selected.quantity_kg} kg)
                      </h2>
                      <p className="text-xs text-stone-400">
                        Serves ~{selected.estimated_people_served} people • Category: {selected.food_category}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selected.ngo_id && (
                        <Badge variant={isSelfPickup ? "success" : "neutral"} className="px-3 py-1 text-xs">
                          {isSelfPickup ? "Receiver Self-Pickup" : "Delivery Partner"}
                        </Badge>
                      )}
                      <Badge variant={selected.current_status === "Donation Completed" ? "success" : "accent"} className="px-3 py-1 text-xs">
                        {selected.current_status}
                      </Badge>
                    </div>
                  </div>

                  {/* 6-Step Visual Progress Timeline */}
                  <div className="mt-8 grid gap-3 sm:grid-cols-6">
                    {STAGES.map((stage, idx) => {
                      const done = idx <= currentIdx;
                      return (
                        <div key={stage} className="relative flex flex-col items-center text-center">
                          <div
                            className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors ${
                              done
                                ? "border-[#F26B27] bg-[#F26B27] text-white shadow-[0_0_16px_rgba(242,107,39,0.45)]"
                                : "border-white/15 bg-white/[0.04] text-stone-500"
                            }`}
                          >
                            {done ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                          </div>
                          <p className={`mt-2 text-[11px] font-semibold ${done ? "text-[#F5F5F0]" : "text-stone-500"}`}>
                            {stage}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Advance Status Controls */}
                  {user?.role === "delivery" && !selected.delivery_partner_id && selected.ngo_id && !isSelfPickup ? (
                    <div className="mt-8 rounded-2xl border border-[#F26B27]/35 bg-[#F26B27]/10 p-5">
                      <h3 className="font-display text-base font-semibold text-[#F5F5F0]">
                        Claim This Delivery Job
                      </h3>
                      <p className="mt-1 text-xs text-stone-300">
                        Accept this pickup & delivery assignment to notify the Donor and NGO and unlock live status updates.
                      </p>
                      <Button className="mt-4" loading={updating} onClick={handleClaim}>
                        Accept Delivery Job
                      </Button>
                    </div>
                  ) : nextStage && selected.ngo_id && canAdvanceNext && (
                    <div className="mt-8 rounded-2xl border border-[#F26B27]/30 bg-[#F26B27]/10 p-5">
                      <h3 className="font-display text-base font-semibold text-[#F5F5F0]">
                        Update Lifecycle Status
                      </h3>
                      <p className="mt-0.5 text-xs text-stone-300">
                        Next milestone: <strong className="text-[#F26B27]">{nextStage}</strong>
                      </p>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <FormField label="Volunteer / Driver Name (Optional)">
                          <Input
                            value={volunteerName}
                            onChange={(e) => setVolunteerName(e.target.value)}
                            placeholder={selected.volunteer_name || "Enter driver or volunteer name"}
                          />
                        </FormField>
                        <FormField label="Volunteer Contact (Optional)">
                          <Input
                            value={volunteerPhone}
                            onChange={(e) => setVolunteerPhone(e.target.value)}
                            placeholder={selected.volunteer_phone || "Enter contact number"}
                          />
                        </FormField>
                      </div>
                      <div className="mt-3">
                        <FormField label="Handoff / Update Notes">
                          <Textarea
                            rows={2}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Temperature verified, packed in thermal boxes..."
                          />
                        </FormField>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-3">
                        <Button loading={updating} onClick={() => handleAdvanceStatus(nextStage)}>
                          Mark as {nextStage}
                        </Button>
                        {canChangeDeliveryMethod && (
                          <Button variant="secondary" onClick={() => setDeliveryModalOpen(true)}>
                            <Truck className="h-4 w-4 text-[#F26B27]" /> Change Delivery Method
                          </Button>
                        )}
                        <Link to={`/donations/${selected.donation_id}`}>
                          <Button variant="outline">View Donation Details</Button>
                        </Link>
                        <Button variant="ghost" onClick={() => setReportOpen(true)}>
                          <AlertTriangle className="h-4 w-4 text-amber-400" /> Report Issue
                        </Button>
                      </div>
                    </div>
                  )}

                  {selected.ngo_id && !canAdvanceNext && selected.current_status !== "Donation Completed" && selected.current_status !== "Donation Cancelled" && (
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-stone-300">
                      <span>
                        Awaiting next update ({nextStage}) from the{" "}
                        {isSelfPickup
                          ? "receiving NGO (self-pickup)"
                          : nextStage === "Donation Completed"
                          ? "assigned delivery partner or receiving NGO"
                          : "assigned delivery partner"}
                        .
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {canChangeDeliveryMethod && (
                          <Button size="sm" variant="secondary" onClick={() => setDeliveryModalOpen(true)}>
                            <Truck className="h-3.5 w-3.5 text-[#F26B27]" /> Change Delivery Method
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => setReportOpen(true)}>
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" /> Report Problem
                        </Button>
                      </div>
                    </div>
                  )}

                  {!selected.ngo_id && (
                    <div className="mt-6 rounded-xl border border-amber-500/35 bg-amber-950/40 px-4 py-3 text-xs text-amber-200">
                      Awaiting NGO acceptance. Pickup and delivery tracking stages unlock once an NGO request is accepted.
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Parties & Route Map */}
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                      Donor & NGO Coordination
                    </h3>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div
                      className={`rounded-xl border p-4 ${
                        isSelfPickup
                          ? "border-emerald-500/45 bg-emerald-950/30"
                          : "border-white/10 bg-white/[0.03]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold uppercase tracking-wider text-emerald-400">
                          {isSelfPickup ? "Pickup (Donor) — Self-Pickup Address" : "Pickup (Donor)"}
                        </p>
                        <a
                          href={`https://www.openstreetmap.org/directions?to=${selected.donor_latitude}%2C${selected.donor_longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-emerald-300 hover:underline"
                        >
                          Directions <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <p className="mt-1 text-sm font-bold text-[#F5F5F0]">{selected.donor_organization}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-stone-300">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#F26B27]" /> {selected.donor_address}
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 text-stone-300">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-400" /> {selected.donor_phone}
                      </p>
                    </div>

                    <div className="rounded-xl border border-[#F26B27]/30 bg-[#F26B27]/10 p-4">
                      <p className="font-semibold uppercase tracking-wider text-[#F26B27]">Receiver (NGO)</p>
                      {selected.ngo_organization ? (
                        <>
                          <p className="mt-1 text-sm font-bold text-[#F5F5F0]">{selected.ngo_organization}</p>
                          <p className="mt-1 flex items-center gap-1.5 text-stone-300">
                            <MapPin className="h-3.5 w-3.5" /> {selected.ngo_address || "Address on file"}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 text-stone-300">
                            <Phone className="h-3.5 w-3.5" /> {selected.ngo_phone}
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-stone-400">Not assigned yet</p>
                      )}
                    </div>

                    {(selected.volunteer_name || isSelfPickup) && (
                      <div className="rounded-xl border border-white/15 bg-white/[0.03] p-3.5 space-y-1">
                        <p className="flex items-center gap-1.5 font-semibold text-[#F5F5F0]">
                          <UserCheck className="h-4 w-4 text-emerald-400" />{" "}
                          {isSelfPickup
                            ? `Self-Pickup: ${selected.volunteer_name || selected.ngo_organization || "Receiver"}`
                            : `Assigned Delivery Partner: ${selected.volunteer_name}`}
                        </p>
                        {selected.volunteer_phone && (
                          <p className="text-stone-400">{selected.volunteer_phone}</p>
                        )}
                        {isSelfPickup ? (
                          <p className="text-emerald-300/90">
                            Receiver self-pickup — collect directly from the donor address above.
                          </p>
                        ) : selected.driver_location_updated_at ? (
                          <p className="flex items-center gap-1.5 text-sky-300">
                            <Radio className="h-3.5 w-3.5 animate-pulse" />
                            Live GPS: {selected.driver_latitude?.toFixed(5)}, {selected.driver_longitude?.toFixed(5)}
                            {selected.driver_speed_kmh != null ? ` • ${selected.driver_speed_kmh} km/h` : ""} • Updated {formatDateTime(selected.driver_location_updated_at)}
                          </p>
                        ) : (
                          <p className="text-stone-500">
                            Waiting for delivery partner to share live GPS location.
                          </p>
                        )}
                      </div>
                    )}

                    {isAssignedDriver && (
                      <div className="rounded-xl border border-sky-500/35 bg-sky-950/30 p-4 space-y-2.5">
                        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
                          <Navigation className="h-3.5 w-3.5" /> Live Driver GPS Sharing
                        </p>
                        <p className="text-xs text-stone-300">
                          Share your real device GPS so the Donor and NGO can watch your live position and ETA.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant={sharingGps ? "danger" : "accent"}
                            onClick={handleToggleGpsSharing}
                          >
                            <Radio className={`h-3.5 w-3.5 ${sharingGps ? "animate-pulse" : ""}`} />
                            {sharingGps ? "Stop Live GPS" : "Start Live GPS Sharing"}
                          </Button>
                          <Button size="sm" variant="outline" onClick={handleSendGpsOnce}>
                            <Crosshair className="h-3.5 w-3.5" /> Send Current Location
                          </Button>
                        </div>
                        {gpsStatus && <p className="text-[11px] text-sky-200">{gpsStatus}</p>}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Live Road Route Map</h3>
                      {roadRoute && (
                        <Badge variant={roadRoute.source === "osrm" ? "success" : "warning"}>
                          {roadRoute.source === "osrm" ? "Real Road Route (OSRM)" : "Straight-line estimate"}
                        </Badge>
                      )}
                    </div>
                    {roadRoute && (
                      <p className="text-xs text-stone-300">
                        Pickup → Drop-off:{" "}
                        <strong className="text-[#F26B27]">{roadRoute.distance_km.toFixed(1)} km</strong> • Est.{" "}
                        <strong className="text-[#F5F5F0]">{Math.round(roadRoute.duration_minutes)} min</strong> drive
                      </p>
                    )}
                    {driverRoute && (
                      <p className="text-xs text-sky-300">
                        Driver → {selected.current_status === "Food Collected" || selected.current_status === "Food Delivered" ? "NGO Drop-off" : "Donor Pickup"}:{" "}
                        <strong>{driverRoute.distance_km.toFixed(1)} km</strong> • ETA{" "}
                        <strong>{Math.round(driverRoute.duration_minutes)} min</strong>
                      </p>
                    )}
                  </CardHeader>
                  <CardContent>
                    <DonationsOverviewMap
                      points={mapPoints}
                      routeLine={routeLine}
                      routeIsFallback={roadRoute?.source !== "osrm"}
                      driverRouteLine={driverRoute?.coordinates}
                      height="310px"
                    />
                  </CardContent>
                </Card>
              </div>

              {/* Complete Audit Trail */}
              <Card>
                <CardHeader>
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                    Audit Trail & Status History
                  </h3>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {selected.history.map((h) => (
                      <div key={h.id} className="flex items-start gap-3 border-l-2 border-[#F26B27]/50 pl-4">
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#F26B27]" />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#F5F5F0]">{h.status}</span>
                            <span className="text-xs text-stone-400">• {formatDateTime(h.created_at)}</span>
                            {h.changed_by_name && (
                              <span className="text-xs text-stone-500">by {h.changed_by_name}</span>
                            )}
                          </div>
                          {h.notes && <p className="mt-0.5 text-xs text-stone-400">{h.notes}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>

      {reportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#101210] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-[#F5F5F0]">Report Delivery Issue</h3>
              <button type="button" onClick={() => setReportOpen(false)} className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleReportSubmit} className="space-y-4">
              <FormField label="Issue Type">
                <Select value={reportType} onChange={(e) => setReportType(e.target.value as typeof reportType)}>
                  <option value="delivery_delay">Pickup / Delivery Delay</option>
                  <option value="food_safety">Food Safety Concern</option>
                  <option value="quality_issue">Food Quality Issue</option>
                  <option value="other">Other</option>
                </Select>
              </FormField>
              <FormField label="Subject">
                <Input required value={reportSubject} onChange={(e) => setReportSubject(e.target.value)} placeholder="Short summary" />
              </FormField>
              <FormField label="Description">
                <Textarea rows={4} required value={reportDesc} onChange={(e) => setReportDesc(e.target.value)} placeholder="Share details for the admin team..." />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setReportOpen(false)}>Cancel</Button>
                <Button type="submit" loading={updating}>Submit Report</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DeliveryChoiceModal
        open={deliveryModalOpen && Boolean(selected)}
        target={
          selected
            ? {
                donationId: selected.donation_id,
                foodName: selected.food_name,
                donorOrganization: selected.donor_organization,
                completeAddress: selected.donor_address,
                contactNumber: selected.donor_phone,
                latitude: selected.donor_latitude,
                longitude: selected.donor_longitude,
                instructions: selected.pickup_notes,
              }
            : null
        }
        loading={updating}
        onClose={() => setDeliveryModalOpen(false)}
        onConfirm={handleUpdateDeliveryMethod}
      />
    </AppLayout>
  );
};
