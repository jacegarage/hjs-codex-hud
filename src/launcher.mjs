import { execFile, spawn } from 'node:child_process';
import { realpath, rm } from 'node:fs/promises';
import { constants } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';
import { cmuxExecutable, codexHome, executable } from './system.mjs';
import { newControlDirectory, writeControl } from './session-store.mjs';

const exec = promisify(execFile);
const quote = value => "'" + String(value).replaceAll("'", "'\\''") + "'";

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

function childStatus(child) {
    return new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', (code, signal) => resolve(code ?? 128 + (constants.signals[signal] ?? 1)));
    });
}

export async function launch(entry, args) {
    const { CMUX_WORKSPACE_ID: workspace, CMUX_SURFACE_ID: source } = process.env;
    if (!process.stdin.isTTY) throw new Error('启动交互式 Codex 需要终端。');
    const automatic = Boolean(workspace && source && process.env.HJS_CODEX_HUD_NO_SPLIT !== '1');
    const [cmuxBin, codex] = await Promise.all([
        automatic ? cmuxExecutable() : undefined, executable(process.env.HJS_CODEX_HUD_CODEX_BIN ?? 'codex'),
    ]);
    if (!codex) throw new Error('没有找到 codex，请运行 hjs-codex-hud doctor 检查。');

    const cwd = await realpath(process.cwd());
    const directory = await newControlDirectory();
    const control = join(directory, 'session.json');
    let surface;
    let child;
    let relay;
    let handleInterrupt;
    let resizePromise;
    try {
        if (cmuxBin) {
            const pane = await openHudPane(cmuxBin, workspace, source, entry, control);
            surface = pane.surface;
            resizePromise = pane.resized;
        }
        const env = { ...process.env, CODEX_HOME: codexHome(), HJS_CODEX_HUD_LAUNCHER: '1' };
        child = spawn(codex, ['--no-daemon', ...args], { stdio: 'inherit', env });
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
            pid: child.pid, owner: process.pid, home: env.CODEX_HOME, codex, cwd,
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
            await closeHudPane(cmuxBin, workspace, surface);
        }
    }
}
