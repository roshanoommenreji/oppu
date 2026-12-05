// Creating a signature: the logic behind the `request-signoff` and `seed-demo` MCP tools and the
// human-only Jira sign-off page (`listSignable`, `sign`). `sign` is not an MCP tool: every MCP
// call arrives as the signed-in human, so an agent could sign as its director.
// Storage sits behind KeyValueStore so this runs in tests without Forge. Identities (caller,
// signer) are passed in by the Forge wrapper from context.principal, never taken from input.
//
// KVS layout:
//   passports      Passport[]          the agent registry
//   policy         Policy              tier policy (DEFAULT_POLICY when absent)
//   repoPolicy:<repo lowercased>  RepoPolicy  env and sensitiveData per repository (DEFAULT_REPO_POLICY)
//   req:<hash>     SignoffRecord       one pending or completed sign-off per merge subject
//   sig:<hash>     TokenRecord[]       live signatures the merge gate reads (see gate-core)
//   oppu-request entity row <hash>   RequestRow   who has signed, versioned (see kvs-store)
//
// Atomic signing. The signer list's source of truth is the `oppu-request` entity row, because
// KVS transactions only take custom-entity operations. Each sign is a compare-and-set on that
// row (condition: version == the version read). A lost race re-reads and retries (bounded), so a
// concurrent second signer is counted, not lost; only the signer whose set moves the row to done
// issues the token. The `req:` record's `prior` is a mirror for the sign-off page and re-reports.
import { mergeSubjectHash, type MergeSubject } from '../core/hash';
import { checkPassport } from '../core/passport';
import { decideSignature } from '../core/signing';
import { computeTier } from '../core/tier';
import { issueToken } from '../core/token';
import type { Env, Passport, Policy, Signer, Tier, TokenRecord } from '../core/types';
import { isTokenRecord, signatureKey } from './gate-core';

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  list<T>(prefix: string): Promise<{ key: string; value: T }[]>;
  // Creates the unused-token row the gate's atomic consume checks (see kvs-store).
  openToken(id: string, subjectHash: string): Promise<void>;
  // The versioned signer row for one request (keyed by subject hash).
  readRequestRow(subjectHash: string): Promise<RequestRow | undefined>;
  putRequestRow(subjectHash: string, row: RequestRow): Promise<void>;
  // Writes `row` only if the stored version still equals `expectedVersion`; false on a lost race.
  casRequestRow(subjectHash: string, expectedVersion: number, row: RequestRow): Promise<boolean>;
}
export interface RequestRow { version: number; prior: string[]; done: boolean }
export const SIGN_ATTEMPTS = 3;

// Risk inputs belong to the repository, set by its admins, never sent by the agent.
export interface RepoPolicy { env: Env; sensitiveData: boolean }
export const DEFAULT_REPO_POLICY: RepoPolicy = { env: 'dev', sensitiveData: false };
export const DEMO_REPOSITORY = 'oppu-demo/oppu-demo';
// KVS keys allow only [a-zA-Z0-9:._ -#], so the "/" in owner/repo becomes ":".
export const repoPolicyKey = (repository: string) =>
  `repoPolicy:${repository.trim().toLowerCase().split('/').join(':')}`;

async function repoPolicyOf(store: KeyValueStore, repository: string): Promise<RepoPolicy> {
  const p = await store.get<Partial<RepoPolicy>>(repoPolicyKey(repository));
  const env: Env = p?.env === 'prod' || p?.env === 'staging' ? p.env : 'dev';
  return { env, sensitiveData: p?.sensitiveData === true };
}

export const PASSPORTS_KEY = 'passports';
export const POLICY_KEY = 'policy';
export const SIGNATURE_TTL_MS = 24 * 60 * 60 * 1000;
export const PASSPORT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const DEFAULT_POLICY: Policy = {
  baseTier: { requirements: 1, design: 1, plan: 0, build: 1, deploy: 2 },
  prodRaises: true,
  sensitiveDataTier: 2,
  incidentRaises: true,
  rejectionThreshold: 3,
};

