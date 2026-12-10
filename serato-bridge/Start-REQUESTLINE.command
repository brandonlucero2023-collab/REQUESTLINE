#!/bin/bash
cd -- "$(dirname -- "$0")" || exit 1
umask 077
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
runtime_version=v22.23.5
runtime_dir="$PWD/.requestline-node-$runtime_version"
portable_npm="$runtime_dir/lib/node_modules/npm/bin/npm-cli.js"
fail() { echo "REQUESTDROP setup: $*" >&2; exit 1; }
major=$(sw_vers -productVersion | cut -d. -f1)
[ "$major" -ge 11 ] 2>/dev/null || fail "macOS 11 or newer is needed for this companion."
use_node_22() {
  local version
  [ -x "$1" ] && [ -f "$2" ] || return 1
  version=$("$1" --version 2>/dev/null) || return 1
  [[ "$version" == v22.* ]] || return 1
  node_bin="$1"
  npm_cli="$2"
}
install_portable_node() (
  set -e
  case "$(uname -m)" in
    x86_64) arch=x64; checksum=c53383238206b9ae4db23c5d8a63645e2e753bec8ab51a49cc81939aa64e9422 ;;
    arm64) arch=arm64; checksum=e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d ;;
    *) echo "Unsupported Mac architecture." >&2; exit 1 ;;
  esac
  archive="node-$runtime_version-darwin-$arch.tar.gz"
  temp_dir=$(mktemp -d "$PWD/.requestline-node.XXXXXX") || exit 1
  trap 'rm -rf -- "$temp_dir"' EXIT
  echo "Preparing private Node.js runtime. No system installation required."
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 2 --max-time 180 \
    "https://nodejs.org/dist/$runtime_version/$archive" -o "$temp_dir/$archive" || exit 1
  (cd "$temp_dir" && printf '%s  %s\n' "$checksum" "$archive" | shasum -a 256 -c -) || exit 1
  tar -xzf "$temp_dir/$archive" -C "$temp_dir" || exit 1
  candidate="$temp_dir/$(basename "$archive" .tar.gz)"
  "$candidate/bin/node" --version || exit 1
  [ -f "$candidate/lib/node_modules/npm/bin/npm-cli.js" ] || exit 1
  # Replace only this companion's damaged runtime, after verifying the new one.
  if [ -e "$runtime_dir" ] || [ -L "$runtime_dir" ]; then
    mv -- "$runtime_dir" "$temp_dir/old-runtime" || exit 1
  fi
  if ! mv -- "$candidate" "$runtime_dir"; then
    [ ! -e "$temp_dir/old-runtime" ] || mv -- "$temp_dir/old-runtime" "$runtime_dir"
    exit 1
  fi
)
if ! use_node_22 "$runtime_dir/bin/node" "$portable_npm" &&
   ! use_node_22 "$(command -v node)" "$(command -v npm)"; then
  install_portable_node || fail "Node download or verification failed. Check the internet connection and reopen this launcher."
  use_node_22 "$runtime_dir/bin/node" "$portable_npm" || fail "Node could not start on this Mac."
fi
export PATH="$(dirname -- "$node_bin"):$PATH"
if ! "$node_bin" bridge.cjs --check; then
  echo "Installing or repairing companion dependencies…"
  "$node_bin" "$npm_cli" ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ || fail "Dependency installation failed. Reopen this launcher with internet access."
  "$node_bin" bridge.cjs --check || fail "Companion self-check failed. Copy the error above for support."
fi
if [ "${1:-}" = "--prepare" ]; then exit 0; fi
exec "$node_bin" bridge.cjs
