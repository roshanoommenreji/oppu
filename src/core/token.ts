import { randomUUID } from 'node:crypto';
import type { TokenRecord } from './types';

export function issueToken(o: { subjectHash: string; now: number; ttlMs: number; id?: string }): TokenRecord {
  return { id: o.id ?? randomUUID(), subjectHash: o.subjectHash, expiresAt: o.now + o.ttlMs, usedAt: null };
}

export type ConsumeResult = { ok: true; token: TokenRecord } | { ok: false; reason: 'hash-mismatch' | 'expired' | 'used' };

export function isLive(t: TokenRecord, now: number): boolean {
  return t.usedAt === null && now < t.expiresAt;
}

export function consumeToken(t: TokenRecord, subjectHash: string, now: number): ConsumeResult {
  if (t.subjectHash !== subjectHash) return { ok: false, reason: 'hash-mismatch' };
  if (t.usedAt !== null) return { ok: false, reason: 'used' };
  if (now >= t.expiresAt) return { ok: false, reason: 'expired' };
  return { ok: true, token: { ...t, usedAt: now } };
}
