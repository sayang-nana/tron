/**
 * WebSocket client for room-based Tron + Snake.io multiplayer.
 */
export class NetworkClient {
  constructor(handlers) {
    this.handlers = handlers;
    this.ws = null;
    this.connected = false;
    this.playerId = null;
    this.room = null;
  }

  connect(room, name, colorIdx) {
    return new Promise((resolve, reject) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      const timeout = setTimeout(() => {
        if (!this.connected) {
          ws.close();
          reject(new Error('Multiplayer server unreachable'));
        }
      }, 4000);

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'join', room, name, colorIdx }));
      };

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }

        if (msg.type === 'welcome') {
          clearTimeout(timeout);
          this.connected = true;
          this.playerId = msg.playerId;
          this.room = msg.room;
          resolve(msg);
          return;
        }

        this.handlers?.onMessage?.(msg);
      };

      ws.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('WebSocket connection failed'));
      };

      ws.onclose = () => {
        this.connected = false;
        this.handlers?.onDisconnect?.();
      };
    });
  }

  send(msg) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }
}
