import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell,
  CheckCircle2,
  MapPin,
  Package,
  Phone,
  Scale,
  Truck,
  Users,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { DonationsOverviewMap, MapMarkerPoint } from "@/components/maps/DonationsOverviewMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { useAuth, useRealtimeEvents } from "@/context/AuthContext";
import { extractErrorMessage } from "@/lib/utils";
import { dashboardApi, trackingApi } from "@/services/api";
import type { DeliveryDashboardData, TrackingRecord } from "@/types";

export const DeliveryDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<DeliveryDashboardData | null>(null);
  const [jobs, setJobs] = useState<TrackingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [dash, tracks] = await Promise.all([
        dashboardApi.delivery(),
        trackingApi.list(),
      ]);
      setStats(dash);
      setJobs(tracks);
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useRealtimeEvents(
    [
      "donation_accepted",
      "donation_cancelled",
      "request_updated",
      "delivery_claimed",
      "delivery_status_updated",
      "driver_location_updated",
      "notification_created",
    ],
    loadAll,
    { pollIntervalMs: 10000 }
  );

  const handleClaimJob = async (donationId: number) => {
    setBusyId(donationId);
    setMsg("");
    setErrMsg("");
    try {
      await trackingApi.claim(donationId);
      setMsg("Delivery job claimed! Both Donor and NGO have been notified.");
      await loadAll();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const openJobs = jobs.filter(
    (j) => !j.delivery_partner_id && j.delivery_mode !== "self_pickup"
  );
  const myActive = jobs.filter(
    (j) => j.delivery_partner_id === user?.id && j.current_status !== "Donation Completed"
  );
  const myCompleted = jobs.filter(
    (j) => j.delivery_partner_id === user?.id && j.current_status === "Donation Completed"
  );

  const mapPoints: MapMarkerPoint[] = [];
  jobs.slice(0, 8).forEach((j) => {
    mapPoints.push({
      id: `d-${j.donation_id}`,
      lat: j.donor_latitude,
      lng: j.donor_longitude,
      title: `Pickup: ${j.food_name}`,
      subtitle: j.donor_organization,
      type: "donor",
    });
    if (j.ngo_latitude && j.ngo_longitude) {
      mapPoints.push({
        id: `n-${j.donation_id}`,
        lat: j.ngo_latitude,
        lng: j.ngo_longitude,
        title: `Drop-off: ${j.ngo_organization || "NGO"}`,
        subtitle: j.ngo_address || "",
        type: "ngo",
      });
    }
    if (j.driver_latitude != null && j.driver_longitude != null) {
      mapPoints.push({
        id: `t-${j.donation_id}`,
        lat: j.driver_latitude,
        lng: j.driver_longitude,
        title: `Live Driver: ${j.volunteer_name || "Assigned Partner"}`,
        subtitle: j.current_status,
        type: "driver",
      });
    }
  });

  return (
    <AppLayout title="Delivery Partner Dashboard">
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#121512] via-[#101410] to-[#F26B27]/15 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
              Last-Mile Food Rescue Logistics
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
              Deliver Surplus Safely, On Time
            </h2>
            <p className="mt-1 text-sm text-stone-400">
              {user?.delivery_profile?.vehicle_type} •{" "}
              {user?.delivery_profile?.vehicle_number || "Vehicle Registered"} •{" "}
              {user?.delivery_profile?.city}
            </p>
          </div>
          <Link to="/tracking">
            <Button variant="primary" size="lg">
              <Truck className="h-4 w-4" />
              Active Route & Tracking
            </Button>
          </Link>
        </div>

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

        {loading || !stats ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { label: "Available Pickup Jobs", val: stats.available_pickup_jobs, icon: Package, sub: "Ready for driver assignment" },
              { label: "Active Deliveries", val: stats.active_deliveries, icon: Truck, sub: "Assigned to you" },
              { label: "Completed Deliveries", val: stats.total_deliveries_completed, icon: CheckCircle2, sub: "Verified drop-offs" },
              { label: "Total Food Delivered", val: `${stats.total_kg_delivered} kg`, icon: Scale, sub: "Across completed runs" },
              { label: "People Fed", val: stats.people_served.toLocaleString(), icon: Users, sub: "Community meals delivered" },
              { label: "Unread Alerts", val: stats.unread_notifications, icon: Bell, sub: "Dispatch updates" },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <Card key={kpi.label}>
                  <CardContent className="pt-5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        {kpi.label}
                      </span>
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#F26B27]/15 text-[#F26B27]">
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                    <p className="mt-2 font-display text-2xl font-bold text-[#F5F5F0]">{kpi.val}</p>
                    <p className="mt-0.5 text-xs text-stone-400">{kpi.sub}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {/* Map + Open Pickup Jobs */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-6">
            <CardHeader>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                Pickup & Drop-Off Map (OpenStreetMap)
              </h3>
              <p className="text-xs text-stone-400">
                Green pins indicate Donor pickup sites; orange pins indicate NGO drop-offs.
              </p>
            </CardHeader>
            <CardContent>
              <DonationsOverviewMap points={mapPoints} height="320px" />
            </CardContent>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                Available Pickup Jobs
              </h3>
              <p className="text-xs text-stone-400">
                Confirmed donor-to-NGO handoffs needing a delivery partner.
              </p>
            </CardHeader>
            <CardContent>
              {openJobs.length === 0 ? (
                <EmptyState
                  icon={<Package className="h-6 w-6" />}
                  title="No open pickup jobs right now"
                  description="When a donor accepts an NGO food request, the delivery job appears here automatically."
                />
              ) : (
                <div className="space-y-3">
                  {openJobs.map((job) => (
                    <div
                      key={job.id}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono text-[11px] font-bold text-[#F26B27]">
                            {job.donation_code}
                          </span>
                          <h4 className="font-display text-base font-semibold text-[#F5F5F0]">
                            {job.food_name} ({job.quantity_kg} kg)
                          </h4>
                        </div>
                        <Badge variant="accent">{job.current_status}</Badge>
                      </div>
                      <div className="mt-2 space-y-1 text-xs text-stone-400">
                        <p className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                          Pickup: <strong className="text-[#F5F5F0]">{job.donor_organization}</strong> ({job.donor_address})
                        </p>
                        <p className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-[#F26B27]" />
                          Drop-off: <strong className="text-[#F5F5F0]">{job.ngo_organization}</strong> ({job.ngo_address || "NGO Hub"})
                        </p>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          loading={busyId === job.donation_id}
                          onClick={() => handleClaimJob(job.donation_id)}
                        >
                          Accept Delivery Job
                        </Button>
                        <Link to={`/tracking/${job.donation_id}`}>
                          <Button size="sm" variant="outline">Inspect Route</Button>
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* My Active Deliveries */}
        <Card>
          <CardHeader>
            <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
              My Active Deliveries
            </h3>
          </CardHeader>
          <CardContent>
            {myActive.length === 0 ? (
              <p className="text-sm text-stone-400">
                You have no active deliveries assigned. Claim an open pickup job above to start.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {myActive.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#F26B27]/30 bg-[#F26B27]/10 p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-[#F26B27]">{item.donation_code}</span>
                        <Badge variant="accent">{item.current_status}</Badge>
                      </div>
                      <h4 className="mt-1.5 font-display text-lg font-semibold text-[#F5F5F0]">
                        {item.food_name} ({item.quantity_kg} kg)
                      </h4>
                      <div className="mt-2 space-y-1 text-xs text-stone-300">
                        <p>From: {item.donor_organization} • <Phone className="inline h-3 w-3" /> {item.donor_phone}</p>
                        <p>To: {item.ngo_organization} • <Phone className="inline h-3 w-3" /> {item.ngo_phone}</p>
                      </div>
                    </div>
                    <div className="mt-4">
                      <Link to={`/tracking/${item.donation_id}`}>
                        <Button size="sm" variant="primary" className="w-full">
                          Update Pickup / Delivery Status
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {myCompleted.length > 0 && (
          <Card>
            <CardHeader>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                Recently Completed Deliveries
              </h3>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {myCompleted.slice(0, 5).map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-[#F5F5F0]">{c.food_name} ({c.quantity_kg} kg)</p>
                    <p className="text-xs text-stone-400">{c.donor_organization} &rarr; {c.ngo_organization}</p>
                  </div>
                  <Badge variant="success">Completed</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
};
