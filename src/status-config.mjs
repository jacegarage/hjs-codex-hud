import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";

async function current(path) {
    try {
        if (!(await lstat(path)).isFile()) throw new Error('settings.json 不是普通文件，已保留。');
        return await readFile(path, 'utf8');
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
}

export async function configureStatus(action, entry, home = homedir()) {
    const folder = join(home, '.gemini', 'antigravity-cli');
    const file = join(folder, 'settings.json');
    const original = await current(file);
    let config;
    try {
        config = JSON.parse(original ?? '{}');
        if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error();
    } catch {
        throw new Error('无法解析 settings.json，已保留原文件。');
    }
    // Preserve a stable path across Homebrew upgrades when it points to this Node.
    const brew = '/opt/homebrew/bin/node';
    let node = process.execPath;
    try {
        if (realpathSync(brew) === node) node = brew;
    } catch { /* Other installations use the current executable. */ }
    const status = {
        type: 'command', command: [node, entry].map(quote).join(' ') + ' status',
        enabled: true, stack_with_default: false,
    };
    const exists = Object.hasOwn(config, 'statusLine');
    if (exists && !isDeepStrictEqual(config.statusLine, status)) {
        throw new Error('检测到其他或已修改的 statusLine。已保留，请先检查 settings.json。');
    }
    if (action === 'install') {
        if (exists) return '已启用，无需修改。';
        config.statusLine = status;
    } else if (action === 'uninstall') {
        if (!exists) return '未配置，无需修改。';
        delete config.statusLine;
    } else throw new Error('未知的配置操作。');
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const temp = await mkdtemp(join(folder, '.aghud-'));
    try {
        const staged = join(temp, 'settings.json');
        await writeFile(staged, JSON.stringify(config, null, 2) + '\n', { mode: 0o600 });
        if (await current(file) !== original) throw new Error('设置已被其他进程修改，请重试。');
        await rename(staged, file);
    } finally {
        await rm(temp, { recursive: true, force: true });
    }
    return (action === 'install' ? '已启用' : '已移除') + ' Antigravity HUD，新开 agy 生效。';
}
