// Forge KVS bindings shared by the gate, the MCP tools and the sign-off page. Forge-only code.
//
// Atomic consume. @forge/kvs 2.x `transact()` accepts conditions only on custom-entity
// operations, so each issued token also gets one `oppu-token` entity row { subjectHash, usedAt: 0 }
// (openToken). The on-merge consume is one transaction: set the row to usedAt=<now> on condition
// usedAt == 0, and write the updated `sig:` list. If another merge already set it, the condition
// fails, the whole transaction fails, and nothing is written.
import { kvs, Filter, FilterConditions, WhereConditions } from '@forge/kvs';
import type { SignatureStore } from './gate-core';
import type { KeyValueStore, RequestRow } from './signoff-core';
import type { TokenRecord } from '../core/types';

export const TOKEN_ENTITY = 'oppu-token';
// usedAt is epoch SECONDS: the entity attribute is a 32-bit integer, and Date.now() ms overflows it.
interface TokenRow { subjectHash: string; usedAt: number }

// Signer row per sign-off request: the compare-and-set target of atomic signing (signoff-core).
// prior is a JSON array of account IDs; done is 0/1 (integer, 32-bit like usedAt).
export const REQUEST_ENTITY = 'oppu-request';
interface RequestEntityRow { version: number; prior: string; done: number }
const toEntity = (r: RequestRow): RequestEntityRow => ({ version: r.version, prior: JSON.stringify(r.prior), done: r.done ? 1 : 0 });
const isConditionFailure = (e: unknown) =>
  /condition/i.test(String((e as { code?: string })?.code ?? '') + String((e as Error)?.message ?? ''));

export const signatureStore: SignatureStore = {
  async load(key) {
    return (await kvs.get<TokenRecord[]>(key)) ?? [];
  },
  async consume(key, records, tokenId, usedAt) {
    const unused = new Filter<TokenRow>().and('usedAt', FilterConditions.equalTo(0));
    const hash = records.find(t => t.id === tokenId)?.subjectHash ?? '';
    try {
      // transact() only takes custom-entity operations, so the entity row alone is the atomic
      // single-use switch. The signature list is updated after; if that write fails, the row
      // already says used, so a second merge still loses (fail closed).
      await kvs.transact()
        .set<TokenRow>(tokenId, { subjectHash: hash, usedAt: Math.max(1, Math.floor(usedAt / 1000)) }, { entityName: TOKEN_ENTITY, conditions: unused })
        .execute();
      await kvs.set(key, records);
      return true;
    } catch (e) {
      // A failed condition is the lost race; anything else is a store failure (the caller waits either way).
      if (isConditionFailure(e)) return false;
      throw e;
    }
  },
};

export const keyValueStore: KeyValueStore = {
  async get<T>(key: string) { return (await kvs.get<T>(key)) ?? undefined; },
  async set(key, value) { await kvs.set(key, value as never); },
  async list<T>(prefix: string) {
    const out: { key: string; value: T }[] = [];
    let cursor: string | undefined;
    do {
      let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
      if (cursor) q = q.cursor(cursor);
      const page = await q.getMany<T>();
      out.push(...page.results);
      cursor = page.nextCursor;
    } while (cursor);
    return out;
  },
  async openToken(id, subjectHash) {
    await kvs.entity<TokenRow>(TOKEN_ENTITY).set(id, { subjectHash, usedAt: 0 });
  },
  async readRequestRow(subjectHash) {
    const row = await kvs.entity<RequestEntityRow>(REQUEST_ENTITY).get(subjectHash);
    if (!row) return undefined;
    const prior: unknown = JSON.parse(row.prior);
    // Fail closed on a malformed row: throwing makes the sign page report an error, nothing signed.
    if (!Array.isArray(prior) || !prior.every(p => typeof p === 'string') || !Number.isInteger(row.version)) {
      throw new Error('Oppu: malformed request row');
    }
    return { version: row.version, prior, done: row.done === 1 };
  },
  async putRequestRow(subjectHash, row) {
    await kvs.entity<RequestEntityRow>(REQUEST_ENTITY).set(subjectHash, toEntity(row));
  },
  async casRequestRow(subjectHash, expectedVersion, row) {
    const same = new Filter<RequestEntityRow>().and('version', FilterConditions.equalTo(expectedVersion));
    try {
      await kvs.transact()
        .set<RequestEntityRow>(subjectHash, toEntity(row), { entityName: REQUEST_ENTITY, conditions: same })
        .execute();
      return true;
    } catch (e) {
      if (isConditionFailure(e)) return false;
      throw e;
    }
  },
};
