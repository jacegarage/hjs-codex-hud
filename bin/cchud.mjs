#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { claudeData, sessionActivity, claudeExtras } from '../src/claude.mjs';
import { configureTheme, version, width } from '../src/cli.mjs';
import { createHudReader, toViewModel } from '../src/view-model.mjs';
import { demoGit } from '../src/branch-demo.mjs';
import { renderHud } from '../src/render.mjs';
import { loadTheme } from '../src/theme.mjs';
import { configureStatus } from '../src/status-config.mjs';

async function main([command,...args]) {
    if (command === '--version') return console.log(version);
    if (command === 'theme') return configureTheme(args);
    if (['install','uninstall'].includes(command)) {
        if (args.length && !(command === 'install' && args.every(x=>['--replace','--extras'].includes(x)))) throw Error('检查安装参数。');
        return console.log(await configureStatus(command,fileURLToPath(import.meta.url),undefined,
            {claude:true,replace:args.includes('--replace'),extras:args.includes('--extras')}));
    }
    if (!command || ['--help','-h'].includes(command))
        return console.log('cchud preview | status [--plain] [--columns 120] | theme list|show|set|import | install [--replace] [--extras] | uninstall');
    if (!['status','preview'].includes(command)) throw Error('未知命令，请运行 cchud --help。');
    const {values} = parseArgs({args, options:{extras:{type:'boolean'},plain:{type:'boolean'}, columns:{type:'string'}}});
    const columns = values.columns ? width(values.columns) : Math.max(12,Math.min(400,(Number(process.env.COLUMNS)||process.stdout.columns||110)-4));
    let vm, supplement;
    if (command === 'preview') {
        vm = toViewModel(claudeData({model:{display_name:'Claude Code'},cwd:'/demo/project',session_name:'检查开发进度',
            context_window:{used_percentage:37},rate_limits:{five_hour:{used_percentage:21},seven_day:{used_percentage:48}}}),
            {git:demoGit('advanced')});
    } else {
        let text = '';
        process.stdin.setEncoding('utf8');
        for await (const chunk of process.stdin) {
            text += chunk;
            if (text.length > 1024*1024) throw Error('状态数据过大。');
        }
        let input;
        try { input = JSON.parse(text); } catch { throw Error('状态数据不是有效 JSON。'); }
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('状态数据格式不正确。');
        const data = claudeData(input);
        if (values.extras) supplement = await claudeExtras(input,columns);
        const activity = supplement ? {} : await sessionActivity(input).catch(error=>error.code === 'ENOENT' ? {} : {turn:'活动记录不可读'});
        if (supplement) {
            // Delegate quota pacing and cost totals to the companion when available.
            if (supplement.some(line=>/用量|5h|5 小时|5小时|Usage/i.test(line) && line.includes('%'))) data.windows.delete(300);
            if (supplement.some(line=>/本周|周限|7d|7天|Weekly/i.test(line) && line.includes('%'))) data.windows.delete(10080);
            if (supplement.some(line=>/[$¥]/.test(line))) data.cost = undefined;
            data.mode = undefined;
            data.started = undefined;
        } else if (values.extras) data.turn = 'Claude 扩展不可用，请检查原插件或运行 cchud uninstall';
        const current = input.context_window?.current_usage;
        const cache = [current?.cache_read_input_tokens,current?.cache_creation_input_tokens];
        if (cache.every(Number.isFinite) && cache.some(n=>n>0)) {
            supplement = [...(supplement ?? []),'本轮缓存读取 '+cache[0]+' · 写入 '+cache[1]];
        }
        vm = await createHudReader()({...data,...activity,title:data.title || activity.title});
    }
    const theme = loadTheme();
    const ansi = !values.plain && !process.env.NO_COLOR;
    vm.activity.supplement = supplement;
    console.log(renderHud(vm,{columns,theme,embedded:true,ansi}));
}
main(process.argv.slice(2)).catch(error=>{console.error('cchud: '+error.message); process.exitCode=1;});
