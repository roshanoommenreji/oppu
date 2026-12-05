import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module from the Bitbucket app, no type declarations
import { validateGateUrl, chooseGateUrl, NOT_SET } from '../bitbucket/src/gate-url.js';

const DEV = 'https://abc-123.hello.atlassian-dev.net/x1/Tok_en-9';
const V2 = 'https://abc-123.webtrigger.atlassian.app/public/Tok_en-9';

describe('validateGateUrl', () => {
  it('accepts Forge web trigger URLs', () => {
    expect(validateGateUrl(DEV)).toEqual({ ok: true, url: DEV });
    expect(validateGateUrl(`  ${V2}  `)).toEqual({ ok: true, url: V2 });
    expect(validateGateUrl('https://a.hello.atlassian.net/x1/t').ok).toBe(true);
  });
  it('rejects non-https, other hosts, credentials, ports, junk', () => {
    for (const bad of [
      'http://abc.hello.atlassian-dev.net/x1/t',
      'https://evil.example.com/x1/t',
      'https://atlassian-dev.net.evil.com/x1/t',
      'https://evilatlassian-dev.net/x1/t',
      'https://u:p@abc.hello.atlassian-dev.net/x1/t',
      'https://abc.hello.atlassian-dev.net:8443/x1/t',
      'https://abc.hello.atlassian-dev.net/',
      'not a url', '', null, 42,
    ]) expect(validateGateUrl(bad).ok, String(bad)).toBe(false);
  });
});

describe('chooseGateUrl', () => {
  it('prefers the stored address, then the env fallback', () => {
    expect(chooseGateUrl(DEV, V2)).toBe(DEV);
    expect(chooseGateUrl(undefined, V2)).toBe(V2);
    expect(chooseGateUrl('', V2)).toBe(V2);
  });
  it('ignores an invalid stored value and returns null when nothing is set', () => {
    expect(chooseGateUrl('http://x.example', V2)).toBe(V2);
    expect(chooseGateUrl(undefined, undefined)).toBeNull();
    expect(NOT_SET).toBe('Oppu: gate address not set. A workspace admin must paste it in Oppu settings.');
  });
});
