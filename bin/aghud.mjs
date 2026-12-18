#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { antigravitySession, demoAntigravity, readStatus } from '../src/antigravity.mjs';
import { renderHud } from '../src/render.mjs';
import { bindWorktree, gitForSession, terminalKey, memoryForHost } from '../src/host.mjs';
import { loadTheme } from '../src/theme.mjs';
import { configureTheme, width, version } from '../src/cli.mjs';
import { configureStatus } from '../src/status-config.mjs';
import { forward, launchAgy, watchAgy } from '../src/agy-pane.mjs';
import { waitControl } from '../src/session-store.mjs';

async function status(args, demo, socket) {
    const { values, positionals } = parseArgs({ args, options: {
        pixels: { type: 'boolean' }, plain: { type: 'boolean' }, columns: { type: 'string' },
    } });
    if (positionals.length || (!demo && process.stdin.isTTY)) {
        throw new Error('请通过 Antigravity statusLine 提供输入，或用 aghud preview 预览。');
    }
    const override = values.columns === undefined ? undefined : width(values.columns);
    const now = demo ? new Date(2026, 0, 7, 12, 25) : new Date();
    try {
        const input = demo ? demoAntigravity() : await readStatus(process.stdin);
        const data = antigravitySession(input, now);
        if (socket && await forward(socket, data)) return;
        const columns = override ?? (Number.isInteger(input.terminal_width) && input.terminal_width > 0
            ? Math.min(400, Math.max(12, input.terminal_width)) : 100);
        if (demo) {
            data.memory = { percent: 54, used: 17 * 2 ** 30, total: 32 * 2 ** 30 };
            data.git = { branch: 'main', counts: {} };
        } else {
            // Do not run a subprocess in an arbitrary directory sent on stdin.
            [data.git, data.memory] = await Promise.all([
                input.vcs?.type === 'git' && data.cwd ? gitForSession({
                    cwd: process.cwd(), key: terminalKey(), treeHints: [{ path: data.cwd }],
                }) : undefined,
                memoryForHost(),
            ]);
        }
        const ansi = !values.plain && process.env.NO_COLOR === undefined;
        const auto = !demo && process.env.TERM_PROGRAM === 'ghostty' && !process.env.TMUX
            && process.env.HJS_CODEX_HUD_GRAPHICS !== '0';
        console.log(renderHud(data, {
            theme: loadTheme(), columns, now, ansi, embedded: true, inlineImages: values.pixels || auto,
        }));
    } catch (error) {
        // Never print raw JSON or stack traces into a conversation's terminal.
        if (demo) throw error;
        console.log('[Antigravity] HUD 暂不可用');
    }
}

async function main([command, ...args]) {
    if (command === 'bind') return bindWorktree(process.cwd(), terminalKey() ?? null);
    if (command === '--version' || command === '-v') return console.log(version);
    if (!command || ['--help', '-h', 'help'].includes(command)) {
        return console.log('HJS Agent HUD · Antigravity CLI ' + version +
            '\naghud preview [--plain] [--columns N]\naghud bind\naghud install | uninstall\naghud pane [agy 参数]\naghud status [--plain]\naghud theme list | show | set | import');
    }
    if (command === 'pane') return launchAgy(fileURLToPath(import.meta.url), args);
    if (command === '_watch' && args.length === 1) return watchAgy(await waitControl(args[0]));
    if (command === '_send' && args.length === 1) return status([], false, args[0]);
    if (command === 'status' || command === 'preview') return status(args, command === 'preview');
    if (command === 'theme') return configureTheme(args);
    if (['install', 'uninstall'].includes(command) && !args.length) {
        return console.log(await configureStatus(command, fileURLToPath(import.meta.url)));
    }
    throw new Error('请用 aghud --help 查看命令。');
}

main(process.argv.slice(2)).catch(error => {
    console.error('aghud: ' + error.message);
    process.exitCode = 1;
});
