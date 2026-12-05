import { describe, it, expect } from 'vitest';
import {
  requestSignoff, sign, seedDemo, adminSetupDemo, listSignable, DEFAULT_POLICY, PASSPORTS_KEY, POLICY_KEY, requestKey,
  repoPolicyKey, DEMO_REPOSITORY, type KeyValueStore, type RequestRow,
} from '../src/adapters/signoff-core';
import { decide, signatureKey } from '../src/adapters/gate-core';
import type { Passport, Policy, TokenRecord } from '../src/core/types';

const HEAD = 'c'.repeat(40);
const SUBJ = { commit: HEAD, repository: 'ws/repo', pullRequestId: 3 };
const GATE_SUBJ = { headCommit: HEAD, repository: 'ws/repo', pullRequestId: 3 };
const now = 1_000_000;
const DAY = 86_400_000;

const FDE = 'acct-fde';
const LEAD = 'acct-lead';
const OWNER = 'acct-owner';

function mem(seed: Record<string, unknown> = {}): KeyValueStore & { data: Record<string, unknown>; opened: string[] } {
  const data: Record<string, unknown> = { ...seed };
  const opened: string[] = [];
  const rows: Record<string, RequestRow> = {};
  // Yield between read and write so concurrent signs interleave like real network calls.
  const tick = () => new Promise(r => setTimeout(r, 0));
  return {
    data, opened,
    readRequestRow: async (h: string) => { await tick(); return rows[h] ? structuredClone(rows[h]) : undefined; },
    putRequestRow: async (h: string, row: RequestRow) => { rows[h] = structuredClone(row); },
    casRequestRow: async (h: string, expected: number, row: RequestRow) => {
      await tick();
      if (!rows[h] || rows[h].version !== expected) return false;
      rows[h] = structuredClone(row); return true;
    },
    get: async <T>(k: string) => structuredClone(data[k]) as T | undefined,
    set: async (k: string, v: unknown) => { data[k] = structuredClone(v); },
    list: async <T>(prefix: string) =>
      Object.keys(data).filter(k => k.startsWith(prefix)).map(k => ({ key: k, value: structuredClone(data[k]) as T })),
    openToken: async (id: string) => { opened.push(id); },
  };
}
const passport = (o: Partial<Passport> = {}): Passport =>
  ({ agentName: 'claude-code', connectedBy: FDE, ownerId: FDE, expiresAt: now + DAY, revoked: false, ...o });
const policy = (build: 0 | 1 | 2): Policy => ({ ...DEFAULT_POLICY, baseTier: { ...DEFAULT_POLICY.baseTier, build } });
const world = (build: 0 | 1 | 2, p: Passport = passport()) => mem({ [PASSPORTS_KEY]: [p], [POLICY_KEY]: policy(build) });
const ask = (s: KeyValueStore, o: Record<string, unknown> = {}, caller: string | null = FDE) =>
  requestSignoff({ ...SUBJ, agent: 'claude-code', ...o }, caller, s, now);
const human = (id: string) => ({ accountId: id, isAgent: false });
const gateBody = (trigger = 'on-code-pushed') => JSON.stringify({ ...GATE_SUBJ, trigger });
const gateStore = (s: KeyValueStore & { data: Record<string, unknown>; opened: string[] }) => {
  const used = new Set<string>();
  return {
    load: async (k: string) => structuredClone((s.data[k] as TokenRecord[] | undefined) ?? []),
    consume: async (k: string, v: TokenRecord[], id: string) => {
      if (!s.opened.includes(id) || used.has(id)) return false;
      used.add(id); s.data[k] = v; return true;
    },
  };
};

