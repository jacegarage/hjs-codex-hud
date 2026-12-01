import { lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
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

export async function hookDirectory(owner, sessionId, { create = false } = {}) {
    const directory = join(await registry(), 'session-hook-' + owner + '-' + sessionId);
    if (!create) return directory;
    try {
        await mkdir(directory, { mode: 0o700 });
        return directory;
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
    }
}

export async function clearPreviousHookSessions(owner, directory) {
    const root = await registry();
    const others = (await readdir(root, { withFileTypes: true })).filter(item =>
        item.isDirectory() && item.name.startsWith('session-hook-' + owner + '-') &&
        join(root, item.name) !== directory);
    await Promise.all(others.map(item => endControl(join(root, item.name))));
}

export async function writeControl(file, control) {
    await writeFile(file + '.tmp', JSON.stringify(control), { mode: 0o600, flag: 'wx' });
    await rename(file + '.tmp', file);
}

export async function endControl(directory) {
    await rm(directory, { recursive: true, force: true });
}

export async function readControl(file) {
    const stats = await lstat(file);
    if (!stats.isFile() || stats.size > 16_384 || stats.uid !== process.getuid() || (stats.mode & 0o077)) {
        throw new Error('HUD 会话文件必须是当前用户私有的普通文件。');
    }
    return { ...JSON.parse(await readFile(file, 'utf8')), file };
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
            const directory = join(root, item.name);
            const control = await readControl(join(directory, 'session.json'));
            if (running(control.owner) && running(control.pid)) sessions.push(control);
            else if (control.sessionId) await endControl(directory);
        } catch {
            // A launcher may still be starting or finishing.
        }
    }
    if (pid) {
        const matches = sessions.filter(session => session.pid === pid);
        if (matches.length === 1) return matches[0];
        if (matches.length > 1) throw new Error('该 Codex 进程正在切换会话，请稍后重试。');
        throw new Error(`找不到已接入 HUD 的活动 Codex 会话（PID ${pid}）。`);
    }
    const here = sessions.filter(session => session.cwd === path);
    if (here.length === 1) return here[0];
    if (!here.length) throw new Error('当前目录没有活动 HUD 会话。请在 Codex 所在目录运行 watch，或指定其 PID。插件模式请先信任会话钩子并开始会话。');
    throw new Error(`当前目录有多个会话。请运行 hjs-codex-hud watch <PID>，可选 ${here.map(session => session.pid).join('、')}。`);
}
