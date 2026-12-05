// Forge web trigger for the merge gate. Forge-only code lives here; the decision is in gate-core.
import { decide } from './gate-core';
import { signatureStore } from './kvs-store';

export async function gate(request: { body?: string } | undefined) {
  const answer = await decide(request?.body, signatureStore, Date.now()).catch(() => ({
    pass: false,
    reason: 'Oppu: gate error, so the merge waits',
  }));
  return {
    statusCode: 200,
    headers: { 'Content-Type': ['application/json'] },
    body: JSON.stringify(answer),
  };
}
