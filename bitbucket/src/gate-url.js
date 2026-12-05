// Pure helpers for the gate address: which Jira-side Oppu web trigger the merge check asks.
// A Forge web trigger URL is per installation, so each workspace admin pastes the address their
// own Jira shows. Only Forge web trigger hosts are accepted, and they match the manifest egress.

export const NOT_SET = 'Oppu: gate address not set. A workspace admin must paste it in Oppu settings.';

// Forge web trigger hosts: <id>.hello.atlassian-dev.net (development and staging),
// <id>.hello.atlassian.net (production, urlFormat v1) and <id>.webtrigger.atlassian.app (v2).
const HOST_SUFFIXES = ['.atlassian-dev.net', '.atlassian.net', '.atlassian.app'];

export function validateGateUrl(input) {
  if (typeof input !== 'string') return { ok: false, message: 'Paste the gate address.' };
  const text = input.trim();
  let u;
  try { u = new URL(text); } catch { return { ok: false, message: 'That is not a web address.' }; }
  if (u.protocol !== 'https:') return { ok: false, message: 'The gate address must start with https://.' };
  if (u.username || u.password || u.port) return { ok: false, message: 'The gate address must not carry a user, password or port.' };
  const host = u.hostname.toLowerCase();
  if (!HOST_SUFFIXES.some(s => host.endsWith(s))) {
    return { ok: false, message: 'That is not a Forge web trigger address. Copy it from the Oppu sign-off page in Jira.' };
  }
  if (u.pathname.length < 3) return { ok: false, message: 'The gate address is missing its path.' };
  return { ok: true, url: text };
}

// The stored address wins; the OPPU_GATE_URL Forge variable is the fallback. Null: nothing usable.
export function chooseGateUrl(stored, envUrl) {
  for (const candidate of [stored, envUrl]) {
    const v = validateGateUrl(candidate);
    if (v.ok) return v.url;
  }
  return null;
}
