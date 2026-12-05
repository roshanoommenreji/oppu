// Resolver for the human-only Jira sign-off page (jira:globalPage). The signer is the Jira user
// viewing the page: req.context.accountId, set by the platform. Nothing in the payload names the
// signer. The tier, passport, two-person and not-the-director rules are signoff-core's.
import Resolver from '@forge/resolver';
import { listSignable, sign } from './signoff-core';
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

export const handler = resolver.getDefinitions();
