import { execFile, spawn } from 'node:child_process';
import { realpath, rm, mkdtemp } from 'node:fs/promises';
import { constants } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as pause } from 'node:timers/promises';
import { cmuxExecutable } from './host.mjs';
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

function childStatus(child) {
    return new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', (code, signal) => resolve(code ?? 128 + (constants.signals[signal] ?? 1)));
    });
}

export async function launch(entry, { binary, env, argsFor, metadata = {}, split, isolated = false }) {
    const { CMUX_WORKSPACE_ID: workspace, CMUX_SURFACE_ID: source } = env;
    const cmuxBin = workspace && source && split ? await cmuxExecutable(env) : undefined;
    if (isolated && !cmuxBin) throw new Error('独立窗格需要在 cmux 内启动。内嵌模式请用 agy。');
    const cwd = await realpath(process.cwd());
    const directory = isolated ? await mkdtemp('/tmp/hjs-aghud-') : await newControlDirectory();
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
            await closeHudPane(cmuxBin, workspace, surface);
        }
    }
}
