import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { History } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { Select } from "@/components/ui/Input";
import { useAuth } from "@/context/AuthContext";
import { extractErrorMessage, formatDateTime } from "@/lib/utils";
import { trackingApi } from "@/services/api";
import type { TrackingRecord } from "@/types";

export const HistoryPage: React.FC = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<TrackingRecord[]>([]);
  const [filterStatus, setFilterStatus] = useState("All");
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
    trackingApi
      .list()
      .then(setItems)
      .catch((err) => setErrMsg(extractErrorMessage(err, "Failed to load history records.")))
      .finally(() => setLoading(false));
  }, []);

  const filtered =
    filterStatus === "All"
      ? items
      : items.filter((i) => i.current_status === filterStatus);

  return (
    <AppLayout title="Donation History">
      <Card>
        <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#F5F5F0]">
              {user?.role === "donor"
                ? "Past & Active Donations"
                : user?.role === "delivery"
                ? "Pickup & Delivery History"
                : "Received Food History"}
            </h2>
            <p className="text-xs text-stone-400">
              Complete record of rescued meals, partner organizations, and delivery milestones.
            </p>
          </div>
          <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="w-52">
            <option value="All">All Statuses</option>
            <option value="Donation Created">Donation Created</option>
            <option value="Donation Accepted">Donation Accepted</option>
            <option value="Pickup Scheduled">Pickup Scheduled</option>
            <option value="Food Collected">Food Collected</option>
            <option value="Food Delivered">Food Delivered</option>
            <option value="Donation Completed">Donation Completed</option>
          </Select>
        </CardHeader>
        <CardContent>
          {errMsg && (
            <div className="mb-4 rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
              {errMsg}
            </div>
          )}
          {loading ? (
            <Skeleton className="h-56" />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title="No matching history records"
              description="Completed and in-progress donation lifecycles will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-stone-400">
                    <th className="py-3 pr-4">Code</th>
                    <th className="py-3 pr-4">Food Item</th>
                    <th className="py-3 pr-4">Quantity</th>
                    <th className="py-3 pr-4">Partner</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 pr-4">Last Updated</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {filtered.map((item) => (
                    <tr key={item.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 pr-4 font-mono text-xs font-semibold text-[#F26B27]">
                        {item.donation_code}
                      </td>
                      <td className="py-3.5 pr-4">
                        <p className="font-semibold text-[#F5F5F0]">{item.food_name}</p>
                        <p className="text-xs text-stone-400">{item.food_category}</p>
                      </td>
                      <td className="py-3.5 pr-4 text-xs text-stone-300">
                        {item.quantity_kg} kg ({item.estimated_people_served} ppl)
                      </td>
                      <td className="py-3.5 pr-4 text-xs text-stone-400">
                        {user?.role === "donor"
                          ? item.ngo_organization || "Unclaimed"
                          : user?.role === "delivery"
                          ? `${item.donor_organization} → ${item.ngo_organization || "NGO"}`
                          : item.donor_organization}
                      </td>
                      <td className="py-3.5 pr-4">
                        <Badge variant={item.current_status === "Donation Completed" ? "success" : "default"}>
                          {item.current_status}
                        </Badge>
                      </td>
                      <td className="py-3.5 pr-4 text-xs text-stone-400">
                        {formatDateTime(item.updated_at)}
                      </td>
                      <td className="py-3.5 text-right">
                        <Link to={`/tracking/${item.donation_id}`}>
                          <Button size="sm" variant="outline">View Timeline</Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </AppLayout>
  );
};
