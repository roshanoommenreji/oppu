// Forge handlers for the sign-off MCP tools. Forge-only code lives here; logic is in signoff-core.
// Identity comes from context.principal.accountId, which the platform sets for the signed-in user
// of the MCP session. It is never read from the tool input.
//
// There is deliberately no `sign` MCP tool: an MCP call carries the human's identity even when an
// agent makes it. Humans sign on the Jira sign-off page (sign-page.ts).
import { requestSignoff, seedDemo } from './signoff-core';
import { keyValueStore as store } from './kvs-store';

type Ctx = { principal?: { accountId?: string } } | undefined;
const callerOf = (payload: Record<string, unknown> | undefined, context: Ctx): string | null =>
  context?.principal?.accountId
  ?? (payload?.context as Ctx)?.principal?.accountId
  ?? null;
const inputs = (payload: Record<string, unknown> | undefined) => {
  const { context: _ignored, ...rest } = payload ?? {};
  return rest;
};
const failSafe = (e: unknown) => { console.error('oppu tool failed:', e instanceof Error ? `${e.name}: ${e.message}` : String(e)); return ({ ok: false, reason: 'error', message: 'Oppu: internal error, nothing was signed.' }); };

export async function requestSignoffTool(payload: Record<string, unknown> | undefined, context: Ctx) {
  return requestSignoff(inputs(payload), callerOf(payload, context), store, Date.now()).catch(failSafe);
}

export async function seedDemoTool(payload: Record<string, unknown> | undefined, context: Ctx) {
  const enabled = process.env.OPPU_DEMO_SEED === 'on';
  return seedDemo(inputs(payload), callerOf(payload, context), store, Date.now(), enabled).catch(failSafe);
}
