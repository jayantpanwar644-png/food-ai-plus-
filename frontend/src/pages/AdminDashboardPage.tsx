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
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Package,
  Scale,
  ShieldCheck,
  Truck,
  Users,
} from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { Select, Textarea } from "@/components/ui/Input";
import { useRealtimeEvents } from "@/context/AuthContext";
import { extractErrorMessage, formatDateTime } from "@/lib/utils";
import { adminApi } from "@/services/api";
import type {
  ActivityLogItem,
  AdminDashboardData,
  Donation,
  FoodRequirement,
  IssueStatus,
  ReportedIssue,
  TrackingRecord,
  User,
} from "@/types";

type AdminTab = "overview" | "users" | "donations" | "requirements" | "deliveries" | "issues" | "activity";

const CHART_COLORS = ["#F26B27", "#10B981", "#34D399", "#FB923C", "#2D6A4F", "#6EE7B7"];

export const AdminDashboardPage: React.FC = () => {
  const [tab, setTab] = useState<AdminTab>("overview");
  const [overview, setOverview] = useState<AdminDashboardData | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [roleFilter, setRoleFilter] = useState("all");
  const [donations, setDonations] = useState<Donation[]>([]);
  const [requirements, setRequirements] = useState<FoodRequirement[]>([]);
  const [deliveries, setDeliveries] = useState<TrackingRecord[]>([]);
  const [issues, setIssues] = useState<ReportedIssue[]>([]);
  const [activity, setActivity] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});

  const loadAll = useCallback(async () => {
    setErrMsg("");
    try {
      const [ov, usr, don, req, del, iss, act] = await Promise.all([
        adminApi.overview(),
        adminApi.users(roleFilter === "all" ? undefined : roleFilter),
        adminApi.donations(),
        adminApi.requirements(),
        adminApi.deliveries(),
        adminApi.issues(),
        adminApi.activity(100),
      ]);
      setOverview(ov);
      setUsers(usr);
      setDonations(don);
      setRequirements(req);
      setDeliveries(del);
      setIssues(iss);
      setActivity(act);
    } catch (err) {
      setErrMsg(extractErrorMessage(err, "Failed to load admin console data."));
    } finally {
      setLoading(false);
    }
  }, [roleFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useRealtimeEvents(null, loadAll);

  const handleToggleUser = async (target: User) => {
    setBusyId(`user-${target.id}`);
    setMsg("");
    setErrMsg("");
    try {
      await adminApi.updateUser(target.id, { is_active: !target.is_active });
      setMsg(`Updated account status for ${target.email}.`);
      await loadAll();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleVerify = async (target: User, currentVerified: boolean) => {
    setBusyId(`verify-${target.id}`);
    setMsg("");
    setErrMsg("");
    try {
      await adminApi.updateUser(target.id, { verified: !currentVerified });
      setMsg(`Updated verification badge for ${target.email}.`);
      await loadAll();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateIssue = async (issueId: number, status: IssueStatus) => {
    setBusyId(`issue-${issueId}`);
    setMsg("");
    setErrMsg("");
    try {
      await adminApi.updateIssue(issueId, {
        status,
        admin_notes: noteDrafts[issueId] !== undefined ? noteDrafts[issueId] : undefined,
      });
      setMsg(`Issue #${issueId} updated to "${status.replace("_", " ")}".`);
      await loadAll();
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const tabs: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: "overview", label: "Overview", icon: ShieldCheck },
    { id: "users", label: "Users", icon: Users, badge: users.length },
    { id: "donations", label: "Donations", icon: Package, badge: donations.length },
    { id: "requirements", label: "NGO Needs", icon: ClipboardList, badge: requirements.length },
    { id: "deliveries", label: "Deliveries", icon: Truck, badge: deliveries.length },
    { id: "issues", label: "Issues & Feedback", icon: AlertTriangle, badge: overview?.open_issues || 0 },
    { id: "activity", label: "Activity Log", icon: Activity },
  ];

  return (
    <AppLayout title="Admin Operations Console">
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#121512] via-[#101410] to-[#F26B27]/15 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
              Platform Governance & Safety Oversight
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F5F0]">
              FoodBridge AI Control Center
            </h2>
            <p className="mt-1 text-sm text-stone-400">
              Monitor registered users, donations, NGO requirements, live deliveries, reported issues, and audit logs.
            </p>
          </div>
          <Button variant="secondary" onClick={loadAll}>
            Refresh Telemetry
          </Button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-all ${
                  active
                    ? "border-[#F26B27] bg-[#F26B27]/15 text-[#F5F5F0]"
                    : "border-white/10 bg-white/[0.02] text-stone-400 hover:border-white/25 hover:text-white"
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? "text-[#F26B27]" : ""}`} />
                {t.label}
                {t.badge !== undefined && t.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      t.id === "issues" ? "bg-[#F26B27] text-white" : "bg-white/10 text-stone-200"
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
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

        {loading || !overview ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        ) : (
          <>
            {tab === "overview" && (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: "Total Users", val: overview.total_users, icon: Users, sub: `${overview.total_donors} donors • ${overview.total_ngos} NGOs • ${overview.total_delivery_partners} drivers` },
                    { label: "Food Saved", val: `${overview.total_food_saved_kg} kg`, icon: Scale, sub: `${overview.total_meals_served.toLocaleString()} meals served` },
                    { label: "Donations", val: overview.total_donations, icon: Package, sub: `${overview.active_donations} active • ${overview.completed_donations} completed` },
                    { label: "Deliveries", val: overview.active_deliveries + overview.completed_deliveries, icon: Truck, sub: `${overview.active_deliveries} active • ${overview.completed_deliveries} done` },
                    { label: "NGO Requirements", val: overview.total_requirements, icon: ClipboardList, sub: `${overview.open_requirements} open` },
                    { label: "Open Issues", val: overview.open_issues, icon: AlertTriangle, sub: "Awaiting resolution" },
                    { label: "Completed Rescues", val: overview.completed_donations, icon: CheckCircle2, sub: "Full lifecycle closed" },
                    { label: "Audit Events", val: activity.length, icon: Activity, sub: "Latest logged records" },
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

                {(overview.monthly_trends.length > 0 || overview.category_breakdown.length > 0) && (
                  <div className="grid gap-6 lg:grid-cols-2">
                    <Card>
                      <CardHeader>
                        <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">
                          Platform Rescue Volume
                        </h3>
                      </CardHeader>
                      <CardContent className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={overview.monthly_trends}>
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
                          Category Distribution
                        </h3>
                      </CardHeader>
                      <CardContent className="h-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={overview.category_breakdown}
                              dataKey="quantity_kg"
                              nameKey="category"
                              cx="50%"
                              cy="50%"
                              outerRadius={85}
                              label={({ category }) => category}
                            >
                              {overview.category_breakdown.map((_, idx) => (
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
              </div>
            )}

            {tab === "users" && (
              <Card>
                <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Registered Users</h3>
                  <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="w-44">
                    <option value="all">All Roles</option>
                    <option value="donor">Donors</option>
                    <option value="ngo">NGOs</option>
                    <option value="delivery">Delivery Partners</option>
                    <option value="admin">Admins</option>
                  </Select>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-stone-400">
                          <th className="py-3 pr-4">Name / Org</th>
                          <th className="py-3 pr-4">Email</th>
                          <th className="py-3 pr-4">Role</th>
                          <th className="py-3 pr-4">Status</th>
                          <th className="py-3 pr-4">Joined</th>
                          <th className="py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {users.map((u) => {
                          const profile = u.donor_profile || u.ngo_profile || u.delivery_profile;
                          const org = u.donor_profile?.organization_name || u.ngo_profile?.organization_name || u.delivery_profile?.vehicle_number || "Platform Admin";
                          return (
                            <tr key={u.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-4">
                                <p className="font-semibold text-[#F5F5F0]">{u.full_name}</p>
                                <p className="text-xs text-stone-400">{org}</p>
                              </td>
                              <td className="py-3 pr-4 text-xs text-stone-300">{u.email}</td>
                              <td className="py-3 pr-4"><Badge variant="accent">{u.role}</Badge></td>
                              <td className="py-3 pr-4 space-x-1.5">
                                <Badge variant={u.is_active ? "success" : "danger"}>{u.is_active ? "Active" : "Suspended"}</Badge>
                                {profile && (
                                  <Badge variant={profile.verified ? "default" : "warning"}>
                                    {profile.verified ? "Verified" : "Unverified"}
                                  </Badge>
                                )}
                              </td>
                              <td className="py-3 pr-4 text-xs text-stone-400">{formatDateTime(u.created_at)}</td>
                              <td className="py-3 text-right space-x-2">
                                {profile && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    loading={busyId === `verify-${u.id}`}
                                    onClick={() => handleToggleVerify(u, profile.verified)}
                                  >
                                    {profile.verified ? "Unverify" : "Verify"}
                                  </Button>
                                )}
                                {u.role !== "admin" && (
                                  <Button
                                    size="sm"
                                    variant={u.is_active ? "danger" : "accent"}
                                    loading={busyId === `user-${u.id}`}
                                    onClick={() => handleToggleUser(u)}
                                  >
                                    {u.is_active ? "Suspend" : "Activate"}
                                  </Button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}

            {tab === "donations" && (
              <Card>
                <CardHeader>
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">All Food Donations</h3>
                </CardHeader>
                <CardContent>
                  {donations.length === 0 ? (
                    <EmptyState icon={<Package className="h-6 w-6" />} title="No donations yet" description="Donations submitted by donors will appear here." />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-stone-400">
                            <th className="py-3 pr-4">Code</th>
                            <th className="py-3 pr-4">Food</th>
                            <th className="py-3 pr-4">Donor</th>
                            <th className="py-3 pr-4">Qty</th>
                            <th className="py-3 pr-4">Status</th>
                            <th className="py-3 text-right">View</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {donations.map((d) => (
                            <tr key={d.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-4 font-mono text-xs font-bold text-[#F26B27]">{d.donation_code}</td>
                              <td className="py-3 pr-4">
                                <p className="font-semibold text-[#F5F5F0]">{d.food_name}</p>
                                <p className="text-xs text-stone-400">{d.food_category} • {d.pickup_location}</p>
                              </td>
                              <td className="py-3 pr-4 text-xs text-stone-300">{d.donor_summary?.organization_name}</td>
                              <td className="py-3 pr-4 text-xs text-stone-300">{d.available_quantity_kg} kg</td>
                              <td className="py-3 pr-4">
                                <Badge variant={d.status === "completed" ? "success" : d.status === "cancelled" || d.status === "expired" ? "danger" : "accent"}>
                                  {d.status.replace("_", " ")}
                                </Badge>
                              </td>
                              <td className="py-3 text-right space-x-2">
                                <Link to={`/donations/${d.id}`}><Button size="sm" variant="outline">Details</Button></Link>
                                <Link to={`/tracking/${d.id}`}><Button size="sm" variant="secondary">Track</Button></Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {tab === "requirements" && (
              <Card>
                <CardHeader>
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">NGO Food Requirements</h3>
                </CardHeader>
                <CardContent>
                  {requirements.length === 0 ? (
                    <EmptyState icon={<ClipboardList className="h-6 w-6" />} title="No requirements posted" description="NGO requirements will appear here." />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-stone-400">
                            <th className="py-3 pr-4">Code</th>
                            <th className="py-3 pr-4">Requirement</th>
                            <th className="py-3 pr-4">NGO</th>
                            <th className="py-3 pr-4">Qty / Range</th>
                            <th className="py-3 pr-4">Needed By</th>
                            <th className="py-3 pr-4">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {requirements.map((r) => (
                            <tr key={r.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-4 font-mono text-xs font-bold text-[#F26B27]">{r.requirement_code}</td>
                              <td className="py-3 pr-4">
                                <p className="font-semibold text-[#F5F5F0]">{r.required_food_name}</p>
                                <p className="text-xs text-stone-400">{r.food_category}</p>
                              </td>
                              <td className="py-3 pr-4 text-xs text-stone-300">{r.ngo_summary?.organization_name}</td>
                              <td className="py-3 pr-4 text-xs text-stone-300">{r.required_quantity_kg} kg • Max {r.max_distance_km} km</td>
                              <td className="py-3 pr-4 text-xs text-stone-400">{formatDateTime(r.required_delivery_time)}</td>
                              <td className="py-3 pr-4"><Badge variant={r.status === "fulfilled" ? "success" : "default"}>{r.status}</Badge></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {tab === "deliveries" && (
              <Card>
                <CardHeader>
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Delivery Monitoring</h3>
                </CardHeader>
                <CardContent>
                  {deliveries.length === 0 ? (
                    <EmptyState icon={<Truck className="h-6 w-6" />} title="No deliveries recorded" description="Active and historical delivery records will appear here." />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-stone-400">
                            <th className="py-3 pr-4">Code</th>
                            <th className="py-3 pr-4">Food</th>
                            <th className="py-3 pr-4">Route</th>
                            <th className="py-3 pr-4">Driver</th>
                            <th className="py-3 pr-4">Stage</th>
                            <th className="py-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {deliveries.map((del) => (
                            <tr key={del.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-4 font-mono text-xs font-bold text-[#F26B27]">{del.donation_code}</td>
                              <td className="py-3 pr-4 text-xs text-[#F5F5F0]">{del.food_name} ({del.quantity_kg} kg)</td>
                              <td className="py-3 pr-4 text-xs text-stone-400">{del.donor_organization} → {del.ngo_organization || "Unassigned"}</td>
                              <td className="py-3 pr-4 text-xs text-stone-300">{del.volunteer_name || "Awaiting partner"}</td>
                              <td className="py-3 pr-4"><Badge variant={del.current_status === "Donation Completed" ? "success" : "accent"}>{del.current_status}</Badge></td>
                              <td className="py-3 text-right">
                                <Link to={`/tracking/${del.donation_id}`}><Button size="sm" variant="outline">Inspect</Button></Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {tab === "issues" && (
              <Card>
                <CardHeader>
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Feedback, Reported Problems &amp; Contact Inquiries</h3>
                </CardHeader>
                <CardContent>
                  {issues.length === 0 ? (
                    <EmptyState icon={<CheckCircle2 className="h-6 w-6" />} title="No reported issues" description="User-submitted problems and contact inquiries will appear here for resolution." />
                  ) : (
                    <div className="space-y-4">
                      {issues.map((iss) => (
                        <div key={iss.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant={iss.priority === "critical" || iss.priority === "high" ? "danger" : "warning"}>
                                  {iss.priority}
                                </Badge>
                                <Badge variant="neutral">{iss.issue_type.replace("_", " ")}</Badge>
                                <Badge variant={iss.status === "resolved" ? "success" : iss.status === "open" ? "accent" : "neutral"}>
                                  {iss.status.replace("_", " ")}
                                </Badge>
                                {iss.donation_id && (
                                  <Link to={`/donations/${iss.donation_id}`} className="text-xs font-mono text-[#F26B27] hover:underline">
                                    Donation #{iss.donation_id}
                                  </Link>
                                )}
                              </div>
                              <h4 className="mt-2 font-display text-lg font-semibold text-[#F5F5F0]">{iss.subject}</h4>
                              <p className="text-xs text-stone-400">
                                From <strong className="text-[#F5F5F0]">{iss.reporter_name}</strong> ({iss.reporter_email}) • {formatDateTime(iss.created_at)}
                              </p>
                            </div>
                          </div>
                          <p className="text-sm text-stone-300">{iss.description}</p>
                          <Textarea
                            rows={2}
                            placeholder="Add resolution notes for the reporter..."
                            value={noteDrafts[iss.id] ?? iss.admin_notes ?? ""}
                            onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [iss.id]: e.target.value }))}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={busyId === `issue-${iss.id}`}
                              onClick={() => handleUpdateIssue(iss.id, "in_progress")}
                            >
                              Mark In Progress
                            </Button>
                            <Button
                              size="sm"
                              variant="accent"
                              loading={busyId === `issue-${iss.id}`}
                              onClick={() => handleUpdateIssue(iss.id, "resolved")}
                            >
                              Resolve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={busyId === `issue-${iss.id}`}
                              onClick={() => handleUpdateIssue(iss.id, "dismissed")}
                            >
                              Dismiss
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {tab === "activity" && (
              <Card>
                <CardHeader>
                  <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">Platform Activity & Audit Log</h3>
                </CardHeader>
                <CardContent>
                  {activity.length === 0 ? (
                    <EmptyState icon={<Activity className="h-6 w-6" />} title="No activity logged yet" description="System events and actions are audited here automatically." />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-stone-400">
                            <th className="py-3 pr-4">Timestamp</th>
                            <th className="py-3 pr-4">Actor</th>
                            <th className="py-3 pr-4">Action</th>
                            <th className="py-3 pr-4">Entity</th>
                            <th className="py-3">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {activity.map((entry) => (
                            <tr key={entry.id} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 pr-4 text-xs text-stone-400">{formatDateTime(entry.created_at)}</td>
                              <td className="py-2.5 pr-4 text-xs text-stone-300">{entry.actor_email || "anonymous"} ({entry.actor_role || "public"})</td>
                              <td className="py-2.5 pr-4 font-mono text-xs text-[#F26B27]">{entry.action}</td>
                              <td className="py-2.5 pr-4 text-xs text-stone-400">{entry.entity_type} #{entry.entity_id ?? "—"}</td>
                              <td className="py-2.5 font-mono text-[11px] text-stone-500">{JSON.stringify(entry.details)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
};
