#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { createHudReader } from '../src/view-model.mjs';
import { demoSession } from '../src/demo.mjs';
import { footerArgs, serve } from '../src/codex-footer.mjs';
import { launch, paneBackend, privateTmuxExecutable, tmuxSupportsKitty } from '../src/launcher.mjs';
import { runSessionHook } from '../src/plugin-session.mjs';
import { RolloutReader } from '../src/rollout.mjs';
import { codexHome, titleForSession } from '../src/system.mjs';
import { bindWorktree, cmuxExecutable, executable } from '../src/host.mjs';
import { clearGraphics, supportsGraphics } from '../src/terminal.mjs';
import { loadTheme, paneEnvironment } from '../src/theme.mjs';
import { parseArgs } from 'node:util';
import { renderHud } from '../src/render.mjs';
import { renderPane } from '../src/pane.mjs';
import { watch } from '../src/watch.mjs';
import { chooseSession, waitControl } from '../src/session-store.mjs';
import { configureTheme, width, version } from '../src/cli.mjs';
import { configureTmux } from '../src/tmux-setup.mjs';

const help = `HJS Agent HUD · cxhud ${version}

用法
  cxhud [pane] [Codex 参数]    自动分屏（按能力回退）
  cxhud inline [Codex 参数]  内嵌 HUD（实验性，当前进程）
  cxhud pane [Codex 参数]      独立 HUD 窗格
  cxhud watch [PID]         在另一个终端窗格打开 HUD
  cxhud preview             显示合成示例
  cxhud preview --visual    在独立屏幕预览 E4b，按 Ctrl+C 退出
  cxhud render <日志>        从指定会话日志输出 HUD
  cxhud theme list|show|set|import  查看或设置主题
  cxhud bind               在当前独立工作树内关联本会话
  cxhud doctor              检查安装及当前终端
  cxhud tmux status|install|use|reset  管理 HUD 专用 tmux
  cxhud --version           显示版本

preview 和 render 接受 --plain、--columns <列数>。`;

function opts(args) {
    return parseArgs({
        args, allowPositionals: true,
        options: { plain: { type: 'boolean' }, columns: { type: 'string' }, visual: { type: 'boolean' } },
    });
}

function printRows(data, theme, options, now) {
    const columns = width(options.columns ?? process.stdout.columns ?? 105);
    console.log(renderHud(data, { theme, columns, now, ansi: !options.plain && !process.env.NO_COLOR && !!process.stdout.isTTY }));
}

async function preview(args) {
    const { values, positionals } = opts(args);
    if (positionals.length) throw new Error('preview 不接收位置参数。');
    const theme = loadTheme(paneEnvironment());
    const { data, now } = demoSession();
    if (!values.visual) return printRows(data, theme, values, now);
    if (!process.stdout.isTTY || values.columns) throw new Error('图形预览需要终端，列宽由实际窗格决定。');
    const graphics = !values.plain && supportsGraphics();
    const ansi = !values.plain && process.env.NO_COLOR === undefined;
    const draw = () => process.stdout.write(renderPane(data, { theme, graphics, ansi, now }));
    process.stdout.write('\x1b[?1049h\x1b[?25l');
    draw();
    process.stdout.on('resize', draw);
    try {
        await new Promise(resolve => {
            process.once('SIGINT', resolve);
            process.once('SIGTERM', resolve);
            process.once('SIGHUP', resolve);
            process.stdin.resume();
        });
    } finally {
        process.stdin.pause();
        process.stdout.off('resize', draw);
        process.stdout.write((graphics ? clearGraphics() : '') + '\x1b[?25h\x1b[?1049l');
    }
}

async function doctor() {
    const [codex, cmux, git, tmux, backend, privateTmux] = await Promise.all([
        executable(process.env.HJS_CODEX_HUD_CODEX_BIN ?? 'codex'), cmuxExecutable(), executable('git'),
        executable('tmux'), paneBackend(), privateTmuxExecutable(),
    ]);
    const platform = process.platform === 'darwin';
    for (const [label, present] of [
        ['macOS', platform], ['Codex CLI', codex], ['cmux（可选，用于自动分屏）', cmux], ['Git', git],
        ['tmux（可选，用于跨终端自动分屏）', tmux],
        ['当前原生分屏能力', backend?.name], ['HUD 专用 tmux', privateTmux],
        ['tmux 完整 Kitty 键盘协议', await tmuxSupportsKitty(privateTmux)], ['Ghostty 图形模式', supportsGraphics()],
    ]) console.log((present ? '✓ ' : '– ') + label + (typeof present === 'string' ? ' ' + present : ''));
    return platform && codex ? 0 : 1;
}

async function main(args) {
    const [command, ...rest] = args;
    if (command === '--help' || command === '-h' || command === 'help') return console.log(help);
    if (command === 'bind') return bindWorktree();
    if (command === '--version' || command === '-v') return console.log(version);
    if (command === '_footer') return serve();
    if (command === 'doctor') return doctor();
    if (command === 'theme') return configureTheme(rest);
    if (command === 'tmux') return console.log(await configureTmux(rest));
    if (command === 'preview') return preview(rest);
    if (command === 'render') {
        const { values, positionals } = opts(rest);
        if (positionals.length !== 1 || values.visual) throw new Error('用法：cxhud render <日志> [--plain] [--columns <列数>]。');
        const data = new RolloutReader(positionals[0]).read();
        const read = createHudReader({ title: id => titleForSession(codexHome(), id) });
        return printRows(await read(data), loadTheme(), values);
    }
    if (command === 'watch') {
        if (rest.length > 1 || (rest.length && !/^[1-9]\d*$/.test(rest[0]))) {
            throw new Error('用法：cxhud watch [PID]。');
        }
        return watch(await chooseSession(Number(rest[0])), { useAlternateScreen: true });
    }
    if (command === '_hook' && !rest.length) {
        try {
            await runSessionHook(fileURLToPath(import.meta.url));
        } catch (error) {
            // HUD errors must never interrupt a Codex session.
            if (process.env.HJS_CODEX_HUD_DEBUG === '1') console.error('cxhud: ' + error.message);
        }
        return;
    }
    if (command === '_watch' && rest.length === 1) return watch(await waitControl(rest[0]));
    const entry = fileURLToPath(import.meta.url);
    const pane = command === 'pane' || (command !== 'inline' && process.env.HJS_HUD_MODE !== 'inline');
    const flags = command === 'pane' || command === 'inline' || command === '--' ? rest : args;
    if (!process.stdin.isTTY) throw new Error('启动交互式 Codex 需要终端。');
    const binary = await executable(process.env.HJS_CODEX_HUD_CODEX_BIN ?? 'codex');
    if (!binary) throw new Error('没有找到 codex，请运行 cxhud doctor 检查。');
    const env = { ...process.env, CODEX_HOME: codexHome(), HJS_CODEX_HUD_LAUNCHER: '1' };
    const manualPane = pane && env.HJS_CODEX_HUD_NO_SPLIT === '1';
    return launch(entry, {
        binary, env, forwardTitle: true, argsFor: directory => ['--no-daemon', ...((directory || manualPane) ? [] : footerArgs(entry)), ...flags],
        metadata: { home: env.CODEX_HOME, codex: binary }, split: pane && !manualPane,
    });

}

try {
    process.exitCode = await main(process.argv.slice(2)) ?? 0;
} catch (error) {
    console.error('cxhud: ' + error.message);
    process.exitCode = 1;
}
