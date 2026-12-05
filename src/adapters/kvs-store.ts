// Forge KVS bindings shared by the gate, the MCP tools and the sign-off page. Forge-only code.
//
// Atomic consume. @forge/kvs 2.x `transact()` accepts conditions only on custom-entity
// operations, so each issued token also gets one `oppu-token` entity row { subjectHash, usedAt: 0 }
// (openToken). The on-merge consume is one transaction: set the row to usedAt=<now> on condition
// usedAt == 0, and write the updated `sig:` list. If another merge already set it, the condition
// fails, the whole transaction fails, and nothing is written.
import { kvs, Filter, FilterConditions, WhereConditions } from '@forge/kvs';
import type { SignatureStore } from './gate-core';
import type { KeyValueStore } from './signoff-core';
import type { TokenRecord } from '../core/types';

export const TOKEN_ENTITY = 'oppu-token';
interface TokenRow { subjectHash: string; usedAt: number }

export const signatureStore: SignatureStore = {
  async load(key) {
    return (await kvs.get<TokenRecord[]>(key)) ?? [];
  },
  async consume(key, records, tokenId, usedAt) {
    const unused = new Filter<TokenRow>().and('usedAt', FilterConditions.equalTo(0));
    const hash = records.find(t => t.id === tokenId)?.subjectHash ?? '';
    try {
      await kvs.transact()
        .set<TokenRow>(tokenId, { subjectHash: hash, usedAt }, { entityName: TOKEN_ENTITY, conditions: unused })
        .set(key, records)
        .execute();
      return true;
    } catch (e) {
      // A failed condition is the lost race; anything else is a store failure (the caller waits either way).
      if (/condition/i.test(String((e as { code?: string })?.code ?? '') + String((e as Error)?.message ?? ''))) return false;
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
};
