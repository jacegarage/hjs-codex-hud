#!/bin/bash
set -euo pipefail
version=$(node -p "require('./package.json').version")
out=$(cd "$1" && pwd)
(cd "$out" && shasum -a 256 -c SHA256SUMS.txt)
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
export HOME="$temp/home" XDG_CONFIG_HOME="$temp/config"
mkdir -p "$HOME"
for pair in codex:cxhud antigravity:aghud; do
  id=${pair%:*}
  cmd=${pair#*:}
  prefix="$temp/$id"
  npm install --offline --global --prefix "$prefix" --ignore-scripts --no-audit --no-fund --os=darwin "$out/hjs-$id-hud-$version.tgz"
  entry="$prefix/bin/$cmd"
  node -e 'const p = require(process.argv[1]); if (p.private !== true || p.publishConfig) process.exit(1)' "$prefix/lib/node_modules/hjs-$id-hud/package.json"
  test "$("$entry" --version)" = "$version"
  "$entry" preview --plain --columns 120
  "$entry" theme list > "$temp/themes-$id"
  test "$(wc -l < "$temp/themes-$id")" -eq 20
  test "$(ls -1 "$prefix/bin" | wc -l)" -eq 1
  src="$prefix/lib/node_modules/hjs-$id-hud/src"
  if [[ "$id" = antigravity ]]; then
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
cmp "$temp/themes-codex" "$temp/themes-antigravity"
