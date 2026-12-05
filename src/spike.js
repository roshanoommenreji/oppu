// Spike for the go/no-go gate: the smallest possible Forge function behind an MCP tool.
// It proves that an agent calling Oppu from outside Atlassian arrives as a real, known person.
// The account ID is read from the context the platform gives every function, never from input.
export function hello(payload, context) {
  const accountId = context && context.principal ? context.principal.accountId : null;
  return { accountId };
}

// Spike web trigger: the Jira-side door the Bitbucket merge check knocks on.
// For the spike it always says "not signed", so the PR must be blocked.
export function gate() {
  return {
    statusCode: 200,
    headers: { 'Content-Type': ['application/json'] },
    body: JSON.stringify({ pass: false, reason: 'spike: no signature yet' }),
  };
}

// Spike merge check: asks the web trigger and turns its answer into Bitbucket's format.
// The URL comes from a Forge variable (OPPU_GATE_URL), so no site address is committed.
// If the trigger can't be reached, the check fails closed: no answer means no merge.
export async function mergeCheck() {
  const url = process.env.OPPU_GATE_URL;
  if (!url) return { success: false, message: 'Oppu: gate URL not configured' };
  try {
    const res = await fetch(url, { method: 'POST' });
    const answer = await res.json();
    return answer.pass
      ? { success: true, message: 'Oppu: signed' }
      : { success: false, message: `Oppu: ${answer.reason || 'not signed'}` };
  } catch (e) {
    return { success: false, message: 'Oppu: could not reach the gate, so the merge waits' };
  }
}
