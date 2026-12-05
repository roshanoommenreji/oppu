import type { Policy, Context, Tier } from './types';

export interface TierResult { tier: Tier; reasons: string[] }

export function computeTier(policy: Policy, ctx: Context): TierResult {
  let t: number = policy.baseTier[ctx.step];
  const reasons = [`${ctx.step} is tier ${t} by policy`];
  if (policy.prodRaises && ctx.env === 'prod') { t += 1; reasons.push('prod environment (+1)'); }
  if (policy.incidentRaises && ctx.openIncidents > 0) { t += 1; reasons.push(`${ctx.openIncidents} open incident(s) (+1)`); }
  if (ctx.recentRejections >= policy.rejectionThreshold) { t += 1; reasons.push(`agent had ${ctx.recentRejections} recent rejections (+1)`); }
  if (ctx.sensitiveData && t < policy.sensitiveDataTier) { t = policy.sensitiveDataTier; reasons.push(`sensitive data (at least tier ${policy.sensitiveDataTier})`); }
  return { tier: Math.min(t, 2) as Tier, reasons };
}
