import { execFile, spawn } from 'node:child_process';
import { access, realpath, rm, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { constants, homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';
import { cmuxExecutable, executable, resolveGitView } from './host.mjs';
import { newControlDirectory, writeControl } from './session-store.mjs';

const exec = promisify(execFile);
export const quote = value => "'" + String(value).replaceAll("'", "'\\''") + "'";

async function panelHeight(columns, reduction = 0) {
    const ordinary = (columns >= 100 ? 12 : 16) - reduction;
    try {
        if ((await resolveGitView(process.cwd())).main) return ordinary + (columns>=100 ? 4 : 5);
    } catch { /* Normal workspace. */ }
    return ordinary;
}

async function cmux(file, args) {
    const { stdout } = await exec(file, args, {
        env: { ...process.env, CMUX_QUIET: '1' }, timeout: 4000,
    });
    return stdout.trim();
}

async function resize(cmuxBin, workspace, source, target, reduction) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
        const { panes } = JSON.parse(await cmux(cmuxBin, ['--json', 'list-panes', '--workspace', workspace]));
        const upper = panes.find(pane => (pane.surface_ids ?? []).some(id =>
            id.toLowerCase() === source.toLowerCase()));
        const lower = panes.find(pane => pane.ref === target);
        if (upper && lower?.rows && lower.cell_height_points) {
            const targetRows = await panelHeight(lower.columns, reduction);
            const pixels = Math.round((lower.rows - targetRows) * lower.cell_height_points);
            if (pixels > 0) {
                await cmux(cmuxBin, ['resize-pane', '--workspace', workspace, '--pane', upper.id, '-D',
                    '--amount', String(pixels)]);
            }
            return;
        }
        await pause(100);
    }
}

export async function openHudPane(cmuxBin, workspace, source, entry, control, reduction) {
    const command = 'exec ' + [process.execPath, entry, '_watch', control].map(quote).join(' ');
    const result = JSON.parse(await cmux(cmuxBin, [
        '--json', 'new-split', 'down', '--workspace', workspace, '--surface', source,
        '--focus', 'false', '--command', command,
    ]));
    const surface = result.surface_id ?? result.surface_ref ?? result.panel_id;
    if (typeof surface !== 'string' || !surface) throw new Error('cmux 没有返回新 HUD 窗格的标识。');
    const resized = resize(cmuxBin, workspace, source, result.pane_ref, reduction).catch(() => {});
    return { surface, resized };
}

export async function closeHudPane(cmuxBin, workspace, surface) {
    await cmux(cmuxBin, ['close-surface', '--workspace', workspace, '--surface', surface, '--force'])
        .catch(() => {}); // The pane may have closed when the watcher exited.
}

// Only the HUD-owned private server may select a different tmux executable.
export function privateTmuxConfigPath(env = process.env) {
    return join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'hjs-agent-hud', 'tmux.json');
}

export async function privateTmuxExecutable(env = process.env) {
    const config = privateTmuxConfigPath(env);
    let path;
    try {
        const settings = JSON.parse(await readFile(config, 'utf8'));
        if (!settings || typeof settings !== 'object' || Array.isArray(settings) ||
            typeof settings.binary !== 'string' || !isAbsolute(settings.binary)) {
            throw new Error('binary must be an absolute path');
        }
        path = settings.binary;
    } catch (error) {
        if (error.code !== 'ENOENT') throw new Error(`HUD 专用 tmux 配置无效：${config}`, { cause: error });
    }
    if (!path) return executable('tmux', env.PATH);
    const binary = await executable(path, env.PATH);
    if (!binary) throw new Error(`HUD 专用 tmux 不可执行：${path}。请恢复或移除 ${config} 后重试。`);
    return binary;
}

// Check the executable on a short-lived, dedicated server. Old tmux rejects the
// kitty option even if it accepts the superficially similar CSI-u format.
export async function tmuxSupportsKitty(binary) {
    if (!binary) return false;
    const directory = await mkdtemp(join('/tmp', 'hjs-hud-tmux-probe-'));
    const socket = join(directory, 'socket');
    const terminfo = join(dirname(binary), 'terminfo');
    const env = { ...process.env };
    if (await access(terminfo).then(() => true, () => false)) {
        env.TERMINFO_DIRS = [terminfo, env.TERMINFO_DIRS, '/usr/share/terminfo'].filter(Boolean).join(':');
    }
    try {
        await exec(binary, ['-S', socket, '-f', '/dev/null', 'new-session', '-d',
            '-s', 'probe', '/bin/sleep', '10', ';', 'set-option', '-s', 'extended-keys-format', 'kitty'], {
            timeout: 4000, env,
        });
        return true;
    } catch {
        return false;
    } finally {
        await exec(binary, ['-S', socket, 'kill-server'], { timeout: 4000 }).catch(() => {});
        await rm(directory, { recursive: true, force: true });
    }
}

