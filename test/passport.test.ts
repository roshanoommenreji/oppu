import { describe, it, expect } from 'vitest';
import { checkPassport } from '../src/core/passport';
import type { Passport } from '../src/core/types';

const now = 5_000;
const p: Passport = { agentName: 'claude-code', connectedBy: 'fde', ownerId: 'fde', expiresAt: 10_000, revoked: false };

describe('checkPassport', () => {
  it('accepts a registered, live agent', () => {
    expect(checkPassport([p], { agentName: 'claude-code', connectedBy: 'fde' }, now)).toEqual({ ok: true, passport: p });
  });
  it('refuses an unknown agent and says how to register', () => {
    const r = checkPassport([p], { agentName: 'cursor', connectedBy: 'fde' }, now);
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.reason).toBe('unregistered'); expect(r.message).toMatch(/Agent passports/); }
  });
  it('keys on the connecting human too', () => {
    expect(checkPassport([p], { agentName: 'claude-code', connectedBy: 'other' }, now).ok).toBe(false);
  });
  it('refuses expired and revoked passports', () => {
    expect(checkPassport([p], { agentName: 'claude-code', connectedBy: 'fde' }, 10_000)).toMatchObject({ ok: false, reason: 'expired' });
    expect(checkPassport([{ ...p, revoked: true }], { agentName: 'claude-code', connectedBy: 'fde' }, now)).toMatchObject({ ok: false, reason: 'revoked' });
  });
  it('matches agent names case-insensitively', () => {
    expect(checkPassport([p], { agentName: 'Claude-Code', connectedBy: 'fde' }, now).ok).toBe(true);
  });
});
