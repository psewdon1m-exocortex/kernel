#!/usr/bin/env sh
set -eu

ACTION="${1:-install}"
INSTALL_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
ENV_FILE="$INSTALL_DIR/.env"
SERVITOR_BACKUP_BUNDLE="$INSTALL_DIR/helpers/servitor-backup"

require_root() {
  [ "$(id -u)" -eq 0 ] || { echo "Run kernel-install as root." >&2; exit 4; }
}

get_env() {
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1
}

set_env() {
  key=$1
  value=$2
  temporary="$ENV_FILE.tmp"
  awk -v key="$key" -v value="$value" '
    BEGIN { found = 0 }
    index($0, key "=") == 1 { print key "=" value; found = 1; next }
    { print }
    END { if (!found) print key "=" value }
  ' "$ENV_FILE" >"$temporary"
  chmod 0600 "$temporary"
  mv "$temporary" "$ENV_FILE"
}

needs_generation() {
  current=$(get_env "$1")
  [ -z "$current" ] || [ "$current" = "CHANGE_ME" ] ||
    case "$current" in replace-*) true ;; *) false ;; esac
}

random_hex() {
  openssl rand -hex "$1"
}

prepare_bootstrap_credentials() {
  public_url=$(get_env KERNEL_URL)
  service_token=$(get_env KERNEL_SERVICE_TOKEN)
  case "$public_url" in https://*.*) ;; *) echo "KERNEL_URL must be configured before issuing bootstrap credentials." >&2; exit 2 ;; esac
  case "$public_url" in *CHANGE_ME*|*.example.*) echo "Replace the example KERNEL_URL before issuing bootstrap credentials." >&2; exit 2 ;; esac
  [ "${#service_token}" -ge 24 ] || { echo "KERNEL_SERVICE_TOKEN must contain at least 24 characters." >&2; exit 2; }
  case "$service_token" in CHANGE_ME*|change-*|replace-*) echo "Replace KERNEL_SERVICE_TOKEN before issuing bootstrap credentials." >&2; exit 2 ;; esac
  credential_root=/etc/exocortex/bootstrap-credentials
  install -d -o root -g root -m 0700 "$credential_root"
  for consumer in volt saturn; do
    target_file="$credential_root/$consumer.env"
    if [ -e "$target_file" ]; then
      [ -f "$target_file" ] && [ ! -L "$target_file" ] && [ "$(stat -c '%u' "$target_file" 2>/dev/null)" = 0 ] || {
        echo "Unsafe bootstrap credential path: $target_file" >&2
        exit 2
      }
    fi
    temporary_file=$(mktemp "$credential_root/$consumer.env.XXXXXX")
    {
      printf 'KERNEL_URL=%s\n' "$public_url"
      printf 'KERNEL_SERVICE_TOKEN=%s\n' "$service_token"
    } >"$temporary_file"
    chown root:root "$temporary_file"
    chmod 0600 "$temporary_file"
    mv "$temporary_file" "$target_file"
  done
  unset service_token
}

install_command() {
  install -d -m 0755 /usr/local/sbin
  wrapper=/usr/local/sbin/kernel-install
  {
    echo '#!/usr/bin/env sh'
    printf 'exec "%s/install.sh" "$@"\n' "$INSTALL_DIR"
  } >"$wrapper"
  chmod 0755 "$wrapper"
}

prepare_neptune_mounts() {
  getent group neptune-clients >/dev/null 2>&1 || groupadd --system neptune-clients
  neptune_gid=$(getent group neptune-clients | cut -d: -f3)
  install -d -o root -g neptune-clients -m 0770 /run/neptune
  install -d -o root -g neptune-clients -m 0750 /etc/neptune/clients
  for token_file in /etc/neptune/clients/kernel.control.token /etc/neptune/clients/kernel.export.token; do
    if [ ! -s "$token_file" ]; then umask 0027; random_hex 32 >"$token_file"; fi
    chown root:neptune-clients "$token_file"; chmod 0640 "$token_file"
  done
  set_env NEPTUNE_SOCKET_GID "$neptune_gid"
  set_env NEPTUNE_CONTROL_TOKEN_HOST_FILE /etc/neptune/clients/kernel.control.token
  set_env NEPTUNE_EXPORT_TOKEN_HOST_FILE /etc/neptune/clients/kernel.export.token
}

