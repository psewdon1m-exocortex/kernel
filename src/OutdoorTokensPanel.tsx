import { useEffect, useState } from "react";
import { api } from "./api";
import { ConfirmDialog, Modal } from "./components";

type OutdoorPreset = { id: "pluto-v1" | "neptune-v1" | "hyperion-v1"; label: string; description: string };
type OutdoorToken = { id: string; name: string; enabled: boolean; preset: OutdoorPreset["id"] };
export function OutdoorTokensPanel() {
  const [tokens, setTokens] = useState<OutdoorToken[]>([]);
  const [presets, setPresets] = useState<OutdoorPreset[]>([]);
  const [name, setName] = useState("");
  const [preset, setPreset] = useState<OutdoorPreset["id"]>("hyperion-v1");
  const [secret, setSecret] = useState<string>();
  const [issuedPreset, setIssuedPreset] = useState<OutdoorPreset["id"]>();
  const [candidate, setCandidate] = useState<OutdoorToken>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const load = async () => { const result = await api<{ tokens: OutdoorToken[]; presets: OutdoorPreset[] }>("/api/outdoor-tokens"); setTokens(result.tokens); setPresets(result.presets); };
  useEffect(() => { void load().catch(() => setError("Outdoor tokens could not be loaded.")); }, []);
  const issue = async (id?: string) => {
    setPending(true); setError("");
    try {
      const result = await api<OutdoorToken & { token: string }>(id ? `/api/outdoor-tokens/${encodeURIComponent(id)}/rotate` : "/api/outdoor-tokens", { method: "POST", body: JSON.stringify(id ? {} : { name, preset }) });
      setSecret(result.token); setIssuedPreset(result.preset); setName(""); await load();
    } catch { setError("Outdoor token could not be issued."); }
    finally { setPending(false); }
  };
  const revoke = async () => {
    if (!candidate) return;
    setPending(true); setError("");
    try { await api(`/api/outdoor-tokens/${encodeURIComponent(candidate.id)}`, { method: "DELETE" }); setCandidate(undefined); await load(); }
    catch { setError("Outdoor token could not be revoked."); }
    finally { setPending(false); }
  };
  return <div className="settings-group outdoor-tokens">
    <h3>Outdoor service tokens</h3>
    <p>External clients receive only the discovery keys required by their selected application. Issue one token per installation.</p>
    <form onSubmit={event => { event.preventDefault(); void issue(); }}><label>Token name<input value={name} onChange={event => setName(event.target.value)} maxLength={80} required /></label><label>Token preset<select aria-label="Token preset" value={preset} onChange={event => setPreset(event.target.value as OutdoorPreset["id"])}>{presets.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}</select></label><button disabled={pending} type="submit">Create token</button></form>
    {error ? <p role="alert">{error}</p> : null}
    {tokens.map(token => <div className="outdoor-token" key={token.id}><strong>{token.name}</strong><span>{presets.find(option => option.id === token.preset)?.label ?? token.preset}</span><span>{token.enabled ? "Active" : "Revoked"}</span><div className="dialog-actions"><button type="button" disabled={pending || !token.enabled} onClick={() => void issue(token.id)}>Rotate token</button><button className="danger" type="button" disabled={pending || !token.enabled} onClick={() => setCandidate(token)}>Revoke</button></div></div>)}
    {secret ? <Modal title="Outdoor service token" onClose={() => { setSecret(undefined); setIssuedPreset(undefined); }}><p>Copy this token into {issuedPreset === "neptune-v1" ? "the compatible Windows client" : issuedPreset === "hyperion-v1" ? "Hyperion for Windows" : "Pluto TUI"}. It is shown only once.</p><label>Outdoor service token<textarea aria-label="Outdoor service token" readOnly value={secret} spellCheck={false} /></label><button type="button" onClick={() => { setSecret(undefined); setIssuedPreset(undefined); }}>Done</button></Modal> : null}
    {candidate ? <ConfirmDialog title={`Revoke ${candidate.name}?`} message="This agent will lose access to Kernel discovery and release information." detail="Saturn pipeline access is managed separately in Synchronization." confirmLabel="Revoke token" pending={pending} onConfirm={() => void revoke()} onClose={() => setCandidate(undefined)} /> : null}
  </div>;
}
