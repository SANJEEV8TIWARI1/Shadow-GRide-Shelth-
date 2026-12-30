import { Cell, RadioMessage } from './types';

export interface ActiveRadioVisual {
  id: string;
  fromCell: Cell;
  toCells: Cell[];
  clueType: 'sighting' | 'sound';
  createdAt: number;
  durationMs: number;
}

/**
 * Radio System (Section 4.1, 5.3)
 * Distributes observation clues between guards without ever leaking
 * live un-observed player coordinates.
 */
export class RadioSystem {
  private messages: RadioMessage[] = [];
  private lastBroadcastByGuard = new Map<string, number>();
  private visualPulses: ActiveRadioVisual[] = [];
  public totalBroadcasts = 0;

  reset(): void {
    this.messages = [];
    this.lastBroadcastByGuard.clear();
    this.visualPulses = [];
    this.totalBroadcasts = 0;
  }

  broadcast(
    senderId: string,
    senderCell: Cell,
    observedCell: Cell,
    clueType: 'sighting' | 'sound',
    confidence: number,
    nowMs: number,
    receiverCells: Cell[]
  ): RadioMessage | null {
    const lastTime = this.lastBroadcastByGuard.get(senderId) ?? -Infinity;
    const cooldown = clueType === 'sighting' ? 950 : 1400;
    if (nowMs - lastTime < cooldown) {
      return null;
    }

    this.lastBroadcastByGuard.set(senderId, nowMs);
    this.totalBroadcasts++;

    const msg: RadioMessage = Object.freeze({
      id: `radio-${nowMs}-${senderId}-${this.totalBroadcasts}`,
      senderId,
      observedCell: Object.freeze({ ...observedCell }),
      clueType,
      confidence,
      timestamp: nowMs,
    });

    this.messages.push(msg);
    if (this.messages.length > 24) {
      this.messages.shift();
    }

    this.visualPulses.push({
      id: msg.id,
      fromCell: { ...senderCell },
      toCells: receiverCells.map((c) => ({ ...c })),
      clueType,
      createdAt: nowMs,
      durationMs: 1100,
    });

    return msg;
  }

  getInboxForGuard(guardId: string, nowMs: number): RadioMessage[] {
    // Only return fresh radio clues from OTHER guards within the last 3.5 seconds
    return this.messages.filter(
      (m) => m.senderId !== guardId && nowMs - m.timestamp <= 3500
    );
  }

  getRecentMessages(nowMs: number, maxAgeMs = 8000): RadioMessage[] {
    return this.messages.filter((m) => nowMs - m.timestamp <= maxAgeMs);
  }

  getActiveVisualPulses(nowMs: number): ActiveRadioVisual[] {
    this.visualPulses = this.visualPulses.filter(
      (p) => nowMs - p.createdAt <= p.durationMs
    );
    return this.visualPulses;
  }
}