prepare_updater_machine() {
  getent group kernel-machine >/dev/null 2>&1 || groupadd --system kernel-machine
  machine_gid=$(getent group kernel-machine | cut -d: -f3)
  install -d -o root -g root -m 0700 /etc/exocortex
  token_file=/etc/exocortex/updater-kernel.token
  if [ ! -e "$token_file" ]; then umask 0077; random_hex 32 >"$token_file"; fi
  [ -f "$token_file" ] && [ ! -L "$token_file" ] && [ "$(stat -c '%u' "$token_file")" = 0 ] || { echo 'Unsafe Servitor machine token file' >&2; exit 2; }
  chown root:kernel-machine "$token_file"
  chmod 0640 "$token_file"
  host_id=host-$(sha256sum /etc/machine-id | cut -c1-24)
  set_env UPDATER_HOST_ID "$host_id"
  set_env UPDATER_MACHINE_TOKEN_HOST_FILE "$token_file"
  set_env KERNEL_MACHINE_TOKEN_GID "$machine_gid"
}

enable_backup() {
  require_root
  [ -f "$ENV_FILE" ] || { echo "Install Kernel first." >&2; exit 2; }
  command -v servitor >/dev/null 2>&1 || { echo "Servitor is required." >&2; exit 3; }
  prepare_neptune_mounts
  servitor backup install --payload "$SERVITOR_BACKUP_BUNDLE"
  enrollment_code=${NEPTUNE_ENROLLMENT_CODE:-}
  if [ -z "$enrollment_code" ]; then printf 'Saturn one-time setup code: ' >&2; stty -echo; trap 'stty echo' EXIT HUP INT TERM; IFS= read -r enrollment_code; stty echo; trap - EXIT HUP INT TERM; printf '\n' >&2; fi
  port=$(get_env KERNEL_LISTEN_PORT); port=${port:-18180}
  printf '%s\n' "$enrollment_code" | servitor backup enroll --head kernel --project kernel --export-url "http://127.0.0.1:$port/api/internal/neptune/backup"
  unset enrollment_code
  echo "Kernel automatic backup is connected. Manage its schedule in Saturn Synchronization."
}

prepare() {
  require_root
  command -v openssl >/dev/null 2>&1 || {
    echo "openssl is required. Prepare the VPS with Sindri first." >&2
    exit 3
  }
  if [ ! -f "$ENV_FILE" ]; then
    cp "$INSTALL_DIR/.env.example" "$ENV_FILE"
  fi
  chmod 0600 "$ENV_FILE"
  needs_generation KERNEL_SESSION_SECRET && set_env KERNEL_SESSION_SECRET "$(random_hex 32)"
  needs_generation KERNEL_SERVICE_TOKEN && set_env KERNEL_SERVICE_TOKEN "$(random_hex 32)"
  needs_generation UPDATER_CONTROL_TOKEN && set_env UPDATER_CONTROL_TOKEN "$(random_hex 32)"
  set_env UPDATER_COMPOSE_PROJECT_DIR "$INSTALL_DIR"
  if [ -n "${KERNEL_RELEASE_VERSION:-}" ]; then
    set_env KERNEL_VERSION "$KERNEL_RELEASE_VERSION"
  fi
  if [ -n "${KERNEL_RELEASE_IMAGE:-}" ]; then
    set_env KERNEL_IMAGE "$KERNEL_RELEASE_IMAGE"
  fi
  install_command
  prepare_neptune_mounts
  prepare_updater_machine
  echo "Kernel files are prepared in $INSTALL_DIR"
  echo "Edit only the OPERATOR INPUT section in $ENV_FILE"
  echo "Then run: sudo kernel-install"
}

