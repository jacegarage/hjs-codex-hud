#!/bin/bash
set -euo pipefail
version=$(node -p "require('./package.json').version")
out=$(cd "$1" && pwd)
(cd "$out" && shasum -a 256 -c SHA256SUMS.txt)
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
export HOME="$temp/home" XDG_CONFIG_HOME="$temp/config"
mkdir -p "$HOME"
for pair in claude:cchud codex:cxhud antigravity:aghud; do
  id=${pair%:*}
  cmd=${pair#*:}
  prefix="$temp/$id"
  archive="$out/hjs-$id-hud-$version.tgz"
  if [[ "${2:-}" = --extract ]]; then
    # Linux runners cannot install Darwin-only packages. Run the actual archived binaries.
    mkdir -p "$prefix"
    tar -xzf "$archive" -C "$prefix"
    root="$prefix/package"
    entry="$root/bin/$cmd.mjs"
  else
    npm install --offline --global --prefix "$prefix" --ignore-scripts --no-audit --no-fund "$archive"
    root="$prefix/lib/node_modules/hjs-$id-hud"
    entry="$prefix/bin/$cmd"
  fi
  node -e 'const p = require(process.argv[1]); if (p.private !== true || p.publishConfig || p.bin[process.argv[2]] !== "bin/" + process.argv[2] + ".mjs" || p.os.join() !== "darwin") process.exit(1)' "$root/package.json" "$cmd"
  test "$("$entry" --version)" = "$version"
  "$entry" preview --plain --columns 120
  "$entry" tmux status | grep -q Kitty
  "$entry" theme list > "$temp/themes-$id"
  test "$(wc -l < "$temp/themes-$id")" -eq 20
  if [[ "$id" = claude ]]; then
    test "$(ls -1 "$root/bin" | wc -l)" -eq 2
    if [[ "${2:-}" = --extract ]]; then shortcut="$root/bin/ccx.mjs"; else shortcut="$prefix/bin/ccx"; fi
    test "$("$shortcut" --version)" = "$version"
    "$shortcut" --help | grep -q 'ccx'
  else
    test "$(ls -1 "$root/bin" | wc -l)" -eq 1
  fi
  src="$root/src"
  if [[ "$id" = claude ]]; then
    "$entry" install
    "$entry" install
    printf '%s' '{"session_name":"试运行"}' | "$entry" status --plain | grep '试运行'
    "$entry" uninstall
  elif [[ "$id" = antigravity ]]; then
    test ! -e "$src/rollout.mjs" && test ! -e "$src/codex-footer.mjs" || exit 1
    "$entry" install
    "$entry" install
    printf '%s' '{"agent_state":"idle"}' | "$entry" status --plain | grep '待命'
    "$entry" uninstall
  else
    test ! -e "$src/antigravity.mjs"
    printf '%s\n' '{"jsonrpc":"2.0","method":"tools/list","id":1}' | "$entry" _footer | grep -q 'ui://hjs-agent-hud/footer'
  fi
done
cmp "$temp/themes-claude" "$temp/themes-codex"
cmp "$temp/themes-codex" "$temp/themes-antigravity"
