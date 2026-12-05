// Forge handlers for the sign-off MCP tools. Forge-only code lives here; logic is in signoff-core.
// Identity comes from context.principal.accountId, which the platform sets for the signed-in user
// of the MCP session. It is never read from the tool input.
import { kvs } from '@forge/kvs';
import { requestSignoff, sign, seedDemo, type KeyValueStore } from './signoff-core';

const store: KeyValueStore = {
  async get<T>(key: string) { return (await kvs.get<T>(key)) ?? undefined; },
  async set(key, value) { await kvs.set(key, value as never); },
};

type Ctx = { principal?: { accountId?: string } } | undefined;
const callerOf = (payload: Record<string, unknown> | undefined, context: Ctx): string | null =>
  context?.principal?.accountId
  ?? (payload?.context as Ctx)?.principal?.accountId
  ?? null;
const inputs = (payload: Record<string, unknown> | undefined) => payload ?? {};
const failSafe = () => ({ ok: false, reason: 'error', message: 'Oppu: internal error, nothing was signed.' });

export async function requestSignoffTool(payload: Record<string, unknown> | undefined, context: Ctx) {
  return requestSignoff(inputs(payload), callerOf(payload, context), store, Date.now()).catch(failSafe);
}

export async function signTool(payload: Record<string, unknown> | undefined, context: Ctx) {
  const id = callerOf(payload, context);
  // Every MCP call arrives as the signed-in human. A caller that declares itself an agent is refused.
  const isAgent = typeof payload?.agent === 'string' && payload.agent.trim() !== '';
  return sign(inputs(payload), id ? { accountId: id, isAgent } : null, store, Date.now()).catch(failSafe);
}

export async function seedDemoTool(payload: Record<string, unknown> | undefined, context: Ctx) {
  const enabled = process.env.OPPU_DEMO_SEED === 'on';
  return seedDemo(inputs(payload), callerOf(payload, context), store, Date.now(), enabled).catch(failSafe);
}
