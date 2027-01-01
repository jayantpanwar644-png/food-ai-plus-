import { useEffect, useRef, useState } from "react";

export interface RealtimeEvent {
  event: string;
  data: Record<string, unknown>;
}

export function buildWebSocketUrl(path: "/ws" | "/ws/public", token?: string | null): string {
  const raw = (import.meta.env.VITE_API_BASE_URL || "").trim().replace(/^['"]|['"]$/g, "").replace(/\/+$/, "");
  const apiBase = !raw
    ? "/api"
    : (raw.startsWith("http://") || raw.startsWith("https://")) && !raw.endsWith("/api")
    ? `${raw}/api`
    : raw;
  let wsBase: string;
  if (apiBase.startsWith("http://")) {
    wsBase = "ws://" + apiBase.slice("http://".length);
  } else if (apiBase.startsWith("https://")) {
    wsBase = "wss://" + apiBase.slice("https://".length);
  } else {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    wsBase = `${protocol}//${window.location.host}${apiBase}`;
  }
  const url = `${wsBase}${path}`;
  return token ? `${url}?token=${encodeURIComponent(token)}` : url;
}

/**
 * Subscribe to the public anonymized WebSocket stream (zero PII).
 * Reconnects automatically with bounded exponential backoff.
 */
export function usePublicRealtime(onEvent: (ev: RealtimeEvent) => void): boolean {
  const [connected, setConnected] = useState(false);
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(buildWebSocketUrl("/ws/public"));
      } catch {
        setConnected(false);
        return;
      }

      ws.onopen = () => {
        attempt = 0;
        setConnected(true);
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 25000);
      };

      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data) as RealtimeEvent;
          if (parsed.event !== "pong" && parsed.event !== "connected") {
            handlerRef.current(parsed);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setConnected(false);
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

    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (pingTimer) clearInterval(pingTimer);
      ws?.close();
    };
  }, []);

  return connected;
}
