import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, Edit3, Package, Sparkles, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { LocationPickerMap } from "@/components/maps/LocationPickerMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import { useAuth, useRealtimeEvents } from "@/context/AuthContext";
import { extractErrorMessage, formatDateTime, toLocalDateTimeInput } from "@/lib/utils";
import { donationsApi, requirementsApi } from "@/services/api";
import { FOOD_CATEGORIES, FoodCategory, FoodRequirement } from "@/types";

export const NGORequirementsPage: React.FC = () => {
  const { user } = useAuth();
  const defaultDelivery = toLocalDateTimeInput(new Date(Date.now() + 6 * 3600000));

  const [requirements, setRequirements] = useState<FoodRequirement[]>([]);
  const [availableCount, setAvailableCount] = useState<number>(0);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [foodName, setFoodName] = useState("");
  const [foodCategory, setFoodCategory] = useState<FoodCategory>("Vegetarian");
  const [requiredQty, setRequiredQty] = useState("");
  const [peopleToFeed, setPeopleToFeed] = useState("");
  const [pickupLocation, setPickupLocation] = useState(user?.ngo_profile?.city || "");
  const [completeAddress, setCompleteAddress] = useState(user?.ngo_profile?.address || "");
  const [latitude, setLatitude] = useState<number | null>(user?.ngo_profile?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(user?.ngo_profile?.longitude ?? null);
  const [maxDistance, setMaxDistance] = useState(String(user?.ngo_profile?.service_radius_km || 25));
  const [deliveryTime, setDeliveryTime] = useState(defaultDelivery);
  const [additionalReqs, setAdditionalReqs] = useState("");

  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const loadReqs = useCallback(async () => {
    try {
      const [data, avail] = await Promise.all([
        requirementsApi.list(),
        donationsApi.available(),
      ]);
      setRequirements(data);
      setAvailableCount(avail.length);
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    loadReqs();
  }, [loadReqs]);

  useRealtimeEvents(
    ["donation_created", "donation_updated", "donation_accepted", "donation_cancelled", "donation_deleted"],
    loadReqs
  );

  const handleEdit = (r: FoodRequirement) => {
    setEditingId(r.id);
    setFoodName(r.required_food_name);
    setFoodCategory(r.food_category);
    setRequiredQty(String(r.required_quantity_kg));
    setPeopleToFeed(String(r.people_to_feed));
    setPickupLocation(r.preferred_pickup_location);
    setCompleteAddress(r.complete_address);
    setLatitude(r.latitude);
    setLongitude(r.longitude);
    setMaxDistance(String(r.max_distance_km));
    setDeliveryTime(toLocalDateTimeInput(new Date(r.required_delivery_time)));
    setAdditionalReqs(r.additional_requirements || "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg("");
    setErrMsg("");
    if (latitude === null || longitude === null) {
      setErrMsg("Please pin your real delivery location on the map (Use My GPS, search, or click on the map).");
      return;
    }
    setLoading(true);
    const payload = {
      required_food_name: foodName,
      food_category: foodCategory,
      required_quantity_kg: Number(requiredQty),
      people_to_feed: Number(peopleToFeed),
      preferred_pickup_location: pickupLocation,
      complete_address: completeAddress,
      latitude,
      longitude,
      max_distance_km: Number(maxDistance),
      required_delivery_time: new Date(deliveryTime).toISOString(),
      additional_requirements: additionalReqs || null,
    };
    try {
      if (editingId !== null) {
        await requirementsApi.update(editingId, payload);
        setMsg("Food requirement updated and AI matches refreshed!");
        setEditingId(null);
      } else {
        await requirementsApi.create(payload);
        setMsg("Food requirement saved and AI Smart Matching Engine searched compatible donations!");
      }
      setFoodName("");
      setAdditionalReqs("");
      await loadReqs();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await requirementsApi.remove(id);
      await loadReqs();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    }
  };

  return (
    <AppLayout title="NGO Food Requirements">
      <div className="mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/30 px-5 py-3.5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5 text-sm text-emerald-200">
          <Package className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            <strong className="text-white">{availableCount}</strong> live available food donation{availableCount === 1 ? "" : "s"} currently waiting for pickup across all donors.
          </span>
        </div>
        <Link to="/ngo/receive">
          <Button size="sm" variant="accent">Open Receive Food &rarr;</Button>
        </Link>
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <h2 className="font-display text-xl font-semibold text-[#F5F5F0]">
              {editingId !== null ? "Edit Food Requirement" : "Post New Food Requirement"}
            </h2>
            <p className="text-xs text-stone-400">
              Submitting automatically evaluates all safe available donations using our 5-factor AI matching algorithm.
            </p>
          </CardHeader>
          <CardContent>
            {msg && (
              <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-xs font-medium text-emerald-300">
                <span>{msg}</span>
                <Link to="/matches" className="font-bold text-[#F26B27] underline">View AI Matches &rarr;</Link>
              </div>
            )}
            {errMsg && (
              <div className="mb-4 rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-xs font-medium text-red-300">
                {errMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Required Food Name">
                  <Input
                    required
                    minLength={2}
                    value={foodName}
                    onChange={(e) => setFoodName(e.target.value)}
                    placeholder="Enter required food item"
                  />
                </FormField>
                <FormField label="Food Category">
                  <Select value={foodCategory} onChange={(e) => setFoodCategory(e.target.value as FoodCategory)}>
                    {FOOD_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <FormField label="Required Quantity (KG)">
                  <Input
                    type="number"
                    step="0.5"
                    min="0.5"
                    required
                    placeholder="Enter kg"
                    value={requiredQty}
                    onChange={(e) => setRequiredQty(e.target.value)}
                  />
                </FormField>
                <FormField label="People to Feed">
                  <Input
                    type="number"
                    min="1"
                    required
                    placeholder="Number of people"
                    value={peopleToFeed}
                    onChange={(e) => setPeopleToFeed(e.target.value)}
                  />
                </FormField>
                <FormField label="Max Distance (KM)">
                  <Input
                    type="number"
                    min="1"
                    max="500"
                    required
                    value={maxDistance}
                    onChange={(e) => setMaxDistance(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Preferred Pickup Area">
                  <Input
                    required
                    minLength={2}
                    value={pickupLocation}
                    onChange={(e) => setPickupLocation(e.target.value)}
                    placeholder="Enter preferred city or area"
                  />
                </FormField>
                <FormField label="Required Delivery Time">
                  <Input
                    type="datetime-local"
                    required
                    value={deliveryTime}
                    onChange={(e) => setDeliveryTime(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Complete NGO Delivery Address">
                <Input
                  required
                  minLength={3}
                  value={completeAddress}
                  onChange={(e) => setCompleteAddress(e.target.value)}
                  placeholder="Enter complete delivery address"
                />
              </FormField>

              <LocationPickerMap
                latitude={latitude}
                longitude={longitude}
                onChange={(lat, lng, details) => {
                  setLatitude(lat);
                  setLongitude(lng);
                  if (details?.city) setPickupLocation(details.city);
                  if (details?.address && !completeAddress.trim()) setCompleteAddress(details.address);
                }}
                height="220px"
              />

              <FormField label="Additional Requirements">
                <Textarea
                  rows={2}
                  value={additionalReqs}
                  onChange={(e) => setAdditionalReqs(e.target.value)}
                  placeholder="Specify dietary needs or handling notes"
                />
              </FormField>

              <div className="flex gap-2">
                <Button type="submit" loading={loading} size="lg" className="flex-1">
                  <Sparkles className="h-4 w-4" />
                  {editingId !== null ? "Update & Refresh Matches" : "Save & Find AI Matches"}
                </Button>
                {editingId !== null && (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => {
                      setEditingId(null);
                      setFoodName("");
                      setAdditionalReqs("");
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <h2 className="font-display text-xl font-semibold text-[#F5F5F0]">Active Requirements</h2>
          </CardHeader>
          <CardContent>
            {requirements.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="h-6 w-6" />}
                title="No requirements yet"
                description="Create a requirement on the left to start matching with nearby surplus food."
              />
            ) : (
              <div className="space-y-3">
                {requirements.map((r) => (
                  <div key={r.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[11px] font-semibold text-[#F26B27]">{r.requirement_code}</span>
                        <h3 className="font-display text-base font-semibold text-[#F5F5F0]">{r.required_food_name}</h3>
                      </div>
                      <Badge variant={r.status === "fulfilled" ? "success" : "default"}>{r.status}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-stone-400">
                      {r.food_category} • {r.required_quantity_kg} kg • {r.people_to_feed} people • Max {r.max_distance_km} km
                    </p>
                    <p className="mt-1 text-xs text-stone-400">
                      Needed by: {formatDateTime(r.required_delivery_time)}
                    </p>
                    <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
                      <Link to={`/matches?requirement_id=${r.id}`} className="text-xs font-semibold text-[#F26B27] hover:underline">
                        View Matches &rarr;
                      </Link>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleEdit(r)}
                          className="inline-flex items-center gap-1 text-xs text-stone-300 hover:text-white hover:underline"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          className="inline-flex items-center gap-1 text-xs text-red-400 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};
