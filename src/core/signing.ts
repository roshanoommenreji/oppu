import type { Signer, Tier } from './types';

export interface SignRequest { tier: Tier; accountableId: string; directorId: string; prior: string[] }
export type SignDecision =
  | { ok: true; complete: boolean }
  | { ok: false; reason: 'agents-cannot-sign' | 'tier-0-auto' | 'not-accountable' | 'already-signed' | 'director-cannot-second' | 'needs-accountable' };

export function decideSignature(req: SignRequest, signer: Signer): SignDecision {
  if (signer.isAgent) return { ok: false, reason: 'agents-cannot-sign' };
  if (req.tier === 0) return { ok: false, reason: 'tier-0-auto' };
  const id = signer.accountId;
  if (req.prior.includes(id)) return { ok: false, reason: 'already-signed' };
  if (req.tier === 1) return id === req.accountableId ? { ok: true, complete: true } : { ok: false, reason: 'not-accountable' };
  // tier 2
  if (id !== req.accountableId && id === req.directorId) return { ok: false, reason: 'director-cannot-second' };
  const after = [...req.prior, id];
  const hasAccountable = after.includes(req.accountableId);
  if (after.length >= 2 && !hasAccountable) return { ok: false, reason: 'needs-accountable' };
  return { ok: true, complete: after.length >= 2 && hasAccountable };
}
