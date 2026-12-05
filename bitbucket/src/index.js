// Oppu's Bitbucket merge check (spike). It asks the Jira-side Oppu app, through its web trigger,
// whether this pull request may merge. The gate lives outside the agent: an agent that never
// called Oppu still can't merge, because this check runs on every push and merge attempt.
// The web trigger URL comes from the Forge variable OPPU_GATE_URL, so no address is committed.
export const run = async (event) => {
  const url = process.env.OPPU_GATE_URL;
  if (!url) return { success: false, message: 'Oppu: gate URL not configured' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pullRequestId: event?.pullrequest?.id ?? null }),
    });
    const answer = await res.json();
    return answer.pass
      ? { success: true, message: 'Oppu: signed' }
      : { success: false, message: `Oppu: ${answer.reason || 'not signed'}` };
  } catch {
    // No answer means no merge: fail closed.
    return { success: false, message: 'Oppu: could not reach the gate, so the merge waits' };
  }
};