export interface SignoffRecord {
  subject: MergeSubject;
  subjectHash: string;
  agentName: string;
  tier: Tier;
  reasons: string[];
  accountableId: string;
  directorId: string;
  prior: string[];
  createdAt: number;
  expiresAt: number;
  tokenId: string | null;
}

export type Refusal = { ok: false; reason: string; message: string };
const refuse = (reason: string, message: string): Refusal => ({ ok: false, reason, message });

export const requestKey = (s: MergeSubject) => `req:${mergeSubjectHash(s)}`;

function parseSubject(i: Record<string, unknown>): MergeSubject | null {
  const { commit, repository, pullRequestId } = i;
  const pr = typeof pullRequestId === 'string' ? Number(pullRequestId) : pullRequestId;
  if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/i.test(commit.trim())) return null;
  if (typeof repository !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(repository.trim())) return null;
  if (typeof pr !== 'number' || !Number.isInteger(pr) || pr < 1) return null;
  return { headCommit: commit.trim().toLowerCase(), repository: repository.trim(), pullRequestId: pr };
}
const BAD_INPUT = refuse('bad-input',
  'Oppu: give commit (full 40-character hash), repository (workspace/repo) and pullRequestId (a number).');
const NO_ID = refuse('no-identity', 'Oppu: no signed-in Atlassian user on this call.');

async function appendToken(store: KeyValueStore, s: MergeSubject, t: TokenRecord) {
  const key = signatureKey(s);
  const raw = await store.get<unknown>(key);
  const list = Array.isArray(raw) ? raw.filter(isTokenRecord) : [];
  await store.openToken(t.id, t.subjectHash);
  await store.set(key, [...list, t]);
}

function mustSign(r: SignoffRecord) {
  return r.tier === 2
    ? { accountable: r.accountableId, secondHuman: true, notDirector: r.directorId }
    : { accountable: r.accountableId, secondHuman: false };
}
function whoText(r: SignoffRecord): string {
  return r.tier === 2
    ? 'the accountable owner, plus a second human who is not the person directing the agent'
    : 'the accountable owner';
}

export async function requestSignoff(
  input: Record<string, unknown>, callerId: string | null, store: KeyValueStore, now: number,
) {
  if (!callerId) return NO_ID;
  const subject = parseSubject(input);
  if (!subject || typeof input.agent !== 'string' || !input.agent.trim()) return BAD_INPUT;
  if (input.env !== undefined || input.sensitiveData !== undefined) {
    return refuse('policy-owned',
      'Oppu: env and sensitiveData come from the repository policy, not the agent. Send only commit, repository, pullRequestId and agent.');
  }

  const passports = (await store.get<Passport[]>(PASSPORTS_KEY)) ?? [];
  const pc = checkPassport(passports, { agentName: input.agent, connectedBy: callerId }, now);
  if (!pc.ok) return refuse(pc.reason, pc.message);

  const policy = (await store.get<Policy>(POLICY_KEY)) ?? DEFAULT_POLICY;
  const rp = await repoPolicyOf(store, subject.repository);
  const { tier, reasons } = computeTier(policy, {
    step: 'build', env: rp.env, sensitiveData: rp.sensitiveData, openIncidents: 0, recentRejections: 0,
  });
  const hash = mergeSubjectHash(subject);
  const key = requestKey(subject);

  // A live pending request for the same subject keeps its signatures; asking again only re-reports it.
  const existing = await store.get<SignoffRecord>(key);
  if (existing && existing.tokenId === null && now < existing.expiresAt && existing.tier >= tier) {
    if (!(await store.readRequestRow(hash))) {
      await store.putRequestRow(hash, { version: 0, prior: existing.prior, done: false });
    }
    return { ok: true as const, status: 'pending' as const, tier: existing.tier, reasons: existing.reasons,
      mustSign: mustSign(existing), signedSoFar: existing.prior.length,
      message: `Oppu: tier ${existing.tier}. Waiting for ${whoText(existing)} to sign on the Oppu sign-off page in Jira.` };
  }

  const rec: SignoffRecord = {
    subject, subjectHash: hash, agentName: pc.passport.agentName, tier, reasons,
    accountableId: pc.passport.ownerId, directorId: pc.passport.connectedBy, prior: [],
    createdAt: now, expiresAt: now + SIGNATURE_TTL_MS, tokenId: null,
  };
  // A fresh row; the version moves past any old row so a stale compare-and-set cannot land on it.
  const old = await store.readRequestRow(hash);
  await store.putRequestRow(hash, { version: (old?.version ?? 0) + 1, prior: [], done: tier === 0 });
  if (tier === 0) {
    const t = issueToken({ subjectHash: hash, now, ttlMs: SIGNATURE_TTL_MS });
    await appendToken(store, subject, t);
    rec.tokenId = t.id;
    await store.set(key, rec);
    return { ok: true as const, status: 'signed' as const, tier, reasons, signedBy: 'rule' as const,
      expiresAt: t.expiresAt, message: 'Oppu: tier 0, signed by rule. Valid once, for this commit, repository and PR.' };
  }
  await store.set(key, rec);
  return { ok: true as const, status: 'pending' as const, tier, reasons, mustSign: mustSign(rec), signedSoFar: 0,
    message: `Oppu: tier ${tier}. Waiting for ${whoText(rec)} to sign on the Oppu sign-off page in Jira.` };
}

