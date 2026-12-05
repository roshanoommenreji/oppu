// Oppu sign-off page (Jira global page, UI Kit). A human sees the merges they may sign and signs
// one with a button. The resolver takes the signer from the platform context, not from this page.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Heading, SectionMessage, Stack, Text, Code, Textfield, Select, Label,
} from '@forge/react';
import { invoke } from '@forge/bridge';

interface Pending {
  commit: string; repository: string; pullRequestId: number; agentName: string;
  tier: number; reasons: string[]; signedSoFar: number; expiresAt: number;
}
interface SignResult { ok: boolean; message: string }

const TIERS = [0, 1, 2].map(t => ({ label: `Tier ${t}`, value: String(t) }));

// Shown only to Jira site admins. The resolver re-checks admin on every call; this is cosmetics.
const DemoSetup = () => {
  const [gate, setGate] = useState<string | null>(null);
  useEffect(() => { void invoke<string | null>('gateAddress').then(r => setGate(typeof r === 'string' ? r : null)).catch(() => setGate(null)); }, []);
  const [agent, setAgent] = useState('claude-code');
  const [repository, setRepository] = useState('oppu-demo/oppu-demo');
  const [tier, setTier] = useState('1');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<SignResult | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      setNote(await invoke<SignResult>('setupDemo', { agent, repository, mergeTier: Number(tier) }) as SignResult);
    } catch {
      setNote({ ok: false, message: 'Oppu: could not reach the app, nothing was set up.' });
    }
    setBusy(false);
  };
  return (
    <Stack space="space.100">
      <Heading size="small">Demo setup (Jira admins)</Heading>
      <Text>Registers a passport for the agent, owned and directed by you, and sets the repository to dev, not sensitive.</Text>
      {gate && (
        <Stack space="space.050">
          <Label labelFor="oppu-gate-address">Gate address for Bitbucket</Label>
          <Textfield id="oppu-gate-address" value={gate} isReadOnly />
          <Text>Copy this and paste it in Bitbucket: workspace settings → Oppu → Gate address → Save.</Text>
        </Stack>
      )}
      <Label labelFor="oppu-agent">Agent name</Label>
      <Textfield id="oppu-agent" value={agent} onChange={e => setAgent(e.target.value)} />
      <Label labelFor="oppu-repo">Repository (workspace/repo)</Label>
      <Textfield id="oppu-repo" value={repository} onChange={e => setRepository(e.target.value)} />
      <Label labelFor="oppu-tier">Merge tier</Label>
      <Select inputId="oppu-tier" options={TIERS} value={TIERS.find(t => t.value === tier)}
        onChange={(o: { value: string } | null) => o && setTier(o.value)} />
      {note && (
        <SectionMessage appearance={note.ok ? 'success' : 'error'}>
          <Text>{note.message}</Text>
        </SectionMessage>
      )}
      <Button appearance="primary" isDisabled={busy} onClick={() => void run()}>
        {busy ? 'Setting up…' : 'Set up demo'}
      </Button>
    </Stack>
  );
};

const App = () => {
  const [admin, setAdmin] = useState(false);
  const [items, setItems] = useState<Pending[] | null>(null);
  const [note, setNote] = useState<SignResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => invoke<Pending[]>('listPending').then(r => setItems(r as Pending[])).catch(() => setItems([]));
  useEffect(() => { void load(); }, []);
  // No catch: an uncaught NEEDS_AUTHENTICATION_ERR is what makes Forge show the one-time "Allow access" prompt.
  useEffect(() => { void invoke<boolean>('isAdmin').then(r => setAdmin(r === true)); }, []);

  const signOne = async (p: Pending) => {
    const id = `${p.repository}#${p.pullRequestId}`;
    setBusy(id);
    try {
      const r = await invoke<SignResult>('sign', {
        commit: p.commit, repository: p.repository, pullRequestId: p.pullRequestId,
      });
      setNote(r as SignResult);
    } catch {
      setNote({ ok: false, message: 'Oppu: could not reach the app, nothing was signed.' });
    }
    setBusy(null);
    await load();
  };

  return (
    <Stack space="space.200">
      <Text>Merges waiting for your signature. Each signature is valid once, for one exact commit, repository and pull request.</Text>
      {note && (
        <SectionMessage appearance={note.ok ? 'success' : 'error'}>
          <Text>{note.message}</Text>
        </SectionMessage>
      )}
      {items === null && <Text>Loading…</Text>}
      {items !== null && items.length === 0 && <Text>Nothing is waiting for your signature.</Text>}
      {(items ?? []).map(p => {
        const id = `${p.repository}#${p.pullRequestId}`;
        return (
          <Stack key={`${id}@${p.commit}`} space="space.050">
            <Heading size="small">{`${p.repository} PR #${p.pullRequestId} (tier ${p.tier})`}</Heading>
            <Text>Commit <Code>{p.commit}</Code></Text>
            <Text>{`Agent ${p.agentName}. ${p.reasons.join('; ')}. Signatures so far: ${p.signedSoFar}.`}</Text>
            <Button appearance="primary" isDisabled={busy !== null} onClick={() => void signOne(p)}>
              {busy === id ? 'Signing…' : 'Sign'}
            </Button>
          </Stack>
        );
      })}
      {admin && <DemoSetup />}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
