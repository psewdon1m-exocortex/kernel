# Kernel

Service discovery, configuration references and operator documentation for Exocortex.

**Exocortex status** · Production core

[Documentation](docs/README.md) · [Releases](https://github.com/psewdon1m-exocortex/kernel/releases)

## Topology Map · Scheme 0.0.3

Open **Settings → Topology Map** to check for a signed Scheme release. Stage
the release, draw an element in the preview, and confirm activation. **Roll
back Scheme** restores the previous editor without a network request and
preserves the saved map. A Kernel upgrade retains the selected editor.

## Outdoor service tokens · Pluto and Neptune Windows

Kernel0.4.1 prepares the two-step Neptune→Hyperion transition. New clients may
use the `hyperion-v1` preset and `repositories.hyperion.url`. Existing
`neptune-v1` identities keep the exact stored token hash, ID, enabled state and
key list. Only those two versioned Outdoor presets gain a read alias between
`repositories.neptune.url` and `repositories.hyperion.url`; this does not grant
Pluto, generic machine principals or either client access to other namespaces.
Secret refusal and revocation remain mandatory. The operator must explicitly add
or update the Register bindings: this release does not seed or rewrite them.

During stage1 keep `repositories.neptune.url` unchanged. After every Windows
client has installed Neptune0.2.5 and the repository is renamed, set both
repository keys to `https://github.com/psewdon1m-exocortex/hyperion`. Do not remove
the legacy key during the transition. No tokens need to be regenerated.

Settings → Security provides individually named Outdoor service tokens, disclosed once on creation or rotation. Choose the **Pluto outdoor token** or **Neptune outdoor token** preset; Kernel stores the preset and enforces its exact, versioned Register key allow-list. Neptune Windows uses the outdoor-only `POST /api/v1/outdoor/resolve` endpoint, which rejects the shared internal Kernel service token. Existing Pluto clients and pre-preset Pluto tokens remain compatible with `POST /api/v1/register/resolve`; an omitted preset in legacy token-creation automation is interpreted as `pluto-v1` during the migration window.

The `pluto-v1` preset permits `services.saturn.sni`, `services.saturn.port` and `repositories.pluto.url`. The `neptune-v1` preset permits those Saturn coordinates required for Windows synchronization (`services.saturn.sni`, `services.saturn.port`, `services.saturn.paths.sync`, `services.saturn.paths.sync_preferences`) plus `repositories.neptune.url`. Secret values, full Register/Constitution access, operator APIs and internal machine control are denied. Revoke and rotation invalidate the former token immediately; Saturn folder access remains a separate device credential.

> Documentation authority: the workspace-wide [Part 00](https://github.com/psewdon1m-exocortex/general/blob/main/PART_00_SYSTEM_UNIFICATION_SPECIFICATION.md)
> and its applicable Parts are normative. This repository documents
> Kernel-specific details only; a conflict is corrected here and a material
> implementation difference follows the Part 00 divergence protocol.

## Required pre-push gate

After native checks and before every push, complete the checks required by
[Part 06 — Unified acceptance checklist](https://github.com/psewdon1m-exocortex/general/blob/main/PART_06_UNIFIED_ACCEPTANCE_CHECKLIST.md) and run the versioned policy in
`.github/pre-push-gate.json` through `scripts/pre-push-gate.py`. CI repeats the
gate on `main`. Security is always reviewed; backup/restore, updater, embedded
Documentation and affected technical docs are reviewed when relevant. Apply
SEO/GEO checks to intentionally public/indexable surfaces and concealment,
crawler and probe-resistance checks to private or authenticated surfaces.
Every area requires `PASS` evidence or a reasoned `N/A`.

## Required pre-release known-problem gate

Before a service-qualified release is finalized, evaluate every active ID in
[Part 12](https://github.com/psewdon1m-exocortex/general/blob/main/PART_12_KNOWN_DEPLOYMENT_AND_OPERATIONS_PROBLEMS.md) against the exact candidate. Retain
`known-problems-report.json` bound to the service revision, qualified tag,
immutable central-documentation revision and catalog digest. Missing, stale,
failed, unknown or unsupported `N/A` evidence blocks publication. CI records
revision-bound unit, deployment and signed-bootstrap receipts. The release
workflow revalidates them before exposing the signing secret, verifies staged
assets anonymously, publishes the final report beside the release artifacts
and only then promotes the stable release and image tags.

## Автоматические резервные копии

Установщик Kernel синхронно устанавливает или переиспользует один общий Neptune
из подписанного пакета релиза. Kernel выдаёт Updater отдельный машинный токен
для чтения источников релизов и регистрации Wyvern на этом хосте; операторский
Access Key для этого не используется. Создайте в Saturn одноразовый Neptune
setup code, откройте Settings → Backup, нажмите **Initialize Neptune** и введите
код. Эта операция подключает профиль Kernel к уже установленному агенту.
`sudo kernel-install backup` выполняет тот же сценарий через CLI. После
подключения расписание и ручной запуск
резервного копирования настраиваются в Settings → Backup. Для этого нужен
Neptune с поддержкой `policy_protocol: 1` и совместимый Saturn; более старый
агент показывает требование обновления вместо редактора политики.

## Production installation

Prepare one explicit immutable release without starting it (replace `X.Y.Z`):

```bash
curl -fsSL https://github.com/psewdon1m-exocortex/kernel/releases/download/kernel-vX.Y.Z/bootstrap.sh | sudo sh
```

Edit only the `OPERATOR INPUT` section in `/opt/exocortex/kernel/.env`, then
run:

```bash
sudoedit /opt/exocortex/kernel/.env
sudo chmod 600 /opt/exocortex/kernel/.env
sudo kernel-install
sudo kernel-install status
curl -fsS http://127.0.0.1:18180/api/health
```

Release CI derives the public key from Kernel's private signing key in GitHub
Secrets and embeds only that public key in this versioned `bootstrap.sh`. On a
clean host the bootstrap writes it to
`/etc/exocortex/release-trust/kernel.pem`, verifies the signed manifest before
trusting any artifact URL or digest, and only then downloads and prepares
Kernel. An existing mismatching key is never replaced automatically. No
`scp`, manually supplied release-key fingerprint or separate public-key
preparation is part of installation. The bootstrap populates the release
version and immutable image digest and generates the session, service, updater
and local Kernel-to-Volt tokens in Kernel's own mode-`0600` `.env`; it never
generates the operator Access Key. Nginx, certificates, DNS and firewall policy
are intentionally handled separately by the operator at server level.

After a successful Kernel install, its installer writes one-time, root-only
credential handoffs for Volt and Saturn under
`/etc/exocortex/bootstrap-credentials/`. Each consuming bootstrap imports and
deletes only its own file; it never opens Kernel's `.env`. On an already
installed Kernel, regenerate both handoffs with `sudo kernel-install
credentials` before bootstrapping the consumers.

The release bundle contains an independent `nginx.security.conf`. Include it
inside Kernel's public HTTPS `server {}` block (for example,
`include /opt/exocortex/kernel/nginx.security.conf;`) and validate with
`nginx -t` before reload. It hides health, updater and documentation endpoints
and rejects probe paths before proxying them to Kernel. The login page and
authenticated UI/API remain reachable from every client IP; do not add an
`OPERATOR_CIDR`, a VPN prerequisite or an `allow`/`deny` source-IP ACL for the
public-authenticated deployment profile. Access Key verification and the
bounded Kernel session protect every operator data/API route.

Пассивный registry-сервис для одного VPS:

- Dashboard с CPU, RAM, Disk, uptime текущего Kernel API-процесса и кэшированными статусами доступности Kernel, Saturn, Volt, Laboratory и Chronos;
- versioned `overview.md` и `constitution.md`;
- визуальная Topology Map на редакторе Scheme из Forge с серверным автосохранением и историей версий;
- Register с immutable revisions, checksum и restore-as-new;
- Settings, backup и audit для единственного оператора;
- read-only v1 API для внутренних сервисов.

Kernel не выполняет фоновые исходящие запросы и не управляет другими сервисами;
исключения — явно запущенная оператором проверка опубликованных релизов и
синхронное разрешение зарегистрированных Volt-ссылок по запросу сервиса.
Внутренние системы сами читают опубликованные ревизии со ссылками. Разрешённые
значения живут только в оперативной памяти; новый запуск требует доступных
Kernel и Volt.

## Границы сервисов

- Perimetr — периодический клиент Register.
- Agent Node общается только с Perimetr и Kernel не читает.
- Sindri — локальный CLI, который обновляет только себя.
- Pod общается только с Perimetr.

Полный backup Perimetr сохраняет Agent Registry, endpoints, сертификаты,
denylist и controller identity. При переносе Perimetr его публичный SNI должен
остаться прежним: DNS переводится на новый VPS, после чего восстанавливается
backup.

## Запуск

Создайте `.env` из `.env.example`, замените секреты и запустите:

```powershell
docker compose up -d --build
```

Локальный интерфейс:

```text
http://127.0.0.1:18180
```

Единый ключ оператора задаётся через `KERNEL_ACCESS_KEY` в локальном `.env`.
Во время staged migration существующий `KERNEL_ADMIN_PASSWORD` принимается как
совместимый источник verifier; имя оператора больше не требуется.

`KERNEL_ACCESS_KEY` — обязательное, явно заданное оператором непрозрачное точное
значение, а не пароль с policy. Для него нет минимальной или максимальной длины,
обязательных/запрещённых символов, URL-safe/ASCII-ограничения, проверки
strength/entropy или denylist известных/example/placeholder значений. Bootstrap,
login, смена ключа и restore должны передавать его без trim, нормализации,
изменения регистра и усечения; ошибкой является только отсутствие настройки.

Kernel применяет этот контракт одинаково в installer, startup validation,
login, смене ключа и Register bootstrap: непустое значение сохраняется и
сравнивается побайтно без специальных ограничений. Архив восстановления не
содержит verifier Access Key и поэтому не заменяет действующий ключ.

Production Compose contains no reverse proxy and publishes Kernel only on VPS
loopback. One shared host-level Nginx owns TCP 80/443 and routes the Kernel SNI
to `127.0.0.1:KERNEL_LISTEN_PORT`. The operator installs, validates and reloads
that server configuration only after local Kernel health succeeds; keep the
certificate, SNI and public ports out of Kernel `.env`.
`services.kernel.port` is the client-facing HTTPS port (normally `443`), not
the private listener port. The authoritative ordering and ownership rules are
in [Part 04](https://github.com/psewdon1m-exocortex/general/blob/main/PART_04_BOOTSTRAP_AND_DEPLOYMENT.md).

Keep the private Node listener on loopback and publish only the HTTPS Nginx
virtual host. Access Key verification, secure sessions, CSRF checks and
application rate limits protect operator data; crawler headers are not an
authentication mechanism.

The host installer requires root for updater and Compose setup. The Kernel
application process does not: its Dockerfile switches to the
standard unprivileged `node` user, while production Compose uses a read-only
root filesystem, a dedicated data volume and drops all Linux capabilities.

## Machine API v1

```http
Authorization: Bearer <KERNEL_SERVICE_TOKEN>
```

```text
GET  /api/v1/health
GET  /api/v1/register/snapshot
HEAD /api/v1/register/snapshot
GET  /api/v1/register/sections/{section}
GET  /api/v1/register/resolve?key={dotted.key}
POST /api/v1/register/resolve   {"keys":["dotted.key"]}
GET  /api/v1/constitution/raw
GET  /api/v1/constitution/snapshot
GET  /api/v1/constitution/meta
```

Register и Constitution поддерживают `ETag`, `If-None-Match` и `304 Not
Modified`. Ответы содержат revision и SHA-256 checksum canonical UTF-8 JSON.

В Settings параметр `revision_request_logging` включает и выключает аудит
каждого machine request, включая неизменившиеся запросы с ответом `304`.
Записываются path, request ID, source address, status и revision.

## Service token

`KERNEL_SERVICE_TOKEN` в локальном `.env` — общий bootstrap trust anchor и
никогда не публикуется через Register. С этим token сервис может читать machine
API Kernel и передать до 20 Register keys в `POST /api/v1/register/resolve`.
Каждое значение Register обязано быть строгой ссылкой
`volt://<entry-id>/<value-position>`. Позиция начинается с `1`. Kernel разрешает все запрошенные ссылки в Volt
от своего имени и возвращает сервису только готовое отображение ключей.

Для прежних ключей сохраняется общая доверенная зона: сервис с
`KERNEL_SERVICE_TOKEN` может разрешать значения текущей опубликованной
ревизии, кроме защищённого пространства Wyvern и aliases к тем же значениям.
Ключи `wyvern.*` и `services.<service>.wyvern.*` требуют отдельного machine
principal с точным списком разрешённых ключей. Оператор создаёт или отзывает
его через `PUT /api/machine-principals/<id>`: `token_sha256`, `allowed_keys`,
`enabled`. Plaintext token не сохраняется; список principals не возвращает
verifier. Метаданные identities/grants входят в логическое восстановление;
исходные machine credentials восстанавливаются отдельно. Общий bootstrap
token нельзя переиспользовать как scoped principal.

При bootstrap Kernel выдаёт Updater отдельный host-bound principal с доступом
к `repositories.updater.url`, `repositories.neptune.url`,
`repositories.gryphon.url`, `repositories.wyvern.url`,
`repositories.window.url`, `services.saturn.sni` и `services.saturn.port`.
Два ключа Saturn разрешают поиск recovery-хранилища для host-служб; доступ
к service tokens и остальному Register не выдаётся. Версия 0.3.8 один раз добавляет Window к прежнему
стандартному набору из четырёх ключей. Если оператор уже менял список ключей
или отключил principal, миграция сохраняет его решение; последующий отзыв
Window также не отменяется при перезапуске. Следующая миграция один раз добавляет
два ключа Saturn только к неизменённому стандартному набору bootstrap principal;
отключённые, удалённые и настроенные оператором principals сохраняются.
На прежнем Kernel явный `Advanced: recovery Saturn origin override` в Updater
позволяет указать HTTPS origin. Обычная регистрация после HTTP 403 не использует
сохранённый адрес автоматически.

`POST /api/v1/register/resolve` принимает необязательные
`expected_register_revision` и `expected_volt_revisions` (key → revision).
Несовпадение возвращает 409 без разрешённых значений. Проверки выполняются
для полного ограниченного пакета, поэтому потребитель может собрать bundle
и credentials без принятия смешанных поколений. Изменения Volt необходимо
проверять и при неизменном Register ETag.

Отдельный `VOLT_KERNEL_TOKEN` известен только Kernel и Volt. Его
задают в разделе Settings обоих приложений; Kernel хранит значение
AES-256-GCM-зашифрованным с ключом, производным от `KERNEL_SESSION_SECRET`, а
Volt хранит только SHA-256 verifier. Токен никогда не возвращается через API и
не передаётся сервисам.

## Активный Register

```text
repositories.kernel.url
repositories.updater.url
repositories.neptune.url
repositories.gryphon.url
repositories.volt.url
repositories.saturn.url
services.kernel.sni
services.kernel.port
services.kernel.health.path
services.kernel.health.contract
services.kernel.backup.saturn_slug
services.saturn.sni
services.saturn.port
services.saturn.health.path
services.saturn.health.contract
services.saturn.paths.backup_ingest
services.saturn.paths.sync
services.saturn.paths.sync_preferences
services.saturn.backup.saturn_slug
services.volt.sni
services.volt.port
services.volt.health.path
services.volt.health.contract
services.volt.backup.saturn_slug
intervals.kernel.refresh_sec
intervals.neptune.register_refresh_sec
services.gryphon.sni
services.gryphon.port
```

Для карточек Laboratory и Chronos в опубликованном Register должны
присутствовать ссылки на значения Volt:

```text
services.laboratory.sni
services.laboratory.port
services.laboratory.health.path
services.laboratory.health.contract
services.chronos.sni
services.chronos.port
services.chronos.health.path
services.chronos.health.contract
```

Поля `services.*.port` описывают клиентскую HTTPS-маршрутизацию, а не управляют
локальными listener. Их меняют в конфигурации конкретного сервиса и общего
server Nginx.

Backend Dashboard проверяет Kernel, Saturn, Volt, зарегистрированные Laboratory и Chronos. Публичный SNI используется
для отдельной EDGE-проверки, а `health.path` — только для заранее разрешённого
health-контракта. Saturn публикует краткий dependency-aware результат по
`/api/v1/public/reachability`, не раскрывая детали зависимостей. Проверки имеют
ограниченный timeout, запрещают redirects и не превращают произвольные Register
URL в сетевые probes. Laboratory использует публичный readiness-контракт
`/api/health`; без `services.laboratory.sni`, `port`, `health.path` и
`health.contract` его карточка явно показывает `UNCONFIGURED`. Chronos
использует `/api/public/reachability`; его локальный `/api/health` намеренно не
публикуется через Nginx. Updater и Neptune не являются HTTP-сервисами, а публичная
поверхность Gryphon принимает только аутентифицированные Telegram webhooks,
поэтому эти компоненты в Dashboard не проверяются.

## Данные и документы

Состояние хранится в `data/kernel.sqlite`; Docker использует persistent volume.
Overview и Constitution поставляются как versioned bundled documents. При
обновлении Kernel нетронутая bundled revision автоматически продвигается новой
immutable revision; существующий operator upload никогда не перезаписывается.
Явный upload `overview.md`/`constitution.md` и restore также создают новые
immutable revisions.

Register запрещает любые реальные значения и любые ссылки, кроме строгого
формата `volt://<entry-id>/<value-position>`. Все ключи конфигурации, например
`services.saturn.sni`, оператор добавляет только как ссылку
на поле Volt. Kernel разрешает ссылку только при явном machine-запросе и не
сохраняет plaintext в Register, snapshots, audit или backups. Единственный
machine token Volt хранится как одинаковый локальный secret file на серверах
Kernel и Volt.
Если существующая база содержит legacy-значения, Kernel не удаляет единственную
копию автоматически: Register показывает оператору предупреждение, а machine
API отвечает `REGISTER_VALUE_MIGRATION_REQUIRED`. После замены всех таких
значений на Volt-ссылки старые value-bearing revisions очищаются и публикация
возобновляется.

## Обновления Kernel

Production-обновление не должно клонировать и собирать весь репозиторий на VPS.
Используется отдельный host-level updater, checksummed release manifest,
предсобранный OCI image по digest, backup, health check и automatic rollback.
Подробности: [WEB_SERVICE_UPDATE_ARCHITECTURE.md](WEB_SERVICE_UPDATE_ARCHITECTURE.md).

Settings содержит операторский `Updater`: по явному запросу он читает
`repositories.kernel.url` из Register и проверяет только релизы `kernel-v*`.
Отдельная ручная проверка версии Updater читает `repositories.updater.url` и
проверяет релизы `updater-v*`; установка выбранной версии самого Updater доступна в том же overlay без
бэкапа. CLI `updater update --head kernel` остаётся эквивалентным средством.
Автоматического polling нет. Audit ограничен одновременно числом записей,
возрастом и суммарным размером хранимых событий через
`KERNEL_AUDIT_MAX_ENTRIES`, `KERNEL_AUDIT_RETENTION_DAYS` и
`KERNEL_AUDIT_MAX_BYTES`. ZIP-архив подробных логов доступен оператору через
`GET /api/logs/download`; web-интерфейс показывает сокращённое представление.
Backup ZIP можно создать и скачать через Settings. Выбор локального архива
открывается непосредственно из карточки; затем Restore проверяет его без
изменения live state, показывает метаданные и требует отдельного подтверждения.
Там же отображается доступность Neptune, настраивается расписание экспорта в
Saturn и запускается немедленная копия. Импорт создаёт новые актуальные ревизии
и не меняет Access Key.

## Разработка

Требуется Node.js 24+:

```powershell
npm install
$env:KERNEL_ACCESS_KEY='development-access-key'
$env:KERNEL_SESSION_SECRET='development-session-secret-at-least-32-characters'
$env:KERNEL_SERVICE_TOKEN='development-service-token-at-least-24-characters'
npm run check
```

После входа откройте Settings → Security → Volt connection, укажите URL Volt и
общий токен длиной не менее 32 символов. То же значение задайте в Volt Settings.
Если меняется `KERNEL_SESSION_SECRET`, токен в Kernel необходимо задать заново.
Старые `VOLT_URL`, `VOLT_KERNEL_TOKEN` и `VOLT_KERNEL_TOKEN_FILE` принимаются
только как источник однократной миграции в настройки существующих установок.

## Документы

- [Концепция](kernel-concept.md)
- [Machine interaction specification](KERNEL_INTERNAL_SERVICES_INTERACTION_SPEC.md)
- [Compliance report](KERNEL_SPEC_COMPLIANCE_REPORT.md)
- [Web update architecture](WEB_SERVICE_UPDATE_ARCHITECTURE.md)
- [Release process](RELEASING.md)
- [Open Node snapshot](vendor/open-node/VENDORED_FROM.md)
- [Центральная спецификация унификации](https://github.com/psewdon1m-exocortex/general/blob/main/PART_00_SYSTEM_UNIFICATION_SPECIFICATION.md)

The current six-service deployment, trust, recovery and acceptance contract is documented in [Deployment readiness](DEPLOYMENT_READINESS.md).

## Unified updates (protocol 2)

See [Update protocol, saved ZIP and first migration](docs/UPDATE-PROTOCOL.md).
The UI uses Updater **0.5.0**, an exact selected version, the standard ZIP saved
on the operator PC, and durable status/progress for Kernel releases. Shared
Updater, Neptune, Gryphon and Wyvern release operations use `sudo updater tui`
on the host. No update ZIP is retained on the application host.

Release builds pin the published Updater 0.5.0 installer by the SHA-256 in
`.release/updater.sha256` and verify it before extraction. This digest was
verified against the production-signed Updater manifest and existing trust key.
The host-dependency release gate now requires Updater 0.6.3; update the pin and
digest after that signed release is published.
