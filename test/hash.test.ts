import { describe, it, expect } from 'vitest';
import { subjectHash } from '../src/core/hash';

describe('subjectHash', () => {
  it('is stable and 64 hex chars', () => {
    const h = subjectHash('artifact', 'Refunds v1');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(subjectHash('artifact', 'Refunds v1')).toBe(h);
  });
  it('changes when content changes by one character', () => {
    expect(subjectHash('artifact', 'Refunds v1')).not.toBe(subjectHash('artifact', 'Refunds v2'));
  });
  it('separates kinds so a command never matches an artifact', () => {
    expect(subjectHash('command', 'x')).not.toBe(subjectHash('artifact', 'x'));
  });
  it('normalises commit shas to lowercase and trims whitespace', () => {
    expect(subjectHash('commit', ' ABC123 ')).toBe(subjectHash('commit', 'abc123'));
  });
  it('normalises CRLF in artifacts so Windows agents hash the same', () => {
    expect(subjectHash('artifact', 'a\r\nb')).toBe(subjectHash('artifact', 'a\nb'));
  });
});
