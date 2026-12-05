import { describe, it, expect } from 'vitest';
import { mergeDecision } from '../src/core/gate';
import { issueToken } from '../src/core/token';
import { subjectHash } from '../src/core/hash';

const now = 1_000;
const signed = issueToken({ subjectHash: subjectHash('commit', 'abc123'), now, ttlMs: 10_000, id: 't' });

describe('mergeDecision', () => {
  it('passes for the exact signed head commit', () => {
    expect(mergeDecision({ headCommit: 'ABC123', tokens: [signed], now: now + 1 })).toEqual({ pass: true, tokenId: 't' });
  });
  it('fails after one more commit is pushed', () => {
    expect(mergeDecision({ headCommit: 'def456', tokens: [signed], now }))
      .toEqual({ pass: false, message: 'Oppu: commit def456 has no valid signature. Request sign-off for this exact commit.' });
  });
  it('fails when the token expired', () => {
    expect(mergeDecision({ headCommit: 'abc123', tokens: [signed], now: now + 10_000 }).pass).toBe(false);
  });
  it('fails when nobody ever asked Oppu', () => {
    expect(mergeDecision({ headCommit: 'abc123', tokens: [], now }).pass).toBe(false);
  });
});