validate_install() {
  [ -f "$ENV_FILE" ] || { echo "Run the Kernel bootstrap command first." >&2; exit 2; }
  for command in docker curl openssl; do
    command -v "$command" >/dev/null 2>&1 || {
      echo "$command is required. Prepare the VPS with Sindri first." >&2
      exit 3
    }
  done
  docker compose version >/dev/null 2>&1 || {
    echo "Docker Compose v2 is required." >&2
    exit 3
  }
  access_key=$(get_env KERNEL_ACCESS_KEY)
  if [ -z "$access_key" ]; then
    access_key=$(get_env KERNEL_ADMIN_PASSWORD)
  fi
  public_url=$(get_env KERNEL_URL)
  image=$(get_env KERNEL_IMAGE)
  [ -n "$access_key" ] || { echo "Set KERNEL_ACCESS_KEY in .env." >&2; exit 2; }
  case "$public_url" in https://*.*) ;; *) echo "KERNEL_URL must be the public HTTPS URL." >&2; exit 2 ;; esac
  case "$public_url" in *CHANGE_ME*|*.example.com*) echo "Replace the example KERNEL_URL." >&2; exit 2 ;; esac
  printf '%s' "$image" | grep -Eq '^ghcr\.io/.+@sha256:[a-f0-9]{64}$' || {
    echo "KERNEL_IMAGE was not populated from a valid release." >&2
    exit 2
  }
  docker pull "$image" >/dev/null || {
    echo "Cannot pull the Kernel image. Make the GHCR package public or authenticate Docker to ghcr.io." >&2
    exit 14
  }
  set_env UPDATER_PUBLIC_HEALTH_URL ""
}

install_kernel() {
  require_root
  validate_install
  prepare_bootstrap_credentials
  prepare_neptune_mounts
  prepare_updater_machine
  cd "$INSTALL_DIR"
  "$INSTALL_DIR/updater/install.sh" kernel "$ENV_FILE" "$INSTALL_DIR/updater/updater-linux-amd64"
  servitor host configure-kernel --url "$(get_env KERNEL_URL)" --token-file "$(get_env UPDATER_MACHINE_TOKEN_HOST_FILE)" "$(get_env UPDATER_HOST_ID)"
  servitor backup install --payload "$SERVITOR_BACKUP_BUNDLE"
  docker compose --env-file "$ENV_FILE" -f compose.production.yaml config -q
  docker compose --env-file "$ENV_FILE" -f compose.production.yaml up -d
  port=$(get_env KERNEL_LISTEN_PORT)
  port=${port:-18180}
  for _ in $(seq 1 30); do
    if curl -fsS --max-time 3 "http://127.0.0.1:$port/api/health" >/dev/null; then
      echo "Kernel is healthy at $(get_env KERNEL_URL)"
      return 0
    fi
    sleep 2
  done
  docker compose --env-file "$ENV_FILE" -f compose.production.yaml ps >&2
  echo "Kernel did not become healthy within 60 seconds." >&2
  exit 15
}

case "$ACTION" in
  prepare) prepare ;;
  install) install_kernel ;;
  status)
    require_root
    cd "$INSTALL_DIR"
    docker compose --env-file "$ENV_FILE" -f compose.production.yaml ps
    ;;
  backup) enable_backup ;;
  credentials)
    require_root
    [ -f "$ENV_FILE" ] || { echo "Install Kernel first." >&2; exit 2; }
    prepare_bootstrap_credentials
    echo "One-time Volt and Saturn bootstrap credentials are ready."
    ;;
  *) echo "Usage: kernel-install [install|prepare|status|backup|credentials]" >&2; exit 2 ;;
esac
