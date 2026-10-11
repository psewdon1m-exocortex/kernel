import {
  isValidElement,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type UIEvent,
} from "react";
import { SearchField } from "./components";

interface DocumentationSection {
  id: string;
  group: "Get Started" | "Operate" | "Maintain";
  title: string;
  summary: string;
  search: string;
  content: ReactNode;
}

const SECTIONS: DocumentationSection[] = [
  {
    id: "docs-introduction",
    group: "Get Started",
    title: "Introduction",
    summary: "Kernel's role, trust boundaries, and availability behavior inside one Exocortex VPS.",
    search: "purpose passive kernel architecture one vps internal services volt references resolved memory unavailable last-known-good",
    content: (
      <>
        <p>Kernel is the configuration and governance service for one Exocortex VPS. It accepts requests from authenticated operators and internal services and returns versioned data. Its only routine outbound requests are bounded update discovery and allow-listed Dashboard availability probes declared through Register.</p>
        <div className="documentation-note"><strong>Availability rule.</strong> Register publishes only Volt references. Consumers resolve them through Kernel and keep actual values in memory; a fresh start requires both Kernel and Volt to be available. Kernel does not persist or serve last-known-good resolved values.</div>
      </>
    ),
  },
  {
    id: "docs-requirements",
    group: "Get Started",
    title: "System Requirements",
    summary: "Host, reverse-proxy, storage, and browser prerequisites for a supported deployment.",
    search: "requirements docker compose nginx https tls cpu ram disk ports",
    content: (
      <>
        <ul>
          <li>Linux VPS with Docker Engine and Docker Compose v2.</li>
          <li>An HTTPS hostname terminated by the host Nginx reverse proxy.</li>
          <li>A writable persistent data directory for SQLite, revisions, backups, and bounded audit logs.</li>
          <li>A modern browser for the operator interface.</li>
        </ul>
        <p>Only the reverse proxy should expose the public HTTPS endpoint. The application port remains a host-local service port.</p>
      </>
    ),
  },
  {
    id: "docs-installation",
    group: "Get Started",
    title: "Installation",
    summary: "Configure the runtime, start Kernel, and verify the private listener and public route.",
    search: "installation env docker compose nginx access key token",
    content: (
      <>
        <h3>1. Configure Environment</h3>
        <p>Set the operator Access Key, session secret, service token, local application port, canonical public URL, and persistent paths in <code>kernel/.env</code>. Configure the Volt URL and shared Kernel-to-Volt token after login in Settings → Security. During staged migration, an existing password value remains a valid Access Key verifier. TLS certificates and the public SNI belong to the shared host Nginx configuration, not to Kernel.</p>
        <h3>2. Start Kernel</h3>
        <pre>{`cd kernel
docker compose up -d --build
docker compose ps`}</pre>
        <h3>3. Verify</h3>
        <p>Route the Kernel SNI to its loopback port through the shared host Nginx, open the HTTPS hostname, sign in, and confirm that Dashboard telemetry, service availability cards and Register are available.</p>
      </>
    ),
  },
  {
    id: "docs-first-run",
    group: "Get Started",
    title: "First Run",
    summary: "The minimum operator checklist before Kernel is used as an authoritative service.",
    search: "first run appearance credentials register backup documents",
    content: (
      <ol>
        <li>Sign in with the Access Key from the environment.</li>
        <li>Confirm the accent color and Sidebar behavior in Settings. Black, white, success, and danger colors are fixed.</li>
        <li>Create every actual value in Volt, copy its <code>volt://entry-id/value-position</code> reference, and assign that reference to the matching Register key.</li>
        <li>Review the bundled Overview and Constitution. Upload a local revision only when the deployment intentionally maintains an operator-specific document.</li>
        <li>Create and download a complete backup before production use.</li>
      </ol>
    ),
  },
  {
    id: "docs-documents",
    group: "Operate",
    title: "Documents",
    summary: "How bundled and operator-managed Overview and Constitution revisions advance.",
    search: "overview constitution markdown upload revision history restore device",
    content: (
      <>
        <p>Overview and Constitution are human-readable Markdown documents. A Kernel release advances an untouched bundled document as a new immutable revision, while an operator-uploaded active revision is preserved.</p>
        <p>Every bundled update, upload and restore creates a new immutable revision. Restore never overwrites historical content.</p>
      </>
    ),
  },
  {
    id: "docs-register",
    group: "Operate",
    title: "Register",
    summary: "Versioned configuration references, consumer reads, and failure behavior.",
    search: "register key value snapshot etag checksum revision 304 service token",
    content: (
      <>
        <p>Register stores the names and topology of shared configuration, but every stored value is a strict <code>volt://entry-id/value-position</code> reference. Positions are 1-based and follow the current value order in Volt. The referenced value may be marked open or secret in Volt; Kernel resolves both kinds through the same broker path and never persists the resolved result.</p>
        <div className="documentation-table-scroll" tabIndex={0} aria-label="Register consumer behavior table">
          <table className="documentation-table">
            <thead><tr><th>Consumer</th><th>Request behavior</th><th>Failure behavior</th></tr></thead>
            <tbody>
              <tr><td>Operator</td><td>Reads and edits entries through the web interface.</td><td>The UI reports the request error and preserves entered values.</td></tr>
              <tr><td>Internal service</td><td>Reads a reference snapshot, then batch-resolves the keys it needs with the service token.</td><td>May keep an already resolved value in memory, but cannot resolve a fresh process without Kernel and Volt.</td></tr>
            </tbody>
          </table>
        </div>
        <p>A successful edit publishes a new Register revision. A conditional request returns <code>304 Not Modified</code> when the revision has not changed.</p>
      </>
    ),
  },
  {
    id: "docs-topology",
    group: "Operate",
    title: "Topology Map",
    summary: "The Excalidraw architecture workspace, its persistence, and its non-operational boundary.",
    search: "topology map excalidraw conceptual visual canvas shapes arrows text import export save",
    content: (
      <>
        <p>Topology Map is a full-window Excalidraw surface for the human-readable system architecture. It does not discover infrastructure, represent live state, or execute graph elements.</p>
        <ul>
          <li>Use shapes, arrows, lines, freehand drawing, text, frames, and embedded images on the infinite Canvas.</li>
          <li>Use Excalidraw selection, grouping, binding, layers, undo/redo, pan, zoom, and the reusable shape Library.</li>
          <li>Open or save portable <code>.excalidraw</code> files and export the drawing as PNG or SVG from the native menu.</li>
          <li>KERNEL autosaves changed scene data and embedded image bytes as immutable server revisions.</li>
          <li>Use <strong>Grid On</strong> or <strong>Grid Off</strong> to toggle the native Canvas grid. The setting is stored with the topology revision.</li>
          <li>Use <strong>Focus On</strong> to save Sidebar auto-hide and remove the surrounding KERNEL navigation and page header from the Canvas viewport. <strong>Focus Off</strong> restores both.</li>
          <li>Use <strong>Save</strong> for an immediate server save and <strong>Versions</strong> to restore an earlier revision as a new active one.</li>
        </ul>
      </>
    ),
  },
  {
    id: "docs-machine",
    group: "Operate",
    title: "Machine And Service Access",
    summary: "Operator telemetry and the read-only authentication contract for internal services.",
    search: "dashboard metrics cpu ram disk uptime api service authentication",
    content: (
      <>
        <p>Dashboard reads local CPU, RAM, the filesystem containing Kernel data, and the monotonic uptime of the current Kernel API process. These metrics remain operator-only and are not part of the Register snapshot.</p>
        <p>Internal services authenticate with the shared service token and receive read-only published data. Operator endpoints require the browser session and never accept the service token as a substitute.</p>
      </>
    ),
  },
  {
    id: "docs-settings",
    group: "Maintain",
    title: "Settings",
    summary: "The purpose and ownership boundary of every Kernel Settings section.",
    search: "settings appearance sidebar documents backup updater logger security",
    content: (
      <ul>
        <li><strong>Appearance:</strong> accent color preview plus Sidebar behavior.</li>
        <li><strong>Security:</strong> Access Key rotation and session revocation.</li>
        <li><strong>Backup:</strong> complete archive creation, direct local-file inspection and confirmed restore, plus local Neptune status and initialization.</li>
        <li><strong>Updates:</strong> independent Kernel Register and local Updater reachability and Kernel release discovery. Check and update Updater through <code>sudo updater tui</code> on the host.</li>
        <li><strong>Logs:</strong> live bounded audit events, pagination, and diagnostic export.</li>
        <li><strong>Documents:</strong> local upload, revision history, and restore.</li>
      </ul>
    ),
  },
  {
    id: "docs-backup",
    group: "Maintain",
    title: "Backup And Restore",
    summary: "Create, inspect, restore, and centrally schedule protected Kernel snapshots.",
    search: "backup archive zip download restore recovery revision database",
    content: (
      <>
        <p>Create Backup produces a downloadable ZIP containing <code>manifest.json</code> and the persistent Kernel state as a checksummed data member. Store the archive as sensitive operational material.</p>
        <p>Browse local snapshot archive opens the native file picker directly. Kernel then stages and inspects the selected file, reporting its name, size, format, and creation time without mutating live state. Only explicit confirmation imports it. Archive bounds, allow-listed members, and SHA-256 are checked again during restore. Legacy Kernel JSON backups remain importable for migration.</p>
        <p>After enrollment, manage automatic schedules and explicit backup runs in Kernel Settings → Backup. Saturn Synchronization provides enrollment and fleet status. The policy editor requires a Neptune agent that advertises policy protocol 1 and a compatible Saturn service. If a local agent is detected but not linked, Kernel Settings accepts a one-time Saturn setup code and hands initialization to the local Updater.</p>
      </>
    ),
  },
  {
    id: "docs-api",
    group: "Maintain",
    title: "API And Logger",
    summary: "Bounded audit visibility, archive export, and internal-service request evidence.",
    search: "api logger audit retention zip errors json manifest request 304",
    content: (
      <>
        <p>Logs shows compact operator and internal-service events, polls by cursor while visible, pauses when the browser tab is hidden, and loads older pages on demand. Retention is simultaneously bounded by age, event count, and disk usage.</p>
        <p><code>Download logs ZIP</code> exports raw events, a manifest, and a separate detailed error document. The web stream intentionally shows a shorter error summary.</p>
      </>
    ),
  },
  {
    id: "docs-troubleshooting",
    group: "Maintain",
    title: "Troubleshooting",
    summary: "First checks for startup, authorization, and revision-refresh failures.",
    search: "troubleshooting unavailable 401 403 stale last known good logs health",
    content: (
      <>
        <h3>Kernel Does Not Open</h3>
        <pre>{`docker compose ps
docker compose logs --tail=200 kernel`}</pre>
        <h3>Service Receives 401 Or 403</h3>
        <p>Confirm that the caller uses its current Kernel credential and its principal permits every requested Register key. Operator endpoints require a browser session.</p>
        <p>Updater host recovery resolves services.saturn.sni and services.saturn.port with its host machine principal. The standard bootstrap grants those two discovery keys; customized principals retain their operator-selected scope. On an older Kernel, the root Updater TUI offers Advanced: recovery Saturn origin override for an explicit HTTPS address. Authorization denial never silently selects a saved address.</p>
        <h3>Consumer Uses An Old Revision</h3>
        <p>Check the consumer cache checksum and its last successful refresh. A valid cached revision is expected during Kernel downtime; a checksum failure must prevent the new snapshot from replacing it.</p>
      </>
    ),
  },
];

