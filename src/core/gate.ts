import { subjectHash } from './hash';
import { isLive } from './token';
import type { TokenRecord } from './types';

export type GateResult = { pass: true; tokenId: string } | { pass: false; message: string };

export function mergeDecision(o: { headCommit: string; tokens: TokenRecord[]; now: number }): GateResult {
  const h = subjectHash('commit', o.headCommit);
  const t = o.tokens.find(x => x.subjectHash === h && isLive(x, o.now));
  if (t) return { pass: true, tokenId: t.id };
  const short = o.headCommit.trim().toLowerCase().slice(0, 12);
  return { pass: false, message: `Oppu: commit ${short} has no valid signature. Request sign-off for this exact commit.` };
}