export function panePreference(env = process.env) {
    const policy = env.HJS_HUD_PANE_BACKEND ?? 'tmux';
    if (!['tmux', 'auto', 'native', 'inline'].includes(policy)) {
        throw new Error('HJS_HUD_PANE_BACKEND 必须为 tmux、auto、native 或 inline。');
    }
    return policy;
}

export async function paneDiagnostics(env = process.env) {
    const policy = panePreference(env);
    const [backend, binary] = await Promise.all([paneBackend(env, policy), privateTmuxExecutable(env)]);
    return [
        ['分屏策略', policy], ['当前可用分屏接口', backend?.name],
        ['HUD 专用 tmux', binary], ['tmux 完整 Kitty 键盘协议', await tmuxSupportsKitty(binary)],
    ];
}

export function printDiagnostics(entries) {
    for (const [label, present] of entries) {
        console.log((present ? '✓ ' : '– ') + label + (typeof present === 'string' ? ' ' + present : ''));
    }
}

// Existing multiplexers control only the pane in which the assistant was started.
export async function paneBackend(env = process.env, policy = panePreference(env), reduction = 0) {
    if (policy === 'inline') return;
    if (env.TMUX && /^%\d+$/.test(env.TMUX_PANE ?? '')) {
        const ownsServer = env.HJS_HUD_PRIVATE_TMUX_SOCKET === env.TMUX.split(',')[0];
        const selected = ownsServer && env.HJS_HUD_PRIVATE_TMUX_BIN;
        const binary = await executable(selected || 'tmux', env.PATH);
        if (selected && !binary) throw new Error(`HUD 专用 tmux 不可执行：${selected}`);
        if (binary) {
            const run = async args => (await exec(binary, args, { env, timeout: 4000 })).stdout.trim();
            return {
                name: 'tmux',
                async open(entry, control) {
                    const size = await run(['display-message', '-p', '-t', env.TMUX_PANE,
                        '#{pane_width} #{pane_height}']);
                    const [columns, rows] = size.split(' ').map(Number);
                    if (rows < 6) throw new Error('终端窗格太矮，无法显示独立 HUD。');
                    const height = Math.min(await panelHeight(columns, reduction), Math.floor((rows - 1) / 2));
                    const surface = await run(['split-window', '-v', '-d', '-P', '-F', '#{pane_id}',
                        '-t', env.TMUX_PANE, '-l', String(height), '-c', process.cwd(),
                        process.execPath, entry, '_watch', control]);
                    if (!/^%\d+$/.test(surface)) throw new Error('tmux 没有返回 HUD 窗格标识。');
                    if (ownsServer) {
                        // Only the HUD-owned server is configured here. Never touch another tmux.
                        // Every frame clears the screen, and tmux would push each old frame into this pane's
                        // scrollback. Selecting text then shows those frames stacked on the live one.
                        for (const option of [['@hjs_hud', '1'], ['scroll-on-clear', 'off']]) {
                            await run(['set-option', '-p', '-t', surface, ...option]).catch(() => {});
                        }
                        await run(['clear-history', '-t', surface]).catch(() => {});
                    }
                    return { surface };
                },
                close: surface => run(['kill-pane', '-t', surface]).catch(() => {}),
            };
        }
    }
    if (policy === 'tmux') return;
    const { CMUX_WORKSPACE_ID: workspace, CMUX_SURFACE_ID: source } = env;
    const binary = workspace && source && await cmuxExecutable(env);
    if (binary) return {
        name: 'cmux',
        open: (entry, control) => openHudPane(binary, workspace, source, entry, control, reduction),
        close: surface => closeHudPane(binary, workspace, surface),
    };
}

