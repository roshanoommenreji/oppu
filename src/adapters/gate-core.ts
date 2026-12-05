// The gate's request handling, with storage behind an interface so it can be tested without Forge.
// Every failure path answers pass:false: the merge waits unless a live signature exists.
//
// Pre-merge checks (trigger on-code-pushed, or none) only read. The on-merge check uses the
// signature up with one atomic compare-and-set (SignatureStore.consume): the token is marked used
// only if nobody marked it first. Two on-merge checks that both read the token as live cannot both
// pass: the loser's consume returns false and its merge waits. Any store error also means wait.
import { mergeSubjectHash, type MergeSubject } from '../core/hash';
import { mergeDecision } from '../core/gate';
import { consumeToken } from '../core/token';
import type { TokenRecord } from '../core/types';

export interface SignatureStore {
  load(key: string): Promise<TokenRecord[]>;
  // Atomically: mark token `tokenId` used, only if it is still unused, and write `records` under
  // `key`. Resolves false if another call used it first. Throws on any other store failure.
  consume(key: string, records: TokenRecord[], tokenId: string, usedAt: number): Promise<boolean>;
}

export interface GateRequest extends MergeSubject { trigger: string | null }
export interface GateAnswer { pass: boolean; reason: string }

// One storage key per signed subject: `sig:<sha256 of commit + repository + PR>`.
export function signatureKey(s: MergeSubject): string {
  return `sig:${mergeSubjectHash(s)}`;
}

export function parseRequest(body: string | undefined): GateRequest | null {
  if (typeof body !== 'string') return null;
  let v: unknown;
  try { v = JSON.parse(body); } catch { return null; }
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const { headCommit, repository, pullRequestId, trigger } = o;
  if (typeof headCommit !== 'string' || !/^[0-9a-f]{40}$/i.test(headCommit.trim())) return null;
  if (typeof repository !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(repository)) return null;
  if (typeof pullRequestId !== 'number' || !Number.isInteger(pullRequestId) || pullRequestId < 1) return null;
  return { headCommit: headCommit.trim(), repository, pullRequestId, trigger: typeof trigger === 'string' ? trigger : null };
}

export function isTokenRecord(x: unknown): x is TokenRecord {
  if (typeof x !== 'object' || x === null) return false;
  const t = x as Record<string, unknown>;
  return typeof t.id === 'string' && typeof t.subjectHash === 'string' && typeof t.expiresAt === 'number'
    && (t.usedAt === null || typeof t.usedAt === 'number');
}

export async function decide(body: string | undefined, store: SignatureStore, now: number): Promise<GateAnswer> {
  const req = parseRequest(body);
  if (!req) return { pass: false, reason: 'Oppu: bad request to the gate, so the merge waits' };
  const key = signatureKey(req);
  let tokens: TokenRecord[];
  try {
    const raw: unknown = await store.load(key);
    tokens = Array.isArray(raw) ? raw.filter(isTokenRecord) : [];
  } catch {
    return { pass: false, reason: 'Oppu: signature store unavailable, so the merge waits' };
  }
  const d = mergeDecision({ ...req, tokens, now });
  if (!d.pass) return { pass: false, reason: d.message };
  if (req.trigger !== 'on-merge') return { pass: true, reason: 'signed' };

  const used = consumeToken(tokens.find(t => t.id === d.tokenId)!, mergeSubjectHash(req), now);
  if (!used.ok) return { pass: false, reason: `Oppu: signature ${used.reason}, so the merge waits` };
  let won: boolean;
  try {
    won = await store.consume(key, tokens.map(t => (t.id === used.token.id ? used.token : t)), used.token.id, now);
  } catch (e) {
    console.error('oppu gate consume failed:', e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    return { pass: false, reason: 'Oppu: could not record the signature as used, so the merge waits' };
  }
  if (!won) return { pass: false, reason: 'Oppu: signature already used by another merge, so the merge waits' };
  return { pass: true, reason: 'signed' };
}
