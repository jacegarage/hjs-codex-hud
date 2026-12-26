import { createConnection, createServer } from 'node:net';
import { once } from 'node:events';
import { dirname, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { createHudReader } from './view-model.mjs';
import { watchPane } from './pane.mjs';

export async function readStatus(stream) {
    const chunks = [];
    let size = 0;
    for await (const chunk of stream) {
        const bytes = Buffer.from(chunk);
        size += bytes.length;
        if (size > 1024 * 1024) throw new Error('状态栏输入过大');
        chunks.push(bytes);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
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

export function reviveStatus(view) {
    const windows = new Map(view.windows.map(([minutes,q]) => [minutes,{
        used:q.used, reset:q.reset ? new Date(q.reset) : undefined,
    }]));
    return {...view, windows, started:view.started ? new Date(view.started) : undefined,
        lastReply:view.lastReply ? new Date(view.lastReply) : undefined};
}

export async function watchStatus(control, host, project = read => read) {
    let latest;
    const server = createServer({ allowHalfOpen: true }, async client => {
        client.setTimeout(1500, () => client.destroy());
        client.on('error', () => client.destroy());
        try {
            const view = await readStatus(client);
            latest = reviveStatus(view);
            client.end('ok');
        } catch {
            client.destroy();
        }
    });
    server.listen(join(dirname(control.file), 'hud.sock'));
    await once(server, 'listening');
    const read = project(createHudReader({ root: control.cwd, key: control.hudKey }));
    try {
        await watchPane(control, () => latest && read(latest), { host, delay: 500 });
    } finally {
        server.close();
    }
}
