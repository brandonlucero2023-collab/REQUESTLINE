#!/bin/bash
cd -- "$(dirname -- "$0")" || exit 1
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

use_node_22() {
  local version
  [ -x "$1" ] && [ -f "$2" ] || return 1
  version=$("$1" --version 2>&1)
  if [ $? -ne 0 ]; then
    printf '%s\n' "$version" >&2
    return 1
  fi
  [[ "$version" == v22.* ]] || return 1
  node_bin="$1"
  npm_cli="$2"
}

install_portable_node() {
  local arch checksum archive
  case "$(uname -m)" in
    x86_64) arch=x64; checksum=c53383238206b9ae4db23c5d8a63645e2e753bec8ab51a49cc81939aa64e9422 ;;
    arm64) arch=arm64; checksum=e7131995759b61a0170b646010d2ad35a5d37b4cb0d471f3e8317eac6f742f3d ;;
    *) echo "This Mac architecture is unsupported."; return 1 ;;
  esac

  archive="node-$runtime_version-darwin-$arch.tar.gz"
  temp_dir=$(mktemp -d "$PWD/.requestline-node.XXXXXX") || return 1
  trap 'rm -rf -- "$temp_dir"' EXIT
  echo "Downloading Node.js 22 for this companion. This does not change your Mac’s installed Node."
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 2 --max-time 180 \
    "https://nodejs.org/dist/$runtime_version/$archive" -o "$temp_dir/$archive" || return 1
  if ! (cd "$temp_dir" && printf '%s  %s\n' "$checksum" "$archive" | shasum -a 256 -c -); then
    echo "The Node.js download could not be verified."
    return 1
  fi
  tar -xzf "$temp_dir/$archive" -C "$temp_dir" || return 1
  mv -- "$temp_dir/${archive%.tar.gz}" "$runtime_dir" || return 1
  rm -rf -- "$temp_dir"
  trap - EXIT
}

runtime_version=v22.23.5
runtime_dir="$PWD/.requestline-node-$runtime_version"
portable_npm="$runtime_dir/lib/node_modules/npm/bin/npm-cli.js"

if ! use_node_22 "$runtime_dir/bin/node" "$portable_npm" &&
   ! use_node_22 "$(command -v node)" "$(command -v npm)"; then
  if [ -e "$runtime_dir" ] || ! install_portable_node ||
     ! use_node_22 "$runtime_dir/bin/node" "$portable_npm"; then
    echo "Node.js 22 could not start on this Mac. Send the message above to REQUESTDROP support."
    exit 1
  fi
fi

export PATH="$(dirname -- "$node_bin"):$PATH"
if [ ! -f node_modules/serato-connect/dist/remote/client.js ] || [ ! -d node_modules/bonjour-service ]; then
  "$node_bin" "$npm_cli" ci --ignore-scripts --no-audit --no-fund || exit 1
fi
if [ "${1:-}" = --prepare ]; then exit 0; fi
exec "$node_bin" bridge.cjs
