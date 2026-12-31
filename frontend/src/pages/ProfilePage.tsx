import React, { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { LocationPickerMap } from "@/components/maps/LocationPickerMap";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { FormField, Input, Select, Textarea } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { extractErrorMessage } from "@/lib/utils";
import { authApi } from "@/services/api";

export const ProfilePage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const isDonor = user?.role === "donor";
  const isDelivery = user?.role === "delivery";
  const isAdmin = user?.role === "admin";
  const prof = isDonor
    ? user?.donor_profile
    : isDelivery
    ? user?.delivery_profile
    : isAdmin
    ? null
    : user?.ngo_profile;

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [orgName, setOrgName] = useState(
    isDonor
      ? user?.donor_profile?.organization_name || ""
      : user?.ngo_profile?.organization_name || ""
  );
  const [orgType, setOrgType] = useState(user?.donor_profile?.organization_type || "Restaurant");
  const [focusArea, setFocusArea] = useState(user?.ngo_profile?.focus_area || "");
  const [regNumber, setRegNumber] = useState(user?.ngo_profile?.registration_number || "");
  const [fssai, setFssai] = useState(user?.donor_profile?.fssai_license || "");
  const [vehicleType, setVehicleType] = useState(user?.delivery_profile?.vehicle_type || "Bike");
  const [vehicleNumber, setVehicleNumber] = useState(user?.delivery_profile?.vehicle_number || "");
  const [licenseNumber, setLicenseNumber] = useState(user?.delivery_profile?.license_number || "");
  const [isAvailable, setIsAvailable] = useState(user?.delivery_profile?.is_available ?? true);
  const [address, setAddress] = useState(prof?.address || "");
  const [city, setCity] = useState(prof?.city || "");
  const [latitude, setLatitude] = useState<number | null>(prof?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(prof?.longitude ?? null);
  const [serviceRadius, setServiceRadius] = useState(
    String(
      user?.ngo_profile?.service_radius_km ||
        user?.delivery_profile?.service_radius_km ||
        25
    )
  );
  const [capacity, setCapacity] = useState(String(user?.ngo_profile?.beneficiary_capacity || 100));
  const [bio, setBio] = useState(prof?.bio || "");

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg("");
    setErrMsg("");
    try {
      await authApi.updateProfile({
        full_name: fullName,
        phone,
        organization_name: !isDelivery && !isAdmin ? orgName : undefined,
        organization_type: isDonor ? orgType : undefined,
        focus_area: !isDonor && !isDelivery && !isAdmin ? focusArea : undefined,
        registration_number: !isDonor && !isDelivery && !isAdmin ? regNumber || null : undefined,
        fssai_license: isDonor ? fssai || null : undefined,
        vehicle_type: isDelivery ? vehicleType : undefined,
        vehicle_number: isDelivery ? vehicleNumber : undefined,
        license_number: isDelivery ? licenseNumber || null : undefined,
        is_available: isDelivery ? isAvailable : undefined,
        address: !isAdmin ? address : undefined,
        city: !isAdmin ? city : undefined,
        latitude: !isAdmin ? (latitude ?? undefined) : undefined,
        longitude: !isAdmin ? (longitude ?? undefined) : undefined,
        service_radius_km: !isDonor && !isAdmin ? Number(serviceRadius) : undefined,
        beneficiary_capacity: !isDonor && !isDelivery && !isAdmin ? Number(capacity) : undefined,
        bio: !isAdmin ? bio : undefined,
      });
      await refreshUser();
      setMsg("Profile details updated.");
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout title="User & Organization Profile">
      <Card className="mx-auto max-w-3xl">
        <CardHeader>
          <h2 className="font-display text-xl font-semibold text-[#F5F5F0]">
            {isAdmin ? "Administrator Profile" : isDonor ? "Food Donor Profile" : isDelivery ? "Delivery Partner Profile" : "NGO Profile"}
          </h2>
          <p className="text-xs text-stone-400">{user?.email}</p>
        </CardHeader>
        <CardContent>
          {msg && (
            <div className="mb-4 rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-300">
              {msg}
            </div>
          )}
          {errMsg && (
            <div className="mb-4 rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
              {errMsg}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Full Name">
                <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              </FormField>
              <FormField label="Phone">
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} required />
              </FormField>
              {!isDelivery && !isAdmin && (
                <>
                  <FormField label="Organization Name">
                    <Input value={orgName} onChange={(e) => setOrgName(e.target.value)} required />
                  </FormField>
                  {isDonor ? (
                    <FormField label="Organization Type">
                      <Input value={orgType} onChange={(e) => setOrgType(e.target.value)} />
                    </FormField>
                  ) : (
                    <FormField label="Focus Area">
                      <Input value={focusArea} onChange={(e) => setFocusArea(e.target.value)} />
                    </FormField>
                  )}
                </>
              )}
            </div>

            {!isAdmin && (
              <>
                {isDonor ? (
                  <FormField label="FSSAI License (Optional)">
                    <Input value={fssai} onChange={(e) => setFssai(e.target.value)} />
                  </FormField>
                ) : isDelivery ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <FormField label="Vehicle Type">
                      <Select value={vehicleType} onChange={(e) => setVehicleType(e.target.value)}>
                        <option value="Bike">Bike</option>
                        <option value="Scooter">Scooter</option>
                        <option value="Car / Van">Car / Van</option>
                        <option value="Mini Truck">Mini Truck</option>
                        <option value="Bicycle">Bicycle</option>
                      </Select>
                    </FormField>
                    <FormField label="Vehicle Number">
                      <Input value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} />
                    </FormField>
                    <FormField label="License Number">
                      <Input value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value)} />
                    </FormField>
                    <FormField label="Availability">
                      <Select
                        value={isAvailable ? "true" : "false"}
                        onChange={(e) => setIsAvailable(e.target.value === "true")}
                      >
                        <option value="true">Available for Pickups</option>
                        <option value="false">Offline</option>
                      </Select>
                    </FormField>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-3">
                    <FormField label="Registration Number">
                      <Input value={regNumber} onChange={(e) => setRegNumber(e.target.value)} />
                    </FormField>
                    <FormField label="Service Radius (km)">
                      <Input type="number" value={serviceRadius} onChange={(e) => setServiceRadius(e.target.value)} />
                    </FormField>
                    <FormField label="Daily Capacity">
                      <Input type="number" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
                    </FormField>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="City">
                    <Input value={city} onChange={(e) => setCity(e.target.value)} />
                  </FormField>
                  <FormField label="Address">
                    <Input value={address} onChange={(e) => setAddress(e.target.value)} />
                  </FormField>
                </div>

                <LocationPickerMap
                  latitude={latitude}
                  longitude={longitude}
                  onChange={(lat, lng, details) => {
                    setLatitude(lat);
                    setLongitude(lng);
                    if (details?.city) setCity(details.city);
                    if (details?.address && !address.trim()) setAddress(details.address);
                  }}
                  height="220px"
                />

                <FormField label="Bio / Notes">
                  <Textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
                </FormField>
              </>
            )}

            <Button type="submit" loading={saving} size="lg">
              Save Changes
            </Button>
          </form>
        </CardContent>
      </Card>
    </AppLayout>
  );
};