describe('request-signoff', () => {
  it('refuses an unregistered agent', async () => {
    const r = await ask(mem({ [POLICY_KEY]: policy(1) }));
    expect(r).toMatchObject({ ok: false, reason: 'unregistered' });
  });
  it('refuses an expired passport', async () => {
    const r = await ask(world(1, passport({ expiresAt: now })));
    expect(r).toMatchObject({ ok: false, reason: 'expired' });
  });
  it('refuses a passport connected through another human', async () => {
    const r = await ask(world(1), {}, LEAD);
    expect(r).toMatchObject({ ok: false, reason: 'unregistered' });
  });
  it('refuses without a caller identity', async () => {
    expect(await ask(world(1), {}, null)).toMatchObject({ ok: false, reason: 'no-identity' });
  });
  it('refuses a malformed subject', async () => {
    expect(await ask(world(1), { commit: 'abc' })).toMatchObject({ ok: false, reason: 'bad-input' });
  });
  it('tier 0 signs by rule at once and the gate passes', async () => {
    const s = world(0);
    const r = await ask(s);
    expect(r).toMatchObject({ ok: true, status: 'signed', tier: 0, signedBy: 'rule' });
    expect((await decide(gateBody(), gateStore(s), now + 1)).pass).toBe(true);
  });
  it('tier 1 is pending and names the accountable human', async () => {
    const s = world(1);
    const r = await ask(s);
    expect(r).toMatchObject({ ok: true, status: 'pending', tier: 1, mustSign: { accountable: FDE, secondHuman: false } });
    expect((await decide(gateBody(), gateStore(s), now + 1)).pass).toBe(false);
  });
  it('sensitive data in the repository policy raises a merge to tier 2', async () => {
    const s = world(1); s.data[repoPolicyKey('ws/repo')] = { env: 'dev', sensitiveData: true };
    const r = await ask(s);
    expect(r).toMatchObject({ ok: true, tier: 2, mustSign: { accountable: FDE, secondHuman: true, notDirector: FDE } });
  });
  it('prod in the repository policy raises the tier', async () => {
    const s = world(1); s.data[repoPolicyKey('WS/Repo')] = { env: 'prod', sensitiveData: false };
    expect(await ask(s)).toMatchObject({ ok: true, tier: 2 });
  });
  it('without a repository policy the repo is dev and not sensitive', async () => {
    expect(await ask(world(1))).toMatchObject({ ok: true, tier: 1 });
  });
  it.each([
    ['env', { env: 'dev' }], ['sensitiveData', { sensitiveData: false }], ['both', { env: 'prod', sensitiveData: true }],
  ])('refuses an agent that sends risk inputs (%s)', async (_n, extra) => {
    const s = world(1);
    expect(await ask(s, extra)).toMatchObject({ ok: false, reason: 'policy-owned' });
    expect(s.data[requestKey(GATE_SUBJ)]).toBeUndefined();
  });
  it('a tier 0 token is opened for the atomic consume', async () => {
    const s = world(0); await ask(s);
    const toks = s.data[signatureKey(GATE_SUBJ)] as TokenRecord[];
    expect(s.opened).toEqual([toks[0].id]);
  });
});

