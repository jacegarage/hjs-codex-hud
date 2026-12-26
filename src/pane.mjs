import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { promisify } from 'node:util';
import { supportsTitleForwarding } from './launcher.mjs';
import { renderHud } from './render.mjs';
import { clearGraphics, supportsGraphics } from './terminal.mjs';
import { loadTheme, paneEnvironment } from './theme.mjs';
import { endControl, running } from './session-store.mjs';

const exec = promisify(execFile);
const HOME_CLEAR = '\x1b[H\x1b[2J';

export function sanitizeTitle(value) {
    if (typeof value !== 'string') return '';
    return value.replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function syncPrivateTmuxTitle(title, env = process.env, run = exec) {
    const clean = sanitizeTitle(title);
    const binary = env.HJS_HUD_PRIVATE_TMUX_BIN;
    const socket = env.HJS_HUD_PRIVATE_TMUX_SOCKET;
    if (!clean || !binary || !socket || !supportsTitleForwarding(env)) return false;
    const activeSocket = typeof env.TMUX === 'string' ? env.TMUX.split(',')[0] : '';
    if (activeSocket && activeSocket !== socket) return false;
    await run(binary, ['-S', socket, 'set-option', '-g', '@hjs_hud_title', clean], { timeout: 1500 });
    await run(binary, ['-S', socket, 'refresh-client', '-S'], { timeout: 1500 });
    return true;
}

export function renderPane(data, { theme, graphics, ansi, now } = {}) {
    const columns = Math.max(12, process.stdout.columns || 100);
    const height = Math.max(1, process.stdout.rows || 12);
    return HOME_CLEAR + renderHud(data, { theme, columns, rows: height, graphics, ansi, now });
}

export async function watchPane(control, read, { host, useAlternateScreen = false, delay = 1800 }) {
    if (!process.stdout.isTTY) throw new Error('实时 HUD 需要终端。可用 render 输出单次状态。');
    const env = { ...process.env };
    if (control.graphics !== undefined) env.HJS_AGENT_HUD_GRAPHICS = control.graphics;
    if (control.noColor !== undefined) env.NO_COLOR = control.noColor;
    if (control.xdgConfigHome) env.XDG_CONFIG_HOME = control.xdgConfigHome;
    if (control.theme) env.HJS_AGENT_HUD_THEME = control.theme;
    let theme = loadTheme(paneEnvironment(env));
    const graphics = supportsGraphics(env);
    const ansi = env.NO_COLOR === undefined;
    let stop = false;
    let previous;
    let lastTitle = '';
    const interrupt = () => { stop = true; };
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, interrupt);
    process.stdout.write((useAlternateScreen ? '\x1b[?1049h' : '') + '\x1b[?25l');
    try {
        while (!stop && running(control.owner) && running(control.pid) && (!control.file || existsSync(control.file))) {
            try {
                theme = loadTheme(paneEnvironment(env));
            } catch {
                // Keep the last usable theme while a configuration file is being edited.
            }
            const data = await read();
            const nextTitle = sanitizeTitle(data?.session?.title);
            if (nextTitle && nextTitle !== lastTitle) {
                if (await syncPrivateTmuxTitle(nextTitle, env).catch(() => false)) {
                    lastTitle = nextTitle;
                }
            }
            const frame = data ? renderPane(data, { theme, graphics, ansi }) : HOME_CLEAR + '等待 ' + host + ' 会话…';
            if (frame !== previous) {
                process.stdout.write(frame);
                previous = frame;
            }
            await pause(delay);
        }
    } finally {
        if (control.sessionId && control.file && !running(control.owner)) {
            await endControl(dirname(control.file)).catch(() => {});
        }
        for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.off(signal, interrupt);
        process.stdout.write((graphics ? clearGraphics() : '') + '\x1b[?25h' + (useAlternateScreen ? '\x1b[?1049l' : '\n'));
    }
}
