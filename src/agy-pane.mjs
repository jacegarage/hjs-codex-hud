import { randomUUID } from 'node:crypto';
import { createConnection, createServer } from 'node:net';
import { once } from 'node:events';
import { dirname, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { createHudReader } from './view-model.mjs';
import { executable, terminalKey } from './host.mjs';
import { launch, quote } from './launcher.mjs';
import { watchPane } from './pane.mjs';
import { readStatus } from './antigravity.mjs';

export async function launchAgy(entry, args, split = true) {
    if (!process.stdin.isTTY) throw new Error('请在交互式终端里运行 aghud pane。');
    if (args.some(arg => /^--settings(?:=|$)/.test(arg))) throw new Error('独立窗格需要使用本次会话的 --settings。');
    const binary = await executable('agy');
    if (!binary) throw new Error('未找到 agy。');
    const env = { ...process.env, HJS_HUD_SESSION: randomUUID() };
    return launch(entry, {
        binary, env, split, forwardTitle: true, isolated: true, metadata: { hudKey: terminalKey(env) },
        argsFor(directory) {
            const command = [process.execPath, entry, ...(directory ? ['_send', join(directory, 'hud.sock')] : ['status'])].map(quote).join(' ');
            const statusLine = { command, type: 'command', enabled: true, stack_with_default: false };
            return ['--settings', JSON.stringify({ statusLine }), ...args];
        },
    });
}

// Only the normalized view crosses this per-session socket. No raw payload on disk.
export async function forward(path, data) {
    const message = JSON.stringify({ ...data, windows: [...data.windows] });
    for (let attempt = 0; attempt < 5; attempt++) {
        const client = createConnection(path);
        client.setTimeout(750, () => client.destroy(new Error('timeout')));
        try {
            await once(client, 'connect');
            const response = once(client, 'data');
            client.end(message);
            return String((await response)[0]) === 'ok';
        } catch (error) {
            if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) return false;
            await pause(100);
        } finally {
            client.destroy();
        }
    }
    return false;
}

export async function watchAgy(control) {
    let latest;
    const server = createServer({ allowHalfOpen: true }, async client => {
        client.setTimeout(1500, () => client.destroy());
        client.on('error', () => client.destroy());
        try {
            const view = await readStatus(client);
            const windows = new Map(view.windows.map(([minutes, q]) => [minutes, {
                used: q.used, reset: q.reset ? new Date(q.reset) : undefined,
            }]));
            latest = { ...view, windows };
            client.end('ok');
        } catch {
            client.destroy();
        }
    });
    server.listen(join(dirname(control.file), 'hud.sock'));
    await once(server, 'listening');
    const read = createHudReader({ root: control.cwd, key: control.hudKey });
    try {
        await watchPane(control, () => latest && read(latest), { host: 'Antigravity', delay: 400 });
    } finally {
        server.close();
    }
}
