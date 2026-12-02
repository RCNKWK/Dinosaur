import { PING_INTERVAL_MS } from '../../shared/constants.js';
import type { ClientMsg, ServerMsg } from '../../shared/protocol.js';

const SESSION_KEY = 'dino_resume_session';

export class NetClient {
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private backoffMs = 500;
  private intentionalClose = false;

  onMessage: (msg: ServerMsg) => void = () => {};
  onPing: (ms: number) => void = () => {};
  onStatus: (connected: boolean) => void = () => {};

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  connect(): void {
    this.intentionalClose = false;
    if (location.protocol === 'file:' || !location.host) {
      this.onStatus(false);
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws`;

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.backoffMs = 500;
      this.onStatus(true);
      this.startPing();

      const saved = this.loadResume();
      if (saved) {
        this.send({ t: 'resume', code: saved.code, token: saved.token });
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ServerMsg;
        if (msg.t === 'pong') {
          this.onPing(Math.max(1, Date.now() - msg.c));
          return;
        }
        if (msg.t === 'welcome') {
          this.saveResume(msg.code, msg.token);
        } else if (msg.t === 'kicked' || (msg.t === 'error' && (msg.msg === 'Room not found' || msg.msg === 'Session expired'))) {
          this.clearResume();
        }
        this.onMessage(msg);
      } catch {
        // Ignore malformed server frame
      }
    };

    ws.onclose = () => {
      this.stopPing();
      this.ws = null;
      this.onStatus(false);

      if (!this.intentionalClose) {
        const delay = this.backoffMs;
        this.backoffMs = Math.min(4000, this.backoffMs * 2);
        this.reconnectTimer = setTimeout(() => this.connect(), delay);
      }
    };
  }

  send(msg: ClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.stopPing();
    this.clearResume();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  saveResume(code: string, token: string): void {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code, token }));
    } catch {
      // ignore
    }
  }

  loadResume(): { code: string; token: string } | null {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { code?: string; token?: string };
      if (parsed.code && parsed.token) return { code: parsed.code, token: parsed.token };
    } catch {
      // ignore
    }
    return null;
  }

  clearResume(): void {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      this.send({ t: 'ping', c: Date.now() });
    }, PING_INTERVAL_MS);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
