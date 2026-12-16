import { execFile } from 'node:child_process';
import { access, realpath } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { closeHudPane, openHudPane } from './launcher.mjs';
import { clearPreviousHookSessions, endControl, hookDirectory, running, writeControl } from './session-store.mjs';
import { cmuxExecutable, executable } from './host.mjs';
import { codexHome } from './system.mjs';

const exec = promisify(execFile);
const NON_INTERACTIVE = /^(?:exec|e|app-server|exec-server|review|remote-control)(?:\s|$)/;
const SESSION_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;

async function terminalOwner(pid) {
    const result = await exec('/bin/ps', ['-ww', '-p', String(pid), '-o', 'tty=,comm='], { timeout: 600 });
    const details = /^(\S+)\s+(.+)$/.exec(result.stdout.trim());
    if (!details || details[1] === '??' || basename(details[2]) !== 'codex') return;
    const command = await exec('/bin/ps', ['-ww', '-p', String(pid), '-o', 'command='], { timeout: 600 });
    const args = command.stdout.trim().slice(details[2].length).trimStart()
        .replace(/^(?:(?:--no-daemon|--dangerously-bypass-hook-trust)\s+)+/, '');
    if (!NON_INTERACTIVE.test(args)) return pid;
}

async function eventFrom(stream) {
    let input = '';
    stream.setEncoding('utf8');
    for await (const chunk of stream) {
        input += chunk;
        if (input.length > 32_768) throw new Error('HUD 会话事件过长。');
    }
    return JSON.parse(input);
}

export async function runSessionHook(entry, stream = process.stdin, env = process.env) {
    if (process.platform !== 'darwin' || env.HJS_CODEX_HUD_LAUNCHER === '1' || env.CODEX_NON_INTERACTIVE === '1') return;
    const event = await eventFrom(stream);
    const sessionId = event.session_id;
    if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) return;
    // The manifest execs Node so the owner is the CLI that invoked the hook.
    const owner = await terminalOwner(process.ppid);
    if (!owner) return;

    if (event.hook_event_name === 'SessionEnd') {
        const directory = await hookDirectory(owner, sessionId);
        await endControl(directory);
        return;
    }
    if (event.hook_event_name !== 'SessionStart' || typeof event.cwd !== 'string') return;
    const cwd = await realpath(event.cwd);
    const directory = await hookDirectory(owner, sessionId, { create: true });
    if (!directory) return; // A duplicate start cannot open a second pane.
    const file = join(directory, 'session.json');
    try {
        await clearPreviousHookSessions(owner, directory);
        await writeControl(file, {
            pid: owner, owner, cwd, sessionId,
            home: codexHome(env),
            transcript: event.transcript_path,
            codex: await executable(env.HJS_CODEX_HUD_CODEX_BIN ?? 'codex', env.PATH),
            theme: env.HJS_CODEX_HUD_THEME,
            xdgConfigHome: env.XDG_CONFIG_HOME,
            graphics: env.HJS_CODEX_HUD_GRAPHICS,
            noColor: env.NO_COLOR,
        });
    } catch (error) {
        await endControl(directory);
        throw error;
    }

    const { CMUX_WORKSPACE_ID: workspace, CMUX_SURFACE_ID: source } = env;
    if (!workspace || !source || env.HJS_CODEX_HUD_NO_SPLIT === '1') return;
    const cmux = await cmuxExecutable(env);
    if (!cmux) return;
    const pane = await openHudPane(cmux, workspace, source, entry, file);
    try {
        await access(file);
        if (!running(owner)) await closeHudPane(cmux, workspace, pane.surface);
    } catch {
        await closeHudPane(cmux, workspace, pane.surface);
    }
    await pane.resized;
}
