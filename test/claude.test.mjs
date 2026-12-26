import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { claudeData, sessionActivity, activityFromTail } from '../src/claude.mjs';
import { configureStatus } from '../src/status-config.mjs';
import { toViewModel } from '../src/view-model.mjs';
import { footerTree } from '../src/codex-footer.mjs';
import { demoGit } from '../src/branch-demo.mjs';
import { loadTheme } from '../src/theme.mjs';

test('Claude 会话总量、当前窗口、过期额度分开处理',()=>{
    const vm=toViewModel(claudeData({session_name:'标题',context_window:{total_input_tokens:500,total_output_tokens:30,
        context_window_size:100,current_usage:{input_tokens:10,cache_creation_input_tokens:4,cache_read_input_tokens:6}},
        rate_limits:{five_hour:{used_percentage:20,resets_at:1},seven_day:{used_percentage:0}}},2000));
    assert.equal(vm.usage.context,20);
    assert.equal(vm.usage.tokens.total,530);
    assert.equal(vm.usage.quotas.size,1);
    assert.equal(vm.usage.quotas.get(10080).used,0);
    assert.equal(claudeData({}).context,undefined);
});
test('活动只显示结构化名称和计数',()=>{
    const events=[{type:'assistant',message:{content:[{type:'tool_use',id:'1',name:'Read',input:{path:'SECRET'}},
        {type:'tool_use',id:'2',name:'Agent'},{type:'tool_use',id:'3',name:'TodoWrite',input:{todos:[{status:'completed',content:'SECRET'}]}}]}},
        {type:'user',message:{content:[{type:'tool_result',tool_use_id:'1',content:'SECRET'}]}}];
    const result=activityFromTail('broken\n'+events.map(e=>JSON.stringify(e)).join('\n'));
    assert.deepEqual(result.completedTools,[['Read',1]]);
    assert.equal(result.subagents,1);
    assert.doesNotMatch(JSON.stringify(result),/SECRET/);
});
test('Claude 配置显式切换、幂等、恢复以及跨目录日志隔离',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'cchud-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const original=process.env.CLAUDE_CONFIG_DIR;
    t.after(()=>{ if(original===undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR=original; });
    process.env.CLAUDE_CONFIG_DIR=dir;
    const file=join(dir,'settings.json');
    const initial={statusLine:{type:'command',command:'original'},other:42};
    await writeFile(file,JSON.stringify(initial));
    const run=(action,replace=false)=>configureStatus(action,'/test/cchud',dir,{claude:true,replace});
    await assert.rejects(run('install'));
    await run('install',true);
    await run('install');
    await run('uninstall');
    assert.deepEqual(JSON.parse(await readFile(file)),initial);
    await mkdir(join(dir,'plugins','claude-hud'),{recursive:true});
    await writeFile(join(dir,'plugins','claude-hud','statusline.mjs'),'// fixture');
    const install=()=>configureStatus('install','/test/cchud',dir,{claude:true,replace:true,extras:true});
    const override=join(dir,'claude-hud.json');
    await writeFile(override,'{}');
    await assert.rejects(install);
    await rm(override);
    await install();
    await install();
    const own=await readFile(override);
    await writeFile(override,'{}');
    await assert.rejects(run('uninstall'));
    await writeFile(override,own);
    await run('uninstall');
    assert.deepEqual(JSON.parse(await readFile(file)),initial);
    await assert.rejects(readFile(override),{code:'ENOENT'});
    await mkdir(join(dir,'projects'));
    const path=join(dir,'projects','s.jsonl');
    await writeFile(join(dir,'s.jsonl'),'{"type":"custom-title","customTitle":"SECRET"}');
    await symlink(join(dir,'s.jsonl'),path);
    assert.deepEqual(await sessionActivity({session_id:'s',transcript_path:path},dir),{});
});
test('cx 三行保留分支差距与模型，宽屏补提交号',()=>{
    const vm=toViewModel({model:'test-model',cwd:'/project',context:35},{git:demoGit('advanced')});
    for(const width of [80,120,155]){
        const tree=footerTree(vm,loadTheme(),width);
        assert.equal(tree.children.length,3);
        const text=JSON.stringify(tree);
        for(const key of ['集成新增 1','test-model','35%']) assert.ok(text.includes(key),key);
        if(width>=120) assert.match(text,/a31bcf92/);
    }
});

test('基线、集成、主线的短号按显示列对齐',async()=>{
    const {branchRows}=await import('../src/layout.mjs');
    const {textWidth}=await import('../src/terminal.mjs');
    const {panel}=demoGit('ready');
    for(const width of [56,80,100,120,160]){
        const lines=branchRows(panel,width,loadTheme(),new Date()).slice(0,3).map(r=>r.map(x=>x.text).join(''));
        const positions=lines.map(line=>textWidth(line.split(/[0-9a-f]{8}/)[0]));
        assert.equal(new Set(positions).size,1);
        if(width>=80) assert.match(lines[0],/基于 643d5c28（jace\/dev）/);
    }
});

test('Claude 宽屏归类、窄屏换行、保留未知字段与本轮缓存',async()=>{
    const {claudeGroups}=await import('../src/claude.mjs');
    const {buildRows}=await import('../src/layout.mjs');
    const vm=toViewModel({host:'Claude Code',model:'Claude Test',context:5,cwd:'/demo/project',
        tokens:{input_tokens:54643,output_tokens:197}},{git:demoGit('empty'),memory:{percent:75,used:18*2**30,total:24*2**30}});
    vm.activity.claude=claudeGroups(['CC v2.1.353 │ Claude Pro │ Demo','费用 $0.0069 | 今日 $0.0069',
        '缓存 ⏱ 至 GMT+8 03:01:06','缓存命中 0.0%','1 CLAUDE.md │ 14 钩子 │ style: default',
        '开始: 2026-12-27 02:55 │ 上次回复: 0s 前','词元 55k (输入: 2, 输出: 197, 缓存: 55k)','扩展字段'],
        {input_tokens:2,cache_read_input_tokens:0,cache_creation_input_tokens:54641},vm.usage.tokens);
    for (const columns of [44,80,110,120,155]){
        const rows=buildRows(vm,{theme:loadTheme(),columns});
        const text=rows.map(row=>row.map(x=>x.text).join('')).join('\n');
        if(columns===120) assert.equal(rows.length,9);
        assert.ok(rows.every(row=>row.reduce((n,x)=>n+x.width,0)<=columns));
        if(columns>=110) assert.ok(rows.length<=9,columns+' cols: '+rows.length);
        assert.doesNotMatch(text,/词元 55k/);
        for (const value of ['缓存读 0','Claude Pro','14 钩子','扩展字段','今日','内存','上次回复']) assert.ok(text.replaceAll('\n','').includes(value),value);
    }
});