describe('sign', () => {
  it('refuses without a request', async () => {
    expect(await sign(SUBJ, human(FDE), world(1), now)).toMatchObject({ ok: false, reason: 'no-request' });
  });
  it('an agent cannot sign tier 1', async () => {
    const s = world(1); await ask(s);
    expect(await sign(SUBJ, { accountId: FDE, isAgent: true }, s, now)).toMatchObject({ ok: false, reason: 'agents-cannot-sign' });
  });
  it('an agent cannot sign tier 2', async () => {
    const s = world(2); await ask(s);
    expect(await sign(SUBJ, { accountId: FDE, isAgent: true }, s, now)).toMatchObject({ ok: false, reason: 'agents-cannot-sign' });
  });
  it('refuses without identity', async () => {
    const s = world(1); await ask(s);
    expect(await sign(SUBJ, null, s, now)).toMatchObject({ ok: false, reason: 'no-identity' });
  });
  it('tier 1: the accountable human signs; token has expiry; gate passes then on-merge uses it up', async () => {
    const s = world(1); await ask(s);
    expect(await sign(SUBJ, human(LEAD), s, now)).toMatchObject({ ok: false, reason: 'not-accountable' });
    const r = await sign(SUBJ, human(FDE), s, now);
    expect(r).toMatchObject({ ok: true, status: 'signed' });
    const toks = s.data[signatureKey(GATE_SUBJ)] as TokenRecord[];
    expect(toks).toHaveLength(1);
    expect(toks[0].expiresAt).toBeGreaterThan(now);
    expect(toks[0].usedAt).toBeNull();
    expect((await decide(gateBody('on-merge'), gateStore(s), now + 1)).pass).toBe(true);
    expect((await decide(gateBody('on-merge'), gateStore(s), now + 2)).pass).toBe(false);
  });
  it('a signature does not carry to another PR', async () => {
    const s = world(1); await ask(s); await sign(SUBJ, human(FDE), s, now);
    const other = JSON.stringify({ ...GATE_SUBJ, pullRequestId: 4 });
    expect((await decide(other, gateStore(s), now + 1)).pass).toBe(false);
  });
  it('tier 2: two distinct humans, the same one twice is refused', async () => {
    const s = world(2); await ask(s);
    expect(await sign(SUBJ, human(FDE), s, now)).toMatchObject({ ok: true, status: 'pending' });
    expect(await sign(SUBJ, human(FDE), s, now)).toMatchObject({ ok: false, reason: 'already-signed' });
    expect((await decide(gateBody(), gateStore(s), now + 1)).pass).toBe(false);
    expect(await sign(SUBJ, human(LEAD), s, now)).toMatchObject({ ok: true, status: 'signed' });
    expect((await decide(gateBody(), gateStore(s), now + 1)).pass).toBe(true);
  });
  it('tier 2: the director cannot be the second signer', async () => {
    // FDE directs the agent (connectedBy), OWNER is accountable
    const s = world(2, passport({ ownerId: OWNER })); await ask(s);
    expect(await sign(SUBJ, human(OWNER), s, now)).toMatchObject({ ok: true, status: 'pending' });
    expect(await sign(SUBJ, human(FDE), s, now)).toMatchObject({ ok: false, reason: 'director-cannot-second' });
    expect(await sign(SUBJ, human(LEAD), s, now)).toMatchObject({ ok: true, status: 'signed' });
  });
  it('an expired request cannot be signed', async () => {
    const s = world(1); await ask(s);
    expect(await sign(SUBJ, human(FDE), s, now + 2 * DAY)).toMatchObject({ ok: false, reason: 'no-request' });
  });
  it('a completed request is not signed again', async () => {
    const s = world(1); await ask(s); await sign(SUBJ, human(FDE), s, now);
    expect(await sign(SUBJ, human(FDE), s, now)).toMatchObject({ ok: false, reason: 'already-complete' });
    expect((s.data[signatureKey(GATE_SUBJ)] as TokenRecord[])).toHaveLength(1);
  });
  it('tier 2: two humans signing at the same instant are both counted and one token is issued', async () => {
    const s = world(2); await ask(s);
    const [a, b] = await Promise.all([sign(SUBJ, human(FDE), s, now), sign(SUBJ, human(LEAD), s, now)]);
    expect([a, b].every(r => r.ok)).toBe(true);
    expect([a, b].filter(r => r.ok && r.status === 'signed')).toHaveLength(1);
    expect(s.opened).toHaveLength(1);
    expect((s.data[signatureKey(GATE_SUBJ)] as TokenRecord[])).toHaveLength(1);
    const rec = s.data[requestKey(GATE_SUBJ)] as { prior: string[]; tokenId: string | null };
    expect([...rec.prior].sort()).toEqual([FDE, LEAD].sort());
    expect(rec.tokenId).not.toBeNull();
  });
  it('tier 2: the same human signing twice at once counts once', async () => {
    const s = world(2); await ask(s);
    const rs = await Promise.all([sign(SUBJ, human(FDE), s, now), sign(SUBJ, human(FDE), s, now)]);
    expect(rs.filter(r => r.ok)).toHaveLength(1);
    expect(rs.find(r => !r.ok)).toMatchObject({ reason: 'already-signed' });
    expect(s.opened).toHaveLength(0);
    expect((s.data[requestKey(GATE_SUBJ)] as { prior: string[] }).prior).toEqual([FDE]);
  });
  it('asking again keeps prior signatures on a pending request', async () => {
    const s = world(2); await ask(s); await sign(SUBJ, human(FDE), s, now);
    await ask(s);
    const rec = s.data[requestKey(GATE_SUBJ)] as { prior: string[] };
    expect(rec.prior).toEqual([FDE]);
  });
});

describe('listSignable (the Jira sign-off page)', () => {
  it('shows a tier 1 request only to the accountable human', async () => {
    const s = world(1); await ask(s);
    const mine = await listSignable(FDE, s, now);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ repository: 'ws/repo', pullRequestId: 3, commit: HEAD, tier: 1, agentName: 'claude-code' });
    expect(await listSignable(LEAD, s, now)).toEqual([]);
  });
  it('tier 2: hides the request from the director once the owner signed, shows it to a second human', async () => {
    const s = world(2, passport({ ownerId: OWNER })); await ask(s);
    await sign(SUBJ, human(OWNER), s, now);
    expect(await listSignable(OWNER, s, now)).toEqual([]);
    expect(await listSignable(FDE, s, now)).toEqual([]);
    expect(await listSignable(LEAD, s, now)).toHaveLength(1);
  });
  it('hides completed and expired requests', async () => {
    const s = world(1); await ask(s);
    expect(await listSignable(FDE, s, now + 2 * DAY)).toEqual([]);
    await sign(SUBJ, human(FDE), s, now);
    expect(await listSignable(FDE, s, now)).toEqual([]);
  });
  it('needs an identity', async () => {
    const s = world(1); await ask(s);
    expect(await listSignable('', s, now)).toEqual([]);
  });
  it('signing opens the token for the atomic consume', async () => {
    const s = world(1); await ask(s); await sign(SUBJ, human(FDE), s, now);
    expect(s.opened).toHaveLength(1);
  });
});

