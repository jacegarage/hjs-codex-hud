import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { constants, statSync } from 'node:fs';
import { access, realpath, readdir, readFile, lstat, writeFile } from 'node:fs/promises';
import { totalmem, freemem } from 'node:os';
import { delimiter, isAbsolute, resolve, join, dirname } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const MIB = 1024 ** 2;

export async function executable(name, path = process.env.PATH ?? '') {
    const paths = name.includes('/') ? [resolve(name)] : path.split(delimiter).map(dir => resolve(dir || '.', name));
    for (const file of paths) {
        try {
            await access(file, constants.X_OK);
            if (statSync(file).isFile()) return file;
        } catch {
            // Continue through PATH.
        }
    }
}

export async function cmuxExecutable(env = process.env) {
    return await executable('cmux', env.PATH)
        ?? (env.CMUX_BUNDLED_CLI_PATH ? executable(env.CMUX_BUNDLED_CLI_PATH, env.PATH) : undefined);
}

function parseGitStatus(text) {
    const [head, ...files] = text.split('\0');
    const status = { branch: head.slice(3).replace(/^(No commits yet on |Initial commit on )/, '').split('...')[0] };
    if (!status.branch) return undefined;
    const counts = {};
    for (let i = 0; i < files.length; i += 1) {
        const xy = files[i].slice(0, 2);
        if (xy.length < 2) continue;
        const type = xy === '??' ? '?' : xy.includes('D') ? '-' : xy.includes('A') ? '+' : '!';
        counts[type] = (counts[type] ?? 0) + 1;
        if (/[RC]/.test(xy)) i += 1;
    }
    status.counts = counts;
    return status;
}

export async function gitForProject(cwd) {
    if (!cwd || !isAbsolute(cwd)) return undefined;
    try {
        const { stdout } = await exec('git', ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--branch'],
            { cwd, timeout: 800, maxBuffer: 4 * MIB });
        return parseGitStatus(stdout);
    } catch {
        return undefined;
    }
}

export function hudKey(id) {
    if (typeof id !== 'string' || !id) return undefined;
    return createHash('sha256').update(id).digest('hex');
}

export function terminalKey(env = process.env) {
    return hudKey(env.HJS_HUD_SESSION || env.CMUX_SURFACE_ID || env.GHOSTTY_SURFACE_ID || env.TERM_SESSION_ID);
}

async function gitDir(cwd, flag) {
    const { stdout } = await exec('git', ['rev-parse', '--path-format=absolute', flag], { cwd, timeout: 800 });
    return stdout.replace(/\n$/, '');
}

// The marker belongs to the linked checkout, so git worktree remove retires it.
export async function bindWorktree(cwd = process.cwd(), key = hudKey(process.env.CODEX_THREAD_ID) || terminalKey()) {
    if (!key || !/^[a-f0-9]{64}$/.test(key)) throw new Error('没有可用的会话标识。');
    const dir = await gitDir(cwd, '--absolute-git-dir');
    if (dirname(dir) !== join(await gitDir(cwd, '--git-common-dir'), 'worktrees')) {
        throw new Error('请在独立 Git 工作树内执行。');
    }
    try {
        await writeFile(join(dir, 'hjs-hud-' + key), '', { flag: 'wx', mode: 0o600 });
    } catch (err) {
        if (err.code !== 'EEXIST') throw err;
    }
}

async function boundRoot(cwd, key) {
    if (!key || !/^[a-f0-9]{64}$/.test(key)) return;
    const dir = join(await gitDir(cwd, '--git-common-dir'), 'worktrees');
    const entries = await readdir(dir, { withFileTypes: true });
    const matches = await Promise.all(entries.filter(e => e.isDirectory()).map(async e => {
        const base = join(dir, e.name);
        try {
            if (!(await lstat(join(base, 'hjs-hud-' + key))).isFile()) return;
            const file = join(base, 'gitdir');
            const stat = await lstat(file);
            if (!stat.isFile() || stat.size > 8192) return;
            return dirname(resolve(base, (await readFile(file, 'utf8')).replace(/\n$/, '')));
        } catch { /* Concurrent removal. */ }
    }));
    const roots = matches.filter(Boolean);
    if (roots.length === 1) return roots[0];
}

// Only run status in the launch directory or a linked root returned by Git.
// Never choose an unrelated checkout by its age or dirty state.
export async function gitForSession({ cwd, id, key = hudKey(id), treeHints = [] }) {
    if (!cwd || !isAbsolute(cwd)) return undefined;
    try {
        const { stdout } = await exec('git', ['--no-optional-locks', 'worktree', 'list', '--porcelain', '-z'],
            { cwd, timeout: 800 });
        const trees = stdout.split('\0\0').slice(1).filter(Boolean).map(block => {
            const fields = block.split('\0');
            return {
                root: fields[0].slice('worktree '.length),
                head: fields.find(s => s.startsWith('HEAD '))?.slice(5),
                detached: fields.includes('detached'),
                stale: fields.some(s => s.startsWith('prunable')),
            };
        }).filter(t => !t.stale && t.root && t.head).sort((a, b) => b.root.length - a.root.length);
        if (trees.length) {
            const bound = await boundRoot(cwd, key).catch(() => undefined);
            const paths = [bound, ...treeHints.map(h => h.path), await realpath(cwd)];
            for (const path of paths) {
                if (typeof path !== 'string' || !isAbsolute(path)) continue;
                const dir = resolve(path);
                const tree = trees.find(t => dir === t.root || dir.startsWith(t.root + '/'));
                if (!tree || await realpath(tree.root).catch(() => '') !== tree.root) continue;
                const status = await gitForProject(tree.root);
                if (!status) return undefined;
                return { ...status, worktree: tree.root,
                    branch: tree.detached ? '@' + tree.head.slice(0, 8) : status.branch };
            }
        }
    } catch {
        // No worktree support. Retain the ordinary repository display.
    }
    return gitForProject(cwd);
}

export async function memoryForHost() {
    let free = freemem();
    const total = totalmem();
    if (process.platform === 'darwin') {
        try {
            const { stdout } = await exec('/usr/bin/vm_stat', [], { timeout: 800 });
            const pageSize = Number(stdout.match(/page size of (\d+)/)?.[1]);
            if (pageSize > 0) {
                const pages = [...stdout.matchAll(/^Pages (?:free|inactive|speculative):\s+(\d+)\./gm)];
                if (pages.length) free = pageSize * pages.reduce((sum, page) => sum + Number(page[1]), 0);
            }
        } catch {
            // Use the OS-reported free memory when vm_stat is unavailable.
        }
    }
    const used = Math.max(0, total - free);
    return { used, total, percent: Math.round(100 * used / total) };
}