export async function sign(
  input: Record<string, unknown>, signer: Signer | null, store: KeyValueStore, now: number,
) {
  if (!signer || !signer.accountId) return NO_ID;
  const subject = parseSubject(input);
  if (!subject) return BAD_INPUT;
  const key = requestKey(subject);
  const rec = await store.get<SignoffRecord>(key);
  if (!rec || now >= rec.expiresAt) {
    return refuse('no-request', 'Oppu: no open sign-off request for this commit, repository and PR. The agent must call request-signoff first.');
  }
  if (rec.tokenId !== null) return refuse('already-complete', 'Oppu: this request is already fully signed.');

  for (let attempt = 0; attempt < SIGN_ATTEMPTS; attempt++) {
    const row = await store.readRequestRow(rec.subjectHash);
    if (!row) {
      return refuse('no-request', 'Oppu: no open sign-off request for this commit, repository and PR. The agent must call request-signoff first.');
    }
    if (row.done) return refuse('already-complete', 'Oppu: this request is already fully signed.');
    const d = decideSignature(
      { tier: rec.tier, accountableId: rec.accountableId, directorId: rec.directorId, prior: row.prior }, signer);
    if (!d.ok) return refuse(d.reason, `Oppu: signature refused (${d.reason}).`);

    const next: RequestRow = { version: row.version + 1, prior: [...row.prior, signer.accountId], done: d.complete };
    if (!(await store.casRequestRow(rec.subjectHash, row.version, next))) continue; // lost the race: re-read
    rec.prior = next.prior;
    if (!d.complete) {
      // Mirror only if no later signature has landed; a later signer writes the newer list.
      const cur = await store.readRequestRow(rec.subjectHash);
      if (!cur || cur.version === next.version) await store.set(key, rec);
      return { ok: true as const, status: 'pending' as const, tier: rec.tier, signedSoFar: rec.prior.length,
        message: 'Oppu: signature recorded. One more human is needed (not the person directing the agent).' };
    }
    const t = issueToken({ subjectHash: rec.subjectHash, now, ttlMs: SIGNATURE_TTL_MS });
    await appendToken(store, subject, t);
    rec.tokenId = t.id;
    await store.set(key, rec);
    return { ok: true as const, status: 'signed' as const, tier: rec.tier, expiresAt: t.expiresAt,
      message: 'Oppu: signed. Valid once, for this commit, repository and PR, until it expires.' };
  }
  return refuse('busy', 'Oppu: others were signing this request at the same moment; nothing was signed. Try again.');
}

