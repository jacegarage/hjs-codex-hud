import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { paneBackend, privateTmuxConfig } from '../src/launcher.mjs';

// The existing tmux session is identified by its pane ID. Commands use argv
// rather than shell interpolation, even if the watcher path contains spaces.
test('tmux backend opens and closes only the session HUD pane', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'hud backend '));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const log = join(dir, 'calls');
    await writeFile(join(dir, 'tmux'), `#!/bin/sh
printf '%s\\n' "$@" >> "$HUD_TEST_LOG"
case "$1" in
    display-message) printf '120 40\\n' ;;
    split-window) printf '%%8\\n' ;;
esac
`, { mode: 0o700 });
    const env = { PATH: dir, TMUX: '/tmp/mock,1,0', TMUX_PANE: '%7', HUD_TEST_LOG: log };
    const backend = await paneBackend(env);
    assert.equal(backend.name, 'tmux');
    const entry = join(dir, 'entry file.mjs');
    const control = join(dir, 'control file.json');
    const { surface } = await backend.open(entry, control);
    assert.equal(surface, '%8');
    await backend.close(surface);
    assert.deepEqual((await readFile(log, 'utf8')).trim().split('\n'), [
        'display-message', '-p', '-t', '%7', '#{pane_width} #{pane_height}',
        'split-window', '-v', '-d', '-P', '-F', '#{pane_id}',
        '-t', '%7', '-l', '12', '-c', process.cwd(),
        process.execPath, entry, '_watch', control,
        'kill-pane', '-t', '%8',
    ]);
    assert.equal(await paneBackend({ PATH: dir }), undefined);
});


test('private tmux enables mouse forwarding and negotiates extended keys independently', () => {
    assert.match(privateTmuxConfig, /^set -g mouse on$/m);
    assert.match(privateTmuxConfig, /^set -s extended-keys on$/m);
    assert.match(privateTmuxConfig, /^set -s extended-keys-format csi-u$/m);
    assert.match(privateTmuxConfig, /^set -g history-limit 100000$/m);
});
