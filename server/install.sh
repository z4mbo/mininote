#!/usr/bin/env bash
# Install one isolated instance from a trusted checkout on Linux with systemd.
set -euo pipefail
umask 022
cd -- "$(dirname -- "$0")/.."
mode=${1:---local}
case "$mode" in
  --local|--tailscale|--check) ;;
  *) echo 'Usage: sudo bash server/install.sh [--local|--tailscale|--check]' >&2; exit 2 ;;
esac
fail() { printf '%s\n' "$*" >&2; exit 1; }
for tool in systemd-run systemctl curl sha256sum tar xz install mktemp python3; do
  command -v "$tool" >/dev/null || fail "Missing $tool"
done
test -d /run/systemd/system || fail 'This installer requires Linux with systemd.'
if [[ ! -f package-lock.json || ! -f server/mininote.service || ! -f src/main.tsx ]]; then fail 'Incomplete source tree.'; fi
base=/opt/mininote
unit=/etc/systemd/system/mininote.service
# This is a public client URL. Never allow a token, secret or private
# environment file to enter the browser build.
client_file=/etc/mininote/convex.url
if [[ ! -v VITE_CONVEX_URL && -f "$base/.mininote-install" && -f "$client_file" ]]; then
  VITE_CONVEX_URL=$(cat "$client_file")
