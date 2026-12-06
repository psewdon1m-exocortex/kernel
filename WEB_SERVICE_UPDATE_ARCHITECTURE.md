# Web-triggered service updates

This document specializes [Part 05 — CI, releases and local updates](https://github.com/psewdon1m-exocortex/general/blob/main/PART_05_CI_RELEASES_AND_LOCAL_UPDATES.md); that central contract remains authoritative.

The service-update baseline and Scheme integration are implemented. Production
qualification of the first signed Forge Scheme pin is a release step.

## Deployment model

Kernel, Perimetr and future head services may run on different VPSs and behind
different SNI names. Every VPS runs its own local `updater` systemd service.
There is no central updater and updater instances never communicate with one
another.

```text
Kernel VPS                           Perimetr VPS
Kernel UI -> /run/.../updater.sock   Perimetr UI -> /run/.../updater.sock
                    |                                    |
              local updater                         local updater
                    |                                    |
              local Docker                          local Docker
```

One updater may serve several heads only when those heads share a VPS. Each
head has a separate registered profile and `UPDATER_CONTROL_TOKEN`. The profile
points to the head's existing `.env`; Updater also retains its own separate
mode-`0600` `/etc/exocortex/updater/.env` and never absorbs a head's secrets
into it.
Installing another head registers it with the existing host-wide updater; it
does not create a second daemon, socket, state directory, or systemd unit.

The browser never connects to updater. It uses the authenticated API of its
head service. Kernel and Perimetr never receive the Docker socket.

## Repository discovery

The head's Settings page may check GitHub only after an explicit operator
action. Installing a release is delegated through the local Unix socket.

Updater reads and resolves these referenced keys from Kernel Register:

- `repositories.kernel.url`
- `repositories.perimetr.url`
- `repositories.updater.url` for manual updater self-update

There are no duplicate repository URLs in local service `.env` files. Register
stores only `volt://` references. Updater validates and caches that reference
snapshot, then resolves the repository key through Kernel for each operation;
a fresh operation therefore requires available Kernel and Volt.

## Release artifact

Kernel and Perimetr publish immutable OCI images and a signed service manifest:

```json
{
  "schema_version": 1,
  "service": "kernel",
  "version": "1.4.0",
  "channel": "stable",
  "image": {
    "reference": "ghcr.io/example/exocortex/kernel",
    "digest": "sha256:..."
  },
  "compose_bundle": {
    "url": "https://github.com/example/exocortex/releases/download/kernel-v1.4.0/kernel-1.4.0-compose.tar.gz",
    "sha256": "..."
  },
  "minimum_updater_version": "1.0.0",
  "database_schema": 3,
  "release_notes_url": "https://github.com/example/exocortex/releases/tag/kernel-v1.4.0"
}
```

Production does not clone or build a repository. The updater verifies the
manifest identity, compose checksum and exact OCI image digest.

## Update flow

1. The operator checks for a release in the head Settings page.
2. The head checks local updater status through the Unix socket. If it is not
   installed, release discovery remains available but installation is blocked
   with a visible notification.
3. The operator confirms an exact version.
4. The head creates a full backup, stores the server copy, starts the browser
   download, calculates its checksum and submits it to updater.
5. Updater authenticates the head with its control token and rejects unknown
   heads, services, URLs, images and shell commands.
6. Updater reads the service repository reference from current or cached
   Register, resolves it through Kernel and Volt, then resolves the exact signed
   `<service>-v*` release and verifies all artifacts.
7. It records the current image, pulls the replacement by digest and changes
   only the allow-listed image variable in the head `.env`.
8. It recreates only the target Compose service. Persistent volumes and other
   running services remain untouched.
9. Local and optional public health checks gate completion.
10. On failure updater restores the prior image, recreates the service, imports
    the backup through the local protected restore endpoint and checks health.

Jobs and idempotency keys are persisted under `/var/lib/updater`.

## Availability

Replacing one Compose replica can briefly interrupt new HTTP connections.
Unrelated containers and already running processes are not stopped. Services
may continue with already resolved in-memory values. Literal
zero-downtime HTTP requires multiple compatible replicas behind a reverse proxy
and is outside the single-VPS baseline.

## Local API boundary

The API exists only on `/run/exocortex/updater.sock`:

```text
GET  /v1/health
GET  /v1/version
GET  /v1/services
GET  /v1/jobs
GET  /v1/jobs/{job_id}
POST /v1/updates
POST /v1/jobs/{job_id}/rollback
```

Mutation calls require the registered head's `UPDATER_CONTROL_TOKEN`. Unix
socket ownership provides the outer host boundary.

## Installation and self-update

Kernel and Perimetr release archives contain the updater binary, systemd unit
and installer. Their install scripts register the local head and start updater.
Manual installation remains possible.

`updater update [--head <id>]` is the only self-update trigger. It obtains
`repositories.updater.url` from Register, downloads a signed `updater-v*`
release, atomically replaces its binary, restarts itself, checks the socket and
rolls the binary back if health verification fails.

## Topology Map transition to Scheme

The target contract is [Part 05, section 34.7](https://github.com/psewdon1m-exocortex/general/blob/main/PART_05_CI_RELEASES_AND_LOCAL_UPDATES.md#347-kernel-topology-map-editor-updates).

### 1. Extract the editor in Forge

Move the Scheme canvas, React Flow adapter, drawing tools, undo and redo,
styles and `forge-scheme` document types into a package in the Forge
repository. Its host interface accepts a document and reports changes. The
Forge node supplies its project save and discard actions, native file dialogs
and existing `text` and `graph` data links through its adapter. Qualify the
extraction with Forge's existing Scheme desktop tests, including opening
saved projects, editing connections and exchanging Scheme JSON.

### 2. Publish the browser artifact from Forge

Build a self-contained browser bundle from the same package used by the Forge
node. Publish it with an independent Scheme version as an asset of the
qualified `forge-v*` release. Sign a manifest covering the artifact's identity,
source tag and revision, size, digest, Kernel integration protocol and
supported document schema versions. Kernel pins and verifies the first bundle
when building its image. Later compatible Scheme releases use the same
artifact contract and can be activated in Kernel without rebuilding its image.

For a Kernel release, obtain the three Scheme assets from the exact qualified
Forge release. Set `KERNEL_SCHEME_RELEASE_PUBLIC_KEY_HEX` to the independently
trusted Forge release key and run
`node scripts/pin-scheme.mjs RELEASE_DIRECTORY FORGE_TAG`. This verifies the
manifest signature and the exact artifact before updating `vendor/forge-scheme`.
The Kernel release workflow independently checks the resulting pin using its
repository variable of the same name. The checkout's local seed supports offline
development. A qualified Kernel release requires a signed Forge pin.

### 3. Embed the editor in Kernel

Load the verified browser bundle in a sandboxed iframe with script execution
and an isolated origin. Give the frame a content policy that blocks network
requests and restrict the parent message interface to editor readiness and
validated Scheme documents. Kernel owns API calls, autosave, revision history
and restore. Check the active editor version and base document revision on
each save to reject stale writes from open tabs. Flush pending edits before
leaving the editor. Version the frame URL by artifact digest so an open page
can reload the exact selected bundle.

Start Topology Map with an empty `forge-scheme` v1 document. Keep existing
Excalidraw revisions archived in their original format. The active map's
history and restore actions use Scheme revisions. A restored backup that
contains only Excalidraw maps starts with an empty Scheme document as well,
with the restored legacy revisions archived.

### 4. Add manual update and rollback controls

Add a dedicated **Settings → Topology Map** section with the active and
previous versions and the latest operation result. Opening it shows local
status. Each external check or change starts with an operator action.

1. **Check for updates** queries the approved Forge release source and lists
   compatible versions.
2. **Stage version** downloads the exact selected release into temporary
   storage, verifies the signature, identity, size, digest and compatibility,
   and opens a preview on a fixture document. Verify that the preview loads,
   edits and serializes the fixture before offering activation.
3. **Activate** confirms the exact version, resolves pending diagram edits
   and atomically switches the active artifact. Keep the immediately previous
   verified bundle locally. Reload Topology Map against the new version.
4. **Roll back** confirms and reselects the previous verified bundle from
   local storage. The current Scheme document and its history remain available
   to the older editor because both versions support the same document schema.

Store immutable artifacts by digest under Kernel's persistent data directory
and persist version selection and operation results in SQLite. Serialize
activation and rollback, audit their outcomes, and report interrupted staging
after a restart. Keep Settings and its rollback control independent of the
editor iframe. Activation and rollback operate on the selected browser bundle
without a Kernel service restart or a map data restore.

### 5. Qualify the transition and update path

- Open and edit an existing Scheme in Forge through the extracted package and
  verify its existing save, import/export and data-link behavior.
- Open the initial Kernel release without network access, draw and autosave a
  map, reload it, and restore an earlier Scheme revision. Confirm that
  Excalidraw history stays archived, including after restoring a legacy backup.
- Publish a visible Scheme fix from Forge, stage and activate it manually
  from Kernel Settings, and verify that editing and autosave still work.
  Restart Kernel, disconnect the Forge release source and roll back through
  Settings. Reopen the map and verify the edits made with the newer editor.
- Reject a bad signature or digest, an incompatible protocol or document
  schema, an interrupted download and a failed fixture preview. Confirm that
  the active version and map survive each failure and that a stale tab cannot
  overwrite a newer revision.
