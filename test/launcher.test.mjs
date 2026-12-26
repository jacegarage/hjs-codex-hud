import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, paneBackend, panePreference, privateConfigFor, privateTmuxConfig, privateTmuxExecutable, warpSuperKeyConfig } from '../src/launcher.mjs';
import { sanitizeTitle, syncPrivateTmuxTitle } from '../src/pane.mjs';
import { configureTmux } from '../src/tmux-setup.mjs';

test('both doctor commands report the default and explicit policies', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'hud-doctor-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    for (const entry of ['cxhud', 'aghud']) {
        const cli = fileURLToPath(new URL('../bin/' + entry + '.mjs', import.meta.url));
        for (const policy of [undefined, 'inline']) {
            const env = { HOME: dir, PATH: dir, HJS_AGENT_HUD_CODEX_BIN: process.execPath };
            if (policy) env.HJS_HUD_PANE_BACKEND = policy;
            let output;
            try {
                output = execFileSync(process.execPath, [cli, 'doctor'], { env, encoding: 'utf8' });
            } catch (error) {
                // Codex doctor reports unsupported platforms on the Linux packaging runner.
                if (entry !== 'cxhud' || process.platform === 'darwin' || error.status !== 1) throw error;
                output = error.stdout;
            }
            assert.ok(output.includes('分屏策略 ' + (policy ?? 'tmux')));
        }
    }
});

test('prefer tmux by default and allow native cmux only on request', async () => {
    const env = { CMUX_WORKSPACE_ID: 'w', CMUX_SURFACE_ID: 's', CMUX_BUNDLED_CLI_PATH: process.execPath, PATH: '' };
    assert.equal(panePreference(env), 'tmux');
    assert.equal(await paneBackend(env), undefined);
    for (const mode of ['auto', 'native']) {
        assert.equal((await paneBackend({ ...env, HJS_HUD_PANE_BACKEND: mode })).name, 'cmux');
    }
    assert.equal(await paneBackend({ ...env, HJS_HUD_PANE_BACKEND: 'inline' }), undefined);
    assert.throws(() => panePreference({ HJS_HUD_PANE_BACKEND: 'bad' }));
});

test('only opted-in cmux and Warp splits forward the session or agent title, and Warp translates Super edit keys', () => {
    assert.equal(privateConfigFor({}, true), privateTmuxConfig);
    const cmuxHosts = [
        { CMUX_WORKSPACE_ID: 'test' },
        { CMUX_SURFACE_ID: 'test' },
        { CMUX_PANEL_ID: 'test' },
        { CMUX_BUNDLE_ID: 'test' },
        { CMUX_BUNDLED_CLI_PATH: 'test' },
    ];
    for (const env of cmuxHosts) {
        assert.equal(privateConfigFor(env, false), privateTmuxConfig);
        const config = privateConfigFor(env, true);
        assert.ok(!config.includes('s-Left'));
        assert.ok(config.includes("set -g set-titles-string '#{?@hjs_hud_title,#{@hjs_hud_title},#{P:#{?@hjs_hud,,#{pane_title}}}}'"));
        assert.match(config, /^set -g set-titles on$/m);
    }
    const warpHosts = [
        { WARP_TERMINAL_SESSION_UUID: 'test' },
        { WARP_CLIENT_VERSION: 'v0.2026' },
        { WARP_IS_LOCAL_SHELL_SESSION: '1' },
        { TERM_PROGRAM: 'WarpTerminal' },
        { __CFBundleIdentifier: 'dev.warp.Warp-Stable' },
    ];
    for (const env of warpHosts) {
        assert.equal(privateConfigFor(env, false), privateTmuxConfig + warpSuperKeyConfig);
        const config = privateConfigFor(env, true);
        for (const line of [
            'bind-key -T root s-Left send-keys C-a',
            'bind-key -T root s-Right send-keys C-e',
            'bind-key -T root s-BSpace send-keys C-u',
            'bind-key -T root s-DC send-keys C-k',
        ]) {
            assert.ok(config.includes(line), line);
        }
        assert.ok(config.includes("set -g set-titles-string '#{?@hjs_hud_title,#{@hjs_hud_title},#{P:#{?@hjs_hud,,#{pane_title}}}}'"));
        assert.match(config, /^set -g set-titles on$/m);
    }
});

