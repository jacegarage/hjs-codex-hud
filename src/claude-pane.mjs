import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { executable, terminalKey } from './host.mjs';
import { launch, quote } from './launcher.mjs';

export async function extrasEnabled(folder = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')) {
    try {
        const settings = JSON.parse(await readFile(join(folder, 'settings.json'), 'utf8'));
        const command = settings?.statusLine?.command;
        return typeof command === 'string' && command.endsWith("cchud.mjs' status --extras");
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw Error('无法读取 Claude 配置，请先检查 settings.json。未修改设置。');
    }
}

export function claudeArgs(entry, directory, args, extras) {
    const parts = [process.execPath,entry,...(directory ? ['_send',join(directory,'hud.sock')] : ['status'])];
    if (extras) parts.push('--extras');
    const statusLine = { type:'command',command:parts.map(quote).join(' ') };
    return ['--settings',JSON.stringify({statusLine}),...args];
}

export async function launchClaude(entry, args) {
    if (!process.stdin.isTTY) throw Error('请在交互式终端中运行 ccx。');
    if (args.some(arg=>/^--settings(?:=|$)/.test(arg)))
        throw Error('ccx 需要使用会话级 --settings。自带设置时请直接运行 claude，原配置未改动。');
    if (args.some(arg=>arg==='-p' || arg==='--print'))
        throw Error('非交互模式请使用 claude -p，不创建面板。');
    const binary = await executable('claude');
    if (!binary) throw Error('未找到 claude，请先安装 Claude Code。');
    const extras = await extrasEnabled();
    const env = {...process.env,HJS_HUD_SESSION:randomUUID()};
    return launch(entry,{binary,env,split:true,forwardTitle:true,isolated:true,heightReduction:4,
        restartArgs:['pane',...args], metadata:{hudKey:terminalKey(env)},
        argsFor:directory=>claudeArgs(entry,directory,args,extras)});
}

// Re-read local probes on their own clocks. Never re-run the companion on a panel tick.
export const claudeReader = read => async data => {
    const vm = await read(data);
    vm.activity.claude = data.claude;
    if (data.observedAt && data.claude) {
        // Relative labels supplied by the companion describe the last snapshot.
        const seconds = Math.max(0, Math.floor((Date.now()-data.observedAt)/1000));
        const time = data.claude.time.map(line => line.replace(/(上次回复[:：]\s*)(\d+)([smh]) 前/g,
            (_,label,n,unit) => {
                const age = Number(n)*({s:1,m:60,h:3600})[unit]+seconds;
                return label+(age<60 ? age+'s' : age<3600 ? Math.floor(age/60)+'m' : Math.floor(age/3600)+'h')+' 前';
            }));
        vm.activity.claude = {...data.claude,time};
    }
    return vm;
};
