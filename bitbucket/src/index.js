// Oppu's Bitbucket merge check. It asks the Jira-side Oppu app, through its web trigger,
// whether this pull request may merge. The gate lives outside the agent: an agent that never
// called Oppu still can't merge, because this check runs on every push and merge attempt.
// The web trigger URL is the address a workspace admin pasted in Oppu settings (app storage),
// else the Forge variable OPPU_GATE_URL, so no address is committed. Neither: fail closed.
//
// The mergeCheck payload carries only uuids and the PR id, so the exact head commit (full
// 40-char hash) and the repository full name are read from the Bitbucket REST API as the app.
// Any gap or error means no merge: fail closed.
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { chooseGateUrl, NOT_SET } from './gate-url.js';

export const GATE_URL_KEY = 'gateUrl';

const wait = (message) => ({ success: false, message: `Oppu: ${message}` });

async function getJson(path) {
  const res = await api.asApp().requestBitbucket(path);
  if (!res.ok) throw new Error(`bitbucket ${res.status}`);
  return res.json();
}

export const run = async (event) => {
  let stored;
  try { stored = await kvs.get(GATE_URL_KEY); } catch { stored = undefined; }
  const url = chooseGateUrl(stored, process.env.OPPU_GATE_URL);
  if (!url) return { success: false, message: NOT_SET };
  const ws = event?.workspace?.uuid;
  const repo = event?.repository?.uuid;
  const prId = event?.pullrequest?.id;
  if (!ws || !repo || !Number.isInteger(prId)) return wait('incomplete merge check event, so the merge waits');

  let headCommit, repository;
  try {
    const pr = await getJson(route`/2.0/repositories/${ws}/${repo}/pullrequests/${prId}`);
    repository = pr?.destination?.repository?.full_name;
    const shortHead = pr?.source?.commit?.hash;
    // The PR object gives a short hash; the PR's commit list (newest first) gives the full one.
    const commits = await getJson(route`/2.0/repositories/${ws}/${repo}/pullrequests/${prId}/commits?pagelen=1`);
    headCommit = commits?.values?.[0]?.hash;
    if (typeof headCommit !== 'string' || typeof shortHead !== 'string' || !headCommit.startsWith(shortHead)) {
      return wait('could not pin the head commit, so the merge waits');
    }
    if (typeof repository !== 'string') return wait('could not read the repository, so the merge waits');
  } catch {
    return wait('could not read the pull request, so the merge waits');
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // trigger tells the gate whether this is the real merge (on-merge: the signature is used up)
      // or a pre-merge check (on-code-pushed: read only).
      body: JSON.stringify({ headCommit, repository, pullRequestId: prId, trigger: triggerOf(event) }),
    });
    const answer = await res.json();
    return answer?.pass === true
      ? { success: true, message: 'Oppu: signed' }
      : { success: false, message: answer?.reason ? String(answer.reason) : 'Oppu: not signed' };
  } catch {
    // No answer means no merge: fail closed.
    return wait('could not reach the gate, so the merge waits');
  }
};

// Bitbucket sends trigger as an object ({ type }). Its docs' on-merge example still says
// "on-code-pushed" but adds mergeProperties, which only on-merge checks carry, so either counts.
function triggerOf(event) {
  if (event?.mergeProperties) return 'on-merge';
  const t = event?.trigger;
  return typeof t === 'string' ? t : (typeof t?.type === 'string' ? t.type : null);
}
