// Oppu workspace settings (UI Kit). A workspace admin pastes the gate address shown on the
// Oppu sign-off page in their Jira. The resolver validates it again before saving.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Heading, Label, SectionMessage, Stack, Text, Textfield } from '@forge/react';
import { invoke } from '@forge/bridge';

const App = () => {
  const [status, setStatus] = useState(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  const load = () => invoke('getGateStatus').then(setStatus).catch(() => setStatus(null));
  useEffect(() => { void load(); }, []);

  const save = async () => {
    setBusy(true);
    try {
      const r = await invoke('saveGateUrl', { url });
      setNote(r);
      if (r?.ok) setUrl('');
    } catch {
      setNote({ ok: false, message: 'Oppu: could not reach the app, nothing was saved.' });
    }
    setBusy(false);
    await load();
  };

  return (
    <Stack space="space.100">
      <Heading size="medium">Oppu gate address</Heading>
      <Text>In Jira, open Apps → Oppu sign-off. Under Demo setup, copy "Gate address for Bitbucket" and paste it here. The Oppu signature merge check asks that gate.</Text>
      {status && (
        <Text>{status.saved ? 'A gate address is saved.' : 'No gate address is saved yet.'}</Text>
      )}
      <Label labelFor="oppu-gate-url">Gate address</Label>
      <Textfield id="oppu-gate-url" value={url} placeholder="https://…" onChange={e => setUrl(e.target.value)} />
      {note && (
        <SectionMessage appearance={note.ok ? 'success' : 'error'}>
          <Text>{note.message}</Text>
        </SectionMessage>
      )}
      <Button appearance="primary" isDisabled={busy || !url.trim()} onClick={() => void save()}>
        {busy ? 'Saving…' : 'Save'}
      </Button>
    </Stack>
  );
};

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
