import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Clock,
  Edit3,
  MapPin,
  Phone,
  ShieldCheck,
  Trash2,
  Truck,
  Utensils,
  X,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { DonationsOverviewMap } from "@/components/maps/DonationsOverviewMap";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { DeliveryChoiceModal } from "@/components/ui/DeliveryChoiceModal";
import { Skeleton } from "@/components/ui/EmptyState";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import {
  extractErrorMessage,
  formatDateTime,
  formatTimeRemaining,
  resolveMediaUrl,
  toLocalDateTimeInput,
} from "@/lib/utils";
import { donationsApi, issuesApi, requestsApi } from "@/services/api";
import { FOOD_CATEGORIES, type DeliverySelection, type Donation, type FoodCategory, type FoodCondition, type StorageCondition } from "@/types";

export const DonationDetailsPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [donation, setDonation] = useState<Donation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    food_name: "",
    food_category: "Vegetarian" as FoodCategory,
    food_description: "",
    available_quantity_kg: "",
    estimated_people_served: "",
    food_condition: "freshly_cooked" as FoodCondition,
    storage_condition: "hot_held" as StorageCondition,
    pickup_location: "",
    complete_address: "",
    contact_number: "",
    safe_consumption_deadline: "",
    additional_instructions: "",
  });

  const [reportOpen, setReportOpen] = useState(false);
  const [reportSubject, setReportSubject] = useState("");
  const [reportDesc, setReportDesc] = useState("");
  const [reportType, setReportType] = useState<"food_safety" | "quality_issue" | "delivery_delay" | "other">("food_safety");

  useEffect(() => {
    if (!id) return;
    donationsApi
      .get(Number(id))
      .then(setDonation)
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [id]);

  const openEditModal = () => {
    if (!donation) return;
    setEditForm({
      food_name: donation.food_name,
      food_category: donation.food_category,
      food_description: donation.food_description,
      available_quantity_kg: String(donation.available_quantity_kg),
      estimated_people_served: String(donation.estimated_people_served),
      food_condition: donation.food_condition,
      storage_condition: donation.storage_condition,
      pickup_location: donation.pickup_location,
      complete_address: donation.complete_address,
      contact_number: donation.contact_number,
      safe_consumption_deadline: toLocalDateTimeInput(new Date(donation.safe_consumption_deadline)),
      additional_instructions: donation.additional_instructions || "",
    });
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!donation) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const updated = await donationsApi.update(donation.id, {
        food_name: editForm.food_name,
        food_category: editForm.food_category,
        food_description: editForm.food_description,
        available_quantity_kg: Number(editForm.available_quantity_kg),
        estimated_people_served: Number(editForm.estimated_people_served),
        food_condition: editForm.food_condition,
        storage_condition: editForm.storage_condition,
        pickup_location: editForm.pickup_location,
        complete_address: editForm.complete_address,
        contact_number: editForm.contact_number,
        safe_consumption_deadline: new Date(editForm.safe_consumption_deadline).toISOString(),
        additional_instructions: editForm.additional_instructions || null,
      });
      setDonation(updated);
      setEditOpen(false);
      setMsg("Donation details updated and AI matches recalculated.");
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCancelDonation = async () => {
    if (!donation) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const updated = await donationsApi.cancel(donation.id, "Cancelled by donor from details page.");
      setDonation(updated);
      setMsg("Donation cancelled and recorded in history.");
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAccept = async (selection: DeliverySelection) => {
    if (!donation) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      const updated = await donationsApi.accept(donation.id, {
        notes:
          selection.delivery_mode === "self_pickup"
            ? "Accepted directly by NGO (Receiver Self-Pickup)."
            : "Accepted directly by NGO.",
        delivery_mode: selection.delivery_mode,
        delivery_partner_id: selection.delivery_partner_id,
      });
      setDonation(updated);
      setDeliveryModalOpen(false);
      if (selection.delivery_mode === "self_pickup") {
        setMsg(
          `Confirmed for receiver self-pickup! Collect from: ${updated.complete_address}, ${updated.pickup_location} • Phone: ${updated.contact_number}.`
        );
      } else if (selection.partner_name) {
        setMsg(`Donation accepted and assigned to delivery partner ${selection.partner_name}.`);
      } else {
        setMsg("Donation accepted and locked for your NGO!");
      }
    } catch (err) {
      setError(extractErrorMessage(err));
      setDeliveryModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!donation) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await issuesApi.submit({
        issue_type: reportType,
        donation_id: donation.id,
        subject: reportSubject,
        description: reportDesc,
        priority: reportType === "food_safety" ? "high" : "medium",
      });
      setReportOpen(false);
      setReportSubject("");
      setReportDesc("");
      setMsg("Problem reported to platform administrators for review.");
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRequest = async () => {
    if (!donation) return;
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await requestsApi.create({
        donation_id: donation.id,
        requested_quantity_kg: donation.remaining_quantity_kg,
        message: `Requesting pickup from ${user?.ngo_profile?.organization_name || user?.full_name}`,
      });
      setMsg("Food pickup request sent to the donor!");
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!donation) return;
    setBusy(true);
    try {
      await donationsApi.remove(donation.id);
      navigate("/donor/dashboard");
    } catch (err) {
      setError(extractErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <AppLayout title="Donation Details">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          to={user?.role === "admin" ? "/admin/dashboard" : user?.role === "ngo" ? "/ngo/dashboard" : "/donor/dashboard"}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F26B27] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
        </Link>

        {loading ? (
          <Skeleton className="h-96" />
        ) : error && !donation ? (
          <div className="rounded-xl border border-red-500/35 bg-red-950/60 p-6 text-sm text-red-300">{error}</div>
        ) : donation ? (
          <>
            {msg && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
                {msg}
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
                {error}
              </div>
            )}

            <Card>
              <CardContent className="p-6 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#F26B27]">{donation.donation_code}</span>
                      <Badge>{donation.food_category}</Badge>
                      <Badge variant={donation.is_safe_for_donation ? "success" : "danger"}>
                        {donation.is_safe_for_donation ? "Safety Verified" : "Ineligible"}
                      </Badge>
                      <Badge variant="accent">{donation.status.replace("_", " ")}</Badge>
                    </div>
                    <h2 className="mt-2 font-display text-3xl font-bold text-[#F5F5F0]">
                      {donation.food_name}
                    </h2>
                    <p className="mt-2 max-w-2xl text-sm text-stone-400">{donation.food_description}</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {user?.role === "ngo" && donation.status === "available" && (
                      <>
                        <Button variant="primary" loading={busy} onClick={() => setDeliveryModalOpen(true)}>
                          Accept Donation
                        </Button>
                        <Button variant="secondary" loading={busy} onClick={handleRequest}>
                          Send Request
                        </Button>
                      </>
                    )}
                    <Link to={`/tracking/${donation.id}`}>
                      <Button variant="secondary">
                        <Truck className="h-4 w-4 text-[#F26B27]" /> Tracking Timeline
                      </Button>
                    </Link>
                    {user?.role === "donor" && user.id === donation.donor_id && donation.status === "available" && (
                      <>
                        <Button variant="outline" onClick={openEditModal}>
                          <Edit3 className="h-4 w-4" /> Edit
                        </Button>
                        <Button variant="outline" loading={busy} onClick={handleCancelDonation}>
                          <Ban className="h-4 w-4 text-amber-400" /> Cancel
                        </Button>
                        <Button variant="danger" loading={busy} onClick={handleDelete}>
                          <Trash2 className="h-4 w-4" /> Delete
                        </Button>
                      </>
                    )}
                    <Button variant="ghost" onClick={() => setReportOpen(true)}>
                      <AlertTriangle className="h-4 w-4 text-amber-400" /> Report Issue
                    </Button>
                  </div>
                </div>

                {donation.images.length > 0 && (
                  <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {donation.images.map((img) => (
                      <img
                        key={img.id}
                        src={resolveMediaUrl(img.file_url)}
                        alt={donation.food_name}
                        className="h-40 w-full rounded-xl border border-white/10 object-cover"
                      />
                    ))}
                  </div>
                )}

                <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-stone-400">Quantity & Servings</p>
                    <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#F5F5F0]">
                      <Utensils className="h-4 w-4 text-emerald-400" />
                      {donation.available_quantity_kg} kg (~{donation.estimated_people_served} people)
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-stone-400">Safe Consumption Deadline</p>
                    <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#F26B27]">
                      <Clock className="h-4 w-4" />
                      {formatTimeRemaining(donation.safe_consumption_deadline)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {formatDateTime(donation.safe_consumption_deadline)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-stone-400">Condition & Storage</p>
                    <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#F5F5F0] capitalize">
                      <ShieldCheck className="h-4 w-4 text-emerald-400" />
                      {donation.food_condition.replace("_", " ")} / {donation.storage_condition.replace("_", " ")}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                    <p className="text-xs text-stone-400">Donor Contact</p>
                    <p className="mt-1 flex items-center gap-1.5 font-semibold text-[#F5F5F0]">
                      <Phone className="h-4 w-4 text-[#F26B27]" />
                      {donation.contact_number}
                    </p>
                    <p className="mt-0.5 text-[11px] text-stone-500">{donation.donor_summary?.organization_name}</p>
                  </div>
                </div>

                {donation.safety_notes && (
                  <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200">
                    <strong>Safety Verification:</strong> {donation.safety_notes}
                  </div>
                )}

                <div className="mt-6 grid gap-6 lg:grid-cols-12">
                  <div className="space-y-2 lg:col-span-5">
                    <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Pickup Location</h3>
                    <p className="flex items-start gap-2 text-sm text-stone-400">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#F26B27]" />
                      <span>
                        <strong className="text-[#F5F5F0]">{donation.pickup_location}</strong>
                        <br />
                        {donation.complete_address}
                      </span>
                    </p>
                    {donation.additional_instructions && (
                      <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-stone-400">
                        <strong className="text-[#F5F5F0]">Pickup Instructions:</strong> {donation.additional_instructions}
                      </div>
                    )}
                  </div>
                  <div className="lg:col-span-7">
                    <DonationsOverviewMap
                      points={[
                        {
                          id: donation.id,
                          lat: donation.latitude,
                          lng: donation.longitude,
                          title: donation.food_name,
                          subtitle: donation.complete_address,
                          type: "donor",
                        },
                      ]}
                      height="240px"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>

      {/* Edit Donation Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/15 bg-[#101210] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-xl font-bold text-[#F5F5F0]">Edit Donation</h3>
              <button type="button" onClick={() => setEditOpen(false)} className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Food Name">
                  <Input required value={editForm.food_name} onChange={(e) => setEditForm({ ...editForm, food_name: e.target.value })} />
                </FormField>
                <FormField label="Category">
                  <Select value={editForm.food_category} onChange={(e) => setEditForm({ ...editForm, food_category: e.target.value as FoodCategory })}>
                    {FOOD_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </Select>
                </FormField>
              </div>
              <FormField label="Description">
                <Textarea rows={3} required value={editForm.food_description} onChange={(e) => setEditForm({ ...editForm, food_description: e.target.value })} />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField label="Quantity (kg)">
                  <Input type="number" step="0.5" min="0.5" required value={editForm.available_quantity_kg} onChange={(e) => setEditForm({ ...editForm, available_quantity_kg: e.target.value })} />
                </FormField>
                <FormField label="Est. People">
                  <Input type="number" min="1" required value={editForm.estimated_people_served} onChange={(e) => setEditForm({ ...editForm, estimated_people_served: e.target.value })} />
                </FormField>
                <FormField label="Safe Deadline">
                  <Input type="datetime-local" required value={editForm.safe_consumption_deadline} onChange={(e) => setEditForm({ ...editForm, safe_consumption_deadline: e.target.value })} />
                </FormField>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Food Condition">
                  <Select value={editForm.food_condition} onChange={(e) => setEditForm({ ...editForm, food_condition: e.target.value as FoodCondition })}>
                    <option value="freshly_cooked">Freshly Cooked</option>
                    <option value="refrigerated">Refrigerated</option>
                    <option value="packaged_sealed">Packaged & Sealed</option>
                    <option value="room_temp_safe">Room Temp (Safe)</option>
                  </Select>
                </FormField>
                <FormField label="Storage">
                  <Select value={editForm.storage_condition} onChange={(e) => setEditForm({ ...editForm, storage_condition: e.target.value as StorageCondition })}>
                    <option value="hot_held">Hot Held</option>
                    <option value="refrigerated">Refrigerated</option>
                    <option value="ambient_clean">Clean Ambient</option>
                  </Select>
                </FormField>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Pickup Location">
                  <Input required value={editForm.pickup_location} onChange={(e) => setEditForm({ ...editForm, pickup_location: e.target.value })} />
                </FormField>
                <FormField label="Contact Number">
                  <Input required value={editForm.contact_number} onChange={(e) => setEditForm({ ...editForm, contact_number: e.target.value })} />
                </FormField>
              </div>
              <FormField label="Complete Address">
                <Input required value={editForm.complete_address} onChange={(e) => setEditForm({ ...editForm, complete_address: e.target.value })} />
              </FormField>
              <FormField label="Pickup Instructions">
                <Textarea rows={2} value={editForm.additional_instructions} onChange={(e) => setEditForm({ ...editForm, additional_instructions: e.target.value })} />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
                <Button type="submit" loading={busy}>Save Changes</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Report Issue Modal */}
      {reportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#101210] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-xl font-bold text-[#F5F5F0]">Report a Problem</h3>
              <button type="button" onClick={() => setReportOpen(false)} className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleReportSubmit} className="space-y-4">
              <FormField label="Issue Type">
                <Select value={reportType} onChange={(e) => setReportType(e.target.value as typeof reportType)}>
                  <option value="food_safety">Food Safety Concern</option>
                  <option value="quality_issue">Food Quality Issue</option>
                  <option value="delivery_delay">Pickup / Delivery Delay</option>
                  <option value="other">Other</option>
                </Select>
              </FormField>
              <FormField label="Subject">
                <Input required value={reportSubject} onChange={(e) => setReportSubject(e.target.value)} placeholder="Brief summary of the issue" />
              </FormField>
              <FormField label="Description">
                <Textarea rows={4} required value={reportDesc} onChange={(e) => setReportDesc(e.target.value)} placeholder="Describe what happened so our admins can help..." />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setReportOpen(false)}>Cancel</Button>
                <Button type="submit" loading={busy}>Submit Report</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DeliveryChoiceModal
        open={deliveryModalOpen && Boolean(donation)}
        target={
          donation
            ? {
                donationId: donation.id,
                foodName: donation.food_name,
                donorOrganization: donation.donor_summary?.organization_name || donation.donor_summary?.full_name,
                pickupLocation: donation.pickup_location,
                completeAddress: donation.complete_address,
                contactNumber: donation.contact_number,
                latitude: donation.latitude,
                longitude: donation.longitude,
                instructions: donation.additional_instructions,
              }
            : null
        }
        loading={busy}
        onClose={() => setDeliveryModalOpen(false)}
        onConfirm={handleConfirmAccept}
      />
    </AppLayout>
  );
};
