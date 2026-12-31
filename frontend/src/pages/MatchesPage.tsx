import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Clock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import {
  DeliveryChoiceModal,
  type DeliveryChoiceTarget,
} from "@/components/ui/DeliveryChoiceModal";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Input";
import { useAuth, useRealtimeEvents } from "@/context/AuthContext";
import {
  extractErrorMessage,
  formatDateTime,
  getMatchBadgeStyle,
  resolveMediaUrl,
} from "@/lib/utils";
import { donationsApi, matchesApi, requestsApi } from "@/services/api";
import { FOOD_CATEGORIES, type DeliverySelection, type Donation, type MatchResult } from "@/types";

export const MatchesPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const reqFilter = searchParams.get("requirement_id");

  const [matches, setMatches] = useState<MatchResult[]>([]);
  const [availableDonations, setAvailableDonations] = useState<Donation[]>([]);
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [minScore, setMinScore] = useState("0");
  const [selectedMatch, setSelectedMatch] = useState<MatchResult | null>(null);
  const [actionBusyId, setActionBusyId] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [confirmedDonationId, setConfirmedDonationId] = useState<number | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [choiceTarget, setChoiceTarget] = useState<DeliveryChoiceTarget | null>(null);
  const [choiceContext, setChoiceContext] = useState<
    | { kind: "match"; match: MatchResult }
    | { kind: "donation"; donation: Donation }
    | null
  >(null);

  const loadMatches = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [data, avail] = await Promise.all([
        matchesApi.list({
          category: categoryFilter === "All" ? undefined : categoryFilter,
          min_score: Number(minScore) || 0,
          requirement_id: reqFilter ? Number(reqFilter) : undefined,
        }),
        user?.role === "ngo"
          ? donationsApi.available({
              category: categoryFilter === "All" ? undefined : categoryFilter,
            })
          : Promise.resolve([]),
      ]);
      setMatches(data);
      setAvailableDonations(avail);
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, minScore, reqFilter, user?.role]);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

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
    ],
    () => loadMatches(true),
    { pollIntervalMs: 10000 }
  );

  const handleRecalculate = async () => {
    setRecalculating(true);
    setMsg("");
    setErrMsg("");
    try {
      const res = await matchesApi.recalculate();
      setMsg(res.message);
      await loadMatches();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setRecalculating(false);
    }
  };

  const openMatchAcceptModal = (m: MatchResult) => {
    setMsg("");
    setErrMsg("");
    setConfirmedDonationId(null);
    const d = m.donation;
    setChoiceContext({ kind: "match", match: m });
    setChoiceTarget({
      donationId: m.donation_id,
      foodName: d?.food_name || `Donation #${m.donation_id}`,
      donorOrganization: m.donor_organization || d?.donor_summary?.organization_name,
      pickupLocation: d?.pickup_location,
      completeAddress: d?.complete_address,
      contactNumber: d?.contact_number,
      latitude: d?.latitude,
      longitude: d?.longitude,
      instructions: d?.additional_instructions,
    });
  };

  const openDonationAcceptModal = (d: Donation) => {
    setMsg("");
    setErrMsg("");
    setConfirmedDonationId(null);
    setChoiceContext({ kind: "donation", donation: d });
    setChoiceTarget({
      donationId: d.id,
      foodName: d.food_name,
      donorOrganization: d.donor_summary?.organization_name || d.donor_summary?.full_name,
      pickupLocation: d.pickup_location,
      completeAddress: d.complete_address,
      contactNumber: d.contact_number,
      latitude: d.latitude,
      longitude: d.longitude,
      instructions: d.additional_instructions,
    });
  };

  const handleConfirmDeliveryChoice = async (selection: DeliverySelection) => {
    if (!choiceContext) return;
    const isMatch = choiceContext.kind === "match";
    const busyKey = isMatch ? choiceContext.match.id : choiceContext.donation.id;
    const targetDonationId = isMatch ? choiceContext.match.donation_id : choiceContext.donation.id;
    const d = isMatch ? choiceContext.match.donation : choiceContext.donation;
    const foodLabel = d?.food_name || `Donation #${targetDonationId}`;

    setActionBusyId(busyKey);
    setMsg("");
    setErrMsg("");
    try {
      await donationsApi.accept(targetDonationId, {
        requirement_id: isMatch ? choiceContext.match.requirement_id : undefined,
        notes: isMatch
          ? `Accepted via ${choiceContext.match.overall_score.toFixed(0)}% AI match recommendation${
              selection.delivery_mode === "self_pickup" ? " (Receiver Self-Pickup)" : ""
            }.`
          : selection.delivery_mode === "self_pickup"
          ? "Accepted from AI Matches browse list (Receiver Self-Pickup)."
          : "Accepted from AI Matches browse list.",
        delivery_mode: selection.delivery_mode,
        delivery_partner_id: selection.delivery_partner_id,
      });
      setChoiceTarget(null);
      setChoiceContext(null);
      setConfirmedDonationId(targetDonationId);
      if (selection.delivery_mode === "self_pickup") {
        setMsg(
          `Confirmed "${foodLabel}" for receiver self-pickup! Donor address: ${
            d?.complete_address || d?.pickup_location || "see tracking"
          }${d?.contact_number ? ` • Phone: ${d.contact_number}` : ""}.`
        );
      } else if (selection.partner_name) {
        setMsg(`Confirmed "${foodLabel}" and assigned delivery partner ${selection.partner_name}.`);
      } else {
        setMsg("Donation accepted and locked for your NGO!");
      }
      await loadMatches();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
      setChoiceTarget(null);
      setChoiceContext(null);
      await loadMatches();
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDismissMatch = async (m: MatchResult) => {
    setActionBusyId(m.id);
    setMsg("");
    setErrMsg("");
    try {
      await matchesApi.reject(m.id);
      setMsg("Match dismissed.");
      await loadMatches();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRequestAction = async (m: MatchResult) => {
    setActionBusyId(m.id);
    setMsg("");
    setErrMsg("");
    try {
      await requestsApi.create({
        donation_id: m.donation_id,
        requirement_id: m.requirement_id,
        requested_quantity_kg: Math.min(
          m.donation?.remaining_quantity_kg || 0,
          m.requirement?.required_quantity_kg || m.donation?.remaining_quantity_kg || 0
        ),
        message:
          user?.role === "ngo"
            ? `AI-matched (${m.overall_score.toFixed(0)}%) pickup request for ${m.requirement?.required_food_name}`
            : `AI-matched (${m.overall_score.toFixed(0)}%) surplus offer for ${m.requirement?.required_food_name}`,
      });
      setMsg("Request sent successfully! Check your dashboard or notifications for confirmation.");
      await loadMatches();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <AppLayout title="AI Smart Matching Results">
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#101210] p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-xl font-bold text-[#F5F5F0]">
              Transparent 5-Factor Match Recommendations
            </h2>
            <p className="text-xs text-stone-400">
              Weighted scoring: Category (25%) • Quantity (20%) • Distance (20%) • Freshness (20%) • Pickup Feasibility (15%)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-40"
            >
              <option value="All">All Categories</option>
              {FOOD_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
            <Select value={minScore} onChange={(e) => setMinScore(e.target.value)} className="w-40">
              <option value="0">All Scores</option>
              <option value="90">90%+ Excellent</option>
              <option value="75">75%+ Good</option>
              <option value="50">50%+ Moderate</option>
            </Select>
            <Button variant="secondary" loading={recalculating} onClick={handleRecalculate}>
              <RefreshCw className="h-4 w-4 text-[#F26B27]" />
              Recalculate
            </Button>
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

        {loading ? (
          <div className="grid gap-5 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-64" />
            ))}
          </div>
        ) : matches.length === 0 ? (
          <div className="space-y-6">
            <EmptyState
              icon={<Sparkles className="h-6 w-6" />}
              title="No requirement-based AI matches yet"
              description={
                user?.role === "ngo"
                  ? "Post a food requirement to get personalized 5-factor match scores. You can still browse and accept available donations below right away."
                  : "Your active donations will automatically match as soon as compatible NGO requirements are posted."
              }
              action={
                <Link to={user?.role === "ngo" ? "/ngo/requirements" : "/donate"}>
                  <Button>{user?.role === "ngo" ? "Post Requirement" : "Donate Food"}</Button>
                </Link>
              }
            />

            {user?.role === "ngo" && availableDonations.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                    Available Donations From All Donors ({availableDonations.length})
                  </h3>
                  <Link to="/ngo/receive" className="text-xs font-semibold text-[#F26B27] hover:underline">
                    Open Receive Food &rarr;
                  </Link>
                </div>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {availableDonations.map((d) => (
                    <Card key={d.id} className="overflow-hidden">
                      {d.images?.[0]?.file_url && (
                        <img
                          src={resolveMediaUrl(d.images[0].file_url)}
                          alt={d.food_name}
                          className="h-36 w-full border-b border-white/10 object-cover"
                        />
                      )}
                      <CardContent className="p-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <Badge>{d.food_category}</Badge>
                          <Badge variant="accent">Available</Badge>
                        </div>
                        <h4 className="font-display text-lg font-semibold text-[#F5F5F0]">{d.food_name}</h4>
                        <p className="text-xs text-stone-400">
                          {d.remaining_quantity_kg} kg • {d.donor_summary?.organization_name || "Verified Donor"} • {d.pickup_location}
                        </p>
                        <div className="flex gap-2 pt-2">
                          <Link to={`/donations/${d.id}`} className="flex-1">
                            <Button size="sm" variant="outline" className="w-full">Details</Button>
                          </Link>
                          <Button
                            size="sm"
                            variant="primary"
                            className="flex-1"
                            loading={actionBusyId === d.id}
                            onClick={() => openDonationAcceptModal(d)}
                          >
                            Accept Donation
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {matches.map((m) => {
              const badge = getMatchBadgeStyle(m.overall_score);
              const imgUrl = m.donation?.images?.[0]?.file_url;
              return (
                <Card key={m.id} className="overflow-hidden hover:border-[#F26B27]/40">
                  <CardContent className="p-5">
                    <div className="flex flex-col gap-4 sm:flex-row">
                      {imgUrl ? (
                        <img
                          src={resolveMediaUrl(imgUrl)}
                          alt={m.donation?.food_name}
                          className="h-28 w-full rounded-xl border border-white/10 object-cover sm:w-28"
                        />
                      ) : (
                        <div className="flex h-28 w-full shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-[#F26B27] sm:w-28">
                          <Sparkles className="h-7 w-7" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-medium text-stone-400">
                              {user?.role === "ngo" ? m.donor_organization : m.ngo_organization}
                            </p>
                            <h3 className="font-display text-lg font-bold text-[#F5F5F0]">
                              {m.donation?.food_name}
                            </h3>
                          </div>
                          <div className={`rounded-xl border px-3 py-1 text-center ${badge.bg} ${badge.text} ${badge.border}`}>
                            <p className="text-base font-bold leading-none">{m.overall_score.toFixed(0)}%</p>
                            <p className="mt-0.5 text-[10px] font-semibold">{badge.label}</p>
                          </div>
                        </div>

                        <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-stone-400">
                          <span>Available: <strong className="text-[#F5F5F0]">{m.donation?.available_quantity_kg} kg</strong></span>
                          <span>Required: <strong className="text-[#F5F5F0]">{m.requirement?.required_quantity_kg} kg</strong></span>
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                            <strong className="text-[#F5F5F0]">{m.distance_km} km</strong> away
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[#F26B27]" />
                            <strong className="text-[#F5F5F0]">{m.remaining_safe_hours.toFixed(1)}h</strong> safe left
                          </span>
                        </div>

                        <p className="mt-2 text-xs text-stone-400">
                          Location: <span className="text-[#F5F5F0]">{m.donation?.pickup_location}</span> • Prep:{" "}
                          <span className="text-[#F5F5F0]">{m.donation?.preparation_time}</span>
                        </p>
                      </div>
                    </div>

                    {/* Mini Factor Strip */}
                    <div className="mt-4 grid grid-cols-5 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-center text-[11px]">
                      {[
                        { k: "Cat 25%", v: m.category_score },
                        { k: "Qty 20%", v: m.quantity_score },
                        { k: "Dist 20%", v: m.distance_score },
                        { k: "Fresh 20%", v: m.freshness_score },
                        { k: "Feas 15%", v: m.pickup_feasibility_score },
                      ].map((f) => (
                        <div key={f.k}>
                          <p className="text-stone-400">{f.k}</p>
                          <p className="font-bold text-[#F5F5F0]">{f.v.toFixed(0)}%</p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2.5">
                      <Button size="sm" variant="outline" onClick={() => setSelectedMatch(m)}>
                        Score Breakdown
                      </Button>
                      {m.donation && (
                        <Link to={`/donations/${m.donation_id}`}>
                          <Button size="sm" variant="ghost">View Food</Button>
                        </Link>
                      )}
                      <div className="ml-auto flex flex-wrap items-center gap-2">
                        {m.existing_request_status ? (
                          <Badge variant={m.existing_request_status === "accepted" ? "success" : "warning"}>
                            Request {m.existing_request_status}
                          </Badge>
                        ) : user?.role === "ngo" ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={actionBusyId === m.id}
                              onClick={() => handleDismissMatch(m)}
                            >
                              Reject
                            </Button>
                            <Button
                              size="sm"
                              variant="primary"
                              loading={actionBusyId === m.id}
                              onClick={() => openMatchAcceptModal(m)}
                            >
                              Accept Donation
                            </Button>
                          </>
                        ) : user?.role === "donor" ? (
                          <Button
                            size="sm"
                            variant="primary"
                            loading={actionBusyId === m.id}
                            onClick={() => handleRequestAction(m)}
                          >
                            Send Surplus Offer
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Match Breakdown Modal */}
      {selectedMatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#101210] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#F26B27]">
                  Transparent AI Score Explanation
                </span>
                <h3 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
                  {selectedMatch.overall_score.toFixed(1)}% — {selectedMatch.match_label}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMatch(null)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-3.5">
              {[
                {
                  title: "1. Food Category Compatibility (25%)",
                  score: selectedMatch.category_score,
                  reason: selectedMatch.score_breakdown?.reasons?.category,
                },
                {
                  title: "2. Quantity Compatibility (20%)",
                  score: selectedMatch.quantity_score,
                  reason: selectedMatch.score_breakdown?.reasons?.quantity,
                },
                {
                  title: "3. Distance Compatibility (20%)",
                  score: selectedMatch.distance_score,
                  reason: selectedMatch.score_breakdown?.reasons?.distance,
                },
                {
                  title: "4. Freshness & Remaining Safe Time (20%)",
                  score: selectedMatch.freshness_score,
                  reason: selectedMatch.score_breakdown?.reasons?.freshness,
                },
                {
                  title: "5. Pickup & Delivery Feasibility (15%)",
                  score: selectedMatch.pickup_feasibility_score,
                  reason: selectedMatch.score_breakdown?.reasons?.pickup_feasibility,
                },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-[#F5F5F0]">{item.title}</span>
                    <span className="text-[#F26B27]">{item.score.toFixed(1)} / 100</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/60">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-[#F26B27]"
                      style={{ width: `${Math.min(100, item.score)}%` }}
                    />
                  </div>
                  {item.reason && <p className="mt-1.5 text-xs text-stone-400">{item.reason}</p>}
                </div>
              ))}
            </div>

            <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-950/35 p-4 text-xs text-emerald-200">
              <p className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-4 w-4 text-emerald-400" /> Contact & Pickup Window
              </p>
              <p className="mt-1 text-emerald-200/80">
                Safe deadline: {formatDateTime(selectedMatch.donation?.safe_consumption_deadline)} • Contact:{" "}
                {selectedMatch.donation?.contact_number}
              </p>
            </div>
          </div>
        </div>
      )}

      <DeliveryChoiceModal
        open={Boolean(choiceTarget)}
        target={choiceTarget}
        loading={
          choiceContext !== null &&
          actionBusyId ===
            (choiceContext.kind === "match" ? choiceContext.match.id : choiceContext.donation.id)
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