test('syncPrivateTmuxTitle updates only the HUD-owned tmux server on cmux and Warp', async () => {
    assert.equal(sanitizeTitle('  20261226-测试\n\x1b标题  '), '20261226-测试 标题');
    const calls = [];
    const run = async (bin, args) => { calls.push([bin, ...args]); };
    const warpEnv = {
        WARP_TERMINAL_SESSION_UUID: 'uuid',
        HJS_HUD_PRIVATE_TMUX_BIN: '/opt/tmux',
        HJS_HUD_PRIVATE_TMUX_SOCKET: '/tmp/private/socket',
        TMUX: '/tmp/private/socket,123,0',
    };
    assert.equal(await syncPrivateTmuxTitle('20261226-Warp标题\n', warpEnv, run), true);
    assert.deepEqual(calls, [
        ['/opt/tmux', '-S', '/tmp/private/socket', 'set-option', '-g', '@hjs_hud_title', '20261226-Warp标题'],
        ['/opt/tmux', '-S', '/tmp/private/socket', 'refresh-client', '-S'],
    ]);
    calls.length = 0;
    assert.equal(await syncPrivateTmuxTitle('20261226-Warp标题', { ...warpEnv, TMUX: '/tmp/other/socket,1,0' }, run), false);
    assert.equal(await syncPrivateTmuxTitle('20261226-普通终端', { ...warpEnv, WARP_TERMINAL_SESSION_UUID: '' }, run), false);
    assert.equal(await syncPrivateTmuxTitle('   ', warpEnv, run), false);
    assert.deepEqual(calls, []);
});

test('agy-pane opts into cmux title forwarding', async () => {
    const source = await readFile(new URL('../src/agy-pane.mjs', import.meta.url), 'utf8');
    assert.match(source, /forwardTitle:\s*true/);
});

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

test('only the HUD-owned tmux server configures the HUD pane', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'hud marker '));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const log = join(dir, 'calls');
    await writeFile(join(dir, 'tmux'), `#!/bin/sh
printf '%s\\n' "$*" >> "$HUD_TEST_LOG"
case "$1" in
    display-message) printf '120 40\\n' ;;
    split-window) printf '%%8\\n' ;;
esac
`, { mode: 0o700 });
    const base = { PATH: dir, TMUX_PANE: '%7', HUD_TEST_LOG: log };
    const entry = join(dir, 'entry.mjs');
    const control = join(dir, 'control.json');
    const owned = await paneBackend({ ...base, TMUX: '/tmp/private,1,0',
        HJS_HUD_PRIVATE_TMUX_BIN: join(dir, 'tmux'), HJS_HUD_PRIVATE_TMUX_SOCKET: '/tmp/private' });
    await owned.open(entry, control);
    const calls = await readFile(log, 'utf8');
    assert.match(calls, /^set-option -p -t %8 @hjs_hud 1$/m);
    // Every frame clears the screen. Without this, tmux keeps each old frame in the pane's
    // scrollback and a mouse drag (copy mode) shows them stacked over the live frame.
    assert.match(calls, /^set-option -p -t %8 scroll-on-clear off$/m);
    assert.match(calls, /^clear-history -t %8$/m);
    await rm(log);
    const foreign = await paneBackend({ ...base, TMUX: '/tmp/someone-else,1,0' });
    await foreign.open(entry, control);
    assert.doesNotMatch(await readFile(log, 'utf8'), /@hjs_hud|scroll-on-clear|clear-history/);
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
    const configDir = join(dir, 'hjs-agent-hud');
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

