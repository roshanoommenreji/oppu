// Resolver for the Oppu workspace settings page (bitbucket:workspaceSettingsMenuPage). Bitbucket
// shows workspace settings, and so this page and its resolver, only to workspace admins.
// The saved address lives in this app's own storage, which is per workspace installation.
import Resolver from '@forge/resolver';
import { kvs } from '@forge/kvs';
import { validateGateUrl } from './gate-url.js';

const GATE_URL_KEY = 'gateUrl';
const resolver = new Resolver();

// Only whether one is saved: the page never echoes the stored address back.
resolver.define('getGateStatus', async () => {
  try {
    const v = await kvs.get(GATE_URL_KEY);
    return { saved: validateGateUrl(v).ok, envFallback: Boolean(process.env.OPPU_GATE_URL) };
  } catch {
    return { saved: false, envFallback: Boolean(process.env.OPPU_GATE_URL) };
  }
});

resolver.define('saveGateUrl', async ({ payload }) => {
  const v = validateGateUrl(payload?.url);
  if (!v.ok) return { ok: false, message: `Oppu: ${v.message}` };
  try {
    await kvs.set(GATE_URL_KEY, v.url);
    return { ok: true, message: 'Oppu: gate address saved. Merge checks now ask this gate.' };
  } catch {
    return { ok: false, message: 'Oppu: could not save the gate address.' };
  }
});

export const handler = resolver.getDefinitions();
