import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bell,
  Check,
  Clock,
  PackageCheck,
  PlusCircle,
  Scale,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import {
  DeliveryChoiceModal,
  type DeliveryChoiceTarget,
} from "@/components/ui/DeliveryChoiceModal";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { useRealtimeEvents } from "@/context/AuthContext";
import { extractErrorMessage, formatDateTime, formatTimeRemaining } from "@/lib/utils";
import { dashboardApi, donationsApi, requestsApi } from "@/services/api";
import type { DeliverySelection, Donation, DonationRequest, DonorDashboardData } from "@/types";

const CHART_COLORS = ["#F26B27", "#10B981", "#34D399", "#FB923C", "#2D6A4F", "#6EE7B7"];

export const DonorDashboardPage: React.FC = () => {
  const [stats, setStats] = useState<DonorDashboardData | null>(null);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState("");
  const [confirmedDonationId, setConfirmedDonationId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [choiceTarget, setChoiceTarget] = useState<DeliveryChoiceTarget | null>(null);
  const [pendingAcceptReq, setPendingAcceptReq] = useState<DonationRequest | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [dash, dons, reqs] = await Promise.all([
        dashboardApi.donor(),
        donationsApi.list(),
        requestsApi.list(),
      ]);
      setStats(dash);
      setDonations(dons);
      setRequests(reqs);
    } catch (err) {
      setErrorMsg(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeEvents(
    [
      "donation_created",
      "donation_updated",
      "donation_accepted",
      "donation_cancelled",
      "donation_deleted",
      "requirement_created",
      "requirement_updated",
      "matches_updated",
      "request_created",
      "request_updated",
      "delivery_claimed",
      "delivery_status_updated",
      "notification_created",
    ],
    loadData,
    { pollIntervalMs: 10000 }
  );

  const handleRequestAction = async (req: DonationRequest, action: "accept" | "reject") => {
    setActionMsg("");
    setErrorMsg("");
    setConfirmedDonationId(null);
    if (action === "reject") {
      setBusyId(req.id);
      try {
        await requestsApi.reject(req.id, { notes: "Declined by donor." });
        setActionMsg("Request declined.");
        await loadData();
      } catch (err) {
        setErrorMsg(extractErrorMessage(err));
      } finally {
        setBusyId(null);
      }
      return;
    }

    let matchedDonation = donations.find((d) => d.id === req.donation_id) || null;
    if (!matchedDonation) {
      setBusyId(req.id);
      try {
        matchedDonation = await donationsApi.get(req.donation_id);
      } catch {
        matchedDonation = null;
      } finally {
        setBusyId(null);
      }
    }

    setPendingAcceptReq(req);
    setChoiceTarget({
      donationId: req.donation_id,
      foodName: matchedDonation?.food_name || req.food_name || `Donation #${req.donation_id}`,
      donorOrganization: matchedDonation?.donor_summary?.organization_name || req.donor_organization,
      pickupLocation: matchedDonation?.pickup_location || req.pickup_location,
      completeAddress: matchedDonation?.complete_address,
      contactNumber: matchedDonation?.contact_number,
      latitude: matchedDonation?.latitude,
      longitude: matchedDonation?.longitude,
      instructions: matchedDonation?.additional_instructions,
    });
  };

  const handleConfirmRequestAccept = async (selection: DeliverySelection) => {
    if (!pendingAcceptReq) return;
    const req = pendingAcceptReq;
    setBusyId(req.id);
    setActionMsg("");
    setErrorMsg("");
    try {
      await requestsApi.accept(req.id, {
        notes:
          selection.delivery_mode === "self_pickup"
            ? "Accepted by donor from dashboard (Receiver Self-Pickup)."
            : "Accepted by donor from dashboard.",
        delivery_mode: selection.delivery_mode,
        delivery_partner_id: selection.delivery_partner_id,
      });
      setChoiceTarget(null);
      setPendingAcceptReq(null);
      setConfirmedDonationId(req.donation_id);
      if (selection.delivery_mode === "self_pickup") {
        setActionMsg(
          `Request accepted for receiver self-pickup! Your pickup address has been shared with ${req.ngo_organization || "the NGO"}.`
        );
      } else if (selection.partner_name) {
        setActionMsg(
          `Request accepted and assigned to delivery partner ${selection.partner_name}.`
        );
      } else {
        setActionMsg("Request accepted! Donation is locked for this NGO and live tracking is active.");
      }
      await loadData();
    } catch (err) {
      setErrorMsg(extractErrorMessage(err));
      setChoiceTarget(null);
      setPendingAcceptReq(null);
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppLayout title="Donor Dashboard">
      <div className="space-y-6">
        {/* Top Action Banner */}
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#121512] via-[#101410] to-[#1B4332]/40 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
              Surplus Rescue Operations
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
              Turn Kitchen Surplus into Community Meals
            </h2>
            <p className="mt-1 text-sm text-stone-400">
              Publish surplus food with safety deadlines and let our AI match nearby NGOs.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/donate">
              <Button variant="primary" size="lg">
                <PlusCircle className="h-4 w-4" />
                Quick Donate Food
              </Button>
            </Link>
            <Link to="/matches">
              <Button variant="secondary" size="lg">
                <Sparkles className="h-4 w-4 text-[#F26B27]" />
                View AI Matches
              </Button>
            </Link>
          </div>
        </div>

        {actionMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
            <span>{actionMsg}</span>
            {confirmedDonationId && (
              <Link
                to={`/tracking/${confirmedDonationId}`}
                className="shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-900/50 px-3 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-800/60"
              >
                Track Order &rarr;
              </Link>
            )}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
            {errorMsg}
          </div>
        )}

        {/* KPI Grid */}
        {loading || !stats ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Total Food Donated", val: `${stats.total_food_donated_kg} kg`, icon: Scale, sub: "All listed surplus" },
              { label: "Food Saved from Wastage", val: `${stats.food_saved_from_wastage_kg} kg`, icon: PackageCheck, sub: "Accepted & delivered" },
              { label: "Total People Fed", val: stats.total_people_fed.toLocaleString(), icon: Users, sub: "Estimated beneficiaries" },
              { label: "Active Donations", val: stats.active_donations, icon: Clock, sub: `${stats.completed_donations} completed` },
              { label: "Successful AI Matches", val: stats.successful_matches, icon: Sparkles, sub: "Eligible NGO matches" },
              { label: "Pending Requests", val: stats.pending_requests, icon: Bell, sub: "Awaiting your decision" },
              { label: "Completed Donations", val: stats.completed_donations, icon: Check, sub: "Full lifecycle closed" },
              { label: "Unread Alerts", val: stats.unread_notifications, icon: Bell, sub: "Check notifications tab" },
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

        {/* Analytics Charts */}
        {stats && (stats.monthly_trends.length > 0 || stats.category_breakdown.length > 0) && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                  Donation Volume & People Fed
                </h3>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.monthly_trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#a8a29e" }} />
                    <YAxis tick={{ fontSize: 12, fill: "#a8a29e" }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#101210",
                        borderColor: "rgba(255,255,255,0.15)",
                        borderRadius: "12px",
                        color: "#F5F5F0",
                      }}
                    />
                    <Bar dataKey="quantity_kg" name="Quantity (kg)" fill="#10B981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="people_fed" name="People Fed" fill="#F26B27" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                  Donations by Food Category
                </h3>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.category_breakdown}
                      dataKey="quantity_kg"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      outerRadius={85}
                      label={({ category }) => category}
                    >
                      {stats.category_breakdown.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#101210",
                        borderColor: "rgba(255,255,255,0.15)",
                        borderRadius: "12px",
                        color: "#F5F5F0",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Incoming NGO Requests */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Incoming NGO Requests</h3>
              <p className="text-xs text-stone-400">
                Accepting one request automatically locks the donation to prevent double-booking.
              </p>
            </div>
          </CardHeader>
          <CardContent>
            {requests.length === 0 ? (
              <EmptyState
                icon={<Bell className="h-6 w-6" />}
                title="No NGO requests yet"
                description="Once NGOs request your listed surplus food, they will appear here for confirmation."
              />
            ) : (
              <div className="space-y-3">
                {requests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#F5F5F0]">{req.food_name || `Donation #${req.donation_id}`}</span>
                        <Badge
                          variant={
                            req.status === "accepted"
                              ? "success"
                              : req.status === "pending"
                              ? "warning"
                              : "neutral"
                          }
                        >
                          {req.status}
                        </Badge>
                        {req.match_score && (
                          <Badge variant="accent">{req.match_score.toFixed(0)}% AI Match</Badge>
                        )}
                      </div>
                      <p className="text-xs text-stone-400">
                        NGO: <strong className="text-[#F5F5F0]">{req.ngo_organization}</strong> • Requested{" "}
                        <strong className="text-[#F5F5F0]">{req.requested_quantity_kg} kg</strong> • Created {formatDateTime(req.created_at)}
                      </p>
                      {req.message && <p className="text-xs italic text-stone-400">&ldquo;{req.message}&rdquo;</p>}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {req.status === "pending" && req.initiated_by === "ngo" && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            loading={busyId === req.id}
                            onClick={() => handleRequestAction(req, "accept")}
                          >
                            <Check className="h-3.5 w-3.5" /> Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyId === req.id}
                            onClick={() => handleRequestAction(req, "reject")}
                          >
                            <X className="h-3.5 w-3.5" /> Decline
                          </Button>
                        </>
                      )}
                      {req.status === "accepted" && (
                        <Link to={`/tracking/${req.donation_id}`}>
                          <Button size="sm" variant="secondary">Track Delivery</Button>
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Donations */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Your Recent Donations</h3>
            <Link to="/donate" className="text-xs font-semibold text-[#F26B27] hover:underline">
              + Add New
            </Link>
          </CardHeader>
          <CardContent>
            {donations.length === 0 ? (
              <EmptyState
                icon={<PlusCircle className="h-6 w-6" />}
                title="No donations created yet"
                description="Publish your first surplus food listing to connect with local NGOs."
                action={
                  <Link to="/donate">
                    <Button>Create First Donation</Button>
                  </Link>
                }
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {donations.slice(0, 6).map((d) => (
                  <div key={d.id} className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#F26B27]">{d.donation_code}</span>
                        <Badge
                          variant={
                            d.status === "completed"
                              ? "success"
                              : d.status === "available"
                              ? "default"
                              : d.status === "expired"
                              ? "danger"
                              : "accent"
                          }
                        >
                          {d.status.replace("_", " ")}
                        </Badge>
                      </div>
                      <h4 className="mt-1.5 font-display text-lg font-semibold text-[#F5F5F0]">{d.food_name}</h4>
                      <p className="text-xs text-stone-400">
                        {d.food_category} • {d.available_quantity_kg} kg • Serves ~{d.estimated_people_served}
                      </p>
                      <p className="mt-2 text-xs text-stone-400">
                        Deadline: <span className="font-medium text-[#F5F5F0]">{formatTimeRemaining(d.safe_consumption_deadline)}</span>
                      </p>
                    </div>
                    <div className="mt-4 flex gap-2 border-t border-white/10 pt-3">
                      <Link to={`/donations/${d.id}`} className="flex-1">
                        <Button size="sm" variant="outline" className="w-full">Details</Button>
                      </Link>
                      <Link to={`/tracking/${d.id}`} className="flex-1">
                        <Button size="sm" variant="secondary" className="w-full">Track</Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <DeliveryChoiceModal
        open={Boolean(choiceTarget)}
        target={choiceTarget}
        loading={pendingAcceptReq !== null && busyId === pendingAcceptReq.id}
        onClose={() => {
          setChoiceTarget(null);
          setPendingAcceptReq(null);
        }}
        onConfirm={handleConfirmRequestAccept}
      />
    </AppLayout>
  );
};
