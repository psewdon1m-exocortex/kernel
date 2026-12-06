# kernel deployment and recovery contract

This service-local record is subordinate to the coordinated
[Part 11 deployment profile](https://github.com/psewdon1m-exocortex/general/blob/main/PART_11_INITIAL_MULTI_SERVICE_DEPLOYMENT.md)
and the shared-agent contracts in
[Part 09](https://github.com/psewdon1m-exocortex/general/blob/main/PART_09_SERVICE_AGENTS_DEPLOYMENT_AND_LIFECYCLE.md) and
[Part 10](https://github.com/psewdon1m-exocortex/general/blob/main/PART_10_SERVICE_AGENTS_UI_AND_OPERATOR_WORKFLOWS.md).

The initial six-service profile requires 28 baseline Register keys. Additional operator-defined keys are valid and do not affect profile readiness. Bind every required value to a numeric volt://UUID/1..5 reference using scripts/bootstrap-register.mjs, then run the resolving profile check. Blank required bindings fail closed. The full historical infrastructure seed is separate. Kernel authenticates callers, discovers the current Volt address through its bootstrap connection and forwards requests without storing resolved secrets. Recovery v3 retains identifiers, revisions, topology, documents, navigation and public settings; local trust credentials remain host-owned.

## Trust and operator prerequisites

The Hyperion stage1 contract is exercised by
`tests/hyperion-outdoor-transition.test.js` together with existing Outdoor and
machine-enrollment tests. It requires byte-preserved retained principals and
Register entries, canonical token creation, both public repository aliases,
revocation/secret refusal and no alias for Pluto or generic restricted hosts.
Installing this release does not switch a production Register binding or
regenerate any identity. Deploy compatible server versions before moving clients
from the Neptune0.2.5 bridge to Hyperion.

The selected deployment profile contains Kernel, Volt, Saturn, Updater, Neptune and Gryphon. Per-host agents are reused when healthy; attaching a service does not silently downgrade or reinstall them. Root `sudo updater tui` owns shared-agent release checks and updates. Each service's Settings owns its own Neptune policy and scoped agent bindings. Jobs retain their identifiers across page reloads and must reach a verified terminal result.

Release manifests use detached RSA-PSS-SHA256 signatures with a per-project RSA key of at least 3072 bits. Keep Kernel's private key only in GitHub Secrets and expose it only to the protected release-signing job. CI derives the public counterpart and embeds it in Kernel's versioned `bootstrap.sh`; the bootstrap creates `/etc/exocortex/release-trust/kernel.pem`, verifies the manifest before downloading service artifacts, verifies the bundle SHA-256 before extraction and never replaces an existing mismatching key automatically. No `scp`, manual release-key fingerprint or separately downloaded public key is part of this trust path. Saturn also retains its Ed25519 installer signature. The six-service head bundles require Updater 0.4.3 or newer.

Populate actual Kernel/Volt bootstrap coordinates, service tokens, SFTP host fingerprint, canonical HTTPS origins and the exact server-Nginx proxy hops. Kernel has its own bootstrap and mode-`0600` `.env`; neither may be shared with another service. The login route is public-authenticated and reachable from every client IP: do not introduce `OPERATOR_CIDR`, a VPN prerequisite or an IP allow-list. Access Key validation and bounded application sessions protect all data routes. Secrets must not appear in links, responses, browser persistence or logs. Public login pages remain non-indexable; crawler directives are not an authentication boundary. Resolve service data and generated link origins through Kernel; bootstrap trust and local loopback helper endpoints are explicit exceptions.

## Recovery boundaries

Keep the Access Key and helper-recovery passphrase separately from their archives. Main-service recovery retains user settings and application data while preserving or requiring re-enrollment of external host trust. The encrypted helper profile is controlled by Updater and contains Neptune/Gryphon state and credentials plus Updater job/rollback history. It excludes executable files, release trust keys, systemd units and head deployment environments. Install trusted software and register target heads before restoring. The bounded helper archive fails explicitly at 128 MiB expanded or 10000 files; it never silently omits data.

## Acceptance evidence

Outdoor enrollment now uses explicit `pluto-v1` and `neptune-v1` presets.
The presets own exact Register allow-lists, are persisted with every token and
remain visible in audit output. Neptune resolves only its Saturn connection,
sync defaults and release source through `POST /api/v1/outdoor/resolve`;
internal shared service credentials are rejected on that route. Pluto keeps
the existing internal registration resolver. Unit and browser contract tests
cover preset issuance, unknown-preset rejection, scope isolation, revocation,
UI selection and the separation between Outdoor and internal credentials.

The local host-recovery discovery correction grants the standard Updater
bootstrap principal only `services.saturn.sni` and `services.saturn.port` in
addition to its existing release keys. `tests/updater-recovery-discovery.test.js`
checks resolution, all-or-nothing mixed-batch denial, original four/five-key
migration, repeat startup, token preservation and deliberate scope restriction
or revocation. `tests/updater-recovery-http.test.js` also runs the actual Kernel
HTTP app and production Volt HTTP client against a synthetic Volt endpoint.
It reproduces HTTP 403 for historical four/five-key grants, upgrades their
persisted state and verifies discovery succeeds without rotating credentials;
later revocation remains effective after restart.

Set `UPDATER_HTTP_TEST_SOURCE` to the absolute Updater checkout path and run
`node --test tests/updater-recovery-http.test.js` to include the real Go
`ResolveOrigin` client for all five host scopes. That extension uses Docker and
a disposable trusted TLS proxy. It verifies repeated live/cached discovery
selects Register coordinates instead of a stale saved URL and never bypasses
403 with that saved address. The Volt endpoint is a synthetic HTTP fixture;
production deployment has not been verified by these local tests.
Only Kernel requires a runtime update for this permission correction. The
existing Updater client already requests these two keys and its normal TUI
form already accepts only the setup code. The permission correction was
published in Kernel 0.3.11; deployment remains an operator-controlled action.

The seven-area policy in .github/pre-push-gate.json is required after native CI verification. Public indexing is intentionally not applicable. For an uncommitted local review run the gate with --worktree after the native checks. Gate PASS checks policy/evidence/verification linkage; it is not a substitute for executing the integration scenarios.

Qualify the connected system with real HTTP Kernel→Volt authentication, clean archives/restores, PostgreSQL and pinned SFTP, independent Volt mirror, Windows folder synchronization, network interruption/replay, signed artifact rejection, unauthenticated-edge negative cases and helper installation/reuse. Record PASS, FAIL and NOT_RUN separately. Production credentials, signed publication and actual deployment remain operator provisioning operations.

See [README](README.md) for service commands.
