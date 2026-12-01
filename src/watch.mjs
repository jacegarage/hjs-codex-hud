import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { buildRows } from './layout.mjs';
import { RolloutReader } from './rollout.mjs';
import { environmentForProject, findSessionFile, gitForProject, memoryForHost, titleForSession, verifySessionFile } from './system.mjs';
import { clearGraphics, paint, supportsGraphics } from './terminal.mjs';
import { loadTheme } from './theme.mjs';
import { endControl, running } from './session-store.mjs';

const HOME_CLEAR = '\x1b[H\x1b[2J';
const RENDER_DELAY = 1800;

class HostData {
    config = {};

    async read(data, control) {
        const now = Date.now();
        if (this.cwd !== data.cwd) {
            this.cwd = data.cwd;
            this.config = {};
            this.configAt = 0;
            this.gitAt = 0;
        }
        if (this.id !== data.id) {
            this.id = data.id;
            this.title = undefined;
            this.titleAt = 0;
        }
        if (data.cwd && !this.pending && now >= (this.configAt ?? 0)) {
            const cwd = data.cwd;
            this.configAt = now + 60_000;
            this.pending = environmentForProject(control.codex, cwd, control.home).then(config => {
                if (this.cwd === cwd) this.config = config;
            }).catch(() => {}).finally(() => {
                this.pending = undefined;
            });
        }
        if (now >= (this.gitAt ?? 0)) {
            this.gitAt = now + 5000;
            this.git = await gitForProject(data.cwd);
        }
        if (now >= (this.titleAt ?? 0)) {
            this.titleAt = now + 5000;
            this.title = await titleForSession(control.home, data.id);
        }
        return { ...data, title: this.title, git: this.git, config: this.config, memory: await memoryForHost() };
    }
}

export function renderPane(data, { theme, graphics, ansi, now } = {}) {
    const columns = Math.max(12, process.stdout.columns || 100);
    const height = Math.max(1, process.stdout.rows || 12);
    const lines = buildRows(data, { columns, theme, now });
    const visible = lines.slice(0, height);
    return HOME_CLEAR + paint(visible, { theme, columns, rows: height, graphics, ansi });
}

export async function watch(control, { useAlternateScreen = false } = {}) {
    if (!process.stdout.isTTY) throw new Error('实时 HUD 需要终端。可用 render 输出单次状态。');
    const env = { ...process.env };
    if (control.graphics !== undefined) env.HJS_CODEX_HUD_GRAPHICS = control.graphics;
    if (control.noColor !== undefined) env.NO_COLOR = control.noColor;
    if (control.xdgConfigHome) env.XDG_CONFIG_HOME = control.xdgConfigHome;
    if (control.theme) env.HJS_CODEX_HUD_THEME = control.theme;
    let theme = loadTheme(env);
    const graphics = supportsGraphics(env);
    const ansi = env.NO_COLOR === undefined;
    const probes = new HostData();
    let stop = false;
    let previous;
    let sessionFile;
    let reader;
    const interrupt = () => { stop = true; };
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, interrupt);
    process.stdout.write((useAlternateScreen ? '\x1b[?1049h' : '') + '\x1b[?25l');
    try {
        while (!stop && running(control.owner) && running(control.pid) && (!control.file || existsSync(control.file))) {
            let frame = HOME_CLEAR + '等待 Codex 会话…';
            try {
                theme = loadTheme(env);
            } catch {
                // Keep the last usable theme while a configuration file is being edited.
            }
            const detected = control.sessionId
                ? sessionFile ?? verifySessionFile(control.transcript, control.home, control.sessionId)
                    ?? await findSessionFile(control.pid, control.home, control.sessionId)
                : await findSessionFile(control.pid, control.home);
            if (detected && sessionFile !== detected) {
                sessionFile = detected;
                reader = new RolloutReader(sessionFile);
            }
            if (reader) {
                try {
                    const data = await probes.read(reader.read(), control);
                    frame = renderPane(data, { theme, graphics, ansi });
                } catch (error) {
                    if (error.code !== 'ENOENT') throw error;
                    reader = undefined;
                    sessionFile = undefined;
                }
            }
            if (frame !== previous) {
                process.stdout.write(frame);
                previous = frame;
            }
            await pause(RENDER_DELAY);
        }
    } finally {
        if (control.sessionId && control.file && !running(control.owner)) {
            await endControl(dirname(control.file)).catch(() => {});
        }
        for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.off(signal, interrupt);
        process.stdout.write((graphics ? clearGraphics() : '') + '\x1b[?25h' + (useAlternateScreen ? '\x1b[?1049l' : '\n'));
    }
}
