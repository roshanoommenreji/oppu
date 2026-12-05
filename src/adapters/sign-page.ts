// Resolver for the human-only Jira sign-off page (jira:globalPage). The signer is the Jira user
// viewing the page: req.context.accountId, set by the platform. Nothing in the payload names the
// signer. The tier, passport, two-person and not-the-director rules are signoff-core's.
import Resolver from '@forge/resolver';
import api, { route, webTrigger } from '@forge/api';
import { adminSetupDemo, listSignable, sign } from './signoff-core';
import { keyValueStore as store } from './kvs-store';

const resolver = new Resolver();
const failSafe = () => ({ ok: false, reason: 'error', message: 'Oppu: internal error, nothing was signed.' });

resolver.define('listPending', async ({ context }) => {
  const id = typeof context?.accountId === 'string' ? context.accountId : '';
  return listSignable(id, store, Date.now()).catch(() => []);
});

resolver.define('sign', async ({ payload, context }) => {
  const id = typeof context?.accountId === 'string' ? context.accountId : '';
  const p = (payload ?? {}) as Record<string, unknown>;
  const subject = { commit: p.commit, repository: p.repository, pullRequestId: p.pullRequestId };
  return sign(subject, id ? { accountId: id, isAgent: false } : null, store, Date.now()).catch(failSafe);
});

// Jira site admin = the global ADMINISTER permission, asked of Jira as the viewing user.
// Any failure counts as not admin.
async function isJiraAdmin(): Promise<boolean> {
  try {
    const r = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
    if (!r.ok) { console.error('oppu isAdmin: Jira answered', r.status); return false; }
    const body = (await r.json()) as { permissions?: { ADMINISTER?: { havePermission?: boolean } } };
    return body.permissions?.ADMINISTER?.havePermission === true;
  } catch (e) {
    // Forge turns this error into the user's one-time "Allow access" prompt, so let it through.
    if (/NEEDS_AUTHENTICATION_ERR/.test(`${(e as Error)?.name ?? ''} ${(e as Error)?.message ?? ''} ${(e as { code?: string })?.code ?? ''}`)) throw e;
    console.error('oppu isAdmin failed:', e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    return false;
  }
}

resolver.define('isAdmin', async () => isJiraAdmin());

// This installation's gate web trigger URL, for the Bitbucket app's settings. Admins only: the
// URL is unauthenticated by design (the gate checks signatures), but there is no reason to hand it
// to every Jira user. Null for anyone else or on any failure.
resolver.define('gateAddress', async ({ context }) => {
  const id = typeof context?.accountId === 'string' ? context.accountId : '';
  if (!id || !(await isJiraAdmin())) return null;
  try { return await webTrigger.getUrl('oppu-gate'); } catch { return null; }
});

resolver.define('setupDemo', async ({ payload, context }) => {
  const id = typeof context?.accountId === 'string' ? context.accountId : '';
  const p = (payload ?? {}) as Record<string, unknown>;
  const input = { agent: p.agent, repository: p.repository, mergeTier: p.mergeTier };
  const admin = id ? await isJiraAdmin() : false;
  return adminSetupDemo(input, id || null, admin, store, Date.now())
    .catch(() => ({ ok: false, reason: 'error', message: 'Oppu: internal error, demo setup did not finish.' }));
});

export const handler = resolver.getDefinitions();
