import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { renderHud } from './render.mjs';
import { clearGraphics, supportsGraphics } from './terminal.mjs';
import { loadTheme, paneEnvironment } from './theme.mjs';
import { endControl, running } from './session-store.mjs';

const HOME_CLEAR = '\x1b[H\x1b[2J';

export function renderPane(data, { theme, graphics, ansi, now } = {}) {
    const columns = Math.max(12, process.stdout.columns || 100);
    const height = Math.max(1, process.stdout.rows || 12);
    return HOME_CLEAR + renderHud(data, { theme, columns, rows: height, graphics, ansi, now });
}

export async function watchPane(control, read, { host, useAlternateScreen = false, delay = 1800 }) {
    if (!process.stdout.isTTY) throw new Error('实时 HUD 需要终端。可用 render 输出单次状态。');
    const env = { ...process.env };
    if (control.graphics !== undefined) env.HJS_CODEX_HUD_GRAPHICS = control.graphics;
    if (control.noColor !== undefined) env.NO_COLOR = control.noColor;
    if (control.xdgConfigHome) env.XDG_CONFIG_HOME = control.xdgConfigHome;
    if (control.theme) env.HJS_CODEX_HUD_THEME = control.theme;
    let theme = loadTheme(paneEnvironment(env));
    const graphics = supportsGraphics(env);
    const ansi = env.NO_COLOR === undefined;
    let stop = false;
    let previous;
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
