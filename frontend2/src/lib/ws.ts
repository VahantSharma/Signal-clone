// ═══════════════════════════════════════════════════════════════════════════
// WebSocket Singleton — connects to backend /ws, handles auth handshake,
// dispatches events, and reconnects automatically on disconnect.
//
// Protocol:
//   1. Connect to ws://localhost:8000/ws
//   2. Send { type: "auth", token: JWT } immediately
//   3. Wait for { type: "auth:success" }
//   4. Dispatch all incoming events to registered listeners
//   5. On disconnect: exponential backoff reconnect (1s, 2s, 4s … max 30s)
// ═══════════════════════════════════════════════════════════════════════════

import type { WsServerEvent } from "./types";

const WS_BASE = (process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8000") + "/ws";

type EventHandler = (event: WsServerEvent) => void;
type ConnectHandler = () => void;
type DisconnectHandler = () => void;

class WebSocketClient {
  private ws: WebSocket | null = null;
  private token: string | null = null;
  private reconnectDelay = 1000;
  private maxDelay = 30000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private authenticated = false;

  private eventHandlers = new Set<EventHandler>();
  private connectHandlers = new Set<ConnectHandler>();
  private disconnectHandlers = new Set<DisconnectHandler>();

  // ── Public API ──────────────────────────────────────────────────────────

  connect(token: string): void {
    this.token = token;
    this.destroyed = false;
    this.reconnectDelay = 1000;
    this._connect();
  }

  disconnect(): void {
    this.destroyed = true;
    this.token = null;
    this.authenticated = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.onclose = null; // prevent reconnect
      this.ws.close();
      this.ws = null;
    }
  }

  send(event: object): void {
    if (this.ws?.readyState === WebSocket.OPEN && this.authenticated) {
      this.ws.send(JSON.stringify(event));
    }
  }

  get isConnected(): boolean {
    return this.authenticated && this.ws?.readyState === WebSocket.OPEN;
  }

  onEvent(handler: EventHandler): () => void {
    this.eventHandlers.add(handler);
    return () => this.eventHandlers.delete(handler);
  }

  onConnect(handler: ConnectHandler): () => void {
    this.connectHandlers.add(handler);
    return () => this.connectHandlers.delete(handler);
  }

  onDisconnect(handler: DisconnectHandler): () => void {
    this.disconnectHandlers.add(handler);
    return () => this.disconnectHandlers.delete(handler);
  }

  // ── Internal ────────────────────────────────────────────────────────────

  private _connect(): void {
    if (this.destroyed || !this.token) return;

    try {
      this.ws = new WebSocket(WS_BASE);
    } catch {
      this._scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.reconnectDelay = 1000; // reset on success
      // Auth handshake — first message MUST be auth
      this.ws!.send(JSON.stringify({ type: "auth", token: this.token }));
    };

    this.ws.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data) as WsServerEvent;

        if (data.type === "auth:success") {
          this.authenticated = true;
          this.connectHandlers.forEach(h => h());
          return;
        }

        if (data.type === "auth:failed") {
          console.error("[WS] Auth failed:", data.reason);
          this.disconnect();
          return;
        }

        // Dispatch to all handlers
        this.eventHandlers.forEach(h => h(data));
      } catch {/* ignore malformed JSON */}
    };

    this.ws.onclose = () => {
      this.authenticated = false;
      this.disconnectHandlers.forEach(h => h());
      this._scheduleReconnect();
    };

    this.ws.onerror = () => {
      // onerror is always followed by onclose, so we handle reconnect there
    };
  }

  private _scheduleReconnect(): void {
    if (this.destroyed || !this.token) return;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, this.maxDelay);
      this._connect();
    }, this.reconnectDelay);
  }
}

// Singleton — one WebSocket connection for the whole app
export const wsClient = new WebSocketClient();
