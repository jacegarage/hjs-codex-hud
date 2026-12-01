import { lstat, mkdir, mkdtemp, readFile, readdir, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

export function running(pid) {
    if (!Number.isSafeInteger(pid) || pid < 1) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

async function registry() {
    const root = join(await realpath(tmpdir()), 'hjs-codex-hud-' + process.getuid());
    await mkdir(root, { mode: 0o700 }).catch(error => {
        if (error.code !== 'EEXIST') throw error;
    });
    const stats = await lstat(root);
    if (!stats.isDirectory() || stats.uid !== process.getuid() || (stats.mode & 0o077)) {
        throw new Error('HUD 会话目录必须是当前用户独占的目录。');
    }
    return root;
}

export async function newControlDirectory() {
    return mkdtemp(join(await registry(), 'session-'));
}

export async function readControl(file) {
    const stats = await lstat(file);
    if (!stats.isFile() || stats.size > 16_384 || stats.uid !== process.getuid() || (stats.mode & 0o077)) {
        throw new Error('HUD 会话文件必须是当前用户私有的普通文件。');
    }
    return JSON.parse(await readFile(file, 'utf8'));
}

export async function waitControl(file) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
        try {
            return await readControl(file);
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            await pause(250);
        }
    }
    throw new Error('等待 Codex 启动超时。');
}

export async function chooseSession(pid, cwd = process.cwd()) {
    const root = await registry();
    const path = await realpath(cwd);
    const sessions = [];
    for (const item of await readdir(root, { withFileTypes: true })) {
        if (!item.isDirectory() || !item.name.startsWith('session-')) continue;
        try {
            const control = await readControl(join(root, item.name, 'session.json'));
            if (running(control.owner) && running(control.pid)) sessions.push(control);
        } catch {
            // A launcher may still be starting or finishing.
        }
    }
    if (pid) {
        const match = sessions.find(session => session.pid === pid);
        if (match) return match;
        throw new Error(`找不到由本工具启动的活动 Codex 会话（PID ${pid}）。`);
    }
    const here = sessions.filter(session => session.cwd === path);
    if (here.length === 1) return here[0];
    if (!here.length) throw new Error('当前目录没有活动 HUD 会话。请在 Codex 所在目录运行 watch，或指定其 PID。');
    throw new Error(`当前目录有多个会话。请运行 hjs-codex-hud watch <PID>，可选 ${here.map(session => session.pid).join('、')}。`);
}
