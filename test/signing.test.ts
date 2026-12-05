import { describe, it, expect } from 'vitest';
import { decideSignature } from '../src/core/signing';

const human = (id: string) => ({ accountId: id, isAgent: false });
const base = { accountableId: 'fde', directorId: 'fde' };

describe('decideSignature', () => {
  it('refuses agents at any tier', () => {
    expect(decideSignature({ ...base, tier: 1, prior: [] }, { accountId: 'bot', isAgent: true }))
      .toEqual({ ok: false, reason: 'agents-cannot-sign' });
  });
  it('refuses humans at tier 0', () => {
    expect(decideSignature({ ...base, tier: 0, prior: [] }, human('fde')).ok).toBe(false);
  });
  it('tier 1: the accountable human completes it', () => {
    expect(decideSignature({ ...base, tier: 1, prior: [] }, human('fde'))).toEqual({ ok: true, complete: true });
  });
  it('tier 1: anyone else is refused', () => {
    expect(decideSignature({ ...base, tier: 1, prior: [] }, human('other'))).toEqual({ ok: false, reason: 'not-accountable' });
  });
  it('tier 2: the same person cannot sign twice', () => {
    expect(decideSignature({ ...base, tier: 2, prior: ['fde'] }, human('fde'))).toEqual({ ok: false, reason: 'already-signed' });
  });
  it('tier 2: accountable then a second human completes it', () => {
    expect(decideSignature({ ...base, tier: 2, prior: [] }, human('fde'))).toEqual({ ok: true, complete: false });
    expect(decideSignature({ ...base, tier: 2, prior: ['fde'] }, human('lead'))).toEqual({ ok: true, complete: true });
  });
  it('tier 2: the director cannot be the second signer when not accountable', () => {
    const req = { accountableId: 'owner', directorId: 'fde', tier: 2 as const, prior: ['owner'] };
    expect(decideSignature(req, human('fde'))).toEqual({ ok: false, reason: 'director-cannot-second' });
  });
  it('tier 2: two non-accountable humans never complete it', () => {
    const req = { accountableId: 'owner', directorId: 'fde', tier: 2 as const, prior: ['x'] };
    expect(decideSignature(req, human('y'))).toEqual({ ok: false, reason: 'needs-accountable' });
  });
});