// Codex samples tmux's mouse setting to decide whether to capture transcript scrolls.
// Extended keys are negotiated by the terminal and passed through in CSI-u format.
export const privateTmuxConfig = [
    // Only the private server is a layout helper. Keep every keyboard chord for the CLI.
    'set -g prefix None',
    'set -g prefix2 None',
    ...['root', 'prefix', 'move', 'copy-mode', 'copy-mode-vi'].map(table => 'unbind-key -aq -T ' + table),
    // Mouse reporting belongs to the CLI when requested. Otherwise allow scrollback
    // and selection, with a way back out of copy mode using only the pointer.
    // The HUD pane (marked @hjs_hud) ignores the wheel. Click and drag keep working there,
    // so its text can still be selected and copied.
    'bind-key -T root WheelUpPane if-shell -F -t = "#{@hjs_hud}" "" { if-shell -F -t = "#{||:#{alternate_on},#{pane_in_mode},#{mouse_any_flag}}" { send-keys -M } { copy-mode -e -t = } }',
    'bind-key -T root WheelDownPane if-shell -F -t = "#{@hjs_hud}" "" { send-keys -M }',
    'bind-key -T root MouseDown1Pane { select-pane -t = ; send-keys -M }',
    'bind-key -T root MouseDrag1Pane if-shell -F -t = "#{||:#{pane_in_mode},#{mouse_any_flag}}" { send-keys -M } { copy-mode -M }',
    ...['copy-mode', 'copy-mode-vi'].flatMap(table => [
        'bind-key -T ' + table + ' WheelUpPane send-keys -X -N 5 scroll-up',
        'bind-key -T ' + table + ' WheelDownPane send-keys -X -N 5 scroll-down',
        'bind-key -T ' + table + ' MouseDown1Pane send-keys -X cancel',
        'bind-key -T ' + table + ' MouseDrag1Pane send-keys -X begin-selection',
        'bind-key -T ' + table + ' MouseDragEnd1Pane send-keys -X copy-pipe-and-cancel',
    ]),
    'set -g status off',
    'set -g mouse on',
    'set -g history-limit 100000',
    'set -s extended-keys on',
    'set -s extended-keys-format csi-u',
    '',
].join('\n');

export function isCmuxEnv(env = {}) {
    return Boolean(
        env.CMUX_WORKSPACE_ID ||
        env.CMUX_SURFACE_ID ||
        env.CMUX_PANEL_ID ||
        env.CMUX_BUNDLE_ID ||
        env.CMUX_BUNDLED_CLI_PATH
    );
}

export function isWarpEnv(env = {}) {
    return Boolean(
        env.WARP_TERMINAL_SESSION_UUID ||
        env.WARP_CLIENT_VERSION ||
        env.WARP_IS_LOCAL_SHELL_SESSION ||
        env.TERM_PROGRAM === 'WarpTerminal' ||
        env.__CFBundleIdentifier?.startsWith('dev.warp.')
    );
}

export function supportsTitleForwarding(env = {}) {
    return isCmuxEnv(env) || isWarpEnv(env);
}

// Warp sends Kitty Super+key sequences in alternate-screen tmux instead of its legacy
// "Within an Executing Command" bindings. Translate the four line-editing chords to
// standard terminal control keys so Codex and Antigravity CLIs handle Cmd+arrows/delete.
export const warpSuperKeyConfig = [
    'bind-key -T root s-Left send-keys C-a',
    'bind-key -T root s-Right send-keys C-e',
    'bind-key -T root s-BSpace send-keys C-u',
    'bind-key -T root s-DC send-keys C-k',
    '',
].join('\n');

export function privateConfigFor(env, forwardTitle) {
    let config = privateTmuxConfig;
    if (isWarpEnv(env)) config += warpSuperKeyConfig;
    if (!forwardTitle || !supportsTitleForwarding(env)) return config;
    // Prefer the HUD-synced conversation title when present, otherwise fall back to the agent pane title
    // so the host tab/sidebar keeps the agent title even when the user selects the HUD pane.
    return config + "set -g set-titles-string '#{?@hjs_hud_title,#{@hjs_hud_title},#{P:#{?@hjs_hud,,#{pane_title}}}}'\nset -g set-titles on\n";
}

