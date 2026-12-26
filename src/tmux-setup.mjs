import { execFile, spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rename, rm, writeFile, chmod } from 'node:fs/promises';
import { availableParallelism, homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { executable } from './host.mjs';
import { createHash } from 'node:crypto';
import { version } from './cli.mjs';
import { privateTmuxConfigPath, privateTmuxExecutable, tmuxSupportsKitty } from './launcher.mjs';

const exec = promisify(execFile);
export const TMUX_KITTY_COMMIT = 'f97f65247cce4dd380d29273e223effdd41e474a';
const upstream = 'https://github.com/tmux/tmux.git';
const candidateRoot = env => join(env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'hjs-agent-hud', 'tmux');

async function saveBinary(binary, env) {
    const file = privateTmuxConfigPath(env);
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    const stage = await mkdtemp(join(dirname(file), '.tmux-'));
    try {
        const temp = join(stage, 'tmux.json');
        await writeFile(temp, JSON.stringify({ binary }, null, 2) + '\n', { mode: 0o600 });
        await rename(temp, file);
    } finally {
        await rm(stage, { recursive: true, force: true });
    }
    return file;
}

async function useBinary(path, env) {
    if (!isAbsolute(path)) throw new Error('tmux use 需要绝对路径。');
    const binary = await executable(path, env.PATH);
    if (!binary || !await tmuxSupportsKitty(binary)) throw new Error('该 tmux 不支持完整 Kitty 键盘协议。');
    await saveBinary(binary, env);
    return binary;
}

async function run(command, args, cwd, env) {
    await new Promise((resolve, reject) => {
        const child = spawn(command, args, { cwd, env, stdio: 'inherit' });
        child.once('error', reject);
        child.once('exit', (code, signal) => {
            if (code === 0) resolve();
            else reject(new Error(`${command} 失败（${signal ?? code}）`));
        });
    });
}

async function installBinary(env) {
    if (process.platform !== 'darwin') throw new Error('tmux 候选安装仅支持 macOS。');
    const system = await executable('tmux', env.PATH);
    if (await tmuxSupportsKitty(system)) return useBinary(system, env);

    const root = candidateRoot(env);
    const target = join(root, TMUX_KITTY_COMMIT, 'tmux');
    if (await executable(target) && await tmuxSupportsKitty(target)) return useBinary(target, env);
    const tools = ['git', 'brew', 'make', 'autoconf', 'automake', 'aclocal', 'pkg-config', 'bison'];
    const missing = [];
    for (const tool of tools) if (!await executable(tool, env.PATH)) missing.push(tool);
    if (missing.length) throw new Error(`缺少编译工具：${missing.join('、')}。请安装 Xcode Command Line Tools 和 Homebrew 后执行 brew install autoconf automake pkgconf libevent ncurses utf8proc jemalloc，再重试。`);
    const prefix = (await exec('brew', ['--prefix'], { env })).stdout.trim();
    const buildEnv = { ...env,
        ACLOCAL_PATH: [join(prefix, 'share', 'aclocal'), env.ACLOCAL_PATH].filter(Boolean).join(':'),
        PKG_CONFIG_PATH: ['libevent', 'ncurses', 'utf8proc', 'jemalloc'].map(name => join(prefix, 'opt', name, 'lib', 'pkgconfig'))
            .concat(env.PKG_CONFIG_PATH ?? []).filter(Boolean).join(':'),
    };
    try {
        await exec('pkg-config', ['--exists', 'libevent', 'ncursesw', 'libutf8proc', 'jemalloc'], { env: buildEnv });
    } catch {
        throw new Error('缺少 tmux 编译依赖，请执行 brew install libevent ncurses utf8proc jemalloc 再重试。');
    }
    const stage = await mkdtemp(join('/tmp', 'hjs-hud-tmux-build-'));
    try {
        console.log(`从 tmux 官方仓库构建尚未合入的固定提交 ${TMUX_KITTY_COMMIT}。`);
        await run('git', ['init', '-q'], stage, buildEnv);
        await run('git', ['fetch', '--depth=1', upstream, TMUX_KITTY_COMMIT], stage, buildEnv);
        await run('git', ['checkout', '--detach', 'FETCH_HEAD'], stage, buildEnv);
        const commit = (await exec('git', ['rev-parse', 'HEAD'], { cwd: stage, env: buildEnv })).stdout.trim();
        if (commit !== TMUX_KITTY_COMMIT) throw new Error('tmux 源码提交校验失败。');
        await run('./autogen.sh', [], stage, buildEnv);
        await run('./configure', ['--enable-utf8proc', '--enable-jemalloc'], stage, buildEnv);
        await run('make', ['-j', String(Math.min(8, availableParallelism()))], stage, buildEnv);
        const built = join(stage, 'tmux');
        if (!await tmuxSupportsKitty(built)) throw new Error('构建结果未通过 Kitty 键盘协议能力检测。');
        await mkdir(dirname(target), { recursive: true, mode: 0o700 });
        const installStage = await mkdtemp(join(dirname(target), '.install-'));
        try {
            const staged = join(installStage, 'tmux');
            await copyFile(built, staged);
            await chmod(staged, 0o755);
            await rename(staged, target);
        } finally {
            await rm(installStage, { recursive: true, force: true });
        }
        return useBinary(target, env);
    } finally {
        await rm(stage, { recursive: true, force: true });
    }
}

async function releaseFile(name) {
    const url = `https://github.com/jacegarage/hjs-agent-hud/releases/download/v${version}-${version === '0.6.0' ? 'hubery' : 'jace'}/${name}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`发行附件下载失败（HTTP ${response.status}）：${name}`);
    return Buffer.from(await response.arrayBuffer());
}

async function installPrebuilt(env) {
    if (process.platform !== 'darwin' || !['arm64', 'x64'].includes(process.arch)) {
        throw new Error('候选二进制仅提供 macOS arm64 和 x86_64。');
    }
    const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64';
    const name = `hjs-tmux-kitty-macos-${arch}-${TMUX_KITTY_COMMIT.slice(0, 8)}.tar.gz`;
    const root = candidateRoot(env);
    const directory = join(root, `${TMUX_KITTY_COMMIT}-prebuilt-${arch}`);
    const target = join(directory, 'tmux');
    if (await executable(target) && await tmuxSupportsKitty(target)) return useBinary(target, env);
    await mkdir(root, { recursive: true, mode: 0o700 });
    const stage = await mkdtemp(join(root, '.download-'));
    try {
        const [checksums, archive] = await Promise.all([releaseFile('SHA256SUMS.txt'), releaseFile(name)]);
        const expected = checksums.toString('utf8').split(/\r?\n/).map(line => line.trim().split(/\s+/))
            .find(parts => parts[1] === name)?.[0];
        const actual = createHash('sha256').update(archive).digest('hex');
        if (expected !== actual) throw new Error('候选 tmux SHA-256 校验失败。');
        const file = join(stage, name);
        await writeFile(file, archive, { mode: 0o600 });
        const { stdout } = await exec('/usr/bin/tar', ['-tzf', file]);
        const paths = stdout.trim().split('\n');
        if (paths.some(path => isAbsolute(path) || path.split('/').includes('..'))) throw new Error('候选包包含不安全路径。');
        const unpack = join(stage, 'unpack');
        await mkdir(unpack, { mode: 0o700 });
        await exec('/usr/bin/tar', ['-xzf', file, '-C', unpack]);
        if (!await executable(join(unpack, 'tmux')) || !await tmuxSupportsKitty(join(unpack, 'tmux'))) {
            throw new Error('候选包未通过本机 Kitty 协议检测，请改用 tmux install --source。');
        }
        await rename(unpack, directory);
        return useBinary(target, env);
    } finally {
        await rm(stage, { recursive: true, force: true });
    }
}

export async function configureTmux(args, env = process.env) {
    const [action, path] = args;
    if ((!action || action === 'status') && args.length <= 1) {
        const binary = await privateTmuxExecutable(env);
        return `${binary ?? '未找到 tmux'}\n完整 Kitty 键盘协议：${await tmuxSupportsKitty(binary) ? '支持' : '不支持，将自动回退'}`;
    }
    if (action === 'use' && args.length === 2) return '已配置 HUD 专用 tmux：' + await useBinary(path, env);
    if (action === 'install' && args.length === 2 && path === '--binary') return '已配置 HUD 专用 tmux：' + await installPrebuilt(env);
    if (action === 'install' && (args.length === 1 || path === '--source' && args.length === 2)) return '已配置 HUD 专用 tmux：' + await installBinary(env);
    if (action === 'reset' && args.length === 1) {
        await rm(privateTmuxConfigPath(env), { force: true });
        return '已恢复从 PATH 选择 tmux。';
    }
    throw new Error('用法：tmux status | install [--source|--binary] | use <绝对路径> | reset');
}
