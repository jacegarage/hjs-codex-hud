import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, paneBackend, privateTmuxConfig, privateTmuxExecutable } from '../src/launcher.mjs';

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


test('private tmux binary is explicitly selected without changing existing tmux clients', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'hud-tmux-selection-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const defaults = join(dir, 'tmux');
    const candidate = join(dir, 'tmux-kitty');
    const configDir = join(dir, 'hjs-codex-hud');
    const conf = join(configDir, 'tmux.json');
    const log = join(dir, 'calls');
    const script = label => `#!/bin/sh
if [ "$1" = 'display-message' ]; then printf '100 30\\n'; fi
if [ "$1" = 'split-window' ]; then printf '%%9\\n'; fi
printf '%s %s\\n' '${label}' "$1" >> "$HUD_TEST_LOG"
`;
    await writeFile(defaults, script('system'), { mode: 0o700 });
    await writeFile(candidate, script('candidate'), { mode: 0o700 });
    await mkdir(configDir);
    const env = { PATH: dir, XDG_CONFIG_HOME: dir, HUD_TEST_LOG: log };
    assert.equal(await privateTmuxExecutable(env), defaults);
    await writeFile(conf, JSON.stringify({ binary: candidate }));
    assert.equal(await privateTmuxExecutable(env), candidate);
    const ordinary = await paneBackend({ ...env, TMUX: '/tmp/existing,1,0', TMUX_PANE: '%2',
        HJS_HUD_PRIVATE_TMUX_BIN: candidate, HJS_HUD_PRIVATE_TMUX_SOCKET: '/tmp/private' });
    await ordinary.close('%9');
    const privateBackend = await paneBackend({ ...env, TMUX: '/tmp/private,1,0', TMUX_PANE: '%2',
        HJS_HUD_PRIVATE_TMUX_BIN: candidate, HJS_HUD_PRIVATE_TMUX_SOCKET: '/tmp/private' });
    await privateBackend.close('%9');
    assert.deepEqual((await readFile(log, 'utf8')).trim().split('\n'), ['system kill-pane', 'candidate kill-pane']);
    await writeFile(conf, JSON.stringify({ binary: join(dir, 'missing') }));
    await assert.rejects(privateTmuxExecutable(env), /tmux/);
    await writeFile(conf, JSON.stringify({ binary: 'tmux' }));
    await assert.rejects(privateTmuxExecutable(env), /tmux/);
});

test('private launcher passes only the selected binary and socket to its own server', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'hud-private-server-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const candidate = join(dir, 'tmux-candidate');
    const log = join(dir, 'log');
    await mkdir(join(dir, 'hjs-codex-hud'));
    await writeFile(join(dir, 'hjs-codex-hud', 'tmux.json'), JSON.stringify({ binary: candidate }));
    await writeFile(candidate, `#!/bin/sh
if [ "$5" = 'new-session' ]; then
    printf '%s\\n' "$HJS_HUD_PRIVATE_TMUX_BIN" "$HJS_HUD_PRIVATE_TMUX_SOCKET" "$2" > "$HUD_TEST_LOG"
fi
exit 0
`, { mode: 0o700 });
    const env = { PATH: dir, XDG_CONFIG_HOME: dir, HUD_TEST_LOG: log };
    await launch('/fake/entry.mjs', { env, split: true, restartArgs: ['pane'] });
    const [binary, recordedSocket, socketArg] = (await readFile(log, 'utf8')).trim().split('\n');
    assert.equal(binary, candidate);
    assert.equal(recordedSocket, socketArg);
    assert.match(socketArg, /hjs-hud-tmux-.*\/socket$/);
});
