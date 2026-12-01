import { execFile, spawn } from 'node:child_process';
import { closeSync, openSync, readSync, realpathSync, statSync } from 'node:fs';
import { access, open } from 'node:fs/promises';
import { homedir, totalmem, freemem } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { constants } from 'node:fs';
import { promisify } from 'node:util';
import { isRootSession, jsonRecord } from './rollout.mjs';

const exec = promisify(execFile);
const MIB = 1024 ** 2;

export function codexHome(env = process.env) {
    return resolve(env.CODEX_HOME || join(homedir(), '.codex'));
}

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

function readRolloutHeader(file) {
    const head = Buffer.alloc(128 * 1024);
    const descriptor = openSync(file, 'r');
    try {
        const size = readSync(descriptor, head);
        return jsonRecord(head.toString('utf8', 0, size).split('\n', 1)[0]);
    } finally {
        closeSync(descriptor);
    }
}

export function verifySessionFile(file, home, sessionId) {
    if (!file || !isAbsolute(file)) return undefined;
    try {
        const root = realpathSync(join(home, 'sessions'));
        const path = realpathSync(file);
        const fromRoot = relative(root, path);
        if (!fromRoot || fromRoot === '..' || fromRoot.startsWith('../') || isAbsolute(fromRoot) ||
            !/^rollout-.*\.jsonl$/.test(basename(path)) || !statSync(path).isFile()) return undefined;
        const record = readRolloutHeader(path);
        if (isRootSession(record) && record.payload.id === sessionId) return path;
    } catch {
        // The rollout may not yet have a header or may have been moved.
    }
}

export function rootRolloutFromOpenFiles(output, home, sessionId) {
    let root;
    try {
        root = realpathSync(join(home, 'sessions'));
    } catch {
        return undefined;
    }
    let writable = false;
    const candidates = [];
    for (const raw of output.split('\0')) {
        const field = raw.replace(/^\n+/, '');
        if (field.startsWith('f')) writable = false;
        if (field.startsWith('a')) writable = field === 'aw' || field === 'au';
        if (!writable || !field.startsWith('n') || !/^rollout-.*\.jsonl$/.test(basename(field.slice(1)))) continue;
        try {
            const file = realpathSync(field.slice(1));
            const fromRoot = relative(root, file);
            if (!fromRoot || fromRoot === '..' || fromRoot.startsWith('../') || isAbsolute(fromRoot)) continue;
            const stat = statSync(file);
            if (!stat.isFile()) continue;
            candidates.push({ file, modified: stat.mtimeMs });
        } catch {
            // The process can close a file between lsof and this check.
        }
    }
    for (const { file } of candidates.sort((a, b) => b.modified - a.modified)) {
        try {
            const record = readRolloutHeader(file);
            if (isRootSession(record) && (!sessionId || record.payload.id === sessionId)) return file;
        } catch {
            // A new rollout's header may not be available yet.
        }
    }
}

export async function findSessionFile(pid, home, sessionId) {
    if (!Number.isSafeInteger(pid) || pid < 1) return undefined;
    try {
        const { stdout } = await exec('/usr/sbin/lsof', ['-nP', '-p', String(pid), '-F0fan'], {
            timeout: 1000, maxBuffer: 2 * MIB,
        });
        return rootRolloutFromOpenFiles(stdout, home, sessionId);
    } catch {
        return undefined;
    }
}

export async function titleForSession(home, id) {
    if (typeof id !== 'string') return undefined;
    let handle;
    try {
        handle = await open(join(home, 'session_index.jsonl'), 'r');
        const { size } = await handle.stat();
        const start = Math.max(0, size - 8 * MIB);
        const buffer = Buffer.alloc(size - start);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
        const lines = buffer.toString('utf8', 0, bytesRead).split('\n');
        if (start > 0) lines.shift();
        for (let i = lines.length - 1; i >= 0; i -= 1) {
            const entry = jsonRecord(lines[i]);
            if (entry?.id === id && typeof entry.thread_name === 'string') return entry.thread_name;
        }
    } catch {
        // Session titles may not be enabled by the installed Codex version.
    } finally {
        await handle?.close();
    }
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

async function instructionCount(cwd, home) {
    let root = cwd;
    try {
        const { stdout } = await exec('git', ['rev-parse', '--show-toplevel'], { cwd, timeout: 800 });
        root = realpathSync(stdout.trim());
    } catch {
        // A standalone directory has no parent project policy.
    }
    const found = new Set();
    function check(dir) {
        for (const name of ['AGENTS.override.md', 'AGENTS.md']) {
            try {
                const file = realpathSync(join(dir, name));
                const stat = statSync(file);
                if (stat.isFile() && stat.size > 0) {
                    found.add(file);
                    return;
                }
            } catch {
                // This directory has no instruction file with this name.
            }
        }
    }
    check(home);
    for (let dir = cwd; ; dir = dirname(dir)) {
        check(dir);
        if (dir === root || dirname(dir) === dir) return found.size;
    }
}

function configurationCounts(codex, cwd, home) {
    if (!codex) return Promise.resolve({});
    return new Promise(resolveCounts => {
        const child = spawn(codex, ['app-server', '--listen', 'stdio://'], {
            cwd, env: { ...process.env, CODEX_HOME: home }, stdio: ['pipe', 'pipe', 'ignore'],
        });
        const input = createInterface({ input: child.stdout });
        const counts = {};
        const pending = new Set([2, 3]);
        const timeout = setTimeout(finish, 2000);
        let finished = false;

        function finish() {
            if (finished) return;
            finished = true;
            clearTimeout(timeout);
            input.close();
            child.stdin.destroy();
            child.kill();
            resolveCounts(counts);
        }

        function send(message) {
            if (!finished) child.stdin.write(JSON.stringify(message) + '\n');
        }

        child.on('error', finish);
        child.on('exit', finish);
        child.stdin.on('error', finish);
        input.on('line', line => {
            const reply = jsonRecord(line);
            if (reply?.id === 1 && reply.result) {
                send({ method: 'initialized' });
                send({ id: 2, method: 'config/read', params: { cwd } });
                send({ id: 3, method: 'hooks/list', params: { cwds: [cwd] } });
            }
            if (reply?.id === 2) {
                const servers = reply.result?.config?.mcp_servers;
                if (servers) counts.mcp = Object.values(servers).filter(server => server?.enabled !== false).length;
            }
            if (reply?.id === 3) {
                const hooks = reply.result?.data?.[0]?.hooks;
                if (Array.isArray(hooks)) counts.hooks = hooks.filter(hook => hook.enabled).length;
            }
            pending.delete(reply?.id);
            if (!pending.size) finish();
        });
        send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'hjs_codex_hud', version: '0.1.0' } } });
    });
}

export async function environmentForProject(codex, cwd, home) {
    let directory;
    try {
        directory = realpathSync(cwd);
        if (!statSync(directory).isDirectory()) return {};
    } catch {
        return {};
    }
    const [instructions, counts] = await Promise.all([
        instructionCount(directory, home), configurationCounts(codex, directory, home),
    ]);
    return { instructions, ...counts };
}
