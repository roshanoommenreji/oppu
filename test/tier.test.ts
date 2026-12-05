import { describe, it, expect } from 'vitest';
import { computeTier } from '../src/core/tier';
import type { Policy, Context } from '../src/core/types';

const policy: Policy = {
  baseTier: { requirements: 1, design: 0, plan: 0, build: 0, deploy: 1 },
  prodRaises: true, sensitiveDataTier: 2, incidentRaises: true, rejectionThreshold: 3,
};
const ctx = (o: Partial<Context> = {}): Context =>
  ({ step: 'plan', env: 'dev', sensitiveData: false, openIncidents: 0, recentRejections: 0, ...o });

describe('computeTier', () => {
  it('uses the base tier with one reason', () => {
    expect(computeTier(policy, ctx())).toEqual({ tier: 0, reasons: ['plan is tier 0 by policy'] });
  });
  it('prod raises by one', () => {
    const r = computeTier(policy, ctx({ env: 'prod' }));
    expect(r.tier).toBe(1);
    expect(r.reasons).toContain('prod environment (+1)');
  });
  it('sensitive data sets a floor', () => {
    expect(computeTier(policy, ctx({ sensitiveData: true })).tier).toBe(2);
  });
  it('an open incident raises by one', () => {
    expect(computeTier(policy, ctx({ step: 'deploy', openIncidents: 1 })).tier).toBe(2);
  });
  it('recent rejections at threshold raise by one, below do not', () => {
    expect(computeTier(policy, ctx({ recentRejections: 3 })).tier).toBe(1);
    expect(computeTier(policy, ctx({ recentRejections: 2 })).tier).toBe(0);
  });
  it('caps at 2', () => {
    expect(computeTier(policy, ctx({ step: 'deploy', env: 'prod', openIncidents: 2, recentRejections: 9 })).tier).toBe(2);
  });
  it('respects switched-off raises', () => {
    expect(computeTier({ ...policy, prodRaises: false }, ctx({ env: 'prod' })).tier).toBe(0);
  });
});
