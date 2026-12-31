import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/EmptyState";
import { useAuth, useRealtimeEvents } from "@/context/AuthContext";
import { extractErrorMessage, formatDateTime } from "@/lib/utils";
import { notificationsApi } from "@/services/api";
import type { NotificationItem } from "@/types";

export const NotificationsPage: React.FC = () => {
  const { refreshUnreadCount } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErrMsg("");
    try {
      const res = await notificationsApi.list();
      setItems(res.items);
      await refreshUnreadCount();
    } catch (err) {
      setErrMsg(extractErrorMessage(err, "Failed to load notifications."));
    } finally {
      setLoading(false);
    }
  }, [refreshUnreadCount]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeEvents(["notification_created"], load);

  const handleMarkRead = async (id: number) => {
    await notificationsApi.markRead(id);
    await load();
  };

  const handleMarkAll = async () => {
    await notificationsApi.markAllRead();
    await load();
  };

  return (
    <AppLayout title="Notifications">
      <Card className="mx-auto max-w-4xl">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#F5F5F0]">Activity Alerts</h2>
            <p className="text-xs text-stone-400">
              Real-time updates for AI matches, NGO requests, and delivery milestones.
            </p>
          </div>
          {items.some((i) => !i.is_read) && (
            <Button variant="secondary" size="sm" onClick={handleMarkAll}>
              <CheckCheck className="h-4 w-4 text-[#F26B27]" /> Mark All Read
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {errMsg && (
            <div className="mb-4 rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-sm text-red-300">
              {errMsg}
            </div>
          )}
          {loading ? (
            <Skeleton className="h-56" />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-6 w-6" />}
              title="You're all caught up"
              description="Notifications about food matches, incoming requests, and pickup tracking will appear here."
            />
          ) : (
            <div className="space-y-3">
              {items.map((n) => (
                <div
                  key={n.id}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${
                    n.is_read
                      ? "border-white/10 bg-white/[0.02]"
                      : "border-[#F26B27]/40 bg-[#F26B27]/10"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-[#F5F5F0]">{n.title}</h3>
                      {!n.is_read && <Badge variant="accent">Unread</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-stone-400">{n.message}</p>
                    <p className="mt-1 text-[11px] text-stone-500">{formatDateTime(n.created_at)}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {n.link_url && (
                      <Link to={n.link_url}>
                        <Button size="sm" variant="outline">Open</Button>
                      </Link>
                    )}
                    {!n.is_read && (
                      <Button size="sm" variant="ghost" onClick={() => handleMarkRead(n.id)}>
                        Mark Read
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppLayout>
  );
};