describe('seedDemo', () => {
  it('is off unless enabled', async () => {
    expect(await seedDemo({ agent: 'claude-code' }, FDE, mem(), now, false)).toMatchObject({ ok: false, reason: 'disabled' });
  });
  it('registers a passport owned and connected by the caller, and a policy', async () => {
    const s = mem();
    expect(await seedDemo({ agent: 'claude-code', mergeTier: 0 }, FDE, s, now, true)).toMatchObject({ ok: true });
    expect(await ask(s)).toMatchObject({ ok: true, tier: 0 });
  });
  it('sets a dev, non-sensitive repository policy for the demo repository', async () => {
    const s = mem();
    await seedDemo({ agent: 'claude-code' }, FDE, s, now, true);
    expect(s.data[repoPolicyKey(DEMO_REPOSITORY)]).toEqual({ env: 'dev', sensitiveData: false });
    expect(DEMO_REPOSITORY).toBe('oppu-demo/oppu-demo');
  });
  it('needs a caller', async () => {
    expect(await seedDemo({ agent: 'x' }, null, mem(), now, true)).toMatchObject({ ok: false, reason: 'no-identity' });
  });
});

describe('adminSetupDemo (Jira page)', () => {
  it('refuses a caller who is not a Jira admin and writes nothing', async () => {
    const s = mem();
    expect(await adminSetupDemo({ agent: 'claude-code', repository: 'ws/repo', mergeTier: 1 }, FDE, false, s, now))
      .toMatchObject({ ok: false, reason: 'not-admin' });
    expect(Object.keys(s.data)).toHaveLength(0);
  });
  it('lets an admin register the passport and a custom repository policy', async () => {
    const s = mem();
    expect(await adminSetupDemo({ agent: 'claude-code', repository: 'Judge-WS/My-Repo', mergeTier: 0 }, FDE, true, s, now))
      .toMatchObject({ ok: true });
    expect(s.data[repoPolicyKey('judge-ws/my-repo')]).toEqual({ env: 'dev', sensitiveData: false });
    expect(s.data[repoPolicyKey(DEMO_REPOSITORY)]).toBeUndefined();
    const r = await requestSignoff({ commit: HEAD, repository: 'Judge-WS/My-Repo', pullRequestId: 1, agent: 'claude-code' }, FDE, s, now);
    expect(r).toMatchObject({ ok: true, tier: 0 });
  });
  it('refuses a repository that is not owner/repo', async () => {
    for (const repository of ['', 'norepo', 'a/b/c', 'a /b', '/b', 'a/']) {
      const s = mem();
      expect(await adminSetupDemo({ agent: 'claude-code', repository, mergeTier: 1 }, FDE, true, s, now))
        .toMatchObject({ ok: false, reason: 'bad-input' });
      expect(Object.keys(s.data)).toHaveLength(0);
    }
  });
  it('refuses a bad merge tier', async () => {
    expect(await adminSetupDemo({ agent: 'claude-code', repository: 'ws/repo', mergeTier: 5 }, FDE, true, mem(), now))
      .toMatchObject({ ok: false, reason: 'bad-input' });
  });
  it('needs a caller', async () => {
    expect(await adminSetupDemo({ agent: 'x', repository: 'ws/repo' }, null, true, mem(), now))
      .toMatchObject({ ok: false, reason: 'no-identity' });
  });
  it('leaves the MCP seed gated by OPPU_DEMO_SEED', async () => {
    const s = mem();
    expect(await seedDemo({ agent: 'claude-code', repository: 'ws/repo' }, FDE, s, now, false))
      .toMatchObject({ ok: false, reason: 'disabled' });
    expect(Object.keys(s.data)).toHaveLength(0);
  });
});

describe('repoPolicyKey', () => {
  it('produces a key Forge KVS accepts (no "/")', async () => {
    const { repoPolicyKey } = await import('../src/adapters/signoff-core');
    const key = repoPolicyKey('Oppu-Demo/oppu-demo');
    expect(key).toBe('repoPolicy:oppu-demo:oppu-demo');
    expect(key).toMatch(/^(?!\s+$)[a-zA-Z0-9:._\s\-#]+$/);
  });
});
