import type { Passport } from './types';

export type PassportCheck =
  | { ok: true; passport: Passport }
  | { ok: false; reason: 'unregistered' | 'expired' | 'revoked'; message: string };

const HOW = 'Ask its owner to register it under Jira → Apps → Oppu → Agent passports.';

export function checkPassport(all: Passport[], who: { agentName: string; connectedBy: string }, now: number): PassportCheck {
  const name = who.agentName.trim().toLowerCase();
  const p = all.find(x => x.agentName.toLowerCase() === name && x.connectedBy === who.connectedBy);
  if (!p) return { ok: false, reason: 'unregistered', message: `Agent "${who.agentName}" has no passport. ${HOW}` };
  if (p.revoked) return { ok: false, reason: 'revoked', message: `Agent "${p.agentName}"'s passport was revoked. ${HOW}` };
  if (now >= p.expiresAt) return { ok: false, reason: 'expired', message: `Agent "${p.agentName}"'s passport expired. ${HOW}` };
  return { ok: true, passport: p };
}
