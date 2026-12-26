import { execFile, spawn } from 'node:child_process';
import { closeSync, openSync, readSync, realpathSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { isRootSession, jsonRecord } from './rollout.mjs';

const exec = promisify(execFile);
const MIB = 1024 ** 2;

export function codexHome(env = process.env) {
    return resolve(env.CODEX_HOME || join(homedir(), '.codex'));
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

function configuredSession(config) {
    const text = value => typeof value === 'string' ? value : undefined;
    return {
        model: text(config.model), effort: text(config.model_reasoning_effort),
        provider: text(config.model_provider), approval: text(config.approval_policy),
        sandbox: text(config.sandbox_mode), reviewer: text(config.approvals_reviewer),
    };
}

export function accountQuota(result, now = Date.now()) {
    const rate = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits;
    const windows = new Map();
    for (const window of [rate?.primary, rate?.secondary]) {
        const minutes = window?.windowDurationMins;
        const used = window?.usedPercent;
        if (![300, 10080].includes(minutes) || !Number.isFinite(used) || used < 0 || used > 100) continue;
        const reset = Number.isFinite(window.resetsAt) ? new Date(window.resetsAt * 1000) : undefined;
        if (reset && (!Number.isFinite(+reset) || +reset <= now)) continue;
        windows.set(minutes, { used, reset });
    }
    return windows;
}

function configurationCounts(codex, cwd, home, startup) {
    if (!codex) return Promise.resolve({});
    return new Promise(resolveCounts => {
        const child = spawn(codex, ['app-server', '--listen', 'stdio://'], {
            cwd, env: { ...process.env, CODEX_HOME: home }, stdio: ['pipe', 'pipe', 'ignore'],
        });
        const input = createInterface({ input: child.stdout });
        const counts = {};
        const pending = new Set([2, 3]);
        const timeout = setTimeout(finish, startup ? 5000 : 2000);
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
                const config = reply.result?.config;
                const servers = config?.mcp_servers;
                if (startup && config) {
                    counts.startup = configuredSession(config);
                    // The account endpoint is meaningful only for the OpenAI provider.
                    if (!config.model_provider || config.model_provider === 'openai') {
                        pending.add(4);
                        send({ id: 4, method: 'account/rateLimits/read' });
                    }
                }
                if (servers) counts.mcp = Object.values(servers).filter(server => server?.enabled !== false).length;
            }
            if (reply?.id === 4 && reply.result && counts.startup) {
                counts.startup.windows = accountQuota(reply.result);
            }
            if (reply?.id === 3) {
                const hooks = reply.result?.data?.[0]?.hooks;
                if (Array.isArray(hooks)) counts.hooks = hooks.filter(hook => hook.enabled).length;
            }
            pending.delete(reply?.id);
            if (!pending.size) finish();
        });
        send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'hjs_agent_hud', version: '0.1.0' } } });
    });
}

export async function environmentForProject(codex, cwd, home, { startup = false } = {}) {
    let directory;
    try {
        directory = realpathSync(cwd);
        if (!statSync(directory).isDirectory()) return {};
    } catch {
        return {};
    }
    const [instructions, counts] = await Promise.all([
        instructionCount(directory, home), configurationCounts(codex, directory, home, startup),
    ]);
    return { instructions, ...counts };
}
