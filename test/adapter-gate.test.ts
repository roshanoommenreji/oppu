import { describe, it, expect } from 'vitest';
import { decide, signatureKey, type SignatureStore } from '../src/adapters/gate-core';
import { issueToken } from '../src/core/token';
import { mergeSubjectHash } from '../src/core/hash';
import type { TokenRecord } from '../src/core/types';

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const SUBJ = { headCommit: HEAD, repository: 'ws/repo', pullRequestId: 7 };
const KEY = signatureKey(SUBJ);
const now = 5_000;

function store(records: Record<string, TokenRecord[]>): SignatureStore & { data: Record<string, TokenRecord[]> } {
  return {
    data: records,
    load: async key => records[key] ?? [],
    save: async (key, v) => { records[key] = v; },
  };
}
const body = (o: Record<string, unknown> = {}) =>
  JSON.stringify({ ...SUBJ, ...o });
const tok = (s: Partial<typeof SUBJ> = {}, extra: Partial<TokenRecord> = {}) =>
  ({ ...issueToken({ subjectHash: mergeSubjectHash({ ...SUBJ, ...s }), now: 0, ttlMs: 10_000, id: 't1' }), ...extra });

describe('gate adapter decide', () => {
  it('unsigned commit -> pass:false', async () => {
    const r = await decide(body(), store({}), now);
    expect(r.pass).toBe(false);
    expect(r.reason).toMatch(/no valid signature/);
  });
  it('valid signature for the exact head commit, repo and PR -> pass:true', async () => {
    const r = await decide(body(), store({ [KEY]: [tok()] }), now);
    expect(r).toEqual({ pass: true, reason: 'signed' });
  });
  it('signature for a different commit -> pass:false', async () => {
    const r = await decide(body(), store({ [KEY]: [tok({ headCommit: OTHER })] }), now);
    expect(r.pass).toBe(false);
  });
  it('replay: a signature for this commit in another repo does not pass here', async () => {
    const other = { ...SUBJ, repository: 'ws/elsewhere' };
    const s = store({ [signatureKey(other)]: [tok({ repository: 'ws/elsewhere' })] });
    expect((await decide(body(), s, now)).pass).toBe(false);
    // even if the record were stored under this key, the hash still binds it
    expect((await decide(body(), store({ [KEY]: [tok({ repository: 'ws/elsewhere' })] }), now)).pass).toBe(false);
  });
  it('replay: a signature for this commit on another PR does not pass here', async () => {
    expect((await decide(body(), store({ [KEY]: [tok({ pullRequestId: 8 })] }), now)).pass).toBe(false);
  });
  it('expired signature -> pass:false', async () => {
    const r = await decide(body(), store({ [KEY]: [tok({}, { expiresAt: now })] }), now);
    expect(r.pass).toBe(false);
  });
  it('used signature -> pass:false', async () => {
    const r = await decide(body(), store({ [KEY]: [tok({}, { usedAt: 1 })] }), now);
    expect(r.pass).toBe(false);
  });
  it('pre-merge check (on-code-pushed) does not consume', async () => {
    const s = store({ [KEY]: [tok()] });
    expect((await decide(body({ trigger: 'on-code-pushed' }), s, now)).pass).toBe(true);
    expect((await decide(body({ trigger: 'on-code-pushed' }), s, now)).pass).toBe(true);
    expect(s.data[KEY][0].usedAt).toBeNull();
  });
  it('on-merge consumes the signature, and a second merge fails', async () => {
    const s = store({ [KEY]: [tok()] });
    expect(await decide(body({ trigger: 'on-merge' }), s, now)).toEqual({ pass: true, reason: 'signed' });
    expect(s.data[KEY][0].usedAt).toBe(now);
    const again = await decide(body({ trigger: 'on-merge' }), s, now + 1);
    expect(again.pass).toBe(false);
  });
  it('on-merge fails closed when the consume cannot be saved', async () => {
    const s: SignatureStore = { load: async () => [tok()], save: async () => { throw new Error('boom'); } };
    const r = await decide(body({ trigger: 'on-merge' }), s, now);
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
    const r = await decide(body(), { load: async () => { throw new Error('boom'); }, save: async () => {} }, now);
    expect(r).toEqual({ pass: false, reason: 'Oppu: signature store unavailable, so the merge waits' });
  });
  it('malformed stored record -> pass:false', async () => {
    const r = await decide(body(), { load: async () => [{ nope: 1 }] as unknown as TokenRecord[], save: async () => {} }, now);
    expect(r.pass).toBe(false);
  });
});
