import { useEffect, useRef, useState } from "react";

type Graph = { elements: unknown[]; lines: unknown[]; viewport: { x: number; y: number; zoom: number } };
export type SchemeProject = { format: "forge-scheme"; schemaVersion: 1; document: Graph };
export type SchemeArtifact = { version: string; tag: string | null; digest: string; protocol: 1 };

export function SchemeFrame({ artifact, initial, title, onChange, onEscape }: {
  artifact: SchemeArtifact;
  initial: SchemeProject;
  title: string;
  onChange(project: SchemeProject): void;
  onEscape?(): void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const connection = useRef<MessagePort | null>(null);
  const timeout = useRef(0);
  const [failed, setFailed] = useState(false);
  const change = useRef(onChange);
  const escape = useRef(onEscape);
  const document = useRef(initial.document);
  useEffect(() => { change.current = onChange; }, [onChange]);
  useEffect(() => { escape.current = onEscape; }, [onEscape]);
  useEffect(() => () => {
    connection.current?.close();
    window.clearTimeout(timeout.current);
  }, []);

  function connect() {
    if (!frame.current?.contentWindow) return;
    setFailed(false);
    connection.current?.close();
    window.clearTimeout(timeout.current);
    const channel = new MessageChannel();
    connection.current = channel.port1;
    timeout.current = window.setTimeout(() => setFailed(true), 8000);
    let ready = false;
    channel.port1.onmessage = ({ data }) => {
      if (!ready && data?.type === "ready" && data.protocol === artifact.protocol) {
        ready = true;
        channel.port1.postMessage({ type: "initialize", document: document.current });
        return;
      }
      if (!ready) return;
      if (data?.type === "escape") {
        escape.current?.();
        return;
      }
      const graph = data?.document;
      if (data?.type === "document" && Array.isArray(graph?.elements) && Array.isArray(graph.lines) && graph.viewport) {
        window.clearTimeout(timeout.current);
        change.current({ format: "forge-scheme", schemaVersion: 1, document: graph });
      }
    };
    frame.current.contentWindow.postMessage({ protocol: artifact.protocol }, "*", [channel.port2]);
  }

  return <>
    {failed && <p role="alert">Scheme editor could not start. Reopen it or check the selected version in Settings.</p>}
    <iframe ref={frame} title={title} className="scheme-editor-frame" sandbox="allow-scripts"
      src={`/api/topology/editor/frame/${artifact.digest}`} onLoad={connect} />
  </>;
}
