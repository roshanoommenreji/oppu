// The gate's request handling, with storage behind an interface so it can be tested without Forge.
// Every failure path answers pass:false: the merge waits unless a live signature exists.
import { subjectHash } from '../core/hash';
import { mergeDecision } from '../core/gate';
import type { TokenRecord } from '../core/types';

export interface SignatureStore {
  load(key: string): Promise<TokenRecord[]>;
}

export interface GateRequest { headCommit: string; repository: string; pullRequestId: number }
export interface GateAnswer { pass: boolean; reason: string }

// One storage key per signed commit: `sig:<sha256 of the commit subject>`.
export function signatureKey(headCommit: string): string {
  return `sig:${subjectHash('commit', headCommit)}`;
}

export function parseRequest(body: string | undefined): GateRequest | null {
  if (typeof body !== 'string') return null;
  let v: unknown;
  try { v = JSON.parse(body); } catch { return null; }
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const { headCommit, repository, pullRequestId } = o;
  if (typeof headCommit !== 'string' || !/^[0-9a-f]{40}$/i.test(headCommit.trim())) return null;
  if (typeof repository !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(repository)) return null;
  if (typeof pullRequestId !== 'number' || !Number.isInteger(pullRequestId) || pullRequestId < 1) return null;
  return { headCommit: headCommit.trim(), repository, pullRequestId };
}

function isTokenRecord(x: unknown): x is TokenRecord {
  if (typeof x !== 'object' || x === null) return false;
  const t = x as Record<string, unknown>;
  return typeof t.id === 'string' && typeof t.subjectHash === 'string' && typeof t.expiresAt === 'number'
    && (t.usedAt === null || typeof t.usedAt === 'number');
}

export async function decide(body: string | undefined, store: SignatureStore, now: number): Promise<GateAnswer> {
  const req = parseRequest(body);
  if (!req) return { pass: false, reason: 'Oppu: bad request to the gate, so the merge waits' };
  let tokens: TokenRecord[];
  try {
    const raw: unknown = await store.load(signatureKey(req.headCommit));
    tokens = Array.isArray(raw) ? raw.filter(isTokenRecord) : [];
  } catch {
    return { pass: false, reason: 'Oppu: signature store unavailable, so the merge waits' };
  }
  const d = mergeDecision({ headCommit: req.headCommit, tokens, now });
  return d.pass ? { pass: true, reason: 'signed' } : { pass: false, reason: d.message };
}
