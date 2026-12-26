import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { executable, terminalKey } from './host.mjs';
import { launch, quote } from './launcher.mjs';

export async function launchAgy(entry, args, split = true) {
    if (!process.stdin.isTTY) throw new Error('请在交互式终端里运行 aghud pane。');
    if (args.some(arg => /^--settings(?:=|$)/.test(arg))) throw new Error('独立窗格需要使用本次会话的 --settings。');
    const binary = await executable('agy');
    if (!binary) throw new Error('未找到 agy。');
    const env = { ...process.env, HJS_HUD_SESSION: randomUUID() };
    return launch(entry, {
        binary, env, split, forwardTitle: true, isolated: true, metadata: { hudKey: terminalKey(env) },
        argsFor(directory) {
            const command = [process.execPath, entry, ...(directory ? ['_send', join(directory, 'hud.sock')] : ['status'])].map(quote).join(' ');
            const statusLine = { command, type: 'command', enabled: true, stack_with_default: false };
            return ['--settings', JSON.stringify({ statusLine }), ...args];
        },
    });
}
