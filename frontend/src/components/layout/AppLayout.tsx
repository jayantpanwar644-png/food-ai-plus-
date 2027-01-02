import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  ClipboardList,
  History,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  MessageSquareHeart,
  Package,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Truck,
  UserCircle,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";

export const AppLayout: React.FC<{ children: React.ReactNode; title?: string }> = ({ children, title }) => {
  const { user, unreadCount, realtimeConnected, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isDonor = user?.role === "donor";
  const isDelivery = user?.role === "delivery";
  const isAdmin = user?.role === "admin";
  const navItems = isAdmin
    ? [
        { to: "/admin/dashboard", label: "Admin Console", icon: ShieldCheck },
        { to: "/matches", label: "AI Matches", icon: Sparkles },
        { to: "/tracking", label: "All Deliveries", icon: Truck },
        { to: "/history", label: "Platform History", icon: History },
        { to: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount },
        { to: "/profile", label: "Profile", icon: UserCircle },
      ]
    : isDonor
    ? [
        { to: "/donor/dashboard", label: "Donor Dashboard", icon: LayoutDashboard },
        { to: "/donate", label: "Donate Food", icon: PlusCircle },
        { to: "/matches", label: "AI Matches", icon: Sparkles },
        { to: "/tracking", label: "Live Tracking", icon: Truck },
        { to: "/history", label: "Donation History", icon: History },
        { to: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount },
        { to: "/feedback", label: "Feedback", icon: MessageSquareHeart },
        { to: "/profile", label: "Profile", icon: UserCircle },
      ]
    : isDelivery
    ? [
        { to: "/delivery/dashboard", label: "Delivery Dashboard", icon: LayoutDashboard },
        { to: "/tracking", label: "Pickup & Delivery", icon: Truck },
        { to: "/history", label: "Delivery History", icon: History },
        { to: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount },
        { to: "/feedback", label: "Feedback", icon: MessageSquareHeart },
        { to: "/profile", label: "Profile", icon: UserCircle },
      ]
    : [
        { to: "/ngo/dashboard", label: "NGO Dashboard", icon: LayoutDashboard },
        { to: "/ngo/receive", label: "Receive Food", icon: Package },
        { to: "/ngo/requirements", label: "Food Requirements", icon: ClipboardList },
        { to: "/matches", label: "AI Matches", icon: Sparkles },
        { to: "/tracking", label: "Pickup Tracking", icon: Truck },
        { to: "/history", label: "Donation History", icon: History },
        { to: "/notifications", label: "Notifications", icon: Bell, badge: unreadCount },
        { to: "/feedback", label: "Feedback", icon: MessageSquareHeart },
        { to: "/profile", label: "Profile", icon: UserCircle },
      ];

  const orgName = isAdmin
    ? "FoodBridge Operations"
    : isDonor
    ? user?.donor_profile?.organization_name
    : isDelivery
    ? `${user?.delivery_profile?.vehicle_type || "Delivery"} (${user?.delivery_profile?.vehicle_number || user?.full_name})`
    : user?.ngo_profile?.organization_name;

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between border-r border-white/10 bg-[#0B0D0B] px-4 py-6 text-[#F5F5F0]">
      <div>
        <Link to="/" className="mb-8 flex items-center gap-2.5 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#F26B27] to-[#C84B12] text-white shadow-[0_0_20px_rgba(242,107,39,0.4)]">
            <Leaf className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-bold">
            FoodBridge <span className="text-[#F26B27]">AI</span>
          </span>
        </Link>

        <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F26B27]">
            {isAdmin ? "Platform Administrator" : isDonor ? "Food Donor Account" : isDelivery ? "Delivery Partner Account" : "NGO Receiver Account"}
          </p>
          <p className="mt-1 truncate text-sm font-semibold text-[#F5F5F0]">{orgName || user?.full_name}</p>
          <p className="truncate text-xs text-stone-400">{user?.email}</p>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              location.pathname === item.to ||
              (item.to === "/tracking" && location.pathname.startsWith("/tracking/"));
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all",
                  active
                    ? "border border-[#F26B27]/40 bg-[#F26B27]/15 text-[#F5F5F0] shadow-[0_0_20px_rgba(242,107,39,0.12)]"
                    : "border border-transparent text-stone-400 hover:bg-white/[0.04] hover:text-[#F5F5F0]"
                )}
              >
                <span className="flex items-center gap-3">
                  <Icon className={cn("h-4 w-4", active ? "text-[#F26B27]" : "text-stone-500")} />
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="rounded-full bg-[#F26B27] px-2 py-0.5 text-[11px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <button
        type="button"
        onClick={handleLogout}
        className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2.5 text-sm font-medium text-stone-400 transition-colors hover:border-red-500/30 hover:bg-red-950/30 hover:text-red-300"
      >
        <LogOut className="h-4 w-4" />
        Sign Out
      </button>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#080908] text-[#F5F5F0]">
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-72 max-w-full">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-stone-300 hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-white/10 bg-[#080908]/85 px-4 backdrop-blur-xl sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-stone-300 hover:bg-white/10 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-xl font-semibold text-[#F5F5F0]">{title || "Workspace"}</h1>
          </div>

          <div className="flex items-center gap-3">
            <span
              title={realtimeConnected ? "Connected to real-time WebSocket stream" : "Reconnecting to live server..."}
              className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-stone-300 sm:inline-flex"
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  realtimeConnected ? "animate-pulse bg-emerald-400" : "bg-amber-400"
                )}
              />
              {realtimeConnected ? "Live" : "Syncing"}
            </span>
            <Link
              to="/notifications"
              className="relative rounded-full border border-white/15 bg-white/[0.04] p-2.5 text-stone-300 transition-colors hover:border-[#F26B27]/50 hover:text-white"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F26B27] px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
            <Link
              to={isAdmin ? "/admin/dashboard" : isDonor ? "/donate" : isDelivery ? "/tracking" : "/ngo/requirements"}
              className="hidden rounded-full bg-gradient-to-r from-[#F26B27] to-[#D95516] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(242,107,39,0.35)] transition-all hover:brightness-110 sm:inline-flex"
            >
              {isAdmin ? "Admin Console" : isDonor ? "+ Donate Surplus" : isDelivery ? "View Jobs" : "+ Post Requirement"}
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
};
