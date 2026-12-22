import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const commit = readFileSync(join(root, 'src/tmux-setup.mjs'), 'utf8')
    .match(/TMUX_KITTY_COMMIT = '([a-f0-9]{40})'/)[1];
const assetName = arch => `hjs-tmux-kitty-macos-${arch}-${commit.slice(0, 8)}.tar.gz`;

// A stand-in for the gh CLI: serves releases recorded under FAKE_GH_DATA.
async function fakeGh(t) {
    const dir = await mkdtemp(join(tmpdir(), 'hud-reuse-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const bin = join(dir, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'gh'), `#!/bin/sh
set -eu
data="$FAKE_GH_DATA"
case "$1 $2" in
  "release list") cat "$data/releases" ;;
  "release view") cat "$data/$3/assets" ;;
  "release download")
    tag="$3"; shift 3
    patterns=""; target=""
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --pattern) patterns="$patterns $2"; shift 2 ;;
        --dir) target="$2"; shift 2 ;;
        *) shift ;;
      esac
    done
    for pattern in $patterns; do cp "$data/$tag/$pattern" "$target/"; done ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`, { mode: 0o700 });
    await writeFile(join(dir, 'releases'), '');
    return { dir, env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FAKE_GH_DATA: dir } };
}

async function publish(gh, tag, files, { corrupt = false } = {}) {
    const dir = join(gh.dir, tag);
    await mkdir(dir, { recursive: true });
    const sums = files.map(file => (corrupt ? '0'.repeat(64)
        : createHash('sha256').update(file.content).digest('hex')) + '  ' + file.name);
    for (const file of files) await writeFile(join(dir, file.name), file.content);
    await writeFile(join(dir, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
    await writeFile(join(dir, 'assets'), [...files.map(file => file.name), 'SHA256SUMS.txt'].join('\n') + '\n');
    await appendFile(join(gh.dir, 'releases'), tag + '\n');
}

function reuse(gh, arch, destination) {
    return spawnSync('python3', ['-I', join(root, 'scripts/reuse-tmux-candidate.py'), arch, destination],
        { env: gh.env, encoding: 'utf8' });
}

test('reuses a published tmux candidate only when its checksum matches', async t => {
    const gh = await fakeGh(t);
    await publish(gh, 'v0.5.5-hubery', [{ name: assetName('arm64'), content: 'verified-arm64' }]);
    await publish(gh, 'v0.5.4-hubery', [{ name: assetName('arm64'), content: 'corrupt-arm64' }], { corrupt: true });
    await publish(gh, 'v0.5.3-hubery', [{ name: assetName('x86_64'), content: 'corrupt-x86_64' }], { corrupt: true });
    await writeFile(join(gh.dir, 'releases'), 'v0.5.4-hubery\nv0.5.5-hubery\nv0.5.3-hubery\n');
    const out = join(gh.dir, 'out');
    const reused = reuse(gh, 'arm64', join(out, 'arm64'));
    assert.equal(reused.status, 0, reused.stderr);
    assert.equal(await readFile(join(out, 'arm64', assetName('arm64')), 'utf8'), 'verified-arm64');
    assert.ok(!existsSync(join(out, 'arm64', '.download')));
    const corrupt = reuse(gh, 'x86_64', join(out, 'x86_64'));
    assert.equal(corrupt.status, 1);
    assert.ok(!existsSync(join(out, 'x86_64', assetName('x86_64'))));
    assert.ok(!existsSync(join(out, 'x86_64', '.download')));
});