test('private launcher keeps keyboard shortcuts for the agent and preserves pointer scrolling', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'hud-private-server-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const candidate = join(dir, 'tmux-candidate');
    const log = join(dir, 'log');
    await mkdir(join(dir, 'hjs-agent-hud'));
    await writeFile(join(dir, 'hjs-agent-hud', 'tmux.json'), JSON.stringify({ binary: candidate }));
    await writeFile(candidate, `#!/bin/sh
if [ "$5" = 'new-session' ] && [ "$6" = '-c' ]; then
    printf '%s\\n' "$HJS_HUD_PRIVATE_TMUX_BIN" "$HJS_HUD_PRIVATE_TMUX_SOCKET" "$2" > "$HUD_TEST_LOG"
    /bin/cat "$4" > "$HUD_TEST_LOG.conf"
    shift 11
    printf 0 > "$1"
fi
exit 0
`, { mode: 0o700 });
    const env = { PATH: dir, XDG_CONFIG_HOME: dir, HUD_TEST_LOG: log,
        CMUX_WORKSPACE_ID: 'workspace:1', CMUX_SURFACE_ID: 'surface:1' };
    await launch('/fake/entry.mjs', { env, split: true, restartArgs: ['pane'] });
    const [binary, recordedSocket, socketArg] = (await readFile(log, 'utf8')).trim().split('\n');
    const config = await readFile(log + '.conf', 'utf8');
    assert.match(config, /^set -g prefix None$/m);
    assert.match(config, /^set -g prefix2 None$/m);
    const commands = config.split('\n');
    for (const table of ['root', 'prefix', 'move', 'copy-mode', 'copy-mode-vi']) {
        assert.ok(commands.includes('unbind-key -aq -T ' + table));
    }
    for (const binding of commands.filter(line => line.startsWith('bind-key '))) {
        assert.match(binding, /^bind-key -T (root|copy-mode|copy-mode-vi) (Mouse|Wheel)/);
    }
    for (const direction of ['Up', 'Down']) {
        assert.ok(commands.some(line => line.startsWith('bind-key -T root Wheel' + direction + 'Pane ')));
    }
    // The HUD pane ignores the wheel, but click and drag must keep selecting and copying its text.
    for (const key of ['WheelUpPane', 'WheelDownPane']) {
        const line = commands.find(entry => entry.startsWith('bind-key -T root ' + key + ' '));
        assert.ok(line, key);
        assert.ok(line.startsWith('bind-key -T root ' + key + ' if-shell -F -t = "#{@hjs_hud}" "" { '), key);
    }
    for (const key of ['MouseDown1Pane', 'MouseDrag1Pane']) {
        const line = commands.find(entry => entry.startsWith('bind-key -T root ' + key + ' '));
        assert.ok(line, key);
        assert.ok(!line.includes('@hjs_hud'), key);
    }
    assert.ok(commands.includes('bind-key -T copy-mode MouseDragEnd1Pane send-keys -X copy-pipe-and-cancel'));
    assert.equal(binary, candidate);
    assert.equal(recordedSocket, socketArg);
    assert.match(socketArg, /hjs-hud-tmux-.*\/socket$/);
});


test('old tmux falls back to an embedded status line without relaunching the agent', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'hud-tmux-fallback-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const tmux = join(dir, 'tmux');
    const agent = join(dir, 'agent');
    const log = join(dir, 'calls');
    await writeFile(tmux, '#!/bin/sh\nexit 1\n', { mode: 0o700 });
    await writeFile(agent, '#!/bin/sh\nprintf "%s\\n" "$@" >> "$HUD_TEST_LOG"\n', { mode: 0o700 });
    const env = { PATH: dir, XDG_CONFIG_HOME: dir, HUD_TEST_LOG: log,
        CMUX_WORKSPACE_ID: 'w', CMUX_SURFACE_ID: 's', CMUX_BUNDLED_CLI_PATH: agent };
    const code = await launch('/fake/entry.mjs', { binary: agent, env, split: true,
        argsFor: directory => [directory ? 'separate' : 'inline'], restartArgs: ['pane'] });
    assert.equal(code, 0);
    assert.equal((await readFile(log, 'utf8')).trim(), 'inline');
});


test('tmux preference can be validated, persisted and reset without touching PATH', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'hud-tmux-pref-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const binary = join(dir, 'candidate');
    await writeFile(binary, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
    const env = { PATH: dir, XDG_CONFIG_HOME: dir };
    assert.match(await configureTmux(['use', binary], env), /candidate/);
    assert.equal(await privateTmuxExecutable(env), binary);
    assert.match(await configureTmux(['status'], env), /Kitty/);
    await assert.rejects(configureTmux(['use', 'candidate'], env), /tmux use/);
    assert.equal(await privateTmuxExecutable(env), binary);
    await configureTmux(['reset'], env);
    assert.equal(await privateTmuxExecutable(env), undefined);
});
