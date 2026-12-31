import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Bell,
  ClipboardList,
  MapPin,
  Package,
  Sparkles,
  Truck,
  Users,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { DonationsOverviewMap } from "@/components/maps/DonationsOverviewMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import {
  DeliveryChoiceModal,
  type DeliveryChoiceTarget,
} from "@/components/ui/DeliveryChoiceModal";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { useAuth, useRealtimeEvents } from "@/context/AuthContext";
import { extractErrorMessage, formatTimeRemaining, getMatchBadgeStyle, resolveMediaUrl } from "@/lib/utils";
import { dashboardApi, donationsApi, matchesApi, requestsApi, requirementsApi } from "@/services/api";
import type { DeliverySelection, Donation, DonationRequest, FoodRequirement, MatchResult, NGODashboardData } from "@/types";

export const NGODashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<NGODashboardData | null>(null);
  const [nearbyDonations, setNearbyDonations] = useState<Donation[]>([]);
  const [requirements, setRequirements] = useState<FoodRequirement[]>([]);
  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [confirmedDonationId, setConfirmedDonationId] = useState<number | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [requestingId, setRequestingId] = useState<number | null>(null);
  const [choiceTarget, setChoiceTarget] = useState<DeliveryChoiceTarget | null>(null);
  const [choiceContext, setChoiceContext] = useState<
    | { kind: "donation"; donation: Donation }
    | { kind: "offer"; req: DonationRequest; donation?: Donation }
    | null
  >(null);

  const loadAll = useCallback(async () => {
    try {
      const [dash, dons, reqs, matchList, reqList] = await Promise.all([
        dashboardApi.ngo(),
        donationsApi.available(),
        requirementsApi.list(),
        matchesApi.list(),
        requestsApi.list(),
      ]);
      setStats(dash);
      setNearbyDonations(dons);
      setRequirements(reqs);
      setMatches(matchList);
      setRequests(reqList);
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
      "donation_created",
      "donation_updated",
      "donation_accepted",
      "donation_cancelled",
      "donation_deleted",
      "requirement_created",
      "requirement_updated",
      "requirement_deleted",
      "matches_updated",
      "request_created",
      "request_updated",
      "delivery_claimed",
      "delivery_status_updated",
      "notification_created",
    ],
    loadAll,
    { pollIntervalMs: 10000 }
  );

  const handleRespondOffer = async (req: DonationRequest, action: "accept" | "reject") => {
    setMsg("");
    setErrMsg("");
    setConfirmedDonationId(null);
    if (action === "reject") {
      setRequestingId(req.id);
      try {
        await requestsApi.reject(req.id, { notes: "Declined by NGO." });
        setMsg("Surplus offer declined.");
        await loadAll();
      } catch (err) {
        setErrMsg(extractErrorMessage(err));
      } finally {
        setRequestingId(null);
      }
      return;
    }

    setRequestingId(req.id);
    try {
      const donation = await donationsApi.get(req.donation_id);
      setChoiceContext({ kind: "offer", req, donation });
      setChoiceTarget({
        donationId: donation.id,
        foodName: donation.food_name,
        donorOrganization: donation.donor_summary?.organization_name || req.donor_organization,
        pickupLocation: donation.pickup_location,
        completeAddress: donation.complete_address,
        contactNumber: donation.contact_number,
        latitude: donation.latitude,
        longitude: donation.longitude,
        instructions: donation.additional_instructions,
      });
    } catch {
      // Fallback if donation fetch fails, still allow choosing delivery method with available fields
      setChoiceContext({ kind: "offer", req });
      setChoiceTarget({
        donationId: req.donation_id,
        foodName: req.food_name || `Donation #${req.donation_id}`,
        donorOrganization: req.donor_organization,
        pickupLocation: req.pickup_location,
      });
    } finally {
      setRequestingId(null);
    }
  };

  const openAcceptDonationModal = (donation: Donation) => {
    setMsg("");
    setErrMsg("");
    setConfirmedDonationId(null);
    setChoiceContext({ kind: "donation", donation });
    setChoiceTarget({
      donationId: donation.id,
      foodName: donation.food_name,
      donorOrganization: donation.donor_summary?.organization_name || donation.donor_summary?.full_name,
      pickupLocation: donation.pickup_location,
      completeAddress: donation.complete_address,
      contactNumber: donation.contact_number,
      latitude: donation.latitude,
      longitude: donation.longitude,
      instructions: donation.additional_instructions,
    });
  };

  const handleConfirmDeliveryChoice = async (selection: DeliverySelection) => {
    if (!choiceContext) return;
    const busyKey = choiceContext.kind === "offer" ? choiceContext.req.id : choiceContext.donation.id;
    const targetDonationId =
      choiceContext.kind === "offer" ? choiceContext.req.donation_id : choiceContext.donation.id;
    const foodLabel =
      choiceContext.kind === "offer"
        ? choiceContext.donation?.food_name || choiceContext.req.food_name || `Donation #${targetDonationId}`
        : choiceContext.donation.food_name;
    const donorAddr =
      choiceContext.kind === "offer"
        ? choiceContext.donation?.complete_address || choiceContext.req.pickup_location
        : `${choiceContext.donation.complete_address}, ${choiceContext.donation.pickup_location}`;
    const donorPhone =
      choiceContext.kind === "offer"
        ? choiceContext.donation?.contact_number
        : choiceContext.donation.contact_number;

    setRequestingId(busyKey);
    setMsg("");
    setErrMsg("");
    try {
      if (choiceContext.kind === "offer") {
        await requestsApi.accept(choiceContext.req.id, {
          notes:
            selection.delivery_mode === "self_pickup"
              ? "Accepted by NGO from dashboard (Receiver Self-Pickup)."
              : "Accepted by NGO from dashboard.",
          delivery_mode: selection.delivery_mode,
          delivery_partner_id: selection.delivery_partner_id,
        });
      } else {
        await donationsApi.accept(choiceContext.donation.id, {
          notes:
            selection.delivery_mode === "self_pickup"
              ? `Accepted by ${user?.ngo_profile?.organization_name || user?.full_name} from NGO dashboard (Self-Pickup).`
              : `Accepted by ${user?.ngo_profile?.organization_name || user?.full_name} from NGO dashboard.`,
          delivery_mode: selection.delivery_mode,
          delivery_partner_id: selection.delivery_partner_id,
        });
      }
      setChoiceTarget(null);
      setChoiceContext(null);
      setConfirmedDonationId(targetDonationId);
      if (selection.delivery_mode === "self_pickup") {
        setMsg(
          `Confirmed "${foodLabel}" for receiver self-pickup! Collect from: ${donorAddr || "donor address"}${donorPhone ? ` • Phone: ${donorPhone}` : ""}.`
        );
      } else if (selection.partner_name) {
        setMsg(`Confirmed "${foodLabel}" and assigned delivery partner ${selection.partner_name}.`);
      } else {
        setMsg(`Confirmed "${foodLabel}"! It is now locked for your NGO.`);
      }
      await loadAll();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
      setChoiceTarget(null);
      setChoiceContext(null);
      await loadAll();
    } finally {
      setRequestingId(null);
    }
  };

  const handleRequestDonation = async (donation: Donation) => {
    setRequestingId(donation.id);
    setMsg("");
    setErrMsg("");
    try {
      await requestsApi.create({
        donation_id: donation.id,
        requested_quantity_kg: donation.remaining_quantity_kg,
        message: `Pickup request from ${user?.ngo_profile?.organization_name || user?.full_name}`,
      });
      setMsg(`Request sent for ${donation.food_name}! You will be notified when the donor confirms.`);
      await loadAll();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setRequestingId(null);
    }
  };

  const mapPoints = [
    ...(user?.ngo_profile?.latitude && user?.ngo_profile?.longitude
      ? [
          {
            id: `ngo-${user.id}`,
            lat: user.ngo_profile.latitude,
            lng: user.ngo_profile.longitude,
            title: user.ngo_profile.organization_name,
            subtitle: "Your NGO Hub",
            type: "ngo" as const,
          },
        ]
      : []),
    ...nearbyDonations.map((d) => ({
      id: d.id,
      lat: d.latitude,
      lng: d.longitude,
      title: `${d.food_name} (${d.available_quantity_kg} kg)`,
      subtitle: `${d.donor_summary?.organization_name || "Donor"} • ${d.pickup_location}`,
      type: "donor" as const,
    })),
  ];

  return (
    <AppLayout title="NGO Dashboard">
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#121512] via-[#101410] to-[#1B4332]/40 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-400">
              Community Food Distribution
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
              Discover Fresh Surplus Nearby
            </h2>
            <p className="mt-1 text-sm text-stone-400">
              Post your food requirements and review transparent AI match recommendations.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/ngo/receive">
              <Button variant="primary" size="lg">
                <Package className="h-4 w-4" />
                Receive Food ({nearbyDonations.length})
              </Button>
            </Link>
            <Link to="/ngo/requirements">
              <Button variant="secondary" size="lg">
                <ClipboardList className="h-4 w-4" />
                Post Requirement
              </Button>
            </Link>
            <Link to="/matches">
              <Button variant="outline" size="lg">
                <Sparkles className="h-4 w-4 text-[#F26B27]" />
                AI Matches ({matches.length})
              </Button>
            </Link>
          </div>
        </div>

        {msg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
            <span>{msg}</span>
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
              { label: "Total Food Received", val: `${stats.total_food_received_kg} kg`, icon: Package, sub: "Confirmed deliveries" },
              { label: "People Helped", val: stats.people_helped.toLocaleString(), icon: Users, sub: "Meals served via rescues" },
              { label: "Available Nearby Donations", val: stats.available_nearby_donations, icon: MapPin, sub: "Within your service radius" },
              { label: "Active Food Requests", val: stats.active_food_requests, icon: ClipboardList, sub: "Open requirements" },
              { label: "AI Recommended Matches", val: stats.successful_matches, icon: Sparkles, sub: "Ready to request" },
              { label: "Pending Requests", val: stats.pending_requests, icon: Bell, sub: `${stats.unread_notifications} unread notifications` },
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

        {/* Map + Top AI Matches */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                Interactive Surplus Map (OpenStreetMap)
              </h3>
              <p className="text-xs text-stone-400">
                Green pins show verified donor pickup spots; orange pin shows your NGO location.
              </p>
            </CardHeader>
            <CardContent>
              <DonationsOverviewMap points={mapPoints} height="320px" />
            </CardContent>
          </Card>

          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Top AI Recommendations</h3>
              <Link to="/matches" className="text-xs font-semibold text-[#F26B27] hover:underline">
                See all
              </Link>
            </CardHeader>
            <CardContent>
              {matches.length === 0 ? (
                <EmptyState
                  icon={<Sparkles className="h-6 w-6" />}
                  title="No AI matches yet"
                  description="Post a food requirement to trigger automatic compatibility scoring."
                  action={
                    <Link to="/ngo/requirements">
                      <Button size="sm">Create Requirement</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="space-y-3">
                  {matches.slice(0, 4).map((m) => {
                    const badge = getMatchBadgeStyle(m.overall_score);
                    return (
                      <div key={m.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#F5F5F0]">
                            {m.donation?.food_name || `Donation #${m.donation_id}`}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.bg} ${badge.text} ${badge.border}`}
                          >
                            {m.overall_score.toFixed(0)}%
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-stone-400">
                          {m.donation?.available_quantity_kg} kg • {m.distance_km} km away •{" "}
                          {m.remaining_safe_hours.toFixed(1)}h safe window
                        </p>
                        <Link to="/matches" className="mt-2 inline-block text-xs font-semibold text-[#F26B27] hover:underline">
                          Inspect Breakdown &rarr;
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Available Nearby Donations */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                Available Safe Surplus Donations ({nearbyDonations.length})
              </h3>
              <p className="text-xs text-stone-400">
                Live unclaimed food donations shared across all verified donors.
              </p>
            </div>
            <Link to="/ngo/receive" className="text-xs font-semibold text-[#F26B27] hover:underline">
              Open Receive Food &rarr;
            </Link>
          </CardHeader>
          <CardContent>
            {nearbyDonations.length === 0 ? (
              <EmptyState
                icon={<Package className="h-6 w-6" />}
                title="No safe surplus donations available right now"
                description="Check back soon or post a food requirement so we alert you immediately when new food arrives."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {nearbyDonations.map((d) => {
                  const imgUrl = d.images?.[0]?.file_url;
                  return (
                    <div key={d.id} className="flex flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
                      {imgUrl && (
                        <img
                          src={resolveMediaUrl(imgUrl)}
                          alt={d.food_name}
                          className="h-36 w-full border-b border-white/10 object-cover"
                        />
                      )}
                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <Badge>{d.food_category}</Badge>
                            {d.best_match_score !== null && d.best_match_score !== undefined ? (
                              <Badge variant="accent">{d.best_match_score.toFixed(0)}% Match</Badge>
                            ) : d.distance_km !== null && d.distance_km !== undefined ? (
                              <span className="text-xs font-semibold text-emerald-400">{d.distance_km} km away</span>
                            ) : null}
                          </div>
                          <h4 className="mt-2 font-display text-lg font-semibold text-[#F5F5F0]">{d.food_name}</h4>
                          <p className="mt-1 line-clamp-2 text-xs text-stone-400">{d.food_description}</p>
                          <div className="mt-3 space-y-1 text-xs text-stone-400">
                            <p>Quantity: <strong className="text-[#F5F5F0]">{d.remaining_quantity_kg} kg</strong> (~{d.estimated_people_served} people)</p>
                            <p>Donor: <strong className="text-[#F5F5F0]">{d.donor_summary?.organization_name || d.donor_summary?.full_name}</strong></p>
                            <p>Location: <strong className="text-[#F5F5F0]">{d.pickup_location}</strong></p>
                            <p>Safety Window: <strong className="text-[#F26B27]">{formatTimeRemaining(d.safe_consumption_deadline)}</strong></p>
                          </div>
                        </div>

                        <div className="mt-4 space-y-2 border-t border-white/10 pt-3">
                          <Button
                            size="sm"
                            variant="primary"
                            className="w-full"
                            loading={requestingId === d.id}
                            onClick={() => openAcceptDonationModal(d)}
                          >
                            Accept Donation
                          </Button>
                          <div className="flex gap-2">
                            <Link to={`/donations/${d.id}`} className="flex-1">
                              <Button size="sm" variant="outline" className="w-full">Details</Button>
                            </Link>
                            <Button
                              size="sm"
                              variant="secondary"
                              className="flex-1"
                              loading={requestingId === d.id}
                              onClick={() => handleRequestDonation(d)}
                            >
                              Request
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Incoming Donor Offers */}
        {requests.filter((r) => r.initiated_by === "donor" && r.status === "pending").length > 0 && (
          <Card>
            <CardHeader>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                Incoming Donor Surplus Offers
              </h3>
              <p className="text-xs text-stone-400">
                Donors matched with your requirements offered these donations directly.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {requests
                .filter((r) => r.initiated_by === "donor" && r.status === "pending")
                .map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#F26B27]/30 bg-[#F26B27]/10 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="font-semibold text-[#F5F5F0]">
                        {r.food_name} ({r.requested_quantity_kg} kg)
                      </p>
                      <p className="text-xs text-stone-300">
                        From {r.donor_organization} • {r.pickup_location}
                      </p>
                      {r.message && <p className="mt-1 text-xs italic text-stone-400">&ldquo;{r.message}&rdquo;</p>}
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" variant="primary" loading={requestingId === r.id} onClick={() => handleRespondOffer(r, "accept")}>
                        Accept Offer
                      </Button>
                      <Button size="sm" variant="outline" loading={requestingId === r.id} onClick={() => handleRespondOffer(r, "reject")}>
                        Decline
                      </Button>
                    </div>
                  </div>
                ))}
            </CardContent>
          </Card>
        )}

        {/* Active Pickups & Requirements Summary */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Active Pickup Schedules</h3>
              <Link to="/tracking" className="text-xs font-semibold text-[#F26B27] hover:underline">
                All tracking
              </Link>
            </CardHeader>
            <CardContent>
              {requests.filter((r) => r.status === "accepted").length === 0 ? (
                <p className="text-sm text-stone-400">No confirmed pickups scheduled yet.</p>
              ) : (
                <div className="space-y-3">
                  {requests
                    .filter((r) => r.status === "accepted")
                    .map((r) => (
                      <div key={r.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                        <div>
                          <p className="font-semibold text-[#F5F5F0]">{r.food_name}</p>
                          <p className="text-xs text-stone-400">
                            {r.donor_organization} • {r.pickup_location}
                          </p>
                        </div>
                        <Link to={`/tracking/${r.donation_id}`}>
                          <Button size="sm" variant="secondary">
                            <Truck className="h-3.5 w-3.5" /> Track
                          </Button>
                        </Link>
                      </div>
                    ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Your Food Requirements</h3>
              <Link to="/ngo/requirements" className="text-xs font-semibold text-[#F26B27] hover:underline">
                Manage
              </Link>
            </CardHeader>
            <CardContent>
              {requirements.length === 0 ? (
                <p className="text-sm text-stone-400">No requirements posted yet.</p>
              ) : (
                <div className="space-y-3">
                  {requirements.slice(0, 4).map((req) => (
                    <div key={req.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                      <div>
                        <p className="font-semibold text-[#F5F5F0]">{req.required_food_name}</p>
                        <p className="text-xs text-stone-400">
                          {req.food_category} • {req.required_quantity_kg} kg • Max {req.max_distance_km} km
                        </p>
                      </div>
                      <Badge variant={req.status === "fulfilled" ? "success" : "default"}>{req.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {stats && stats.monthly_trends.length > 0 && (
          <Card>
            <CardHeader>
              <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Food Received Analytics</h3>
            </CardHeader>
            <CardContent className="h-56">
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
                  <Bar dataKey="quantity_kg" name="Food Received (kg)" fill="#F26B27" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </div>

      <DeliveryChoiceModal
        open={Boolean(choiceTarget)}
        target={choiceTarget}
        loading={
          choiceContext !== null &&
          requestingId ===
            (choiceContext.kind === "offer" ? choiceContext.req.id : choiceContext.donation.id)
        }
        onClose={() => {
          setChoiceTarget(null);
          setChoiceContext(null);
        }}
        onConfirm={handleConfirmDeliveryChoice}
      />
    </AppLayout>
  );
};