fi
client=${VITE_CONVEX_URL-}
if [[ -n "$client" && ! "$client" =~ ^https://[a-z0-9][a-z0-9-]*\.([a-z0-9-]+\.)?convex\.cloud$ ]]; then
  fail 'VITE_CONVEX_URL must be a public https:// deployment address ending in .convex.cloud.'
fi
port=8443
url=http://127.0.0.1:4317
if [[ -e "$base" && ! -f "$base/.mininote-install" ]]; then fail "Another installation uses $base."; fi
if [[ -e "$unit" && ! -f "$base/.mininote-install" ]]; then fail 'A mininote service already exists.'; fi
if [[ ! -f "$base/.mininote-install" ]]; then
  for entry in /var/lib/mininote /var/lib/private/mininote /etc/mininote; do
    if [[ -e "$entry" || -L "$entry" ]]; then fail "Choose a clean machine or migrate the existing $entry first."; fi
  done
  if getent passwd mininote >/dev/null; then fail 'A mininote account already exists.'; fi
  python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",4317)); s.close()' || fail 'Loopback port 4317 is in use.'
fi

# Check for other Serve routes before touching the machine. Accept a previous
# route only when it belongs to this installer and still has our target.
if [[ "$mode" == --tailscale ]]; then
  command -v tailscale >/dev/null || fail 'Connect Tailscale first.'
  host=$(tailscale status --json | python3 -c '
import json,re,sys
info=json.load(sys.stdin)
host=info["Self"]["DNSName"].rstrip(".")
if info.get("BackendState")!="Running" or not re.fullmatch(r"[a-z0-9.-]+\.ts\.net",host): sys.exit("Connect Tailscale with MagicDNS first.")
print(host)')
  url="https://$host:$port"
  existing=$(tailscale serve status --json | python3 -c '
import json,sys
cfg=json.load(sys.stdin) or {}
address=sys.argv[1]
port=address.rsplit(":",1)[1]
if any(v and k.endswith(":"+port) for k,v in cfg.get("AllowFunnel",{}).items()): sys.exit("Refusing to use a publicly exposed port.")
handlers=cfg.get("Web",{}).get(address,{}).get("Handlers",{})
occupied=port in cfg.get("TCP",{}) or any(k.endswith(":"+port) for k in cfg.get("Web",{}))
if occupied and handlers!={"/":{"Proxy":"http://127.0.0.1:4317"}}:sys.exit("Serve port 8443 already has a route.")
print("yes" if occupied else "no")
' "$host:$port")
  if [[ "$existing" == yes && ! -f "$base/.mininote-install" ]]; then fail 'Serve route already exists.'; fi
elif [[ "$mode" == --local && -e /etc/mininote/origin.conf ]] && grep -q '^MININOTE_ORIGINS=https:' /etc/mininote/origin.conf; then
  fail 'This instance uses Tailscale. Run the installer with --tailscale to preserve that route.'
fi

version=v24.24.0
case "$(uname -m)" in
  x86_64) arch=x64; hash=e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17 ;;
  aarch64|arm64) arch=arm64; hash=1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31 ;;
  *) fail 'Use an x86-64 or ARM64 Linux host.' ;;
esac
if [[ "$mode" == --check ]]; then echo 'Local prerequisites checked. No changes made.'; exit 0; fi
[[ "$EUID" == 0 ]] || fail 'Run this installer as root.'
install -d -m 755 "$base" /etc/mininote
touch "$base/.mininote-install"
stage=$(mktemp -d "$base/build-XXXXXXXX")
chmod 755 "$stage"
install -d -m 755 "$stage/runtime"
archive="node-$version-linux-$arch.tar.xz"
curl --fail --silent --show-error --proto '=https' -o "$stage/$archive" "https://nodejs.org/dist/$version/$archive"
printf '%s  %s\n' "$hash" "$stage/$archive" | sha256sum -c -
tar -xJf "$stage/$archive" --strip-components=1 --no-same-owner -C "$stage/runtime"
rm -f -- "$stage/$archive"

# Copy only source and public assets. Never copy a checkout's environment,
# node_modules, desktop targets, test output, vaults or signing keys.
install -d -m 755 "$stage/source"
tar --exclude='server/data' --exclude='*.key' --exclude='.env*' -cf - \
  package-lock.json package.json tsconfig.json vercel.json vite.config.ts index.html \
  api convex public scripts server src | tar -xf - --no-same-owner -C "$stage/source"
chmod -R a+rX "$stage/source"

# Build in a private temporary directory with an ephemeral identity and no
# write access to the operating system, existing installation or live vault.
# Only the final distribution crosses back through stdout.
systemd-run --quiet --wait --collect --pipe \
  --property=DynamicUser=yes --property=User=mininote-build \
  --property=NoNewPrivileges=yes --property=ProtectHome=yes --property=PrivateTmp=yes \
  --property=ProtectSystem=strict --property=PrivateDevices=yes \
  --setenv="VITE_CONVEX_URL=$client" \
  --working-directory="$stage/source" --setenv="PATH=$stage/runtime/bin:/usr/bin:/bin" --setenv=HOME=/tmp \
  /bin/sh -eu -c '
     mkdir /tmp/work
     cp -R . /tmp/work/
     cd /tmp/work
     npm ci --ignore-scripts --no-fund --no-audit >&2
     npm run build >&2
     npm prune --omit=dev --ignore-scripts --no-fund --no-audit >&2
     tar -cf - dist server api node_modules package.json vercel.json
  ' | tar -xf - --no-same-owner -C "$stage"
if [[ ! -f "$stage/dist/editor.html" || ! -f "$stage/server/index.mjs" ]]; then fail 'Build failed.'; fi
install -m 644 server/mininote.service "$unit"
printf '%s\n' "$client" > "$client_file"
printf 'MININOTE_ORIGINS=%s\n' "$url" > /etc/mininote/origin.conf
ln -s "$stage" "$stage-link"
mv -Tf "$stage-link" "$base/current"
systemctl daemon-reload
# Always initialize or detect the key with the same StateDirectory and user as
# the service. StateDirectory may be backed by /var/lib/private on systemd.
systemd-run --quiet --wait --collect --pipe --property=DynamicUser=yes --property=User=mininote \
  --property=StateDirectory=mininote --property=StateDirectoryMode=0700 --property=UMask=0077 \
  --working-directory="$stage" --setenv=MININOTE_KEY_FILE=/var/lib/mininote/sync.key \
  /bin/sh -eu -c 'if [ ! -e /var/lib/mininote/sync.key ]; then runtime/bin/node server/index.mjs --init; fi'
systemctl enable mininote.service
systemctl restart mininote.service
curl --silent --fail --show-error --retry 6 --retry-delay 1 --retry-connrefused http://127.0.0.1:4317/api/info | grep -q '"mode":"self"' || fail 'Health check failed. Check journalctl -u mininote.'
if [[ "$mode" == --tailscale && "$existing" == no ]]; then
  tailscale serve --bg --https="$port" http://127.0.0.1:4317
fi
printf 'Mininote is listening at %s\nPrivate key file: /var/lib/mininote/sync.key\n' "$url"
