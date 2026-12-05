import { describe, it, expect } from 'vitest';
import { issueToken, consumeToken } from '../src/core/token';

const t0 = 1_000_000;
const tok = () => issueToken({ subjectHash: 'h1', now: t0, ttlMs: 60_000, id: 'tok-1' });

describe('tokens', () => {
  it('issues an unused token with an expiry', () => {
    expect(tok()).toEqual({ id: 'tok-1', subjectHash: 'h1', expiresAt: t0 + 60_000, usedAt: null });
  });
  it('consumes once for the matching hash', () => {
    const r = consumeToken(tok(), 'h1', t0 + 1);
    expect(r).toEqual({ ok: true, token: { id: 'tok-1', subjectHash: 'h1', expiresAt: t0 + 60_000, usedAt: t0 + 1 } });
    if (r.ok) expect(consumeToken(r.token, 'h1', t0 + 2)).toEqual({ ok: false, reason: 'used' });
  });
  it('refuses another hash', () => {
    expect(consumeToken(tok(), 'h2', t0 + 1)).toEqual({ ok: false, reason: 'hash-mismatch' });
  });
  it('refuses at and after expiry', () => {
    expect(consumeToken(tok(), 'h1', t0 + 60_000)).toEqual({ ok: false, reason: 'expired' });
  });
  it('does not mutate the input token', () => {
    const t = tok(); consumeToken(t, 'h1', t0 + 1);
    expect(t.usedAt).toBeNull();
  });
});