const GROUPS: DocumentationSection["group"][] = ["Get Started", "Operate", "Maintain"];

function documentationText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(documentationText).join(" ");
  if (isValidElement<{ children?: ReactNode }>(node)) return documentationText(node.props.children);
  return "";
}

export function DocumentationPage() {
  const [query, setQuery] = useState("");
  const [activeSectionId, setActiveSectionId] = useState(SECTIONS[0].id);
  const navigationRef = useRef<HTMLElement>(null);
  const articleRef = useRef<HTMLDivElement>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleSections = useMemo(() => (
    SECTIONS
      .filter((section) => (
        !normalizedQuery
        || `${section.title} ${section.summary} ${section.search} ${documentationText(section.content)}`
          .toLocaleLowerCase()
          .includes(normalizedQuery)
      ))
  ), [normalizedQuery]);
  const visibleIds = useMemo(
    () => new Set(visibleSections.map((section) => section.id)),
    [visibleSections],
  );

  useLayoutEffect(() => {
    const article = articleRef.current;
    const navigation = navigationRef.current;
    article?.scrollTo({ top: 0, behavior: "auto" });
    if (navigation) {
      navigation.scrollTop = Math.min(
        navigation.scrollTop,
        Math.max(0, navigation.scrollHeight - navigation.clientHeight),
      );
    }
    setActiveSectionId((current) => (
      visibleIds.has(current) ? current : (visibleSections[0]?.id ?? "")
    ));
  }, [normalizedQuery, visibleIds, visibleSections]);

  const updateQuery = (value: string) => {
    articleRef.current?.scrollTo({ top: 0, behavior: "auto" });
    setQuery(value);
  };

  const navigateToSection = (sectionId: string) => {
    const owner = articleRef.current;
    const target = document.getElementById(sectionId);
    if (!owner || !target) return;
    const targetTop = target.getBoundingClientRect().top
      - owner.getBoundingClientRect().top
      + owner.scrollTop
      - 30;
    owner.scrollTo({
      top: Math.max(0, targetTop),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
    setActiveSectionId(sectionId);
  };

  const updateActiveSection = (event: UIEvent<HTMLDivElement>) => {
    if (!visibleSections.length) return;
    const ownerTop = event.currentTarget.getBoundingClientRect().top;
    let nextId = visibleSections[0].id;
    for (const section of visibleSections) {
      const target = document.getElementById(section.id);
      if (!target || target.getBoundingClientRect().top > ownerTop + 31) break;
      nextId = section.id;
    }
    setActiveSectionId((current) => current === nextId ? current : nextId);
  };

  return (
    <div className="documentation-page">
      <aside ref={navigationRef} className="documentation-nav" aria-label="Documentation navigation">
        <div className="documentation-nav-inner">
          <SearchField
            value={query}
            placeholder="Search documentation"
            label="Search documentation"
            onChange={updateQuery}
          />
          {GROUPS.map((group) => {
            const groupSections = visibleSections.filter((section) => section.group === group);
            if (!groupSections.length) return null;
            return (
              <div className="documentation-nav-group" key={group}>
                <strong>{group}</strong>
                {groupSections.map((section) => (
                <button
                  type="button"
                  className={`documentation-link ${activeSectionId === section.id ? "is-current" : ""}`}
                  aria-controls={section.id}
                  aria-current={activeSectionId === section.id ? "location" : undefined}
                  onClick={() => navigateToSection(section.id)}
                  key={section.id}
                >
                  {section.title}
                </button>
                ))}
              </div>
            );
          })}
        </div>
      </aside>
      <div
        ref={articleRef}
        className="documentation-content"
        role="region"
        aria-label="Kernel operator guide"
        tabIndex={0}
        onScroll={updateActiveSection}
      >
        <header>
          <span className="documentation-kicker">Kernel 0.3.4 / Operator Guide</span>
          <h2>Welcome To Kernel</h2>
          <p>A practical guide to installing, configuring, operating, backing up, and diagnosing the passive Exocortex registry.</p>
        </header>
        {visibleSections.map((section) => (
          <article id={section.id} aria-labelledby={`${section.id}-title`} data-doc-title={`${section.title} ${section.summary} ${section.search}`} key={section.id}>
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            <p className="documentation-summary">{section.summary}</p>
            {section.content}
          </article>
        ))}
        {visibleSections.length === 0 && <div className="documentation-empty" role="status">No documentation sections match this search.</div>}
      </div>
    </div>
  );
}
