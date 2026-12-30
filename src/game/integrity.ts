import { LEVEL_CONFIGS } from './levels';
import { DifficultyMode, PlayTestRecord, RoundRank } from './types';

export interface SectorBest {
  score: number;
  rank: RoundRank;
  timeSec: number;
}

interface SignedEnvelope<T> {
  v: 1;
  data: T;
  sig: string;
}

const VALID_LEVEL_IDS = new Set(LEVEL_CONFIGS.map((c) => c.id));
const VALID_RANKS = new Set<RoundRank>(['S', 'A', 'B', 'C']);
const VALID_DIFFICULTIES = new Set<DifficultyMode>(['easy', 'medium', 'hard', 'dangerous']);

// Salted dual-lane 64-bit integrity digest (tamper detection for client storage)
const INTEGRITY_SALT = 'SG_2026_ANTI_TAMPER_9F3A7C';

function computeDigest(payload: string): string {
  const input = `${INTEGRITY_SALT}|${payload}|${payload.length}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h1 >>> 5) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
    h2 = (h2 ^ (h2 >>> 13)) >>> 0;
  }

  h1 ^= h2 >>> 7;
  h1 = Math.imul(h1, 0xc2b2ae35) >>> 0;
  h2 = (h2 ^ (h1 >>> 11)) >>> 0;

  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function signData<T>(data: T): string {
  const serialized = JSON.stringify(data);
  const envelope: SignedEnvelope<T> = {
    v: 1,
    data,
    sig: computeDigest(serialized),
  };
  return JSON.stringify(envelope);
}

export function verifySignedData<T>(
  raw: string | null,
  validate: (candidate: unknown) => candidate is T
): { value: T | null; tampered: boolean } {
  if (!raw) return { value: null, tampered: false };
  try {
    const parsed = JSON.parse(raw) as Partial<SignedEnvelope<unknown>>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.v !== 1 ||
      typeof parsed.sig !== 'string' ||
      parsed.data === undefined
    ) {
      return { value: null, tampered: true };
    }

    const expectedSig = computeDigest(JSON.stringify(parsed.data));
    if (parsed.sig !== expectedSig) {
      return { value: null, tampered: true };
    }

    if (!validate(parsed.data)) {
      return { value: null, tampered: true };
    }

    return { value: parsed.data, tampered: false };
  } catch {
    return { value: null, tampered: true };
  }
}

export function isValidPlayTestRecord(rec: unknown): rec is PlayTestRecord {
  if (!rec || typeof rec !== 'object') return false;
  const r = rec as PlayTestRecord;
  if (typeof r.id !== 'string' || typeof r.testerName !== 'string') return false;
  if (!VALID_LEVEL_IDS.has(r.levelId)) return false;
  if (r.mode !== 'smart' && r.mode !== 'simple') return false;
  if (r.difficulty !== undefined && !VALID_DIFFICULTIES.has(r.difficulty)) return false;
  if (r.result !== 'ESCAPED' && r.result !== 'CAUGHT') return false;
  if (typeof r.durationSec !== 'number' || !Number.isFinite(r.durationSec) || r.durationSec < 0.2 || r.durationSec > 3600) {
    return false;
  }
  if (r.score !== undefined) {
    if (typeof r.score !== 'number' || !Number.isFinite(r.score) || r.score < 0 || r.score > 3600) {
      return false;
    }
  }
  if (r.rank !== undefined && !VALID_RANKS.has(r.rank)) return false;
  if (
    !r.actualEndCell ||
    typeof r.actualEndCell.x !== 'number' ||
    typeof r.actualEndCell.y !== 'number' ||
    r.actualEndCell.x < 0 ||
    r.actualEndCell.x >= 24 ||
    r.actualEndCell.y < 0 ||
    r.actualEndCell.y >= 16
  ) {
    return false;
  }
  return true;
}

export function isValidPlayTestArray(data: unknown): data is PlayTestRecord[] {
  return Array.isArray(data) && data.every(isValidPlayTestRecord);
}

export function isValidSectorBestMap(data: unknown): data is Record<string, SectorBest> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (!VALID_LEVEL_IDS.has(k)) return false;
    if (!v || typeof v !== 'object') return false;
    const b = v as SectorBest;
    if (typeof b.score !== 'number' || !Number.isFinite(b.score) || b.score < 0 || b.score > 3600) {
      return false;
    }
    if (!VALID_RANKS.has(b.rank)) return false;
    if (typeof b.timeSec !== 'number' || !Number.isFinite(b.timeSec) || b.timeSec < 0.5) {
      return false;
    }
  }
  return true;
}

export interface OwnerLockState {
  ownerName: string;
  pinHash: string | null;
  isLocked: boolean;
  blockNewLogsWhenLocked: boolean;
}

export function hashOwnerPin(pin: string): string {
  return computeDigest(`PIN::${pin.trim()}`);
}

export function isValidOwnerLockState(data: unknown): data is OwnerLockState {
  if (!data || typeof data !== 'object') return false;
  const d = data as OwnerLockState;
  if (typeof d.ownerName !== 'string' || d.ownerName.length === 0 || d.ownerName.length > 40) {
    return false;
  }
  if (d.pinHash !== null && typeof d.pinHash !== 'string') return false;
  if (typeof d.isLocked !== 'boolean') return false;
  if (typeof d.blockNewLogsWhenLocked !== 'boolean') return false;
  return true;
}

export function sanitizeTesterName(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 24);
  return cleaned;
}

/**
 * Prevents OWASP CSV Formula Injection when opening exported play-test logs in Excel / Google Sheets.
 */
export function escapeCsvCell(value: string): string {
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}
