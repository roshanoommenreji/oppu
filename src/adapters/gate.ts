// Forge web trigger for the merge gate. Forge-only code lives here; the decision is in gate-core.
import { kvs } from '@forge/kvs';
import { decide, type SignatureStore } from './gate-core';
import type { TokenRecord } from '../core/types';

const kvsStore: SignatureStore = {
  async load(key) {
    const v = await kvs.get<TokenRecord[]>(key);
    return v ?? [];
  },
  async save(key, records) {
    await kvs.set(key, records);
  },
};

export async function gate(request: { body?: string } | undefined) {
  const answer = await decide(request?.body, kvsStore, Date.now()).catch(() => ({
    pass: false,
    reason: 'Oppu: gate error, so the merge waits',
  }));
  return {
    statusCode: 200,
    headers: { 'Content-Type': ['application/json'] },
    body: JSON.stringify(answer),
  };
}
