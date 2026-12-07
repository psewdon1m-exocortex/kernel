import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { ConfirmDialog, Modal, formatDate, shortHash } from "./components";
import { SchemeFrame, type SchemeArtifact, type SchemeProject } from "./SchemeFrame";
import type { RevisionSummary } from "./types";

type Topology = RevisionSummary & { project: SchemeProject; editor: SchemeArtifact };
type Notify = (message: string, kind?: "success" | "error" | "info") => void;

export function TopologyPage({ notify, focusMode, onFocusModeChange, registerFlush }: {
  notify: Notify;
  focusMode: boolean;
  onFocusModeChange(enabled: boolean): Promise<void>;
  registerFlush(callback: (() => Promise<boolean>) | undefined): void;
}) {
  const [map, setMap] = useState<Topology>();
  const [status, setStatus] = useState("Loading map…");
  const [history, setHistory] = useState<RevisionSummary[]>();
  const [restore, setRestore] = useState<RevisionSummary>();
  const [restorePending, setRestorePending] = useState(false);
  const pending = useRef<SchemeProject | undefined>(undefined);
  const cursor = useRef<Topology | undefined>(undefined);
  const saved = useRef("");
  const timer = useRef(0);
  const writing = useRef<Promise<boolean> | undefined>(undefined);
  const conflicted = useRef(false);

  const exitFocus = useCallback(() => {
    if (focusMode && !history && !restore) void onFocusModeChange(false);
  }, [focusMode, history, restore, onFocusModeChange]);

  useEffect(() => {
    if (!focusMode || history || restore) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.repeat) return;
      if (event.target instanceof Element && event.target.closest("[role='dialog'], input, textarea, select, [contenteditable=true]")) return;
      exitFocus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusMode, history, restore, exitFocus]);

  const load = useCallback(async () => {
    const result = await api<Topology>("/api/topology");
    cursor.current = result;
    pending.current = undefined;
    saved.current = JSON.stringify(result.project);
    conflicted.current = false;
    setMap(result);
    setStatus("Saved");
  }, []);

  useEffect(() => {
    void load().catch((error: Error) => { setStatus("Map unavailable"); notify(error.message, "error"); });
  }, [load, notify]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (writing.current) return writing.current;
    const task = async () => {
      while (pending.current && cursor.current && !conflicted.current) {
        const project = pending.current;
        const serialized = JSON.stringify(project);
        if (serialized === saved.current) {
          pending.current = undefined;
          break;
        }
        const previous = cursor.current;
        setStatus("Saving…");
        try {
          const next = await api<RevisionSummary>("/api/topology", {
            method: "PUT",
            body: JSON.stringify({ project, baseRevision: previous.revision, editorDigest: previous.editor.digest }),
          });
          cursor.current = { ...previous, ...next, project };
          saved.current = serialized;
          if (pending.current === project) pending.current = undefined;
        } catch (error) {
          conflicted.current = error instanceof ApiError && error.status === 409;
          setStatus(conflicted.current ? "Map changed in another tab" : "Save failed");
          notify((error as Error).message, "error");
          return false;
        }
      }
      if (conflicted.current) return false;
      setStatus("Saved");
      return true;
    };
    writing.current = task();
    try { return await writing.current; } finally { writing.current = undefined; }
  }, [notify]);

  useEffect(() => {
    registerFlush(flush);
    function warn(event: BeforeUnloadEvent) {
      if (!pending.current && !writing.current) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      registerFlush(undefined);
      window.removeEventListener("beforeunload", warn);
      window.clearTimeout(timer.current);
    };
  }, [flush, registerFlush]);

  const change = useCallback((project: SchemeProject) => {
    if (JSON.stringify(project) === saved.current && !writing.current) {
      pending.current = undefined;
      window.clearTimeout(timer.current);
      setStatus("Saved");
      return;
    }
    pending.current = project;
    if (conflicted.current) return;
    setStatus("Modified");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 800);
  }, [flush]);

  async function openHistory() {
    if (!await flush()) return;
    try {
      const result = await api<{ versions: RevisionSummary[] }>("/api/topology/versions");
      setHistory(result.versions);
    } catch (error) {
      notify((error as Error).message, "error");
    }
  }

  async function restoreMap() {
    if (!restore || !await flush() || !cursor.current) return;
    setRestorePending(true);
    try {
      await api("/api/topology/restore", {
        method: "POST",
        body: JSON.stringify({ revision: restore.revision, baseRevision: cursor.current.revision, editorDigest: cursor.current.editor.digest }),
      });
      await load();
      setRestore(undefined);
      setHistory(undefined);
      notify("Topology restored as a new revision");
    } catch (error) {
      notify((error as Error).message, "error");
    } finally {
      setRestorePending(false);
    }
  }

  async function refresh() {
    if (pending.current && !window.confirm("Discard unsaved map edits and reload?")) return;
    try { await load(); } catch (error) { notify((error as Error).message, "error"); }
  }

  return <section className="topology-page" aria-label="Topology Map editor">
    <div className="topology-actions topology-map-toolbar">
      <span role="status" className="topology-host-status">{status}</span>
      {map && <>
        <button type="button" aria-label={focusMode ? "Show surrounding interface" : "Hide surrounding interface"}
          aria-pressed={focusMode} onClick={() => void onFocusModeChange(!focusMode)}>Focus {focusMode ? "On" : "Off"}</button>
        <button type="button" onClick={() => void flush()} disabled={conflicted.current}>Save</button>
        <button type="button" onClick={() => void openHistory()} disabled={conflicted.current}>Versions</button>
      </>}
      {(!map || conflicted.current) && <button type="button" onClick={() => void refresh()}>Reload map</button>}
    </div>
    {map && <SchemeFrame key={map.revision + map.editor.digest} title="Topology Map Scheme" artifact={map.editor}
      initial={map.project} onChange={change} onEscape={exitFocus} />}

    {history && <Modal title="Topology versions" width={900} onClose={() => setHistory(undefined)}>
      <div className="version-list">
        {history.map((version) => {
          const active = version.revision === cursor.current?.revision;
          return <div key={version.revision}>
            <span className={active ? "active-tag" : ""}>{active ? "ACTIVE" : version.reason.toUpperCase()}</span>
            <code>{version.revision}</code>
            <span>{shortHash(version.checksum)}</span>
            <time>{formatDate(version.created_at)}</time>
            <button type="button" disabled={restorePending || active} onClick={() => setRestore(version)}>Restore</button>
          </div>;
        })}
      </div>
    </Modal>}
    {restore && <ConfirmDialog title="Restore topology" message={"Revision " + restore.revision + " will be restored."}
      detail="Restore creates a new active revision." confirmLabel="Restore" pending={restorePending}
      onConfirm={() => void restoreMap()} onClose={() => setRestore(undefined)} />}
  </section>;
}
