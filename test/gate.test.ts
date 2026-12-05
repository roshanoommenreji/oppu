import { describe, it, expect } from 'vitest';
import { mergeDecision } from '../src/core/gate';
import { issueToken } from '../src/core/token';
import { mergeSubjectHash } from '../src/core/hash';

const now = 1_000;
const S = { headCommit: 'abc123', repository: 'ws/repo', pullRequestId: 7 };
const signed = issueToken({ subjectHash: mergeSubjectHash(S), now, ttlMs: 10_000, id: 't' });
const at = (o: Partial<typeof S>, n = now, tokens = [signed]) => mergeDecision({ ...S, ...o, tokens, now: n });

describe('mergeDecision', () => {
  it('passes for the exact signed head commit', () => {
    expect(at({ headCommit: 'ABC123' }, now + 1)).toEqual({ pass: true, tokenId: 't' });
  });
  it('fails after one more commit is pushed', () => {
    expect(at({ headCommit: 'def456' }))
      .toEqual({ pass: false, message: 'Oppu: commit def456 has no valid signature for ws/repo PR #7. Request sign-off for this exact commit.' });
  });
  it('fails when the token expired', () => {
    expect(at({}, now + 10_000).pass).toBe(false);
  });
  it('fails when nobody ever asked Oppu', () => {
    expect(at({}, now, []).pass).toBe(false);
  });
  it('is bound to the repository: replay in another repo fails', () => {
    expect(at({ repository: 'ws/other' }).pass).toBe(false);
  });
  it('is bound to the PR: replay on another PR fails', () => {
    expect(at({ pullRequestId: 8 }).pass).toBe(false);
  });
});

describe('mergeSubjectHash', () => {
  it('covers commit, repository and PR id', () => {
    const h = mergeSubjectHash(S);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(mergeSubjectHash({ ...S, headCommit: 'abc124' })).not.toBe(h);
    expect(mergeSubjectHash({ ...S, repository: 'ws/repo2' })).not.toBe(h);
    expect(mergeSubjectHash({ ...S, pullRequestId: 70 })).not.toBe(h);
    expect(mergeSubjectHash({ ...S, headCommit: ' ABC123 ' })).toBe(h);
  });
});
