import { useEffect, useState } from "react";
import { api } from "./api";
import { ConfirmDialog } from "./components";
import { SchemeFrame, type SchemeArtifact, type SchemeProject } from "./SchemeFrame";

const endpoint = "/api/topology/editor";
const empty: SchemeProject = { format: "forge-scheme", schemaVersion: 1, document: { elements: [], lines: [], viewport: { x: 0, y: 0, zoom: 1 } } };
type Action = "activate" | "rollback";
type Status = {
  active: SchemeArtifact;
  previous: SchemeArtifact | null;
  staged: SchemeArtifact | null;
  updatesConfigured: boolean;
  outcome: { action: string; status: string; message?: string; version?: string; tag?: string } | null;
};

export function SchemeUpdateSettings() {
  const [state, setState] = useState<Status>();
  const [releases, setReleases] = useState<SchemeArtifact[]>([]);
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState<SchemeProject>();
  const [confirm, setConfirm] = useState<Action>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const load = async () => setState(await api<Status>(endpoint));

  useEffect(() => {
    void api<Status>(endpoint).then(setState).catch((failure: Error) => setError(failure.message));
  }, []);

  async function run(action: "check" | "stage" | Action) {
    setPending(true);
    setError("");
    setMessage("");
    try {
      if (action === "check") {
        const result = await api<{ versions: SchemeArtifact[]; rejected: number }>(`${endpoint}/check`, { method: "POST" });
        setReleases(result.versions);
        setSelected(result.versions[0]?.tag ?? "");
        if (!result.versions.length) setMessage("No compatible Scheme updates found.");
        if (result.rejected) setError(`${result.rejected} release(s) could not be verified.`);
      } else if (action === "stage") {
        const release = releases.find((item) => item.tag === selected);
        if (!release) return;
        setPreview(undefined);
        setState(await api<Status>(`${endpoint}/stage`, { method: "POST", body: JSON.stringify(release) }));
      } else {
        const artifact = action === "activate" ? state?.staged : state?.previous;
        if (!artifact || !state) return;
        setState(await api<Status>(`${endpoint}/${action}`, {
          method: "POST", body: JSON.stringify({ digest: artifact.digest, activeDigest: state.active.digest, preview }),
        }));
        setPreview(undefined);
        setReleases([]);
        setSelected("");
        setConfirm(undefined);
      }
    } catch (failure) {
      setError((failure as Error).message);
      try { await load(); } catch { /* Keep the last known versions visible. */ }
    } finally {
      setPending(false);
    }
  }

  const busy = pending || state?.outcome?.status === "running";
  const target = confirm === "activate" ? state?.staged : state?.previous;
  return <div className="settings-content">
    <div className="settings-group scheme-settings">
      <p>Active Scheme version <strong>{state?.active.version ?? "Loading…"}</strong></p>
      <p>Previous Scheme version <strong>{state?.previous?.version ?? "None"}</strong></p>
      {state && !state.updatesConfigured && <p>Set the trusted Forge release public key to enable update checks.</p>}
      {error && <p role="alert">{state?.outcome?.message ?? error}</p>}
      {message && <p role="status">{message}</p>}
      {state?.outcome && !error && <p role="status">{state.outcome.message ?? `${state.outcome.action}: ${state.outcome.status}${state.outcome.version ? ` (${state.outcome.version})` : ""}`}</p>}
      <div className="topology-actions">
        <button type="button" className="section-action" disabled={!state?.updatesConfigured || busy} onClick={() => void run("check")}>Check for Scheme updates</button>
        <button type="button" className="section-action" disabled={!state?.previous || busy} onClick={() => setConfirm("rollback")}>Roll back Scheme</button>
        {state?.outcome?.status === "running" && <button type="button" onClick={() => void load().catch((failure: Error) => setError(failure.message))}>Refresh status</button>}
      </div>
      {releases.length > 0 && <div className="topology-actions">
        <label>Available Scheme version <select value={selected} onChange={(event) => setSelected(event.target.value)}>
          {releases.map((release) => <option key={release.tag} value={release.tag ?? ""}>{release.version} ({release.tag})</option>)}
        </select></label>
        <button type="button" className="section-action" disabled={!selected || busy} onClick={() => void run("stage")}>Stage Scheme version</button>
      </div>}
      {state?.staged && <div className="scheme-preview">
        <p>Right-click the preview canvas and add an element to verify Scheme {state.staged.version} before activating it.</p>
        <SchemeFrame key={`${state.staged.digest}-${state.outcome?.tag ?? ""}`} title="Scheme update preview"
          artifact={state.staged} initial={empty} onChange={setPreview} />
        <button type="button" className="section-action" disabled={!preview?.document.elements.length || busy}
          onClick={() => setConfirm("activate")}>Activate Scheme</button>
      </div>}
      {confirm && target && <ConfirmDialog title={confirm === "activate" ? "Activate Scheme" : "Roll back Scheme"}
        message={`Select Scheme ${target.version}?`} confirmLabel={confirm === "activate" ? "Activate" : "Roll back"}
        detail={error || "Topology Map will reopen with the selected editor and keep its saved revisions."}
        pending={pending} onConfirm={() => void run(confirm)} onClose={() => setConfirm(undefined)} />}
    </div>
  </div>;
}
