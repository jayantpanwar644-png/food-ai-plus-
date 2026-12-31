import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  MapPin,
  Package,
  RefreshCw,
  Search,
  Sparkles,
  Utensils,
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
import { Input, Select } from "@/components/ui/Input";
import { useAuth, useRealtimeEvents } from "@/context/AuthContext";
import {
  extractErrorMessage,
  formatTimeRemaining,
  getMatchBadgeStyle,
  resolveMediaUrl,
} from "@/lib/utils";
import { donationsApi, requestsApi } from "@/services/api";
import { FOOD_CATEGORIES, type DeliverySelection, type Donation } from "@/types";

export const ReceiveFoodPage: React.FC = () => {
  const { user } = useAuth();
  const [donations, setDonations] = useState<Donation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [confirmedDonationId, setConfirmedDonationId] = useState<number | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [choiceTarget, setChoiceTarget] = useState<DeliveryChoiceTarget | null>(null);
  const [choiceDonation, setChoiceDonation] = useState<Donation | null>(null);

  const loadAvailable = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setErrMsg("");
    try {
      const data = await donationsApi.available({
        category: category === "All" ? undefined : category,
        search: search.trim() || undefined,
      });
      setDonations(data);
    } catch (err) {
      setErrMsg(extractErrorMessage(err, "Failed to load available donations."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [category, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadAvailable();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadAvailable]);

  useRealtimeEvents(
    [
      "donation_created",
      "donation_updated",
      "donation_accepted",
      "donation_cancelled",
      "donation_deleted",
      "matches_updated",
    ],
    () => loadAvailable(),
    { pollIntervalMs: 10000 }
  );

  const openAcceptModal = (d: Donation) => {
    setMsg("");
    setErrMsg("");
    setConfirmedDonationId(null);
    setChoiceDonation(d);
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

  const handleConfirmAccept = async (selection: DeliverySelection) => {
    if (!choiceDonation) return;
    const d = choiceDonation;
    setBusyId(d.id);
    setMsg("");
    setErrMsg("");
    try {
      await donationsApi.accept(d.id, {
        notes:
          selection.delivery_mode === "self_pickup"
            ? `Accepted from Receive Food by ${user?.ngo_profile?.organization_name || user?.full_name} (Receiver Self-Pickup).`
            : `Accepted from Receive Food by ${user?.ngo_profile?.organization_name || user?.full_name}.`,
        delivery_mode: selection.delivery_mode,
        delivery_partner_id: selection.delivery_partner_id,
      });
      setChoiceTarget(null);
      setChoiceDonation(null);
      setConfirmedDonationId(d.id);
      if (selection.delivery_mode === "self_pickup") {
        setMsg(
          `Confirmed "${d.food_name}" (${d.donation_code}) for self-pickup! Donor pickup address: ${d.complete_address}, ${d.pickup_location} • Phone: ${d.contact_number}.`
        );
      } else if (selection.partner_name) {
        setMsg(
          `Confirmed "${d.food_name}" (${d.donation_code}) and assigned delivery partner ${selection.partner_name}.`
        );
      } else {
        setMsg(
          `Accepted "${d.food_name}" (${d.donation_code})! It is now locked for your organization.`
        );
      }
      await loadAvailable();
    } catch (err) {
      setErrMsg(extractErrorMessage(err, "Unable to accept donation."));
      setChoiceTarget(null);
      setChoiceDonation(null);
      await loadAvailable();
    } finally {
      setBusyId(null);
    }
  };

  const handleRequest = async (d: Donation) => {
    setBusyId(d.id);
    setMsg("");
    setErrMsg("");
    try {
      await requestsApi.create({
        donation_id: d.id,
        requested_quantity_kg: d.remaining_quantity_kg,
        message: `Pickup request from ${user?.ngo_profile?.organization_name || user?.full_name}`,
      });
      setMsg(`Pickup request sent for "${d.food_name}". Track status on your dashboard.`);
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppLayout title="Receive Food">
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#101210] p-5 lg:flex-row lg:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-400">
              Live Shared Donation Feed
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-[#F5F5F0]">
              Available Safe Donations From All Donors
            </h2>
            <p className="text-xs text-stone-400">
              Showing real-time eligible, unexpired, unclaimed food donations. Accepting locks a donation exclusively for your NGO.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search food or city"
                className="pl-9"
              />
            </div>
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-44"
            >
              <option value="All">All Categories</option>
              {FOOD_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
            <Button variant="secondary" loading={refreshing} onClick={() => loadAvailable(true)}>
              <RefreshCw className="h-4 w-4 text-[#F26B27]" />
              Refresh
            </Button>
          </div>
        </div>

        {msg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{msg}</span>
            </div>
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
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-72" />
            ))}
          </div>
        ) : donations.length === 0 ? (
          <EmptyState
            icon={<Package className="h-6 w-6" />}
            title="No available donations match your filter"
            description="New safety-verified donations from donors appear here automatically in real time."
            action={
              category !== "All" || search ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setCategory("All");
                    setSearch("");
                  }}
                >
                  Clear Filters
                </Button>
              ) : (
                <Link to="/ngo/requirements">
                  <Button>Post a Food Requirement</Button>
                </Link>
              )
            }
          />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {donations.map((d) => {
              const imgUrl = d.images?.[0]?.file_url;
              const matchStyle =
                d.best_match_score !== null && d.best_match_score !== undefined
                  ? getMatchBadgeStyle(d.best_match_score)
                  : null;
              return (
                <Card key={d.id} className="flex flex-col overflow-hidden hover:border-[#F26B27]/40">
                  {imgUrl ? (
                    <img
                      src={resolveMediaUrl(imgUrl)}
                      alt={d.food_name}
                      className="h-44 w-full border-b border-white/10 object-cover"
                    />
                  ) : (
                    <div className="flex h-36 w-full items-center justify-center border-b border-white/10 bg-white/[0.03] text-stone-500">
                      <Utensils className="h-8 w-8 text-[#F26B27]/70" />
                    </div>
                  )}
                  <CardContent className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge>{d.food_category}</Badge>
                        {matchStyle && d.best_match_score !== null && d.best_match_score !== undefined ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${matchStyle.bg} ${matchStyle.text} ${matchStyle.border}`}
                          >
                            <Sparkles className="h-3 w-3" />
                            {d.best_match_score.toFixed(0)}% Match
                          </span>
                        ) : (
                          <Badge variant="accent">Available</Badge>
                        )}
                      </div>

                      <h3 className="mt-2.5 font-display text-lg font-bold text-[#F5F5F0]">
                        {d.food_name}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-stone-400">
                        {d.food_description}
                      </p>

                      <div className="mt-3 space-y-1.5 text-xs text-stone-400">
                        <p>
                          Quantity:{" "}
                          <strong className="text-[#F5F5F0]">
                            {d.remaining_quantity_kg} kg
                          </strong>{" "}
                          (~{d.estimated_people_served} people)
                        </p>
                        <p>
                          Donor:{" "}
                          <strong className="text-[#F5F5F0]">
                            {d.donor_summary?.organization_name || d.donor_summary?.full_name || "Verified Donor"}
                          </strong>
                        </p>
                        <p className="flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span className="truncate text-[#F5F5F0]">{d.pickup_location}</span>
                          {d.distance_km !== null && d.distance_km !== undefined && (
                            <span className="ml-auto shrink-0 font-semibold text-emerald-400">
                              {d.distance_km} km
                            </span>
                          )}
                        </p>
                        <p className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#F26B27]" />
                          <span className="font-medium text-[#F26B27]">
                            {formatTimeRemaining(d.safe_consumption_deadline)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2 border-t border-white/10 pt-3">
                      {user?.role === "ngo" && (
                        <Button
                          size="sm"
                          variant="primary"
                          className="w-full"
                          loading={busyId === d.id}
                          onClick={() => openAcceptModal(d)}
                        >
                          Accept Donation
                        </Button>
                      )}
                      <div className="flex gap-2">
                        <Link to={`/donations/${d.id}`} className="flex-1">
                          <Button size="sm" variant="outline" className="w-full">
                            Details
                          </Button>
                        </Link>
                        {user?.role === "ngo" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="flex-1"
                            loading={busyId === d.id}
                            onClick={() => handleRequest(d)}
                          >
                            Request Food
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <DeliveryChoiceModal
        open={Boolean(choiceTarget)}
        target={choiceTarget}
        loading={choiceDonation !== null && busyId === choiceDonation.id}
        onClose={() => {
          setChoiceTarget(null);
          setChoiceDonation(null);
        }}
        onConfirm={handleConfirmAccept}
      />
    </AppLayout>
  );
};