// A private tmux server provides a portable split without touching the user's sessions or config.
async function launchInTmux(entry, env, restartArgs, binary, forwardTitle) {
    const directory = await mkdtemp(join('/tmp', 'hjs-hud-tmux-'));
    const socket = join(directory, 'socket');
    const config = join(directory, 'tmux.conf');
    const result = join(directory, 'exit-status');
    const started = result + '.started';
    const terminfo = join(dirname(binary), 'terminfo');
    const hasTerminfo = await access(terminfo).then(() => true, () => false);
    const childEnv = { ...env, PATH: [dirname(binary), env.PATH].filter(Boolean).join(':'),
        HJS_HUD_PRIVATE_TMUX_BIN: binary, HJS_HUD_PRIVATE_TMUX_SOCKET: socket };
    if (hasTerminfo) childEnv.TERMINFO_DIRS = [terminfo, env.TERMINFO_DIRS, '/usr/share/terminfo'].filter(Boolean).join(':');
    try {
        await writeFile(config, privateConfigFor(env, forwardTitle), { mode: 0o600 });
        const command = 'result=$1; shift; : > "$result.started"; "$@"; code=$?; printf "%s\\n" "$code" > "$result"; exit "$code"';
        const child = spawn(binary, ['-S', socket, '-f', config, 'new-session', '-c', process.cwd(),
            '/bin/sh', '-c', command, 'hjs-hud', result, process.execPath, entry, ...restartArgs],
        { stdio: 'inherit', env: childEnv });
        const status = await childStatus(child);
        const exit = await readFile(result, 'utf8').catch(() => undefined);
        if (exit !== undefined) return Number(exit.trim());
        if (await readFile(started, 'utf8').catch(() => undefined) !== undefined) return status || 1;
        console.error('HUD: tmux 未能启动 Agent，尝试备用显示方式。');
    } catch (error) {
        if (await readFile(started, 'utf8').catch(() => undefined) !== undefined) throw error;
        console.error('HUD: tmux 启动失败，尝试备用显示方式：' + error.message);
    } finally {
        await exec(binary, ['-S', socket, 'kill-server'], { timeout: 4000 }).catch(() => {});
        await rm(directory, { recursive: true, force: true });
    }
}

function childStatus(child) {
    return new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', (code, signal) => resolve(code ?? 128 + (constants.signals[signal] ?? 1)));
    });
}

export async function launch(entry, { binary, env, argsFor, metadata = {}, split, forwardTitle = false, isolated = false, heightReduction = 0, restartArgs = process.argv.slice(2) }) {
    const preference = panePreference(env);
    let backend;
    if (split && preference !== 'inline') {
        if (!env.TMUX && ['tmux', 'auto'].includes(preference)) {
            let tmux;
            try {
                tmux = await privateTmuxExecutable(env);
            } catch (error) {
                console.error('HUD: ' + error.message);
            }
            if (tmux && await tmuxSupportsKitty(tmux)) {
                const status = await launchInTmux(entry, env, restartArgs, tmux, forwardTitle);
                if (status !== undefined) return status;
            } else {
                console.error('HUD: 未找到支持完整 Kitty 键盘协议的 tmux，尝试备用显示方式。');
            }
        }
        // An existing tmux owns this terminal. Never start a nested private server.
        try {
            backend = await paneBackend(env, preference, heightReduction);
        } catch (error) {
            console.error('HUD: 无法连接终端分屏接口：' + error.message);
        }
    }
    if (split && !backend) console.error('HUD: 无可用的自动分屏，使用 Agent 内嵌状态栏。');
    const cwd = await realpath(process.cwd());
    const directory = isolated ? await mkdtemp('/tmp/hjs-status-hud-') : await newControlDirectory();
    const control = join(directory, 'session.json');
    let surface;
    let child;
    let relay;
    let handleInterrupt;
    let resizePromise;
    try {
        if (backend) {
            try {
                const pane = await backend.open(entry, control);
                surface = pane.surface;
                resizePromise = pane.resized;
            } catch (error) {
                console.error('HUD: 原生分屏失败，使用 Agent 内嵌状态栏：' + error.message);
            }
        }
        child = spawn(binary, argsFor(surface ? directory : undefined), { stdio: 'inherit', env });
        const status = childStatus(child);
        // The status may settle before the private control file is published.
        status.catch(() => {});
        relay = signal => child.kill(signal);
        handleInterrupt = () => {
            // The foreground process group already receives terminal SIGINT.
        };
        process.on('SIGINT', handleInterrupt);
        process.on('SIGTERM', relay);
        process.on('SIGHUP', relay);
        await writeControl(control, {
            pid: child.pid, owner: process.pid, cwd, ...metadata,
            theme: process.env.HJS_AGENT_HUD_THEME && resolve(process.env.HJS_AGENT_HUD_THEME),
            xdgConfigHome: process.env.XDG_CONFIG_HOME && resolve(process.env.XDG_CONFIG_HOME),
            graphics: process.env.HJS_AGENT_HUD_GRAPHICS,
            noColor: process.env.NO_COLOR,
        });
        return await status;
    } finally {
        if (relay) {
            process.off('SIGINT', handleInterrupt);
            process.off('SIGTERM', relay);
            process.off('SIGHUP', relay);
        }
        if (child && child.exitCode === null && child.signalCode === null) child.kill();
        await rm(directory, { recursive: true, force: true });
        await resizePromise;
        if (surface) {
            await backend.close(surface);
        }
    }
}
