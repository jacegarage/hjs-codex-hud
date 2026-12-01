#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { demoSession } from '../src/demo.mjs';
import { buildRows } from '../src/layout.mjs';
import { launch } from '../src/launcher.mjs';
import { runSessionHook } from '../src/plugin-session.mjs';
import { RolloutReader } from '../src/rollout.mjs';
import { cmuxExecutable, codexHome, executable, gitForProject, memoryForHost, titleForSession } from '../src/system.mjs';
import { clearGraphics, paint, supportsGraphics } from '../src/terminal.mjs';
import { loadTheme, saveTheme, themeCatalog, themePath, themePreset } from '../src/theme.mjs';
import { renderPane, watch } from '../src/watch.mjs';
import { chooseSession, waitControl } from '../src/session-store.mjs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const help = `hjs-codex-hud ${version}

用法
  hjs-codex-hud [--] [Codex 参数]     启动 Codex，cmux 中会自动打开 HUD
  hjs-codex-hud watch [PID]         在另一个终端窗格打开 HUD
  hjs-codex-hud preview             显示合成示例
  hjs-codex-hud preview --visual    在独立屏幕预览 E4b，按 Ctrl+C 退出
  hjs-codex-hud render <日志>        从指定会话日志输出 HUD
  hjs-codex-hud theme list|show|set|import  查看或设置主题
  hjs-codex-hud doctor              检查安装及当前终端
  hjs-codex-hud --version           显示版本

preview 和 render 接受 --plain、--columns <列数>。`;

function opts(args) {
    return parseArgs({
        args, allowPositionals: true,
        options: { plain: { type: 'boolean' }, columns: { type: 'string' }, visual: { type: 'boolean' } },
    });
}

function printRows(data, theme, options, now) {
    const cols = Number(options.columns ?? process.stdout.columns ?? 105);
    if (!Number.isInteger(cols) || cols < 12 || cols > 400) throw new Error('列数必须是 12 至 400 的整数。');
    const lines = buildRows(data, { columns: cols, theme, now });
    console.log(paint(lines, { theme, columns: cols, ansi: !options.plain && !process.env.NO_COLOR && !!process.stdout.isTTY }));
}

async function preview(args) {
    const { values, positionals } = opts(args);
    if (positionals.length) throw new Error('preview 不接收位置参数。');
    const theme = loadTheme();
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
    const [codex, cmux, git] = await Promise.all([
        executable(process.env.HJS_CODEX_HUD_CODEX_BIN ?? 'codex'), cmuxExecutable(), executable('git'),
    ]);
    const platform = process.platform === 'darwin';
    const split = Boolean(process.env.CMUX_WORKSPACE_ID && process.env.CMUX_SURFACE_ID);
    for (const [label, present] of [
        ['macOS', platform], ['Codex CLI', codex], ['cmux（可选，用于自动分屏）', cmux], ['Git', git],
        ['当前位于 cmux 窗格', split], ['Ghostty 图形模式', supportsGraphics()],
    ]) console.log((present ? '✓ ' : '– ') + label + (typeof present === 'string' ? ' ' + present : ''));
    return platform && codex ? 0 : 1;
}

async function configureTheme(args) {
    const [action, input, mode] = args;
    if (action === 'list' && args.length === 1) {
        for (const [id, theme] of Object.entries(themeCatalog())) console.log(id + ' · ' + theme.name);
        return;
    }
    if (action === 'show' && args.length === 1) {
        console.log(JSON.stringify({ path: themePath(), theme: loadTheme() }, null, 2));
        return;
    }
    if (action === 'set' && input && args.length <= 3) {
        console.log(await saveTheme(themePreset(input, mode)));
        return;
    }
    if (action === 'import' && input && args.length === 2) {
        console.log(await saveTheme(JSON.parse(readFileSync(input, 'utf8'))));
        return;
    }
    throw new Error('用法：theme list | theme show | theme set <编号> [dark|light] | theme import <theme.json>');
}

async function main(args) {
    const [command, ...rest] = args;
    if (command === '--help' || command === '-h' || command === 'help') return console.log(help);
    if (command === '--version' || command === '-v') return console.log(version);
    if (command === 'doctor') return doctor();
    if (command === 'theme') return configureTheme(rest);
    if (command === 'preview') return preview(rest);
    if (command === 'render') {
        const { values, positionals } = opts(rest);
        if (positionals.length !== 1 || values.visual) throw new Error('用法：hjs-codex-hud render <日志> [--plain] [--columns <列数>]。');
        const data = new RolloutReader(positionals[0]).read();
        const [title, git, memory] = await Promise.all([
            titleForSession(codexHome(), data.id), gitForProject(data.cwd), memoryForHost(),
        ]);
        return printRows({ ...data, title, git, memory }, loadTheme(), values);
    }
    if (command === 'watch') {
        if (rest.length > 1 || (rest.length && !/^[1-9]\d*$/.test(rest[0]))) {
            throw new Error('用法：hjs-codex-hud watch [PID]。');
        }
        return watch(await chooseSession(Number(rest[0])), { useAlternateScreen: true });
    }
    if (command === '_hook' && !rest.length) {
        try {
            await runSessionHook(fileURLToPath(import.meta.url));
        } catch (error) {
            // HUD errors must never interrupt a Codex session.
            if (process.env.HJS_CODEX_HUD_DEBUG === '1') console.error('hjs-codex-hud: ' + error.message);
        }
        return;
    }
    if (command === '_watch' && rest.length === 1) return watch(await waitControl(rest[0]));
    return launch(fileURLToPath(import.meta.url), command === '--' ? rest : args);
}

try {
    process.exitCode = await main(process.argv.slice(2)) ?? 0;
} catch (error) {
    console.error('hjs-codex-hud: ' + error.message);
    process.exitCode = 1;
}
