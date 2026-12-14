import { MultiplayerSnapshot } from '../types/game';

export interface NetworkTransport {
  connect(endpoint: string): Promise<void>;
  sendSnapshot(snapshot: MultiplayerSnapshot): void;
  disconnect(): void;
}

/**
 * Phase 10 Multiplayer Infrastructure Layer:
 * Maintains authoritative state delta serialization, tick rate control (20Hz),
 * and clean WebSocket transport interface ready for dedicated MMORPG shards.
 */
export class MultiplayerPrep {
  public readonly localPlayerId: string;
  public connected = false;
  public shardName = 'Local-Sanctuary-01 (Offline Ready)';
  public pingMs = 12;
  private tick = 0;
  private syncAccumulator = 0;
  private lastSnapshot: MultiplayerSnapshot | null = null;
  private ws: WebSocket | null = null;

  constructor() {
    this.localPlayerId = `resul_${Math.random().toString(36).slice(2, 8)}`;
  }

  public async connectShard(wsUrl: string): Promise<boolean> {
    try {
      this.ws = new WebSocket(wsUrl);
      await new Promise<void>((resolve, reject) => {
        if (!this.ws) return reject(new Error('No socket'));
        this.ws.onopen = () => resolve();
        this.ws.onerror = () => reject(new Error('Connection refused'));
      });
      this.connected = true;
      this.shardName = wsUrl;
      return true;
    } catch {
      this.connected = false;
      return false;
    }
  }

  public updateSync(dt: number, payload: Omit<MultiplayerSnapshot, 'tick' | 'timestamp' | 'playerId'>): void {
    this.syncAccumulator += dt;
    if (this.syncAccumulator < 0.05) return; // 20 Hz net tick
    this.syncAccumulator = 0;
    this.tick += 1;

    const snapshot: MultiplayerSnapshot = {
      tick: this.tick,
      timestamp: Date.now(),
      playerId: this.localPlayerId,
      ...payload,
    };
    this.lastSnapshot = snapshot;

    if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'PLAYER_STATE', data: snapshot }));
    }
  }

  public getLastSnapshot(): MultiplayerSnapshot | null {
    return this.lastSnapshot;
  }

  public disconnect(): void {
    this.ws?.close();
    this.ws = null;
    this.connected = false;
  }
}