// What the Jira sign-off page shows `accountId`: open, unexpired requests this human may sign now.
export interface SignableRequest {
  commit: string; repository: string; pullRequestId: number; agentName: string;
  tier: Tier; reasons: string[]; signedSoFar: number; expiresAt: number;
}
export async function listSignable(accountId: string, store: KeyValueStore, now: number): Promise<SignableRequest[]> {
  if (!accountId) return [];
  const all = await store.list<SignoffRecord>('req:');
  return all.map(e => e.value)
    .filter(r => r && r.tokenId === null && now < r.expiresAt
      && decideSignature({ tier: r.tier, accountableId: r.accountableId, directorId: r.directorId, prior: r.prior },
        { accountId, isAgent: false }).ok)
    .map(r => ({
      commit: r.subject.headCommit, repository: r.subject.repository, pullRequestId: r.subject.pullRequestId,
      agentName: r.agentName, tier: r.tier, reasons: r.reasons, signedSoFar: r.prior.length, expiresAt: r.expiresAt,
    }))
    .sort((a, b) => a.expiresAt - b.expiresAt);
}

// Demo seeding: registers a passport for `agent`, owned and connected by the caller, and
// optionally sets the merge tier. Only works while the Forge variable OPPU_DEMO_SEED is "on".
export async function seedDemo(
  input: Record<string, unknown>, callerId: string | null, store: KeyValueStore, now: number, enabled: boolean,
) {
  if (!enabled) return refuse('disabled', 'Oppu: demo seeding is off (Forge variable OPPU_DEMO_SEED is not "on").');
  return setupDemo({ ...input, repository: DEMO_REPOSITORY }, callerId, store, now);
}

// Demo setup from the Jira sign-off page. Only Jira site admins; `isAdmin` is checked
// server-side by the resolver (sign-page.ts), never taken from the page.
export async function adminSetupDemo(
  input: Record<string, unknown>, callerId: string | null, isAdmin: boolean, store: KeyValueStore, now: number,
) {
  if (!callerId) return NO_ID;
  if (!isAdmin) return refuse('not-admin', 'Oppu: only Jira site admins can set up the demo.');
  return setupDemo(input, callerId, store, now);
}

const REPO_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

// Registers a passport for `agent` owned and directed by the caller, sets `repository` to dev,
// not sensitive, and optionally the merge tier. Validates everything before writing anything.
async function setupDemo(input: Record<string, unknown>, callerId: string | null, store: KeyValueStore, now: number) {
  if (!callerId) return NO_ID;
  const agent = typeof input.agent === 'string' ? input.agent.trim() : '';
  if (!agent) return refuse('bad-input', 'Oppu: give agent (the agent name).');
  const repository = typeof input.repository === 'string' ? input.repository.trim() : '';
  if (!REPO_RE.test(repository)) return refuse('bad-input', 'Oppu: give repository as workspace/repo.');
  const hasTier = input.mergeTier !== undefined && input.mergeTier !== '' && input.mergeTier !== null;
  const mt = Number(input.mergeTier);
  if (hasTier && ![0, 1, 2].includes(mt)) return refuse('bad-input', 'Oppu: merge tier must be 0, 1 or 2.');
  const list = ((await store.get<Passport[]>(PASSPORTS_KEY)) ?? [])
    .filter(p => !(p.agentName.toLowerCase() === agent.toLowerCase() && p.connectedBy === callerId));
  list.push({ agentName: agent, connectedBy: callerId, ownerId: callerId, expiresAt: now + PASSPORT_TTL_MS, revoked: false });
  await store.set(PASSPORTS_KEY, list);
  if (hasTier) {
    const policy = (await store.get<Policy>(POLICY_KEY)) ?? DEFAULT_POLICY;
    await store.set(POLICY_KEY, { ...policy, baseTier: { ...policy.baseTier, build: mt as Tier } });
  }
  await store.set(repoPolicyKey(repository), DEFAULT_REPO_POLICY);
  return { ok: true as const,
    message: `Oppu: passport registered for ${agent}; ${repository} policy is dev, not sensitive${hasTier ? `; merge tier ${mt}` : ''}.` };
}
