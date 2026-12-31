import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { buildWebSocketUrl, type RealtimeEvent } from "@/hooks/useRealtime";
import { authApi, notificationsApi } from "@/services/api";
import type { User } from "@/types";

type RealtimeListener = (ev: RealtimeEvent) => void;

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  unreadCount: number;
  realtimeConnected: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: Record<string, unknown>) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  subscribeRealtime: (listener: RealtimeListener) => () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const listenersRef = useRef<Set<RealtimeListener>>(new Set());

  const subscribeRealtime = useCallback((listener: RealtimeListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    const token = localStorage.getItem("foodbridge_token");
    if (!token) {
      setUnreadCount(0);
      return;
    }
    try {
      const data = await notificationsApi.list();
      setUnreadCount(data.unread_count);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem("foodbridge_token");
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await authApi.me();
      setUser(me);
      await refreshUnreadCount();
    } catch {
      localStorage.removeItem("foodbridge_token");
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [refreshUnreadCount]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  // Real-time authenticated WebSocket stream + graceful 30s fallback sync
  useEffect(() => {
    if (!user) {
      setRealtimeConnected(false);
      return;
    }
    const token = localStorage.getItem("foodbridge_token");
    if (!token) return;

    let closed = false;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;
    let hasConnectedOnce = false;

    const notifyReconnect = () => {
      const synthetic: RealtimeEvent = { event: "realtime_reconnected", data: {} };
      listenersRef.current.forEach((fn) => fn(synthetic));
    };

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(buildWebSocketUrl("/ws", token));
      } catch {
        setRealtimeConnected(false);
        return;
      }

      ws.onopen = () => {
        const reconnected = hasConnectedOnce;
        hasConnectedOnce = true;
        attempt = 0;
        setRealtimeConnected(true);
        if (reconnected) {
          refreshUnreadCount();
          notifyReconnect();
        }
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 25000);
      };

      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data) as RealtimeEvent;
          if (parsed.event === "pong" || parsed.event === "connected") return;
          if (parsed.event === "notification_created") {
            refreshUnreadCount();
          }
          listenersRef.current.forEach((fn) => fn(parsed));
        } catch {
          // ignore malformed payload
        }
      };

      ws.onclose = () => {
        setRealtimeConnected(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closed) {
          const delay = Math.min(15000, 1000 * Math.pow(2, attempt));
          attempt += 1;
          retryTimer = setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        refreshUnreadCount();
        notifyReconnect();
      }
    };

    connect();
    const fallbackTimer = setInterval(refreshUnreadCount, 30000);
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (pingTimer) clearInterval(pingTimer);
      clearInterval(fallbackTimer);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      ws?.close();
    };
  }, [user, refreshUnreadCount]);

  const login = async (email: string, password: string): Promise<User> => {
    const res = await authApi.login({ email, password });
    localStorage.setItem("foodbridge_token", res.access_token);
    setUser(res.user);
    await refreshUnreadCount();
    return res.user;
  };

  const register = async (payload: Record<string, unknown>): Promise<User> => {
    const res = await authApi.register(payload);
    localStorage.setItem("foodbridge_token", res.access_token);
    setUser(res.user);
    await refreshUnreadCount();
    return res.user;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore
    }
    localStorage.removeItem("foodbridge_token");
    setUser(null);
    setUnreadCount(0);
    setRealtimeConnected(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        unreadCount,
        realtimeConnected,
        login,
        register,
        logout,
        refreshUser,
        refreshUnreadCount,
        subscribeRealtime,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/**
 * Subscribe a page/component to real-time server events matching `events` (or all events if omitted).
 * Automatically re-syncs after WebSocket reconnects or tab focus, and falls back to polling
 * when `pollIntervalMs` is provided and the WebSocket is temporarily disconnected.
 */
export function useRealtimeEvents(
  events: string[] | null,
  onMatch: (ev: RealtimeEvent) => void,
  options?: { pollIntervalMs?: number }
): void {
  const { subscribeRealtime, realtimeConnected } = useAuth();
  const onMatchRef = useRef(onMatch);
  onMatchRef.current = onMatch;
  const eventsKey = events ? events.join(",") : "*";
  const pollIntervalMs = options?.pollIntervalMs;

  useEffect(() => {
    const allowed = eventsKey === "*" ? null : new Set(eventsKey.split(","));
    return subscribeRealtime((ev) => {
      if (ev.event === "realtime_reconnected" || !allowed || allowed.has(ev.event)) {
        onMatchRef.current(ev);
      }
    });
  }, [subscribeRealtime, eventsKey]);

  useEffect(() => {
    if (!pollIntervalMs || realtimeConnected) return;
    const timer = setInterval(() => {
      onMatchRef.current({ event: "fallback_poll", data: {} });
    }, pollIntervalMs);
    return () => clearInterval(timer);
  }, [pollIntervalMs, realtimeConnected]);
}
