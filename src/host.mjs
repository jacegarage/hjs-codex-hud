import { execFile } from 'node:child_process';
import { constants, statSync } from 'node:fs';
import { access } from 'node:fs/promises';
import { totalmem, freemem } from 'node:os';
import { delimiter, isAbsolute, resolve } from 'node:path';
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
