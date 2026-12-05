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
