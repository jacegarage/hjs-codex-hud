import { execFile, spawn } from 'node:child_process';
import { realpath, rm, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { constants, homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';
import { cmuxExecutable, executable } from './host.mjs';
import { newControlDirectory, writeControl } from './session-store.mjs';

const exec = promisify(execFile);
export const quote = value => "'" + String(value).replaceAll("'", "'\\''") + "'";

async function cmux(file, args) {
    const { stdout } = await exec(file, args, {
        env: { ...process.env, CMUX_QUIET: '1' }, timeout: 4000,
    });
    return stdout.trim();
}

async function resize(cmuxBin, workspace, source, target) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
        const { panes } = JSON.parse(await cmux(cmuxBin, ['--json', 'list-panes', '--workspace', workspace]));
        const upper = panes.find(pane => (pane.surface_ids ?? []).some(id =>
            id.toLowerCase() === source.toLowerCase()));
        const lower = panes.find(pane => pane.ref === target);
        if (upper && lower?.rows && lower.cell_height_points) {
            const targetRows = lower.columns >= 100 ? 12 : 16;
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

export async function openHudPane(cmuxBin, workspace, source, entry, control) {
    const command = 'exec ' + [process.execPath, entry, '_watch', control].map(quote).join(' ');
    const result = JSON.parse(await cmux(cmuxBin, [
        '--json', 'new-split', 'down', '--workspace', workspace, '--surface', source,
        '--focus', 'false', '--command', command,
    ]));
    const surface = result.surface_id ?? result.surface_ref ?? result.panel_id;
    if (typeof surface !== 'string' || !surface) throw new Error('cmux 没有返回新 HUD 窗格的标识。');
    const resized = resize(cmuxBin, workspace, source, result.pane_ref).catch(() => {});
    return { surface, resized };
}

export async function closeHudPane(cmuxBin, workspace, surface) {
    await cmux(cmuxBin, ['close-surface', '--workspace', workspace, '--surface', surface, '--force'])
        .catch(() => {}); // The pane may have closed when the watcher exited.
}

// Only the HUD-owned private server may select a different tmux executable.
export async function privateTmuxExecutable(env = process.env) {
    const config = join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'hjs-codex-hud', 'tmux.json');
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

// Existing multiplexers control only the pane in which the assistant was started.
export async function paneBackend(env = process.env) {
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
                    const height = Math.min(columns >= 100 ? 12 : 16, Math.floor((rows - 1) / 2));
                    const surface = await run(['split-window', '-v', '-d', '-P', '-F', '#{pane_id}',
                        '-t', env.TMUX_PANE, '-l', String(height), '-c', process.cwd(),
                        process.execPath, entry, '_watch', control]);
                    if (!/^%\d+$/.test(surface)) throw new Error('tmux 没有返回 HUD 窗格标识。');
                    return { surface };
                },
                close: surface => run(['kill-pane', '-t', surface]).catch(() => {}),
            };
        }
    }
    const { CMUX_WORKSPACE_ID: workspace, CMUX_SURFACE_ID: source } = env;
    const binary = workspace && source && await cmuxExecutable(env);
    if (binary) return {
        name: 'cmux',
        open: (entry, control) => openHudPane(binary, workspace, source, entry, control),
        close: surface => closeHudPane(binary, workspace, surface),
    };
}

// Codex samples tmux's mouse setting to decide whether to capture transcript scrolls.
// Extended keys are negotiated by the terminal and passed through in CSI-u format.
export const privateTmuxConfig = [
    'set -g status off',
    'set -g mouse on',
    'set -g history-limit 100000',
    'set -s extended-keys on',
    'set -s extended-keys-format csi-u',
    '',
].join('\n');

// A private tmux server provides a portable split without touching the user's sessions or config.
async function launchInTmux(entry, env, restartArgs) {
    const binary = await privateTmuxExecutable(env);
    if (!binary || env.TMUX) {
        throw new Error('此终端需要 tmux 才能自动分屏。请安装 tmux，或使用内嵌 HUD。Codex 也可设置 HJS_CODEX_HUD_NO_SPLIT=1 后手动运行 cxhud watch。');
    }
    const directory = await mkdtemp(join('/tmp', 'hjs-hud-tmux-'));
    const socket = join(directory, 'socket');
    const config = join(directory, 'tmux.conf');
    const result = join(directory, 'exit-status');
    try {
        await writeFile(config, privateTmuxConfig, { mode: 0o600 });
        const command = 'result=$1; shift; "$@"; code=$?; printf "%s\\n" "$code" > "$result"; exit "$code"';
        const child = spawn(binary, ['-S', socket, '-f', config, 'new-session', '-c', process.cwd(),
            '/bin/sh', '-c', command, 'hjs-hud', result, process.execPath, entry, ...restartArgs],
        { stdio: 'inherit', env: { ...env, HJS_HUD_PRIVATE_TMUX_BIN: binary, HJS_HUD_PRIVATE_TMUX_SOCKET: socket } });
        const status = await childStatus(child);
        const exit = await readFile(result, 'utf8').catch(() => undefined);
        return exit === undefined ? status || 1 : Number(exit.trim());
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

export async function launch(entry, { binary, env, argsFor, metadata = {}, split, isolated = false, restartArgs = process.argv.slice(2) }) {
    const backend = split ? await paneBackend(env) : undefined;
    if (split && !backend) return launchInTmux(entry, env, restartArgs);
    if (isolated && !backend) throw new Error('独立窗格需要 cmux 或 tmux。内嵌模式请用 agy。');
    const cwd = await realpath(process.cwd());
    const directory = isolated ? await mkdtemp('/tmp/hjs-aghud-') : await newControlDirectory();
    const control = join(directory, 'session.json');
    let surface;
    let child;
    let relay;
    let handleInterrupt;
    let resizePromise;
    try {
        if (backend) {
            const pane = await backend.open(entry, control);
            surface = pane.surface;
            resizePromise = pane.resized;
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
            theme: process.env.HJS_CODEX_HUD_THEME && resolve(process.env.HJS_CODEX_HUD_THEME),
            xdgConfigHome: process.env.XDG_CONFIG_HOME && resolve(process.env.XDG_CONFIG_HOME),
            graphics: process.env.HJS_CODEX_HUD_GRAPHICS,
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
