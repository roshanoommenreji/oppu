import { mergeSubjectHash, type MergeSubject } from './hash';
import { isLive } from './token';
import type { TokenRecord } from './types';

export type GateResult = { pass: true; tokenId: string } | { pass: false; message: string };

export function mergeDecision(o: MergeSubject & { tokens: TokenRecord[]; now: number }): GateResult {
  const h = mergeSubjectHash(o);
  const t = o.tokens.find(x => x.subjectHash === h && isLive(x, o.now));
  if (t) return { pass: true, tokenId: t.id };
  const short = o.headCommit.trim().toLowerCase().slice(0, 12);
  return {
    pass: false,
    message: `Oppu: commit ${short} has no valid signature for ${o.repository} PR #${o.pullRequestId}. Request sign-off for this exact commit.`,
  };
}
