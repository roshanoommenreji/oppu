import { describe, it, expect } from 'vitest';
import { decide, signatureKey, type SignatureStore } from '../src/adapters/gate-core';
import { issueToken } from '../src/core/token';
import { subjectHash } from '../src/core/hash';
import type { TokenRecord } from '../src/core/types';

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const now = 5_000;

function store(records: Record<string, TokenRecord[]>): SignatureStore {
  return { load: async key => records[key] ?? [] };
}
const body = (o: Record<string, unknown> = {}) =>
  JSON.stringify({ headCommit: HEAD, repository: 'ws/repo', pullRequestId: 7, ...o });
const tok = (commit: string, extra: Partial<TokenRecord> = {}) =>
  ({ ...issueToken({ subjectHash: subjectHash('commit', commit), now: 0, ttlMs: 10_000, id: 't1' }), ...extra });

describe('gate adapter decide', () => {
  it('unsigned commit -> pass:false', async () => {
    const r = await decide(body(), store({}), now);
    expect(r.pass).toBe(false);
    expect(r.reason).toMatch(/no valid signature/);
  });
  it('valid signature for the exact head commit -> pass:true', async () => {
    const r = await decide(body(), store({ [signatureKey(HEAD)]: [tok(HEAD)] }), now);
    expect(r).toEqual({ pass: true, reason: 'signed' });
  });
  it('signature for a different commit -> pass:false', async () => {
    const r = await decide(body(), store({ [signatureKey(HEAD)]: [tok(OTHER)] }), now);
    expect(r.pass).toBe(false);
  });
  it('expired signature -> pass:false', async () => {
    const r = await decide(body(), store({ [signatureKey(HEAD)]: [tok(HEAD, { expiresAt: now })] }), now);
    expect(r.pass).toBe(false);
  });
  it('used signature -> pass:false', async () => {
    const r = await decide(body(), store({ [signatureKey(HEAD)]: [tok(HEAD, { usedAt: 1 })] }), now);
    expect(r.pass).toBe(false);
  });
  it.each([
    ['not json', '{'],
    ['empty', undefined],
    ['missing commit', JSON.stringify({ repository: 'ws/repo', pullRequestId: 7 })],
    ['short commit', body({ headCommit: 'abc123' })],
    ['bad repo', body({ repository: '' })],
    ['bad pr id', body({ pullRequestId: 'x' })],
  ])('bad payload (%s) -> pass:false', async (_n, b) => {
    const r = await decide(b, store({}), now);
    expect(r.pass).toBe(false);
    expect(r.reason).toMatch(/bad request/);
  });
  it('storage error -> pass:false', async () => {
    const r = await decide(body(), { load: async () => { throw new Error('boom'); } }, now);
    expect(r).toEqual({ pass: false, reason: 'Oppu: signature store unavailable, so the merge waits' });
  });
  it('malformed stored record -> pass:false', async () => {
    const r = await decide(body(), { load: async () => [{ nope: 1 }] as unknown as TokenRecord[] }, now);
    expect(r.pass).toBe(false);
  });
});
